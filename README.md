# Macro Summary — app

Daily rates & policy briefing, published here at ~07:45 CET by the (private) Macro Desk engine.

- `index.html`, `app.js`, `app.css`: the app (Today · Desk · Archive), served by GitHub Pages.
- `reports/<date>/`: the edition (HTML, PDF, `meta.json`); `reports/index.json` lists them.
- `status/latest.json`: live status of the morning run (drives the Desk view).

Everything here is written by `scripts/publish.py` in the engine repo. Raw market data, drafts and
internal notes are never published. Not investment advice.

## Versioning (14 Dec 2026)
On every change to app.js / app.css / index.html bump the same version string in three places: `APP_V` in app.js,
`version.json` and the `?v=` of app.js and app.css in index.html. The app checks `version.json` (no cache) at start
and when it returns to the foreground, and reloads itself once when a newer version is published (iPhone home-screen
apps otherwise keep an old page).
