// Room Ninja: procedural chibi ninja, pure canvas 2D paths.
// Local space: 100 units tall, feet at the origin, y up is negative, +x is forward.

export const CHARACTERS = [
  { kind: 'ninja', name: 'Ninja', blurb: 'climbs walls' },
  { kind: 'cat', name: 'Neko', blurb: 'triple jump' },
  { kind: 'bird', name: 'Birb', blurb: 'flap to fly' },
];

export const PALETTE = ['#e63946', '#3a86ff', '#ffbe0b', '#8338ec', '#06d6a0', '#fb5607'];

const NAVY = '#2f2c54';
const NAVY2 = '#45407a';
const OUT = '#15132b';
const SKIN = '#ffdcbe';
const PINK = '#ff8fa6';
const PI = Math.PI;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const frac = (x) => x - Math.floor(x);

function seedOf(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 997;
  return (h / 997) * 4;
}

// 1 = open, 0 = closed. Blinks every 3-5 s, deterministic from t.
function blinkOpen(t, seed) {
  const u0 = t + seed;
  const n = Math.floor(u0 / 4);
  const u = u0 - n * 4;
  const at = 3.0 + frac(Math.sin(n * 78.233) * 437.585) * 0.8;
  const d = u - at;
  if (d > 0 && d < 0.17) return 1 - Math.sin((d / 0.17) * PI);
  return 1;
}

// Two-bone IK. Returns the joint; if the target is out of reach the limb just stretches straight.
function ik(ax, ay, bx, by, l1, l2, dir) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.max(Math.hypot(dx, dy), 1e-3);
  if (d >= l1 + l2 - 0.05) return [(ax + bx) / 2, (ay + by) / 2];
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  return [ax + (dx * a) / d - (dir * dy * hh) / d, ay + (dy * a) / d + (dir * dx * hh) / d];
}

function strokePts(c, pts, w, style) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.strokeStyle = style;
  c.lineWidth = w;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}

function limb(c, pts, w, fill, ow) {
  strokePts(c, pts, w + ow * 2, OUT);
  strokePts(c, pts, w, fill);
}

function ell(c, x, y, rx, ry, fill, stroke, lw) {
  c.beginPath();
  c.ellipse(x, y, Math.max(rx, 0.01), Math.max(ry, 0.01), 0, 0, PI * 2);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
}

function rrect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawEyes(c, mode, open, sc, px, py, detail, ow, cy = -68, xs = [-3, 12]) {
  for (const x of xs) {
    if (mode === 'happy') {
      c.beginPath();
      c.arc(x, cy + 3, 5.2, PI * 1.1, PI * 1.9);
      c.strokeStyle = OUT; c.lineWidth = 2.8; c.lineCap = 'round'; c.stroke();
    } else if (mode === 'calm' || open < 0.18) {
      c.beginPath();
      c.arc(x, cy - 2.2, 5, PI * 0.12, PI * 0.88);
      c.strokeStyle = OUT; c.lineWidth = 2.6; c.lineCap = 'round'; c.stroke();
    } else {
      const rx = 6.2 * sc, ry = 7 * sc * open;
      ell(c, x, cy, rx, ry, '#fff', OUT, detail ? 0.9 : 0.5);
      c.save();
      c.beginPath();
      c.ellipse(x, cy, rx, ry, 0, 0, PI * 2);
      c.clip();
      const pr = 3.9 * sc;
      ell(c, x + px, cy + py, pr, pr * 1.05, OUT);
      if (detail) {
        ell(c, x + px + 1.3, cy + py - 1.6, 1.5, 1.5, '#fff');
        ell(c, x + px - 1.2, cy + py + 1.5, 0.8, 0.8, '#fff');
      }
      c.restore();
    }
  }
}

function paint(c, s, k, ghost) {
  if (s.kind === 'cat' || s.kind === 'bird') return paintAnimal(c, s, k, ghost);
  const t = s.t || 0;
  const act = s.act || 'idle';
  const sp = clamp(s.speed || 0, 0, 1);
  const col = s.color || PALETTE[0];
  const face = s.face < 0 ? -1 : 1;
  const sq = clamp(s.squash || 0, 0, 1);
  const detail = (s.h || 100) >= 24;
  const ow = Math.min(3.2, Math.max(1.5, 1.1 / k));
  const seed = seedOf(col);

  // ---- pose state ----
  let oy = 0, ty = 0, lean = 0, hx = 0, hy = 0, hrot = 0, upS = 1;
  let eyeMode = 'open', eyeSc = 1, px = 1.8, py = 0;
  let breathe = 0; // idle-like acts breathe
  let legs = [];   // absolute local coords, back leg first
  let armB = null, armF = null; // {sx,sy,hx,hy,dir,L}
  let shadow = 1;
  let headTop = 0;  // how far the head top moved down (units), for labels
  const SH = 9;     // shoulder x
  const SY = -39;   // shoulder y
  const legAt = (hipX, fx, fy, dir, hipY = -19, hip2 = null) => {
    const f = [fx, fy - 3.7];
    const kn = ik(hipX, hipY, f[0], f[1], 8.5, 8.5, dir);
    return [[hipX, hipY], kn, f];
  };
  const hang = (side, x, y) => ({ sx: side * SH, sy: SY, hx: x, hy: y, dir: side > 0 ? -1 : 1, l: 9.5 });
  const raise = (side, deg, len) => {
    const a = (deg * PI) / 180;
    return { sx: side * SH, sy: SY, hx: side * SH + side * Math.sin(a) * len, hy: SY + Math.cos(a) * len, dir: side > 0 ? 1 : -1, l: 9.5 };
  };

  const breatheV = 1 + 0.02 * Math.sin(t * 2.4);

  switch (act) {
    case 'run': {
      const ph = t * (8 + 8 * sp);
      const s1 = Math.sin(ph), c1 = Math.cos(ph);
      lean = 0.2;
      oy = -Math.abs(c1) * 1.8;
      legs = [
        legAt(-4, -8 * s1 + 2, -6 * Math.max(0, -c1), -1),
        legAt(5, 8 * s1 + 2, -6 * Math.max(0, c1), -1),
      ];
      armB = { sx: -SH, sy: SY, hx: -SH + 10 * s1 + 1, hy: SY + 9 - 3 * c1, dir: -1, l: 9 };
      armF = { sx: SH, sy: SY, hx: SH - 10 * s1 + 1, hy: SY + 9 + 3 * c1, dir: -1, l: 9 };
      px = 2.2;
      break;
    }
    case 'jump': {
      lean = 0.05;
      const w = Math.sin(t * 10) * 3;
      legs = [legAt(-4, -5, -10, -1), legAt(5, 7, -13, -1)];
      armB = raise(-1, 132 + w, 20);
      armF = raise(1, 132 - w, 20);
      py = -1.2;
      break;
    }
    case 'fall': {
      const w = t * 13;
      legs = [legAt(-4, -11 + Math.sin(w) * 1.5, -5 + Math.sin(w + 1) * 2, -1), legAt(5, 11 + Math.sin(w + 2) * 1.5, -8 + Math.sin(w + 3) * 2, -1)];
      armB = raise(-1, 118 + 24 * Math.sin(w + 1.7), 19);
      armF = raise(1, 118 + 24 * Math.sin(w), 19);
      eyeSc = 1.12; py = 1.1; px = 1;
      break;
    }
    case 'wall': {
      lean = 0.1;
      oy = -2;
      const g = Math.sin(t * 5) * 1.6 * (0.3 + sp);
      legs = [legAt(-3, 9, -16 + g, 1), legAt(5, 13, -7 - g, 1)];
      armB = { sx: -SH, sy: SY, hx: 18, hy: SY - 22 + g, dir: 1, l: 9.5 };
      armF = { sx: SH, sy: SY, hx: 25, hy: SY - 17 - g, dir: 1, l: 9.5 };
      px = 1.6; py = -1.8;
      shadow = 0;
      break;
    }
    case 'sit': {
      oy = 17;
      breathe = 1;
      const th = 0.5 * Math.sin(t * 2.3);
      const th2 = 0.5 * Math.sin(t * 2.3 + PI);
      const shin = (kx, ky, a) => [kx + 14 * Math.sin(a), ky + 14 * Math.cos(a)];
      const kB = [8, -4.5], kF = [14, -3.7];
      legs = [
        [[-3, -4], kB, shin(kB[0], kB[1], th2 - 0.04)],
        [[4, -4], kF, shin(kF[0], kF[1], th + 0.04)],
      ];
      armB = { sx: -SH, sy: SY, hx: -10, hy: -21, dir: 1, l: 11 };
      armF = { sx: SH, sy: SY, hx: 9, hy: -21, dir: -1, l: 11 };
      hrot = 0.05 * Math.sin(t * 1.3);
      hy = 0.6 * Math.sin(t * 2.6);
      px = 1.8 + 0.8 * Math.sin(t * 0.7);
      shadow = 0;
      headTop = 17;
      break;
    }
    case 'meditate': {
      const lift = 5 + 3 * (0.5 + 0.5 * Math.sin(t * 2));
      ty = -lift;
      oy = 13;
      breathe = 1;
      legs = [
        [[-3, -7], [-17, -5], [5, -3.7]],
        [[3, -7], [17, -5], [-5, -3.7]],
      ];
      armB = { sx: -SH, sy: SY, hx: -16, hy: -22, dir: 1, l: 11 };
      armF = { sx: SH, sy: SY, hx: 16, hy: -22, dir: -1, l: 11 };
      eyeMode = 'calm';
      shadow = 1 - (lift - 5) / 20 - 0.15;
      headTop = 13 - lift;
      break;
    }
    case 'stretch': {
      const w = Math.sin(t * 3);
      upS = 1.07;
      oy = -1;
      breathe = 0;
      legs = [legAt(-4, -5, -1.5, -1), legAt(5, 6, -1.5, -1)];
      armB = raise(-1, 138, 31 + w * 1.5);
      armF = raise(1, 138, 31 + w * 1.5);
      eyeMode = 'happy';
      headTop = -4;
      break;
    }
    case 'wave': {
      breathe = 1;
      legs = [legAt(-4, -6, 0, -1), legAt(5, 6, 0, -1)];
      armB = hang(-1, -12, -24);
      armF = raise(1, 138 + 22 * Math.sin(t * 10), 19);
      break;
    }
    case 'look': {
      breathe = 1;
      legs = [legAt(-4, -6, 0, -1), legAt(5, 6, 0, -1)];
      const g = Math.tanh(3 * Math.sin(t * 0.9));
      hx = g * 3; hrot = g * 0.07; px = 1.8 + g * 2.4;
      armB = hang(-1, -12, -24);
      armF = hang(1, 12, -24);
      break;
    }
    default: { // idle
      breathe = 1;
      legs = [legAt(-4, -6, 0, -1), legAt(5, 6, 0, -1)];
      const sw = Math.sin(t * 2.4) * 0.8;
      armB = hang(-1, -12, -24 + sw);
      armF = hang(1, 12, -24 - sw);
    }
  }

  const bs = (breathe ? breatheV : 1) * upS;
  const open = blinkOpen(t, seed);

  // ---- global transform ----
  c.save();
  if (!ghost && shadow > 0) {
    c.save();
    c.scale(k, k);
    ell(c, 1, 0.5, 16 * shadow + 2, 3.6 * shadow + 0.6, 'rgba(25,15,45,0.22)');
    c.restore();
  }
  c.translate(0, -45 * k);
  c.rotate((s.spin || 0) * (s.face < 0 ? -1 : 1)); // flip forward in the facing direction
  c.translate(0, 45 * k);
  c.scale(1 + 0.3 * sq, 1 - 0.3 * sq);
  c.scale(k * face, k);
  c.translate(0, ty);

  // legs
  for (let i = 0; i < legs.length; i++) limb(c, legs[i], 7.6, i === 0 ? '#25234a' : NAVY, ow * 0.8);

  // ---- upper body ----
  c.save();
  c.translate(0, oy);
  c.translate(0, -19);
  c.rotate(lean);
  c.scale(1 + (bs - 1) * 0.5, bs);
  c.translate(0, 19);

  const armPts = (a) => {
    const e = ik(a.sx, a.sy, a.hx, a.hy, a.l, a.l, a.dir);
    return [[a.sx, a.sy], e, [a.hx, a.hy]];
  };
  const drawArm = (a, dark) => {
    const pts = armPts(a);
    limb(c, pts, 6.6, dark ? '#25234a' : NAVY, ow * 0.8);
    ell(c, a.hx, a.hy, 3.7, 3.7, SKIN, OUT, ow * 0.7);
  };
  const raisedB = armB && armB.hy < -48;
  const raisedF = armF && armF.hy < -48;

  if (armB && !raisedB) drawArm(armB, true);

  // katana on the back (handle over the shoulder)
  if (detail) {
    c.beginPath();
    c.moveTo(-17, -38); c.lineTo(-3, -23);
    c.strokeStyle = OUT; c.lineWidth = 7; c.lineCap = 'round'; c.stroke();
    c.strokeStyle = '#7a4a45'; c.lineWidth = 4.4; c.stroke();
    c.beginPath();
    c.moveTo(-17, -38); c.lineTo(-25, -48);
    c.strokeStyle = OUT; c.lineWidth = 7; c.stroke();
    c.strokeStyle = col; c.lineWidth = 4.4; c.stroke();
    ell(c, -17.5, -38.5, 3.6, 3.6, '#f6c445', OUT, 0.9);
    ell(c, -25.4, -48.6, 2.4, 2.4, '#f6c445', OUT, 0.8);
  }

  // body
  ell(c, 0, -32, 14.5, 15.5, NAVY, OUT, ow);
  c.save();
  c.beginPath();
  c.ellipse(0, -32, 14.5, 15.5, 0, 0, PI * 2);
  c.clip();
  c.fillStyle = col;
  c.fillRect(-16, -32, 32, 5.4);
  if (detail) { c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(-16, -26.6, 32, 1.2); }
  c.restore();
  // belt knot
  rrect(c, 4, -33.6, 7, 8.4, 2.6); c.fillStyle = col; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
  if (detail) ell(c, -6, -42, 3.2, 1.6, 'rgba(255,255,255,0.12)');

  // ---- head ----
  c.save();
  c.translate(hx, hy + oy * 0); // head offset is in upper space
  c.translate(0, -47);
  c.rotate(hrot);
  c.translate(0, 47);

  // headband tails (behind head)
  {
    const len = 20 + 24 * sp;
    const n = 7;
    const kx = -23, ky = -83;
    const flow = 5 + 9 * sp;
    const droop = act === 'jump' ? -0.1 : act === 'fall' ? -0.45 : act === 'wall' ? 0.5 : 0.38 * (1 - sp * 0.9);
    const amp = 1.5 + 5 * sp;
    for (let ti = 0; ti < 2; ti++) {
      const ph = ti * 1.4;
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        pts.push([kx - u * len * (ti ? 0.88 : 1), ky + (ti ? 3 : -0.5) * u + droop * len * u * u * (ti ? 1.2 : 0.8) + Math.sin(t * flow - i * 0.9 + ph) * amp * u]);
      }
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < n; i++) {
          const w0 = 5.6 - 3.1 * (i / n);
          c.beginPath();
          c.moveTo(pts[i][0], pts[i][1]); c.lineTo(pts[i + 1][0], pts[i + 1][1]);
          c.lineCap = 'round';
          c.lineWidth = pass === 0 ? w0 + ow * 1.6 : w0;
          c.strokeStyle = pass === 0 ? OUT : col;
          c.stroke();
        }
      }
    }
  }

  // head
  ell(c, 0, -70, 25, 25, NAVY, OUT, ow);
  c.save();
  c.beginPath();
  c.arc(0, -70, 25, 0, PI * 2);
  c.clip();
  if (detail) {
    c.beginPath(); c.arc(0, -70, 20.5, PI * 1.12, PI * 1.45);
    c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 3; c.lineCap = 'round'; c.stroke();
  }
  // headband
  c.beginPath();
  c.moveTo(-30, -86); c.quadraticCurveTo(4, -76, 30, -86);
  c.strokeStyle = col; c.lineWidth = 7; c.lineCap = 'butt'; c.stroke();
  if (detail) {
    c.beginPath(); c.moveTo(-30, -82.4); c.quadraticCurveTo(4, -72.4, 30, -82.4);
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 1; c.stroke();
  }
  // eye strip
  rrect(c, -13.5, -77, 37, 18.5, 9.2); c.fillStyle = SKIN; c.fill();
  c.restore();
  // headband knot
  ell(c, -23.5, -83.4, 4.4, 4.4, col, OUT, ow * 0.7);

  drawEyes(c, eyeMode, open, eyeSc * (detail ? 1 : 1.2), px, py, detail, ow);
  if (detail) {
    ell(c, -8, -61.2, 3.6, 2.3, 'rgba(255,120,150,0.75)');
    ell(c, 18.5, -61.2, 3.6, 2.3, 'rgba(255,120,150,0.75)');
  }
  drawHat(c, s.hat, 0, -95, 1, col, ow);
  c.restore(); // head

  // arms that are raised go over the head so they stay visible
  if (armB && raisedB) drawArm(armB, true);
  if (armF) drawArm(armF, false);

  c.restore(); // upper
  c.restore(); // global
  return headTop - (act === 'meditate' ? 0 : 0);
}


const FUR = '#ffc98a', FUR2 = '#f0a460', CREAM = '#fff4e2';
const BIRDC = '#eef6ff', BIRD2 = '#a9d0f2', BEAK = '#ff9f1c';

function animalTop(kind, act, t) {
  const bird = kind === 'bird';
  const base = bird ? 87 : 99;
  const sit = bird ? 6 : 4;
  switch (act) {
    case 'sit': return base - sit;
    case 'meditate': return base - sit + 5 + 3 * (0.5 + 0.5 * Math.sin(t * 2));
    case 'stretch': return base + 6;
    default: return base;
  }
}

function bandTails(c, t, sp, act, kx, ky, col, ow) {
  const len = 18 + 22 * sp, n = 7, flow = 5 + 9 * sp;
  const droop = act === 'jump' || act === 'fly' ? -0.1 : act === 'fall' ? -0.45 : act === 'wall' ? 0.5 : 0.38 * (1 - sp * 0.9);
  const amp = 1.5 + 5 * sp;
  for (let ti = 0; ti < 2; ti++) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      pts.push([kx - u * len * (ti ? 0.88 : 1), ky + (ti ? 3 : -0.5) * u + droop * len * u * u * (ti ? 1.2 : 0.8) + Math.sin(t * flow - i * 0.9 + ti * 1.4) * amp * u]);
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const w0 = 5.4 - 3 * (i / n);
        c.beginPath();
        c.moveTo(pts[i][0], pts[i][1]); c.lineTo(pts[i + 1][0], pts[i + 1][1]);
        c.lineCap = 'round';
        c.lineWidth = pass === 0 ? w0 + ow * 1.6 : w0;
        c.strokeStyle = pass === 0 ? OUT : col;
        c.stroke();
      }
    }
  }
}

function paintAnimal(c, s, k, ghost) {
  const bird = s.kind === 'bird';
  const t = s.t || 0;
  const act = s.act || 'idle';
  const sp = clamp(s.speed || 0, 0, 1);
  const col = s.color || PALETTE[0];
  const face = s.face < 0 ? -1 : 1;
  const sq = clamp(s.squash || 0, 0, 1);
  const detail = (s.h || 100) >= 24;
  const ow = Math.min(3.2, Math.max(1.5, 1.1 / k));
  const seed = seedOf(col);
  const bodyBot = bird ? -6 : -4;
  const hipY = bird ? -10 : -11;

  let oy = 0, ty = 0, lean = 0, hx = 0, hy = 0, hrot = 0, upS = 1, breathe = 0, shadow = 1;
  let eyeMode = 'open', eyeSc = 1, px = 1.8, py = 0;
  let feet = [[-7, 0], [7, 0]];
  let hips = [[-6, hipY], [6, hipY]];
  let aB = 0.2, aF = 0.15; // limb angles, tip dir = (-sin a, cos a); bird: aB near wing, aF far wing
  let flap = null;
  let tail = 'idle';

  switch (act) {
    case 'run': {
      const ph = t * (8 + 8 * sp);
      const s1 = Math.sin(ph), c1 = Math.cos(ph);
      lean = bird ? 0.22 : 0.18;
      oy = -Math.abs(c1) * 2;
      feet = [[-8 * s1 + 2, -6 * Math.max(0, -c1)], [8 * s1 + 2, -6 * Math.max(0, c1)]];
      if (bird) { aB = 0.95 + 0.2 * s1; aF = -0.45 - 0.2 * s1; } else { aB = -0.9 * s1; aF = 0.9 * s1 + 0.2; }
      px = 2.2; tail = 'run';
      break;
    }
    case 'fly':
    case 'jump': {
      const w = Math.sin(t * 10) * 0.2;
      feet = [[-5, -9], [8, -12]];
      lean = 0.05; py = -1.2; tail = 'up';
      if (bird) flap = act === 'fly' ? { lo: 0.45, hi: 2.5, spd: 18 } : { lo: 0.9, hi: 2.2, spd: 13 };
      else { aB = 2.2 + w; aF = -2.2 - w; }
      break;
    }
    case 'fall': {
      const w = t * 13;
      feet = [[-9 + Math.sin(w) * 1.5, -4 + Math.sin(w + 1) * 2], [9 + Math.sin(w + 2) * 1.5, -8 + Math.sin(w + 3) * 2]];
      if (bird) flap = { lo: 1.6, hi: 2.7, spd: 24 }; else { aB = 2.2 + 0.4 * Math.sin(w + 1.7); aF = -2.2 - 0.4 * Math.sin(w); }
      eyeSc = 1.12; py = 1.1; px = 1; tail = 'up';
      break;
    }
    case 'wall': {
      lean = 0.1; oy = -2;
      const g = Math.sin(t * 5) * 1.6 * (0.3 + sp);
      feet = [[10, -15 + g], [14, -7 - g]];
      if (bird) { aB = -1.5 + g * 0.05; aF = -1.85; } else { aB = -2.75 + g * 0.06; aF = -2.6 - g * 0.06; }
      px = 1.6; py = -1.8; shadow = 0;
      break;
    }
    case 'sit': {
      oy = -bodyBot; breathe = 1; shadow = 0;
      const th = Math.sin(t * 2.3);
      if (bird) {
        hips = [[-3, -9], [7, -9]];
        feet = [[3, -1], [13, -1]];
        aB = 0.2; aF = -0.1; tail = 'perch';
      } else {
        hips = [[-4, -3], [5, -3]];
        feet = [[8 - 1.4 * th, 11], [15 + 1.4 * th, 10.4]];
        aB = -0.1; aF = -0.45; tail = 'dangle';
      }
      hrot = 0.05 * Math.sin(t * 1.3);
      hy = 0.6 * Math.sin(t * 2.6);
      px = 1.8 + 0.8 * Math.sin(t * 0.7);
      break;
    }
    case 'meditate': {
      const lift = 5 + 3 * (0.5 + 0.5 * Math.sin(t * 2));
      ty = -lift; oy = -bodyBot; breathe = 1;
      hips = [[-6, -3], [6, -3]]; feet = [[-8, -3], [8, -3]];
      aB = bird ? 0.55 : 0.9; aF = bird ? -0.55 : -0.9;
      eyeMode = 'calm'; tail = 'calm';
      shadow = 1 - (lift - 5) / 20 - 0.15;
      break;
    }
    case 'stretch': {
      const w = Math.sin(t * 3);
      upS = 1.07; oy = -1;
      feet = [[-5, -1.5], [6, -1.5]];
      aB = 2.85 + w * 0.06; aF = bird ? -2.5 : -2.85;
      eyeMode = 'happy'; tail = 'up';
      break;
    }
    case 'wave': {
      breathe = 1;
      if (bird) { aB = 2.5 + 0.4 * Math.sin(t * 10); aF = -0.15; } else { aF = -2.55 + 0.4 * Math.sin(t * 10); aB = 0.15; }
      break;
    }
    case 'look': {
      breathe = 1;
      const g = Math.tanh(3 * Math.sin(t * 0.9));
      hx = g * 3; hrot = g * 0.07; px = 1.8 + g * 2.4;
      break;
    }
    default: {
      breathe = 1;
      const sw = Math.sin(t * 2.4) * 0.05;
      aB = 0.2 + sw; aF = bird ? -0.15 - sw : 0.1 - sw;
    }
  }
  if (flap) {
    const m = flap.lo + (flap.hi - flap.lo) * (0.5 + 0.5 * Math.sin(t * flap.spd));
    aB = m; aF = -m;
  }

  const bs = (breathe ? 1 + 0.02 * Math.sin(t * 2.4) : 1) * upS;
  const open = blinkOpen(t, seed);

  c.save();
  if (!ghost && shadow > 0) {
    c.save();
    c.scale(k, k);
    ell(c, 1, 0.5, (bird ? 20 : 16) * shadow + 2, 3.6 * shadow + 0.6, 'rgba(25,15,45,0.22)');
    c.restore();
  }
  c.translate(0, -45 * k);
  c.rotate((s.spin || 0) * (s.face < 0 ? -1 : 1)); // flip forward in the facing direction
  c.translate(0, 45 * k);
  c.scale(1 + 0.3 * sq, 1 - 0.3 * sq);
  c.scale(k * face, k);
  c.translate(0, ty);

  // legs
  for (let i = 0; i < 2; i++) {
    const hp = hips[i], ft = feet[i];
    if (bird) {
      limb(c, [hp, [ft[0], ft[1] - 1]], 3.2, BEAK, ow * 0.6);
      ell(c, ft[0] + 2, ft[1] - 1, 4.8, 2.2, BEAK, OUT, 0.7);
    } else {
      limb(c, [hp, [ft[0], ft[1] - 3]], 8, i === 0 ? FUR2 : FUR, ow * 0.8);
      ell(c, ft[0] + 1.5, ft[1] - 2.4, 5.2, 3.4, CREAM, OUT, 0.7);
    }
  }

  c.save();
  c.translate(0, oy);
  c.translate(0, -19);
  c.rotate(lean + (bird ? hrot : 0));
  c.scale(1 + (bs - 1) * 0.5, bs);
  c.translate(0, 19);

  const wing = (x, y, a, len, rx, fill) => {
    c.save(); c.translate(x, y); c.rotate(a);
    ell(c, 0, len / 2, rx, len / 2, fill, OUT, ow * 0.8);
    c.restore();
  };
  const paw = (sx, sy, a, len, fill) => {
    const tx = sx - Math.sin(a) * len, ty2 = sy + Math.cos(a) * len;
    limb(c, [[sx, sy], [tx, ty2]], 6.4, fill, ow * 0.8);
    ell(c, tx, ty2, 3.8, 3.6, CREAM, OUT, ow * 0.6);
    return ty2;
  };

  if (!bird) {
    // ---- tail (behind) ----
    {
      let bx = -11, by = -10, fn;
      const sw = (u, f, a) => a * Math.sin(t * f - u * 2.2) * u;
      if (tail === 'run') fn = (u) => PI + 0.15 + 0.9 * u * u + sw(u, 14, 0.18);
      else if (tail === 'up') fn = (u) => PI + 0.6 + 1.4 * u + u * u + sw(u, 6, 0.25);
      else if (tail === 'dangle') { bx = -12; by = -3; fn = (u) => PI - 1.3 * Math.min(1, u * 1.5) + 0.6 * u * u + sw(u, 2.4, 0.3); }
      else if (tail === 'calm') fn = (u) => PI + 1.0 * u + 2.0 * u * u + sw(u, 1.2, 0.1);
      else fn = (u) => PI + 1.0 * u + 2.0 * u * u + sw(u, 2.2, 0.28);
      const pts = [[bx, by]];
      let x = bx, y = by;
      for (let i = 1; i <= 12; i++) { const a = fn(i / 12); x += Math.cos(a) * 3.4; y += Math.sin(a) * 3.4; pts.push([x, y]); }
      limb(c, pts, 5.8, FUR, ow * 0.9);
      ell(c, x, y, 3.2, 3.2, FUR2, null, 0);
    }
    paw(-11, -27, aB, 12, FUR2);
    // body
    ell(c, 0, -20, 14.5, 16, FUR, OUT, ow);
    c.save();
    c.beginPath(); c.ellipse(0, -20, 14.5, 16, 0, 0, PI * 2); c.clip();
    ell(c, 4.5, -17, 8.5, 10.5, CREAM);
    c.restore();

    // ---- head ----
    c.save();
    c.translate(hx, hy);
    c.translate(0, -47); c.rotate(hrot); c.translate(0, 47);
    bandTails(c, t, sp, act, -20, -76, col, ow);
    // ears
    const tw = Math.pow(Math.max(0, Math.sin(t * 1.1 + seed)), 20) * 3;
    const ears = [
      [[-25, -68], [-8, -80], [-24, -98], [-21, -72], [-12, -78], [-23, -92]],
      [[8, -81], [25, -68], [22 - tw, -99 + tw * 0.5], [12, -79], [21, -72], [21 - tw * 0.6, -93]],
    ];
    for (const e of ears) {
      c.beginPath(); c.moveTo(...e[0]); c.lineTo(...e[2]); c.lineTo(...e[1]); c.closePath();
      c.fillStyle = FUR; c.fill(); c.strokeStyle = OUT; c.lineWidth = ow; c.lineJoin = 'round'; c.stroke();
      c.beginPath(); c.moveTo(...e[3]); c.lineTo(...e[5]); c.lineTo(...e[4]); c.closePath();
      c.fillStyle = PINK; c.fill();
    }
    ell(c, 0, -60, 26, 22.5, FUR, OUT, ow);
    c.save();
    c.beginPath(); c.ellipse(0, -60, 26, 22.5, 0, 0, PI * 2); c.clip();
    ell(c, 9, -46, 12, 8, CREAM);
    // forehead stripes
    if (detail) {
      c.strokeStyle = FUR2; c.lineWidth = 2; c.lineCap = 'round';
      for (const x of [-4, 3, 10]) { c.beginPath(); c.moveTo(x, -80); c.lineTo(x + 0.5, -73); c.stroke(); }
    }
    // mask
    rrect(c, -28, -70, 56, 19, 9.5); c.fillStyle = NAVY; c.fill();
    c.strokeStyle = OUT; c.lineWidth = 0.9; c.stroke();
    // headband
    c.beginPath(); c.moveTo(-30, -80); c.quadraticCurveTo(2, -70, 30, -80);
    c.strokeStyle = col; c.lineWidth = 7; c.lineCap = 'butt'; c.stroke();
    if (detail) {
      c.beginPath(); c.moveTo(-30, -76.4); c.quadraticCurveTo(2, -66.4, 30, -76.4);
      c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 1; c.stroke();
    }
    c.restore();
    ell(c, -20.5, -76, 4.4, 4.4, col, OUT, ow * 0.7);
    drawEyes(c, eyeMode, open, eyeSc * (detail ? 1 : 1.2), px, py, detail, ow, -60.5, [-1, 15]);
    // nose + mouth
    c.beginPath(); c.moveTo(6, -49); c.lineTo(11, -49); c.lineTo(8.5, -46); c.closePath();
    c.fillStyle = PINK; c.fill(); c.strokeStyle = OUT; c.lineWidth = 0.8; c.lineJoin = 'round'; c.stroke();
    c.beginPath(); c.arc(6.2, -45.4, 2.3, 0.1, PI * 0.95); c.arc(10.8, -45.4, 2.3, PI * 0.05, PI * 0.9);
    c.strokeStyle = OUT; c.lineWidth = 1.2; c.lineCap = 'round'; c.stroke();
    if (detail) {
      ell(c, -9, -47, 3.4, 2.1, 'rgba(255,120,150,0.7)');
      ell(c, 23, -47, 2.6, 2.1, 'rgba(255,120,150,0.7)');
      c.strokeStyle = 'rgba(21,19,43,0.5)'; c.lineWidth = 0.9;
      for (const [a, b, cc, d] of [[-13, -46, -26, -49], [-13, -43, -26, -42], [21, -46, 32, -49], [21, -43, 32, -42]]) {
        c.beginPath(); c.moveTo(a, b); c.lineTo(cc, d); c.stroke();
      }
    }
    drawHat(c, s.hat, 0, -79, 0.9, col, ow);
    c.restore(); // head
    paw(11, -27, aF, 12, FUR);
  } else {
    // ---- bird ----
    // far wing
    wing(20, -40, aF, 22, 7, BIRD2);
    // tail feathers
    {
      const base = tail === 'perch' ? -0.75 : tail === 'run' ? 0.05 : flap ? -0.15 : 0.3;
      for (const i of [-1, 0, 1]) {
        c.save(); c.translate(-25, -22);
        c.rotate(base + i * 0.28 + 0.07 * Math.sin(t * (flap ? 18 : 2.4) + i));
        ell(c, -9, 0, 11, 4.4, BIRD2, OUT, ow * 0.8);
        c.restore();
      }
    }
    bandTails(c, t, sp, act, -21, -69, col, ow);
    // crest tuft
    for (const [x, y, r] of [[-4, -80, 0.35], [2, -81, 0], [8, -79, -0.35]]) {
      c.save(); c.translate(x, y); c.rotate(r + 0.1 * Math.sin(t * 2 + x));
      ell(c, 0, -3, 2.6, 5.5, BIRDC, OUT, ow * 0.7);
      c.restore();
    }
    // body
    ell(c, 0, -42, 30, 36, BIRDC, OUT, ow);
    c.save();
    c.beginPath(); c.ellipse(0, -42, 30, 36, 0, 0, PI * 2); c.clip();
    ell(c, 5, -26, 20, 21, '#fff');
    c.beginPath(); c.moveTo(-34, -72); c.quadraticCurveTo(2, -64, 34, -72);
    c.strokeStyle = col; c.lineWidth = 7; c.lineCap = 'butt'; c.stroke();
    if (detail) {
      c.beginPath(); c.moveTo(-34, -68.4); c.quadraticCurveTo(2, -60.4, 34, -68.4);
      c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 1; c.stroke();
      c.beginPath(); c.arc(0, -42, 25.5, PI * 1.1, PI * 1.4);
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 3; c.lineCap = 'round'; c.stroke();
    }
    c.restore();
    ell(c, -21, -69, 4.4, 4.4, col, OUT, ow * 0.7);
    c.save();
    c.translate(hx, hy);
    drawEyes(c, eyeMode, open, eyeSc * (detail ? 0.95 : 1.15), px, py, detail, ow, -52, [0, 15]);
    // beak
    const bo = eyeMode === 'happy' ? 0.8 : 0;
    c.beginPath(); c.moveTo(24, -49); c.quadraticCurveTo(35, -47, 37.5, -44 + bo); c.quadraticCurveTo(35, -41, 24, -39.5 + bo); c.closePath();
    c.fillStyle = BEAK; c.fill(); c.strokeStyle = OUT; c.lineWidth = 1.1; c.lineJoin = 'round'; c.stroke();
    if (detail) {
      ell(c, -7, -44, 3.6, 2.3, 'rgba(255,120,150,0.75)');
      ell(c, 20, -45, 2.6, 2, 'rgba(255,120,150,0.75)');
    }
    drawHat(c, s.hat, 3, -77, 0.85, col, ow);
    c.restore();
    // near wing
    wing(-6, -38, aB, 24, 8, BIRD2);
  }

  c.restore(); // upper
  c.restore(); // global
}

function headTopOf(act, t) {
  switch (act) {
    case 'sit': return 17;
    case 'meditate': return 13 - (5 + 3 * (0.5 + 0.5 * Math.sin(t * 2)));
    case 'stretch': return -6;
    case 'wave': return 0;
    default: return 0;
  }
}

let off = null, offCtx = null, offPx = 0;

export const HATS = [
  { id: 'none', name: 'Bare', emoji: '🙂', unlock: 0 },
  { id: 'straw', name: 'Straw', emoji: '👒', unlock: 0 },
  { id: 'cap', name: 'Cap', emoji: '🧢', unlock: 1 },
  { id: 'flower', name: 'Flower', emoji: '🌸', unlock: 2 },
  { id: 'party', name: 'Party', emoji: '🥳', unlock: 3 },
  { id: 'halo', name: 'Halo', emoji: '😇', unlock: 5 },
  { id: 'crown', name: 'Crown', emoji: '👑', unlock: 8 },
];
export const TRAILS = [
  { id: 'none', name: 'None', emoji: '🚫', unlock: 0 },
  { id: 'sparkle', name: 'Sparkle', emoji: '✨', unlock: 1 },
  { id: 'hearts', name: 'Hearts', emoji: '💕', unlock: 3 },
  { id: 'fire', name: 'Fire', emoji: '🔥', unlock: 6 },
];

// Hat origin (0,0) = centre of the head top; local units, up is negative.
function drawHat(c, hat, cx, ty, sc, col, ow) {
  if (!hat || hat === 'none') return;
  c.save();
  c.translate(cx, ty); c.scale(sc, sc);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const o = Math.max(ow, 1.6);
  const fillStroke = (f) => { c.fillStyle = f; c.fill(); c.strokeStyle = OUT; c.lineWidth = o; c.stroke(); };
  if (hat === 'straw') {
    c.beginPath(); c.ellipse(0, 3, 27, 6, 0, 0, PI * 2); fillStroke('#f7d56b');
    c.beginPath(); c.ellipse(0, 0, 14, 12, 0, PI, PI * 2); c.closePath(); fillStroke('#ffe48a');
    c.beginPath(); c.moveTo(-13.5, -3); c.quadraticCurveTo(0, 1, 13.5, -3);
    c.strokeStyle = '#e63946'; c.lineWidth = 3.4; c.lineCap = 'butt'; c.stroke();
  } else if (hat === 'crown') {
    c.beginPath(); c.moveTo(-15, 3); c.lineTo(-17, -14); c.lineTo(-8, -6); c.lineTo(0, -18); c.lineTo(8, -6); c.lineTo(17, -14); c.lineTo(15, 3); c.closePath();
    fillStroke('#ffcf33');
    for (const [x, y, f] of [[-9, -1, '#e63946'], [0, -1, '#3a86ff'], [9, -1, '#06d6a0']]) ell(c, x, y, 2.3, 2.3, f, OUT, 0.8);
    ell(c, 0, -20, 2.2, 2.2, '#fff', OUT, 0.8);
  } else if (hat === 'flower') {
    c.translate(11, -1);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2 - PI / 2; ell(c, Math.cos(a) * 6, Math.sin(a) * 6, 5, 5, '#ff8fb8', OUT, 1); }
    ell(c, 0, 0, 4, 4, '#ffd93b', OUT, 1);
  } else if (hat === 'cap') {
    c.beginPath(); c.ellipse(0, 3, 17, 14, 0, PI, PI * 2); c.closePath(); fillStroke('#3a86ff');
    c.beginPath(); c.moveTo(4, 2); c.quadraticCurveTo(24, -4, 30, 4); c.quadraticCurveTo(18, 6, 4, 4.5); c.closePath(); fillStroke('#2563d6');
    ell(c, 0, -12, 2.2, 2.2, '#fff', OUT, 0.8);
  } else if (hat === 'party') {
    c.beginPath(); c.moveTo(-13, 3); c.lineTo(2, -30); c.lineTo(15, 3); c.closePath(); fillStroke('#ff5da2');
    c.save(); c.clip();
    c.strokeStyle = '#ffe14d'; c.lineWidth = 4;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-14, -4 - i * 11 + 6); c.lineTo(18, -16 - i * 11 + 6); c.stroke(); }
    c.restore();
    c.beginPath(); c.moveTo(-13, 3); c.lineTo(2, -30); c.lineTo(15, 3); c.closePath(); c.strokeStyle = OUT; c.lineWidth = o; c.stroke();
    ell(c, 2, -31, 4, 4, '#ffe14d', OUT, 1);
  } else if (hat === 'halo') {
    c.beginPath(); c.ellipse(0, -9, 15, 5, 0, 0, PI * 2);
    c.strokeStyle = OUT; c.lineWidth = 6; c.stroke();
    c.strokeStyle = '#ffe66b'; c.lineWidth = 3.4; c.stroke();
  }
  c.restore();
}

// Trail particles. state: any persistent object (e.g. {}). Call once per frame in world space
// with s = {x, y, h, trail, face}. Emits while moving; draws and ages its own particles.
export function drawTrail(ctx, state, s) {
  const kind = s.trail;
  const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  const dt = clamp(now - (state.last || now), 0, 0.1);
  state.last = now;
  const ps = state.ps || (state.ps = []);
  const h = s.h || 100;
  if (kind && kind !== 'none') {
    const moved = state.px === undefined ? 0 : Math.hypot(s.x - state.px, s.y - state.py);
    state.acc = (state.acc || 0) + moved + dt * h * 0.15;
    const step = h * 0.18;
    while (state.acc > step && ps.length < 60) {
      state.acc -= step;
      ps.push({ x: s.x + (Math.random() - 0.5) * h * 0.3, y: s.y - h * (0.1 + Math.random() * 0.5), vx: (Math.random() - 0.5) * h * 0.3, vy: -h * (kind === 'fire' ? 0.5 : 0.2) * (0.5 + Math.random()), life: 0, max: 0.5 + Math.random() * 0.4, r: h * (0.05 + Math.random() * 0.05), a: Math.random() * PI });
    }
  }
  state.px = s.x; state.py = s.y;
  const type = kind && kind !== 'none' ? kind : state.kind;
  if (kind && kind !== 'none') state.kind = kind;
  ctx.save();
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    p.life += dt;
    if (p.life >= p.max) { ps.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    const u = p.life / p.max;
    ctx.globalAlpha = 1 - u;
    ctx.save(); ctx.translate(p.x, p.y);
    if (type === 'sparkle') {
      ctx.rotate(p.a + u * 3); const r = p.r * (1.3 - u * 0.5);
      ctx.fillStyle = ['#fff4a3', '#ffd93b', '#bfe8ff'][i % 3];
      ctx.beginPath();
      for (let j = 0; j < 8; j++) { const rr = j % 2 ? r * 0.35 : r; const a = (j / 8) * PI * 2; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
    } else if (type === 'hearts') {
      const r = p.r * 1.3 * (1 - u * 0.3);
      ctx.fillStyle = i % 2 ? '#ff5d8f' : '#ff9bb8';
      ctx.beginPath(); ctx.moveTo(0, r * 0.9);
      ctx.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.7, -r * 1.3, 0, -r * 0.4);
      ctx.bezierCurveTo(r * 0.7, -r * 1.3, r * 1.6, -r * 0.2, 0, r * 0.9); ctx.fill();
    } else if (type === 'fire') {
      const r = p.r * 1.4 * (1 - u * 0.7);
      ctx.fillStyle = u < 0.35 ? '#ffe14d' : u < 0.65 ? '#ff8a1f' : '#e63946';
      ctx.beginPath(); ctx.moveTo(0, -r * 1.6); ctx.quadraticCurveTo(r * 1.1, 0, 0, r); ctx.quadraticCurveTo(-r * 1.1, 0, 0, -r * 1.6); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

function pill(ctx, text, cx, bottom, px, bg, fg) {
  ctx.font = `700 ${px}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
  const w = ctx.measureText(text).width + px * 1.1;
  const h = px * 1.55;
  rrect(ctx, cx - w / 2, bottom - h, w, h, h / 2);
  ctx.fillStyle = bg; ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, bottom - h / 2 + px * 0.04);
  return h;
}

function speech(ctx, text, ax, ay, px) {
  ctx.font = `800 ${px}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
  const w = Math.max(px * 2, ctx.measureText(text).width + px * 1.3);
  const h = px * 1.8;
  const bx = ax - px * 0.1, by = ay - px * 0.7 - h;
  ctx.beginPath();
  ctx.moveTo(bx + h / 2, by);
  ctx.arcTo(bx + w, by, bx + w, by + h, h / 2);
  ctx.arcTo(bx + w, by + h, bx, by + h, h / 2);
  // tail on the bottom-left, pointing at the head
  ctx.lineTo(bx + h * 0.95, by + h);
  ctx.lineTo(ax, ay);
  ctx.lineTo(bx + h * 0.42, by + h);
  ctx.arcTo(bx, by + h, bx, by, h / 2);
  ctx.arcTo(bx, by, bx + w, by, h / 2);
  ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = Math.max(1, px * 0.12); ctx.lineJoin = 'round'; ctx.stroke();
  ctx.fillStyle = OUT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + w / 2, by + h / 2 + px * 0.05);
  return h;
}

export function drawNinja(ctx, s) {
  const h = s.h || 100;
  const k = h / 100;
  const x = s.x || 0, y = s.y || 0;
  ctx.save();
  try {
    if (s.ghost && typeof document !== 'undefined') {
      const m = ctx.getTransform();
      const sc = Math.hypot(m.a, m.b) || 1;
      const box = 200 * k;
      const px = Math.max(8, Math.ceil(box * sc));
      if (!off) { off = document.createElement('canvas'); offCtx = off.getContext('2d'); }
      if (px > offPx) { off.width = off.height = px; offPx = px; }
      offCtx.setTransform(1, 0, 0, 1, 0, 0);
      offCtx.clearRect(0, 0, offPx, offPx);
      offCtx.setTransform(px / box, 0, 0, px / box, 0, 0);
      offCtx.translate(100 * k, 145 * k);
      paint(offCtx, s, k, true);
      ctx.globalAlpha *= 0.45;
      ctx.drawImage(off, 0, 0, px, px, x - 100 * k, y - 145 * k, box, box);
    } else {
      ctx.translate(x, y);
      paint(ctx, s, k, !!s.ghost);
    }
  } finally {
    ctx.restore();
  }

  if (!s.name && !s.bubble) return;
  ctx.save();
  try {
    const topU = (s.kind === 'cat' || s.kind === 'bird') ? animalTop(s.kind, s.act || 'idle', s.t || 0) : 97 - headTopOf(s.act || 'idle', s.t || 0);
    const topY = y - topU * k;
    let tagTop = topY - 4;
    if (s.name) {
      const px = clamp(h * 0.11, 10, 15);
      const ph = pill(ctx, String(s.name), x, tagTop, px, 'rgba(30,26,60,0.78)', '#fff');
      tagTop -= ph + 2;
    }
    if (s.bubble) {
      const px = clamp(h * 0.14, 12, 22);
      speech(ctx, String(s.bubble), x + 17 * k, y - (topU - 9) * k - (s.name ? px * 1.5 : 0), px);
    }
  } finally {
    ctx.restore();
  }
}
