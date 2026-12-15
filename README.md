# FORGE Fitness

The original gym site now has a Workout Planner prototype. Start it with Node.js 22 or newer:

    npm start

Open http://localhost:3000. Choose **Workout Planner** to generate a week or **Workout Log** to record one. In the Workout Log, pick a preset routine, select an exercise, then choose **Get exercise details**. The Node server requests public exercise data from [wger](https://wger.readthedocs.io/en/latest/api/api.html). No API key is needed. Each routine offers 15 exercise choices, for 45 total. The exercise panel shows equipment, a source link, and a front/back diagram based on wger muscle IDs. Green marks primary muscles and amber marks secondary muscles. Logging a set still works if wger is unavailable.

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

## Conversational workout planner

1. Run `npm ci` (Node 22+). For the demo, [create a Gemini API key](https://aistudio.google.com/apikey) in a Free Tier project with billing off. Add `GEMINI_API_KEY` to the server environment or your local gitignored `.env`. FORGE uses Gemini 3.5 Flash-Lite. Keep the key out of browser code and Git. Existing Groq and OpenAI configurations still work when the earlier keys are unset: FORGE checks Gemini, then Groq, then OpenAI. It never retries a failed AI request with a different provider.
2. Run `npm start`, then open **Workout Planner**. Choose three 30-minute sessions, chest and legs, and type “I have a flat bench, a barbell and dumbbells” in Equipment and preferences. FORGE maps supported names to its catalog before the model plans the workouts. Generate the plan. If there is bench-dependent work, type “I no longer have a bench. Push-ups are okay.” and select **Revise current plan**. Click an exercise to load its muscle diagram and log a set. Try “skip lunges” for an explicit movement exclusion.
3. Node sends preferences and allowed catalog items to the provider, not the workout log or account history. Use sample preferences, not personal or medical details, for the class demo. It checks IDs, required equipment, week length, focus and estimated time before displaying the result. Rest and training times are estimates. Signed-in members automatically save their latest valid plan and can return to revise it. The database stores the plan and workout settings, not the free-text prompt. Guest plans stay on the page, and logged workouts remain a separate history.
4. No key, provider failure, or free-tier rate limit: a new request can return a clearly labeled template using the recognized equipment and exclusions. A template may not follow every preference. A failed revision leaves the existing plan unchanged. Injury-related requests are redirected to a qualified professional instead of being sent for workout advice.
5. For hosted AI, configure MongoDB/sign-in and HTTPS as above. Non-loopback access to the model requires member sign-in. The demo has per-process request limits; for public deployment, set a billing budget and production-grade rate limits. Keep the app on a private demo host unless you intend public access.

`npm test` covers the planner via the HTTP route with a fake model and never charges an API key.

## How Node renders the original site

The server renders the home, About, Explore, Classes, Memberships, Reviews,
FAQ, Contact, Planner and Workout Log pages. `site-pages.js` combines each
template in `views/` with one shared header, navigation and footer. Old
`.html` URLs still work, but they are Node routes now, not files served to
the browser. The browser still receives HTML, CSS and JavaScript.

The Classes page demonstrates server-side rendering with data: the form sends
a day to Node, Node filters `classes.json`, and the response already contains
the matching cards. Node also renders the review cards directly from
`views/reviews.json`. Filtering and review content work with browser
JavaScript disabled. Interactive workout features still use JavaScript to call
the existing Node API.
