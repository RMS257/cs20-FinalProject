const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { createServer } = require('../server');

async function listen(t, workoutStore, secureCookie = false) {
    const server = createServer(fetch, { workoutStore, secureCookie }).listen(0, '127.0.0.1');
    t.after(() => new Promise(resolve => server.close(resolve)));
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port + '/api/workouts';
}

function exampleStore() {
    const rows = new Map();
    return {
        list: async owner => rows.get(owner) || [],
        save: async (owner, set) => {
            rows.set(owner, [set, ...(rows.get(owner) || [])]);
            return set;
        }
    };
}

function post(url, cookie, data) {
    return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie || '' },
        body: JSON.stringify(data)
    });
}

test('browser-only demo is still available without MongoDB settings', async t => {
    const url = await listen(t);
    assert.deepEqual(await (await fetch(url)).json(), { storage: 'browser', sets: [] });
    assert.equal((await post(url, '', {})).status, 503);
});

test('save and list use separate browser sessions and enforce server validation', async t => {
    const url = await listen(t, exampleStore(), true);
    const first = await fetch(url);
    const header = first.headers.get('set-cookie');
    assert.match(header, /HttpOnly; SameSite=Strict/);
    assert.match(header, /; Secure/);
    const cookie = header.split(';')[0];
    assert.deepEqual(await first.json(), { storage: 'mongodb', sets: [] });

    assert.equal((await post(url, '', {})).status, 409);
    assert.equal((await post(url, cookie, { id: 73, reps: -1, weight: 95 })).status, 400);
    assert.equal((await post(url, cookie, { id: 73, reps: 8, weight: 95.1 })).status, 400);
    assert.equal((await post(url, cookie, { id: { $ne: '' }, reps: 8, weight: 95 })).status, 400);
    assert.equal((await post(url, cookie, { note: 'a'.repeat(2500) })).status, 413);

    const result = await post(url, cookie, { id: 73, reps: 8, weight: 95 });
    assert.equal(result.status, 201);
    const saved = { id: '73', name: 'Bench Press', reps: 8, weight: 95 };
    assert.deepEqual((await result.json()).set, saved);
    const repeat = await fetch(url, { headers: { Cookie: cookie } });
    assert.deepEqual((await repeat.json()).sets, [saved]);
    const independent = await fetch(url);
    assert.notEqual(independent.headers.get('set-cookie').split(';')[0], cookie);
    assert.deepEqual((await independent.json()).sets, []);
});

test('database failure is reported without leaking internal connection details', async t => {
    const url = await listen(t, { list: async () => { throw new Error('internal URI'); } });
    const result = await fetch(url);
    assert.equal(result.status, 503);
    assert.doesNotMatch(JSON.stringify(await result.json()), /internal URI/);
});

test('whole workouts validate the routine, keep set order and have isolated history', async t => {
    const buckets = new Map();
    const store = { ...exampleStore(),
        listSessions: async owner => [...(buckets.get(owner)?.values() || [])],
        saveSession: async (owner, workout) => {
            if (!buckets.has(owner)) buckets.set(owner, new Map());
            const work = buckets.get(owner);
            if (!work.has(workout.requestId)) work.set(workout.requestId, workout);
            return work.get(workout.requestId);
        }
    };
    const url = (await listen(t, store)) + '/sessions';
    const first = await fetch(url);
    const cookie = first.headers.get('set-cookie').split(';')[0];
    assert.deepEqual((await first.json()).workouts, []);
    const workout = {
        routine: 'push',
        requestId: 'a024c52a-18ef-4282-ab76-d743aee9c73a',
        sets: [{ id: 73, reps: 8, weight: 95 }, { id: 687, reps: 10, weight: 45 }]
    };
    assert.equal((await post(url, cookie, { ...workout, sets: [] })).status, 400);
    assert.equal((await post(url, cookie, { ...workout, routine: 'pull' })).status, 400);
    const save = await post(url, cookie, workout);
    assert.equal(save.status, 201);
    const { workout: result } = await save.json();
    assert.equal(result.name, 'Upper Body Push');
    assert.deepEqual(result.sets.map(set => set.name), ['Bench Press', 'Overhead Press']);
    assert.equal((await post(url, cookie, workout)).status, 201);
    assert.deepEqual((await (await fetch(url, { headers: { Cookie: cookie } })).json()).workouts, [result]);
    assert.deepEqual((await (await fetch(url)).json()).workouts, []);
});
