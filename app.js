// Macro Summary app: reads reports/index.json, reports/<date>/meta.json and status/latest.json
// (all written by scripts/publish.py in the private engine repo). No external libraries.
"use strict";

// id, name, short tag, role, sources; colours for the floor (shirt, shade, skin, hair)
const AGENTS = [
  ["capo", "Capo", "Capo", "Editor-in-chief: plans the day, reviews every draft, writes page 1, approves.", "All drafts · memory · official CB calendars", "#1F3A5F", "#162B47", "#E7B98F", "#3B2A20"],
  ["macro-news", "Macro news", "News", "Top 5 stories and data released vs expected.", "Official releases (BLS, BEA, Eurostat, ONS, e-Stat) · Reuters, FT", "#3B82C4", "#2C6399", "#F1C7A1", "#2B2B2B"],
  ["central-banks", "Central banks", "CBs", "Fed · ECB · BoE · BoJ: odds of cut/hold/hike, paths, speeches, desk model.", "Fed, ECB, BoE, BoJ · Atlanta Fed MPT · Kalshi", "#7A5AC8", "#5D44A0", "#D9A27A", "#5A3A22"],
  ["calendar", "Calendar", "Cal", "Two-week calendar: consensus, previous, 6-month trend, surprise read.", "Nasdaq · ForexFactory · ONS · official CB calendars", "#E07A3F", "#B65F2E", "#F3CCAA", "#8B5A2B"],
  ["growth-cycle", "Growth & cycle", "Growth", "Nowcasts, PMIs and inflation regime for the four zones.", "GDPNow · NY Fed · PMIs · FRED/ALFRED", "#2FA36B", "#238052", "#C98E66", "#1E1E1E"],
  ["bonds", "Bonds", "Bonds", "Curves, spreads, auctions, term premium, curve regime.", "FRED · Bundesbank · Borsa Italiana · TreasuryDirect · MoF", "#C9962B", "#A27822", "#F0C8A0", "#6B4423"],
  ["currencies", "Currencies", "FX", "G10 FX: movers, volatility, intervention risk, views.", "Twelve Data · ECB · MUFG · Scotiabank · Westpac IQ", "#1FA3A3", "#178080", "#E3B58C", "#2E2E2E"],
  ["commodities", "Commodities", "Cmdty", "Energy, metals, supply, flows and views.", "EIA · AGSI+ · CFTC · WGC · ABN AMRO", "#B0473B", "#8C372E", "#D7A07B", "#4A3020"],
  ["analysts-risks", "Views & risks", "Views", "Three views worth reading, bull vs bear, risks.", "Bank research (≥2 institutions) · tier-B press", "#D45A8C", "#AA4670", "#F2CFB0", "#7A4B2A"],
  ["narrative", "Narrative", "Story", "The story of the day and the dominant narrative.", "All approved drafts", "#5B6BD6", "#4552AD", "#E9BE98", "#3A2618"],
  ["fact-checker", "Fact-checker", "Check", "Checks every claim against the snapshot and the source.", "Snapshot · second sources · original pages", "#5E6B7E", "#48546A", "#CF9A72", "#222222"],
  ["layout", "Layout", "Layout", "Renders HTML and PDF, checks pages and exhibits.", "report/render.py · layout checks", "#8C9A3C", "#6E7A2E", "#F0C9A6", "#5B3B23"],
].map(([id, name, short, role, sources, color, shade, skin, hair]) => ({id, name, short, role, sources, color, shade, skin, hair}));
const SPECIALISTS = AGENTS.slice(1, 9).map(a => a.id);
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
  const k10 = (meta.key_numbers || []).find(k => /US 10Y/.test(k.label));
  if (k10) Office.ticker(floorEl, `US10Y ${k10.value}`);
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
const PHASE_LABEL = {collect: "Collecting data", plan: "Planning", specialists: "Specialists writing", review: "Capo reviewing",
  narrative: "Narrative", factcheck: "Fact-check", page1: "Page 1", layout: "Layout", publish: "Publishing", memory: "Memory", done: "Done", failed: "Failed"};
let STATUS = null, PICKED = null, STATES = {};
const floorEl = $("#floor");
Office.build(floorEl, AGENTS, id => pick(PICKED === id ? null : id));

function agentStates(lines) {
  const last = lines[lines.length - 1];
  const phase = last ? last.phase : null;
  const live = !!phase && !["done", "failed"].includes(phase) && (Date.now() - new Date(last.t)) < 3 * 3600e3;
  const reached = new Set(lines.map(l => l.phase));
  const after = p => ORDER.indexOf(phase) > ORDER.indexOf(p);
  const st = {};
  for (const a of AGENTS) {
    const own = {narrative: "narrative", "fact-checker": "factcheck", layout: "layout"}[a.id];
    let s = "idle";
    if (phase === "done") s = "done";
    else if (live && (PHASE_BUSY[phase] || []).includes(a.id)) s = "working";
    else if (SPECIALISTS.includes(a.id) && reached.has("specialists") && after("specialists")) s = "done";
    else if (own && reached.has(own) && after(own)) s = "done";
    if (phase === "failed" && a.id === "capo") s = "failed";
    st[a.id] = s;
  }
  return {st, phase, live, last};
}

function drawFloor(status) {
  STATUS = status;
  const lines = (status && status.lines) || [];
  const {st, phase, live, last} = agentStates(lines);
  STATES = st;
  Office.update(floorEl, st, PICKED);
  // phase stepper
  const steps = ORDER.slice(0, -1);
  const cur = phase === "done" ? steps.length : steps.indexOf(phase);
  $("#steps").innerHTML = steps.map((p, i) => `<span class="${i < cur || phase === "done" ? "ok" : i === cur ? (live ? "now" : "stop") : ""}" title="${esc(PHASE_LABEL[p])}"></span>`).join("");
  const pill = $("#run-pill");
  if (!last) {
    pill.className = "pill"; pill.textContent = "idle";
    $("#run-line").textContent = "Desk at rest. The morning run starts at 05:00 CET on weekdays.";
  } else {
    pill.className = "pill " + (live ? "live" : phase === "done" ? "ok" : phase === "failed" ? "bad" : "");
    pill.textContent = live ? PHASE_LABEL[phase] || phase : phase === "done" ? "done" : phase === "failed" ? "failed" : "stopped";
    $("#run-line").textContent = `${status.date} · ${cet(last.t)} CET — ${last.msg || ""}`;
  }
  $("#chips").innerHTML = AGENTS.map(a => `<button class="chip ${st[a.id]}${PICKED === a.id ? " on" : ""}" data-id="${a.id}">
      <i style="background:${a.color}"></i>${esc(a.name)}<b></b></button>`).join("");
  $("#chips").querySelectorAll(".chip").forEach(b => b.onclick = () => pick(PICKED === b.dataset.id ? null : b.dataset.id));
  $("#timeline").innerHTML = lines.slice().reverse().map(l =>
    `<li><span class="t">${esc(cet(l.t))}</span><span class="p">${esc(PHASE_LABEL[l.phase] || l.phase)}</span><span class="m">${esc(l.msg)}</span></li>`).join("");
  renderCard();
  return live;
}

function pick(id) {
  PICKED = id;
  Office.update(floorEl, STATES, PICKED);
  document.querySelectorAll("#chips .chip").forEach(b => b.classList.toggle("on", b.dataset.id === id));
  renderCard();
  // phones: zoom on the agent so the figure is readable; wide screens keep the whole floor
  Office.focus(floorEl, id, innerWidth < 700 ? 2.3 : 1);
  if (id && innerWidth >= 700) $("#agent-card").scrollIntoView({block: "nearest", behavior: "smooth"});
}

function renderCard() {
  const card = $("#agent-card");
  const a = AGENTS.find(x => x.id === PICKED);
  if (!a) { card.hidden = true; return; }
  const s = STATES[a.id] || "idle";
  const lines = ((STATUS && STATUS.lines) || []).filter(l => l.agent === a.id ||
    (a.id !== "capo" && ((SPECIALISTS.includes(a.id) && l.phase === "specialists") ||
      ({narrative: "narrative", "fact-checker": "factcheck", layout: "layout"}[a.id] === l.phase))));
  const label = {idle: "at rest", working: "working", done: "done today", failed: "failed"}[s];
  card.hidden = false;
  card.innerHTML = `<div class="ac-head"><i style="background:${a.color}"></i><div><h3>${esc(a.name)}</h3>
      <span class="pill ${s === "working" ? "live" : s === "done" ? "ok" : s === "failed" ? "bad" : ""}">${label}</span></div>
      <button class="x" aria-label="Close">&times;</button></div>
    <p>${esc(a.role)}</p><p class="muted"><b>Sources</b> · ${esc(a.sources)}</p>
    ${lines.length ? `<ol class="timeline">${lines.slice().reverse().map(l => `<li><span class="t">${esc(cet(l.t))}</span><span class="p">${esc(PHASE_LABEL[l.phase] || l.phase)}</span><span class="m">${esc(l.msg)}</span></li>`).join("")}</ol>`
                   : `<p class="muted">No activity logged for this desk in the latest run.</p>`}`;
  card.querySelector(".x").onclick = () => pick(null);
}

async function loadStatus() {
  const live = drawFloor(await get("status/latest.json"));
  setTimeout(loadStatus, live ? 60e3 : 300e3);   // Pages rebuilds in ~1 min; no point polling faster
}

loadReports();
loadStatus();
