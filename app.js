// Macro Summary app: reads reports/index.json, reports/<date>/meta.json and status/latest.json
// (all written by scripts/publish.py in the private engine repo). No external libraries.
"use strict";

// Self-update (user, 14 Dec 2026): iPhone home-screen apps keep an old index.html. On start and whenever the app
// comes back to the foreground, compare APP_V with version.json (never cached); if a newer version is published,
// reload once from a fresh URL. Bump APP_V, version.json and the ?v= in index.html together on every app change.
const APP_V = "20261215a";
async function checkVersion() {
  try {
    const r = await fetch(`version.json?ts=${Date.now()}`, {cache: "no-store"});
    if (!r.ok) return;
    const v = (await r.json()).v;
    if (!v || v === APP_V || sessionStorage.getItem("reloadedFor") === v) return;
    sessionStorage.setItem("reloadedFor", v);
    location.replace(`${location.pathname}?r=${encodeURIComponent(v)}${location.hash}`);
  } catch (e) { /* offline: keep the current version */ }
}
checkVersion();
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkVersion(); });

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
  ["research", "Research", "Research", "Your FOMC model: updates your Excel around Taylor rule v3, re-estimates it after each FOMC and researches improvements (nightly and in research sessions).", "ALFRED vintages · FRED curve · Atlanta Fed MPT · fed funds futures · literature", "#0E7C86", "#0A5F67", "#E3B58C", "#2A2A2A"],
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
let POLICY = null;
let DKW = null, DKW_H = "10y";
const get = p => fetch(`${p}?v=${Date.now()}`, {cache: "no-store"}).then(r => r.ok ? r.json() : null).catch(() => null);
const fmtDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short", year: "numeric"});
const cet = iso => new Date(iso).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome"});

// ---------------------------------------------------------------- routing
// #            today          #office   the desk          #archive   archive
// #read/<date> the report inside the app (iframe), with Back, PDF and open-in-window
const TABS = ["today", "fed", "dkw", "notes", "office", "archive"];
let lastTab = "today";

function show(view) {
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", b.dataset.view === view));
  document.querySelectorAll(".view").forEach(v => v.hidden = v.id !== view);
  if (TABS.includes(view)) lastTab = view;
}

function openReader(date, edition, section) {
  const base = `reports/${date}/`;
  const frame = $("#reader-frame");
  const want = base + "macro-summary.html" + (section ? `#s${section}` : "");
  if (frame.dataset.src !== want) {
    if (frame.dataset.date === date && section && frame.contentWindow) {
      try { frame.contentWindow.document.getElementById(`s${section}`).scrollIntoView(); } catch (e) { frame.src = want; }
    } else frame.src = want;
    frame.dataset.date = date; frame.dataset.src = want;
  }
  $("#reader-title").textContent = fmtDate(date) + (edition && edition !== "daily" ? " · " + edition : "");
  $("#reader-pdf").href = base + "macro-summary.pdf";
  $("#reader-open").href = base + "macro-summary.html";
  show("reader");
  document.title = `Macro Summary · ${date}`;
}

const EDITIONS = {};
function route() {
  const h = location.hash.slice(1);
  const m = h.match(/^read\/(\d{4}-\d{2}-\d{2})(?:\/s(\d+))?$/);
  if (m) return openReader(m[1], EDITIONS[m[1]], m[2]);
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
  renderCalendar(meta.calendar);
  renderNotes(meta, r.date);
  POLICY = await get("status/policy.json");
  renderPolicy(meta.policy);
  DKW = await get("status/dkw.json");
  renderDkw();
  $("#reports").innerHTML = list.map(x => `<li><span class="d">${esc(fmtDate(x.date))}</span>
    <span class="h">${esc(x.headline || "")}</span>
    <span class="links"><a href="#read/${x.date}">Read</a>${x.pdf ? `<a href="reports/${x.date}/macro-summary.pdf" target="_blank" rel="noopener">PDF</a>` : ""}</span></li>`).join("");
  list.forEach(x => EDITIONS[x.date] = x.edition);
  if (!$("#reader").hidden) route();   // refresh the reader title once editions are known
}

// ---------------------------------------------------------------- notes (one message per desk)
const tagged = s => esc(s)
  .replace(/\[(DATA|VIEW|SYNTH)\]/g, '<span class="tag t-$1">$1</span>')
  .replace(/(^|\.\s)(DATA|VIEW|SYNTH):\s/g, '$1<span class="tag t-$2">$2</span>');
const initials = n => n.split(/[\s&]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();

// [cN] references -> small numbered markers coloured by tag (D/V/S), sources listed on demand
function prose(text, refs, order) {
  return esc(text).replace(/\s*\[([a-z]{1,2}\d+)\]/g, (m, id) => {
    const r = refs && refs[id];
    if (!r) return "";
    if (!order.includes(id)) order.push(id);
    return `<sup class="m ${(r.tag || "D")[0].toLowerCase()}">${order.indexOf(id) + 1}</sup>`;
  });
}
function sourcesList(refs, order) {
  if (!order.length) return "";
  return `<details class="srcs"><summary>Sources (${order.length})</summary><ol>${order.map(id => {
    const r = refs[id]; return `<li><span class="tag t-${esc(r.tag)}">${esc(r.tag)}</span>${esc(r.who)}${r.date ? `, ${esc(r.date)}` : ""}</li>`;
  }).join("")}</ol></details>`;
}
function paragraphs(list, refs, order) {
  return (list || []).map(p => typeof p === "string" ? `<p>${prose(p, refs, order)}</p>`
    : p && p.h ? `<h4>${esc(p.h)}</h4>` : `<p>${prose((p && p.text) || "", refs, order)}</p>`).join("");
}

function renderNotes(meta, date) {
  const notes = meta.notes || [];
  $("#notes-sub").textContent = notes.length
    ? `${fmtDate(date)} · the opening of each part of the report, in report order`
    : "Notes arrive with the next edition.";
  $("#feed").innerHTML = notes.map(n => {
    const a = AGENTS.find(x => x.id === n.agent) || {name: n.agent, color: "#5B6878", role: ""};
    const capo = n.agent === "capo", order = [];
    let body;
    if (capo) {
      body = `${n.kicker ? `<div class="kick">${esc(n.kicker)}</div>` : ""}<p class="lead-line">${esc(n.title)}</p>
        ${n.standfirst ? `<p class="stand">${esc(n.standfirst)}</p>` : ""}`;
    } else if (n.kind === "desk_view") {
      body = `${n.kicker ? `<div class="kick">${esc(n.kicker)}</div>` : ""}<p class="dv-title">${esc(n.title)}</p>
        ${paragraphs(n.paragraphs, n.refs, order)}
        ${(n.hot || []).length ? `<div class="hot"><b>What is hot</b><ul>${n.hot.map(h => `<li>${prose(h, n.refs, order)}</li>`).join("")}</ul></div>` : ""}
        ${sourcesList(n.refs, order)}`;
    } else {
      body = paragraphs(n.paragraphs, {}, order);
    }
    return `<li class="note${capo ? " capo" : ""}" style="--c:${a.color}">
      <span class="av" aria-hidden="true">${esc(initials(a.name))}</span>
      <div class="bub"><div class="who"><b>${esc(a.name)}</b><span>${esc(capo ? "Editor-in-chief · front page" : (a.role || "").split(":")[0].replace(/\.$/, ""))}</span></div>
        ${body}<a class="go" href="#read/${date}/s${n.section}">Open in the report →</a></div></li>`;
  }).join("");
}

// Fed policy box (user's rules, 6 and 12 Dec 2026): midpoint, Taylor rule v3, futures probabilities for the next
// 3 meetings, midpoint paths (futures, Taylor rule v3 anchored on the futures, desk forecast), Treasury curve vs expected
// average fed funds with the premium shaded. Data: status/policy.json (nightly) or the report's meta.policy.
const pct = (v, d = 1) => v == null ? "–" : `${(100 * v).toFixed(d)}%`;
const shortDay = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {day: "numeric", month: "short"});
const shortMon = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {month: "short"});

// small responsive SVG line chart: series [{name, cls, dash, pts:[y...]}], x labels, optional band [upper, lower]
function svgChart({labels, series, band, band2, unit = "%", h = 190}) {
  const W = 340, H = h, L = 38, R = 16, T = 10, B = 26;
  const ys = series.flatMap(s => s.pts).concat(band ? band[0].concat(band[1]) : []).filter(v => v != null);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = Math.max(0.05, (hi - lo) * 0.12); lo -= pad; hi += pad;
  const n = labels.length, x = i => L + (n === 1 ? 0 : i * (W - L - R) / (n - 1)), y = v => T + (hi - v) * (H - T - B) / (hi - lo);
  const step = (hi - lo) > 0.8 ? 0.25 : 0.1, ticks = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(+t.toFixed(2));
  const grid = ticks.map(t => `<line class="g" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${L - 4}" y="${y(t) + 3}" text-anchor="end">${t.toFixed(2)}</text>`).join("");
  const every = n > 13 ? Math.ceil(n / 7) : 1;
  const xl = labels.map((l, i) => (i % every === 0 || i === n - 1) ? `<text class="ax" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>` : "").join("");
  let area = "";
  for (const [b, cls] of [[band, "band"], [band2, "band2"]]) {
    if (!b) continue;
    const [up, dn] = b;
    const top = up.map((v, i) => `${x(i)},${y(v)}`), bot = dn.map((v, i) => `${x(i)},${y(v)}`).reverse();
    area += `<polygon class="${cls}" points="${top.concat(bot).join(" ")}"/>`;
  }
  const lines = series.map(s => `<polyline class="ln ${s.cls}" ${s.dash ? 'stroke-dasharray="5 4"' : ""} points="${s.pts.map((v, i) => v == null ? "" : `${x(i)},${y(v)}`).join(" ")}"/>` +
    s.pts.map((v, i) => v == null ? "" : `<circle class="pt ${s.cls}" cx="${x(i)}" cy="${y(v)}" r="2.6"/>`).join("")).join("");
  const legend = series.map(s => `<span class="lg"><i class="${s.cls}${s.dash ? " dash" : ""}"></i>${esc(s.name)}</span>`).join("") +
    (band ? `<span class="lg"><i class="bandkey"></i>${esc(band[2] || "gap")}</span>` : "") +
    (band2 ? `<span class="lg"><i class="bandkey2"></i>${esc(band2[2] || "")}</span>` : "");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${grid}${area}${lines}${xl}<text class="ax" x="4" y="${T + 2}">${unit}</text></svg><div class="legend">${legend}</div>`;
}

// "Nov 2026" -> "Nov 2027": the 1-year expectation estimated in a month refers to inflation 12 months later
const plusYear = m => { const r = /^(\w{3}) (\d{4})$/.exec(m || ""); return r ? `${r[1]} ${+r[2] + 1}` : "–"; };

// Small trend line for the Fed cards, like the report's sparklines: last point dotted when it is a nowcast
function spark(rows, cap, opts = {}) {
  const v = (rows || []).map(r => r.value).filter(x => x != null);
  if (v.length < 2) return "";
  const W = 96, H = 30, lo = Math.min(...v), hi = Math.max(...v), rg = (hi - lo) || 1;
  const xy = v.map((y, i) => [2 + i * (W - 6) / (v.length - 1), H - 3 - (y - lo) / rg * (H - 6)]);
  const now = opts.nowcastLast !== undefined ? opts.nowcastLast : (rows[rows.length - 1] || {}).nowcast;
  const solid = now ? xy.slice(0, -1) : xy;
  const pts = a => a.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
  const last = xy[xy.length - 1];
  return `<div class="sp"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <polyline points="${pts(solid)}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    ${now ? `<polyline points="${pts(xy.slice(-2))}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/>` : ""}
    <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.4" fill="currentColor"/></svg><small>${esc(cap)}</small></div>`;
}
const monLabel = ym => { const [y, m] = (ym || "").split("-"); return y ? new Date(Date.UTC(+y, +m - 1, 15)).toLocaleDateString("en-GB", {month: "short", year: "numeric"}) : "–"; };

// Collapsible note (closed by default) used for every explanation in the Fed tab
const fold = (title, html, cls = "") => `<details class="fold ${cls}"><summary>${title}</summary><div class="fold-b">${html}</div></details>`;

// How Taylor rule v3 is built and estimated, with today's weights and inputs (status/policy.json -> taylor)
function ruleBox(t) {
  const w = t.weights || {}, x = t.inputs || {}, acc = t.accuracy || {}, fw = t.futures_weights || {};
  if (w.rho == null) return "";
  const n = (v, d = 2) => v == null ? "–" : Number(v).toFixed(d);
  const sg = v => v == null ? "+ –" : (v < 0 ? "− " : "+ ") + Math.abs(v).toFixed(2);
  return fold("How the backward rule is built (Taylor rule v3)", `<div class="rulebox">
    <div class="eq">i<sup>*</sup> = r<sup>*</sup> + Now + ${n(w.k_now)}·(Now − 2) ${sg(w.k_cpi)}·(CPI<sub>1y</sub> − 2) ${sg(w.k_sahm)}·Sahm</div>
    <div class="eq">i<sub>k</sub> = ${n(w.rho)}·i<sub>k−1</sub> + ${n(1 - w.rho)}·i<sup>*</sup> <span class="muted">· meeting 1 = futures</span></div>
    <div class="eq today">Today: r<sup>*</sup> ${n(x.rstar_pct)} · Now ${n(x.now_pct)} · CPI<sub>1y</sub> ${n(x.cpi1y_pct)} · Sahm ${n(x.sahm_pp)} → i<sup>*</sup> <b>${n(t.macro_rate_pct)}%</b>, next step ${t.signal_bp == null ? "–" : (t.signal_bp > 0 ? "+" : "") + t.signal_bp.toFixed(1) + " bp"}</div>
    <dl class="legend-dl">
      <dt>r<sup>*</sup></dt><dd>neutral real rate: Fed dots longer-run rate − 2</dd>
      <dt>Now</dt><dd>core PCE inflation, 12 months, Cleveland Fed nowcast${x.now_month ? ", " + esc(x.now_month.replace(" (nowcast)", "")) : ""}</dd>
      <dt>CPI<sub>1y</sub></dt><dd>expected CPI inflation over 1 year, Cleveland Fed${x.cpi1y_month ? ", " + esc(x.cpi1y_month) : ""}</dd>
      <dt>Sahm</dt><dd>rise of 3-month average unemployment above its 12-month low; 0 if not rising</dd>
    </dl>
    <p class="foot-note muted"><b>How the weights are estimated:</b> on every date since 2016 the rule draws a 12-month midpoint path from the data known that day (first meeting from the futures, inputs held fixed); the weights minimise the errors of those paths at 3, 6 and 12 months against the midpoint the Fed actually set, with a small pull toward textbook values. Re-estimated after each FOMC (data through ${esc(w.data_through || "–")}). Error at 12 months, 2018-26: ${n(acc.rule_12m_bp, 0)} bp.</p>
    <p class="foot-note muted"><b>Backward</b> = futures × ${n(fw["3m"])} / ${n(fw["6m"])} / ${n(fw["12m"])} at 3 / 6 / 12 months + rule v3 × the rest (weights optimal since May 2023).</p>
  </div>`);
}

// Backward / forward curves (user, 14 Dec 2026): deltas from the futures per meeting + accuracy table (status/policy.json -> curves)
function curvesBox(c) {
  const hz = c.horizons || {}, d = v => v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
  const cl = v => v == null ? "" : (v > 0.05 ? "up" : v < -0.05 ? "down" : "");
  const rows = ["3m", "6m", "12m"].filter(h => hz[h]).map(h => { const m = hz[h];
    return `<tr><td>${h.replace("m", " m")} <small>${esc(shortDay(m.date))}</small></td><td>${m.futures_pct.toFixed(2)}</td>
    <td>${m.backward_pct.toFixed(2)}</td><td class="${cl(m.delta_backward_bp)}">${d(m.delta_backward_bp)}</td>
    <td>${m.forward_pct.toFixed(2)}</td><td class="${cl(m.delta_forward_bp)}">${d(m.delta_forward_bp)}</td></tr>`; }).join("");
  const a = c.accuracy || {}, ar = (a.rows || []).filter(r => !/raw/i.test(r.name));
  const pc = v => v == null ? "–" : `${v > 0 ? "+" : ""}${v}%`;
  const acc = ar.map(r => `<tr><td>${esc(r.name)}</td>${["3m", "6m", "12m"].map(h => `<td>${(r.rmse_bp || {})[h] != null ? r.rmse_bp[h].toFixed(1) : "–"}<small>${r.name.startsWith("Fed funds") ? "" : " " + pc((r.futures_error_removed_pct || {})[h])}</small></td>`).join("")}</tr>`).join("");
  const w = c.futures_weights || {}, wb = w.backward || {}, wf = w.forward || {};
  return `<h3 class="sub-h">Deltas from the futures at 3, 6 and 12 months (bp)</h3>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Horizon</th><th>Futures %</th><th>Backward %</th><th>Δ bp</th><th>Forward %</th><th>Δ bp</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${fold("How precise are the curves", `<div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>3 m</th><th>6 m</th><th>12 m</th></tr></thead><tbody>${acc}</tbody></table></div>
      <p class="foot-note muted">RMSE in bp of the midpoint path against the midpoint the Fed then set; small figure = share of the futures' error removed. The deltas above use the same horizons (rate after the last meeting before the date). ${esc(a.period || "")}. Futures weight: backward ${wb["3m"]} / ${wb["6m"]} / ${wb["12m"]}, forward ${wf["3m"]} / ${wf["6m"]} / ${wf["12m"]} at 3 / 6 / 12 months, estimated on the same period (slightly favourable to both).</p>`)}`;
}

// How the forward rule is built (Chronos forecasts), with today's weights and Chronos inputs
function fwdBox(c) {
  const r = c.forward_rule || {}, x = c.inputs || {}, ms = c.meetings || [];
  if (r.rho == null) return "";
  const n = (v, d = 2) => v == null ? "–" : Number(v).toFixed(d);
  const sg = v => v == null ? "+ –" : (v < 0 ? "− " : "+ ") + Math.abs(v).toFixed(2);
  const path = ms.slice(1).map(m => `${esc(shortMon(m.meeting))} ${n(m.pce_path_pct)} / ${n(m.sahm_path_pp)}`).join(" · ");
  return fold("How the forward rule is built (Chronos forecasts)", `<div class="rulebox">
    <div class="eq">i<sup>*</sup><sub>k</sub> = r<sup>*</sup> + π̂<sub>k</sub> + ${n(r.k_now)}·(π̂<sub>k</sub> − 2) ${sg(r.k_cpi)}·(CPI<sub>1y</sub> − 2) ${sg(r.k_sahm)}·Sahm<sub>k</sub></div>
    <div class="eq">i<sub>k</sub> = ${n(r.rho)}·i<sub>k−1</sub> + ${n(1 - r.rho)}·i<sup>*</sup><sub>k</sub>, never below 0.125% <span class="muted">· meeting 1 = futures</span></div>
    <dl class="legend-dl">
      <dt>π̂<sub>k</sub></dt><dd>core PCE inflation, 12 months, forecast by Chronos for meeting k's month (anchored on the Cleveland Fed nowcast)</dd>
      <dt>Sahm<sub>k</sub></dt><dd>Sahm term on unemployment realised + forecast by Chronos (claims, payrolls, yield curve, Baa spread)</dd>
      <dt>r<sup>*</sup>, CPI<sub>1y</sub></dt><dd>as in the backward rule: r<sup>*</sup> ${n(x.rstar_pct)}, CPI<sub>1y</sub> ${n(x.cpi1y_pct)}</dd>
    </dl>
    <p class="foot-note muted"><b>Chronos path (core PCE % / Sahm pp) at each meeting:</b> ${path}.</p>
    <p class="foot-note muted"><b>How the weights are estimated:</b> 1988–today, 5 dates per FOMC cycle, Chronos forecasts made with the data known on each date; the weights minimise the 3/6/12-month path errors, with the zero lower bound as a floor (2009–15) and COVID excluded. Re-estimated after each FOMC (data through ${esc(r.data_through || "–")}).</p>
  </div>`);
}

// Chronos inputs of the forward rule (user, 14 Dec 2026): core PCE 12-month and unemployment, released → forecast
function chronosCharts(c) {
  const ch = c.chronos || {};
  const lab = m => { const [y, mo] = m.split("-"); return new Date(Date.UTC(+y, +mo - 1, 15)).toLocaleDateString("en-GB", {month: "short", year: "2-digit"}); };
  const one = (rows, title, unit, note) => {
    if (!rows || rows.length < 2) return "";
    const split = k => rows.map((r, i) => {
      if (r.kind === k) return r.value;
      const nx = rows[i + 1];                     // join each segment to the next one
      return nx && nx.kind === k && r.kind !== k ? r.value : null;
    });
    const series = [{name: "Released", cls: "ust", pts: split("released")}];
    if (rows.some(r => r.kind === "nowcast")) series.push({name: "Cleveland Fed nowcast", cls: "desk", pts: split("nowcast")});
    series.push({name: "Chronos forecast", cls: "fwd", dash: true, pts: split("forecast")});
    const band = rows.some(r => r.lo != null) ? [rows.map(r => r.hi != null ? r.hi : r.value), rows.map(r => r.lo != null ? r.lo : r.value), "10–90%"] : null;
    const band2 = rows.some(r => r.lo50 != null) ? [rows.map(r => r.hi50 != null ? r.hi50 : r.value), rows.map(r => r.lo50 != null ? r.lo50 : r.value), "25–75%"] : null;
    return `<h3 class="sub-h">${title}</h3>${svgChart({labels: rows.map(r => lab(r.month)), series, unit, band, band2})}<p class="foot-note muted">${note}</p>`;
  };
  const p = ch.pce || [], u = ch.unemployment || [];
  const pl = p.filter(r => r.kind === "forecast").pop(), ul = u.filter(r => r.kind === "forecast").pop();
  return one(p, "Core PCE inflation forecast used by the forward rule (12 months, %)", "%",
      `Chronos median${pl ? `, ${pl.value.toFixed(2)}% in ${lab(pl.month)} (10–90%: ${pl.lo != null ? pl.lo.toFixed(2) : "–"}–${pl.hi != null ? pl.hi.toFixed(2) : "–"}%)` : ""}; the rule reads the value for each meeting's month. Bumps in the 12-month path come mostly from base effects (last year's unusually high or low months dropping out); the monthly forecast itself is much smoother.`) +
    one(u, "Unemployment rate forecast used by the forward rule (%)", "%",
      `Chronos median${ul ? `, ${ul.value.toFixed(2)}% in ${lab(ul.month)} (10–90%: ${ul.lo != null ? ul.lo.toFixed(2) : "–"}–${ul.hi != null ? ul.hi.toFixed(2) : "–"}%)` : ""}; the Sahm term is computed on this path (the rule uses the median).`) +
    (ch.model ? fold("About these forecasts", `<p class="foot-note muted">${esc(ch.model)}. Bands ${esc(ch.bands || "")}. Data as known on ${esc(c.as_of || "–")}; refreshed with the Fed tab.</p>`) : "");
}

// Reverse-implied rule (user, 14 Dec 2026): the inflation / unemployment / r* that make each rule reproduce the
// futures — cards styled like the Fed and DKW cards (big = 12 months under the backward rule; cells = 6/12 m, both rules)
function reverseBox(rv, c) {
  const bl = rv.blocks || [], R = rv.rules || {};
  if (!bl.length) return "";
  const last = bl[bl.length - 1];
  const n = (v, d = 2) => v == null ? "–" : Number(v).toFixed(d);
  const get = (rule, v, h) => ((((R[rule] || {}).futures || {})[v]) || {})[h];
  const cls = (x, ours) => x == null || ours == null || Math.abs(x - ours) < 0.05 ? "" : (x > ours ? "up" : "down");
  const cells = (v, val, ours, d = 2) => [["backward", "v3"], ["forward", "fwd"]].flatMap(([rule, tag]) => bl.map(h => {
    const x = get(rule, v, h);
    const y = x ? val(x) : null;
    return `<span class="${cls(y, x ? ours(x) : null)}"><i>${h.replace("m", " m")} · ${tag}</i>${y == null ? (x && v === "sahm" ? "no rise" : "–") : n(y, d)}</span>`;
  })).join("");
  const card = (label, v, val, ours, oursLab, d = 2) => {
    const x = get("backward", v, last), y = x ? val(x) : null, o = x ? ours(x) : null;
    const gap = y != null && o != null ? y - o : null;
    return `<div class="rate dk rev">
      <span class="l">${label}</span><b>${y == null ? (x && v === "sahm" ? "no rise" : "–") : n(y, d) + "%"}</b>
      <span class="s">${oursLab} ${n(o, d)}%${gap == null ? "" : ` · gap <em class="${cls(y, o)}">${gap > 0 ? "+" : "−"}${Math.abs(gap).toFixed(2)} pp</em>`}</span>
      <div class="chg">${cells(v, val, ours, d)}</div></div>`;
  };
  const hz = (c && c.horizons) || {}, h12 = hz[last] || {};
  const db = h12.delta_backward_bp, df = h12.delta_forward_bp;
  const fut = `<div class="rate dk rev sum">
      <span class="l">Futures vs our curves, ${last.replace("m", " months")}</span><b>${db == null ? "–" : (db > 0 ? "−" : "+") + Math.abs(db).toFixed(0) + " bp"}</b>
      <span class="s">futures ${n(h12.futures_pct)}% vs backward ${n(h12.backward_pct)}%</span>
      <div class="chg"><span><i>futures</i>${n(h12.futures_pct)}</span><span><i>backward</i>${n(h12.backward_pct)}</span>
        <span><i>forward</i>${n(h12.forward_pct)}</span><span class="${df == null ? "" : (df > 0 ? "down" : "up")}"><i>fut − fwd</i>${df == null ? "–" : (df > 0 ? "−" : "+") + Math.abs(df).toFixed(0)}</span></div></div>`;
  const ex = rule => { const r = (((R[rule] || {}).futures_ex_premium || {}).pce || {})[last]; return r ? n(r.value) : "–"; };
  return `<h3 class="sub-h">What the futures imply</h3>
    <p class="rev-lead">For the futures path to be right, our rules need <b>one</b> of these to happen by ${last.replace("m", " months")} — big figure: backward rule (v3); cells: both rules at 6 and 12 months.</p>
    <div class="rates">${fut}
      ${card("Core PCE inflation the futures imply", "pce", x => x.value, x => x.ours, "ours")}
      ${card("Unemployment the futures imply (3-month avg)", "sahm", x => x.implied_unemployment_3m_avg, x => x.chronos_unemployment, "Chronos", 1)}
      ${card("Neutral rate r* the futures imply", "rstar", x => x.value, x => x.ours, "Fed dots")}
    </div>
    ${fold("How the reverse-implied rule works", `<p class="foot-note muted">The rules are run backwards: given the futures path, which constant core PCE inflation, which rise in unemployment (Sahm term, shown as the 3-month average unemployment it implies) or which neutral rate r<sup>*</sup> would make the rule land exactly on the futures? One input at a time, the others at our values (core PCE: nowcast for v3, Chronos for the forward rule; unemployment: Chronos; r<sup>*</sup>: Fed dots). Periods: meetings up to 3, 6 and 12 months; a period with no meeting after the first one (anchored on the futures) is skipped. Solving by period avoids blowing up the futures' noise (each meeting moves the rule only about 12% of the way). The futures also contain a risk premium: correcting them for the term premium (fragile, research 9i), the implied core PCE at ${esc(last)} would be ${ex("backward")}% (v3) and ${ex("forward")}% (forward rule).</p>`)}`;
}

function renderPolicy(meta) {
  const el = $("#policy");
  const p = (POLICY && POLICY.futures) ? POLICY : meta;
  if (!p || (!p.range && !p.futures)) { el.hidden = true; return; }
  el.hidden = false;
  const r = p.range || {}, t = p.taylor || {}, f = p.futures || {}, ms = f.meetings || [], cv = p.curve || [];
  const x = t.inputs || {};
  const hs = t.history || {};
  const sgn = v => v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(1)} bp`;
  const prob = ms.slice(0, 3).map(m => {
    const c = m.p_cut || 0, h = m.p_hike || 0, o = Math.max(0, 1 - c - h);
    const txt = [[c, "Cut"], [o, "Hold"], [h, "Hike"]].filter(z => z[0] >= 0.005).map(z => `${z[1]} ${pct(z[0], 0)}`).join(" · ");
    return `<div class="fm"><div class="fm-h"><b>${esc(dayLabel(m.meeting))}</b><span class="muted">${sgn(m.expected_move_bp)} · ${m.midpoint_after_pct != null ? m.midpoint_after_pct.toFixed(2) + "%" : "–"}</span></div>
      <div class="stack"><i class="cut" style="width:${(100 * c).toFixed(1)}%"></i><i class="hold" style="width:${(100 * o).toFixed(1)}%"></i><i class="hike" style="width:${(100 * h).toFixed(1)}%"></i></div>
      <div class="fm-t">${txt}</div></div>`;
  }).join("");
  const mid0 = r.midpoint;
  const cvs = p.curves || null, cm = (cvs && cvs.meetings) || [];
  const path = cm.length ? svgChart({
    labels: ["Now", ...cm.map(m => shortMon(m.meeting))],
    series: [{name: "Futures", cls: "fut", pts: [mid0, ...cm.map(m => m.futures_pct)]},
             {name: "Backward", cls: "tay", pts: [mid0, ...cm.map(m => m.backward_pct)]},
             {name: "Forward", cls: "fwd", pts: [mid0, ...cm.map(m => m.forward_pct)]}]}) : ms.length ? svgChart({
    labels: ["Now", ...ms.map(m => shortMon(m.meeting))],
    series: [{name: "Fed funds futures", cls: "fut", pts: [mid0, ...ms.map(m => m.midpoint_after_pct)]},
             {name: "Taylor rule v3 (anchored)", cls: "tay", dash: true, pts: [mid0, ...ms.map(m => m.rule_anchored_pct)]},
             ...(ms.some(m => m.desk_pct != null) ? [{name: "Desk forecast", cls: "desk", pts: [mid0, ...ms.map(m => m.desk_pct)]}] : [])]}) : "";
  const curve = cv.length ? svgChart({
    labels: cv.map(c => `${c.months}m`),
    series: [{name: "Treasury yield", cls: "ust", pts: cv.map(c => c.treasury_pct)},
             {name: "Expected avg fed funds", cls: "fut", pts: cv.map(c => c.expected_avg_ff_be_pct)}],
    band: [cv.map(c => c.treasury_pct), cv.map(c => c.expected_avg_ff_be_pct), "premium"]}) : "";
  const prem = cv.length ? cv.filter(c => [3, 6, 12].includes(c.months)).map(c => `${c.months}m ${sgn(c.premium_bp)}`).join(" · ") : "";
  el.innerHTML = `<div class="cal-head"><h2>Fed policy</h2><span class="muted">${ms[0] ? "next FOMC " + esc(dayLabel(ms[0].meeting)) : ""}</span></div>
    <div class="rates">
      <div class="rate">${spark(hs.midpoint, "13 months")}<span class="l">Policy rate (midpoint)</span><b>${mid0 != null ? mid0.toFixed(3) + "%" : "–"}</b>
        <span class="s">range ${r.lower != null ? r.lower.toFixed(2) : "–"}–${r.upper != null ? r.upper.toFixed(2) : "–"}%${r.as_of ? " · " + esc(r.as_of) : ""}</span></div>
      <div class="rate">${spark(hs.rule_istar, "i* per FOMC")}<span class="l">Backward rule v3 (next meeting)</span><b>${t.rate_pct != null ? t.rate_pct.toFixed(2) + "%" : "–"}</b>
        <span class="s">step ${sgn(t.signal_bp)} · rate the rule aims at ${t.macro_rate_pct != null ? t.macro_rate_pct.toFixed(2) + "%" : "–"}</span></div>
      <div class="rate">${spark(hs.now, "12 months", {nowcastLast: true})}<span class="l">Core PCE y/y, ${x.now_month ? esc(x.now_month.replace(" (nowcast)", "")) : "–"} — nowcast</span><b>${x.now_pct != null ? x.now_pct.toFixed(2) + "%" : "–"}</b>
        <span class="s">Cleveland Fed nowcast (Now)</span></div>
      <div class="rate">${spark(hs.cpi1y, "13 estimates")}<span class="l">CPI y/y expected for ${esc(plusYear(x.cpi1y_month))}</span><b>${x.cpi1y_pct != null ? x.cpi1y_pct.toFixed(2) + "%" : "–"}</b>
        <span class="s">Cleveland Fed expectations, ${x.cpi1y_month ? esc(x.cpi1y_month) + " estimate" : "–"} (CPI<sub>1y</sub>)</span></div>
      <div class="rate">${spark(hs.unemployment, "15 months")}<span class="l">Unemployment, ${esc(monLabel(x.unemployment_month))} — ${x.unemployment_nowcast ? "nowcast" : "released"}</span><b>${x.unemployment_last_pct != null ? x.unemployment_last_pct.toFixed(1) + "%" : "–"}</b>
        <span class="s">${x.unemployment_nowcast ? "weekly jobless claims nowcast; last BLS print " + esc(monLabel(x.unemployment_last_released)) : "BLS · next month nowcast from jobless claims"} · Sahm ${x.sahm_pp != null ? x.sahm_pp.toFixed(2) : "–"}</span></div>
    </div>
    ${prob ? `<h3 class="sub-h">Fed funds futures — next 3 meetings</h3>${prob}
      <div class="legend"><span class="lg"><i class="cut"></i>Cut</span><span class="lg"><i class="hold"></i>Hold</span><span class="lg"><i class="hike"></i>Hike</span></div>` : ""}
    ${path ? `<h3 class="sub-h">Midpoint path — futures, backward, forward</h3>${path}
      ${cm.length ? curvesBox(cvs) : ""}
      ${fold("About the path", `<p class="foot-note muted">Midpoint after each FOMC meeting over the next 12 months. <b>Futures</b>: CME FedWatch chain. <b>Backward</b> = futures combined with Taylor rule v3 (today's inflation, expectations and Sahm held fixed); <b>forward</b> = futures combined with the same kind of rule fed with Chronos forecasts of core PCE and unemployment. Futures weight by horizon; both rules start from the futures at the first meeting.</p>`)}${ruleBox(t)}${cm.length ? fwdBox(cvs) : ""}` : ""}
    ${p.reverse ? reverseBox(p.reverse, cvs) : ""}
    ${cm.length ? chronosCharts(cvs) : ""}
    ${fold("Sources", `<p class="foot-note muted">Probabilities only from 30-day fed funds futures (CME FedWatch method)${f.as_of ? `, closes of ${esc(f.as_of)}` : ""}; Treasury yields FRED; inflation nowcast and expectations Cleveland Fed. Updated with your workbook${p.updated ? " · " + esc(p.updated.slice(0, 10)) : ""}.</p>`)}`;
}

// ---------------------------------------------------------------- DKW tab (status/dkw.json, models/dkw)
// Decomposition of nominal yields and breakevens (Fed DKW model; replica after the last official date):
// nominal = expected real rate + expected inflation + inflation risk premium + real term premium;
// breakeven = expected inflation + inflation risk premium − TIPS liquidity premium. Changes in bp.
const DK_WIN = [["1d", "1D"], ["1w", "1W"], ["1m", "1M"], ["1y", "1Y"]];
const dkDay = d => d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {day: "numeric", month: "short"}) : "–";
const shortDayY = d => d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"}) : "–";

function dkCard(c, sum) {
  const ch = DK_WIN.map(([k, lab]) => {
    const v = (c.chg_bp || {})[k];
    const cls = v == null || Math.abs(v) < 0.05 ? "" : (v > 0 ? "up" : "down");
    return `<span class="${cls}"><i>${lab}</i>${v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1)}</span>`;
  }).join("");
  const sign = c.key === "dkw_lp" && !sum ? "− " : "";
  return `<div class="rate dk${sum ? " sum" : ""}">${spark((c.trend || []).map(v => ({value: v})), "12 months")}
    <span class="l">${sign}${esc(c.name)}</span><b>${c.level_pct == null ? "–" : c.level_pct.toFixed(2) + "%"}</b>
    <div class="chg">${ch}</div></div>`;
}

// Front end 1–2y (models/dkw/SPEC.md A6, status/dkw.json -> front_end): market path to 24 months,
// market and model term premia, policy-rate averages of futures and our rules, 2y expected inflation
function frontBox(f) {
  if (!f || !f.market) return "";
  const m = f.market, d = f.dkw_r || {}, ru = f.rules_12m_avg_pct || {}, rt = f.rule_tp_1y_bp || {}, tr = f.trend || {};
  const n = (v, k = 2) => v == null ? "–" : Number(v).toFixed(k);
  const bp = v => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(0);
  const pc = v => v == null ? "–" : (v * 100 > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v * 100).toFixed(0);
  // monthly grid 0..24 months
  const P = f.path || [], t0 = P.length ? new Date(P[0].date + "T12:00:00Z") : null;
  const at = (rows, dstr, key) => { let v = null; for (const r of rows) { if (r.date <= dstr) v = r[key]; else break; } return v; };
  const months = [...Array(25).keys()];
  const ds = months.map(k => { const x = new Date(t0); x.setUTCMonth(x.getUTCMonth() + k); return x.toISOString().slice(0, 10); });
  const rm = f.rule_meetings || {}, lastM = k => (rm[k] || []).length ? rm[k][rm[k].length - 1].meeting : "";
  const step = k => ds.map(x => x > lastM(k) && x > ds[12] ? null : (at((rm[k] || []).map(r => ({date: r.meeting, pct: r.pct})), x, "pct") ?? f.midpoint_pct));
  const chart = t0 ? svgChart({
    labels: ds.map((x, i) => i === 0 ? "Now" : (i % 6 === 0 ? i + "m" : "")),
    series: [{name: "Market (futures → SOFR futures)", cls: "fut", pts: ds.map(x => at(P, x, "market_pct"))},
             {name: "Backward", cls: "tay", pts: step("backward")},
             {name: "Forward", cls: "fwd", pts: step("forward")}]}) : "";
  const c2 = d["2"] || {}, c1 = d["1"] || {}, c11 = d["1f1"] || {}, c21 = d["2f1"] || {};
  const acm = f.acm || {}, cl = f.cleveland_2y || {};
  const sd = c2.term_prem_sd_state;
  const sp = (rows, cap) => spark((rows || []).map(v => ({value: v})), cap);
  const cls = v => v == null || Math.abs(v) < 0.5 ? "" : (v > 0 ? "up" : "down");
  const cards = `
    <div class="rate dk sum"><span class="l">2y term premium — market</span><b>${bp(m.tp_2y_bp)} bp</b>
      <span class="s">2y yield ${n(m.gsw_2y_pct)}% − expected policy rate ${n(m.avg_2y_pct)}%</span>
      <div class="chg"><span class="${cls(m.tp_1y_bp)}"><i>1y</i>${bp(m.tp_1y_bp)}</span><span class="${cls(m.tp_2y_bp)}"><i>2y</i>${bp(m.tp_2y_bp)}</span>
        <span class="${cls(m.tp_1y1y_bp)}"><i>1y1y</i>${bp(m.tp_1y1y_bp)}</span></div></div>
    <div class="rate dk">${sp(tr.fe_ntp2, "12 months")}<span class="l">2y term premium — DKW model</span><b>${n(c2.term_prem)}%</b>
      <span class="s">${sd != null ? `state band ±${(1.645 * sd * 100).toFixed(0)} bp · ` : ""}ACM (NY Fed) ${n(acm.tp_2y)}%</span>
      <div class="chg"><span><i>1y</i>${pc(c1.term_prem)}</span><span><i>2y</i>${pc(c2.term_prem)}</span><span><i>1y1y</i>${pc(c11.term_prem)}</span><span><i>2y1y</i>${pc(c21.term_prem)}</span></div></div>
    <div class="rate dk"><span class="l">Average policy rate, next 12 months</span><b>${n(m.avg_1y_pct)}%</b>
      <span class="s">market · 1y yield ${n(m.gsw_1y_pct)}%</span>
      <div class="chg"><span><i>futures</i>${n(ru.futures)}</span><span><i>backward</i>${n(ru.backward)}</span><span><i>forward</i>${n(ru.forward)}</span>
        <span class="${cls(rt.backward)}"><i>1y TP·bwd</i>${bp(rt.backward)}</span></div></div>
    <div class="rate dk">${sp(tr.fe_ei2, "12 months")}<span class="l">2y expected inflation — DKW model</span><b>${n(c2.exp_inflation)}%</b>
      <span class="s">Cleveland Fed 2y ${n(cl.pct)}%${cl.month ? " · " + esc(monLabel(cl.month)) : ""}</span>
      <div class="chg"><span><i>1y</i>${n(c1.exp_inflation)}</span><span><i>2y</i>${n(c2.exp_inflation)}</span><span><i>1y1y</i>${n(c11.exp_inflation)}</span><span><i>2y1y</i>${n(c21.exp_inflation)}</span></div></div>`;
  const v = f.validation || {}, tp = v.term_prem_vs_acm || {}, ei = v.exp_inflation_vs_cleveland || {};
  const row = (lab, o) => o ? `<tr><td>${lab}</td><td>${n(o.corr_level)}</td><td>${n(o.corr_3m_change)}</td><td>${o.mae_bp ?? "–"}</td></tr>` : "";
  const valid = `<table class="tbl"><thead><tr><th></th><th>corr level</th><th>corr 3m chg</th><th>gap bp</th></tr></thead><tbody>
      ${row("TP 2y vs ACM", tp["2y 2016-"])}${row("TP 10y vs ACM", tp["10y 2016-"])}${row("Exp. infl. 2y vs Cleveland", ei["2y"])}${row("Exp. infl. 10y vs Cleveland", ei["10y"])}</tbody></table>`;
  const bt = f.bridge_test, br = bt && bt.results ? Object.entries(bt.results).map(([k, r]) => `${esc(k.replace("tp_", "").replace("_", " "))}: OOS R² ${n(r.oos_r2)} (p ${n(r.p_value, 2)})`).join(" · ") : "";
  return `<h3 class="sub-h">Front end — expected policy path and 1–2y term premium</h3>
    ${chart}
    <div class="rates">${cards}</div>
    ${fold("How to read the front end", `<p class="foot-note muted"><b>Market path</b>: the fed funds futures meeting path used in the Fed tab up to ${esc(dkDay(f.splice_date))}, then the change in SOFR futures (Atlanta Fed Market Probability Tracker${f.mpt_obs ? ", " + esc(dkDay(f.mpt_obs)) : ""}), out to 24 months. <b>Market term premium</b> = Treasury zero-coupon yield (Fed GSW curve, ${esc(dkDay(f.yields_as_of))}) minus the average of that path: what the 1–2y note pays above the expected policy rate (it also contains convexity and the Treasury–OIS spread). <b>Backward / forward</b>: our two Taylor curves to 12 months; "1y TP·bwd" = the 1y yield minus the backward rule's average. <b>DKW model</b>: the same model as the 5y/10y decomposition, evaluated at 1–2y.</p>`)}
    ${fold("Precision at 1–2y", `<p class="foot-note muted">At 5y and 10y the replica is checked against the Fed's official DKW series (error ~1 bp). The Fed publishes no 1–2y DKW, so the short end cannot be checked that way: it reproduces the 1y / 2y yields within ~5 bp, its 2y expected inflation tracks the Cleveland Fed's about as well as at 10y, but its 2y term premium differs from the NY Fed ACM model by tens of bp — as large as the premium itself. Treat the model's 1–2y term premium as indicative; the market term premium is the anchor. The band shown is state uncertainty only.</p>${valid}<p class="foot-note muted">2005–/2016– weekly; ACM monthly.</p>`)}
    ${br ? fold("Does the 1–2y term premium predict bond returns? (research)", `<p class="foot-note muted">1-year excess return of a 2-year Treasury, out of sample ${esc(bt.sample || "")}: ${br}. A predictor counts only with R² > 0 and p ≤ 0.05; overlapping annual returns give little power.</p>`) : ""}`;
}

function renderDkw() {
  const el = $("#dkwbox"), d = DKW;
  if (!d || !d.horizons) { el.hidden = true; return; }
  el.hidden = false;
  const h = d.horizons[DKW_H] || d.horizons["10y"], w = d.windows_from || {};
  const nom = h.nominal || [], be = h.breakeven || [];
  const official = /official/.test(d.source || "");
  const pk = {"5y": "5", "10y": "10", "5y5y": "5f5"}[DKW_H];
  const pr = (d.precision_bp || {}).test_chain_linked_mae || {};
  const n1 = v => v == null ? "–" : Number(v).toFixed(1);
  const live = (d.precision_bp || {}).live_replica_mae;
  el.innerHTML = `<div class="cal-head"><h2>Yield decomposition (DKW)</h2>
      <span class="muted">as of ${esc(shortDayY(d.as_of))}</span></div>
    <p class="dk-src"><span class="pill ${official ? "ok" : ""}">${official ? "Fed official" : "Replica"}</span>
      Fed official to ${esc(dkDay(d.last_official))}${official ? "" : ` · desk replica after it, typical error ~1 bp`}</p>
    <div class="zones" role="tablist" aria-label="Maturity">${["5y", "10y", "5y5y"].map(k =>
      `<button role="tab" aria-selected="${k === DKW_H}" data-h="${k}">${k === "5y5y" ? "5y5y fwd" : k.toUpperCase()}</button>`).join("")}</div>
    <p class="dk-win muted">Changes in bp · 1D since ${esc(dkDay(w["1d"]))} · 1W since ${esc(dkDay(w["1w"]))} · 1M since ${esc(dkDay(w["1m"]))} · 1Y since ${esc(shortDayY(w["1y"]))}</p>
    <h3 class="sub-h">Nominal yield = expected real rate + expected inflation + IRP + real term premium</h3>
    <div class="rates">${nom.map((c, i) => dkCard(c, i === 0)).join("")}</div>
    <h3 class="sub-h">Breakeven = expected inflation + IRP − liquidity premium</h3>
    <div class="rates">${be.map((c, i) => dkCard(c, i === 0)).join("")}</div>
    ${frontBox(d.front_end)}
    ${fold("How to read it", `<p class="foot-note muted">The nominal Treasury yield is split into what investors expect (the average real short rate and inflation over the horizon) and what they are paid for risk (the inflation risk premium and the real term premium); the four add up to the yield. The breakeven (nominal minus TIPS) equals expected inflation plus the inflation risk premium minus the TIPS liquidity premium, so a fall in the breakeven can come from lower inflation expectations or from a higher liquidity premium on TIPS. 5y5y = the 5-year rate starting in 5 years.</p>`)}
    ${fold("Method and precision", `<p class="foot-note muted">D'Amico–Kim–Wei affine term-structure model (Federal Reserve Board). Up to the last official date the values are the Fed's own published series; after it the desk replica, estimated to reproduce the Fed series and chain-linked to the last official value, fills the days until the Fed's next monthly file. Replica error 1–5 weeks after an official date (test on 23 cut-offs, Dec 2024 – Oct 2026), ${esc(DKW_H)}: expected real rate ${n1(pr["dkw_er" + pk])} bp, expected inflation ${n1(pr["dkw_ei" + pk])} bp, IRP ${n1(pr["dkw_irp" + pk])} bp, liquidity premium ${n1(pr["dkw_lp" + pk])} bp.${live ? " Live errors are logged each time the Fed publishes." : ""} The nominal yield shown is the model's fitted yield; the latest day reflects the Fed curve data, published with about a week's delay.</p>`)}
    ${fold("Sources", `<p class="foot-note muted">Federal Reserve Board, DKW updates (FEDS Notes "Tips from TIPS: Update and Discussions"), file ${esc(d.official_file || "–")}; Fed Gürkaynak–Sack–Wright nominal and TIPS curves; Philadelphia Fed SPF; CPI (BLS via FRED). Updated ${esc((d.updated || "").slice(0, 10))}.</p>`)}`;
  el.querySelectorAll(".zones button").forEach(b => b.onclick = () => { DKW_H = b.dataset.h; renderDkw(); });
}

// ---------------------------------------------------------------- calendar (Today)
const ZONE_NAME = {US: "United States", EA: "Euro area", UK: "United Kingdom", JP: "Japan", DE: "Germany", FR: "France", IT: "Italy"};
const ZONE_GROUP = {DE: "EA", FR: "EA", IT: "EA"};
const BANKS = [["fed", "Fed", "US"], ["ecb", "ECB", "EA"], ["boe", "BoE", "UK"], ["boj", "BoJ", "JP"]];
let CAL = null, ZONE = "ALL";
const romeToday = () => new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/Rome"}).format(new Date());
const dayDiff = d => Math.round((new Date(d + "T12:00:00Z") - new Date(romeToday() + "T12:00:00Z")) / 864e5);
const dayLabel = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short"});

function renderCalendar(cal) {
  CAL = cal;
  const card = $("#cal");
  if (!cal || (!(cal.rows || []).length && !Object.keys(cal.next_meetings || {}).length)) { card.hidden = true; return; }
  card.hidden = false;
  const today = romeToday();
  $("#meetings").innerHTML = BANKS.map(([k, name, zone]) => {
    const m = (cal.next_meetings || {})[k];
    if (!m) return "";
    const d = m.dates.find(x => x >= today) || m.dates[0], n = dayDiff(d);
    return `<button class="meet" data-zone="${zone}"><span class="b">${name}</span><span class="d">${esc(dayLabel(d))}</span>
      <span class="n">${n === 0 ? "today" : n === 1 ? "tomorrow" : n > 0 ? `in ${n} days` : ""}</span></button>`;
  }).join("");
  $("#meetings").querySelectorAll(".meet").forEach(b => b.onclick = () => { ZONE = ZONE === b.dataset.zone ? "ALL" : b.dataset.zone; drawCal(); });
  drawCal();
}

function drawCal() {
  const today = romeToday();
  const rows = (CAL.rows || []).filter(r => r.date >= today && (ZONE === "ALL" || (ZONE_GROUP[r.zone] || r.zone) === ZONE));
  const counts = {ALL: (CAL.rows || []).filter(r => r.date >= today).length};
  (CAL.rows || []).filter(r => r.date >= today).forEach(r => { const z = ZONE_GROUP[r.zone] || r.zone; counts[z] = (counts[z] || 0) + 1; });
  $("#zones").innerHTML = ["ALL", "US", "EA", "UK", "JP"].map(z =>
    `<button role="tab" aria-selected="${ZONE === z}" data-z="${z}">${z === "ALL" ? "All" : z}<span>${counts[z] || 0}</span></button>`).join("");
  $("#zones").querySelectorAll("button").forEach(b => b.onclick = () => { ZONE = b.dataset.z; drawCal(); });
  document.querySelectorAll("#meetings .meet").forEach(b => b.classList.toggle("on", b.dataset.zone === ZONE));
  const last = (CAL.rows || []).map(r => r.date).sort().pop();
  $("#cal-sub").textContent = last ? `next two weeks · to ${dayLabel(last)}` : "";
  if (!rows.length) { $("#cal-list").innerHTML = `<p class="muted">No releases in the calendar from today${ZONE !== "ALL" ? " for " + ZONE_NAME[ZONE] : ""}. A new calendar comes with the next edition.</p>`; return; }
  const days = {};
  rows.forEach(r => (days[r.date] = days[r.date] || []).push(r));
  $("#cal-list").innerHTML = Object.entries(days).map(([d, rs]) => {
    const n = dayDiff(d);
    return `<div class="day"><div class="dh">${esc(dayLabel(d))}${n === 0 ? ' <em>today</em>' : n === 1 ? ' <em>tomorrow</em>' : ""}</div>` +
      rs.map(r => `<details class="ev${r.cb_decision ? " cb" : ""}"><summary>
          <span class="tm">${esc(r.time_cet || "tba")}</span><span class="z z-${esc(ZONE_GROUP[r.zone] || r.zone)}">${esc(r.zone)}</span>
          <span class="rl">${r.cb_decision ? "⚑ " : ""}${esc(r.release)}</span>
          <span class="pc"><span><i>Prev</i> ${esc(r.prev || "–")}</span><span><i>Cons</i> ${esc(r.cons || "–")}</span></span></summary>
        <div class="why">${r.upside ? `<p><b class="up">Above</b> ${esc(r.upside)}</p>` : ""}${r.downside ? `<p><b class="down">Below</b> ${esc(r.downside)}</p>` : ""}
          ${r.cb ? `<p class="muted">Watched by ${esc(r.cb)}</p>` : ""}</div></details>`).join("") + `</div>`;
  }).join("") + `<p class="foot-note muted">Times CET. Previous and consensus from the desk's calendar (Nasdaq, ForexFactory, ONS, official CB calendars); tap a row for what a surprise would mean.</p>`;
}

// ---------------------------------------------------------------- the desk
const PHASE_LABEL = {collect: "Collecting data", plan: "Planning", specialists: "Specialists writing", review: "Capo reviewing",
  narrative: "Narrative", factcheck: "Fact-check", page1: "Page 1", layout: "Layout", publish: "Publishing", memory: "Memory", done: "Done", failed: "Failed"};
let STATUS = null, PICKED = null, STATES = {}, RESEARCH = null;
const R_LABEL = {start: "Started", update: "Taylor OLS", workbook: "Your Excel", literature: "Literature", data: "Data",
  candidates: "Candidates", results: "Results", done: "Done", failed: "Failed", skip: "Skipped"};
function researchState(rs) {
  const lines = (rs && rs.lines) || [], last = lines[lines.length - 1];
  if (!last) return "idle";
  const age = Date.now() - new Date(last.t);
  if (last.phase === "failed") return "failed";
  if (last.phase !== "done" && last.phase !== "skip" && age < 3 * 3600e3) return "working";
  return age < 20 * 3600e3 && last.phase === "done" ? "done" : "idle";
}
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
    if (a.id === "research") s = researchState(RESEARCH);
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
  const lines = a.id === "research" ? ((RESEARCH && RESEARCH.lines) || []) : ((STATUS && STATUS.lines) || []).filter(l => l.agent === a.id ||
    (a.id !== "capo" && ((SPECIALISTS.includes(a.id) && l.phase === "specialists") ||
      ({narrative: "narrative", "fact-checker": "factcheck", layout: "layout"}[a.id] === l.phase))));
  const label = {idle: "at rest", working: "working", done: "done today", failed: "failed"}[s];
  card.hidden = false;
  card.innerHTML = `<div class="ac-head"><i style="background:${a.color}"></i><div><h3>${esc(a.name)}</h3>
      <span class="pill ${s === "working" ? "live" : s === "done" ? "ok" : s === "failed" ? "bad" : ""}">${label}</span></div>
      <button class="x" aria-label="Close">&times;</button></div>
    <p>${esc(a.role)}</p><p class="muted"><b>Sources</b> · ${esc(a.sources)}</p>
    ${lines.length ? `<ol class="timeline">${lines.slice().reverse().map(l => `<li><span class="t">${esc(cet(l.t))}</span><span class="p">${esc((a.id === "research" ? R_LABEL : PHASE_LABEL)[l.phase] || l.phase)}</span><span class="m">${esc(l.msg)}</span></li>`).join("")}</ol>`
                   : `<p class="muted">No activity logged for this desk in the latest run.</p>`}
    ${a.id === "research" && RESEARCH && RESEARCH.label ? `<p class="muted">${esc(RESEARCH.label)}${RESEARCH.date ? " · " + esc(RESEARCH.date) : ""}</p>` : ""}`;
  card.querySelector(".x").onclick = () => pick(null);
}

// Every minute, always: the file is tiny, and polling slowly after a finished run meant the Desk
// noticed a new run up to 5 minutes late (5 Dec). When a run reaches "done", Today reloads too.
let lastSeen = null;
async function loadStatus() {
  const [st, rs] = await Promise.all([get("status/latest.json"), get("status/research.json")]);
  RESEARCH = rs;
  drawFloor(st);
  const last = st && st.lines && st.lines[st.lines.length - 1];
  const sig = last ? `${st.date}|${last.t}|${last.phase}` : null;
  if (lastSeen && sig !== lastSeen && last && last.phase === "done") loadReports();
  lastSeen = sig;
  setTimeout(loadStatus, 60e3);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) loadStatus(); });

// ---------------------------------------------------------------- theme
// Auto (follows the system) -> Light -> Dark; remembered on this device. The first paint is set
// by the inline script in index.html; app.css reads data-theme (forced) or the system (auto).
const THEMES = ["auto", "light", "dark"], THEME_LABEL = {auto: "Auto (system)", light: "Light", dark: "Dark"};
const darkMq = matchMedia("(prefers-color-scheme: dark)");
function applyTheme(pref) {
  const root = document.documentElement;
  root.dataset.themePref = pref;
  if (pref === "auto") delete root.dataset.theme; else root.dataset.theme = pref;
  const dark = pref === "dark" || (pref === "auto" && darkMq.matches);
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0E141B" : "#1F3A5F";
  const next = THEMES[(THEMES.indexOf(pref) + 1) % THEMES.length];
  const btn = $("#theme-btn");
  btn.title = `Theme: ${THEME_LABEL[pref]} · tap for ${THEME_LABEL[next]}`;
  btn.setAttribute("aria-label", btn.title);
}
$("#theme-btn").addEventListener("click", () => {
  const pref = THEMES[(THEMES.indexOf(document.documentElement.dataset.themePref) + 1) % THEMES.length];
  try { localStorage.setItem("ms-theme", pref); } catch (e) {}
  applyTheme(pref);
});
darkMq.addEventListener("change", () => applyTheme(document.documentElement.dataset.themePref));
applyTheme(document.documentElement.dataset.themePref || "auto");

loadReports();
loadStatus();
