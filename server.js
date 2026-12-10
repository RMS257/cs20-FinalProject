const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const { configuredPlanner, plannerHandler } = require('./planner');
const { renderPage } = require('./site-pages');
const { memberAccess } = require('./member-auth');
const { exercises, historyHandler } = require('./workout-api');
const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.jpg': 'image/jpeg'
};

function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': mime['.json'], 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
}

function names(items, select) {
    return Array.isArray(items) ? items.map(select).filter(n => typeof n === 'string' && n) : [];
}

function createServer(fetchExercise = fetch, { workoutStore, secureCookie = false, publicOrigin, createPlan, requirePlannerMember = Boolean(publicOrigin) } = {}) {
    const auth = memberAccess(workoutStore?.members, secureCookie, sendJson);
    const history = historyHandler(workoutStore, secureCookie, sendJson, false, workoutStore?.members ? auth : null);
    const sessions = historyHandler(workoutStore, secureCookie, sendJson, true, workoutStore?.members ? auth : null);
    const planner = plannerHandler({ sendJson, createPlan, canUseAI: async req =>
        !requirePlannerMember || Boolean(await auth.identify(req)) });
    return http.createServer(async (req, res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        const route = (req.url || '/').split('?')[0];
        if (req.method === 'POST' && route.startsWith('/api/')) {
            const expectedOrigin = publicOrigin || (secureCookie ? 'https://' : 'http://') + req.headers.host;
            if (req.headers['sec-fetch-site'] === 'cross-site' ||
                (req.headers.origin && req.headers.origin !== expectedOrigin)) {
                return sendJson(res, 403, { error: 'Request must come from the FORGE site.' });
            }
        }
        if (route.startsWith('/api/members/')) return auth.handle(req, res, route);
        if (route === '/api/planner') return planner(req, res).catch(() => {
            if (!res.headersSent && !res.destroyed) sendJson(res, 503, { error: 'Planner temporarily unavailable.' });
        });
        if (route === '/api/workouts') return history(req, res);
        if (route === '/api/workouts/sessions') return sessions(req, res);
        if (req.method !== 'GET') {
            res.setHeader('Allow', 'GET');
            return sendJson(res, 405, { error: 'Method not allowed.' });
        }

        if (route.startsWith('/api/')) {
            const match = /^\/api\/exercises\/([0-9]+)$/.exec(route);
            const id = match ? Number(match[1]) : 0;
            if (!exercises.has(id)) return sendJson(res, 404, { error: 'Exercise not found.' });

            try {
                const result = await fetchExercise('https://wger.de/api/v2/exerciseinfo/' + id + '/', {
                    headers: { Accept: 'application/json' },
                    redirect: 'error',
                    signal: AbortSignal.timeout(6000)
                });
                if (!result.ok) throw new Error('wger lookup failed');
                const exercise = await result.json();
                if (exercise.id !== id) throw new Error('Unexpected exercise response');
                return sendJson(res, 200, {
                    muscles: names(exercise.muscles, entry => entry.name_en || entry.name),
                    secondaryMuscles: names(exercise.muscles_secondary, entry => entry.name_en || entry.name),
                    primaryIds: Array.isArray(exercise.muscles) ? exercise.muscles.map(entry => entry.id).filter(Number.isInteger) : [],
                    secondaryIds: Array.isArray(exercise.muscles_secondary) ? exercise.muscles_secondary.map(entry => entry.id).filter(Number.isInteger) : [],
                    equipment: names(exercise.equipment, entry => entry.name),
                    source: 'https://wger.de/api/v2/exerciseinfo/' + id + '/'
                });
            } catch {
                return sendJson(res, 502, { error: 'Exercise details are temporarily unavailable. You can still log a set.' });
            }
        }

        try {
            const query = (req.url || '').split('?').slice(1).join('?');
            const page = await renderPage(route, new URLSearchParams(query));
            if (page !== null) {
                res.writeHead(200, { 'Content-Type': mime['.html'] });
                return res.end(page);
            }
        } catch {
            return sendJson(res, 500, { error: 'Page unavailable.' });
        }

        const file = route.slice(1);
        // Serve only public assets; server modules and view files are not public routes.
        const ext = path.extname(file);
        if (!/^[a-z0-9-]+\.(css|jpg)$/.test(file) &&
            !['script.js', 'workout.js', 'planner-page.js', 'muscle-diagram.js', 'exercise-catalog.js'].includes(file)) {
            return sendJson(res, 404, { error: 'Page not found.' });
        }
        try {
            const body = await fs.readFile(path.join(__dirname, file));
            res.writeHead(200, { 'Content-Type': mime[ext] });
            return res.end(body);
        } catch (error) {
            return sendJson(res, error.code === 'ENOENT' ? 404 : 500, { error: 'Page unavailable.' });
        }
    });
}

async function start() {
    const { loadEnvFile } = require('node:process');
    try {
        loadEnvFile();
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    const uri = process.env.MONGODB_URI;
    const secureCookie = process.env.FORGE_SECURE_COOKIE === '1';
    const publicOrigin = process.env.FORGE_PUBLIC_ORIGIN;
    const host = process.env.HOST || '127.0.0.1';
    if (uri && !['127.0.0.1', 'localhost', '::1'].includes(host) &&
        (!secureCookie || !publicOrigin?.startsWith('https://'))) {
        throw new Error('Non-local member accounts require HTTPS and FORGE_PUBLIC_ORIGIN.');
    }
    if (publicOrigin && new URL(publicOrigin).origin !== publicOrigin) throw new Error('Invalid public origin.');
    const workoutStore = uri ? await require('./mongo-workouts').openMongoWorkouts(
        uri, process.env.MONGODB_DB || 'forge_fitness_demo'
    ) : undefined;
    const port = Number(process.env.PORT || 3000);
    const server = createServer(fetch, {
        workoutStore,
        secureCookie,
        publicOrigin,
        createPlan: configuredPlanner(process.env),
        requirePlannerMember: Boolean(publicOrigin) || !['127.0.0.1', 'localhost', '::1'].includes(host)
    });
    for (const signal of ['SIGTERM', 'SIGINT']) {
        process.once(signal, () => server.close(async () => {
            await workoutStore?.close();
        }));
    }
    server.listen(port, host, () => {
        console.log('FORGE Fitness: http://localhost:' + port +
            ' (' + (workoutStore ? 'MongoDB history' : 'browser-only history') + ')');
    });
}

if (require.main === module) {
    start().catch(() => {
        console.error('Could not start FORGE Fitness. Check the local settings and MongoDB connection if configured.');
        process.exitCode = 1;
    });
}

module.exports = { createServer };
