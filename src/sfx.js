// Room Ninja: tiny WebAudio synth. No audio files. Soft, bubbly, kawaii.
const MASTER = 0.25; // keep low: soft and kawaii
let ctx = null, master = null, noiseBuf = null;
let muted = false;
try { muted = localStorage.getItem('rn_muted') === '1'; } catch (e) {}
const last = {};

function ensure() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = MASTER;
    master.connect(ctx.destination);
    const n = ctx.sampleRate * 0.5;
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
  return ctx;
}

// one enveloped oscillator; f0 -> f1 sweep
function tone(t, { f0, f1 = f0, dur = 0.12, type = 'sine', vol = 0.6, delay = 0, attack = 0.005 }) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  const s = t + delay;
  o.type = type;
  o.frequency.setValueAtTime(f0, s);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, s + dur);
  g.gain.setValueAtTime(0.0001, s);
  g.gain.linearRampToValueAtTime(vol, s + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  o.connect(g); g.connect(master);
  o.start(s); o.stop(s + dur + 0.02);
}
function noise(t, { f0, f1 = f0, q = 1, dur = 0.15, vol = 0.5, delay = 0, type = 'bandpass' }) {
  const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
  const s = t + delay;
  src.buffer = noiseBuf; src.loop = true;
  flt.type = type; flt.Q.value = q;
  flt.frequency.setValueAtTime(f0, s);
  if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(f1, s + dur);
  g.gain.setValueAtTime(0.0001, s);
  g.gain.linearRampToValueAtTime(vol, s + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  src.connect(flt); flt.connect(g); g.connect(master);
  src.start(s); src.stop(s + dur + 0.02);
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // pentatonic climb
const hz = (base, semi) => base * Math.pow(2, semi / 12);

const SOUNDS = {
  jump: t => tone(t, { f0: 260, f1: 620, dur: 0.16, vol: 0.55 }),
  flip: t => noise(t, { f0: 500, f1: 3200, q: 1.2, dur: 0.18, vol: 0.45 }),
  land: t => { tone(t, { f0: 150, f1: 60, dur: 0.1, vol: 0.6 }); noise(t, { f0: 400, q: 0.5, dur: 0.05, vol: 0.12, type: 'lowpass' }); },
  walljump: t => tone(t, { f0: 1500, f1: 1900, dur: 0.06, vol: 0.4, type: 'triangle' }),
  snack: (t, i = 0) => {
    const b = hz(660, SCALE[Math.min(Math.max(i | 0, 0), SCALE.length - 1)]);
    tone(t, { f0: b * 0.7, f1: b * 1.4, dur: 0.07, vol: 0.5 });
    tone(t, { f0: b, dur: 0.18, vol: 0.35, delay: 0.04 });
    tone(t, { f0: b * 1.5, dur: 0.22, vol: 0.3, delay: 0.11 });
  },
  trick: t => [0, 4, 7, 12].forEach((s, k) => tone(t, { f0: hz(1046, s), dur: 0.09, vol: 0.25, type: 'triangle', delay: k * 0.05 })),
  clear: t => [0, 4, 7, 12, 16].forEach((s, k) => {
    tone(t, { f0: hz(523, s), dur: k === 4 ? 0.5 : 0.16, vol: 0.4, delay: k * 0.1 });
    tone(t, { f0: hz(1046, s), dur: k === 4 ? 0.4 : 0.1, vol: 0.12, delay: k * 0.1 });
  }),
  sit: t => tone(t, { f0: 330, f1: 262, dur: 0.28, vol: 0.3, attack: 0.06 }),
  flap: t => noise(t, { f0: 2500, f1: 1200, q: 0.8, dur: 0.1, vol: 0.28, type: 'highpass' }),
  meow: t => {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, t);
    o.frequency.linearRampToValueAtTime(900, t + 0.09);
    o.frequency.linearRampToValueAtTime(600, t + 0.28);
    f.type = 'bandpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(900, t);
    f.frequency.linearRampToValueAtTime(1800, t + 0.1);
    f.frequency.linearRampToValueAtTime(1000, t + 0.28);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(f); f.connect(g); g.connect(master);
    o.start(t); o.stop(t + 0.32);
  },
};

function unlock() {
  const c = ensure();
  if (c && c.state !== 'running') { try { c.resume(); } catch (e) {} }
}

export const sfx = {
  get muted() { return muted; },
  setMuted(m) {
    muted = !!m;
    try { localStorage.setItem('rn_muted', muted ? '1' : '0'); } catch (e) {}
  },
  unlock,
  play(name, arg) {
    if (muted) return;
    const fn = SOUNDS[name]; if (!fn) return;
    const now = performance.now();
    if (last[name] !== undefined && now - last[name] < 60) return;
    last[name] = now;
    const c = ensure(); if (!c) return;
    if (c.state !== 'running') { try { c.resume(); } catch (e) {} }
    try { fn(c.currentTime + 0.005, arg); } catch (e) {}
  },
};

if (typeof window !== 'undefined') {
  const once = () => { unlock(); window.removeEventListener('pointerdown', once, true); window.removeEventListener('keydown', once, true); };
  window.addEventListener('pointerdown', once, true);
  window.addEventListener('keydown', once, true);
}
export default sfx;
