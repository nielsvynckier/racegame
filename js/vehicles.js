'use strict';
// Vehicles: stats, wheel layout and drawings.
// Drawing coordinates: y points DOWN, origin = body centre, suspension anchors at y = 12.
// Collision box: hl = half length, top = height of the roof above the centre (y up).

const ANCHOR_Y = -12;

const VEHICLES = [
  { id: 'monster', name: 'Monstertruck',   emoji: '🛻', unlock: 0,  speed: 3, grip: 3, stab: 5, color: '#e63b2e', hl: 64, top: 42,
    wheels: [{ off: -50, R: 30, rest: 30 }, { off: 50, R: 30, rest: 30 }] },
  { id: 'jeep',    name: 'Jeep',           emoji: '🚙', unlock: 3,  speed: 3, grip: 4, stab: 4, color: '#2f7de1', hl: 62, top: 46,
    wheels: [{ off: -44, R: 21, rest: 24 }, { off: 44, R: 21, rest: 24 }] },
  { id: 'quad',    name: 'Quad',           emoji: '🏍️', unlock: 6,  speed: 4, grip: 3, stab: 2, color: '#ff7a1a', hl: 46, top: 62,
    wheels: [{ off: -34, R: 19, rest: 20 }, { off: 34, R: 19, rest: 20 }] },
  { id: 'tractor', name: 'Tractor',        emoji: '🚜', unlock: 9,  speed: 2, grip: 5, stab: 4, color: '#2fa84f', hl: 52, top: 76,
    wheels: [{ off: -34, R: 32, rest: 20 }, { off: 44, R: 19, rest: 33 }] },
  { id: 'police',  name: 'Politieauto',    emoji: '🚓', unlock: 12, speed: 4, grip: 3, stab: 3, color: '#ffffff', hl: 64, top: 40,
    wheels: [{ off: -46, R: 20, rest: 20 }, { off: 46, R: 20, rest: 20 }] },
  { id: 'fire',    name: 'Brandweerwagen', emoji: '🚒', unlock: 16, speed: 3, grip: 4, stab: 3, color: '#e5322b', hl: 72, top: 52,
    wheels: [{ off: -52, R: 23, rest: 22 }, { off: 52, R: 23, rest: 22 }] },
  { id: 'rally',   name: 'Rallyauto',      emoji: '🚗', unlock: 20, speed: 4, grip: 5, stab: 3, color: '#1f5fd1', hl: 60, top: 40,
    wheels: [{ off: -44, R: 21, rest: 26 }, { off: 44, R: 21, rest: 26 }] },
  { id: 'race',    name: 'Raceauto',       emoji: '🏎️', unlock: 25, speed: 5, grip: 2, stab: 2, color: '#ffcc00', hl: 70, top: 30,
    wheels: [{ off: -50, R: 18, rest: 12 }, { off: 50, R: 18, rest: 12 }] },
];

const PAINT = ['#e63b2e', '#ff7a1a', '#ffcc00', '#33b25a', '#2f7de1', '#8e44d6', '#ff6fb5', '#ffffff', '#333a44'];

// How hard the nose lifts under gas. Measured per vehicle (its shape matters a lot):
// at this value, holding full gas through the desert tips the car over about twice.
const TIP_POINT = { monster: 0.040, jeep: 0.034, quad: 0.010, tractor: 0.025, police: 0.030, fire: 0.043, rally: 0.018, race: 0.023 };
const STAB_FACTOR = { 1: 1.25, 2: 1.15, 3: 1.06, 4: 1.0, 5: 1.0 };

// Stats (1..5 stars) -> physics numbers
function vehicleStats(v) {
  return {
    vmax: 520 + v.speed * 55,          // top speed
    drive: 1450 + v.speed * 130,       // acceleration
    traction: 0.72 + v.grip * 0.07,    // how well the wheels bite (snow, mud, braking)
    wheelie: TIP_POINT[v.id] * STAB_FACTOR[v.stab], // how easily the nose lifts with gas
    airLevel: 0.3 + v.stab * 0.15,     // how much the car steadies itself in the air
  };
}

// ---------- Drawing helpers ----------
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = n >> 8 & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return `rgb(${r},${g},${b})`;
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function poly(g, pts) {
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}
function helmet(g, x, y, r, col) {
  g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#333'; g.fillRect(x, y - r * 0.35, r, r * 0.55);
}
const GLASS = '#bfe9ff';
const blink = () => (performance.now() / 250 | 0) % 2 === 0;

function drawWheel(g, x, y, R, spin, chunky) {
  g.save(); g.translate(x, y); g.rotate(spin);
  g.fillStyle = '#222'; g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill();
  const n = chunky ? 12 : 10;
  g.fillStyle = '#333';
  for (let i = 0; i < n; i++) {
    g.save(); g.rotate(i / n * Math.PI * 2);
    g.fillRect(-R * 0.13, -R - (chunky ? 3 : 1.5), R * 0.26, chunky ? 7 : 4);
    g.restore();
  }
  g.fillStyle = '#9aa3ad'; g.beginPath(); g.arc(0, 0, R * 0.55, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d6dde4'; g.beginPath(); g.arc(0, 0, R * 0.38, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#6b737c';
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    g.beginPath(); g.arc(Math.cos(a) * R * 0.25, Math.sin(a) * R * 0.25, R * 0.06, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

// Body drawn behind the wheels
const BODY = {
  monster(g, col, dark) {
    g.fillStyle = '#333'; rr(g, -52, 2, 104, 10, 4); g.fill();
    g.fillStyle = '#777'; g.fillRect(-16, -36, 6, 18);
    g.fillStyle = col; poly(g, [[-64, 4], [-64, -20], [-8, -20], [0, -42], [30, -42], [40, -22], [62, -18], [64, -6], [62, 4]]);
    g.fill(); g.stroke();
    g.fillStyle = GLASS; poly(g, [[4, -37], [27, -37], [34, -23], [4, -23]]); g.fill();
    helmet(g, 16, -29, 7, '#ffd23f');
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(-60, -13, 120, 5);
    g.fillStyle = '#ffd23f'; poly(g, [[-58, -4], [-46, -16], [-40, -8], [-30, -18], [-24, -6], [-14, -14], [-12, -4]]); g.fill();
    g.fillStyle = '#fff6a0'; g.fillRect(57, -15, 6, 6);
  },
  jeep(g, col, dark) {
    g.fillStyle = '#333'; g.beginPath(); g.arc(-62, -10, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = col; rr(g, -58, -22, 116, 28, 6); g.fill(); g.stroke();
    g.strokeStyle = '#333'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(-34, -22); g.lineTo(-30, -46); g.lineTo(0, -46); g.lineTo(6, -22); g.stroke();
    g.beginPath(); g.moveTo(16, -22); g.lineTo(10, -42); g.stroke();
    helmet(g, -10, -32, 7, '#fff');
    g.fillStyle = shade(col, 0.3); g.fillRect(-50, -12, 40, 4);
    g.fillStyle = '#fff6a0'; g.fillRect(52, -16, 6, 6);
  },
  quad(g, col, dark) {
    g.fillStyle = '#333'; rr(g, -36, -2, 72, 8, 3); g.fill();
    g.fillStyle = '#777'; rr(g, -12, -8, 24, 14, 3); g.fill();
    g.fillStyle = col; poly(g, [[-46, -6], [-40, -16], [-14, -16], [-8, -8], [8, -8], [14, -18], [42, -18], [48, -8], [40, -2], [-38, -2]]);
    g.fill(); g.stroke();
    g.fillStyle = '#333'; rr(g, -26, -24, 30, 8, 4); g.fill();
    g.fillStyle = '#2b4c9b'; poly(g, [[-14, -22], [4, -22], [12, -6], [4, -6], [-2, -14], [-14, -14]]); g.fill();
    rr(g, -16, -50, 14, 30, 6); g.fill();
    g.strokeStyle = '#2b4c9b'; g.lineWidth = 5; g.beginPath(); g.moveTo(-8, -42); g.lineTo(16, -30); g.stroke();
    g.strokeStyle = '#333'; g.lineWidth = 4; g.beginPath(); g.moveTo(12, -18); g.lineTo(18, -32); g.stroke();
    helmet(g, -8, -56, 9, col);
  },
  tractor(g, col, dark) {
    g.fillStyle = '#444'; rr(g, -40, 0, 92, 10, 4); g.fill();
    g.fillStyle = col; rr(g, -8, -22, 58, 24, 5); g.fill(); g.stroke();
    g.strokeStyle = dark; g.lineWidth = 2;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(40, -16 + i * 6); g.lineTo(48, -16 + i * 6); g.stroke(); }
    g.fillStyle = '#555'; g.fillRect(32, -46, 5, 26); g.fillRect(30, -48, 9, 4);
    g.fillStyle = 'rgba(191,233,255,.75)'; rr(g, -46, -70, 40, 48, 3); g.fill();
    g.strokeStyle = col; g.lineWidth = 5; rr(g, -46, -70, 40, 48, 3); g.stroke();
    g.fillStyle = col; rr(g, -50, -78, 48, 8, 3); g.fill();
    g.fillStyle = '#f2c48d'; g.beginPath(); g.arc(-24, -44, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e63b2e'; g.beginPath(); g.arc(-24, -46, 7.5, Math.PI, 0); g.fill(); g.fillRect(-24, -47, 11, 3);
    g.lineWidth = 3; g.strokeStyle = dark;
  },
  police(g, col, dark) {
    g.fillStyle = col; poly(g, [[-62, 6], [-62, -12], [-36, -15], [-22, -34], [22, -34], [36, -15], [62, -11], [64, 6]]);
    g.fill(); g.stroke();
    g.fillStyle = GLASS;
    poly(g, [[-20, -31], [-3, -31], [-3, -17], [-31, -17]]); g.fill();
    poly(g, [[3, -31], [20, -31], [31, -17], [3, -17]]); g.fill();
    helmet(g, 12, -24, 6, '#1d4fd8');
    g.fillStyle = '#1d4fd8'; g.fillRect(-62, -9, 126, 8);
    g.fillStyle = '#fff'; g.font = 'bold 7px sans-serif'; g.fillText('POLITIE', -14, -2.5);
    g.fillStyle = '#333'; rr(g, -11, -39, 22, 5, 2); g.fill();
    const on = blink();
    g.fillStyle = on ? '#ff3030' : '#7a1010'; rr(g, -10, -42, 10, 6, 2); g.fill();
    g.fillStyle = on ? '#1530a0' : '#3b7bff'; rr(g, 0, -42, 10, 6, 2); g.fill();
    g.fillStyle = '#fff6a0'; g.fillRect(57, -8, 6, 5);
  },
  fire(g, col, dark) {
    g.fillStyle = col; rr(g, -72, -36, 96, 40, 4); g.fill(); g.stroke();
    poly(g, [[24, 4], [24, -38], [46, -38], [64, -18], [68, -14], [68, 4]]); g.fill(); g.stroke();
    g.fillStyle = GLASS; poly(g, [[30, -34], [45, -34], [58, -19], [30, -19]]); g.fill();
    helmet(g, 40, -27, 6, '#ffd23f');
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(-70, -8, 136, 5);
    g.strokeStyle = dark; g.lineWidth = 2;
    for (let i = 0; i < 3; i++) { rr(g, -66 + i * 30, -30, 24, 18, 3); g.stroke(); }
    g.strokeStyle = '#cfd5dc'; g.lineWidth = 3; rr(g, -68, -50, 86, 10, 2); g.stroke();
    for (let x = -60; x < 18; x += 10) { g.beginPath(); g.moveTo(x, -50); g.lineTo(x, -40); g.stroke(); }
    g.fillStyle = blink() ? '#ff3030' : '#7a1010'; rr(g, 32, -43, 10, 5, 2); g.fill();
    g.strokeStyle = dark; g.lineWidth = 3;
  },
  rally(g, col, dark) {
    g.fillStyle = col; poly(g, [[-58, 6], [-58, -16], [-42, -19], [-26, -36], [18, -36], [34, -17], [58, -13], [60, 6]]);
    g.fill(); g.stroke();
    g.fillStyle = GLASS;
    poly(g, [[-24, -32], [-4, -32], [-4, -19], [-36, -19]]); g.fill();
    poly(g, [[2, -32], [16, -32], [28, -19], [2, -19]]); g.fill();
    helmet(g, 10, -25, 6, '#fff');
    g.fillStyle = 'rgba(255,255,255,.9)';
    poly(g, [[-44, 6], [-32, 6], [-12, -16], [-24, -16]]); g.fill();
    poly(g, [[-26, 6], [-18, 6], [2, -16], [-6, -16]]); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(30, -4, 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#222'; g.font = 'bold 11px sans-serif'; g.fillText('7', 27, 0);
    g.fillStyle = '#222'; rr(g, -62, -24, 14, 4, 2); g.fill();
    g.fillStyle = '#ffd23f'; rr(g, -6, -40, 18, 4, 2); g.fill();
    g.fillStyle = '#fff6a0'; g.fillRect(53, -10, 6, 5);
  },
  race(g, col, dark) {
    g.fillStyle = '#222'; g.fillRect(-62, -24, 4, 16); rr(g, -74, -30, 26, 6, 2); g.fill();
    g.fillStyle = col; poly(g, [[-66, 4], [-66, -6], [-50, -8], [-18, -10], [-6, -22], [14, -22], [26, -10], [56, -6], [68, 0], [66, 6], [-60, 6]]);
    g.fill(); g.stroke();
    helmet(g, 4, -20, 7, '#fff');
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(-60, -3, 112, 3);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-34, -1, 6.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#222'; g.font = 'bold 9px sans-serif'; g.fillText('1', -36.5, 2.5);
    rr(g, 58, 3, 16, 4, 2); g.fill();
  },
};

// Parts drawn in front of the wheels
const BODY_FRONT = {
  quad(g, col, v) {
    g.strokeStyle = col; g.lineWidth = 7; g.lineCap = 'round';
    for (const w of v.wheels) { g.beginPath(); g.arc(w.off, 24, w.R + 5, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    g.lineCap = 'butt';
  },
  tractor(g, col, v) {
    g.strokeStyle = col; g.lineWidth = 8;
    g.beginPath(); g.arc(-34, 24, 37, Math.PI * 1.05, Math.PI * 1.75); g.stroke();
  },
};

// c: { v: vehicle def, color, wheels: [{ off, R, ext, spin }] }
function drawVehicleLocal(g, c) {
  const v = c.v, col = c.color, dark = shade(col, -0.35);
  g.lineJoin = 'round';
  if (v.id === 'monster') {
    g.strokeStyle = '#666'; g.lineWidth = 7;
    for (const wh of c.wheels) { g.beginPath(); g.moveTo(wh.off, 4); g.lineTo(wh.off, -ANCHOR_Y + wh.ext); g.stroke(); }
  }
  g.strokeStyle = dark; g.lineWidth = 3;
  BODY[v.id](g, col, dark);
  const chunky = v.id === 'monster' || v.id === 'tractor';
  for (const wh of c.wheels) drawWheel(g, wh.off, -ANCHOR_Y + wh.ext, wh.R, wh.spin, chunky);
  if (BODY_FRONT[v.id]) BODY_FRONT[v.id](g, col, v);
}
