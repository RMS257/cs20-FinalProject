const { randomBytes, createHash } = require('node:crypto');

const exercises = new Map([
    [73, 'Bench Press'], [458, 'Plank'], [475, 'Pull-ups'],
    [507, 'Romanian Deadlift'], [687, 'Overhead Press'], [984, 'Lunges'],
    [1551, 'Push-Up'], [1931, 'Dumbbell Curl'], [2762, 'Bent Over Row']
]);

function browserKey(req) {
    const cookie = (req.headers.cookie || '').split(';').map(part => part.trim())
        .find(part => part.startsWith('forge_history='));
    const value = cookie?.slice('forge_history='.length);
    return /^[a-f0-9]{64}$/.test(value || '') ? value : null;
}

async function readSet(req) {
    if ((req.headers['content-type'] || '').split(';')[0].trim() !== 'application/json') {
        return { status: 415, error: 'Send the set as JSON.' };
    }
    let body = '';
    let bytes = 0;
    req.setEncoding('utf8');
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        bytes += Buffer.byteLength(chunk);
        if (bytes > 2048) {
            req.resume();
            return { status: 413, error: 'The set is too large.' };
        }
        body += chunk;
    }

    let data;
    try {
        data = JSON.parse(body);
    } catch {
        return { status: 400, error: 'The set was not valid JSON.' };
    }
    const { id, reps, weight } = data || {};
    const name = exercises.get(id);
    const maxReps = id === 458 ? 600 : 200;
    if (!name || !Number.isInteger(reps) || reps < 1 || reps > maxReps ||
        typeof weight !== 'number' || !Number.isFinite(weight) ||
        weight < 0 || weight > 1500 || !Number.isInteger(weight * 2)) {
        return { status: 400, error: 'Check the exercise, reps or seconds, and weight.' };
    }
    return { set: { id: String(id), name, reps, weight } };
}

function historyHandler(store, secureCookie, sendJson) {
    return async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'POST') {
            res.setHeader('Allow', 'GET, POST');
            return sendJson(res, 405, { error: 'Method not allowed.' });
        }
        if (!store) {
            if (req.method === 'POST') return sendJson(res, 503, { error: 'MongoDB is not configured.' });
            return sendJson(res, 200, { storage: 'browser', sets: [] });
        }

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
        const owner = createHash('sha256').update(key).digest('hex');

        try {
            if (req.method === 'GET') {
                return sendJson(res, 200, { storage: 'mongodb', sets: await store.list(owner) });
            }
            const result = await readSet(req);
            if (!result.set) return sendJson(res, result.status, { error: result.error });
            const saved = await store.save(owner, result.set);
            return sendJson(res, 201, { set: saved });
        } catch {
            return sendJson(res, 503, { error: 'Workout history is temporarily unavailable.' });
        }
    };
}

module.exports = { exercises, historyHandler };
