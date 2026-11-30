'use strict';
// Screens and buttons: map, mode choice, garage, finish, sleep screen, parents menu.

const $ = id => document.getElementById(id);
const hud = $('hud'), placeEl = $('place'), trackEl = $('track'), countEl = $('count');
const lapEl = $('lapInfo'), boxEl = $('boxInfo');
const gasBtn = $('gas'), brakeBtn = $('brake'), turboBtn = $('turbo'), turboCount = $('turboCount');
const screens = { title: $('startScreen'), map: $('mapScreen'), garage: $('garageScreen'), finish: $('finishScreen'),
  mode: $('modeScreen'), sleep: $('sleepScreen') };
let dots = [], ghostDot = null;

function showScreen(name) {
  for (const k in screens) screens[k].classList.toggle('hidden', k !== name);
  const inRace = name === null;
  hud.classList.toggle('hidden', !inRace);
  for (const b of [gasBtn, brakeBtn, turboBtn]) b.classList.toggle('hidden', !inRace);
}
const fmtTime = t => t.toFixed(1).replace('.', ',') + ' s';
const limitOn = () => save.settings.limitOn;

// ---------- Race start: calm "Klaar? ... Rijden maar!" ----------
function startRace(wi, m) {
  if (limitOn() && save.turn.left <= 0) { openSleep(); return; }
  currentWorld = wi;
  setupField(wi, m);
  if (limitOn()) { save.turn.left--; persist(); }
  const isLast = limitOn() && save.turn.left === 0;
  input.gas = input.brake = false;
  gasBtn.classList.remove('pressed'); brakeBtn.classList.remove('pressed');
  state = 'count';
  countQueue = [];
  if (isLast) countQueue.push(['Laatste race! 🏁', '#ffd23f', 1.8, 'chime']);
  countQueue.push(['Klaar?', '#ffffff', 1.4, 'ready'], ['Rijden maar!', '#2fbf4a', 0, 'go']);
  showScreen(null);
  countEl.classList.remove('hidden');
  setupHud(); updateTurboBtn();
  Sound.engineStart();
  nextCountStage();
}
function nextCountStage() {
  const s = countQueue.shift();
  if (!s) return;
  countEl.textContent = s[0]; countEl.style.color = s[1];
  countEl.style.fontSize = s[0].length > 7 ? '90px' : '150px';
  countEl.classList.remove('pop'); void countEl.offsetWidth; countEl.classList.add('pop');
  Sound[s[3]]();
  if (s[3] === 'go') { state = 'race'; goT = 1.0; } else countStageT = s[2];
}

// ---------- HUD ----------
const PLACE_STYLE = ['#f5b301', '#a7b4c2', '#d0844a', '#4f8fe8'];
function setupHud() {
  trackEl.querySelectorAll('.dot').forEach(d => d.remove());
  dots = cars.map(c => {
    const d = document.createElement('div');
    d.className = 'dot' + (c.isPlayer ? ' me' : '');
    d.style.background = c.color;
    trackEl.appendChild(d);
    return d;
  });
  ghostDot = null;
  if (ghostCar) {
    ghostDot = document.createElement('div');
    ghostDot.className = 'dot ghost'; ghostDot.textContent = '👻';
    trackEl.appendChild(ghostDot);
  }
  placeEl.classList.toggle('timer', mode === 'ghost');
  placeEl.textContent = ''; placeEl.style.background = mode === 'ghost' ? '#4f8fe8' : PLACE_STYLE[0];
  lapEl.classList.toggle('hidden', laps < 2);
  boxEl.classList.toggle('hidden', boxesTotal === 0);
}
const progress = x => (clamp((x - START_X) / (FINISH_X - START_X), 0, 1) * 100) + '%';
function updateHud() {
  let txt;
  if (mode === 'ghost') txt = fmtTime(raceTime);
  else txt = (player.finished ? player.place : ranking().indexOf(player) + 1) + 'e';
  if (placeEl.textContent !== txt) {
    placeEl.textContent = txt;
    if (mode === 'race') placeEl.style.background = PLACE_STYLE[parseInt(txt) - 1];
  }
  cars.forEach((c, i) => { dots[i].style.left = progress(c.x); });
  if (ghostDot) ghostDot.style.left = progress(ghostCar.x);
  if (laps > 1) lapEl.textContent = `Ronde ${lap}/${laps}`;
  if (boxesTotal) boxEl.textContent = `📦 ${boxes}/${boxesTotal}`;
}
function updateTurboBtn() {
  turboCount.textContent = player.turbo;
  turboBtn.classList.toggle('empty', player.turbo === 0);
  turboBtn.classList.toggle('active', player.turboT > 0);
}

// ---------- Finish ----------
const FINISH_TEXT = [
  ['🏆', '1e plaats!', 'Super gereden, Isaac!'],
  ['🥈', '2e plaats!', 'Knap gedaan!'],
  ['🥉', '3e plaats!', 'Goed gereden!'],
  ['🏅', 'Uitgereden!', 'Mooi volgehouden!'],
];
function showFinish() {
  const r = lastResult;
  let t;
  if (mode === 'ghost') {
    if (r.firstTime) t = ['⏱️', 'Je eerste tijd!', `${fmtTime(r.time)} · de volgende keer rijdt je schaduw mee 👻`];
    else if (r.record) t = ['🏆', 'Nieuw record!', `${fmtTime(r.time)} · sneller dan je schaduw!`];
    else t = ['👻', 'Uitgereden!', `${fmtTime(r.time)} · je record is ${fmtTime(r.best)}`];
  } else t = FINISH_TEXT[r.place - 1];
  $('trophy').textContent = t[0];
  $('placeText').textContent = t[1];
  $('cheer').textContent = t[2];
  $('earned').textContent = '+' + r.earned + ' ⭐' + (r.bonus ? '  (📦 alle pakjes!)' : '');
  const ul = $('unlocks');
  ul.innerHTML = '';
  if (r.unlocks.length) {
    ul.innerHTML = '<b>Nieuw vrijgespeeld!</b><br>' + r.unlocks.join('<br>');
    setTimeout(() => Sound.unlock(), 600);
  }
  $('fuelLeft').textContent = !limitOn() ? '' : save.turn.left === 0 ? 'Dat was de laatste race van vandaag 😴' : `Nog ${save.turn.left} ${save.turn.left === 1 ? 'race' : 'races'} ⛽`;
  showScreen('finish');
  Sound.engineStop();
}

// ---------- Map ----------
function updateStarCounts() { document.querySelectorAll('.starCount').forEach(e => { e.textContent = save.stars; }); }
const MEDAL = ['🥇', '🥈', '🥉', '🏅'];

function renderFuel() {
  const row = $('fuelRow');
  if (!limitOn()) { row.classList.add('hidden'); return; }
  row.classList.remove('hidden');
  const n = save.settings.races, left = save.turn.left;
  let html = '';
  for (let i = 0; i < n; i++) html += `<span class="${i < left ? 'can' : 'can used'}">⛽</span>`;
  row.innerHTML = html + `<span class="fuelText">Nog ${left} ${left === 1 ? 'race' : 'races'}</span>`;
}

function renderMap() {
  updateStarCounts(); renderFuel();
  const grid = $('worldGrid');
  grid.innerHTML = '';
  WORLDS.forEach((wd, i) => {
    const open = unlocked(wd);
    const card = document.createElement('button');
    card.className = 'worldCard' + (open ? '' : ' locked');
    card.style.background = wd.card;
    const best = save.best[wd.id], time = save.times[wd.id];
    card.innerHTML = `<div class="wEmoji">${wd.emoji}</div><div class="wName">${wd.name}</div>` +
      (open ? `<div class="wBest">${best ? MEDAL[best - 1] : ''}${time ? ' 👻' : ''}</div>` : `<div class="lock">🔒<br>⭐ ${wd.unlock}</div>`);
    card.addEventListener('click', () => {
      if (!open) { Sound.nope(); shake(card); return; }
      Sound.click(); openModeChoice(i);
    });
    grid.appendChild(card);
  });
}
function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

function openMap() {
  Sound.engineStop();
  countEl.classList.add('hidden');
  if (limitOn() && save.turn.left <= 0) { openSleep(); return; }
  state = 'map';
  setupField(0);
  renderMap();
  showScreen('map');
}

// ---------- Mode choice: race against cars or against your shadow ----------
let chosenWorld = 0;
function openModeChoice(wi) {
  chosenWorld = wi;
  const wd = WORLDS[wi], t = save.times[wd.id];
  $('modeTitle').textContent = `${wd.emoji} ${wd.name}`;
  $('ghostSub').textContent = t ? `Je record: ${fmtTime(t)}` : 'Zet je eerste tijd neer';
  showScreen('mode');
}

// ---------- Sleep screen: the end of a turn ----------
function openSleep() {
  state = 'sleep';
  Sound.engineStop();
  setupField(0);
  const e = save.turn.earned;
  $('sleepEarned').textContent = e ? `Vandaag verdiend: ${e} ⭐` : '';
  showScreen('sleep');
}

// ---------- Garage ----------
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
  const scale = v.id === 'f1' ? 0.78 : 0.85;
  g.setTransform(DPR * scale, 0, 0, DPR * scale, 100 * DPR, 68 * DPR);
  drawVehicleLocal(g, { v, color: carColor(v), wheels: v.wheels.map(w => ({ ...w, ext: w.rest * 0.55, spin: 0 })) });
}
function openGarage() { state = 'garage'; renderGarage(); showScreen('garage'); }

// ---------- Parents menu (behind a small sum) ----------
const parentScreen = $('parentScreen'), backupMsg = $('backupMsg');
let gateAnswer = 0;
function newGate() {
  const a = 12 + Math.floor(Math.random() * 8), b = 3 + Math.floor(Math.random() * 7);
  gateAnswer = a * b;
  $('gateQ').textContent = `${a} × ${b} =`;
  $('gateIn').value = '';
}
function openParents() {
  Sound.click();
  newGate();
  $('gateMsg').textContent = '';
  $('gate').classList.remove('hidden');
  $('parentContent').classList.add('hidden');
  parentScreen.classList.remove('hidden');
}
function checkGate() {
  if (parseInt($('gateIn').value, 10) === gateAnswer) {
    $('gate').classList.add('hidden');
    $('parentContent').classList.remove('hidden');
    $('backupOut').value = makeBackupCode();
    $('backupIn').value = ''; backupMsg.textContent = '';
    renderParentSettings();
  } else { $('gateMsg').textContent = 'Niet juist, probeer deze:'; newGate(); }
}
function renderParentSettings() {
  $('limitOn').checked = save.settings.limitOn;
  $('racesVal').textContent = save.settings.races;
  $('turnStatus').textContent = save.settings.limitOn
    ? `Deze beurt: nog ${save.turn.left} van ${save.settings.races} races.`
    : 'Er is geen limiet: Isaac kan onbeperkt races rijden.';
}
function setRaces(n) {
  n = clamp(n, 1, 30);
  const delta = n - save.settings.races;
  save.settings.races = n;
  save.turn.left = clamp(save.turn.left + delta, 0, n);
  persist(); renderParentSettings();
}
function closeParents() {
  parentScreen.classList.add('hidden');
  if (state === 'sleep' && (!limitOn() || save.turn.left > 0)) openMap();
  else if (state === 'map') renderMap();
  else if (state === 'sleep') openSleep();
}

// Backup code
const BACKUP_PREFIX = 'ISAAC1-';
function makeBackupCode() {
  const data = { stars: save.stars, car: save.car, colors: save.colors, best: save.best, times: save.times };
  return BACKUP_PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify(data))));
}
function readBackupCode(code) {
  code = code.replace(/\s+/g, '');
  if (!code.startsWith(BACKUP_PREFIX)) throw new Error('prefix');
  const d = JSON.parse(decodeURIComponent(escape(atob(code.slice(BACKUP_PREFIX.length)))));
  if (typeof d.stars !== 'number' || d.stars < 0 || !isFinite(d.stars)) throw new Error('stars');
  const obj = o => (o && typeof o === 'object' ? o : {});
  return {
    stars: Math.floor(d.stars),
    car: VEHICLES.some(v => v.id === d.car) ? d.car : 'monster',
    colors: obj(d.colors), best: obj(d.best), times: obj(d.times),
  };
}

// ---------- Buttons ----------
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
  if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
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

const on = (id, fn) => $(id).addEventListener('click', fn);
on('startBtn', () => { Sound.init(); Sound.click(); goFullscreen(); openMap(); });
on('nextBtn', () => { Sound.click(); openMap(); });
on('homeBtn', () => { Sound.click(); openMap(); });
on('garageBtn', () => { Sound.click(); openGarage(); });
on('garageBack', () => { Sound.click(); openMap(); });
on('modeRace', () => { Sound.click(); startRace(chosenWorld, 'race'); });
on('modeGhost', () => { Sound.click(); startRace(chosenWorld, 'ghost'); });
on('modeBack', () => { Sound.click(); openMap(); });
on('parentBtn', openParents);
on('sleepParentBtn', openParents);
on('gateOk', checkGate);
$('gateIn').addEventListener('keydown', e => { if (e.key === 'Enter') checkGate(); });
on('parentClose', closeParents);
$('limitOn').addEventListener('change', e => { save.settings.limitOn = e.target.checked; persist(); renderParentSettings(); });
on('racesMinus', () => setRaces(save.settings.races - 1));
on('racesPlus', () => setRaces(save.settings.races + 1));
on('newTurnBtn', () => {
  save.turn = { left: save.settings.races, earned: 0 }; persist(); renderParentSettings();
  $('turnStatus').textContent += ' Nieuwe beurt gestart ✅';
});
on('copyBtn', async () => {
  const out = $('backupOut');
  try { await navigator.clipboard.writeText(out.value); backupMsg.textContent = '✅ Gekopieerd! Plak de code ergens waar je ze bewaart.'; }
  catch (e) { out.focus(); out.select(); backupMsg.textContent = 'Kopiëren lukte niet automatisch: de code is geselecteerd, kies "Kopieer".'; }
  backupMsg.style.color = '#2a8a3a';
});
on('restoreBtn', () => {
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
addEventListener('pointerdown', () => Sound.init(), { passive: true });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });

setupField(0);
requestAnimationFrame(frame);
