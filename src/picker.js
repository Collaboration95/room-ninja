// ROLODEX character picker: 3D carousel of character cards + customize strip.
// openPicker({current:{kind,color,hat,trail}, clears, onChange(sel), onClose}) -> {close()}
import { drawNinja, drawTrail, CHARACTERS, PALETTE, HATS, TRAILS } from './ninja.js';
import { ENTRANCES, entranceFrame, drawFx } from './entrance.js';

const STATS = {
  ninja: [['Climb', 5, '#e63946'], ['Jump', 3, '#ffbe0b'], ['Fly', 0, '#3a86ff']],
  cat: [['Jump', 5, '#ffbe0b'], ['Speed', 4, '#06d6a0'], ['Climb', 1, '#e63946']],
  bird: [['Fly', 5, '#3a86ff'], ['Jump', 2, '#ffbe0b'], ['Climb', 0, '#e63946']],
};
const NAMES = { ninja: 'Ninja', cat: 'Neko', bird: 'Birb' };
const IDLE_HOLD = 1.8; // seconds of idle between entrance loops

const CSS = `
.rnp{position:fixed;inset:0;z-index:9000;background:#fff6e9;color:#1d1b2f;font-family:'Fredoka',system-ui,sans-serif;font-weight:600;display:flex;flex-direction:column;align-items:center;padding:max(10px,env(safe-area-inset-top)) 12px max(10px,env(safe-area-inset-bottom));box-sizing:border-box;overflow:hidden;user-select:none;-webkit-user-select:none;animation:rnpIn .25s ease-out}
.rnp *{box-sizing:border-box}
@keyframes rnpIn{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:none}}
.rnp-top{width:100%;max-width:720px;display:flex;align-items:center;justify-content:space-between;flex:none}
.rnp-title{font-size:26px;font-weight:700;letter-spacing:.2px;transform:rotate(-1.5deg)}
.rnp-x{width:42px;height:42px;border-radius:12px;border:3px solid #1d1b2f;background:#fff;box-shadow:0 4px 0 #1d1b2f;font:700 20px 'Fredoka',sans-serif;color:#1d1b2f;cursor:pointer}
.rnp-x:active{transform:translateY(3px);box-shadow:0 1px 0 #1d1b2f}
.rnp-stage{position:relative;flex:1 1 0;min-height:250px;max-height:470px;width:100%;max-width:720px;perspective:1000px;touch-action:pan-y;cursor:grab;margin-top:4px}
.rnp-stage.drag{cursor:grabbing}
.rnp-ring{position:absolute;inset:0;transform-style:preserve-3d}
.rnp-card{position:absolute;left:50%;top:50%;width:var(--cw);height:min(calc(100% - 14px),400px);margin-left:calc(var(--cw)/-2);transform-style:preserve-3d;will-change:transform;background:#fffdf7;border:3px solid #1d1b2f;border-radius:22px;box-shadow:0 4px 0 #1d1b2f;display:flex;flex-direction:column;padding:8px 10px 10px;backface-visibility:hidden;-webkit-backface-visibility:hidden}
.rnp-card.sel{background:#fff;box-shadow:0 4px 0 #1d1b2f,0 0 0 5px #ffd93b}
.rnp-cv{flex:1 1 0;min-height:0;width:100%;border-radius:14px;background:radial-gradient(circle at 50% 85%,#ffe9b8,#ffd3c9 70%);border:2px solid #1d1b2f;display:block}
.rnp-cv.pop{animation:rnpPop .45s cubic-bezier(.3,1.8,.5,1)}
@keyframes rnpPop{0%{transform:scale(1)}30%{transform:scale(1.07) rotate(-1.5deg)}60%{transform:scale(.97) rotate(1deg)}100%{transform:none}}
.rnp-nm{font-size:24px;font-weight:700;margin-top:6px;line-height:1.1;text-align:center}
.rnp-mv{align-self:center;margin:3px 0 6px;padding:2px 10px;border:2px solid #1d1b2f;border-radius:99px;background:#ffd93b;font-size:12.5px;white-space:nowrap}
.rnp-st{display:grid;grid-template-columns:44px 1fr;gap:3px 6px;align-items:center;font-size:12.5px}
.rnp-bar{display:flex;gap:2px;height:11px}
.rnp-bar i{flex:1;border:2px solid #1d1b2f;border-radius:4px;background:#ece3d3}
.rnp-bar i.on{background:var(--c)}
.rnp-arrow{position:absolute;top:50%;z-index:30;width:40px;height:40px;margin-top:-20px;border-radius:50%;border:3px solid #1d1b2f;background:#fff;box-shadow:0 4px 0 #1d1b2f;font:700 18px 'Fredoka';color:#1d1b2f;cursor:pointer;display:none}
.rnp-arrow:active{transform:translateY(3px);box-shadow:0 1px 0 #1d1b2f}
@media (hover:hover) and (min-width:700px){.rnp-arrow{display:block}}
.rnp-dots{display:flex;gap:7px;margin:2px 0 4px;flex:none}
.rnp-dots i{width:11px;height:11px;border-radius:50%;border:2px solid #1d1b2f;background:#fff;transition:.2s}
.rnp-dots i.on{background:#e63946;transform:scale(1.25)}
.rnp-cust{width:100%;max-width:560px;flex:none;display:flex;flex-direction:column;gap:7px;background:#fff;border:3px solid #1d1b2f;border-radius:18px;box-shadow:0 4px 0 #1d1b2f;padding:9px 10px}
.rnp-row{display:flex;align-items:center;gap:6px}
.rnp-lbl{flex:none;width:48px;font-size:12px;opacity:.75}
.rnp-chips{display:flex;gap:6px;overflow-x:auto;padding:8px 6px 6px;scrollbar-width:none;flex:1;-webkit-overflow-scrolling:touch}
.rnp-chips::-webkit-scrollbar{display:none}
.rnp-sw{flex:none;width:34px;height:34px;border-radius:50%;border:3px solid #1d1b2f;box-shadow:0 3px 0 #1d1b2f;cursor:pointer;padding:0}
.rnp-sw.on{outline:3px solid #ffd93b;outline-offset:1px;transform:translateY(-2px) scale(1.08)}
.rnp-chip{flex:none;min-width:58px;padding:3px 8px 4px;border:3px solid #1d1b2f;border-radius:12px;background:#fff6e9;box-shadow:0 3px 0 #1d1b2f;font:600 11px 'Fredoka',sans-serif;color:#1d1b2f;cursor:pointer;line-height:1.15;text-align:center;position:relative}
.rnp-chip b{display:block;font-size:20px;line-height:1.1;font-weight:400}
.rnp-chip.on{background:#ffd93b}
.rnp-chip:active{transform:translateY(2px);box-shadow:0 1px 0 #1d1b2f}
.rnp-chip.lock{background:#e6e0d6;color:#777;box-shadow:0 3px 0 #9d968a;border-color:#8a8478}
.rnp-chip.lock b{filter:grayscale(1);opacity:.45}
.rnp-chip.lock::after{content:'🔒';position:absolute;top:-7px;right:-5px;font-size:13px}
.rnp-chip.shake{animation:rnpShake .4s}
@keyframes rnpShake{25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
.rnp-prog{font-size:13px;text-align:center;padding-top:1px}
.rnp-go{flex:none;margin-top:10px;width:100%;max-width:560px;padding:12px;border-radius:18px;border:3px solid #1d1b2f;background:#e63946;color:#fff;font:700 26px 'Fredoka',sans-serif;letter-spacing:.3px;box-shadow:0 5px 0 #1d1b2f;cursor:pointer;text-shadow:0 2px 0 rgba(29,27,47,.35)}
.rnp-go:active{transform:translateY(4px);box-shadow:0 1px 0 #1d1b2f}
@media (max-height:700px){.rnp-title{font-size:21px}.rnp-go{padding:8px;font-size:22px;margin-top:6px}.rnp-cust{gap:2px;padding:4px 8px}.rnp-stage{min-height:200px}}
`;

let audio;
function tick(f = 900) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume();
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.05);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.08);
  } catch (e) {}
}
let sfxMod = null;
function sfxPlay(name) {
  try {
    if (sfxMod) sfxMod.play(name);
    else import('./sfx.js').then((m) => { sfxMod = m.sfx || m.default; sfxMod && sfxMod.play(name); }).catch(() => {});
  } catch (e) {}
}

export function openPicker({ current = {}, clears = 0, onChange, onClose } = {}) {
  if (!document.getElementById('rnp-css')) {
    const st = document.createElement('style'); st.id = 'rnp-css'; st.textContent = CSS; document.head.appendChild(st);
  }
  const kinds = CHARACTERS.map((c) => c.kind);
  const sel = {
    kind: kinds.includes(current.kind) ? current.kind : 'ninja',
    color: current.color || PALETTE[0],
    hat: current.hat || 'none',
    trail: current.trail || 'none',
  };
  const unlocked = (it) => clears >= it.unlock;
  if (!HATS.some((h) => h.id === sel.hat && unlocked(h))) sel.hat = 'none';
  if (!TRAILS.some((h) => h.id === sel.trail && unlocked(h))) sel.trail = 'none';

  const el = document.createElement('div');
  el.className = 'rnp';
  el.innerHTML = `
    <div class="rnp-top"><div class="rnp-title">Pick your fighter!</div><button class="rnp-x" aria-label="Close">✕</button></div>
    <div class="rnp-stage"><div class="rnp-ring"></div>
      <button class="rnp-arrow" data-d="-1" style="left:4px" aria-label="Previous">◀</button>
      <button class="rnp-arrow" data-d="1" style="right:4px" aria-label="Next">▶</button></div>
    <div class="rnp-dots"></div>
    <div class="rnp-cust">
      <div class="rnp-row"><span class="rnp-lbl">Colour</span><div class="rnp-chips" data-r="color"></div></div>
      <div class="rnp-row"><span class="rnp-lbl">Hat</span><div class="rnp-chips" data-r="hat"></div></div>
      <div class="rnp-row"><span class="rnp-lbl">Trail</span><div class="rnp-chips" data-r="trail"></div></div>
      <div class="rnp-prog"></div>
    </div>
    <button class="rnp-go">Let's go!</button>`;
  document.body.appendChild(el);
  const $ = (q) => el.querySelector(q);
  const stage = $('.rnp-stage'), ring = $('.rnp-ring');

  // ---- cards ----
  const cards = kinds.map((kind) => {
    const c = document.createElement('div');
    c.className = 'rnp-card';
    const st = STATS[kind].map(([l, v, col]) => `<span>${l}</span><div class="rnp-bar" style="--c:${col}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</div>`).join('');
    c.innerHTML = `<canvas class="rnp-cv"></canvas><div class="rnp-nm">${NAMES[kind] || kind}</div><div class="rnp-mv">⭐ ${ENTRANCES[kind].name}</div><div class="rnp-st">${st}</div>`;
    ring.appendChild(c);
    const cv = c.querySelector('canvas');
    return { kind, el: c, cv, ctx: cv.getContext('2d'), w: 0, h: 0, dpr: 1, trail: {} };
  });
  const dots = $('.rnp-dots'); dots.innerHTML = kinds.map(() => '<i></i>').join('');

  let pos = kinds.indexOf(sel.kind), target = pos, cw = 240;
  let epoch = performance.now(); // entrance restart time
  let raf = 0, closed = false, dragging = false;

  function layout() {
    const sw = stage.clientWidth;
    cw = Math.round(Math.max(190, Math.min(270, sw * 0.62)));
    el.style.setProperty('--cw', cw + 'px');
    for (const c of cards) {
      c.dpr = Math.min(2, window.devicePixelRatio || 1);
      c.w = c.cv.clientWidth; c.h = c.cv.clientHeight;
      c.cv.width = Math.max(1, Math.round(c.w * c.dpr)); c.cv.height = Math.max(1, Math.round(c.h * c.dpr));
    }
  }

  function place() {
    const shift = cw * 0.72;
    cards.forEach((c, i) => {
      const d = i - pos, a = Math.abs(d);
      const rot = Math.max(-1.4, Math.min(1.4, d)) * -48;
      c.el.style.transform = `translateY(-50%) translateX(${d * shift}px) translateZ(${-a * 150}px) rotateY(${rot}deg) scale(${1 - Math.min(a, 1.5) * 0.04})`;
      c.el.style.opacity = String(Math.max(0, 1 - Math.max(0, a - 1.2) * 1.5));
      c.el.style.zIndex = String(10 - Math.round(a * 3));
      c.el.style.pointerEvents = a > 2 ? 'none' : 'auto';
      c.el.classList.toggle('sel', a < 0.5);
    });
    dots.childNodes.forEach((d, i) => d.classList.toggle('on', Math.abs(i - pos) < 0.5));
  }

  function setIndex(i, silent) {
    i = Math.max(0, Math.min(kinds.length - 1, i));
    if (i !== target && !silent) tick(900 + i * 120);
    target = i;
    if (kinds[i] !== sel.kind) {
      sel.kind = kinds[i]; epoch = performance.now();
      if (!silent) sfxPlay(sel.kind === 'cat' ? 'meow' : sel.kind === 'bird' ? 'flap' : 'flip');
      pop();
    }
  }
  const step = (d) => setIndex(Math.round(target) + d);

  function pop() {
    const c = cards[kinds.indexOf(sel.kind)].cv;
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  }

  // ---- canvas render ----
  function render(now) {
    if (closed) return;
    if (!dragging) { pos += (target - pos) * 0.18; if (Math.abs(target - pos) < 0.001) pos = target; }
    place();
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      if (Math.abs(i - pos) > 1.6 || !c.w) continue;
      const isSel = kinds[i] === sel.kind;
      const ctx = c.ctx;
      ctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);
      ctx.clearRect(0, 0, c.w, c.h);
      const hh = Math.min(c.h * 0.56, c.w * 0.55);
      const gx = c.w / 2, gy = c.h - Math.max(14, c.h * 0.12);
      ctx.fillStyle = 'rgba(29,27,47,.18)'; ctx.beginPath(); ctx.ellipse(gx, gy + 2, hh * 0.42, hh * 0.07, 0, 0, Math.PI * 2); ctx.fill();
      const E = ENTRANCES[c.kind];
      const T = (now - epoch) / 1000;
      const lt = isSel ? T % (E.dur + IDLE_HOLD) : E.dur + 0.5;
      const f = entranceFrame(c.kind, lt, hh);
      let act = f.act;
      if (lt > E.dur + 0.9) act = c.kind === 'bird' ? 'idle' : 'sit';
      const spec = { kind: c.kind, color: sel.color, hat: sel.hat, trail: sel.trail, h: hh, face: 1, act, t: now / 1000 + i, squash: f.squash, x: 0, y: hh / 2 };
      if (isSel && sel.trail !== 'none') drawTrail(ctx, c.trail, { x: gx + f.dx, y: gy + f.dy, h: hh, trail: sel.trail });
      else if (c.trail.ps && c.trail.ps.length) c.trail.ps.length = 0;
      ctx.save();
      ctx.globalAlpha = f.alpha;
      ctx.translate(gx + f.dx, gy + f.dy - hh / 2);
      ctx.rotate(f.spin);
      drawNinja(ctx, spec);
      ctx.restore();
      if (isSel && f.fx) drawFx(ctx, f.fx, gx, gy, hh, f.fxT);
    }
    raf = requestAnimationFrame(render);
  }

  // ---- customize strip ----
  function buildRows() {
    const col = $('[data-r=color]');
    col.innerHTML = '';
    PALETTE.forEach((p) => {
      const b = document.createElement('button');
      b.className = 'rnp-sw' + (p === sel.color ? ' on' : ''); b.style.background = p; b.setAttribute('aria-label', p);
      b.onclick = () => { if (sel.color === p) return; sel.color = p; tick(1200); sfxPlay('trick'); pop(); buildRows(); };
      col.appendChild(b);
    });
    for (const [row, list, key] of [['hat', HATS, 'hat'], ['trail', TRAILS, 'trail']]) {
      const box = $(`[data-r=${row}]`); box.innerHTML = '';
      list.forEach((it) => {
        const ok = unlocked(it);
        const b = document.createElement('button');
        b.className = 'rnp-chip' + (sel[key] === it.id ? ' on' : '') + (ok ? '' : ' lock');
        b.innerHTML = `<b>${it.emoji}</b>${ok ? it.name : 'Clear ' + it.unlock + (it.unlock === 1 ? ' room' : ' rooms')}`;
        b.onclick = () => {
          if (!ok) { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); tick(260); return; }
          if (sel[key] === it.id) return;
          sel[key] = it.id; tick(1100); sfxPlay('trick'); pop(); buildRows();
        };
        box.appendChild(b);
      });
    }
    const left = [...HATS, ...TRAILS].filter((i) => i.unlock > clears).map((i) => i.unlock);
    const next = left.length ? Math.min(...left) : 0;
    $('.rnp-prog').textContent = `🏆 ${clears} room${clears === 1 ? '' : 's'} cleared` + (next ? ` · ${next - clears} more for the next goodie` : ' · everything unlocked!');
  }

  // ---- input ----
  let sx = 0, sp = 0, moved = 0, downCard = -1;
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.rnp-arrow')) return;
    dragging = true; sx = e.clientX; sp = pos; moved = 0;
    const cEl = e.target.closest('.rnp-card'); downCard = cEl ? cards.findIndex((c) => c.el === cEl) : -1;
    try { stage.setPointerCapture(e.pointerId); } catch (er) {}
    stage.classList.add('drag');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - sx; moved = Math.max(moved, Math.abs(dx));
    pos = Math.max(-0.3, Math.min(kinds.length - 0.7, sp - dx / (cw * 0.72)));
    if (moved > 8) { const r = Math.round(pos); if (r !== Math.round(target)) setIndex(r); }
  });
  const up = () => {
    if (!dragging) return;
    dragging = false; stage.classList.remove('drag');
    if (moved < 8 && downCard >= 0) {
      if (downCard === Math.round(target)) { epoch = performance.now(); pop(); tick(1000); } // replay entrance
      else setIndex(downCard);
    } else setIndex(Math.round(pos));
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  let wheelAt = 0;
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now(); if (now - wheelAt < 280) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(d) < 4) return; wheelAt = now; step(d > 0 ? 1 : -1);
  }, { passive: false });
  el.querySelectorAll('.rnp-arrow').forEach((b) => (b.onclick = () => step(+b.dataset.d)));
  const onKey = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { step(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { step(-1); e.preventDefault(); }
    else if (e.key === 'Enter') go();
    else if (e.key === 'Escape') close();
  };
  window.addEventListener('keydown', onKey);

  function teardown() {
    if (closed) return; closed = true;
    cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey); window.removeEventListener('resize', layout);
    el.remove();
  }
  function close() { if (closed) return; teardown(); onClose && onClose(); }
  function go() { if (closed) return; const out = { ...sel }; teardown(); onChange && onChange(out); onClose && onClose(); }
  $('.rnp-x').onclick = close; $('.rnp-go').onclick = go;
  window.addEventListener('resize', layout);

  buildRows(); layout(); place();
  requestAnimationFrame(layout);
  raf = requestAnimationFrame(render);
  return { close };
}
