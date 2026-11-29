'use strict';
// The four worlds: track shape, physics feel, colours, background and decorations.

const WORLDS = [
  {
    id: 'desert', name: 'Woestijn', emoji: '🏜️', unlock: 0, seed: 7, length: 20000,
    gravity: 1500, grip: 1, mud: false,
    hills: { a1: 130, l1: 600, a2: 70, l2: 260, a3: 18, l3: 110, a4: 40, l4: 1700 },
    jump: { every: 2600, h: 110, up: 170, down: 110 },
    rivals: ['jeep', 'tractor', 'police', 'rally'], aiSpeed: [600, 630, 665],
    sky: ['#4fb8ff', '#a9dcff', '#ffe2a8'], far: '#e7a07a', mid: '#f2b774', farShape: 'mesa', midShape: 'dunes',
    ground: ['#f6c867', '#d48a3f'], edge: '#c9773a', edgeHi: '#ffdc8a', dust: '226,180,120',
    decos: ['cactus', 'cactus', 'rock', 'bush'], card: 'linear-gradient(#4fb8ff, #f6c867 70%)',
  },
  {
    id: 'jungle', name: 'Jungle', emoji: '🌴', unlock: 3, seed: 21, length: 21000,
    gravity: 1500, grip: 0.95, mud: true,
    hills: { a1: 110, l1: 520, a2: 60, l2: 220, a3: 26, l3: 90, a4: 50, l4: 1500 },
    jump: { every: 2400, h: 100, up: 170, down: 110 },
    rivals: ['quad', 'fire', 'rally', 'jeep'], aiSpeed: [615, 645, 685],
    sky: ['#57c3e8', '#bfeedd', '#e9f7c8'], far: '#5aa565', mid: '#3f8a4c', farShape: 'hills', midShape: 'canopy',
    ground: ['#93703f', '#5e4424'], edge: '#4f8a2e', edgeHi: '#8fd14f', dust: '120,90,50',
    decos: ['palm', 'palm', 'fern', 'bush', 'rock'], card: 'linear-gradient(#57c3e8, #3f8a4c 60%, #5e4424)',
  },
  {
    id: 'snow', name: 'Sneeuw', emoji: '❄️', unlock: 8, seed: 33, length: 21000,
    gravity: 1500, grip: 0.6, mud: false, snow: true,
    hills: { a1: 110, l1: 650, a2: 60, l2: 300, a3: 14, l3: 120, a4: 50, l4: 1800 },
    jump: { every: 2500, h: 95, up: 230, down: 110 },
    rivals: ['police', 'jeep', 'rally', 'tractor'], aiSpeed: [620, 655, 690],
    sky: ['#7fb8e8', '#cfe6f7', '#f2f8ff'], far: '#a9c1db', mid: '#dbe8f5', farShape: 'peaks', midShape: 'snowhills',
    ground: ['#ffffff', '#cfe0f0'], edge: '#8fb3d6', edgeHi: '#ffffff', dust: '255,255,255',
    decos: ['pine', 'pine', 'snowman', 'pine', 'rock'], card: 'linear-gradient(#7fb8e8, #ffffff 65%)',
  },
  {
    id: 'moon', name: 'Maan', emoji: '🌙', unlock: 14, seed: 45, length: 22000,
    gravity: 620, grip: 0.85, mud: false, stars: true,
    hills: { a1: 170, l1: 650, a2: 90, l2: 280, a3: 16, l3: 110, a4: 60, l4: 1900 },
    jump: { every: 2200, h: 120, up: 180, down: 120 },
    rivals: ['race', 'quad', 'rally', 'monster'], aiSpeed: [630, 670, 710],
    sky: ['#0b0c2a', '#1d1f4a', '#2c2d5c'], far: '#3a3b5e', mid: '#4d4f74', farShape: 'craters', midShape: 'lunar',
    ground: ['#b9bcc8', '#7d8091'], edge: '#5f6273', edgeHi: '#dfe2ea', dust: '200,200,210',
    decos: ['moonrock', 'crater', 'moonrock', 'flag', 'antenna'], card: 'linear-gradient(#0b0c2a, #2c2d5c 55%, #b9bcc8)',
  },
];

// ---------- Background shapes (height above the horizon line) ----------
const tri01 = p => Math.abs((((p % 2) + 2) % 2) - 1);
const FAR_SHAPES = {
  mesa: wx => {
    const m = clamp(Math.sin(wx / 330) * 3, -1, 1) * 0.5 + 0.5;
    const m2 = clamp(Math.sin(wx / 190 + 2) * 2.5, -1, 1) * 0.5 + 0.5;
    return 60 + m * 110 + m2 * 40;
  },
  hills: wx => 100 + 60 * Math.sin(wx / 380) + 35 * Math.sin(wx / 170 + 1),
  peaks: wx => 70 + 170 * tri01(wx / 300) * (0.65 + 0.35 * Math.sin(wx / 700)),
  craters: wx => 70 + 40 * Math.sin(wx / 500) + 15 * Math.sin(wx / 130),
};
const MID_SHAPES = {
  dunes: wx => 40 + 30 * Math.sin(wx / 260) + 18 * Math.sin(wx / 120 + 1),
  canopy: wx => 75 + 22 * Math.abs(Math.sin(wx / 55)) + 20 * Math.sin(wx / 300),
  snowhills: wx => 45 + 30 * Math.sin(wx / 300) + 12 * Math.sin(wx / 110),
  lunar: wx => 35 + 20 * Math.sin(wx / 240) + 10 * Math.abs(Math.sin(wx / 70)),
};

const skyStars = [];
{
  const R = rng(99);
  for (let i = 0; i < 150; i++) skyStars.push({ x: R(), y: R() * 0.75, r: 0.6 + R() * 1.6, p: R() * 6 });
}

function drawSky(wd) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, wd.sky[0]); g.addColorStop(0.55, wd.sky[1]); g.addColorStop(0.8, wd.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const cx = W * 0.82, cy = H * 0.18, r = 52 * S;
  if (wd.stars) {
    const t = performance.now() / 1000;
    ctx.fillStyle = '#fff';
    for (const s of skyStars) {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 2 + s.p);
      ctx.beginPath(); ctx.arc(((s.x * W - cam.x * 0.02) % W + W) % W, s.y * H, s.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // A friendly blue-green planet in the sky
    ctx.fillStyle = '#3b82f6'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#34c26b';
    for (const [dx, dy, rr2] of [[-0.4, -0.3, 0.45], [0.35, 0.2, 0.4], [-0.1, 0.55, 0.3]]) {
      ctx.beginPath(); ctx.arc(cx + dx * r, cy + dy * r, rr2 * r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,30,.35)'; ctx.beginPath(); ctx.arc(cx + r * 0.45, cy + r * 0.2, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else {
    const sg = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 2.6);
    sg.addColorStop(0, 'rgba(255,240,150,.8)'); sg.addColorStop(1, 'rgba(255,240,150,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(cx, cy, r * 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3a0'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawLayer(color, shape, parallax, baseY) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W + 8; x += 8) ctx.lineTo(x, baseY - shape(cam.x * parallax + x / S) * S);
  ctx.lineTo(W, H); ctx.fill();
}

function drawBackground(wd) {
  drawSky(wd);
  const shift = clamp(cam.y * S * 0.12, -60, 60);
  drawLayer(wd.far, FAR_SHAPES[wd.farShape], 0.15, H * 0.62 + shift);
  if (wd.farShape === 'peaks') { // snowy caps
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H * 0.62 + shift - 150 * S); ctx.clip();
    drawLayer('#f4f9ff', FAR_SHAPES.peaks, 0.15, H * 0.62 + shift); ctx.restore();
  }
  drawLayer(wd.mid, MID_SHAPES[wd.midShape], 0.4, H * 0.7 + shift * 1.6);
}

// ---------- Decorations (drawn at the ground, y down, scaled) ----------
const DECO = {
  cactus() {
    ctx.fillStyle = '#3f9e4d'; ctx.strokeStyle = '#2b7a39'; ctx.lineWidth = 3;
    rr(ctx, -9, -90, 18, 92, 9); ctx.fill(); ctx.stroke();
    rr(ctx, -34, -60, 14, 34, 7); ctx.fill(); ctx.stroke();
    rr(ctx, -34, -34, 30, 12, 6); ctx.fill();
    rr(ctx, 20, -72, 14, 30, 7); ctx.fill(); ctx.stroke();
    rr(ctx, 4, -50, 30, 12, 6); ctx.fill();
  },
  rock() {
    const c = world.id === 'snow' ? ['#9aa7b8', '#6f7d90'] : world.id === 'jungle' ? ['#7d7a6e', '#5b584e'] : ['#b5764a', '#8d5634'];
    ctx.fillStyle = c[0]; ctx.strokeStyle = c[1]; ctx.lineWidth = 3;
    poly(ctx, [[-40, 4], [-30, -24], [-6, -36], [22, -28], [40, 4]]); ctx.fill(); ctx.stroke();
    if (world.id === 'snow') { ctx.fillStyle = '#fff'; poly(ctx, [[-30, -24], [-6, -36], [22, -28], [10, -22], [-14, -26]]); ctx.fill(); }
  },
  bush() {
    ctx.fillStyle = world.id === 'jungle' ? '#2f8f3f' : '#9aa84a';
    for (const [x, y, r] of [[-16, -10, 14], [0, -18, 18], [16, -10, 14]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  },
  palm() {
    ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = 11; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 2); ctx.quadraticCurveTo(-16, -60, 12, -120); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#2e9b48';
    for (let i = 0; i < 6; i++) {
      ctx.save(); ctx.translate(12, -120); ctx.rotate(-Math.PI / 2 + (i - 2.5) * 0.55);
      ctx.beginPath(); ctx.ellipse(34, 0, 36, 9, 0.25, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#6b4423';
    for (const [x, y] of [[6, -114], [18, -112], [12, -106]]) { ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); }
  },
  fern() {
    ctx.fillStyle = '#3aa64f';
    for (let i = -2; i <= 2; i++) {
      ctx.save(); ctx.rotate(i * 0.35);
      ctx.beginPath(); ctx.ellipse(0, -30, 8, 30, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  },
  pine() {
    ctx.fillStyle = '#7a5230'; ctx.fillRect(-6, -20, 12, 22);
    for (let i = 0; i < 3; i++) {
      const y = -20 - i * 34, w = 46 - i * 10;
      ctx.fillStyle = '#2f6b4f'; poly(ctx, [[-w, y], [0, y - 52], [w, y]]); ctx.fill();
      ctx.fillStyle = '#fff'; poly(ctx, [[-w * 0.45, y - 30], [0, y - 52], [w * 0.45, y - 30], [w * 0.2, y - 26], [0, y - 32], [-w * 0.2, y - 26]]); ctx.fill();
    }
  },
  snowman() {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#b7c9dc'; ctx.lineWidth = 3;
    for (const [y, r] of [[-22, 24], [-60, 18], [-88, 13]]) { ctx.beginPath(); ctx.arc(0, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-4, -91, 2, 0, 7); ctx.arc(5, -91, 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff8a1f'; poly(ctx, [[0, -87], [16, -85], [0, -83]]); ctx.fill();
    ctx.fillStyle = '#222'; ctx.fillRect(-12, -102, 24, 4); ctx.fillRect(-8, -118, 16, 16);
    ctx.fillStyle = '#e63b2e'; ctx.fillRect(-14, -76, 28, 6);
  },
  moonrock() {
    ctx.fillStyle = '#8a8d9c'; ctx.strokeStyle = '#5f6273'; ctx.lineWidth = 3;
    poly(ctx, [[-34, 4], [-26, -18], [-4, -28], [18, -22], [34, 4]]); ctx.fill(); ctx.stroke();
  },
  crater() {
    ctx.fillStyle = '#8d909e'; ctx.beginPath(); ctx.ellipse(0, 2, 46, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a4a7b4'; ctx.beginPath(); ctx.ellipse(4, 3, 34, 5, 0, 0, Math.PI * 2); ctx.fill();
  },
  flag() { // Isaac's own flag on the moon
    ctx.fillStyle = '#ccc'; ctx.fillRect(-2, -100, 4, 102);
    ctx.fillStyle = '#8e44d6'; ctx.fillRect(2, -100, 46, 30);
    ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 22px sans-serif'; ctx.fillText('★', 14, -78);
  },
  antenna() {
    ctx.strokeStyle = '#d0d3dc'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, -50); ctx.stroke();
    ctx.fillStyle = '#e6e8ee'; ctx.beginPath(); ctx.arc(0, -60, 26, Math.PI * 0.15, Math.PI * 0.95); ctx.fill();
    ctx.fillStyle = blink() ? '#ff3030' : '#7a1010'; ctx.beginPath(); ctx.arc(10, -68, 4, 0, Math.PI * 2); ctx.fill();
  },
};
