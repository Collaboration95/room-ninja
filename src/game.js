// Room Ninja: game engine (physics, surfaces, camera fit, idle AI, particles, ghosts).
import { drawNinja, drawTrail } from './ninja.js';
import { entranceFrame, ENTRANCES, drawFx } from './entrance.js';
import { sfx } from './sfx.js';

const DT = 1 / 60;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function supportsCtxFilter() {
  try {
    const c = document.createElement('canvas').getContext('2d');
    c.filter = 'blur(2px)';
    return c.filter === 'blur(2px)';
  } catch (e) { return false; }
}

export function createGame(canvas, { image, surfaces, color, onEvent, seed, kind, hat, trail } = {}) {
  const ctx = canvas.getContext('2d');
  const hasFilter = supportsCtxFilter();
  const input = { left: false, right: false, jump: false };
  const keys = { left: false, right: false, jump: false, down: false };
  const opts = { showSurfaces: false, filter: 'none' };
  const emit = (name, data) => { try { onEvent && onEvent(name, data || {}); } catch (e) { console.error(e); } };

  // ---------- surfaces (normalised, with px fields filled by applyLayout) ----------
  const plats = [];
  const walls = [];
  const num = (v) => (typeof v === 'number' && isFinite(v));
  for (const s of (surfaces || [])) {
    if (!s || !num(s.x1) || !num(s.y1) || !num(s.x2) || !num(s.y2)) continue;
    const o = { label: String(s.label || ''), fh: num(s.figure_height) ? s.figure_height : null };
    if (s.kind === 'wall') {
      let [x1, y1, x2, y2] = [s.x1, s.y1, s.x2, s.y2];
      if (y1 > y2) { [x1, y1, x2, y2] = [x2, y2, x1, y1]; }
      if (y2 - y1 < 0.02) continue;
      Object.assign(o, { nx1: x1, ny1: y1, nx2: x2, ny2: y2 });
      walls.push(o);
    } else {
      let [x1, y1, x2, y2] = [s.x1, s.y1, s.x2, s.y2];
      if (x1 > x2) { [x1, y1, x2, y2] = [x2, y2, x1, y1]; }
      if (x2 - x1 < 0.02) continue;
      Object.assign(o, { nx1: x1, ny1: y1, nx2: x2, ny2: y2 });
      plats.push(o);
    }
  }
  const userPlats = plats.slice();
  const floor = { label: 'floor', floor: true, fh: null, nx1: 0, ny1: 0.97, nx2: 1, ny2: 0.97 };
  plats.push(floor);
  walls.push({ label: '', edge: true, nx1: 0, ny1: 0, nx2: 0, ny2: 1 });
  walls.push({ label: '', edge: true, nx1: 1, ny1: 0, nx2: 1, ny2: 1 });

  const ly = (p, x) => p.y1 + (p.y2 - p.y1) * ((x - p.x1) / ((p.x2 - p.x1) || 1));
  const wx = (w, y) => w.x1 + (w.x2 - w.x1) * ((y - w.y1) / ((w.y2 - w.y1) || 1));

  // ---------- layout ----------
  let W = 300, H = 200, dpr = 1, dw = 300, dh = 200, ox = 0, oy = 0;
  let cover = false, full = false, desk = false, camX = 0, camY = 0;
  const PAD_BOTTOM = 110; // touch controls area in portrait cover mode
  let fit = { a: 0, b: 30 }; // h = a*y + b
  let bgCanvas = null, photoCanvas = null;

  function fitH(y) {
    return clamp(fit.a * y + fit.b, 14, 130);
  }

  function computeFit() {
    const pts = userPlats.filter(p => p.fh != null).map(p => [(p.y1 + p.y2) / 2, clamp(p.fh * dh * 0.85, 14, 130)]);
    if (!pts.length) { fit = { a: 0, b: clamp(0.2 * dh * 0.85, 14, 130) }; return; }
    const n = pts.length;
    const my = pts.reduce((s, p) => s + p[0], 0) / n;
    const mh = pts.reduce((s, p) => s + p[1], 0) / n;
    let sxx = 0, sxy = 0;
    for (const [y, h] of pts) { sxx += (y - my) * (y - my); sxy += (y - my) * (h - mh); }
    if (n < 2 || sxx < 1e-4 * dh * dh) { fit = { a: 0, b: mh }; return; }
    const a = sxy / sxx;
    fit = { a, b: mh - a * my };
  }

  function applyLayout() {
    for (const p of plats) { p.x1 = p.nx1 * dw; p.y1 = p.ny1 * dh; p.x2 = p.nx2 * dw; p.y2 = p.ny2 * dh; }
    for (const w of walls) { w.x1 = w.nx1 * dw; w.y1 = w.ny1 * dh; w.x2 = w.nx2 * dw; w.y2 = w.ny2 * dh; }
    computeFit();
    for (const p of plats) {
      p.h = p.fh != null ? clamp(p.fh * dh * 0.85, 14, 130) : fitH((p.y1 + p.y2) / 2);
    }
  }

  function buildCaches() {
    const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height;
    // letterbox background: blurred, darkened copy (cover fit)
    if (desk && !full && !cover) {
      bgCanvas = document.createElement('canvas');
      bgCanvas.width = Math.max(1, Math.round(W * dpr)); bgCanvas.height = Math.max(1, Math.round(H * dpr));
      const g = bgCanvas.getContext('2d'); g.scale(dpr, dpr);
      const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.75);
      gr.addColorStop(0, '#fff6e9'); gr.addColorStop(0.55, '#f3dcc0'); gr.addColorStop(1, '#2b2742');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      buildPhoto(); return;
    }
    bgCanvas = document.createElement('canvas');
    bgCanvas.width = Math.max(1, Math.round(W * dpr));
    bgCanvas.height = Math.max(1, Math.round(H * dpr));
    const b = bgCanvas.getContext('2d');
    const cs = Math.max(W / iw, H / ih) * 1.15;
    const cw = iw * cs, ch = ih * cs;
    b.scale(dpr, dpr);
    if (hasFilter) {
      b.filter = 'blur(22px) brightness(.5) saturate(1.2)';
      b.drawImage(image, (W - cw) / 2, (H - ch) / 2, cw, ch);
      b.filter = 'none';
    } else {
      const t = document.createElement('canvas');
      t.width = 24; t.height = Math.max(8, Math.round(24 * H / W));
      const tc = t.getContext('2d');
      tc.drawImage(image, 0, 0, t.width, t.height);
      b.imageSmoothingEnabled = true;
      b.drawImage(t, (W - cw) / 2, (H - ch) / 2, cw, ch);
      b.fillStyle = 'rgba(0,0,0,.5)';
      b.fillRect(0, 0, W, H);
    }
    buildPhoto();
  }

  function buildPhoto() {
    photoCanvas = document.createElement('canvas');
    photoCanvas.width = Math.max(1, Math.round(dw * dpr));
    photoCanvas.height = Math.max(1, Math.round(dh * dpr));
    const c = photoCanvas.getContext('2d');
    const f = opts.filter;
    if (hasFilter) {
      if (f === 'comic') c.filter = 'contrast(1.3) saturate(1.5)';
      else if (f === 'night') c.filter = 'brightness(.55) saturate(.85)';
    }
    c.drawImage(image, 0, 0, photoCanvas.width, photoCanvas.height);
    c.filter = 'none';
    if (f === 'night') {
      c.globalCompositeOperation = hasFilter ? 'source-atop' : 'multiply';
      c.fillStyle = hasFilter ? 'rgba(30,60,170,.30)' : 'rgb(110,130,200)';
      c.fillRect(0, 0, photoCanvas.width, photoCanvas.height);
      c.globalCompositeOperation = 'source-over';
    } else if (f === 'comic' && !hasFilter) {
      c.globalCompositeOperation = 'overlay';
      c.fillStyle = 'rgba(255,170,120,.35)';
      c.fillRect(0, 0, photoCanvas.width, photoCanvas.height);
      c.globalCompositeOperation = 'source-over';
    }
  }

  // ---------- player ----------
  const P = {
    nx: 0.5, ny: 0.97, vx: 0, vy: 0, h: 30, face: 1,
    ground: floor, act: 'idle', spin: 0, squash: 0, bubble: '', speed: 0,
    takeoff: null, dropS: null,
  };
  let color_ = color || '#e63946', hat_ = hat || 'none', trail_ = trail || 'none';
  const trailState = {};
  let kind_ = (kind === 'cat' || kind === 'bird') ? kind : 'ninja', flapT = 0, gliding = false;
  const KINDS = {
    ninja: { jump: 10.5, air: 1, airV: 9, grav: 1, speed: 1, cling: true },
    cat: { jump: 11.3, air: 2, airV: 9.6, grav: 1, speed: 1.3, cling: false },
    bird: { jump: 8, air: 6, airV: 6.5, grav: 0.55, speed: 1, cling: false },
  };
  let coyote = 6, jb = 0, airLeft = 1, airFrames = 0, dropT = 0, dropY = 0;
  let spinT = -1, flipEnd = -10, wallChain = 0, wallCoy = 0, wallSide = 0, noCling = 0, climbT = 0;
  let clinging = false, prevJump = false, idle = 0, turnCd = 0, speedCd = 0, T = 0;
  const ai = { mode: null, t: 0, dur: 0, tx: 0, dir: 1, sat: false };
  const particles = [];

  function spawn() {
    let best = null, bs = -1e9;
    for (const p of userPlats) {
      const w = p.nx2 - p.nx1, mx = (p.nx1 + p.nx2) / 2, my = (p.ny1 + p.ny2) / 2;
      const d = Math.hypot(mx - 0.5, my - 0.5);
      const s = w - d * 0.8;
      if (s > bs) { bs = s; best = p; }
    }
    if (best) { P.ground = best; P.nx = (best.nx1 + best.nx2) / 2; P.ny = (best.ny1 + best.ny2) / 2; }
    else { P.ground = floor; P.nx = 0.5; P.ny = 0.97; }
    P.h = P.ground.h;
  }

  // ---------- entrance ----------
  let ent = null;
  function startEntrance() {
    ent = { t: 0, fx: false, n: 0 };
    keys.left = keys.right = keys.jump = keys.down = false;
  }
  function entStep() {
    ent.t += DT;
    const f = entranceFrame(kind_, ent.t, P.h);
    const k = kind_;
    if (k === 'ninja' && ent.n === 0 && f.alpha > 0.3) { ent.n = 1; sfx.play('flip'); }
    if (k === 'ninja' && ent.n === 1 && ent.t > 0.6) { ent.n = 2; sfx.play('flip'); }
    if (k === 'cat' && ent.n === 0 && f.alpha > 0.3) { ent.n = 1; sfx.play('meow'); }
    if (k === 'bird' && ent.t >= ent.n * 0.3 && ent.n < 3 && f.alpha > 0.3) { ent.n++; sfx.play('flap'); }
    if (f.fx && !ent.fx) { ent.fx = true; sfx.play('land'); if (f.fx === 'poof') sfx.play('snack', 0); }
    if (f.done && ent.t > ENTRANCES[k].dur + 0.9) ent = null;
    return f;
  }
  const entActive = () => ent && ent.t < ENTRANCES[kind_].dur;

  // ---------- snack run ----------
  const SNACKS = 6;
  function hashSeed(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  const seedStr = seed == null ? String(Math.random()) : String(seed);
  function makeRng() {
    let a = hashSeed(seedStr);
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  let snacks = [], collected = 0, started = false, cleared = false, runFrames = 0, runPoints = 0, celeb = 0;
  const shuffle = (arr, rnd) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  function snackPos(s) {
    const p = s.p, x = p.x1 + (p.x2 - p.x1) * s.u;
    return { x, y: ly(p, x) - s.mul * p.h, size: 0.55 * p.h };
  }
  function placeSnacks() {
    const rnd = makeRng();
    snacks = []; collected = 0;
    const base = userPlats.length ? userPlats : [floor];
    const ok = base.filter(p => (p.ny1 + p.ny2) / 2 - 0.0 > 0.08 && p.nx2 - p.nx1 >= 0.03);
    const pool = ok.length ? ok : [floor];
    const byY = pool.slice().sort((a, b) => (a.ny1 + a.ny2) - (b.ny1 + b.ny2));
    const high = shuffle(byY.slice(0, Math.max(1, Math.floor(byY.length / 2))), rnd);
    const order = [];
    for (const p of high.slice(0, 2)) order.push(p);
    for (const p of shuffle(pool.filter(p => !order.includes(p)), rnd)) order.push(p);
    let guard = 0;
    while (order.length < SNACKS && guard++ < 50) order.push(pool[Math.floor(rnd() * pool.length)]);
    for (let i = 0; i < SNACKS; i++) {
      const p = order[i % order.length];
      let u = 0.15 + rnd() * 0.7;
      for (let t = 0; t < 8; t++) {
        if (snacks.every(o => o.p !== p || Math.abs(o.u - u) > 0.25)) break;
        u = 0.1 + rnd() * 0.8;
      }
      let mul = 0.6 + rnd() * 0.6;
      const yAt = ly(p, p.x1 + (p.x2 - p.x1) * u);
      while (mul > 0.6 && yAt - mul * p.h - 0.3 * p.h < 0.08 * dh) mul -= 0.1;
      mul = Math.max(0.6, mul);
      const spx = P.nx * dw, spy = P.ny * dh, safe = P.h * 1.5;
      const far = (pp, uu, mm) => { const x = pp.x1 + (pp.x2 - pp.x1) * uu; return Math.hypot(x - spx, ly(pp, x) - mm * pp.h - spy) > safe; };
      let pp = p;
      for (let t = 0; t < 40 && !far(pp, u, mul); t++) { if (t % 4 === 3) pp = pool[Math.floor(rnd() * pool.length)]; u = 0.08 + rnd() * 0.84; }
      snacks.push({ p: pp, u, mul, got: false, ph: rnd() * TAU });
    }
  }
  function resetRun() {
    started = false; cleared = false; runFrames = 0; runPoints = 0; celeb = 0; collected = 0;
    particles.length = 0;
    placeSnacks();
  }
  function popSnack(sp) {
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * TAU, v = (0.8 + Math.random() * 1.8) * (sp.size / 16);
      particles.push({ type: 'pop', x: sp.x, y: sp.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.5, life: 28 + Math.random() * 12, max: 40, r: sp.size * (0.05 + Math.random() * 0.06), hue: Math.random() < 0.5 ? 45 : 340 });
    }
    particles.push({ type: 'text', text: '+100', x: sp.x, y: sp.y - sp.size * 0.4, vx: 0, vy: -0.9, life: 55, max: 55, r: Math.max(14, sp.size * 0.9) });
  }
  function celebrate() {
    celeb = 120;
  }
  function snackStep() {
    const px = P.nx * dw, py = P.ny * dh;
    for (const s of snacks) {
      if (s.got || !started) continue;
      const sp = snackPos(s), r = sp.size * 0.5;
      if (Math.abs(sp.x - px) < P.h * 0.28 + r && sp.y > py - P.h - r * 0.6 && sp.y < py + r * 0.4) {
        s.got = true; collected++;
        popSnack(sp);
        sfx.play('snack', collected - 1);
        emit('snack', { left: SNACKS - collected, total: SNACKS });
        trick('Yum!', 100);
        if (collected >= SNACKS && !cleared) {
          cleared = true; sfx.play('clear');
          emit('clear', { time_ms: Math.round(runFrames * 1000 / 60), points: runPoints });
          celebrate();
        }
      }
    }
    if (celeb > 0) {
      celeb--;
      for (let i = 0; i < 3; i++) {
        const x = clamp(-ox + Math.random() * W, 0, dw);
        particles.push({ type: 'confetti', x, y: -10 - Math.random() * 20, vx: (Math.random() - 0.5) * 1.2, vy: 1.8 + Math.random() * 2.2, life: 150, max: 150, r: 4 + Math.random() * 4, rot: Math.random() * TAU, hue: Math.floor(Math.random() * 360) });
      }
    }
  }

  function layout() {
    const par = canvas.parentElement;
    W = Math.max(1, (par && par.clientWidth) || window.innerWidth);
    H = Math.max(1, (par && par.clientHeight) || window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block';
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const iw = image.naturalWidth || image.width || 1, ih = image.naturalHeight || image.height || 1;
    cover = (iw / ih) > (W / H) * 1.05 && H > W;
    desk = !!(window.matchMedia && matchMedia('(pointer: fine)').matches) && W >= 800;
    full = desk && !cover && Math.abs((iw / ih) / (W / H) - 1) <= 0.25;
    if (full) {
      const sc = Math.max(W / iw, H / ih);
      dw = iw * sc; dh = ih * sc;
      camX = clamp(P.nx * dw - W / 2, 0, Math.max(0, dw - W)); camY = clamp(P.ny * dh - H * 0.6, 0, Math.max(0, dh - H));
      ox = -camX; oy = -camY;
    } else if (cover) {
      const sc = (H - PAD_BOTTOM) / ih;
      dw = iw * sc; dh = ih * sc; oy = 0; camX = clamp(P.nx * dw - W / 2, 0, Math.max(0, dw - W)); ox = -camX;
    } else {
      const sc = Math.min(W / iw, H / ih);
      const m = desk ? 0.94 : 1;
      dw = iw * sc * m; dh = ih * sc * m; ox = (W - dw) / 2; oy = (H - dh) / 2;
    }
    applyLayout();
    P.h = P.ground ? P.ground.h : fitH(P.ny * dh);
    particles.length = 0;
    buildCaches();
  }

  // ---------- particles ----------
  function dust(x, y, n, spread, size) {
    for (let i = 0; i < n; i++) {
      const s = (Math.random() - 0.5) * 2;
      particles.push({ type: 'dust', x: x + s * spread * 0.3, y, vx: s * spread * 0.08 + (Math.random() - 0.5) * 0.3, vy: -Math.random() * 0.6 - 0.1, life: 26 + Math.random() * 10, max: 36, r: size * (0.6 + Math.random() * 0.6) });
    }
  }

  // ---------- idle AI ----------
  function cancelAI() { ai.mode = null; ai.t = 0; P.bubble = ''; }
  function pickBehaviour(x) {
    const g = P.ground;
    const wide = (g.x2 - g.x1) > 1.2 * P.h;
    const opts_ = [['sit', wide ? 3 : 0], ['meditate', 1], ['look', 1], ['stretch', 1], ['wave', 1]];
    let tot = opts_.reduce((s, o) => s + o[1], 0), r = Math.random() * tot, pick = 'look';
    for (const [n, w] of opts_) { if ((r -= w) < 0) { pick = n; break; } }
    ai.t = 0; ai.sat = false;
    if (pick === 'sit') {
      const left = (x - g.x1) < (g.x2 - x);
      ai.dir = left ? -1 : 1;
      ai.tx = left ? g.x1 + 0.15 * P.h : g.x2 - 0.15 * P.h;
      ai.mode = 'walk';
      ai.dur = 5 + Math.random() * 30;
    } else {
      ai.mode = pick;
      ai.dur = 3 + Math.random() * 3;
      if (pick === 'meditate') P.bubble = 'om';
      else if (pick === 'look') P.bubble = '?';
      else P.bubble = '';
    }
  }

  // ---------- physics step ----------
  function trick(name, points) { if (name !== 'Yum!') sfx.play('trick'); runPoints += points; emit('trick', { name, points }); }

  function step() {
    T += DT;
    if (ent) {
      entStep(); prevJump = keys.jump || input.jump;
      for (let i = particles.length - 1; i >= 0; i--) { const q = particles[i]; q.x += q.vx; q.y += q.vy; if (--q.life <= 0) particles.splice(i, 1); }
      if (entActive()) return;
    }
    let x = P.nx * dw, y = P.ny * dh, vx = P.vx, vy = P.vy;
    const k = P.h / 30, hw = P.h * 0.2, K = KINDS[kind_], maxV = 4.2 * k * K.speed, grav = 0.42 * k * K.grav;

    const left = keys.left || input.left, right = keys.right || input.right;
    const jumpHeld = keys.jump || input.jump, down = keys.down;
    const dir = (right ? 1 : 0) - (left ? 1 : 0);
    const pressed = jumpHeld && !prevJump; prevJump = jumpHeld;
    if (dir || jumpHeld || down) { idle = 0; if (ai.mode) cancelAI(); if (!started) started = true; }
    if (started && !cleared) runFrames++;
    if (pressed) jb = 6;
    if (dropT > 0) dropT--; if (noCling > 0) noCling--; if (turnCd > 0) turnCd--; if (speedCd > 0) speedCd--;

    // drop through platform
    if (P.ground && down && !P.ground.floor) {
      P.dropS = P.ground; dropT = 14; P.takeoff = P.ground; dropY = y;
      P.ground = null; y += 3; vy = 1.2 * k; coyote = 0; airFrames = 0;
    }

    const aiWalk = ai.mode === 'walk';

    // ---- grounded movement ----
    if (P.ground) {
      const g = P.ground;
      coyote = 6; airLeft = K.air; airFrames = 0;
      if (aiWalk) {
        vx = ai.dir * 0.45 * maxV; P.face = ai.dir;
      } else if (dir) {
        if (dir * vx < 0) {
          if (Math.abs(vx) > 1.5 * k && turnCd === 0) { dust(x, y, 3, P.h * 0.5, P.h * 0.1); turnCd = 10; }
          vx += dir * 0.9 * k * 2;
        } else vx += dir * 0.9 * k;
        P.face = dir;
      } else {
        vx *= 0.78; if (Math.abs(vx) < 0.05 * k) vx = 0;
      }
      vx = clamp(vx, -maxV, maxV);
      x += vx;
      if (x < hw) { x = hw; vx = 0; } else if (x > dw - hw) { x = dw - hw; vx = 0; }
      if (aiWalk && (ai.dir > 0 ? x >= ai.tx : x <= ai.tx)) {
        x = ai.dir > 0 ? Math.min(x, ai.tx) : Math.max(x, ai.tx);
        vx = 0; ai.mode = 'sit'; ai.t = 0; P.face = ai.dir; sfx.play('sit'); emit('sit', {});
      }
      if (x < g.x1 - 1 || x > g.x2 + 1) {
        P.takeoff = g; dropY = y; P.ground = null; vy = 0; if (ai.mode) cancelAI();
      } else { y = ly(g, x); vy = 0; }
    }

    // ---- wall detection (air) ----
    let wall = null;
    if (!P.ground) {
      if (K.cling !== undefined && noCling === 0 && !down && (vy >= -2 * k || clinging)) {
        const by = y - P.h * 0.45;
        for (const w of walls) {
          if (by < w.y1 || by > w.y2) continue;
          const wxx = wx(w, by), d = wxx - x;
          if (Math.abs(d) > hw + 4) continue;
          const side = Math.abs(d) < 1 ? dir : (d > 0 ? 1 : -1);
          if (dir !== 0 && dir === side) { wall = { side, x: wxx }; break; }
        }
      }
      if (wall && kind_ === 'cat') {
        vx = -wall.side * 4.5 * k; vy = Math.min(vy, -4 * k); P.face = -wall.side; noCling = 10; wall = null;
        emit('bounce', {});
      } else if (wall && !K.cling) wall = null;
      if (wall) { wallCoy = 6; wallSide = wall.side; } else if (wallCoy > 0) wallCoy--;
    }
    clinging = !!wall;

    // ---- jumping ----
    if (jb > 0 && coyote > 0) {
      if (P.ground) { P.takeoff = P.ground; dropY = y; }
      vy = -K.jump * k; P.ground = null; coyote = 0; jb = 0; airLeft = K.air; airFrames = 0; clinging = false; wall = null;
      dust(x, y, 3, P.h * 0.4, P.h * 0.08);
      sfx.play(kind_ === 'bird' ? 'flap' : 'jump');
    } else if (pressed && !P.ground) {
      if (wall || wallCoy > 0) {
        const s = wall ? wall.side : wallSide;
        vx = -s * 5 * k; vy = -9.5 * k; P.face = -s; noCling = 10; wallCoy = 0; airLeft = K.air; clinging = false; wall = null; jb = 0;
        wallChain++; climbT = 0;
        sfx.play('walljump');
        emit('walljump', { chain: wallChain });
        if (wallChain >= 2) trick('Wall Hop x' + wallChain, 30 * wallChain);
      } else if (airLeft > 0) {
        airLeft--; vy = -K.airV * k; jb = 0;
        if (kind_ === 'bird') { flapT = 14; sfx.play('flap'); emit('flap', {}); }
        else { spinT = 0; sfx.play(kind_ === 'cat' && airLeft === 0 ? 'meow' : 'flip'); emit('flip', {}); }
      }
    }

    // ---- air movement ----
    if (!P.ground) {
      coyote = Math.max(0, coyote - 1); airFrames++;
      if (wall) {
        x = wall.x - wall.side * hw; vx = 0; P.face = wall.side;
        climbT++;
        vy = climbT > 18 ? -1.3 * k : 0.9 * k;
      } else {
        climbT = 0;
        if (dir) {
          P.face = dir;
          if (Math.abs(vx) < maxV || dir * vx < 0) vx += dir * 0.55 * k;
        } else vx *= 0.985;
        if (Math.abs(vx) > maxV) vx *= 0.97;
        vy = Math.min(vy + grav, 14 * k);
        gliding = kind_ === 'bird' && jumpHeld && vy > 0.6 * k && flapT <= 0;
        if (kind_ === 'bird' && jumpHeld && vy > 0.7 * k) { vy = 0.7 * k; gliding = true; }
      }
      const prevY = y;
      x += vx; y += vy;
      if (x < hw) { x = hw; vx = kind_ === 'cat' && vx < -2 * k ? 4 * k : Math.max(vx, 0); } else if (x > dw - hw) { x = dw - hw; vx = kind_ === 'cat' && vx > 2 * k ? -4 * k : Math.min(vx, 0); }
      if (y < P.h) { y = P.h; if (vy < 0) vy = 0; }
      // landing
      if (vy >= 0) {
        let hit = null, hy = 1e9;
        for (const p of plats) {
          if (p === P.dropS && dropT > 0) continue;
          if (x < p.x1 - 1 || x > p.x2 + 1) continue;
          const l = ly(p, clamp(x, p.x1, p.x2));
          if (prevY <= l + 3 && y >= l && l < hy) { hit = p; hy = l; }
        }
        if (hit) {
          const impact = vy;
          P.ground = hit; y = hy; vy = 0;
          if (airFrames > 6) {
            if (impact > 3 * k) sfx.play('land');
            P.squash = clamp(impact / (10 * k), 0.25, 1);
            dust(x, y, 6, P.h * 0.6, P.h * 0.12);
            emit('land', { surface: hit.label });
            if (P.takeoff && P.takeoff !== hit) trick('Table Hop', 50);
            if (y - dropY > 3 * P.h) trick('Big Drop', 40);
            if (spinT >= 0 || T - flipEnd < 0.2) trick('Flip Landing', 20);
          }
          spinT = -1; P.spin = 0; wallChain = 0; climbT = 0;
          P.dropS = null; dropT = 0;
        }
      }
    }

    // ---- spin ----
    if (spinT >= 0) {
      spinT += DT;
      if (spinT >= 0.45) { spinT = -1; P.spin = 0; flipEnd = T; }
      else P.spin = TAU * (spinT / 0.45); // positive magnitude; drawNinja applies direction from face
    }

    // ---- idle AI ----
    if (P.ground && !(dir || jumpHeld || down)) {
      idle++;
      if (!ai.mode && idle >= 120) pickBehaviour(x);
      if (ai.mode && ai.mode !== 'walk') {
        ai.t += DT;
        if (ai.mode === 'sit' && ai.t > 20) P.bubble = 'zzz';
        if (ai.t >= ai.dur) { cancelAI(); if (idle >= 120) pickBehaviour(x); }
      }
    } else if (!P.ground) idle = 0;

    // ---- scale smoothing ----
    const target = P.ground ? P.ground.h : fitH(y);
    P.h += (target - P.h) * 0.12;

    // ---- act ----
    let act;
    if (P.ground) {
      if (ai.mode && ai.mode !== 'walk') act = ai.mode;
      else if (Math.abs(vx) > 0.3 * k) act = 'run';
      else act = 'idle';
    } else if (clinging) act = 'wall';
    else if (kind_ === 'bird' && (flapT > 0 || gliding)) act = 'fly';
    else act = vy < 0 ? 'jump' : 'fall';
    if (flapT > 0) flapT--;
    if (celeb > 0 && P.ground) act = celeb > 60 ? 'stretch' : 'wave';
    P.act = act;
    P.speed = clamp(Math.abs(vx) / maxV, 0, 1);
    P.squash *= 0.88; if (P.squash < 0.01) P.squash = 0;
    if (!ai.mode) P.bubble = P.bubble && ['om', '?', 'zzz'].includes(P.bubble) ? '' : P.bubble;

    // speed lines
    if (Math.abs(vx) > 0.8 * maxV && speedCd === 0) {
      const f = Math.sign(vx);
      particles.push({ type: 'line', x: x - f * hw * 1.5, y: y - P.h * (0.2 + Math.random() * 0.6), vx: -f * 0.8, vy: 0, life: 10, max: 10, r: P.h * 0.5 * f });
      speedCd = 3;
    }

    // particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i]; q.x += q.vx; q.y += q.vy; if (q.type === 'dust') q.vy *= 0.96; else if (q.type === 'pop') q.vy += 0.05; else if (q.type === 'confetti') { q.rot += 0.15; q.x += Math.sin(q.rot * 0.7) * 0.5; }
      if (--q.life <= 0) particles.splice(i, 1);
    }

    P.nx = x / dw; P.ny = y / dh; P.vx = vx; P.vy = vy;
    snackStep();
    if (full) {
      const tx = clamp(x + P.face * P.h * 1.1 - W / 2, 0, Math.max(0, dw - W));
      const ty = clamp(y - H * 0.6, 0, Math.max(0, dh - H));
      camX += (tx - camX) * 0.1; camY += (ty - camY) * 0.1; ox = -camX; oy = -camY;
    } else if (cover) {
      const tgt = clamp(x + P.face * P.h * 1.1 - W / 2, 0, Math.max(0, dw - W));
      camX += (tgt - camX) * 0.1; ox = -camX;
    }
  }

  // ---------- ghosts ----------
  const ghosts = new Map();
  function setGhosts(list) {
    const seen = new Set();
    for (const g of (list || [])) {
      if (!g || g.id == null || !num(g.x) || !num(g.y)) continue;
      seen.add(g.id);
      let o = ghosts.get(g.id);
      if (!o) { o = { x: g.x, y: g.y, ts: {} }; ghosts.set(g.id, o); }
      Object.assign(o, { tx: g.x, ty: g.y, act: g.act || 'idle', face: g.face || 1, spin: g.spin || 0, color: g.color, name: g.name, kind: g.kind || 'ninja', hat: g.hat || 'none', trail: g.trail || 'none' });
    }
    for (const id of [...ghosts.keys()]) if (!seen.has(id)) ghosts.delete(id);
  }

  // ---------- render ----------
  function surfaceBelow(x, y) {
    if (P.ground) return ly(P.ground, clamp(x, P.ground.x1, P.ground.x2));
    let best = null;
    for (const p of plats) {
      if (x < p.x1 || x > p.x2) continue;
      const l = ly(p, x);
      if (l >= y - 2 && (best === null || l < best)) best = l;
    }
    return best;
  }

  function drawSurfaces() {
    ctx.save();
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    for (const p of userPlats) {
      ctx.setLineDash([7, 5]); ctx.strokeStyle = '#ffe14d';
      ctx.beginPath(); ctx.moveTo(ox + p.x1, oy + p.y1); ctx.lineTo(ox + p.x2, oy + p.y2); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = '#ffe14d'; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 3;
      ctx.fillText(p.label, ox + p.x1 + 2, oy + p.y1 - 3);
      ctx.shadowBlur = 0;
    }
    for (const w of walls) {
      if (w.edge) continue;
      ctx.setLineDash([7, 5]); ctx.strokeStyle = '#4de1ff';
      ctx.beginPath(); ctx.moveTo(ox + w.x1, oy + w.y1); ctx.lineTo(ox + w.x2, oy + w.y2); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = '#4de1ff'; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 3;
      ctx.fillText(w.label, ox + w.x1 + 4, oy + w.y1 + 11);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function drawShadow(x, y, h, groundY) {
    if (groundY == null) return;
    const dist = Math.max(0, groundY - y);
    const f = 1 - Math.min(0.7, dist / (h * 6));
    const rx = h * 0.32 * f;
    ctx.save();
    ctx.globalAlpha = 0.32 * f;
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(ox + x, oy + groundY, rx, rx * 0.28, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawDumpling(cx, cy, w, t, i, got) {
    const h = w * 0.82;
    // glow
    const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 1.1);
    gr.addColorStop(0, 'rgba(255,240,170,.75)'); gr.addColorStop(0.5, 'rgba(255,220,120,.28)'); gr.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.fillRect(cx - w * 1.2, cy - w * 1.2, w * 2.4, w * 2.4); ctx.restore();
    ctx.save(); ctx.translate(cx, cy);
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = w * 0.12; ctx.shadowOffsetY = w * 0.05;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, h * 0.28);
    ctx.bezierCurveTo(-w * 0.62, -h * 0.05, -w * 0.3, -h * 0.5, 0, -h * 0.5);
    ctx.bezierCurveTo(w * 0.3, -h * 0.5, w * 0.62, -h * 0.05, w * 0.5, h * 0.28);
    ctx.bezierCurveTo(w * 0.45, h * 0.5, -w * 0.45, h * 0.5, -w * 0.5, h * 0.28);
    ctx.closePath();
    ctx.fillStyle = '#fff8ea'; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1.5, w * 0.06); ctx.strokeStyle = '#e0b97a'; ctx.stroke();
    // pleats
    ctx.lineWidth = Math.max(1, w * 0.045); ctx.lineCap = 'round'; ctx.strokeStyle = '#d9b27a';
    for (let k = -2; k <= 2; k++) {
      const x0 = k * w * 0.13, y0 = -h * 0.5 + Math.abs(k) * h * 0.035;
      ctx.beginPath(); ctx.moveTo(x0, y0 + 1); ctx.quadraticCurveTo(x0 + k * w * 0.03, y0 + h * 0.13, x0 + k * w * 0.07, y0 + h * 0.2); ctx.stroke();
    }
    // face
    ctx.fillStyle = '#3a2a22';
    ctx.beginPath(); ctx.arc(-w * 0.17, h * 0.1, w * 0.05, 0, TAU); ctx.arc(w * 0.17, h * 0.1, w * 0.05, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,140,.55)';
    ctx.beginPath(); ctx.ellipse(-w * 0.3, h * 0.2, w * 0.08, w * 0.05, 0, 0, TAU); ctx.ellipse(w * 0.3, h * 0.2, w * 0.08, w * 0.05, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#3a2a22'; ctx.lineWidth = Math.max(1, w * 0.03);
    ctx.beginPath(); ctx.arc(0, h * 0.14, w * 0.06, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.restore();
    // sparkle (occasional)
    const sp = Math.sin(t * 1.7 + i * 2.1);
    if (sp > 0.8) {
      const a = (sp - 0.8) / 0.2, sx = cx + w * 0.45, sy = cy - h * 0.5, r = w * 0.28 * a;
      ctx.save(); ctx.fillStyle = '#fff'; ctx.shadowColor = '#ffe680'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(sx, sy - r); ctx.quadraticCurveTo(sx, sy, sx + r, sy); ctx.quadraticCurveTo(sx, sy, sx, sy + r); ctx.quadraticCurveTo(sx, sy, sx - r, sy); ctx.quadraticCurveTo(sx, sy, sx, sy - r); ctx.fill(); ctx.restore();
    }
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (bgCanvas) ctx.drawImage(bgCanvas, 0, 0, W, H);
    if (photoCanvas) {
      if (desk && !full && !cover) { ctx.save(); ctx.shadowColor = '#1d1b2f'; ctx.shadowOffsetX = ctx.shadowOffsetY = 8; ctx.fillStyle = '#1d1b2f'; ctx.fillRect(ox - 4, oy - 4, dw + 8, dh + 8); ctx.restore(); }
      ctx.drawImage(photoCanvas, ox, oy, dw, dh);
      if (desk && !full && !cover) { ctx.lineWidth = 4; ctx.strokeStyle = '#1d1b2f'; ctx.strokeRect(ox - 2, oy - 2, dw + 4, dh + 4); }
    }
    if (opts.showSurfaces) drawSurfaces();

    const px = P.nx * dw, py = P.ny * dh;

    // ghosts
    for (const g of ghosts.values()) {
      g.x += (g.tx - g.x) * 0.25; g.y += (g.ty - g.y) * 0.25;
      const gy = g.y * dh;
      const gh = fitH(gy);
      drawTrail(ctx, g.ts, { x: ox + g.x * dw, y: oy + gy, h: gh, trail: g.trail });
      drawNinja(ctx, { hat: g.hat, x: ox + g.x * dw, y: oy + gy, h: gh, face: g.face, act: g.act, t: T, speed: g.act === 'run' ? 0.6 : 0, spin: g.spin, squash: 0, color: g.color, kind: g.kind, ghost: true, name: g.name });
    }

    // shadow
    drawShadow(px, py, P.h, surfaceBelow(px, py));

    // night glow keeps the ninja bright
    if (opts.filter === 'night') {
      const cx = ox + px, cy = oy + py - P.h * 0.5, r = P.h * 3.2;
      const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      gr.addColorStop(0, 'rgba(255,225,160,.38)'); gr.addColorStop(1, 'rgba(255,225,160,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2); ctx.restore();
    }

    // snacks
    for (let i = 0; i < snacks.length; i++) {
      const s = snacks[i]; if (s.got) continue;
      const sp = snackPos(s);
      drawDumpling(ox + sp.x, oy + sp.y + Math.sin(T * 2.4 + s.ph) * sp.size * 0.07, sp.size, T, i);
    }

    // particles
    for (const q of particles) {
      const a = clamp(q.life / q.max, 0, 1);
      if (q.type === 'pop') {
        ctx.fillStyle = `hsla(${q.hue},95%,65%,${a})`;
        ctx.beginPath(); ctx.arc(ox + q.x, oy + q.y, q.r * (0.5 + a * 0.7), 0, TAU); ctx.fill();
      } else if (q.type === 'confetti') {
        ctx.save(); ctx.translate(ox + q.x, oy + q.y); ctx.rotate(q.rot); ctx.fillStyle = `hsla(${q.hue},90%,60%,${Math.min(1, a * 3)})`;
        ctx.fillRect(-q.r / 2, -q.r / 4, q.r, q.r / 2); ctx.restore();
      } else if (q.type === 'text') {
        ctx.save(); ctx.globalAlpha = Math.min(1, a * 2); ctx.font = `800 ${q.r}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = q.r * 0.2; ctx.strokeStyle = 'rgba(80,40,0,.85)'; ctx.lineJoin = 'round'; ctx.strokeText(q.text, ox + q.x, oy + q.y);
        ctx.fillStyle = '#ffe14d'; ctx.fillText(q.text, ox + q.x, oy + q.y); ctx.restore();
      } else if (q.type === 'dust') {
        ctx.fillStyle = `rgba(255,255,255,${0.55 * a})`;
        ctx.beginPath(); ctx.arc(ox + q.x, oy + q.y, q.r * (1.6 - a * 0.6), 0, TAU); ctx.fill();
      } else {
        ctx.strokeStyle = `rgba(255,255,255,${0.6 * a})`; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(ox + q.x, oy + q.y); ctx.lineTo(ox + q.x + q.r, oy + q.y); ctx.stroke();
      }
    }

    const base = { x: ox + px, y: oy + py, h: P.h, face: P.face, act: P.act, t: T, speed: P.speed, spin: P.spin, squash: P.squash, color: color_, kind: kind_, hat: hat_, bubble: P.bubble || undefined };
    if (ent) {
      const f = entranceFrame(kind_, ent.t, P.h);
      const ex = base.x + f.dx * P.face, ey = base.y + f.dy;
      drawTrail(ctx, trailState, { x: ex, y: ey, h: P.h, trail: trail_ });
      ctx.save();
      ctx.globalAlpha = clamp(f.alpha, 0, 1);
      if (f.spin) { const cx = ex, cy = ey - P.h / 2; ctx.translate(cx, cy); ctx.rotate(f.spin * P.face); ctx.translate(-cx, -cy); }
      drawNinja(ctx, { ...base, x: ex, y: ey, act: f.act, squash: f.squash, spin: 0, bubble: undefined });
      ctx.restore();
      if (f.fx) drawFx(ctx, f.fx, base.x, base.y, P.h, f.fxT);
      if (ent.t < 1.2) {
        const a = clamp(Math.min(ent.t / 0.15, (1.2 - ent.t) / 0.3), 0, 1), fs = clamp(P.h * 0.32, 13, 24);
        ctx.save(); ctx.globalAlpha = a; ctx.font = `700 ${fs}px Fredoka, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const lx = clamp(base.x, W * 0.28, W * 0.72), ly_ = Math.max(fs, base.y - P.h * 1.35 - ent.t * 6);
        ctx.lineJoin = 'round'; ctx.lineWidth = fs * 0.28; ctx.strokeStyle = '#1d1b2f'; ctx.strokeText(ENTRANCES[kind_].name + '!', lx, ly_);
        ctx.fillStyle = '#ffe14d'; ctx.fillText(ENTRANCES[kind_].name + '!', lx, ly_); ctx.restore();
      }
    } else {
      drawTrail(ctx, trailState, { x: base.x, y: base.y, h: P.h, trail: trail_ });
      drawNinja(ctx, base);
    }
  }

  // ---------- input ----------
  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'down', KeyS: 'down',
  };
  function onKey(e, v) {
    const k = KEYMAP[e.code];
    if (!k) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (document.querySelector('.rnp')) return;
    keys[k] = v; e.preventDefault();
  }
  const kd = (e) => onKey(e, true), ku = (e) => onKey(e, false);
  const onBlur = () => { keys.left = keys.right = keys.jump = keys.down = false; };
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  window.addEventListener('blur', onBlur);

  // ---------- loop ----------
  let raf = 0, last = 0, acc = 0, alive = true;
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (!last) last = now;
    acc += Math.min(0.1, (now - last) / 1000); last = now;
    let n = 0;
    while (acc >= DT && n++ < 6) { step(); acc -= DT; }
    render();
  }

  const ro = new ResizeObserver(() => { if (alive) { layout(); render(); } });
  layout();
  spawn();
  placeSnacks();
  startEntrance();
  ro.observe(canvas.parentElement || document.body);
  raf = requestAnimationFrame(frame);

  const getP = () => ({ x: P.nx, y: P.ny, act: P.act, face: P.face, spin: P.spin, h: P.h, ground: P.ground && P.ground.label });
  return {
    input,
    sfx,
    setGhosts,
    getRun() { return { collected, total: SNACKS, time_ms: Math.round(runFrames * 1000 / 60), running: started && !cleared, cleared }; },
    restart() {
      spawn(); P.vx = 0; P.vy = 0; P.spin = 0; P.squash = 0; P.bubble = ''; P.face = 1; spinT = -1; clinging = false; idle = 0; cancelAI();
      P.h = P.ground.h; resetRun(); startEntrance();
    },
    _snacks() { return snacks.map(s => { const p = snackPos(s); return { x: p.x / dw, y: p.y / dh, got: s.got }; }); },
    _warp(nx, ny) { P.nx = nx; P.ny = ny; P.ground = null; P.vx = 0; P.vy = 0; },
    getPlayer() {
      return { x: P.nx, y: P.ny, act: P.act, face: P.face, spin: P.spin, color: color_, kind: kind_, hat: hat_, trail: trail_ };
    },
    setCharacter(k) { if (KINDS[k]) { kind_ = k; airLeft = KINDS[k].air; flapT = 0; spinT = -1; P.spin = 0; startEntrance(); } },
    setLook(l = {}) {
      if (l.kind && KINDS[l.kind]) { kind_ = l.kind; airLeft = KINDS[kind_].air; flapT = 0; spinT = -1; P.spin = 0; }
      if (typeof l.color === 'string') color_ = l.color;
      if (typeof l.hat === 'string') hat_ = l.hat;
      if (typeof l.trail === 'string') trail_ = l.trail;
      for (const k in trailState) delete trailState[k];
      startEntrance();
    },
    replayEntrance() { startEntrance(); },
    setColor(c) { if (typeof c === 'string') color_ = c; },
    setOptions(o = {}) {
      if (typeof o.showSurfaces === 'boolean') opts.showSurfaces = o.showSurfaces;
      if (o.filter && o.filter !== opts.filter) { opts.filter = o.filter; buildPhoto(); }
    },
    _step(n = 1) { for (let i = 0; i < n; i++) step(); render(); return { ...getP() }; },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', onBlur);
    },
  };
}
