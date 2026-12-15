'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('../server');
const { openAiPlanner } = require('../planner');

const standard = { days: 3, minutes: 30, level: 'beginner', focus: ['chest', 'legs'],
    gear: ['barbell', 'bench', 'dumbbell'], previous: [], note: '' };

async function fixture(t, options = {}) {
    const server = createServer(undefined, options);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));
    const url = 'http://127.0.0.1:' + server.address().port;
    return {
        url,
        async plan(patch, headers) {
            const response = await fetch(url + '/api/planner', {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
                body: JSON.stringify({ ...standard, ...patch })
            });
            return [response.status, await response.json()];
        }
    };
}

test('planner page, assets, and template work without a key', async t => {
    const { url, plan } = await fixture(t);
    const page = await fetch(url + '/planner.html');
    assert.match(await page.text(), /Revise current plan/);
    assert.equal((await fetch(url + '/planner-page.js')).status, 200);
    assert.equal((await fetch(url + '/planner.js')).status, 404);
    const [status, result] = await plan({ gear: [] });
    assert.equal(status, 200);
    assert.equal(result.mode, 'template');
    assert.equal(result.days.length, 3);
    assert.ok(result.days.every(day => day.minutes <= 30 && day.exercises.every(e => !e.gear.length)));
    assert.equal((await plan({ note: 'make it easier' }))[0], 503);
});

test('no-bench follow-up validates gear, preserves unaffected sessions and exposes loggable IDs', async t => {
    const { plan } = await fixture(t, { createPlan: async ({ spec, allowed }) => {
        if (!spec.note) return [[73, 203], [1551, 984], [203, 1551]];
        assert.equal(allowed.some(e => e.id === 73), false);
        return [[1551, 203], [203], [984]];
    } });
    const [, first] = await plan({});
    assert.equal(first.mode, 'ai');
    const previous = first.days.map(d => d.exercises.map(e => e.id));
    const [status, result] = await plan({ previous, note: 'I no longer have a bench. Push-ups are okay.' });
    assert.equal(status, 200);
    assert.deepEqual(result.days.map(d => d.exercises.map(e => e.id)), [[1551, 203], [1551, 984], [203, 1551]]);
    assert.equal(result.days[0].exercises[0].routine, 'push');
    assert.ok(!result.gear.includes('bench'));
});

test('unrecognized IDs and overlong model plans are rejected without replacing the current plan', async t => {
    const { plan } = await fixture(t, { createPlan: async () => [[999], [73], [203]] });
    assert.equal((await plan({ previous: [[73], [203]], note: 'a variation' }))[0], 503);
    assert.equal((await plan({ minutes: 15, focus: ['chest', 'legs', 'shoulders'], days: 1 }))[0], 422);
});

test('medical notes, cross-site POSTs, and anonymous hosted AI are stopped before the model', async t => {
    let calls = 0;
    const { plan } = await fixture(t, { requirePlannerMember: true, createPlan: async () => { calls++; } });
    assert.equal((await plan({ note: 'I injured my foot' }))[0], 422);
    assert.equal((await plan({}, { Origin: 'https://other.example' }))[0], 403);
    assert.equal((await plan({}))[0], 401);
    assert.equal(calls, 0);
});

test('provider adapter requests JSON and passes only planner fields', async () => {
    const planner = openAiPlanner('test-only', 'demo-model', async (url, options) => {
        assert.equal(url, 'https://api.openai.com/v1/chat/completions');
        const body = JSON.parse(options.body);
        assert.equal(body.store, false);
        assert.equal(body.response_format.type, 'json_object');
        assert.equal(JSON.parse(body.messages[1].content).days, 3);
        return { ok: true, json: async () => ({ choices: [{ message: { content: '{"days":[[73],[203],[984]]}' } }] }) };
    });
    assert.deepEqual(await planner({ allowed: [], spec: standard, revision: false }), [[73], [203], [984]]);
});

test('Groq key takes priority with GPT-OSS and a strict output schema', async () => {
    const { configuredPlanner } = require('../planner');
    const planner = configuredPlanner({ GROQ_API_KEY: 'fake-groq', OPENAI_API_KEY: 'fake-openai' }, async (url, options) => {
        assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
        assert.equal(options.headers.Authorization, 'Bearer fake-groq');
        const payload = JSON.parse(options.body);
        assert.equal(payload.model, 'openai/gpt-oss-20b');
        assert.equal(payload.reasoning_format, 'hidden');
        assert.equal(payload.response_format.json_schema.strict, true);
        assert.equal(payload.response_format.json_schema.schema.properties.days.items.items.type, 'integer');
        assert.equal(payload.store, undefined);
        return { ok: true, json: async () => ({ choices: [{ message: { content: '{"days":[[73],[203],[984]]}' } }] }) };
    });
    assert.deepEqual(await planner({ allowed: [], spec: standard, revision: false }), [[73], [203], [984]]);
});

test('Groq quota errors never retry a paid provider; template stays available', async t => {
    const { configuredPlanner } = require('../planner');
    const urls = [];
    const createPlan = configuredPlanner({ GROQ_API_KEY: 'fake-groq', OPENAI_API_KEY: 'fake-openai' }, async url => {
        urls.push(url);
        return { ok: false, status: 429 };
    });
    const { plan } = await fixture(t, { createPlan });
    const [status, result] = await plan({});
    assert.equal(status, 200);
    assert.equal(result.mode, 'template');
    assert.deepEqual(urls, ['https://api.groq.com/openai/v1/chat/completions']);
});

test('Gemini takes priority and returns a validated plan through the HTTP route', async t => {
    const { configuredPlanner } = require('../planner');
    const { plan } = await fixture(t, { createPlan: configuredPlanner({
        GEMINI_API_KEY: 'test-gemini', GROQ_API_KEY: 'test-groq', OPENAI_API_KEY: 'test-openai'
    }, async (url, options) => {
        assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
        assert.equal(options.headers['x-goog-api-key'], 'test-gemini');
        const body = JSON.parse(options.body);
        assert.equal(body.generationConfig.responseMimeType, 'application/json');
        assert.equal(body.generationConfig.responseJsonSchema.properties.days.items.items.type, 'integer');
        assert.equal(JSON.parse(body.contents[0].parts[0].text).days, 3);
        return { ok: true, json: async () => ({ candidates: [{
            finishReason: 'STOP', content: { parts: [
                { thought: true, text: 'not the plan' }, { text: '{"days":[[73],[203],[984]]}' }
            ] }
        }] }) };
    }) });
    const [status, result] = await plan({});
    assert.equal(status, 200);
    assert.equal(result.mode, 'ai');
    assert.deepEqual(result.days.map(day => day.exercises.map(exercise => exercise.id)), [[73], [203], [984]]);
});

test('Gemini quota errors do not retry other providers or replace an existing plan', async t => {
    const { configuredPlanner } = require('../planner');
    const urls = [];
    const { plan } = await fixture(t, { createPlan: configuredPlanner({
        GEMINI_API_KEY: 'test-gemini', GROQ_API_KEY: 'test-groq', OPENAI_API_KEY: 'test-openai'
    }, async url => {
        urls.push(url);
        return { ok: false, status: 429 };
    }) });
    const [status, result] = await plan({});
    assert.equal(status, 200);
    assert.equal(result.mode, 'template');
    assert.equal((await plan({ note: 'change the plan', previous: [[73], [203], [984]] }))[0], 503);
    assert.equal(urls.length, 2);
    assert.ok(urls.every(url => url.startsWith('https://generativelanguage.googleapis.com/')));
});

test('plain-language equipment is shown in the form and works without AI', async t => {
    const { url, plan } = await fixture(t);
    const page = await (await fetch(url + '/planner.html')).text();
    assert.match(page, /<textarea[^>]+name="context"/);
    assert.equal((page.match(/<textarea\b/g) || []).length, 1);
    assert.doesNotMatch(page, /name="gear"/);
    const [status, result] = await plan({ equipment: 'I have dumbbells and an incline bench, but no barbell.' });
    assert.equal(status, 200);
    assert.deepEqual(result.gear, ['dumbbell', 'incline bench']);
    assert.ok(result.days.flatMap(day => day.exercises).every(e => !e.gear.includes('barbell')));
    const [blankStatus, blank] = await plan({ equipment: '' });
    assert.equal(blankStatus, 200);
    assert.deepEqual(blank.gear, []);
    assert.equal((await plan({ equipment: 'kettlebells' }))[0], 422);
});

test('the model gets confirmed equipment and cannot plan with excluded gear', async t => {
    let modelInput;
    const { plan } = await fixture(t, { createPlan: async input => {
        modelInput = input;
        return [[73], [203], [1551]];
    } });
    const [status, result] = await plan({ equipment: 'flat bench, dumbbells and barbell, except barbell' });
    assert.equal(status, 200);
    assert.deepEqual(modelInput.spec.gear, ['bench', 'dumbbell']);
    assert.equal(modelInput.allowed.some(e => e.id === 73), false);
    assert.equal(result.mode, 'template');
    assert.ok(result.days.flatMap(day => day.exercises).every(e => !e.gear.includes('barbell')));
});

test('one box accepts commercial gym and all six focus areas', async t => {
    const { plan } = await fixture(t);
    const [status, result] = await plan({
        days: 3, minutes: 30, level: 'beginner',
        focus: ['chest', 'legs', 'back', 'shoulders', 'arms', 'core'],
        gear: [], context: 'I go to a commercial gym and have all standard equipment'
    });
    assert.equal(status, 200);
    assert.equal(result.days.length, 3);
    assert.ok(result.gear.includes('bench') && result.gear.includes('barbell'));
    assert.ok(result.days.every(day => day.minutes <= 30));
});

test('commercial gym preferences still exclude unavailable gear and unwanted exercises', async t => {
    const { plan } = await fixture(t);
    const [status, result] = await plan({
        gear: [], context: 'I have a commercial gym but no bench. Skip lunges.'
    });
    assert.equal(status, 200);
    assert.ok(!result.gear.includes('bench') && !result.gear.includes('incline bench'));
    assert.ok(result.days.flatMap(day => day.exercises).every(e => e.name !== 'Lunges'));
});

test('one-box revision carries forward the last plan gear and respects exclusions', async t => {
    let input;
    const { plan } = await fixture(t, { createPlan: async data => {
        input = data;
        return [[1551], [203], [984]];
    } });
    const [status, result] = await plan({ context: 'No bench.', gear: ['bench', 'barbell', 'dumbbell'], previous: [[73], [203], [984]] });
    assert.equal(status, 200);
    assert.equal(result.mode, 'ai');
    assert.deepEqual(input.spec.gear, ['barbell', 'dumbbell']);
    assert.ok(!input.allowed.some(exercise => exercise.id === 73));
});

test('each routine lists 15 distinct choices and the planner checks gear on new exercises', async t => {
    const catalog = require('../exercise-catalog');
    for (const list of Object.values(catalog)) assert.equal(list.length, 15);
    assert.equal(new Set(Object.values(catalog).flat().map(([id]) => id)).size, 45);
    const { plan } = await fixture(t, { createPlan: async ({ allowed }) => {
        assert.ok(allowed.some(e => e.id === 1218)); // knee push-up
        assert.ok(allowed.some(e => e.id === 1312)); // bodyweight squat
        assert.ok(!allowed.some(e => e.id === 1084)); // dumbbell floor press
        return [[1218, 1312], [2684, 265], [1218, 1740]];
    } });
    const [status, result] = await plan({ gear: [] });
    assert.equal(status, 200);
    assert.equal(result.mode, 'ai');
    assert.equal(result.days.length, 3);
    assert.ok(result.days.every(day => day.exercises.every(e => !e.gear.length)));
});

test('day labels reflect the actual exercise mix in both plan modes', async t => {
    const ai = await fixture(t, { createPlan: async () => [
        [73, 348, 1551, 1185], [475, 355], [203, 458], [1551, 203]
    ] });
    const [status, result] = await ai.plan({
        days: 4, focus: ['chest', 'back', 'legs'], gear: ['barbell', 'bench', 'dumbbell', 'cable', 'pull-up bar']
    });
    assert.equal(status, 200);
    assert.equal(result.mode, 'ai');
    assert.deepEqual(result.days.map(day => day.focusLabel), ['Push', 'Pull', 'Legs & Core', 'Mixed']);

    const template = await fixture(t);
    const [templateStatus, fallback] = await template.plan({ focus: ['legs'], gear: [] });
    assert.equal(templateStatus, 200);
    assert.equal(fallback.mode, 'template');
    assert.ok(fallback.days.every(day => day.focusLabel === 'Legs & Core'));
});

test('named swaps replace the actual exercise and can be limited to one day without calling Gemini', async t => {
    let calls = 0;
    const { plan } = await fixture(t, { createPlan: async () => { calls++; return null; } });
    const previous = [[73, 984], [73, 203], [1551, 1312]];
    const [status, change] = await plan({ gear: standard.gear, previous,
        context: 'Instead of bench press, I want to do knee push ups on day one' });
    assert.equal(status, 200);
    assert.equal(change.mode, 'edited');
    assert.deepEqual(change.days.map(day => day.exercises.map(e => e.id)),
        [[1218, 984], [73, 203], [1551, 1312]]);
    assert.equal(calls, 0);
    const [missing, error] = await plan({ gear: [], previous: [[1551, 984], [1551, 1312], [1551, 265]],
        context: 'Replace Push-Up with Dumbbell Floor Press on Day 1' });
    assert.equal(missing, 422);
    assert.match(error.error, /does not fit the equipment/);
});

test('an unchanged model revision reports no change instead of saving as a success', async t => {
    const previous = [[73, 984], [1551, 203], [1551, 1312]];
    const { plan } = await fixture(t, { createPlan: async () => previous });
    const [status, result] = await plan({ gear: standard.gear, previous, context: 'make this more varied' });
    assert.equal(status, 422);
    assert.match(result.error, /No exercises changed/);
});
