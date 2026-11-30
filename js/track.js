'use strict';
// Track building (height of the ground everywhere) and track-specific drawing.

const START_X = 300, STEP = 4, X0 = -1000;
let world = WORLDS[0];
let FINISH_X = 20000, TRACK_END = 21000, N = 0, heights = null;
let lapLen = 0, laps = 1;
let jumps = [], mudZones = [], pickups = [], decos = [];
let kickers = [], decks = [], bumps = [], tunnels = [], corners = [];

function buildTrack(wd) {
  world = wd;
  laps = wd.laps || 1;
  lapLen = wd.length;
  FINISH_X = laps > 1 ? START_X + lapLen * laps : wd.length;
  TRACK_END = FINISH_X + 1000;
  const R = rng(wd.seed);
  jumps = []; mudZones = []; kickers = []; decks = []; bumps = []; tunnels = []; corners = [];

  if (!wd.kind) { // hill worlds (same order of random numbers as before, so tracks stay the same)
    for (let x = 2400; x < FINISH_X - 1600; x += wd.jump.every * (0.8 + R() * 0.4)) jumps.push(x);
    if (wd.mud) {
      for (let x = 1500; x < FINISH_X - 1200; x += 1300 + R() * 900) {
        if (jumps.some(j => Math.abs(j - x) < 600)) continue;
        mudZones.push({ x0: x, x1: x + 220 + R() * 200 });
      }
    }
  }
  if (wd.kind === 'city') buildCity(R);
  if (wd.kind === 'circuit') buildCircuit(R);

  N = Math.ceil((TRACK_END - X0 + 1000) / STEP);
  heights = new Float32Array(N);
  const hp = wd.hills, ph = hp ? [R() * 6, R() * 6, R() * 6, R() * 6] : null;
  for (let i = 0; i < N; i++) {
    const x = X0 + i * STEP;
    let h;
    if (wd.kind === 'circuit') {
      const t = x - START_X, P = 2 * Math.PI / lapLen;
      h = 26 * Math.sin(t * P * 2) + 12 * Math.sin(t * P * 5 + 1) - 12 * Math.sin(1);
      h *= smooth((x + 400) / 900);
    } else {
      const t = x - 600;
      h = hp.a1 * Math.sin(t / hp.l1 + ph[0]) + hp.a2 * Math.sin(t / hp.l2 + ph[1])
        + hp.a3 * Math.sin(t / hp.l3 + ph[2]) + hp.a4 * Math.sin(t / hp.l4 + ph[3]);
      h *= smooth((x - 500) / 1300) * smooth((FINISH_X - 150 - x) / 1300);
    }
    if (jumps.length) {
      const jp = wd.jump;
      for (const jx of jumps) {
        const d = x - jx;
        if (d < -800 || d > 500) continue;
        const sg = d < 0 ? jp.up : jp.down;
        h += jp.h * Math.exp(-(d / sg) * (d / sg));
      }
    }
    h += featureHeight(x);
    heights[i] = h;
  }

  decos = [];
  const decoEnd = laps > 1 ? START_X + lapLen : TRACK_END + 600;
  for (let x = 100; x < decoEnd;) {
    decos.push({ x, type: wd.decos[Math.floor(R() * wd.decos.length)], s: 0.7 + R() * 0.6, flip: R() < 0.5 });
    x += 220 + R() * 520;
  }
  if (laps > 1) { // the same circuit again for every lap
    const lap1 = decos.slice();
    for (let k = 1; k <= laps; k++) for (const d of lap1) decos.push({ ...d, x: d.x + k * lapLen });
  }
  decos = decos.filter(d => !tunnels.some(t => d.x > t.x0 - 60 && d.x < t.x1 + 60) && !decks.some(k => d.x > k.x0 && d.x < k.x0 + k.up + k.top + k.down));

  pickups = [];
  for (let x = 2200; x < FINISH_X - 900; x += 2200 + R() * 900) {
    let px = x;
    if (jumps.some(j => Math.abs(j - px) < 350)) px += 450;
    if (kickers.some(k => Math.abs(k.x - px) < 400)) px += 500;
    pickups.push({ x: px, h: 55, type: 'turbo', taken: false });
  }
  if (wd.kind === 'city') addParcels(R);
}

// ---- City: ramps, roof decks of parking garages, speed bumps, tunnels ----
function buildCity(R) {
  // Every round uses each obstacle once, in a shuffled order, so the city always has all of them
  let x = 1800, bag = [];
  while (x < FINISH_X - 1800) {
    if (!bag.length) bag = ['kicker', 'deck', 'kicker', 'bumps', 'tunnel'].sort(() => R() - 0.5);
    const k = bag.pop();
    if (k === 'kicker') { kickers.push({ x: x + 260, L: 260, H: 85 }); x += 260 + 1000 + R() * 300; }
    else if (k === 'deck') { const top = 520 + R() * 220; decks.push({ x0: x, up: 300, top, down: 300, H: 115 }); x += 600 + top + 800; }
    else if (k === 'bumps') { for (let j = 0; j < 3; j++) bumps.push(x + j * 120); x += 360 + 800; }
    else { tunnels.push({ x0: x, x1: x + 760 }); x += 760 + 800; }
  }
}
function addParcels(R) {
  for (const d of decks) pickups.push({ x: d.x0 + d.up + d.top / 2, h: 55, type: 'box', taken: false });
  for (const k of kickers) pickups.push({ x: k.x + 230, h: 150, type: 'box', taken: false });
  for (const t of tunnels) pickups.push({ x: (t.x0 + t.x1) / 2, h: 50, type: 'box', taken: false });
}

// ---- Circuit: corners where you have to slow down ----
function buildCircuit(R) {
  const spots = [[0.2, 430], [0.47, 370], [0.74, 450]];
  for (let k = 0; k < laps; k++) {
    for (const [f, limit] of spots) {
      const x0 = START_X + k * lapLen + f * lapLen;
      corners.push({ x0, x1: x0 + 520, limit });
    }
  }
}

function featureHeight(x) {
  let h = 0;
  for (const k of kickers) {
    const d = x - k.x;
    if (d > -k.L && d <= 0) h += k.H * Math.pow((d + k.L) / k.L, 1.6);
    else if (d > 0 && d < 30) h += k.H * (1 - d / 30);
  }
  for (const k of decks) {
    const u = x - k.x0;
    if (u < 0 || u > k.up + k.top + k.down) continue;
    if (u < k.up) h += k.H * smooth(u / k.up);
    else if (u < k.up + k.top) h += k.H;
    else h += k.H * (1 - smooth((u - k.up - k.top) / k.down));
  }
  for (const b of bumps) { const d = (x - b) / 16; if (Math.abs(d) < 4) h += 12 * Math.exp(-d * d); }
  return h;
}

function ground(x) {
  let f = (x - X0) / STEP;
  f = clamp(f, 0, N - 2);
  const i = f | 0, r = f - i;
  return heights[i] * (1 - r) + heights[i + 1] * r;
}
const slope = x => (ground(x + 3) - ground(x - 3)) / 6;
const inMud = x => mudZones.some(z => x > z.x0 && x < z.x1);
const cornerAt = x => corners.find(c => x > c.x0 && x < c.x1);

// ---------- Drawing ----------
let S = 1;
const sx = x => (x - cam.x) * S + W * 0.38;
const sy = y => H * 0.6 - (y - cam.y) * S;
const worldX = px => cam.x + (px - W * 0.38) / S;
const visible = (x0, x1) => x1 > worldX(-60) && x0 < worldX(W + 60);

function pathAlong(x0, x1, dy, back) {
  for (let x = x0; x <= x1; x += 6) ctx.lineTo(sx(x), sy(ground(x)) + dy * S);
  if (back) for (let x = x1; x >= x0; x -= 6) ctx.lineTo(sx(x), sy(ground(x)) + back * S);
}
function groundPath() {
  ctx.beginPath();
  for (let px = -10; px <= W + 10; px += 6) {
    const y = sy(ground(worldX(px)));
    px === -10 ? ctx.moveTo(px, y) : ctx.lineTo(px, y);
  }
}
function drawGround() {
  groundPath();
  ctx.lineTo(W + 10, H + 10); ctx.lineTo(-10, H + 10); ctx.closePath();
  const g = ctx.createLinearGradient(0, H * 0.4, 0, H);
  g.addColorStop(0, world.ground[0]); g.addColorStop(1, world.ground[1]);
  ctx.fillStyle = g; ctx.fill();
  drawDecks();
  groundPath();
  ctx.strokeStyle = world.edge; ctx.lineWidth = 9 * S; ctx.stroke();
  ctx.strokeStyle = world.edgeHi; ctx.lineWidth = 3 * S; ctx.stroke();
  if (world.road) drawRoadLines();
  drawKickers(); drawBumps(); drawCorners();
}

function drawRoadLines() {
  ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 4 * S;
  const x0 = Math.floor(worldX(-40) / 160) * 160;
  for (let x = x0; x < worldX(W + 40); x += 160) {
    ctx.beginPath(); pathAlong(x, x + 80, 26); ctx.stroke();
  }
}

// Parking garage under each roof deck
function drawDecks() {
  for (const d of decks) {
    const x0 = d.x0 + d.up * 0.5, x1 = d.x0 + d.up + d.top + d.down * 0.5;
    if (!visible(x0, x1)) continue;
    const base = (x) => sy(ground(x) - featureHeight(x));
    ctx.fillStyle = '#8f96a3';
    ctx.beginPath(); ctx.moveTo(sx(x0), base(x0));
    pathAlong(x0, x1, 6); ctx.lineTo(sx(x1), base(x1)); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6c7380';
    const top = d.x0 + d.up, end = top + d.top;
    for (let lvl = 0; lvl < 3; lvl++) {
      const yy = ground(top) - featureHeight(top) + 20 + lvl * 30;
      ctx.fillRect(sx(top + 10), sy(yy + 14), (end - top - 20) * S, 10 * S);
    }
    ctx.fillStyle = '#2f7de1'; rr(ctx, sx(top + 30), sy(ground(top) - 40), 30 * S, 30 * S, 4 * S); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${22 * S}px sans-serif`; ctx.fillText('P', sx(top + 37), sy(ground(top) - 63));
  }
}

function drawKickers() {
  for (const k of kickers) {
    if (!visible(k.x - k.L, k.x + 30)) continue;
    const base = x => sy(ground(x) - featureHeight(x));
    ctx.fillStyle = '#f08a24';
    ctx.beginPath(); ctx.moveTo(sx(k.x - k.L), base(k.x - k.L));
    pathAlong(k.x - k.L, k.x, 0); ctx.lineTo(sx(k.x), base(k.x)); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#b85f10'; ctx.lineWidth = 3 * S; ctx.stroke();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 5 * S;
    for (let x = k.x - k.L + 40; x < k.x; x += 45) { ctx.beginPath(); pathAlong(x, x + 16, 3); ctx.stroke(); }
    ctx.fillStyle = '#555'; ctx.fillRect(sx(k.x) - 4 * S, sy(ground(k.x)), 6 * S, featureHeight(k.x) * S);
  }
}
function drawBumps() {
  for (const b of bumps) {
    if (!visible(b - 40, b + 40)) continue;
    ctx.lineWidth = 6 * S;
    for (let i = -2; i < 2; i++) {
      ctx.strokeStyle = i % 2 ? '#222' : '#ffcc00';
      ctx.beginPath(); pathAlong(b + i * 12, b + i * 12 + 12, 2); ctx.stroke();
    }
  }
}
function drawCorners() {
  for (const c of corners) {
    if (!visible(c.x0 - 600, c.x1)) continue;
    ctx.lineWidth = 9 * S;
    for (let x = c.x0, i = 0; x < c.x1; x += 30, i++) {
      ctx.strokeStyle = i % 2 ? '#ffffff' : '#e5322b';
      ctx.beginPath(); pathAlong(x, x + 30, 0); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 4 * S;
    for (let x = c.x0 + 40; x < c.x1 - 40; x += 70) {
      const gx = sx(x), gy = sy(ground(x)) + 28 * S;
      ctx.beginPath(); ctx.moveTo(gx - 10 * S, gy - 8 * S); ctx.lineTo(gx, gy); ctx.lineTo(gx - 10 * S, gy + 8 * S); ctx.stroke();
    }
  }
}
// Warning sign before a corner
function drawCornerSigns() {
  for (const c of corners) {
    const x = c.x0 - 480;
    if (!visible(x - 80, x + 80)) continue;
    const gx = sx(x), gy = sy(ground(x));
    ctx.fillStyle = '#555'; ctx.fillRect(gx - 3 * S, gy - 120 * S, 6 * S, 120 * S);
    ctx.fillStyle = '#fff'; rr(ctx, gx - 46 * S, gy - 170 * S, 92 * S, 56 * S, 8 * S); ctx.fill();
    ctx.strokeStyle = '#e5322b'; ctx.lineWidth = 6 * S; rr(ctx, gx - 46 * S, gy - 170 * S, 92 * S, 56 * S, 8 * S); ctx.stroke();
    ctx.fillStyle = '#e5322b'; ctx.font = `900 ${26 * S}px "Arial Rounded MT Bold", sans-serif`; ctx.textAlign = 'center';
    ctx.fillText('REM!', gx, gy - 132 * S); ctx.textAlign = 'start';
  }
}

function drawTunnelsBack() {
  for (const t of tunnels) {
    if (!visible(t.x0 - 40, t.x1 + 40)) continue;
    ctx.fillStyle = '#2b2f36';
    ctx.beginPath(); pathAlong(t.x0, t.x1, -190, 4); ctx.closePath(); ctx.fill();
    for (let x = t.x0 + 60; x < t.x1 - 30; x += 120) {
      ctx.fillStyle = '#ffe9a0'; ctx.fillRect(sx(x), sy(ground(x) + 175), 28 * S, 6 * S);
    }
  }
}
function drawTunnelsFront() {
  for (const t of tunnels) {
    if (!visible(t.x0 - 40, t.x1 + 40)) continue;
    ctx.fillStyle = '#9aa1ab';
    ctx.beginPath(); pathAlong(t.x0 - 30, t.x1 + 30, -250, -190); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7d8691';
    for (const x of [t.x0 - 30, t.x1]) ctx.fillRect(sx(x), sy(ground(x) + 250), 30 * S, 250 * S);
    ctx.fillStyle = '#ffcc00'; ctx.fillRect(sx(t.x0 - 30), sy(ground(t.x0) + 200), 30 * S, 10 * S);
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    ctx.beginPath(); pathAlong(t.x0, t.x1, -190, 4); ctx.closePath(); ctx.fill();
  }
}

function drawMud() {
  for (const z of mudZones) {
    if (!visible(z.x0, z.x1)) continue;
    const bulge = (x, a) => sy(ground(x)) - a * S * Math.sin(Math.PI * (x - z.x0) / (z.x1 - z.x0));
    ctx.fillStyle = '#2e1a08';
    ctx.beginPath();
    for (let x = z.x0; x <= z.x1; x += 8) ctx.lineTo(sx(x), bulge(x, 13));
    for (let x = z.x1; x >= z.x0; x -= 8) ctx.lineTo(sx(x), sy(ground(x)) + 16 * S);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#b58650'; ctx.lineWidth = 4 * S;
    ctx.beginPath();
    for (let x = z.x0 + 20; x <= z.x1 - 20; x += 8) ctx.lineTo(sx(x), bulge(x, 11));
    ctx.stroke();
    ctx.fillStyle = '#a77b46';
    for (let x = z.x0 + 30; x < z.x1 - 20; x += 41) {
      ctx.beginPath(); ctx.arc(sx(x), sy(ground(x)) - 6 * S, (4 + (x % 4)) * S, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawDecos() {
  for (const d of decos) {
    if (!visible(d.x - 150, d.x + 150)) continue;
    ctx.save();
    ctx.translate(sx(d.x), sy(ground(d.x) - featureHeight(d.x)) + 6 * S);
    const canFlip = !['billboard', 'busstop', 'flag', 'marshal'].includes(d.type); // these have text or a direction
    ctx.scale(S * d.s * (d.flip && canFlip ? -1 : 1), S * d.s);
    DECO[d.type]();
    ctx.restore();
  }
}

function drawPickups() {
  const t = performance.now() / 1000;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const p of pickups) {
    if (p.taken || !visible(p.x - 50, p.x + 50)) continue;
    const x = sx(p.x), y = sy(ground(p.x) + p.h + Math.sin(t * 3 + p.x) * 8);
    const r = 26 * S, box = p.type === 'box';
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 1.6);
    g.addColorStop(0, box ? 'rgba(255,255,200,.9)' : 'rgba(255,200,60,.9)'); g.addColorStop(1, 'rgba(255,200,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = box ? '#c98b4a' : '#ff7a1a'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * S; ctx.stroke();
    ctx.font = `${26 * S}px sans-serif`; ctx.fillText(box ? '📦' : '🔥', x, y + 2 * S);
  }
  ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
}

function drawGantry(x, checkered, label) {
  if (!visible(x - 120, x + 120)) return;
  const gy = sy(ground(x));
  const xl = sx(x - 10), xr = sx(x + 10), top = gy - 230 * S;
  ctx.fillStyle = '#555';
  ctx.fillRect(xl - 70 * S, top, 10 * S, 230 * S);
  ctx.fillRect(xr + 60 * S, top, 10 * S, 230 * S);
  const bx = xl - 70 * S, bw = (xr + 70 * S) - bx, bh = 44 * S, cells = 10, cw = bw / cells;
  if (checkered) {
    for (let i = 0; i < cells; i++) for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#222' : '#fff';
      ctx.fillRect(bx + i * cw, top + j * bh / 2, cw + 1, bh / 2 + 1);
    }
  } else {
    ctx.fillStyle = '#2f7de1'; ctx.fillRect(bx, top, bw, bh);
    ctx.fillStyle = '#fff'; ctx.font = `900 ${24 * S}px "Arial Rounded MT Bold", sans-serif`; ctx.textAlign = 'center';
    ctx.fillText(label, bx + bw / 2, top + bh * 0.72); ctx.textAlign = 'start';
  }
  ctx.strokeStyle = '#222'; ctx.lineWidth = 3 * S; ctx.strokeRect(bx, top, bw, bh);
  ctx.fillStyle = '#fff'; ctx.fillRect(xl, gy - 3 * S, xr - xl, 8 * S);
}
function drawFlags() {
  for (let k = 1; k < laps; k++) drawGantry(START_X + k * lapLen, false, 'RONDE ' + (k + 1));
  drawGantry(FINISH_X, true);
  drawCornerSigns();
}
