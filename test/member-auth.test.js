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
