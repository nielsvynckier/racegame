'use strict';

// ---------- Canvas ----------
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
}
addEventListener('resize', resize);
resize();

// ---------- Saved progress (stays on this iPad) ----------
const SAVE_KEY = 'isaacrace_v2';
const save = { stars: 0, car: 'monster', colors: {}, best: {}, muted: false };
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s) Object.assign(save, s); } catch (e) {}
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
Sound.setMuted(save.muted);
const carColor = v => save.colors[v.id] || v.color;
const unlocked = item => save.stars >= item.unlock;
const STARS_FOR_PLACE = [3, 2, 1, 0];

// ---------- Track ----------
const START_X = 300, STEP = 4, X0 = -1000;
let world = WORLDS[0];
let FINISH_X = 20000, TRACK_END = 21000, N = 0, heights = null;
let jumps = [], mudZones = [], pickups = [], decos = [];

function buildTrack(wd) {
  world = wd;
  FINISH_X = wd.length; TRACK_END = FINISH_X + 1000;
  const R = rng(wd.seed);
  jumps = [];
  for (let x = 2400; x < FINISH_X - 1600; x += wd.jump.every * (0.8 + R() * 0.4)) jumps.push(x);
  mudZones = [];
  if (wd.mud) {
    for (let x = 1500; x < FINISH_X - 1200; x += 1300 + R() * 900) {
      if (jumps.some(j => Math.abs(j - x) < 600)) continue;
      mudZones.push({ x0: x, x1: x + 220 + R() * 200 });
    }
  }
  N = Math.ceil((TRACK_END - X0 + 1000) / STEP);
  heights = new Float32Array(N);
  const hp = wd.hills, ph = [R() * 6, R() * 6, R() * 6, R() * 6], jp = wd.jump;
  for (let i = 0; i < N; i++) {
    const x = X0 + i * STEP, t = x - 600;
    let h = hp.a1 * Math.sin(t / hp.l1 + ph[0]) + hp.a2 * Math.sin(t / hp.l2 + ph[1])
          + hp.a3 * Math.sin(t / hp.l3 + ph[2]) + hp.a4 * Math.sin(t / hp.l4 + ph[3]);
    h *= smooth((x - 500) / 1300) * smooth((FINISH_X - 150 - x) / 1300);
    for (const jx of jumps) {
      const d = x - jx;
      if (d < -800 || d > 500) continue;
      const sg = d < 0 ? jp.up : jp.down;
      h += jp.h * Math.exp(-(d / sg) * (d / sg));
    }
    heights[i] = h;
  }
  decos = [];
  for (let x = 100; x < TRACK_END + 600;) {
    decos.push({ x, type: wd.decos[Math.floor(R() * wd.decos.length)], s: 0.7 + R() * 0.6, flip: R() < 0.5 });
    x += 220 + R() * 520;
  }
  pickups = [];
  for (let x = 2200; x < FINISH_X - 900; x += 2200 + R() * 900) {
    let px = x;
    if (jumps.some(j => Math.abs(j - px) < 350)) px += 450;
    pickups.push({ x: px, taken: false });
  }
}
function ground(x) {
  let f = (x - X0) / STEP;
  f = clamp(f, 0, N - 2);
  const i = f | 0, r = f - i;
  return heights[i] * (1 - r) + heights[i + 1] * r;
}
const slope = x => (ground(x + 3) - ground(x - 3)) / 6;
const inMud = x => mudZones.some(z => x > z.x0 && x < z.x1);

// ---------- Physics ----------
const K = 60, C = 9, INERTIA = 1700, AIR_K = 7;
const TURBO_FORCE = 1100, TURBO_TIME = 1.3;

function makeCar(v, opts) {
  const wheels = v.wheels.map(w => ({ off: w.off, R: w.R, rest: w.rest, ext: w.rest * 0.6, spin: 0, gr: false }));
  const reach = Math.max(...wheels.map(w => w.R + w.ext));
  return {
    v, color: opts.color || v.color, st: vehicleStats(v), hl: v.hl, top: v.top,
    x: opts.x, y: ground(opts.x) + reach - ANCHOR_Y + 2,
    vx: 0, vy: 0, a: 0, w: 0, vt: 0, boost: 1, skill: opts.skill || 1,
    isPlayer: !!opts.isPlayer, aiTilt: opts.aiTilt || 0.4,
    wheels, grounded: 0, airT: 0, stuck: 0, flipShown: false,
    finished: false, place: 0, turbo: 0, turboT: 0,
  };
}

function stepCar(c, th, air, dt) {
  let ca = Math.cos(c.a), sa = Math.sin(c.a);
  let fx = 0, fy = -world.gravity, tq = 0, grounded = 0;

  // Suspension: a vertical spring under every wheel
  for (const wh of c.wheels) {
    const rx = wh.off * ca - ANCHOR_Y * sa, ry = wh.off * sa + ANCHOR_Y * ca;
    const px = c.x + rx, py = c.y + ry;
    const d = py - ground(px);
    const reach = wh.rest + wh.R;
    const vpy = c.vy + c.w * rx;
    if (d < reach && ca > 0.1) {
      const comp = reach - d;
      let F = K * comp - C * vpy;
      if (comp > wh.rest) F += K * 8 * (comp - wh.rest); // bottoming out
      if (F < 0) F = 0;
      fy += F; tq += rx * F;
      wh.gr = true; grounded++;
      wh.ext = clamp((d - wh.R) / Math.max(0.4, ca), 0, wh.rest);
    } else {
      wh.gr = false;
      wh.ext += (wh.rest - wh.ext) * Math.min(1, dt * 10);
    }
  }

  const sAng = Math.atan(slope(c.x)), tx = Math.cos(sAng), ty = Math.sin(sAng);
  const vt = c.vx * tx + c.vy * ty;
  c.vt = vt;
  const mud = inMud(c.x);
  const traction = c.st.traction * world.grip * (mud ? 0.8 : 1);
  const vmax = c.st.vmax * c.skill * c.boost * (mud ? 0.42 + 0.06 * c.v.grip : 1);
  let aa = tq / INERTIA;
  const tip = c.st.wheelie * world.gravity / 1500; // nose-lift per unit of push

  if (grounded) {
    let acc;
    if (th > 0) {
      acc = vt > vmax ? -(vt - vmax) * 3 : c.st.drive * c.skill * traction * (1 - vt / vmax);
      // Gas lifts the nose: too much on a steep hill and you go over!
      // (uses the engine's push, not the grip, so slippery snow can still tip you)
      if (acc > 0) aa += c.st.drive * c.skill * Math.max(0, 1 - vt / vmax) * (0.35 + 0.65 * traction) * tip;
    } else if (th < 0) {
      acc = vt > 20 ? -2000 * traction : -1100 * traction * Math.max(0, 1 + vt / 250);
    } else {
      acc = -vt * (mud ? 2.5 : 0.6);
    }
    acc *= grounded / 2;
    fx += acc * tx; fy += acc * ty;
    if (th === 0 && Math.abs(vt) < 40) { const k = 6 * world.grip; fx -= vt * tx * k; fy -= vt * ty * k; }
  } else {
    // In the air: gas tilts back, brake tilts forward. Stable cars steady themselves a bit.
    const target = Math.atan(slope(c.x + c.vx * 0.3));
    aa += air * AIR_K + wrapAngle(target - c.a) * c.st.airLevel - c.w * 0.6;
  }

  // Turbo
  if (c.turboT > 0) {
    c.turboT -= dt;
    if (vt < vmax * 1.3) { fx += Math.cos(c.a) * TURBO_FORCE; fy += Math.sin(c.a) * TURBO_FORCE; }
    if (grounded) aa += TURBO_FORCE * tip * 0.35; // turbo up a hill can tip you over too
  }

  c.vx += fx * dt; c.vy += fy * dt; c.w += aa * dt;
  c.w *= (1 - 1.2 * dt);
  c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.w * dt;

  // The body must not go through the ground
  ca = Math.cos(c.a); sa = Math.sin(c.a);
  let roofHit = false;
  const corners = [[-c.hl, c.top], [c.hl, c.top], [-c.hl, -8], [c.hl, -8], [0, c.top + 4]];
  for (let i = 0; i < corners.length; i++) {
    const [lx, ly] = corners[i];
    const wx = c.x + lx * ca - ly * sa, wy = c.y + lx * sa + ly * ca;
    const g = ground(wx);
    if (wy < g) {
      c.y += g - wy;
      if (c.vy < 0) c.vy *= -0.2;
      c.vx *= 0.98; c.w *= 0.9;
      if (i === 4 || (ly > 0 && Math.cos(c.a - sAng) < 0.5)) roofHit = true;
    }
  }

  if (c.x < 0) { c.x = 0; c.vx = Math.max(0, c.vx); }
  if (c.x > TRACK_END) { c.x = TRACK_END; c.vx = Math.min(0, c.vx); }

  for (const wh of c.wheels) wh.spin += wh.gr ? vt * dt / wh.R : th * 14 * dt;

  // Landing
  c.grounded = grounded;
  if (!grounded) c.airT += dt;
  else {
    if (c.airT > 0.4) land(c, Math.abs(wrapAngle(c.a - sAng)), tx, ty);
    c.airT = 0;
  }

  // Over the top: lying on the roof or side costs time
  const up = Math.cos(wrapAngle(c.a - sAng));
  const nearGround = c.y - ground(c.x) < 90;
  if (roofHit || (up < 0.3 && nearGround)) c.stuck += dt;
  else c.stuck = Math.max(0, c.stuck - dt * 2);
  if (c.stuck > 0.15 && !c.flipShown) {
    c.flipShown = true;
    if (c.isPlayer) {
      popup('Oeps!', c.x, c.y + 60, '#ff5a4f'); Sound.crash();
      if (!c.hinted) { c.hinted = true; setTimeout(() => popup('Tip: laat het gas even los op een heuvel!', player.x, player.y + 140, '#ffffff'), 700); }
    }
  }
  if (c.stuck > 2.2) {
    c.y = ground(c.x) + 90; c.a = Math.atan(slope(c.x));
    c.vx = c.vy = c.w = 0; c.stuck = 0; c.flipShown = false; c.airT = 0;
    if (c.isPlayer) spawnPoof(c.x, c.y);
  }
}

function land(c, diff, tx, ty) {
  if (diff < 0.22) {
    c.vx += tx * 180; c.vy += ty * 180;
    if (c.isPlayer) { popup('Super landing! ⚡', c.x, c.y + 70, '#ffd23f'); Sound.superLand(); }
  } else if (diff > 0.75) {
    c.vx *= 0.45; c.vy *= 0.45;
    if (c.isPlayer) { popup('Au!', c.x, c.y + 70, '#ff5a4f'); Sound.crash(); }
  } else if (c.isPlayer) Sound.land();
}

// Computer drivers use the same controls as Isaac: gas, brake, and tilt in the air
function aiControl(c) {
  const sAng = Math.atan(slope(c.x));
  if (c.grounded) return { th: wrapAngle(c.a - sAng) > c.aiTilt ? 0 : 1, air: 0 };
  const target = Math.atan(slope(c.x + c.vx * 0.25));
  const d = wrapAngle(c.a - target);
  return { th: 1, air: d > 0.12 ? -1 : d < -0.12 ? 1 : 0 };
}

// ---------- Game state ----------
let cars = [], player = null, finishOrder = [];
let state = 'title'; // title | map | garage | count | race | done
let countT = 0, lastCount = 0, doneT = 0, goT = 0, lastResult = null;
const cam = { x: 0, y: 0, zoom: 1 };
let particles = [], confetti = [], popups = [], flakes = [];
const input = { gas: false, brake: false };

const $ = id => document.getElementById(id);
const hud = $('hud'), placeEl = $('place'), trackEl = $('track'), countEl = $('count');
const gasBtn = $('gas'), brakeBtn = $('brake'), turboBtn = $('turbo'), turboCount = $('turboCount');
const screens = { title: $('startScreen'), map: $('mapScreen'), garage: $('garageScreen'), finish: $('finishScreen') };
let dots = [];

function showScreen(name) {
  for (const k in screens) screens[k].classList.toggle('hidden', k !== name);
  const inRace = name === null;
  hud.classList.toggle('hidden', !inRace);
  for (const b of [gasBtn, brakeBtn, turboBtn]) b.classList.toggle('hidden', !inRace);
}

function setupField(wi) {
  buildTrack(WORLDS[wi]);
  const pv = VEHICLES.find(v => v.id === save.car) || VEHICLES[0];
  player = makeCar(pv, { x: START_X, isPlayer: true, color: carColor(pv) });
  const rivals = world.rivals.filter(id => id !== pv.id).slice(0, 3);
  const starts = [400, 350, 230];
  const others = rivals.map((id, i) => {
    const v = VEHICLES.find(x => x.id === id);
    const skill = world.aiSpeed[i] / vehicleStats(v).vmax;
    return makeCar(v, { x: starts[i], skill, aiTilt: [0.5, 0.42, 0.36][i] });
  });
  cars = [...others, player];
  finishOrder = []; particles = []; confetti = []; popups = [];
  for (const p of pickups) p.taken = false;
  cam.x = player.x; cam.y = player.y; cam.zoom = 1;
  flakes = world.snow ? Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: 1.5 + Math.random() * 3, s: 0.05 + Math.random() * 0.08 })) : [];
  trackEl.querySelectorAll('.dot').forEach(d => d.remove());
  dots = cars.map(c => {
    const d = document.createElement('div');
    d.className = 'dot' + (c.isPlayer ? ' me' : '');
    d.style.background = c.color;
    trackEl.appendChild(d);
    return d;
  });
}

let currentWorld = 0;
function startRace(wi) {
  currentWorld = wi;
  setupField(wi);
  input.gas = input.brake = false;
  gasBtn.classList.remove('pressed'); brakeBtn.classList.remove('pressed');
  state = 'count'; countT = 3; lastCount = 0;
  showScreen(null);
  countEl.classList.remove('hidden');
  updateTurboBtn();
  Sound.engineStart();
}

function showCount(txt, color) {
  countEl.textContent = txt; countEl.style.color = color;
  countEl.classList.remove('pop'); void countEl.offsetWidth; countEl.classList.add('pop');
}

function ranking() {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.place - b.place;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.x - a.x;
  });
}

function updateTurboBtn() {
  turboCount.textContent = player.turbo;
  turboBtn.classList.toggle('empty', player.turbo === 0);
  turboBtn.classList.toggle('active', player.turboT > 0);
}

function useTurbo() {
  if (state !== 'race' || player.finished || player.turbo <= 0 || player.turboT > 0) return;
  player.turbo--; player.turboT = TURBO_TIME;
  Sound.turbo(); updateTurboBtn();
}

function playerFinished(place) {
  state = 'done'; doneT = 1.8;
  const before = save.stars;
  const earned = STARS_FOR_PLACE[place - 1];
  save.stars += earned;
  const best = save.best[world.id];
  if (!best || place < best) save.best[world.id] = place;
  persist();
  const unlocks = [...VEHICLES, ...WORLDS].filter(x => x.unlock > before && x.unlock <= save.stars).map(x => x.emoji + ' ' + x.name);
  lastResult = { place, earned, unlocks };
  Sound.fanfare(place);
  if (place === 1) burstConfetti();
}

const PLACE_STYLE = ['#f5b301', '#a7b4c2', '#d0844a', '#4f8fe8'];
const FINISH_TEXT = [
  ['🏆', '1e plaats!', 'Super Isaac, je hebt gewonnen!'],
  ['🥈', '2e plaats!', 'Bijna! Nog een keer?'],
  ['🥉', '3e plaats!', 'Goed gereden!'],
  ['🏅', '4e plaats', 'Probeer het nog eens!'],
];
function showFinish() {
  const r = lastResult, t = FINISH_TEXT[r.place - 1];
  $('trophy').textContent = t[0];
  $('placeText').textContent = t[1];
  $('cheer').textContent = t[2];
  $('earned').textContent = r.earned ? '+' + r.earned + ' ⭐' : '';
  const ul = $('unlocks');
  ul.innerHTML = '';
  if (r.unlocks.length) {
    ul.innerHTML = '<b>Nieuw vrijgespeeld!</b><br>' + r.unlocks.join('<br>');
    setTimeout(() => Sound.unlock(), 600);
  }
  showScreen('finish');
  Sound.engineStop();
}

// ---------- Update ----------
const PHYS_DT = 1 / 120;
let acc = 0;
function update(dt) {
  if (state === 'count') {
    countT -= dt;
    const n = Math.ceil(countT);
    if (n !== lastCount && n > 0) { lastCount = n; showCount(String(n), ['#e5413a', '#ff9f1c', '#ffd23f'][3 - n] || '#fff'); Sound.beep(); }
    if (countT <= 0) { state = 'race'; goT = 0.8; showCount('GO!', '#2fbf4a'); Sound.go(); }
  }
  if (goT > 0) { goT -= dt; if (goT <= 0) countEl.classList.add('hidden'); }

  const racing = state === 'race' || state === 'done';
  let th = 0;
  if (state === 'race' && !player.finished) th = input.gas ? 1 : input.brake ? -1 : 0;

  // A little help for computer cars that fall far behind
  for (const c of cars) if (!c.isPlayer) c.boost = clamp(1 - (c.x - player.x) / 6000, 0.97, 1.06);

  acc += dt;
  while (acc >= PHYS_DT) {
    acc -= PHYS_DT;
    for (const c of cars) {
      if (c.isPlayer) stepCar(c, th, th, PHYS_DT);
      else if (racing && !c.finished) { const k = aiControl(c); stepCar(c, k.th, k.air, PHYS_DT); }
      else stepCar(c, 0, 0, PHYS_DT);
      if (racing && !c.finished && c.x >= FINISH_X) {
        c.finished = true; finishOrder.push(c); c.place = finishOrder.length;
        if (c.isPlayer) playerFinished(c.place);
      }
    }
  }
  if (state === 'done' && doneT > 0) { doneT -= dt; if (doneT <= 0) showFinish(); }

  // Turbo pickups
  if (racing) {
    for (const p of pickups) {
      if (p.taken) continue;
      if (Math.abs(p.x - player.x) < 70 && Math.abs(ground(p.x) + 55 - player.y) < 110) {
        p.taken = true;
        if (player.turbo < 3) player.turbo++;
        popup('+🔥', p.x, ground(p.x) + 120, '#ff9f1c');
        Sound.pickup(); updateTurboBtn();
      }
    }
  }
  if (turboBtn.classList.contains('active') !== player.turboT > 0) updateTurboBtn();

  // Particles: dust and turbo flames
  const ca = Math.cos(player.a), sa = Math.sin(player.a);
  if (player.grounded && th > 0 && player.vt > 120 && Math.random() < 0.8) {
    const bx = player.x - player.v.wheels[0].R - 30 * ca;
    particles.push({ x: bx, y: ground(bx) + 6, vx: -60 - Math.random() * 80, vy: 40 + Math.random() * 80, life: 1, r: 8 + Math.random() * 10, c: world.dust, a: 0.6 });
  }
  if (player.turboT > 0) {
    const rx = player.x - player.hl * ca, ry = player.y - player.hl * sa;
    for (let i = 0; i < 2; i++) {
      particles.push({ x: rx, y: ry, vx: -ca * 300 + (Math.random() - 0.5) * 80, vy: -sa * 300 + (Math.random() - 0.5) * 80,
        life: 0.5, r: 6 + Math.random() * 8, c: Math.random() < 0.5 ? '255,160,30' : '255,220,60', a: 1 });
    }
  }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 60 * dt; p.life -= dt * 1.4; p.r += dt * 18; }
  particles = particles.filter(p => p.life > 0);
  for (const p of popups) p.t += dt;
  popups = popups.filter(p => p.t < 1.4);
  for (const p of confetti) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.rot += p.vr * dt; }
  confetti = confetti.filter(p => p.y < H + 40);
  for (const f of flakes) { f.y += f.s * dt; f.x += Math.sin(f.y * 20) * 0.0005 - player.vx * 0.00002; if (f.y > 1) f.y -= 1; f.x = (f.x % 1 + 1) % 1; }

  // Camera: follows Isaac, zooms out on big jumps
  const k = Math.min(1, dt * 4);
  cam.x += (player.x + clamp(player.vx * 0.35, -80, 240) - cam.x) * k;
  cam.y += (player.y - cam.y) * Math.min(1, dt * 3);
  const zt = clamp(1 - (player.y - ground(player.x) - 120) / 1400, 0.7, 1);
  cam.zoom += (zt - cam.zoom) * Math.min(1, dt * 2);

  // HUD
  if (state === 'count' || racing) {
    const myPlace = player.finished ? player.place : ranking().indexOf(player) + 1;
    const txt = myPlace + 'e';
    if (placeEl.textContent !== txt) { placeEl.textContent = txt; placeEl.style.background = PLACE_STYLE[myPlace - 1]; }
    cars.forEach((c, i) => { dots[i].style.left = (clamp((c.x - START_X) / (FINISH_X - START_X), 0, 1) * 100) + '%'; });
    Sound.engine(player.vt, th, player.turboT > 0);
  }
}

function popup(text, x, y, color) { popups.push({ text, x, y, color, t: 0 }); }
function spawnPoof(x, y) {
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    particles.push({ x, y, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, life: 1, r: 10, c: '255,255,255', a: 0.7 });
  }
}
function burstConfetti() {
  const cols = ['#e63b2e', '#ffc21a', '#2fbf4a', '#2f7de1', '#ff6fb5', '#fff'];
  for (let i = 0; i < 160; i++) {
    confetti.push({ x: W / 2 + (Math.random() - 0.5) * 200, y: H * 0.35, vx: (Math.random() - 0.5) * 900, vy: -300 - Math.random() * 600,
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, c: cols[i % cols.length], s: 8 + Math.random() * 8 });
  }
}

// ---------- Drawing ----------
let S = 1;
const sx = x => (x - cam.x) * S + W * 0.38;
const sy = y => H * 0.6 - (y - cam.y) * S;
const worldX = px => cam.x + (px - W * 0.38) / S;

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
  groundPath();
  ctx.strokeStyle = world.edge; ctx.lineWidth = 9 * S; ctx.stroke();
  ctx.strokeStyle = world.edgeHi; ctx.lineWidth = 3 * S; ctx.stroke();
}

function drawMud() {
  const x0 = worldX(-50), x1 = worldX(W + 50);
  for (const z of mudZones) {
    if (z.x1 < x0 || z.x0 > x1) continue;
    ctx.fillStyle = '#2e1a08';
    ctx.beginPath();
    for (let x = z.x0; x <= z.x1; x += 8) ctx.lineTo(sx(x), sy(ground(x)) - 13 * S * Math.sin(Math.PI * (x - z.x0) / (z.x1 - z.x0)));
    for (let x = z.x1; x >= z.x0; x -= 8) ctx.lineTo(sx(x), sy(ground(x)) + 16 * S);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#b58650'; ctx.lineWidth = 4 * S;
    ctx.beginPath();
    for (let x = z.x0 + 20; x <= z.x1 - 20; x += 8) ctx.lineTo(sx(x), sy(ground(x)) - 11 * S * Math.sin(Math.PI * (x - z.x0) / (z.x1 - z.x0)));
    ctx.stroke();
    ctx.fillStyle = '#a77b46';
    for (let x = z.x0 + 30; x < z.x1 - 20; x += 41) {
      ctx.beginPath(); ctx.arc(sx(x), sy(ground(x)) - 6 * S, (4 + (x % 4)) * S, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawDecos() {
  const x0 = worldX(-150), x1 = worldX(W + 150);
  for (const d of decos) {
    if (d.x < x0 || d.x > x1) continue;
    ctx.save();
    ctx.translate(sx(d.x), sy(ground(d.x)) + 6 * S);
    ctx.scale(S * d.s * (d.flip ? -1 : 1), S * d.s);
    DECO[d.type]();
    ctx.restore();
  }
}

function drawPickups() {
  const t = performance.now() / 1000;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const p of pickups) {
    if (p.taken || Math.abs(p.x - cam.x) > W / S) continue;
    const x = sx(p.x), y = sy(ground(p.x) + 55 + Math.sin(t * 3 + p.x) * 8);
    const r = 26 * S;
    const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 1.6);
    g.addColorStop(0, 'rgba(255,200,60,.9)'); g.addColorStop(1, 'rgba(255,140,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * S; ctx.stroke();
    ctx.font = `${26 * S}px sans-serif`; ctx.fillText('🔥', x, y + 2 * S);
  }
  ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
}

function drawFinish() {
  if (Math.abs(FINISH_X - cam.x) > W / S + 400) return;
  const gy = sy(ground(FINISH_X));
  const xl = sx(FINISH_X - 10), xr = sx(FINISH_X + 10), top = gy - 230 * S;
  ctx.fillStyle = '#555';
  ctx.fillRect(xl - 70 * S, top, 10 * S, 230 * S);
  ctx.fillRect(xr + 60 * S, top, 10 * S, 230 * S);
  const bx = xl - 70 * S, bw = (xr + 70 * S) - bx, bh = 44 * S, cells = 10, cw = bw / cells;
  for (let i = 0; i < cells; i++) for (let j = 0; j < 2; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#222' : '#fff';
    ctx.fillRect(bx + i * cw, top + j * bh / 2, cw + 1, bh / 2 + 1);
  }
  ctx.strokeStyle = '#222'; ctx.lineWidth = 3 * S; ctx.strokeRect(bx, top, bw, bh);
  ctx.fillStyle = '#fff'; ctx.fillRect(xl, gy - 3 * S, xr - xl, 8 * S);
}

function drawCar(c) {
  ctx.save();
  ctx.translate(sx(c.x), sy(c.y));
  ctx.rotate(-c.a);
  ctx.scale(S, S);
  drawVehicleLocal(ctx, c);
  ctx.restore();
}
function drawShadow(c) {
  const g = ground(c.x), h = c.y - g;
  const a = clamp(0.25 - h / 1200, 0.05, 0.25);
  ctx.fillStyle = `rgba(60,40,20,${a})`;
  ctx.beginPath(); ctx.ellipse(sx(c.x), sy(g) + 2 * S, 70 * S, 8 * S, 0, 0, Math.PI * 2); ctx.fill();
}
function drawPopups() {
  ctx.textAlign = 'center';
  for (const p of popups) {
    const a = clamp(1.4 - p.t, 0, 1);
    const size = 34 * S * (p.t < 0.15 ? 0.6 + p.t / 0.15 * 0.4 : 1);
    ctx.font = `900 ${size}px "Arial Rounded MT Bold", "Avenir Next", sans-serif`;
    ctx.globalAlpha = a;
    const x = sx(p.x), y = sy(p.y) - p.t * 60 * S;
    ctx.lineWidth = 6 * S; ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.strokeText(p.text, x, y);
    ctx.fillStyle = p.color; ctx.fillText(p.text, x, y);
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'start';
}

function render() {
  S = clamp(H / 720, 0.55, 1.6) * cam.zoom;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawBackground(world);
  drawDecos();
  drawGround();
  drawMud();
  drawPickups();
  drawFinish();
  for (const c of cars) drawShadow(c);
  for (const c of cars) if (!c.isPlayer) drawCar(c);
  for (const p of particles) {
    ctx.fillStyle = `rgba(${p.c},${clamp(p.life, 0, 1) * p.a})`;
    ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), p.r * S, 0, Math.PI * 2); ctx.fill();
  }
  drawCar(player);
  drawPopups();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  for (const f of flakes) { ctx.beginPath(); ctx.arc(f.x * W, f.y * H, f.r, 0, Math.PI * 2); ctx.fill(); }
  for (const p of confetti) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
  }
}

// ---------- Map & garage ----------
function updateStarCounts() { document.querySelectorAll('.starCount').forEach(e => { e.textContent = save.stars; }); }
const MEDAL = ['🥇', '🥈', '🥉', '🏅'];

function renderMap() {
  updateStarCounts();
  const grid = $('worldGrid');
  grid.innerHTML = '';
  WORLDS.forEach((wd, i) => {
    const open = unlocked(wd);
    const card = document.createElement('button');
    card.className = 'worldCard' + (open ? '' : ' locked');
    card.style.background = wd.card;
    const best = save.best[wd.id];
    card.innerHTML = `<div class="wEmoji">${wd.emoji}</div><div class="wName">${wd.name}</div>` +
      (open ? `<div class="wBest">${best ? MEDAL[best - 1] : ''}</div>` : `<div class="lock">🔒<br>⭐ ${wd.unlock}</div>`);
    card.addEventListener('click', () => {
      if (!open) { Sound.nope(); shake(card); return; }
      Sound.click(); startRace(i);
    });
    grid.appendChild(card);
  });
}

function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

function renderGarage() {
  updateStarCounts();
  const grid = $('carGrid');
  grid.innerHTML = '';
  for (const v of VEHICLES) {
    const open = unlocked(v);
    const card = document.createElement('button');
    card.className = 'carCard' + (open ? '' : ' locked') + (save.car === v.id ? ' selected' : '');
    const dotsHtml = n => '●'.repeat(n) + '<span class="off">' + '●'.repeat(5 - n) + '</span>';
    card.innerHTML = `<canvas width="${200 * DPR}" height="${120 * DPR}"></canvas>
      <div class="cName">${v.name}</div>
      <div class="stats"><div>⚡ ${dotsHtml(v.speed)}</div><div>🛞 ${dotsHtml(v.grip)}</div><div>⚖️ ${dotsHtml(v.stab)}</div></div>
      ${open ? '' : `<div class="lock">🔒 ⭐ ${v.unlock}</div>`}`;
    drawPreview(card.querySelector('canvas'), v);
    card.addEventListener('click', () => {
      if (!open) { Sound.nope(); shake(card); return; }
      Sound.click(); save.car = v.id; persist(); renderGarage();
    });
    grid.appendChild(card);
  }
  const row = $('colorRow');
  row.innerHTML = '';
  const cur = VEHICLES.find(v => v.id === save.car);
  for (const col of PAINT) {
    const b = document.createElement('button');
    b.className = 'swatch' + (carColor(cur) === col ? ' on' : '');
    b.style.background = col;
    b.addEventListener('click', () => { Sound.click(); save.colors[cur.id] = col; persist(); renderGarage(); });
    row.appendChild(b);
  }
}

function drawPreview(canvas, v) {
  const g = canvas.getContext('2d');
  g.setTransform(DPR * 0.85, 0, 0, DPR * 0.85, 100 * DPR, 68 * DPR);
  drawVehicleLocal(g, { v, color: carColor(v), wheels: v.wheels.map(w => ({ ...w, ext: w.rest * 0.55, spin: 0 })) });
}

function openMap() {
  state = 'map';
  Sound.engineStop();
  setupField(0);
  renderMap();
  showScreen('map');
  countEl.classList.add('hidden');
}
function openGarage() { state = 'garage'; renderGarage(); showScreen('garage'); }

// ---------- Loop ----------
const portrait = matchMedia('(orientation: portrait) and (max-width: 1100px)');
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!portrait.matches) update(dt); // pause while the iPad is held upright
  render();
  requestAnimationFrame(frame);
}

// ---------- Input ----------
function bindPedal(el, key) {
  const pointers = new Set();
  const set = () => { input[key] = pointers.size > 0; el.classList.toggle('pressed', input[key]); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); pointers.add(e.pointerId); set(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, e => { pointers.delete(e.pointerId); set(); });
  el.addEventListener('contextmenu', e => e.preventDefault());
}
bindPedal(gasBtn, 'gas');
bindPedal(brakeBtn, 'brake');
turboBtn.addEventListener('pointerdown', e => { e.preventDefault(); useTurbo(); });

const KEYS = { ArrowRight: 'gas', ArrowUp: 'gas', KeyD: 'gas', ArrowLeft: 'brake', ArrowDown: 'brake', KeyA: 'brake' };
addEventListener('keydown', e => {
  if (e.target.tagName === 'TEXTAREA') return;
  if (KEYS[e.code]) { input[KEYS[e.code]] = true; e.preventDefault(); }
  if (e.code === 'Space') { useTurbo(); e.preventDefault(); }
});
addEventListener('keyup', e => { if (KEYS[e.code]) input[KEYS[e.code]] = false; });
addEventListener('blur', () => { input.gas = input.brake = false; });

function goFullscreen() {
  const el = document.documentElement;
  try {
    const p = (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
    if (p && p.catch) p.catch(() => {});
  } catch (e) {}
}
function updateMuteBtns() { document.querySelectorAll('.muteBtn').forEach(b => { b.textContent = save.muted ? '🔇' : '🔊'; }); }
document.querySelectorAll('.muteBtn').forEach(b => b.addEventListener('click', () => {
  save.muted = !save.muted; persist(); Sound.setMuted(save.muted); updateMuteBtns();
}));
updateMuteBtns();

$('startBtn').addEventListener('click', () => { Sound.init(); Sound.click(); goFullscreen(); openMap(); });
$('againBtn').addEventListener('click', () => { Sound.click(); startRace(currentWorld); });
$('mapBtn').addEventListener('click', () => { Sound.click(); openMap(); });
$('homeBtn').addEventListener('click', () => { Sound.click(); openMap(); });
$('garageBtn').addEventListener('click', () => { Sound.click(); openGarage(); });
$('garageBack').addEventListener('click', () => { Sound.click(); openMap(); });

// ---------- Backup code (parents) ----------
const BACKUP_PREFIX = 'ISAAC1-';
function makeBackupCode() {
  const data = { stars: save.stars, car: save.car, colors: save.colors, best: save.best };
  return BACKUP_PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify(data))));
}
function readBackupCode(code) {
  code = code.replace(/\s+/g, '');
  if (!code.startsWith(BACKUP_PREFIX)) throw new Error('prefix');
  const d = JSON.parse(decodeURIComponent(escape(atob(code.slice(BACKUP_PREFIX.length)))));
  if (typeof d.stars !== 'number' || d.stars < 0 || !isFinite(d.stars)) throw new Error('stars');
  return {
    stars: Math.floor(d.stars),
    car: VEHICLES.some(v => v.id === d.car) ? d.car : 'monster',
    colors: d.colors && typeof d.colors === 'object' ? d.colors : {},
    best: d.best && typeof d.best === 'object' ? d.best : {},
  };
}
const parentScreen = $('parentScreen'), backupMsg = $('backupMsg');
$('parentBtn').addEventListener('click', () => {
  Sound.click();
  $('backupOut').value = makeBackupCode();
  $('backupIn').value = ''; backupMsg.textContent = '';
  parentScreen.classList.remove('hidden');
});
$('parentClose').addEventListener('click', () => { parentScreen.classList.add('hidden'); renderMap(); });
$('copyBtn').addEventListener('click', async () => {
  const out = $('backupOut');
  try { await navigator.clipboard.writeText(out.value); backupMsg.textContent = '✅ Gekopieerd! Plak de code ergens waar je ze bewaart.'; }
  catch (e) { out.focus(); out.select(); backupMsg.textContent = 'Kopiëren lukte niet automatisch: de code is geselecteerd, kies "Kopieer".'; }
  backupMsg.style.color = '#2a8a3a';
});
$('restoreBtn').addEventListener('click', () => {
  try {
    const d = readBackupCode($('backupIn').value);
    Object.assign(save, d); persist();
    $('backupOut').value = makeBackupCode();
    backupMsg.textContent = `✅ Teruggezet: ${d.stars} ⭐`; backupMsg.style.color = '#2a8a3a';
    updateStarCounts();
  } catch (e) {
    backupMsg.textContent = '❌ Deze code klopt niet. Kijk of je de hele code hebt geplakt.'; backupMsg.style.color = '#c0392b';
  }
});
// Wake up audio on any tap (iOS needs a touch before sound can play)
addEventListener('pointerdown', () => Sound.init(), { once: false, passive: true });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });

setupField(0);
requestAnimationFrame(frame);
