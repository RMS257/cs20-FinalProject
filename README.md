# FORGE Fitness

The original gym site now has a Workout Planner prototype. Start it with Node.js 22 or newer:

    npm start

Open http://localhost:3000 and choose **Workout Planner**. Pick a preset routine, select an exercise, then choose **Get exercise details**. The Node server requests public exercise data from [wger](https://wger.readthedocs.io/en/latest/api/api.html). No API key is needed. The three routines offer 24 exercises. The exercise panel shows equipment, a source link, and a front/back diagram based on wger muscle IDs. Green marks primary muscles and amber marks secondary muscles. Logging a set still works if wger is unavailable.

To demo, look up Bench Press in Upper Body Push and add a set of 8 reps at 95 lb. Pick Overhead Press and add another set. Select **Save workout**, then reopen the session in Workout History. Reload, select Bench Press again, and check the **Last time** note.

Without MongoDB settings, the planner keeps sets in the current browser. With MongoDB configured, the same screen saves sets to the database. Member accounts are available when MongoDB is configured.

Run `npm test` for the Node server tests.

## MongoDB workout history

1. Use a local MongoDB instance or the team's own MongoDB Atlas database.
2. Run `npm ci`, then copy `.env.example` to `.env` and set `MONGODB_URI` and optionally `MONGODB_DB`. Keep `.env` out of Git and do not paste its contents into chat. An Atlas database user should have read/write access only to the project database.
3. Run `npm start`, open the Workout Planner and confirm it says **Saved to MongoDB**. Save a workout, restart the server, then reload in the same browser to reopen it.
4. If deploying on an HTTPS host, set `HOST=0.0.0.0` plus `FORGE_SECURE_COOKIE=1` and `FORGE_PUBLIC_ORIGIN` in the service's environment. Leave the local `.env` on your machine.

The Node server saves each whole workout in `workout_sessions` and returns the latest 20. Previously logged individual sets remain visible under a separate history entry. It scopes queries to a random, HttpOnly browser cookie, stores only a hash of that cookie, and validates the exercise, reps/seconds, and weight before inserting. This describes guest history; signed-in accounts have their own histories. Clearing cookies or using a different browser starts a new history. Old browser-only sets are not uploaded automatically. Use throwaway data until a retention policy is in place.

## Member accounts

With MongoDB configured, open Workout Planner and expand **Sign in or create an account**. Choose a username and a unique password of at least 12 characters. After you save a workout, sign out and sign in from another browser to reopen it. Guest workouts remain separate and are not migrated automatically.

The Node app uses salted scrypt password hashes, expiring server-side sessions, and HTTP-only cookies. Use HTTPS, `FORGE_SECURE_COOKIE=1`, and `FORGE_PUBLIC_ORIGIN` on a deployed host. The in-process sign-in rate limit is intended for a single-instance class demo. Password reset, email verification, and production account administration are not included. Use throwaway credentials for class demos. The public browser-only preview does not collect passwords.
