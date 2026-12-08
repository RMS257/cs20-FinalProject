const { randomBytes, createHash, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const { readJson } = require('./workout-api');

const derive = promisify(scrypt);
const ttlSeconds = 7 * 24 * 60 * 60;
const saltLength = 16;
const tokenPattern = /^[a-f0-9]{64}$/;
const neutralSalt = randomBytes(saltLength);
const neutralHash = randomBytes(64);

function tokenFrom(req) {
    const name = 'forge_member=';
    const raw = (req.headers.cookie || '').split(';').map(part => part.trim())
        .find(part => part.startsWith(name))?.slice(name.length);
    return tokenPattern.test(raw || '') ? raw : null;
}

function tokenDigest(token) {
    return createHash('sha256').update(token).digest('hex');
}

function cookieValue(value, maxAge, secure) {
    return 'forge_member=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge +
        (secure ? '; Secure' : '');
}

function credentials(body, signingUp) {
    const { username, password } = body || {};
    if (typeof username !== 'string' || typeof password !== 'string') return null;
    const normalized = username.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{2,23}$/.test(normalized) ||
        password.length < (signingUp ? 12 : 1) || password.length > 128) return null;
    return { username: normalized, password };
}

function derivePassword(password, salt) {
    return derive(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 48 * 1024 * 1024 });
}

function memberAccess(store, secure, json) {
    const attempts = new Map();
    let busy = 0;
    const windowMs = 10 * 60 * 1000;

    function limited(req, route) {
        const now = Date.now();
        const key = route + ':' + req.socket.remoteAddress;
        const row = attempts.get(key);
        if (row && row.until > now) {
            return ++row.count > (route.endsWith('sign-up') ? 8 : 20);
        }
        if (attempts.size >= 1000) {
            for (const [id, data] of attempts) if (data.until <= now) attempts.delete(id);
            if (attempts.size >= 1000) return true;
        }
        attempts.set(key, { count: 1, until: now + windowMs });
        return false;
    }

    async function identify(req) {
        const token = tokenFrom(req);
        if (!token || !store) return null;
        return store.findSession(tokenDigest(token), new Date());
    }

    async function handle(req, res, route) {
        if (!store) return json(res, 503, { error: 'Member accounts require MongoDB.' });
        if (req.method !== 'POST') {
            res.setHeader('Allow', 'POST');
            return json(res, 405, { error: 'Method not allowed.' });
        }
        const signingUp = route === '/api/members/sign-up';
        const signingOut = route === '/api/members/sign-out';
        if (!signingUp && !signingOut && route !== '/api/members/sign-in') {
            return json(res, 404, { error: 'Member action not found.' });
        }
        try {
            const payload = await readJson(req, 2048);
            if (payload.status) return json(res, payload.status, { error: payload.error });
            const previous = tokenFrom(req);
            if (signingOut) {
                if (previous) await store.deleteSession(tokenDigest(previous));
                res.setHeader('Set-Cookie', cookieValue('', 0, secure));
                return json(res, 200, { member: null });
            }
            if (busy >= 3 || limited(req, route)) {
                res.setHeader('Retry-After', '60');
                return json(res, 429, { error: 'Too many attempts. Try again in a few minutes.' });
            }
            const identity = credentials(payload.data, signingUp);
            if (!identity) return json(res, signingUp ? 400 : 401, { error: signingUp
                ? 'Use a 3–24 character username and a password with at least 12 characters.'
                : 'The username or password is incorrect.' });

            busy++;
            try {
                let user;
                if (signingUp) {
                    const salt = randomBytes(saltLength);
                    const passwordHash = await derivePassword(identity.password, salt);
                    user = await store.addMember(identity.username, salt.toString('hex'), passwordHash.toString('hex'));
                    if (!user) return json(res, 409, { error: 'That username is unavailable.' });
                } else {
                    user = await store.findMember(identity.username);
                    const salt = user ? Buffer.from(user.salt, 'hex') : neutralSalt;
                    const expected = user ? Buffer.from(user.passwordHash, 'hex') : neutralHash;
                    const received = await derivePassword(identity.password, salt);
                    if (!timingSafeEqual(received, expected) || !user) {
                        return json(res, 401, { error: 'The username or password is incorrect.' });
                    }
                }
                const token = randomBytes(32).toString('hex');
                if (previous) await store.deleteSession(tokenDigest(previous));
                await store.saveSession(tokenDigest(token), user.id, user.username,
                    new Date(Date.now() + ttlSeconds * 1000));
                res.setHeader('Set-Cookie', cookieValue(token, ttlSeconds, secure));
                return json(res, signingUp ? 201 : 200, { member: { username: user.username } });
            } finally {
                busy--;
            }
        } catch {
            return json(res, 503, { error: 'Member sign-in is temporarily unavailable.' });
        }
    }

    return { identify, handle };
}

module.exports = { memberAccess, tokenFrom };
