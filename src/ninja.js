// Room Ninja: procedural chibi ninja, pure canvas 2D paths.
// Local space: 100 units tall, feet at the origin, y up is negative, +x is forward.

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

function drawEyes(c, mode, open, sc, px, py, detail, ow) {
  const cy = -68;
  for (const x of [-3, 12]) {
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
    return { sx: side * SH, sy: SY, hx: side * SH + side * Math.sin(a) * len, hy: SY - Math.cos(PI - a) * 0 + Math.cos(a) * len, dir: side > 0 ? 1 : -1, l: 9.5 };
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
      armB = raise(-1, 145 + w, 18);
      armF = raise(1, 145 - w, 18);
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
      const shin = (kx, ky, a) => [kx + 12.5 * Math.sin(a), ky + 12.5 * Math.cos(a)];
      const kB = [11, -4.2], kF = [14, -3.7];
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
      armB = raise(-1, 152, 27 + w * 1.5);
      armF = raise(1, 152, 27 + w * 1.5);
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
  c.rotate(s.spin || 0);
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
    c.moveTo(-17, -38); c.lineTo(5, -13);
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
  c.restore(); // head

  // arms that are raised go over the head so they stay visible
  if (armB && raisedB) drawArm(armB, true);
  if (armF) drawArm(armF, false);

  c.restore(); // upper
  c.restore(); // global
  return headTop - (act === 'meditate' ? 0 : 0);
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
    const topU = 97 - headTopOf(s.act || 'idle', s.t || 0);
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
