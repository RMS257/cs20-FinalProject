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
            muscles: [{ id: 4, name: 'Pectoralis major', name_en: 'Chest' }],
            muscles_secondary: [{ id: 5, name: 'Triceps brachii', name_en: 'Triceps' }],
            equipment: [{ name: 'Barbell' }]
        });
    });
    const result = await fetch(url + '/api/exercises/73');
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), {
        muscles: ['Chest'],
        secondaryMuscles: ['Triceps'],
        primaryIds: [4],
        secondaryIds: [5],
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

test('Node renders every midterm page and both new views with one shared layout', async t => {
    const url = await app(t);
    for (const [route, expected] of [
        ['/', 'Built for'], ['/about.html', '<main'], ['/destination.html', 'Explore'],
        ['/classes.html', 'Weekly Class Schedule'], ['/membership.html', 'Memberships at'],
        ['/reviews.html', 'Stronger Together'], ['/faq.html', '<main'], ['/contact.html', 'contactForm'],
        ['/planner.html', 'Build your workout week'], ['/workout.html', 'Workout Log']
    ]) {
        const response = await fetch(url + route);
        assert.equal(response.status, 200, route);
        assert.match(response.headers.get('content-type'), /text\/html/);
        const page = await response.text();
        assert.ok(page.includes(expected), route);
        assert.equal((page.match(/class="site-header"/g) || []).length, 1, route);
        assert.equal((page.match(/class="site-footer"/g) || []).length, 1, route);
        assert.match(page, /href="planner.html"/);
        assert.doesNotMatch(page, /FORGE_MAIN|FORGE_SCRIPTS/);
    }
    assert.equal((await fetch(url + '/views/index.html')).status, 404);
    assert.equal((await fetch(url + '/site-pages.js')).status, 404);
});

test('classes are server-rendered and filter through the GET form without JavaScript', async t => {
    const url = await app(t);
    const page = await (await fetch(url + '/classes.html?day=Tuesday')).text();
    assert.match(page, /<h3>Yoga<\/h3>/);
    assert.doesNotMatch(page, /<h3>Strength Training<\/h3>/);
    assert.match(page, /value="Tuesday" selected/);
    const unknown = await (await fetch(url + '/classes.html?day=%3Ch1%3E')).text();
    assert.match(unknown, /<h3>Strength Training<\/h3>/);
    assert.doesNotMatch(unknown, /value="<h1>"/);
});

test('reviews arrive in the HTML response without a client-side renderer', async t => {
    const url = await app(t);
    const page = await (await fetch(url + '/reviews.html')).text();
    assert.match(page, /Alex Johnson/);
    assert.match(page, /Olivia Brown/);
    assert.equal((page.match(/class="card review-card"/g) || []).length, 6);
    assert.doesNotMatch(page, /displayReviews\(/);
});
