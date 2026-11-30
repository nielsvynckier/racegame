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
// Never rename this key: it holds Isaac's progress. Add new fields with defaults instead.
const SAVE_KEY = 'isaacrace_v2';
const save = { stars: 0, car: 'monster', colors: {}, best: {}, muted: false, times: {}, ghosts: {},
  settings: { limitOn: true, races: 8 }, turn: null };
try {
  const s = JSON.parse(localStorage.getItem(SAVE_KEY));
  if (s) { Object.assign(save, s); save.settings = { limitOn: true, races: 8, ...(s.settings || {}) }; }
} catch (e) {}
if (!save.turn) save.turn = { left: save.settings.races, earned: 0 };
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
Sound.setMuted(save.muted);
const carColor = v => save.colors[v.id] || v.color;
const unlocked = item => save.stars >= item.unlock;
const STARS_FOR_PLACE = [3, 2, 1, 1]; // every finish earns something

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
    finished: false, place: 0, turbo: 0, turboT: 0, draft: false, spinT: 0, lastCorner: null, warned: null,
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
  const traction = c.st.traction * world.grip * (mud ? 0.8 : 1) * (world.asphalt && c.v.asphalt ? 1.1 : 1);
  const vmax = c.st.vmax * c.skill * c.boost * (mud ? 0.42 + 0.06 * c.v.grip : 1)
    * (world.asphalt ? 1 : c.st.offroad) * (c.draft ? 1.07 : 1);
  let aa = tq / INERTIA;
  // nose-lift per unit of push (much less right after being put back on the wheels)
  if (c.graceT > 0) c.graceT -= dt;
  const tip = c.st.wheelie * world.gravity / 1500 * (c.graceT > 0 ? 0.3 : 1);
  if (c.spinT > 0) th = Math.min(th, 0); // spinning out: no gas for a moment

  if (grounded) {
    let acc;
    if (th > 0) {
      const push = c.st.drive * c.skill * (c.draft ? 1.1 : 1);
      acc = vt > vmax ? -(vt - vmax) * 3 : push * traction * (1 - vt / vmax);
      // Gas lifts the nose: too much on a steep hill and you go over!
      // (uses the engine's push, not the grip, so slippery snow can still tip you)
      if (acc > 0) aa += push * Math.max(0, 1 - vt / vmax) * (0.35 + 0.65 * traction) * tip;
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
  const box = [[-c.hl, c.top], [c.hl, c.top], [-c.hl, -8], [c.hl, -8], [0, c.top + 4]];
  for (let i = 0; i < box.length; i++) {
    const [lx, ly] = box[i];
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

  // Corners on the circuit: too fast = you spin and lose speed
  if (c.spinT > 0) c.spinT -= dt;
  const corner = corners.length ? cornerAt(c.x) : null;
  if (corner && grounded && c.lastCorner !== corner && vt > corner.limit * 1.12) {
    c.lastCorner = corner; c.spinT = 1.3;
    c.vx *= 0.15; c.vy *= 0.15;
    if (c.isPlayer) { popup('Te snel in de bocht! 🌀', c.x, c.y + 80, '#ffd23f'); Sound.skid(); }
  }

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
    c.vx = c.vy = c.w = 0; c.stuck = 0; c.flipShown = false; c.airT = 0; c.graceT = 1.5;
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
  if (corners.length && c.grounded) {
    const inC = cornerAt(c.x);
    if (inC) return { th: c.vt < inC.limit * 0.97 ? 1 : 0, air: 0 };
    const next = corners.find(k => k.x0 > c.x);
    if (next && c.vt > next.limit) {
      const need = (c.vt * c.vt - next.limit * next.limit) / (2 * 1900) + 40;
      if (next.x0 - c.x < need) return { th: -1, air: 0 };
    }
  }
  if (c.grounded) return { th: wrapAngle(c.a - sAng) > c.aiTilt ? 0 : 1, air: 0 };
  const target = Math.atan(slope(c.x + c.vx * 0.25));
  const d = wrapAngle(c.a - target);
  return { th: 1, air: d > 0.12 ? -1 : d < -0.12 ? 1 : 0 };
}

// ---------- Race state ----------
let cars = [], player = null, finishOrder = [];
let state = 'title'; // title | map | garage | count | race | done | sleep
let mode = 'race';   // race | ghost
let countQueue = [], countStageT = 0, goT = 0, doneT = 0, lastResult = null;
let raceTime = 0, rec = [], recT = 0, ghost = null, ghostCar = null;
let boxes = 0, boxesTotal = 0, lap = 1;
const cam = { x: 0, y: 0, zoom: 1 };
let particles = [], confetti = [], popups = [], flakes = [];
const input = { gas: false, brake: false };
let currentWorld = 0;

function setupField(wi, m) {
  buildTrack(WORLDS[wi]);
  mode = m || 'race';
  const pv = VEHICLES.find(v => v.id === save.car) || VEHICLES[0];
  player = makeCar(pv, { x: START_X, isPlayer: true, color: carColor(pv) });
  let others = [];
  if (mode === 'race') {
    const rivals = world.rivals.filter(id => id !== pv.id).slice(0, 3);
    const starts = [400, 350, 230];
    others = rivals.map((id, i) => {
      const v = VEHICLES.find(x => x.id === id);
      const st = vehicleStats(v);
      const skill = world.aiSpeed[i] / (st.vmax * (world.asphalt ? 1 : st.offroad));
      return makeCar(v, { x: starts[i], skill, aiTilt: [0.5, 0.42, 0.36][i] });
    });
  }
  cars = [...others, player];
  finishOrder = []; particles = []; confetti = []; popups = [];
  raceTime = 0; rec = []; recT = 0; lap = 1;
  ghost = mode === 'ghost' ? save.ghosts[world.id] || null : null;
  ghostCar = null;
  if (ghost) {
    const gv = VEHICLES.find(v => v.id === ghost.car) || VEHICLES[0];
    ghostCar = { v: gv, color: ghost.color, x: START_X, y: 0, a: 0, wheels: gv.wheels.map(w => ({ ...w, ext: w.rest * 0.6, spin: 0 })) };
  }
  boxes = 0; boxesTotal = pickups.filter(p => p.type === 'box').length;
  cam.x = player.x; cam.y = player.y; cam.zoom = 1;
  flakes = world.snow ? Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: 1.5 + Math.random() * 3, s: 0.05 + Math.random() * 0.08 })) : [];
}

function ranking() {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.place - b.place;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.x - a.x;
  });
}

function useTurbo() {
  if (state !== 'race' || player.finished || player.turbo <= 0 || player.turboT > 0) return;
  player.turbo--; player.turboT = TURBO_TIME;
  Sound.turbo(); updateTurboBtn();
}

// Ghost: position of the best run at time t
function ghostAt(t) {
  const d = ghost.d, n = d.length / 3, f = t / 0.1;
  const i = Math.min(n - 2, Math.floor(f)), r = clamp(f - i, 0, 1);
  if (i < 0) return { x: d[0], y: d[1], a: d[2] / 100 };
  const k = i * 3;
  return { x: d[k] + (d[k + 3] - d[k]) * r, y: d[k + 1] + (d[k + 4] - d[k + 1]) * r, a: (d[k + 2] + (d[k + 5] - d[k + 2]) * r) / 100 };
}

function finishPlayer(place) {
  state = 'done'; doneT = 1.8;
  const before = save.stars;
  let earned, record = false, firstTime = false;
  if (mode === 'ghost') {
    const best = save.times[world.id];
    firstTime = !best;
    record = !best || raceTime < best;
    earned = record ? 2 : 1;
    if (record) {
      save.times[world.id] = raceTime;
      save.ghosts[world.id] = { car: player.v.id, color: player.color, d: rec };
    }
  } else {
    earned = STARS_FOR_PLACE[place - 1];
    const best = save.best[world.id];
    if (!best || place < best) save.best[world.id] = place;
  }
  const bonus = boxesTotal > 0 && boxes === boxesTotal ? 1 : 0;
  earned += bonus;
  save.stars += earned;
  save.turn.earned += earned;
  persist();
  const unlocks = [...VEHICLES, ...WORLDS].filter(x => x.unlock > before && x.unlock <= save.stars).map(x => x.emoji + ' ' + x.name);
  lastResult = { place, earned, bonus, unlocks, record, firstTime, time: raceTime, best: save.times[world.id] };
  Sound.fanfare(mode === 'ghost' ? (record ? 1 : 2) : place);
  if ((mode === 'race' && place === 1) || record) burstConfetti();
}

// ---------- Update ----------
const PHYS_DT = 1 / 120;
let acc = 0;
function update(dt) {
  if (state === 'count') {
    countStageT -= dt;
    if (countStageT <= 0) nextCountStage();
  }
  if (goT > 0) { goT -= dt; if (goT <= 0) countEl.classList.add('hidden'); }

  const racing = state === 'race' || state === 'done';
  let th = 0;
  if (state === 'race' && !player.finished) th = input.gas ? 1 : input.brake ? -1 : 0;
  if (state === 'race' && !player.finished) raceTime += dt;

  // A little help for computer cars that fall far behind; slipstream for Isaac
  for (const c of cars) if (!c.isPlayer) c.boost = clamp(1 - (c.x - player.x) / 6000, 0.97, 1.06);
  const wasDraft = player.draft;
  player.draft = mode === 'race' && player.grounded > 0 && th > 0 &&
    cars.some(c => !c.isPlayer && c.x - player.x > 40 && c.x - player.x < 260 && Math.abs(c.y - player.y) < 80);
  if (player.draft && !wasDraft && !player.draftShown) { player.draftShown = true; popup('Slipstream! 💨', player.x, player.y + 90, '#bfe9ff'); }

  acc += dt;
  while (acc >= PHYS_DT) {
    acc -= PHYS_DT;
    for (const c of cars) {
      if (c.isPlayer) stepCar(c, th, th, PHYS_DT);
      else if (racing && !c.finished) { const k = aiControl(c); stepCar(c, k.th, k.air, PHYS_DT); }
      else stepCar(c, 0, 0, PHYS_DT);
      if (racing && !c.finished && c.x >= FINISH_X) {
        c.finished = true; finishOrder.push(c); c.place = finishOrder.length;
        if (c.isPlayer) finishPlayer(c.place);
      }
    }
  }
  if (state === 'done' && doneT > 0) { doneT -= dt; if (doneT <= 0) showFinish(); }

  // Record the run for the shadow
  if (state === 'race' && !player.finished) {
    recT += dt;
    while (recT >= 0.1) { recT -= 0.1; rec.push(Math.round(player.x), Math.round(player.y), Math.round(player.a * 100)); }
  }
  if (ghostCar) { const p = ghostAt(state === 'count' ? 0 : raceTime); ghostCar.x = p.x; ghostCar.y = p.y; ghostCar.a = p.a; }

  // Laps
  if (laps > 1 && racing && !player.finished) {
    const l = clamp(Math.floor((player.x - START_X) / lapLen) + 1, 1, laps);
    if (l !== lap) { lap = l; popup(l === laps ? 'Laatste ronde! 🔔' : 'Ronde ' + l, player.x, player.y + 110, '#ffffff'); Sound.chime(); }
  }
  // Warn before a corner
  if (corners.length && racing) {
    const next = corners.find(k => k.x0 > player.x);
    if (next && next.x0 - player.x < 520 && player.warned !== next && player.vt > next.limit) {
      player.warned = next; popup('Bocht! Rem! ⚠️', player.x + 200, player.y + 120, '#ff5a4f');
    }
  }

  // Pickups (turbo bottles and parcels)
  if (racing) {
    for (const p of pickups) {
      if (p.taken) continue;
      if (Math.abs(p.x - player.x) < 70 && Math.abs(ground(p.x) + p.h - player.y) < 110) {
        p.taken = true;
        if (p.type === 'box') { boxes++; popup('📦 ' + boxes + '/' + boxesTotal, p.x, ground(p.x) + p.h + 60, '#ffe9a0'); Sound.pickup(); }
        else {
          if (player.turbo < 3) player.turbo++;
          popup('+🔥', p.x, ground(p.x) + 120, '#ff9f1c'); Sound.pickup(); updateTurboBtn();
        }
      }
    }
  }
  if (turboBtn.classList.contains('active') !== player.turboT > 0) updateTurboBtn();

  // Particles: dust, turbo flames, slipstream lines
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
  if (player.draft && Math.random() < 0.5) {
    particles.push({ x: player.x + 40, y: player.y + (Math.random() - 0.3) * 50, vx: -500, vy: 0, life: 0.4, r: 2, c: '255,255,255', a: 0.8 });
  }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 60 * dt; p.life -= dt * 1.4; p.r += dt * 18; }
  particles = particles.filter(p => p.life > 0);
  for (const p of popups) p.t += dt;
  popups = popups.filter(p => p.t < 1.6);
  for (const p of confetti) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.rot += p.vr * dt; }
  confetti = confetti.filter(p => p.y < H + 40);
  for (const f of flakes) { f.y += f.s * dt; f.x += Math.sin(f.y * 20) * 0.0005 - player.vx * 0.00002; if (f.y > 1) f.y -= 1; f.x = (f.x % 1 + 1) % 1; }

  // Camera: follows Isaac, zooms out on big jumps
  const k = Math.min(1, dt * 4);
  cam.x += (player.x + clamp(player.vx * 0.35, -80, 240) - cam.x) * k;
  cam.y += (player.y - cam.y) * Math.min(1, dt * 3);
  const zt = clamp(1 - (player.y - ground(player.x) - 120) / 1400, 0.7, 1);
  cam.zoom += (zt - cam.zoom) * Math.min(1, dt * 2);

  if (state === 'count' || racing) { updateHud(); Sound.engine(player.vt, th, player.turboT > 0); }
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
  for (let i = 0; i < 120; i++) {
    confetti.push({ x: W / 2 + (Math.random() - 0.5) * 200, y: H * 0.35, vx: (Math.random() - 0.5) * 800, vy: -300 - Math.random() * 500,
      rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, c: cols[i % cols.length], s: 8 + Math.random() * 8 });
  }
}

// ---------- Drawing ----------
function drawCar(c, alpha) {
  ctx.save();
  if (alpha) ctx.globalAlpha = alpha;
  ctx.translate(sx(c.x), sy(c.y));
  ctx.rotate(-c.a + (c.spinT > 0 ? Math.sin(c.spinT * 22) * 0.25 * c.spinT : 0));
  ctx.scale(S, S);
  drawVehicleLocal(ctx, c);
  ctx.restore();
}
function drawShadow(c) {
  const g = ground(c.x), h = c.y - g;
  const a = clamp(0.25 - h / 1200, 0.05, 0.25);
  ctx.fillStyle = `rgba(30,20,10,${a})`;
  ctx.beginPath(); ctx.ellipse(sx(c.x), sy(g) + 2 * S, 70 * S, 8 * S, 0, 0, Math.PI * 2); ctx.fill();
}
function drawPopups() {
  ctx.textAlign = 'center';
  for (const p of popups) {
    const a = clamp(1.6 - p.t, 0, 1);
    const size = 32 * S * (p.t < 0.15 ? 0.6 + p.t / 0.15 * 0.4 : 1);
    ctx.font = `900 ${size}px "Arial Rounded MT Bold", "Avenir Next", sans-serif`;
    ctx.globalAlpha = a;
    const x = sx(p.x), y = sy(p.y) - p.t * 50 * S;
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
  drawTunnelsBack();
  drawPickups();
  drawFlags();
  for (const c of cars) drawShadow(c);
  if (ghostCar && (state === 'count' || state === 'race' || state === 'done')) drawCar(ghostCar, 0.4);
  for (const c of cars) if (!c.isPlayer) drawCar(c);
  for (const p of particles) {
    ctx.fillStyle = `rgba(${p.c},${clamp(p.life, 0, 1) * p.a})`;
    ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), p.r * S, 0, Math.PI * 2); ctx.fill();
  }
  drawCar(player);
  drawTunnelsFront();
  drawPopups();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  for (const f of flakes) { ctx.beginPath(); ctx.arc(f.x * W, f.y * H, f.r, 0, Math.PI * 2); ctx.fill(); }
  for (const p of confetti) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
  }
}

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
