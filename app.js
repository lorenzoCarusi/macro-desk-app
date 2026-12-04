// Macro Summary app: reads reports/index.json, reports/<date>/meta.json and status/latest.json
// (all written by scripts/publish.py in the private engine repo). No external libraries.
"use strict";

const AGENTS = [
  ["capo", "Capo", "Editor-in-chief: plans, reviews, writes page 1"],
  ["macro-news", "Macro news", "Top stories, released vs expected"],
  ["central-banks", "Central banks", "Fed · ECB · BoE · BoJ odds and paths"],
  ["calendar", "Calendar", "Two-week calendar, CB decisions"],
  ["growth-cycle", "Growth & cycle", "Nowcasts, PMIs, inflation regime"],
  ["bonds", "Bonds", "Curves, spreads, auctions"],
  ["currencies", "Currencies", "G10 FX, vol, intervention risk"],
  ["commodities", "Commodities", "Energy, metals, supply"],
  ["analysts-risks", "Views & risks", "Street views, bull vs bear"],
  ["narrative", "Narrative", "The story of the day"],
  ["fact-checker", "Fact-checker", "Every claim vs source"],
  ["layout", "Layout", "HTML + PDF, page checks"],
];
const SPECIALISTS = AGENTS.slice(1, 9).map(a => a[0]);
// which desks are busy in each phase (the Capo is busy whenever a run is live)
const PHASE_BUSY = {
  collect: ["capo"], plan: ["capo"], specialists: ["capo", ...SPECIALISTS], review: ["capo"],
  narrative: ["capo", "narrative"], factcheck: ["capo", "fact-checker"], page1: ["capo"],
  layout: ["capo", "layout"], publish: ["capo"], memory: ["capo"],
};
const ORDER = ["collect", "plan", "specialists", "review", "narrative", "factcheck", "page1", "layout", "publish", "memory", "done"];

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const get = p => fetch(`${p}?v=${Date.now()}`, {cache: "no-store"}).then(r => r.ok ? r.json() : null).catch(() => null);
const fmtDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short", year: "numeric"});
const cet = iso => new Date(iso).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome"});

// ---------------------------------------------------------------- routing
// #            today          #office   the desk          #archive   archive
// #read/<date> the report inside the app (iframe), with Back, PDF and open-in-window
const TABS = ["today", "office", "archive"];
let lastTab = "today";

function show(view) {
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", b.dataset.view === view));
  document.querySelectorAll(".view").forEach(v => v.hidden = v.id !== view);
  if (TABS.includes(view)) lastTab = view;
}

function openReader(date, edition) {
  const base = `reports/${date}/`;
  const frame = $("#reader-frame");
  if (frame.dataset.date !== date) { frame.src = base + "macro-summary.html"; frame.dataset.date = date; }
  $("#reader-title").textContent = fmtDate(date) + (edition && edition !== "daily" ? " · " + edition : "");
  $("#reader-pdf").href = base + "macro-summary.pdf";
  $("#reader-open").href = base + "macro-summary.html";
  show("reader");
  document.title = `Macro Summary · ${date}`;
}

const EDITIONS = {};
function route() {
  const h = location.hash.slice(1);
  const m = h.match(/^read\/(\d{4}-\d{2}-\d{2})$/);
  if (m) return openReader(m[1], EDITIONS[m[1]]);
  document.title = "Macro Summary";
  show(TABS.includes(h) ? h : "today");
}
document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => { location.hash = b.dataset.view === "today" ? "" : b.dataset.view; });
// Back returns to the page the reader was opened from; on a direct link (e.g. from Telegram) it goes to Today.
let openedInApp = false;
$("#reader-back").onclick = () => { if (openedInApp) history.back(); else location.hash = ""; };
window.addEventListener("hashchange", e => {
  openedInApp = /#read\//.test(location.hash) && !/#read\//.test(new URL(e.oldURL).hash);
  route();
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#reader").hidden) $("#reader-back").click(); });
route();

// ---------------------------------------------------------------- today + archive
function links(r) {
  const base = `reports/${r.date}/`;
  return `<a class="btn primary" href="#read/${r.date}">Read the report</a>` +
         (r.pdf ? `<a class="btn" href="${base}macro-summary.pdf" target="_blank" rel="noopener">PDF${r.sheets ? ` · ${r.sheets} pages` : ""}</a>` : "");
}

async function loadReports() {
  const idx = await get("reports/index.json");
  const list = (idx && idx.reports) || [];
  if (!list.length) { $("#lead").innerHTML = `<p class="muted">No edition published yet.</p>`; return; }
  const r = list[0];
  const meta = await get(`reports/${r.date}/meta.json`) || r;
  const late = meta.status && meta.status !== "done";
  $("#lead").innerHTML = `<div class="date">${esc(fmtDate(r.date))}${r.edition && r.edition !== "daily" ? " · " + esc(r.edition) : ""}</div>
    <h2>${esc(meta.headline || "Macro Summary")}</h2>
    ${late ? `<p><span class="pill bad">${esc(meta.status)}</span> ${esc(meta.status_note || "")}</p>` : ""}
    <div class="actions">${links(r)}</div>`;
  $("#kpis").innerHTML = (meta.key_numbers || []).map(k => {
    const ch = String(k.change ?? ""), dir = /^\+/.test(ch) ? "up" : (/^[-−]/.test(ch) ? "down" : "");
    return `<div class="kpi"><div class="l">${esc(k.label)}</div><div class="v">${esc(k.value)}</div>
      <div class="c ${dir}">${esc(ch)}</div><div class="r">${esc(k.read)}</div></div>`;
  }).join("");
  const wc = meta.what_changed || [];
  $("#changed").hidden = !wc.length;
  $("#changed").innerHTML = `<h2>What changed</h2><ul class="changed">${wc.map(w =>
    `<li><span class="tag">${esc(w.tag)}</span>${esc(w.text)}${w.why ? ` <span class="muted">— ${esc(w.why)}</span>` : ""}</li>`).join("")}</ul>`;
  $("#reports").innerHTML = list.map(x => `<li><span class="d">${esc(fmtDate(x.date))}</span>
    <span class="h">${esc(x.headline || "")}</span>
    <span class="links"><a href="#read/${x.date}">Read</a>${x.pdf ? `<a href="reports/${x.date}/macro-summary.pdf" target="_blank" rel="noopener">PDF</a>` : ""}</span></li>`).join("");
  list.forEach(x => EDITIONS[x.date] = x.edition);
  if (!$("#reader").hidden) route();   // refresh the reader title once editions are known
}

// ---------------------------------------------------------------- the desk
function drawFloor(st) {
  const lines = (st && st.lines) || [];
  const last = lines[lines.length - 1];
  const phase = last ? last.phase : null;
  const live = phase && !["done", "failed"].includes(phase) && (Date.now() - new Date(last.t)) < 3 * 3600e3;
  const reached = new Set(lines.map(l => l.phase));
  const busy = new Set(live ? (PHASE_BUSY[phase] || []) : []);
  const doneAgent = a => {
    if (phase === "done") return true;
    if (SPECIALISTS.includes(a)) return ORDER.indexOf(phase) > ORDER.indexOf("specialists");
    const own = {narrative: "narrative", "fact-checker": "factcheck", layout: "layout"}[a];
    return own ? reached.has(own) && ORDER.indexOf(phase) > ORDER.indexOf(own) : false;
  };
  $("#floor").innerHTML = AGENTS.map(([id, name, what]) => {
    const cls = phase === "failed" && busy.size === 0 && id === "capo" ? "failed" : busy.has(id) ? "working" : doneAgent(id) ? "done" : "";
    return `<div class="desk ${id === "capo" ? "capo" : ""} ${cls}"><span class="lamp"></span><div class="screen"></div>
      <div><div class="who">${esc(name)}</div><div class="what">${esc(what)}</div></div></div>`;
  }).join("");
  const pill = $("#run-pill");
  if (!last) { pill.className = "pill"; pill.textContent = "idle"; $("#run-line").textContent = "No run recorded yet."; }
  else {
    pill.className = "pill " + (live ? "live" : phase === "done" ? "ok" : phase === "failed" ? "bad" : "");
    pill.textContent = live ? phase : phase === "done" ? "done" : phase === "failed" ? "failed" : "stopped";
    $("#run-line").textContent = `${st.date} run · last update ${cet(last.t)} CET — ${last.msg || ""}`;
  }
  $("#timeline").innerHTML = lines.slice().reverse().map(l =>
    `<li><span class="t">${esc(cet(l.t))}</span><span class="p">${esc(l.phase)}</span><span class="m">${esc(l.msg)}</span></li>`).join("");
  return live;
}

async function loadStatus() {
  const live = drawFloor(await get("status/latest.json"));
  setTimeout(loadStatus, live ? 60e3 : 300e3);   // Pages rebuilds in ~1 min; no point polling faster
}

loadReports();
loadStatus();
