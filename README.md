# Workout Tracker

A small app for logging sets and reps at the gym, one-handed on a phone.

**Open the app: https://atif0703.github.io/workout-tracker/**

- Start a workout, add exercises and tick off each set. Weight and reps are filled in from last time.
- A rest timer starts after each set.
- Each exercise shows your recent sessions and a chart of your progress.
- It works offline and can be installed on a phone's home screen.

## Run, test and build

You need [Node.js](https://nodejs.org) 22 (22.13 or later), 24, or 26 and newer.

```bash
npm install
npm run dev      # development server
npm test         # tests
npm run lint     # code checks
npm run build    # production build, in dist/
npm run preview  # serve that build on this computer
```

Offline use and installing only work in a production build, not with `npm run dev`.

## Your data

Everything is stored in the browser on your device. There is no account and no server, so
nothing is backed up or shared between devices. Removing the app or clearing the browser's
data deletes your workouts.

To keep a copy, open **Settings** and tap **Export CSV**. The file opens in any spreadsheet.
The app cannot read it back in.

## Put it on your phone

Open https://atif0703.github.io/workout-tracker/ on your phone once while online, then:

- **iPhone:** in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** in Chrome, open the **⋮** menu, then tap **Install app** or **Add to Home screen**.

On an iPhone the home screen app may keep its data apart from Safari, so log your workouts
in the one you installed.

## Publishing

Every change to `main` is checked and, if the tests pass, published with GitHub Pages
(`.github/workflows/deploy.yml`). To host your own copy elsewhere, upload the contents of
`dist/` to any static web host that uses **HTTPS**. A folder of a site works too; open it
with the `/` at the end of its address.

## Updates

When a new version is published, the app downloads it in the background the next time you
open it online. It is used once the app has been fully closed and opened again, so a workout is
never interrupted. Your data stays.
