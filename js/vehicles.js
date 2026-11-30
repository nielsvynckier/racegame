'use strict';
// Vehicles: stats, wheel layout and drawings.
// Drawing coordinates: y points DOWN, origin = body centre, suspension anchors at y = 12.
// Collision box: hl = half length, top = height of the roof above the centre (y up).
// Never change an id: Isaac's saved progress refers to them.

const ANCHOR_Y = -12;

const VEHICLES = [
  { id: 'monster', name: 'Monstertruck',   emoji: '🛻', unlock: 0,  speed: 3, grip: 3, stab: 5, color: '#e63b2e', hl: 64, top: 46,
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
  { id: 'race',    name: 'Sportwagen',     emoji: '🏎️', unlock: 25, speed: 5, grip: 2, stab: 2, color: '#ffcc00', hl: 70, top: 30, asphalt: 0.9,
    wheels: [{ off: -48, R: 19, rest: 12 }, { off: 48, R: 19, rest: 12 }] },
  { id: 'f1',      name: 'Formule 1',      emoji: '🏁', unlock: 30, speed: 5, grip: 4, stab: 1, color: '#e5322b', hl: 86, top: 30, asphalt: 0.8,
    wheels: [{ off: -54, R: 21, rest: 8 }, { off: 52, R: 19, rest: 10 }] },
];

const PAINT = ['#e63b2e', '#ff7a1a', '#ffcc00', '#33b25a', '#2f7de1', '#8e44d6', '#ff6fb5', '#ffffff', '#333a44'];

// How hard the nose lifts under gas. Measured per vehicle (its shape matters a lot):
// at this value, holding full gas through the desert tips the car over about twice.
const TIP_POINT = { monster: 0.040, jeep: 0.034, quad: 0.010, tractor: 0.025, police: 0.030, fire: 0.043, rally: 0.018, race: 0.023, f1: 0.030 };
const STAB_FACTOR = { 1: 1.25, 2: 1.15, 3: 1.06, 4: 1.0, 5: 1.0 };

// Stats (1..5 stars) -> physics numbers
function vehicleStats(v) {
  return {
    vmax: 520 + v.speed * 55,          // top speed
    drive: 1450 + v.speed * 130,       // acceleration
    traction: 0.72 + v.grip * 0.07,    // how well the wheels bite (snow, mud, braking)
    wheelie: TIP_POINT[v.id] * STAB_FACTOR[v.stab], // how easily the nose lifts with gas
    airLevel: 0.3 + v.stab * 0.15,     // how much the car steadies itself in the air
    offroad: v.asphalt || 1,           // top-speed factor away from asphalt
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
function line(g, pts, col, w) {
  g.strokeStyle = col; g.lineWidth = w;
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.stroke();
}
function helmet(g, x, y, r, col) {
  g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#333'; g.fillRect(x, y - r * 0.35, r, r * 0.55);
  g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(x - r * 0.35, y - r * 0.4, r * 0.25, 0, Math.PI * 2); g.fill();
}
function lamp(g, x, y, w, h, col) { g.fillStyle = col; rr(g, x, y, w, h, Math.min(w, h) / 2); g.fill(); }
const HEAD = '#fff6a0', TAIL = '#ff3b30';
function arch(g, off, y, R) { g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(off, y, R + 4, Math.PI, 0); g.fill(); }
function glassShine(g, pts) {
  g.save(); poly(g, pts); g.clip();
  g.fillStyle = 'rgba(255,255,255,.45)';
  const x0 = Math.min(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1]));
  poly(g, [[x0 + 4, y0 + 30], [x0 + 12, y0 - 2], [x0 + 18, y0 - 2], [x0 + 10, y0 + 30]]); g.fill();
  g.restore();
}
function glass(g, pts) { g.fillStyle = '#bfe9ff'; poly(g, pts); g.fill(); glassShine(g, pts); }
function body(g, pts, col, dark) {
  g.fillStyle = col; poly(g, pts); g.fill();
  // soft shading: lighter top, darker bottom
  g.save(); poly(g, pts); g.clip();
  const ys = pts.map(p => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, 'rgba(255,255,255,.28)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.22)');
  g.fillStyle = gr; g.fillRect(-200, y0, 400, y1 - y0);
  g.restore();
  g.strokeStyle = dark; g.lineWidth = 2.5; poly(g, pts); g.stroke();
}
const blink = () => (performance.now() / 500 | 0) % 2 === 0; // slow, calm blinking

function drawWheel(g, x, y, R, spin, chunky) {
  g.save(); g.translate(x, y); g.rotate(spin);
  g.fillStyle = '#1d1d1f'; g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill();
  if (chunky) {
    g.fillStyle = '#2c2c2f';
    for (let i = 0; i < 12; i++) { g.save(); g.rotate(i / 12 * Math.PI * 2); g.fillRect(-R * 0.13, -R - 3, R * 0.26, 7); g.restore(); }
  }
  g.strokeStyle = '#3a3a3e'; g.lineWidth = R * 0.08; g.beginPath(); g.arc(0, 0, R * 0.8, 0, Math.PI * 2); g.stroke();
  // rim
  g.fillStyle = '#c3cad2'; g.beginPath(); g.arc(0, 0, R * 0.58, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#7e8791'; g.beginPath(); g.arc(0, 0, R * 0.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#dfe4ea';
  for (let i = 0; i < 5; i++) {
    g.save(); g.rotate(i / 5 * Math.PI * 2);
    poly(g, [[-R * 0.07, 0], [R * 0.07, 0], [R * 0.1, -R * 0.48], [-R * 0.1, -R * 0.48]]); g.fill();
    g.restore();
  }
  g.fillStyle = '#9aa3ad'; g.beginPath(); g.arc(0, 0, R * 0.16, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#5c646d'; g.beginPath(); g.arc(0, 0, R * 0.07, 0, Math.PI * 2); g.fill();
  g.restore();
}

// Body drawn behind the wheels. w = wheel list (for arches)
const BODY = {
  monster(g, col, dark) {
    g.fillStyle = '#333'; rr(g, -52, 2, 104, 10, 4); g.fill();
    g.fillStyle = '#777'; g.fillRect(-16, -38, 6, 20); g.fillStyle = '#555'; g.fillRect(-17, -40, 8, 3);
    const pts = [[-64, 4], [-64, -20], [-8, -20], [0, -42], [30, -42], [40, -22], [62, -18], [64, -6], [62, 4]];
    body(g, pts, col, dark);
    glass(g, [[4, -37], [27, -37], [34, -23], [4, -23]]);
    helmet(g, 16, -29, 7, '#ffd23f');
    line(g, [[1, -20], [1, -2]], dark, 1.5);
    g.fillStyle = dark; g.fillRect(8, -16, 7, 2.5);
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(-60, -13, 120, 4);
    g.fillStyle = '#ffd23f'; poly(g, [[-58, -4], [-46, -16], [-40, -8], [-30, -18], [-24, -6], [-14, -14], [-12, -4]]); g.fill();
    g.fillStyle = '#ff7a1a'; poly(g, [[-54, -4], [-46, -11], [-42, -6], [-32, -12], [-28, -5], [-18, -9], [-16, -4]]); g.fill();
    g.fillStyle = '#333'; rr(g, 34, -32, 4, 7, 1); g.fill();
    for (let i = 0; i < 3; i++) lamp(g, 6 + i * 8, -46, 6, 4, HEAD);
    lamp(g, 58, -15, 6, 6, HEAD); lamp(g, -65, -17, 3, 7, TAIL);
    g.fillStyle = '#444'; rr(g, 58, -2, 10, 6, 2); g.fill(); rr(g, -70, -2, 10, 6, 2); g.fill();
  },
  jeep(g, col, dark, w) {
    g.fillStyle = '#333'; g.beginPath(); g.arc(-62, -10, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#888'; g.beginPath(); g.arc(-62, -10, 5, 0, Math.PI * 2); g.fill();
    body(g, [[-58, 6], [-58, -22], [58, -22], [60, -8], [58, 6]], col, dark);
    for (const wh of w) arch(g, wh.off, 12 + wh.rest * 0.6, wh.R);
    line(g, [[-34, -22], [-30, -46], [0, -46], [6, -22]], '#333', 4);
    line(g, [[16, -22], [10, -42]], '#333', 4);
    helmet(g, -10, -32, 7, '#fff');
    line(g, [[-14, -20], [-14, 4]], dark, 1.5); line(g, [[18, -20], [18, 4]], dark, 1.5);
    g.fillStyle = dark; g.fillRect(-8, -15, 7, 2.5);
    g.fillStyle = shade(col, 0.3); g.fillRect(-50, -12, 30, 4);
    g.fillStyle = '#333'; for (let i = 0; i < 3; i++) g.fillRect(50, -18 + i * 6, 6, 3);
    g.fillStyle = '#333'; rr(g, 8, -30, 4, 7, 1); g.fill();
    lamp(g, 53, -17, 6, 6, HEAD); lamp(g, -59, -20, 3, 7, TAIL);
    g.fillStyle = '#444'; rr(g, 54, 2, 10, 6, 2); g.fill();
  },
  quad(g, col, dark) {
    g.fillStyle = '#333'; rr(g, -36, -2, 72, 8, 3); g.fill();
    g.fillStyle = '#777'; rr(g, -12, -8, 24, 14, 3); g.fill();
    g.fillStyle = '#555'; for (let i = 0; i < 3; i++) g.fillRect(-10, -5 + i * 4, 20, 1.5);
    body(g, [[-46, -6], [-40, -16], [-14, -16], [-8, -8], [8, -8], [14, -18], [42, -18], [48, -8], [40, -2], [-38, -2]], col, dark);
    g.fillStyle = '#333'; rr(g, -26, -24, 30, 8, 4); g.fill();
    line(g, [[-44, -18], [-30, -18]], '#555', 3);
    g.fillStyle = '#2b4c9b'; poly(g, [[-14, -22], [4, -22], [12, -6], [4, -6], [-2, -14], [-14, -14]]); g.fill();
    rr(g, -16, -50, 14, 30, 6); g.fill();
    line(g, [[-8, -42], [16, -30]], '#2b4c9b', 5);
    line(g, [[12, -18], [18, -32]], '#333', 4);
    g.fillStyle = '#222'; g.beginPath(); g.arc(16, -30, 3, 0, Math.PI * 2); g.fill();
    helmet(g, -8, -56, 9, col);
    lamp(g, 42, -16, 6, 5, HEAD); lamp(g, -47, -12, 3, 5, TAIL);
  },
  tractor(g, col, dark) {
    g.fillStyle = '#444'; rr(g, -40, 0, 92, 10, 4); g.fill();
    body(g, [[-8, 2], [-8, -18], [-4, -22], [46, -22], [50, -18], [50, 2]], col, dark);
    for (let i = 0; i < 4; i++) line(g, [[40, -16 + i * 5], [48, -16 + i * 5]], dark, 1.5);
    g.fillStyle = '#555'; g.fillRect(32, -48, 5, 26); g.fillRect(30, -50, 9, 4);
    g.fillStyle = 'rgba(191,233,255,.75)'; rr(g, -46, -70, 40, 48, 3); g.fill();
    glassShine(g, [[-46, -70], [-6, -70], [-6, -22], [-46, -22]]);
    g.strokeStyle = col; g.lineWidth = 5; rr(g, -46, -70, 40, 48, 3); g.stroke();
    g.fillStyle = col; rr(g, -50, -78, 48, 8, 3); g.fill();
    lamp(g, -48, -82, 7, 4, '#ff9f1c'); lamp(g, -10, -82, 7, 4, '#ff9f1c');
    g.fillStyle = '#f2c48d'; g.beginPath(); g.arc(-24, -44, 7, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e63b2e'; g.beginPath(); g.arc(-24, -46, 7.5, Math.PI, 0); g.fill(); g.fillRect(-24, -47, 11, 3);
    lamp(g, 46, -21, 5, 5, HEAD);
  },
  police(g, col, dark, w) {
    body(g, [[-62, 6], [-63, -12], [-36, -15], [-22, -34], [22, -34], [36, -15], [62, -11], [64, 6]], col, dark);
    for (const wh of w) arch(g, wh.off, 12 + wh.rest * 0.6, wh.R);
    glass(g, [[-20, -31], [-3, -31], [-3, -17], [-31, -17]]);
    glass(g, [[3, -31], [20, -31], [31, -17], [3, -17]]);
    helmet(g, 12, -24, 6, '#1d4fd8');
    g.fillStyle = '#1d4fd8'; g.fillRect(-62, -9, 126, 8);
    g.fillStyle = '#fff'; g.font = 'bold 7px sans-serif'; g.fillText('POLITIE', -14, -2.5);
    line(g, [[0, -15], [0, 6]], dark, 1.2); line(g, [[-34, -15], [-34, 6]], dark, 1.2);
    g.fillStyle = '#555'; g.fillRect(-28, -13, 6, 2); g.fillRect(6, -13, 6, 2);
    g.fillStyle = '#333'; rr(g, 33, -20, 5, 5, 1); g.fill();
    g.fillStyle = '#333'; rr(g, -11, -39, 22, 5, 2); g.fill();
    const on = blink();
    g.fillStyle = on ? '#ff3030' : '#8a2020'; rr(g, -10, -42, 10, 6, 2); g.fill();
    g.fillStyle = on ? '#2040a0' : '#3b7bff'; rr(g, 0, -42, 10, 6, 2); g.fill();
    lamp(g, 57, -10, 7, 5, HEAD); lamp(g, -64, -10, 3, 6, TAIL);
    g.fillStyle = '#555'; rr(g, 56, 1, 10, 5, 2); g.fill(); rr(g, -68, 1, 10, 5, 2); g.fill();
  },
  fire(g, col, dark, w) {
    body(g, [[-72, 4], [-72, -36], [24, -36], [24, 4]], col, dark);
    body(g, [[24, 4], [24, -38], [46, -38], [64, -18], [68, -14], [68, 4]], col, dark);
    for (const wh of w) arch(g, wh.off, 12 + wh.rest * 0.6, wh.R);
    glass(g, [[30, -34], [45, -34], [58, -19], [30, -19]]);
    helmet(g, 40, -27, 6, '#ffd23f');
    g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(-70, -8, 136, 5);
    g.strokeStyle = dark; g.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) { rr(g, -66 + i * 30, -30, 24, 18, 3); g.stroke(); g.fillStyle = '#ccc'; g.fillRect(-58 + i * 30, -22, 8, 2); }
    g.fillStyle = '#ddd'; g.beginPath(); g.arc(10, -20, 8, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#aaa'; g.lineWidth = 2; g.beginPath(); g.arc(10, -20, 5, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#cfd5dc'; g.lineWidth = 3; rr(g, -68, -50, 86, 10, 2); g.stroke();
    for (let x = -60; x < 18; x += 10) line(g, [[x, -50], [x, -40]], '#cfd5dc', 3);
    g.fillStyle = blink() ? '#ff3030' : '#8a2020'; rr(g, 32, -43, 10, 5, 2); g.fill();
    lamp(g, 62, -12, 6, 6, HEAD); lamp(g, -73, -16, 3, 8, TAIL);
    g.fillStyle = '#d0d4da'; rr(g, 60, 1, 12, 5, 2); g.fill();
  },
  rally(g, col, dark, w) {
    body(g, [[-58, 6], [-58, -16], [-42, -19], [-26, -36], [18, -36], [34, -17], [58, -13], [60, 6]], col, dark);
    for (const wh of w) arch(g, wh.off, 12 + wh.rest * 0.6, wh.R);
    glass(g, [[-24, -32], [-4, -32], [-4, -19], [-36, -19]]);
    glass(g, [[2, -32], [16, -32], [28, -19], [2, -19]]);
    helmet(g, 10, -25, 6, '#fff');
    g.fillStyle = 'rgba(255,255,255,.9)';
    poly(g, [[-44, 6], [-32, 6], [-12, -16], [-24, -16]]); g.fill();
    poly(g, [[-26, 6], [-18, 6], [2, -16], [-6, -16]]); g.fill();
    line(g, [[-1, -17], [-1, 6]], dark, 1.2);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(30, -4, 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#222'; g.font = 'bold 11px sans-serif'; g.fillText('7', 27, 0);
    g.fillStyle = '#222'; rr(g, -62, -24, 14, 4, 2); g.fill();
    g.fillStyle = '#222'; rr(g, 36, -18, 12, 3, 1); g.fill();
    g.fillStyle = '#ffd23f'; rr(g, -6, -40, 18, 4, 2); g.fill();
    g.fillStyle = '#333'; rr(g, 30, -22, 4, 5, 1); g.fill();
    for (const wh of w) { g.fillStyle = '#222'; g.fillRect(wh.off - wh.R - 6, 4, 3, 12); }
    lamp(g, 52, -11, 7, 5, HEAD); lamp(g, -59, -12, 3, 6, TAIL);
    lamp(g, 56, -2, 5, 4, '#ffffff');
  },
  race(g, col, dark, w) { // Sportwagen: a closed, low GT car
    body(g, [[-68, 6], [-69, -6], [-58, -12], [-32, -16], [-14, -29], [14, -29], [34, -15], [60, -9], [70, -2], [68, 6]], col, dark);
    for (const wh of w) arch(g, wh.off, 12 + wh.rest * 0.6, wh.R);
    glass(g, [[-12, -26], [-1, -26], [-1, -16], [-27, -16]]);
    glass(g, [[3, -26], [13, -26], [29, -16], [3, -16]]);
    helmet(g, 8, -20, 5.5, '#fff');
    g.fillStyle = '#222'; poly(g, [[-62, -12], [-56, -18], [-44, -18], [-46, -13]]); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(-64, -4, 130, 2.5);
    g.fillStyle = '#222'; rr(g, -26, -9, 14, 5, 2); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-4, -4, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#222'; g.font = 'bold 9px sans-serif'; g.fillText('1', -6.5, -0.5);
    line(g, [[1, -15], [1, 5]], dark, 1.2);
    g.fillStyle = '#333'; rr(g, 30, -19, 5, 4, 1); g.fill();
    g.fillStyle = HEAD; poly(g, [[56, -9], [66, -6], [64, -3], [55, -6]]); g.fill();
    lamp(g, -70, -6, 4, 4, TAIL);
    g.fillStyle = '#222'; rr(g, 58, 3, 14, 3, 1); g.fill(); rr(g, -70, 3, 12, 3, 1); g.fill();
  },
  f1(g, col, dark) { // open wheels, one seat, big wings, halo
    g.fillStyle = '#222'; rr(g, -60, 6, 124, 4, 2); g.fill();          // floor
    g.fillStyle = '#222'; rr(g, -76, -34, 4, 30, 1); g.fill();         // rear wing endplate
    body(g, [[-78, -36], [-54, -36], [-54, -30], [-78, -30]], col, dark); // rear wing
    g.fillStyle = '#222'; rr(g, -76, -27, 22, 4, 1); g.fill();
    body(g, [[-48, 6], [-48, -8], [-40, -24], [-16, -26], [-6, -14], [24, -10], [58, -4], [80, 0], [80, 6]], col, dark);
    g.fillStyle = '#222'; g.beginPath(); g.ellipse(-22, -22, 5, 4, 0, 0, Math.PI * 2); g.fill(); // air intake
    g.fillStyle = 'rgba(255,255,255,.9)'; poly(g, [[-30, 4], [20, 4], [40, -2], [-26, -2]]); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-12, -3, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#222'; g.font = 'bold 9px sans-serif'; g.fillText('4', -14.5, 0.5);
    helmet(g, 6, -17, 7, '#ffd23f');
    g.strokeStyle = '#333'; g.lineWidth = 3; g.beginPath(); g.moveTo(-4, -14); g.quadraticCurveTo(6, -30, 20, -12); g.stroke(); // halo
    g.fillStyle = '#222'; rr(g, 66, 2, 26, 4, 1); g.fill(); g.fillRect(89, -4, 3, 10);              // front wing
    g.fillStyle = col; rr(g, 70, -2, 18, 3, 1); g.fill();
    g.fillStyle = '#444'; g.fillRect(-62, -4, 10, 3);
    lamp(g, -80, -14, 3, 5, blink() ? TAIL : '#7a1010');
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
  f1(g, col, v) { // suspension arms in front of the wheels
    for (const w of v.wheels) {
      line(g, [[w.off + (w.off > 0 ? -18 : 18), -4], [w.off, 16]], '#333', 2);
      line(g, [[w.off + (w.off > 0 ? -18 : 18), 4], [w.off, 18]], '#333', 2);
    }
  },
};

// c: { v: vehicle def, color, wheels: [{ off, R, rest, ext, spin }] }
function drawVehicleLocal(g, c) {
  const v = c.v, col = c.color, dark = shade(col, -0.4);
  g.lineJoin = 'round';
  if (v.id === 'monster') {
    for (const wh of c.wheels) line(g, [[wh.off, 4], [wh.off, -ANCHOR_Y + wh.ext]], '#666', 7);
    for (const wh of c.wheels) line(g, [[wh.off - 10, 2], [wh.off, -ANCHOR_Y + wh.ext]], '#d0d0d0', 3);
  }
  BODY[v.id](g, col, dark, c.wheels);
  const chunky = v.id === 'monster' || v.id === 'tractor';
  for (const wh of c.wheels) drawWheel(g, wh.off, -ANCHOR_Y + wh.ext, wh.R, wh.spin, chunky);
  if (BODY_FRONT[v.id]) BODY_FRONT[v.id](g, col, v);
}
