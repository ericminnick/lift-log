# Lift log

A weightlifting workout log that installs on an Android phone and works with no internet.

Workouts are stored only in the browser on the device that logged them. Nothing is uploaded. If you turn on Garmin sync, the app reads new workouts from your own private repository with a token you type into it, which stays on that device: never commit a key or token here. No workout data belongs in this repository. Use **Save backup** in the app to keep a copy.

There is no build step: it is one HTML page, a reader for Garmin `.fit` files (`garmin.js`), optional Garmin sync (`sync.js`), a service worker (`sw.js`) and a manifest. After changing any file, raise `VERSION` in `sw.js` and `APP` in `index.html` so installed copies update.

Fonts: Barlow and Barlow Condensed, SIL Open Font License 1.1 (`fonts/LICENSE.txt`).
