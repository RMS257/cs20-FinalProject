const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { createServer } = require('../server');

test('member sign-in protects passwords, rotates and revokes tokens, and checks request origins', async t => {
    const users = new Map();
    const sessions = new Map();
    const memberStore = {
        addMember: async (username, salt, passwordHash) => {
            if (users.has(username)) return null;
            const row = { id: 'member-id', username, salt, passwordHash };
            users.set(username, row);
            return row;
        },
        findMember: async username => users.get(username),
        saveSession: async (key, memberId, username, expiresAt) =>
            sessions.set(key, { memberId, username, expiresAt }),
        findSession: async (key, now) => {
            const session = sessions.get(key);
            return session?.expiresAt > now ? session : null;
        },
        deleteSession: async key => sessions.delete(key)
    };
    const store = { members: memberStore, list: async () => [], listSessions: async () => [] };
    const server = createServer(fetch, { workoutStore: store, secureCookie: true,
        publicOrigin: 'https://forge.example.com' }).listen(0, '127.0.0.1');
    t.after(() => new Promise(resolve => server.close(resolve)));
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    const call = (route, body, headers = {}) => fetch(url + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body)
    });
    const credentials = { username: 'Test-Member', password: 'temporary-test-password' };
    const blocked = await call('/api/members/sign-up', credentials, { Origin: 'https://other.example.com' });
    assert.equal(blocked.status, 403);
    const signup = await call('/api/members/sign-up', credentials, { Origin: 'https://forge.example.com' });
    assert.equal(signup.status, 201);
    assert.deepEqual(await signup.json(), { member: { username: 'test-member' } });
    const cookieHeader = signup.headers.get('set-cookie');
    assert.match(cookieHeader, /HttpOnly; SameSite=Strict.*; Secure/);
    const cookie = cookieHeader.split(';')[0];
    const rawToken = cookie.split('=')[1];
    assert.equal(sessions.has(rawToken), false);
    assert.equal(users.get('test-member').password, undefined);
    assert.match(users.get('test-member').passwordHash, /^[a-f0-9]{128}$/);
    assert.equal((await call('/api/members/sign-in', { ...credentials, password: 'nope' })).status, 401);

    const second = await call('/api/members/sign-in', credentials, { Cookie: cookie });
    const newCookie = second.headers.get('set-cookie').split(';')[0];
    assert.notEqual(cookie, newCookie);
    const history = cookie => fetch(url + '/api/workouts/sessions', {
        headers: { Cookie: cookie }
    }).then(r => r.json());
    assert.equal((await history(cookie)).member, null);
    assert.equal((await history(newCookie)).member.username, 'test-member');
    assert.equal((await call('/api/members/sign-out', {}, { Cookie: newCookie })).status, 200);
    assert.equal((await history(newCookie)).member, null);
    const stale = await call('/api/workouts/sessions', {}, { 'X-Forge-Member': 'test-member', Cookie: newCookie });
    assert.equal(stale.status, 409);
});

test('the latest plan follows its signed-in owner and a failed revision leaves it saved', async t => {
    const sessions = new Map();
    const plans = new Map();
    const members = {
        addMember: async (username, salt, passwordHash) => ({ id: username + '-id', username, salt, passwordHash }),
        saveSession: async (key, memberId, username, expiresAt) =>
            sessions.set(key, { memberId, username, expiresAt }),
        findSession: async key => sessions.get(key),
        deleteSession: async key => sessions.delete(key)
    };
    const planStore = { load: async id => plans.get(id) ?? null, save: async (id, plan) => plans.set(id, plan) };
    const server = createServer(fetch, {
        workoutStore: { members, plans: planStore }, requirePlannerMember: true,
        createPlan: async ({ spec }) => {
            if (spec.note === 'try unsupported revision') return [[999999]];
            return spec.note === 'skip lunges'
                ? [[1551, 1312], [1218, 203], [1551, 1312]]
                : [[1551, 984], [1218, 203], [1551, 1312]];
        }
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = 'http://127.0.0.1:' + server.address().port;
    const post = (path, body, headers = {}) => fetch(base + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body)
    });
    async function register(username) {
        const r = await post('/api/members/sign-up', { username, password: 'temporary-test-password' });
        assert.equal(r.status, 201);
        return r.headers.get('set-cookie').split(';')[0];
    }
    async function load(cookie) {
        const r = await fetch(base + '/api/planner', { headers: cookie ? { Cookie: cookie } : {} });
        assert.equal(r.headers.get('cache-control'), 'no-store');
        return r.json();
    }
    const a = await register('member-a');
    const b = await register('member-b');
    const initial = { days: 3, minutes: 30, level: 'beginner', focus: ['chest', 'legs'],
        context: 'I have dumbbells', gear: [], previous: [] };
    const firstResponse = await post('/api/planner', initial, { Cookie: a });
    assert.equal(firstResponse.status, 200);
    const first = await firstResponse.json();
    assert.equal(first.saved, true);
    const restored = await load(a);
    assert.deepEqual(restored.plan.days, first.days);
    assert.equal(restored.plan.settings.minutes, 30);
    assert.ok(!JSON.stringify(restored.plan).includes(initial.context));
    assert.equal((await load(b)).plan, null);
    assert.equal((await load()).plan, null);

    const revision = { ...initial, context: 'skip lunges', gear: restored.plan.gear,
        previous: restored.plan.days.map(day => day.exercises.map(e => e.id)) };
    assert.equal((await post('/api/planner', revision, { Cookie: b, 'X-Forge-Plan-Member': 'member-a' })).status, 409);
    const bad = await post('/api/planner', { ...revision, context: 'try unsupported revision' }, { Cookie: a });
    assert.equal(bad.status, 503);
    assert.deepEqual((await load(a)).plan.days, first.days);
    const revised = await post('/api/planner', revision, { Cookie: a, 'X-Forge-Plan-Member': 'member-a' });
    assert.equal(revised.status, 200);
    const final = await revised.json();
    assert.equal(final.saved, true);
    assert.deepEqual((await load(a)).plan.days, final.days);
    assert.notDeepEqual(final.days, first.days);
    assert.equal((await load(b)).plan, null);
});
