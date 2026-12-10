// Character entrance moves. Pure functions, no state.
// entranceFrame(kind, t, h) -> {dx, dy, spin, act, squash, alpha, done, fx, fxT}
//   dx, dy: px offsets from the spawn point (feet position). Negative dy = up.
//   spin: radians, positive = forward rotation; rotate about the body centre (x, y - h/2).
//   act: ninja.js act to draw. squash 0..1, alpha 0..1, done true once t >= dur.
//   fx: effect name once landed (else null); fxT = seconds since landing. Play with drawFx(ctx, fx, x, y, h, fxT).
export const ENTRANCES = {
  ninja: { name: 'Smoke Bomb Somersault', dur: 1.3 },
  cat: { name: 'Pounce Pounce', dur: 1.2 },
  bird: { name: 'Sky Swoop', dur: 1.4 },
};

const PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeIn = (p) => p * p;
const easeOut = (p) => 1 - (1 - p) * (1 - p);
const easeIO = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
// squash pulse: dips fast right after landing then recovers
const landSquash = (u, amt) => (u < 0 ? 0 : amt * Math.exp(-u * 7) * (1 - Math.min(1, u * 1.2) * 0.2) * Math.cos(u * 6) );

export function entranceFrame(kind, t, h) {
  const E = ENTRANCES[kind] || ENTRANCES.ninja;
  const f = { dx: 0, dy: 0, spin: 0, act: 'idle', squash: 0, alpha: 1, done: t >= E.dur, fx: null, fxT: 0 };
  if (t < 0) { f.alpha = 0; f.dy = -h * 5; return f; }
  if (kind === 'cat') {
    const D = 0.3, L = 0.88; // dash end, landing time
    f.alpha = clamp(t / 0.1, 0, 1);
    if (t < D) { const p = t / D; f.dx = -h * 3.2 * (1 - easeOut(p)) - h * 1.4; f.act = 'run'; }
    else if (t < L) {
      const p = (t - D) / (L - D);
      f.dx = -h * 1.4 * (1 - p);
      f.dy = -h * 1.5 * 4 * p * (1 - p);
      f.spin = Math.sin(p * PI * 4) * 0.28 * Math.sin(p * PI) - (p - 0.5) * 0.5;
      f.act = 'jump';
    } else {
      const u = t - L;
      f.squash = clamp(landSquash(u, 0.9), 0, 1); f.fx = 'dust'; f.fxT = u; f.act = 'idle';
    }
  } else if (kind === 'bird') {
    const L = 0.95;
    f.alpha = clamp(t / 0.12, 0, 1);
    if (t < L) {
      const p = easeIO(t / L), q = 1 - p;
      f.dx = -h * 3.2 * q * q * 0.6 - h * 2.2 * q * 0.4 - h * 0.0;
      f.dx = -h * 3 * q;
      f.dy = -h * 4.5 * q * q * q - h * 0.4 * Math.sin(p * PI) * 0 ;
      f.dy += h * 0.6 * Math.sin(p * PI) * q; // sag in the middle for a curved dive
      f.spin = -0.5 * q + 0.35 * Math.sin(p * PI * 2) * q; // nose-down then level
      f.act = 'fly';
      f.flap = true;
    } else {
      const u = t - L;
      f.act = u < 0.18 ? 'fly' : 'idle';
      f.dy = -h * 0.35 * Math.sin(clamp(u / 0.18, 0, 1) * PI) * (u < 0.18 ? 1 : 0); // flare hop
      f.squash = clamp(landSquash(u - 0.1, 0.5), 0, 1);
      f.fx = u > 0.12 ? 'feather' : null; f.fxT = Math.max(0, u - 0.12);
    }
  } else {
    const L = 0.8;
    f.alpha = clamp(t / 0.08, 0, 1);
    if (t < L) {
      const p = t / L;
      f.dy = -h * 5 * (1 - easeIn(p));
      f.spin = PI * 4 * easeOut(p) * 0.6 + PI * 4 * p * 0.4;
      f.act = 'jump';
    } else {
      const u = t - L;
      f.squash = clamp(landSquash(u, 0.9), 0, 1); f.fx = 'poof'; f.fxT = u; f.act = 'idle';
    }
  }
  return f;
}

const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// Draw a one-shot effect at the feet position (x, y). t = seconds since it started.
export function drawFx(ctx, name, x, y, h, t) {
  if (!name || t < 0) return;
  ctx.save();
  ctx.translate(x, y);
  if (name === 'poof') {
    const u = clamp(t / 0.7, 0, 1);
    if (u >= 1) { ctx.restore(); return; }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * PI * 2 + hash(i) * 0.6;
      const r = h * (0.18 + 0.3 * easeOut(u)) * (0.7 + hash(i + 9) * 0.5);
      const d = h * 0.38 * easeOut(u);
      const cx = Math.cos(a) * d, cy = -h * 0.3 + Math.sin(a) * d * 0.8 - u * h * 0.1;
      ctx.globalAlpha = (1 - u) * 0.9;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, PI * 2);
      ctx.fillStyle = i % 3 ? '#fff6e9' : '#d9d4e8'; ctx.fill();
      ctx.strokeStyle = '#1d1b2f'; ctx.lineWidth = Math.max(1.2, h * 0.025); ctx.stroke();
    }
    for (let i = 0; i < 5; i++) { // stars
      const a = (i / 5) * PI * 2 + 0.4, d = h * (0.2 + 0.7 * easeOut(u));
      ctx.globalAlpha = 1 - u; ctx.fillStyle = '#ffd93b';
      ctx.font = `${Math.max(8, h * 0.2)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('✦', Math.cos(a) * d, -h * 0.4 + Math.sin(a) * d * 0.8);
    }
  } else if (name === 'dust') {
    const u = clamp(t / 0.55, 0, 1);
    if (u < 1) for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
      const d = h * (0.2 + 0.5 * easeOut(u)) * (0.6 + i * 0.3);
      const r = h * (0.07 + 0.07 * i) * (1 - u * 0.4);
      ctx.globalAlpha = (1 - u) * 0.85;
      ctx.beginPath(); ctx.arc(sd * d, -r - u * h * 0.1 * (i + 1), r, 0, PI * 2);
      ctx.fillStyle = '#fff6e9'; ctx.fill(); ctx.strokeStyle = '#1d1b2f'; ctx.lineWidth = Math.max(1, h * 0.02); ctx.stroke();
    }
  } else if (name === 'feather') {
    const u = clamp(t / 0.9, 0, 1);
    if (u < 1) for (let i = 0; i < 4; i++) {
      const a = (i - 1.5) * 0.7;
      ctx.save();
      ctx.globalAlpha = 1 - u;
      ctx.translate(Math.sin(a + u * 4) * h * 0.4, -h * 0.5 + u * h * 0.5 - i * h * 0.05);
      ctx.rotate(a + u * 3);
      ctx.beginPath(); ctx.ellipse(0, 0, h * 0.09, h * 0.035, 0, 0, PI * 2);
      ctx.fillStyle = '#a9d0f2'; ctx.fill(); ctx.strokeStyle = '#1d1b2f'; ctx.lineWidth = Math.max(1, h * 0.02); ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}
