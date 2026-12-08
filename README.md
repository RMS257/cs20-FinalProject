# FORGE Fitness

The original gym site now has a Workout Planner prototype. Start it with Node.js 22 or newer:

    npm start

Open http://localhost:3000 and choose **Workout Planner**. Pick a preset routine, select an exercise, then choose **Get exercise details**. The Node server requests public exercise data from [wger](https://wger.readthedocs.io/en/latest/api/api.html). No API key is needed. The three routines offer 24 exercises. The exercise panel shows equipment, a source link, and a front/back diagram based on wger muscle IDs. Green marks primary muscles and amber marks secondary muscles. Logging a set still works if wger is unavailable.

To demo, look up Bench Press under Upper Body Push, enter 8 reps and 95 lb, save, then reload the page and check that the entry is in Workout History.

Without MongoDB settings, the planner keeps sets in the current browser. With MongoDB configured, the same screen saves sets to the database. Member accounts are not included yet.

Run `npm test` for the Node server tests.

## MongoDB workout history

1. Use a local MongoDB instance or the team's own MongoDB Atlas database.
2. Run `npm ci`, then copy `.env.example` to `.env` and set `MONGODB_URI` and optionally `MONGODB_DB`. Keep `.env` out of Git and do not paste its contents into chat. An Atlas database user should have read/write access only to the project database.
3. Run `npm start`, open the Workout Planner and confirm it says **Saved to MongoDB**. Log a set, restart the server, then reload in the same browser to see the saved set.
4. If deploying on an HTTPS host, set `HOST=0.0.0.0` and `FORGE_SECURE_COOKIE=1` in the service's environment. Leave the local `.env` on your machine.

The Node server saves each set in `workout_sets` and returns the latest 20. It scopes queries to a random, HttpOnly browser cookie, stores only a hash of that cookie, and validates the exercise, reps/seconds, and weight before inserting. This is isolated demo history, not member authentication. Clearing cookies or using a different browser starts a new history. Old browser-only sets are not uploaded automatically. Use throwaway data until member accounts and a retention policy are in place.
