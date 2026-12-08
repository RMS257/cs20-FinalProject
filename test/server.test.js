const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { createServer } = require('../server');

async function app(t, fetchExercise) {
    const server = createServer(fetchExercise).listen(0, '127.0.0.1');
    t.after(() => new Promise(resolve => server.close(resolve)));
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port;
}

test('the home page links to a working planner route', async t => {
    const url = await app(t);
    assert.match(await (await fetch(url)).text(), /href="workout.html"/);
    assert.match(await (await fetch(url + '/workout.html')).text(), /Get exercise details/);
    assert.equal((await fetch(url + '/server.js')).status, 404);
    assert.equal((await fetch(url + '/.git/config')).status, 404);
});

test('lookup returns the expected exercise details from wger', async t => {
    const url = await app(t, async (target, options) => {
        assert.equal(target, 'https://wger.de/api/v2/exerciseinfo/73/');
        assert.equal(options.redirect, 'error');
        return Response.json({
            id: 73,
            muscles: [{ name: 'Pectoralis major', name_en: 'Chest' }],
            equipment: [{ name: 'Barbell' }]
        });
    });
    const result = await fetch(url + '/api/exercises/73');
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), {
        muscles: ['Chest'],
        equipment: ['Barbell'],
        source: 'https://wger.de/api/v2/exerciseinfo/73/'
    });
});

test('an unsupported exercise never reaches wger', async t => {
    let contacts = 0;
    const url = await app(t, async () => { contacts++; });
    assert.equal((await fetch(url + '/api/exercises/999999')).status, 404);
    assert.equal(contacts, 0);
});

test('a wger failure leaves a clear error for the app', async t => {
    const url = await app(t, async () => { throw new Error('Upstream unavailable'); });
    const result = await fetch(url + '/api/exercises/73');
    assert.equal(result.status, 502);
    assert.match((await result.json()).error, /still log a set/);
});
