const { randomBytes, createHash } = require('node:crypto');

const routines = require('./exercise-catalog');
const exercises = new Map(Object.values(routines).flat());
const routineNames = { push: 'Upper Body Push', pull: 'Upper Body Pull', legs: 'Legs and Core' };

function browserKey(req) {
    const cookie = (req.headers.cookie || '').split(';').map(part => part.trim())
        .find(part => part.startsWith('forge_history='));
    const value = cookie?.slice('forge_history='.length);
    return /^[a-f0-9]{64}$/.test(value || '') ? value : null;
}

async function readJson(req, limit) {
    if ((req.headers['content-type'] || '').split(';')[0].trim() !== 'application/json') {
        return { status: 415, error: 'Send the request as JSON.' };
    }
    let body = '';
    let bytes = 0;
    req.setEncoding('utf8');
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        bytes += Buffer.byteLength(chunk);
        if (bytes > limit) {
            req.resume();
            return { status: 413, error: 'The request is too large.' };
        }
        body += chunk;
    }

    try {
        return { data: JSON.parse(body) };
    } catch {
        return { status: 400, error: 'The request was not valid JSON.' };
    }
}

function validateSet(data) {
    const { id, reps, weight } = data || {};
    const name = exercises.get(id);
    const maxReps = id === 458 ? 600 : 200;
    if (!name || !Number.isInteger(reps) || reps < 1 || reps > maxReps ||
        typeof weight !== 'number' || !Number.isFinite(weight) ||
        weight < 0 || weight > 1500 || !Number.isInteger(weight * 2)) return null;
    return { id: String(id), name, reps, weight };
}

function validateSession(data) {
    const { routine, requestId, sets } = data || {};
    if (typeof routine !== 'string' || !Object.hasOwn(routineNames, routine) ||
        typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(requestId) ||
        !Array.isArray(sets) || sets.length < 1 || sets.length > 30) return null;
    const validated = sets.map(validateSet);
    const allowed = new Set(routines[routine].map(([id]) => String(id)));
    if (validated.some(set => !set || !allowed.has(set.id))) return null;
    return { routine, name: routineNames[routine], requestId, sets: validated };
}

function historyHandler(store, secureCookie, sendJson, sessions = false, memberAccess = null) {
    return async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'POST') {
            res.setHeader('Allow', 'GET, POST');
            return sendJson(res, 405, { error: 'Method not allowed.' });
        }
        if (!store) {
            if (req.method === 'POST') return sendJson(res, 503, { error: 'MongoDB is not configured.' });
            return sendJson(res, 200, { storage: 'browser', sets: [], ...(sessions ? { workouts: [] } : {}) });
        }

        try {
            const member = await memberAccess?.identify(req);
            const expectedMember = req.headers['x-forge-member'];
            if (memberAccess && req.method === 'POST' && expectedMember &&
                expectedMember !== (member?.username || '!guest')) {
                return sendJson(res, 409, { error: 'Your sign-in changed. Reload before saving.' });
            }
            let owner = member ? 'member:' + member.memberId : null;
            if (!owner) {
                let key = browserKey(req);
                if (!key && req.method === 'POST') {
                    return sendJson(res, 409, { error: 'Reload to start a history session.' });
                }
                if (!key) {
                    key = randomBytes(32).toString('hex');
                    res.setHeader('Set-Cookie', 'forge_history=' + key +
                        '; Path=/api/workouts; HttpOnly; SameSite=Strict; Max-Age=2592000' +
                        (secureCookie ? '; Secure' : ''));
                }
                owner = createHash('sha256').update(key).digest('hex');
            }
            if (req.method === 'GET') {
                if (!sessions) return sendJson(res, 200, { storage: 'mongodb', sets: await store.list(owner) });
                const [sets, workouts] = await Promise.all([store.list(owner), store.listSessions(owner)]);
                return sendJson(res, 200, { storage: 'mongodb', sets, workouts,
                    ...(memberAccess ? { accountsEnabled: true, member: member ? { username: member.username } : null } : {}) });
            }
            const body = await readJson(req, sessions ? 16384 : 2048);
            if (body.status) return sendJson(res, body.status, { error: body.error });
            if (sessions) {
                const workout = validateSession(body.data);
                if (!workout) return sendJson(res, 400, { error: 'Check the routine and sets before saving.' });
                return sendJson(res, 201, { workout: await store.saveSession(owner, workout) });
            }
            const set = validateSet(body.data);
            if (!set) return sendJson(res, 400, { error: 'Check the exercise, reps or seconds, and weight.' });
            return sendJson(res, 201, { set: await store.save(owner, set) });
        } catch {
            return sendJson(res, 503, { error: 'Workout history is temporarily unavailable.' });
        }
    };
}

module.exports = { exercises, historyHandler, readJson };
