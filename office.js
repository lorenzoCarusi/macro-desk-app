// Isometric trading floor for the Desk view. Pure SVG built in code: no images, no libraries.
// Office.build(el, agents, onPick) draws it once; Office.update(states, bubbles) only toggles classes.
"use strict";

const Office = (() => {
  const C = Math.cos(Math.PI / 6), S = 0.5, U = 20;      // isometric axes, px per floor unit
  const W = 12, D = 9.3, H = 3.1;                           // room: width (x), depth (y), wall height
  const OX = D * C * U + 8, OY = H * U + 10;
  const VBW = Math.ceil((W + D) * C * U + 16), VBH = Math.ceil((W + D) * S * U + H * U + 20);
  const iso = (x, y, z = 0) => [(x - y) * C * U + OX, (x + y) * S * U - z * U + OY];
  const pts = a => a.map(p => iso(...p).map(v => v.toFixed(1)).join(",")).join(" ");
  const poly = (a, fill, extra = "") => `<polygon points="${pts(a)}" fill="${fill}" ${extra}/>`;

  // a box seen from +x+y: top, +y face ("l") and +x face ("r")
  function box(x, y, z, w, d, h, top, l, r, cls = "") {
    const c = cls ? ` class="${cls}"` : "";
    return `<g${c}>` +
      poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], l) +
      poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], r) +
      poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], top) + `</g>`;
  }

  // --------------------------------------------------------------- room shell
  function sky(hour) {
    if (hour < 6 || hour >= 20) return ["#0B1430", "#22325A", true];
    if (hour < 8) return ["#F2A66B", "#7FA6D8", false];
    if (hour < 17) return ["#8EC3F0", "#DDEFFF", false];
    return ["#E9876B", "#53568F", true];
  }

  function shell(hour) {
    const [s1, s2, lit] = sky(hour);
    let g = `<defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s1}"/><stop offset="1" stop-color="${s2}"/></linearGradient>
      <linearGradient id="scrOn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5FA8FF"/><stop offset="1" stop-color="#1D4E9E"/></linearGradient>
      <radialGradient id="lamp" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF3C4" stop-opacity=".55"/><stop offset="1" stop-color="#FFF3C4" stop-opacity="0"/></radialGradient>
    </defs>`;
    // floor with a subtle tile grid
    g += poly([[0, 0, 0], [W, 0, 0], [W, D, 0], [0, D, 0]], "#2B3447");
    for (let i = 1; i < W; i++) g += `<line x1="${iso(i, 0)[0]}" y1="${iso(i, 0)[1]}" x2="${iso(i, D)[0]}" y2="${iso(i, D)[1]}" class="tile"/>`;
    for (let j = 1; j < D; j++) g += `<line x1="${iso(0, j)[0]}" y1="${iso(0, j)[1]}" x2="${iso(W, j)[0]}" y2="${iso(W, j)[1]}" class="tile"/>`;
    // walls
    g += poly([[0, 0, 0], [W, 0, 0], [W, 0, H], [0, 0, H]], "#202838");
    g += poly([[0, 0, 0], [0, D, 0], [0, D, H], [0, 0, H]], "#1A2130");
    g += poly([[0, 0, H], [W, 0, H], [W, -0.15, H], [0, -0.15, H]], "#3A465E");
    // windows on the left wall with a skyline
    for (let k = 0; k < 4; k++) {
      const a = 1 + k * 2.1, b = a + 1.7, z1 = 0.95, z2 = 2.6;
      g += poly([[0, a, z1], [0, b, z1], [0, b, z2], [0, a, z2]], "url(#sky)", 'class="win"');
      let x = a, seed = k * 7 + 3;
      while (x < b - 0.05) {
        const bw = 0.22 + ((seed * 37) % 10) / 40, bh = 0.25 + ((seed * 53) % 10) / 14;
        const x2 = Math.min(b, x + bw);
        g += poly([[0, x, z1], [0, x2, z1], [0, x2, z1 + bh], [0, x, z1 + bh]], lit ? "#121A2E" : "#6C7F9E");
        if (lit) for (let w = 0; w < 3; w++) {
          const wy = x + 0.06 + w * 0.07, wz = z1 + 0.12 + ((seed + w) % 4) * 0.12;
          if ((seed + w) % 3 && wy < x2 - 0.04) g += poly([[0, wy, wz], [0, wy + 0.035, wz], [0, wy + 0.035, wz + 0.05], [0, wy, wz + 0.05]], "#F6D77A");
        }
        x = x2 + 0.04; seed++;
      }
      g += poly([[0, a, z1 - 0.05], [0, b, z1 - 0.05], [0, b, z1], [0, a, z1]], "#4A5873");
    }
    // big market screen on the back wall + ticker
    g += poly([[0.8, 0, 1.15], [5.2, 0, 1.15], [5.2, 0, 2.65], [0.8, 0, 2.65]], "#0B1220");
    g += poly([[0.9, 0, 1.25], [5.1, 0, 1.25], [5.1, 0, 2.55], [0.9, 0, 2.55]], "#0F1B2E");
    const curve = [[0.9, 1.5], [1.4, 1.75], [1.9, 1.6], [2.4, 2.0], [2.9, 1.85], [3.4, 2.2], [3.9, 2.05], [4.5, 2.35], [5.1, 2.3]];
    g += `<polyline class="chart" points="${curve.map(([x, z]) => iso(x, 0, z).map(v => v.toFixed(1)).join(",")).join(" ")}"/>`;
    const [tx, ty] = iso(5.55, 0, 2.3);
    g += poly([[5.45, 0, 2.18], [7.75, 0, 2.18], [7.75, 0, 2.62], [5.45, 0, 2.62]], "#07101C");
    g += `<text id="ticker" class="ticker" transform="matrix(${C},${S},0,1,${tx.toFixed(1)},${ty.toFixed(1)})">US10Y —</text>`;
    // ceiling lamps glow
    for (const [lx, ly] of [[3, 5.5], [7, 5.5], [3, 8.5], [7, 8.5]]) {
      const [cx, cy] = iso(lx, ly, 0);
      g += `<ellipse class="lampglow" cx="${cx}" cy="${cy}" rx="${2.2 * U}" ry="${1.1 * U}" fill="url(#lamp)"/>`;
    }
    return g;
  }

  // --------------------------------------------------------------- furniture and people
  function plant(x, y) {
    let g = box(x - 0.22, y - 0.22, 0, 0.44, 0.44, 0.42, "#E8E4DA", "#CFC9BC", "#BDB6A8");
    const [cx, cy] = iso(x, y, 0.95);
    g += `<g class="leaves"><ellipse cx="${cx}" cy="${cy}" rx="11" ry="13" fill="#2F7D55"/><ellipse cx="${cx - 5}" cy="${cy + 3}" rx="7" ry="9" fill="#3E9A68"/><ellipse cx="${cx + 5}" cy="${cy - 3}" rx="6" ry="8" fill="#4FB07A"/></g>`;
    return g;
  }

  function monitors(cx, y) {
    let g = "";
    for (const dx of [-0.3, 0.3]) {
      const x = cx + dx - 0.26;
      g += box(cx + dx - 0.03, y + 0.02, 0.75, 0.06, 0.04, 0.1, "#39414F", "#2A303B", "#323946");
      g += `<g class="mon">` +
        poly([[x, y + 0.06, 0.84], [x + 0.52, y + 0.06, 0.84], [x + 0.52, y + 0.06, 1.2], [x, y + 0.06, 1.2]], "#0E1626", 'class="scr"') +
        poly([[x + 0.52, y, 0.84], [x + 0.52, y + 0.06, 0.84], [x + 0.52, y + 0.06, 1.2], [x + 0.52, y, 1.2]], "#232A36") +
        `<polyline class="scrline" points="${[[0.05, 0.92], [0.17, 1.02], [0.27, 0.97], [0.38, 1.1], [0.48, 1.06]].map(([a, z]) => iso(x + a, y + 0.06, z).map(v => v.toFixed(1)).join(",")).join(" ")}"/>` +
        `</g>`;
    }
    return g;
  }

  // seated, back to the viewer, facing the desk at -y
  function person(a, x, y) {
    let g = box(x - 0.24, y - 0.18, 0.36, 0.48, 0.44, 0.08, "#3B4252", "#2C323F", "#343B4A");   // seat
    g += box(x - 0.03, y + 0.02, 0, 0.06, 0.06, 0.36, "#555", "#444", "#4A4A4A");              // post
    g += `<g class="body">`;
    g += box(x - 0.2, y - 0.14, 0.44, 0.4, 0.28, 0.6, a.shade, a.color, a.shade);               // torso
    g += `<g class="arms">` + box(x - 0.3, y - 0.5, 0.83, 0.12, 0.38, 0.1, a.color, a.shade, a.shade) +
                              box(x + 0.18, y - 0.5, 0.83, 0.12, 0.38, 0.1, a.color, a.shade, a.shade) + `</g>`;
    g += box(x - 0.24, y + 0.12, 0.44, 0.48, 0.08, 0.34, "#4A5263", "#3B4252", "#434B5C");      // backrest (low)
    const [hx, hy] = iso(x, y, 1.27);
    g += `<circle cx="${hx}" cy="${hy}" r="${0.2 * U}" fill="${a.skin}"/>` +
         `<path d="M${hx - 0.2 * U} ${hy + 1} a${0.2 * U} ${0.2 * U} 0 0 1 ${0.4 * U} 0 q0 ${0.18 * U} -${0.2 * U} ${0.2 * U} q-${0.2 * U} 0 -${0.2 * U} -${0.2 * U}z" fill="${a.hair}"/>`;
    g += `</g>`;
    return g;
  }

  // the Capo faces the room from behind his desk
  function capo(a, x, y) {
    let g = box(x - 0.26, y - 0.2, 0.36, 0.52, 0.46, 0.08, "#3B4252", "#2C323F", "#343B4A");
    g += box(x - 0.26, y - 0.3, 0.44, 0.52, 0.1, 0.7, "#4A5263", "#3B4252", "#434B5C");          // tall backrest
    g += `<g class="body">` + box(x - 0.21, y - 0.12, 0.44, 0.42, 0.3, 0.62, a.shade, a.color, a.shade);
    const [tx1, ty1] = iso(x - 0.06, y + 0.18, 1.04), [tx2, ty2] = iso(x + 0.06, y + 0.18, 1.04), [tx3, ty3] = iso(x, y + 0.18, 0.62);
    g += `<polygon points="${tx1},${ty1} ${tx2},${ty2} ${tx3},${ty3}" fill="#F2F2F2"/>`;
    const [kx, ky] = iso(x, y + 0.19, 0.95), [kx2, ky2] = iso(x, y + 0.19, 0.7);
    g += `<line x1="${kx}" y1="${ky}" x2="${kx2}" y2="${ky2}" stroke="#C9962B" stroke-width="2.4" stroke-linecap="round"/>`;
    const [hx, hy] = iso(x, y, 1.28);
    g += `<circle cx="${hx}" cy="${hy}" r="${0.2 * U}" fill="${a.skin}"/>` +
         `<path d="M${hx - 0.2 * U} ${hy - 1} a${0.2 * U} ${0.2 * U} 0 0 1 ${0.4 * U} 0 q-${0.2 * U} -${0.08 * U} -${0.4 * U} 0z" fill="${a.hair}"/>` +
         `<circle cx="${hx - 1.6}" cy="${hy + 1}" r=".9" fill="#222"/><circle cx="${hx + 1.6}" cy="${hy + 1}" r=".9" fill="#222"/>`;
    return g + `</g>`;
  }

  function badges(id, x, y, z) {
    const [bx, by] = iso(x, y, z);
    return `<g class="bubble" transform="translate(${bx.toFixed(1)},${(by - 6).toFixed(1)})">
        <rect x="-11" y="-9" width="22" height="12" rx="6" fill="#FFFFFF"/><path d="M-2 3 l2 4 l3 -4z" fill="#FFFFFF"/>
        <circle class="d1" cx="-5" cy="-3" r="1.6"/><circle class="d2" cx="0" cy="-3" r="1.6"/><circle class="d3" cx="5" cy="-3" r="1.6"/></g>
      <g class="check" transform="translate(${bx.toFixed(1)},${(by - 6).toFixed(1)})"><circle r="6" cy="-3" fill="#2FA36B"/>
        <path d="M-3 -3 l2 2 l4 -4" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
      <g class="nametag" transform="translate(${bx.toFixed(1)},${(by - 4).toFixed(1)})"><rect class="ntbg" x="${-(id.length * 2.6 + 7)}" y="-8" width="${id.length * 5.2 + 14}" height="11" rx="5.5"/>
        <path d="M-2 3 l2 3 l2 -3z" class="ntbg"/><text class="nt" text-anchor="middle" y="0.5">${id}</text></g>`;
  }

  // --------------------------------------------------------------- layout
  const ROW_A = {deskY: 3.9, seatY: 5.25, xs: [1.9, 3.85, 5.8, 7.75, 9.7]};
  const ROW_B = {deskY: 6.9, seatY: 8.25, xs: [1.5, 3.2, 4.9, 6.6, 8.3, 10.0]};
  const desk = (y) => box(0.8, y, 0, 10.4, 0.85, 0.74, "#D8C2A0", "#B79B74", "#A88B64") +
                      box(0.8, y + 0.85, 0, 10.4, 0.02, 0.55, "#8D7556", "#7E684C", "#7E684C");

  function build(el, agents, onPick) {
    const hour = Number(new Intl.DateTimeFormat("en-GB", {hour: "numeric", hourCycle: "h23", timeZone: "Europe/Rome"}).format(new Date()));
    const byId = Object.fromEntries(agents.map(a => [a.id, a]));
    const team = agents.filter(a => a.id !== "capo" && a.id !== "research");
    let g = shell(hour);

    // Capo's glass office at the back right
    g += poly([[7.9, 0, 0.01], [W, 0, 0.01], [W, 3.2, 0.01], [7.9, 3.2, 0.01]], "#33405A");
    g += box(9.0, 0.9, 0, 2.0, 0.8, 0.72, "#7A5A3C", "#5E452E", "#523C28");
    g += `<g class="agent" data-id="capo">${capo(byId.capo, 10.0, 0.55)}` + monitorsCapo() + hit(10.0, 0.9, 1.2) + badges(byId.capo.short, 10.0, 0.55, 1.75) + `</g>`;
    g += poly([[7.9, 3.2, 0], [W, 3.2, 0], [W, 3.2, 2.5], [7.9, 3.2, 2.5]], "rgba(190,220,255,.13)", 'stroke="rgba(200,225,255,.45)" stroke-width=".8"');
    g += poly([[7.9, 0, 0], [7.9, 3.2, 0], [7.9, 3.2, 2.5], [7.9, 0, 2.5]], "rgba(190,220,255,.08)", 'stroke="rgba(200,225,255,.35)" stroke-width=".8"');
    const [lx, ly] = iso(8.3, 3.2, 2.15);
    g += `<text class="glasslabel" transform="matrix(${C},${S},0,1,${lx.toFixed(1)},${ly.toFixed(1)})">CAPO · EDITOR-IN-CHIEF</text>`;
    g += plant(0.55, 0.55) + plant(5.55, 0.45);
    // Research desk next to the Capo's office (Taylor model, research sessions, nightly runs)
    if (byId.research) {
      g += box(5.9, 1.05, 0, 1.65, 0.7, 0.74, "#D8C2A0", "#B79B74", "#A88B64");
      g += box(7.12, 1.12, 0.74, 0.3, 0.22, 0.09, "#F4F1EA", "#DCD6C8", "#CFC8B8");   // stack of papers
      g += box(7.14, 1.14, 0.83, 0.26, 0.2, 0.05, "#FFFFFF", "#E6E1D5", "#D9D3C5");
      g += `<g class="agent" data-id="research">` + monitors(6.55, 1.17) + person(byId.research, 6.55, 2.45) +
           hit(6.55, 2.45, 1.1) + badges(byId.research.short, 6.55, 2.45, 1.62) + `</g>`;
    }

    for (const [row, ids] of [[ROW_A, team.slice(0, 5)], [ROW_B, team.slice(5, 11)]]) {
      g += desk(row.deskY);
      ids.forEach((a, i) => {
        const x = row.xs[i];
        g += `<g class="agent" data-id="${a.id}">` + monitors(x, row.deskY + 0.12) + person(a, x, row.seatY) +
             hit(x, row.seatY, 1.1) + badges(a.short, x, row.seatY, 1.62) + `</g>`;
      });
    }
    g += plant(11.45, 8.85) + plant(0.5, 8.85);

    const [x0] = iso(0, 7.6), [x1] = iso(W, 1.3), [, y1] = iso(10.6, 8.7);
    FULL = [x0, 6, x1 - x0, y1 - 6];
    POS = {capo: iso(10.0, 0.55, 1.3), research: iso(6.55, 2.45, 1.3)};
    team.forEach((a, i) => { const r = i < 5 ? ROW_A : ROW_B, x = r.xs[i < 5 ? i : i - 5]; POS[a.id] = iso(x, r.seatY, 1.3); });
    el.innerHTML = `<svg viewBox="${FULL.map(v => v.toFixed(1)).join(" ")}" role="img" aria-label="The desk: isometric trading floor with the agents">${g}</svg>`;
    VIEW = FULL.slice();
    el.querySelectorAll(".agent").forEach(n => n.addEventListener("click", () => onPick(n.dataset.id)));
  }

  function monitorsCapo() { return monitors(10.0, 1.05).replace(/class="mon"/g, 'class="mon capo-mon"'); }

  function hit(x, y, h) {
    const [a, b] = iso(x, y, h + 0.4), [c, d] = iso(x, y, 0);
    return `<rect class="hit" x="${(a - 16).toFixed(1)}" y="${(b - 4).toFixed(1)}" width="32" height="${(d - b + 6).toFixed(1)}" rx="6"/>`;
  }

  // states: {id: "idle"|"working"|"done"|"failed"}, selected: id or null
  function update(el, states, selected) {
    el.querySelectorAll(".agent").forEach(n => {
      const s = states[n.dataset.id] || "idle";
      n.setAttribute("class", `agent ${s}${selected === n.dataset.id ? " selected" : ""}`);
    });
  }

  // zoom the camera on one agent (phones), or back to the whole floor
  let FULL = null, POS = {}, VIEW = null, anim = 0;
  function focus(el, id, zoom) {
    const svg = el.querySelector("svg");
    if (!svg || !FULL) return;
    let target = FULL;
    if (id && POS[id] && zoom > 1) {
      const w = FULL[2] / zoom, h = FULL[3] / zoom, [cx, cy] = POS[id];
      const x = Math.min(Math.max(cx - w / 2, FULL[0]), FULL[0] + FULL[2] - w);
      const y = Math.min(Math.max(cy - h * 0.45, FULL[1]), FULL[1] + FULL[3] - h);
      target = [x, y, w, h];
    }
    const from = VIEW.slice(), t0 = performance.now(), dur = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 450;
    cancelAnimationFrame(anim);
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      VIEW = from.map((v, i) => v + (target[i] - v) * e);
      svg.setAttribute("viewBox", VIEW.map(v => v.toFixed(1)).join(" "));
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }

  function ticker(el, text) { const t = el.querySelector("#ticker"); if (t && text) t.textContent = text; }

  return {build, update, ticker, focus};
})();
