'use strict';
// All sounds are generated with Web Audio: no sound files needed.
const Sound = (() => {
  let ac = null, master = null, eng = null, noiseBuf = null, muted = false;
  const VOL = 0.7;

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    // Lets the game play sound even when the iPad's silent switch is on (Safari 17+)
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : VOL;
    master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function setMuted(m) {
    muted = m;
    if (master) master.gain.setTargetAtTime(m ? 0 : VOL, ac.currentTime, 0.02);
  }

  function tone(f, dur, { type = 'sine', vol = 0.25, to = null, delay = 0 } = {}) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(dur, { vol = 0.3, f = 1000, to = null, type = 'lowpass', delay = 0 } = {}) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const s = ac.createBufferSource();
    s.buffer = noiseBuf; s.loop = true;
    const fl = ac.createBiquadFilter();
    fl.type = type;
    fl.frequency.setValueAtTime(f, t);
    if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.05);
  }

  // Engine: two oscillators through a low-pass filter, pitch follows speed
  function engineStart() {
    if (!ac || eng) return;
    const o1 = ac.createOscillator(), o2 = ac.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square';
    o1.frequency.value = 45; o2.frequency.value = 67;
    const f = ac.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 4;
    const g = ac.createGain(); g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(master);
    o1.start(); o2.start();
    eng = { o1, o2, f, g };
  }
  function engine(speed, th, turbo) {
    if (!eng) return;
    const t = ac.currentTime, s = Math.min(900, Math.abs(speed));
    const base = 42 + s * 0.1 + (th > 0 ? 14 : 0) + (turbo ? 25 : 0);
    eng.o1.frequency.setTargetAtTime(base, t, 0.06);
    eng.o2.frequency.setTargetAtTime(base * 1.5, t, 0.06);
    eng.f.frequency.setTargetAtTime(300 + s * 1.1 + (th > 0 ? 350 : 0) + (turbo ? 600 : 0), t, 0.08);
    eng.g.gain.setTargetAtTime(0.05 + (th > 0 ? 0.035 : 0) + (turbo ? 0.03 : 0), t, 0.08); // kept soft on purpose
  }
  function engineStop() {
    if (!eng) return;
    const e = eng; eng = null;
    e.g.gain.setTargetAtTime(0, ac.currentTime, 0.1);
    setTimeout(() => { try { e.o1.stop(); e.o2.stop(); } catch (err) {} }, 500);
  }

  const notes = (seq, gap, opts) => seq.forEach((f, i) => tone(f, opts.dur || 0.2, { ...opts, delay: i * gap }));

  return {
    init, setMuted, engineStart, engine, engineStop,
    get muted() { return muted; },
    // Calm start sounds: soft sine tones instead of sharp beeps
    ready:     () => tone(440, 0.5, { type: 'sine', vol: 0.12 }),
    go:        () => notes([523, 784], 0.12, { type: 'sine', vol: 0.14, dur: 0.45 }),
    chime:     () => notes([659, 880], 0.15, { type: 'triangle', vol: 0.12, dur: 0.4 }),
    skid:      () => noise(0.5, { vol: 0.25, f: 2500, to: 800, type: 'bandpass' }),
    click:     () => tone(700, 0.06, { type: 'square', vol: 0.1 }),
    nope:      () => notes([220, 180], 0.12, { type: 'square', vol: 0.12, dur: 0.15 }),
    pickup:    () => notes([660, 990], 0.08, { type: 'square', vol: 0.12, dur: 0.14 }),
    turbo:     () => noise(1.5, { vol: 0.35, f: 400, to: 3000, type: 'bandpass' }),
    land:      () => tone(140, 0.18, { vol: 0.3, to: 50 }),
    superLand: () => notes([523, 659, 784, 1047], 0.07, { type: 'triangle', vol: 0.18, dur: 0.15 }),
    crash:     () => { noise(0.35, { vol: 0.4, f: 900, to: 120 }); tone(110, 0.3, { type: 'sawtooth', vol: 0.15, to: 40 }); },
    unlock:    () => notes([784, 988, 1175, 1568], 0.1, { type: 'triangle', vol: 0.18, dur: 0.25 }),
    fanfare:   place => {
      const seq = place === 1 ? [523, 659, 784, 1047, 784, 1047] : place <= 3 ? [523, 659, 784] : [392, 330, 262];
      notes(seq, 0.14, { type: 'triangle', vol: 0.2, dur: 0.22 });
    },
  };
})();
