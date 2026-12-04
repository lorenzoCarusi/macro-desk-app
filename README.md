# Macro Summary — app

Daily rates & policy briefing, published here at ~07:45 CET by the (private) Macro Desk engine.

- `index.html`, `app.js`, `app.css`: the app (Today · Desk · Archive), served by GitHub Pages.
- `reports/<date>/`: the edition (HTML, PDF, `meta.json`); `reports/index.json` lists them.
- `status/latest.json`: live status of the morning run (drives the Desk view).

Everything here is written by `scripts/publish.py` in the engine repo. Raw market data, drafts and
internal notes are never published. Not investment advice.
