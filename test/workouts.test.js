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
