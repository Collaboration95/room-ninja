import { listRooms, getRoom, uploadAndScan, bumpPlays, joinRoom } from './api.js';

const $ = id => document.getElementById(id);
const FALLBACK_PALETTE = ['#e63946', '#3a86ff', '#ffbe0b', '#8338ec', '#06d6a0', '#fb5607'];
let drawNinja = null, PALETTE = FALLBACK_PALETTE, createGame = null;
const ninjaReady = import('./ninja.js').then(m => { drawNinja = m.drawNinja; if (m.PALETTE) PALETTE = m.PALETTE; buildSwatches(); }).catch(e => console.warn('ninja.js missing', e));
const gameReady = import('./game.js').then(m => { createGame = m.createGame; }).catch(e => console.warn('game.js missing', e));

const isTouch = matchMedia('(pointer: coarse)').matches;
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } },
};

// ---------- identity ----------
const ADJ = ['Sneaky', 'Silent', 'Sleepy', 'Fluffy', 'Tiny', 'Speedy', 'Jolly', 'Mighty', 'Wobbly', 'Cosmic', 'Spicy', 'Cozy'];
const NOUN = ['Dumpling', 'Kaya Toast', 'Bao', 'Mochi', 'Noodle', 'Tofu', 'Boba', 'Satay', 'Onigiri', 'Pandan', 'Bean', 'Dango'];
function randName() {
  const r = a => a[Math.floor(Math.random() * a.length)];
  return Math.random() < 0.3 ? `Ninja ${r(NOUN)}` : `${r(ADJ)} ${r(NOUN)}`;
}
const me = {
  id: (crypto.randomUUID && crypto.randomUUID()) || String(Math.random()),
  name: store.get('rn-name') || randName(),
  color: store.get('rn-color') || FALLBACK_PALETTE[0],
};
store.set('rn-name', me.name);

// ---------- screens ----------
const screens = { home: $('home'), scan: $('scan'), play: $('play') };
let current = 'home';
function show(name) {
  current = name;
  for (const k in screens) screens[k].classList.toggle('hidden', k !== name);
}
let toastTimer;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

// ---------- animated small ninjas (logo + scanning) ----------
function loopNinja(canvas, getState) {
  const ctx = canvas.getContext('2d');
  const t0 = performance.now();
  function frame() {
    requestAnimationFrame(frame);
    if (!drawNinja || canvas.offsetParent === null) return;
    const t = (performance.now() - t0) / 1000;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    try { drawNinja(ctx, { speed: 0, spin: 0, squash: 0, face: 1, color: me.color, ghost: false, t, ...getState(t, canvas) }); } catch (e) { /* ignore */ }
  }
  frame();
}
loopNinja($('logoNinja'), (t, c) => ({ x: c.width * 0.5, y: c.height * 0.92, h: c.height * 0.8, act: 'sit', face: -1 }));
loopNinja($('scanNinja'), (t, c) => ({ x: c.width * 0.55, y: c.height * 1.0, h: c.height * 0.9, act: 'look', face: Math.sin(t * 0.8) > 0 ? -1 : 1 }));

// ---------- home ----------
async function loadGrid() {
  const grid = $('grid');
  grid.innerHTML = '<div class="skel"></div><div class="skel"></div>';
  let rooms = [];
  try { rooms = await listRooms(); } catch (e) { console.warn(e); }
  grid.innerHTML = '';
  if (!rooms.length) {
    grid.innerHTML = '<div class="empty">No rooms yet. 🥷<br>Be the first to snap one and the ninja will move right in!</div>';
    return;
  }
  for (const r of rooms) {
    const b = document.createElement('button');
    b.className = 'card';
    const th = document.createElement('div'); th.className = 'th';
    th.style.backgroundImage = `url("${r.image_url}")`;
    if (r.featured) { const s = document.createElement('span'); s.className = 'star'; s.textContent = '⭐ pick'; th.appendChild(s); }
    const meta = document.createElement('div'); meta.className = 'meta';
    const n = document.createElement('b'); n.textContent = r.title || 'Mystery room';
    const p = document.createElement('i'); p.textContent = `▶ ${r.plays || 0}`;
    meta.append(n, p); b.append(th, meta);
    b.onclick = () => openRoomById(r.id);
    grid.appendChild(b);
  }
}

function goHome() {
  cleanupPlay();
  try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
  show('home');
  loadGrid();
}

// ---------- upload / scan ----------
let lastFile = null, scanUrl = null, scanTimer = null, scanToken = 0;
const LINES = ['Measuring the tables…', 'Checking chairs for wobble…', 'Finding secret ledges…', 'Stretching hamstrings…', 'Sniffing out sofas…', 'Counting climbable walls…'];
async function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) { toast('Pick a photo please 📸'); return; }
  lastFile = file;
  const token = ++scanToken;
  if (scanUrl) URL.revokeObjectURL(scanUrl);
  scanUrl = URL.createObjectURL(file);
  $('scanImg').src = scanUrl;
  $('scanErr').classList.add('hidden');
  const st = $('scanStatus'); st.classList.remove('hidden');
  let i = 0; st.textContent = LINES[0];
  clearInterval(scanTimer);
  scanTimer = setInterval(() => { i = (i + 1) % LINES.length; st.textContent = LINES[i]; st.style.animation = 'none'; void st.offsetWidth; st.style.animation = ''; }, 1800);
  show('scan');
  try {
    const room = await uploadAndScan(file, () => {});
    if (token !== scanToken) return;
    clearInterval(scanTimer);
    await startPlay(room);
  } catch (e) {
    console.warn(e);
    if (token !== scanToken) return;
    clearInterval(scanTimer);
    st.classList.add('hidden');
    $('scanErrMsg').textContent = 'Oh no, the ninja got lost in that room. Try again?';
    $('scanErr').classList.remove('hidden');
  }
}
$('fileInput').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; handleFile(f); });
$('retryBtn').onclick = () => { if (lastFile) handleFile(lastFile); else goHome(); };
$('sampleBtn').onclick = async () => {
  scanToken++;
  try {
    const rooms = await listRooms();
    if (rooms.length) { await openRoomById(rooms[0].id); return; }
  } catch (e) { /* ignore */ }
  toast('No sample rooms yet, sorry!');
  goHome();
};
$('scan').addEventListener('click', e => { if (e.target === $('scan') && !$('scanErr').classList.contains('hidden')) { scanToken++; goHome(); } });
// drag & drop
let dragDepth = 0;
addEventListener('dragenter', e => { e.preventDefault(); if (current === 'home') { dragDepth++; document.body.classList.add('dragging'); } });
addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('dragging'); });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f && current === 'home') handleFile(f);
});

// ---------- play ----------
let game = null, channel = null, posTimer = null, score = 0, curRoom = null, hintDone = false;
const opts = { showSurfaces: false, filter: 'none' };
const FILTERS = ['none', 'comic', 'night'];

function loadImage(src) {
  return new Promise((res, rej) => {
    const tryLoad = cors => {
      const im = new Image();
      if (cors) im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = () => (cors ? tryLoad(false) : rej(new Error('image failed')));
      im.src = src;
    };
    tryLoad(true);
  });
}

async function openRoomById(id) {
  try {
    show('scan');
    $('scanImg').removeAttribute('src');
    $('scanErr').classList.add('hidden');
    $('scanStatus').classList.remove('hidden');
    $('scanStatus').textContent = 'Waking the ninja…';
    const room = await getRoom(id);
    $('scanImg').src = room.image_url;
    await startPlay(room);
  } catch (e) {
    console.warn(e);
    toast('Could not open that room');
    goHome();
  }
}

async function startPlay(room) {
  cleanupPlay();
  curRoom = room;
  score = 0; $('score').textContent = '0';
  $('roomTitle').textContent = room.title || 'Mystery room';
  $('count').textContent = '👥 1';
  $('menu').classList.add('hidden');
  try { history.replaceState(null, '', `?room=${room.id}`); } catch (e) { /* ignore */ }
  const img = await loadImage(room.image_url);
  await Promise.all([ninjaReady, gameReady]);
  show('play');
  setHint();
  const stage = $('stage');
  stage.innerHTML = '';
  const canvas = document.createElement('canvas');
  stage.appendChild(canvas);
  if (createGame) {
    try {
      game = createGame(canvas, { image: img, surfaces: room.surfaces?.surfaces || room.surfaces || [], color: me.color, onEvent: onGameEvent });
      game.setOptions(opts);
    } catch (e) { console.warn(e); game = null; }
  }
  if (!game) { // fail soft: just show the photo
    stage.innerHTML = '';
    img.style.cssText = 'width:100%;height:100%;object-fit:contain';
    stage.appendChild(img);
    toast('Ninja is still training…');
  }
  bumpPlays(room.id);
  if (game) {
    channel = joinRoom(room.id, me, g => game && game.setGhosts(g), n => { $('count').textContent = `👥 ${Math.max(1, n)}`; });
    posTimer = setInterval(() => { try { channel.sendPos(game.getPlayer()); } catch (e) { /* ignore */ } }, 100);
  }
}

function cleanupPlay() {
  clearInterval(posTimer); posTimer = null;
  if (channel) { channel.leave(); channel = null; }
  if (game) { try { game.destroy(); } catch (e) { /* ignore */ } game = null; }
  $('stage').innerHTML = '';
  $('toasts').innerHTML = '';
  for (const b of document.querySelectorAll('.tbtn.on')) b.classList.remove('on');
}

function onGameEvent(name, data) {
  if (name === 'trick' && data) {
    const el = document.createElement('div');
    el.className = 'trick'; el.textContent = `${data.name}! +${data.points}`;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 1400);
    score += data.points || 0;
    const s = $('score'); s.textContent = score;
    s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump');
  }
}

function setHint() {
  const h = $('hint');
  h.textContent = isTouch ? '◀ ▶ run · JUMP · tap again to flip · hug walls to climb' : '← → run · Space jump · jump again to flip · hug walls to climb';
  h.classList.remove('gone'); h.style.display = '';
  hintDone = false;
}
function dismissHint() {
  if (hintDone) return; hintDone = true;
  const h = $('hint'); h.classList.add('gone'); setTimeout(() => { if (hintDone) h.style.display = 'none'; }, 700);
}
addEventListener('keydown', () => { if (current === 'play') dismissHint(); });
$('play').addEventListener('pointerdown', () => dismissHint());

// top bar
$('backBtn').onclick = goHome;
$('shareBtn').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${curRoom.id}`;
  try {
    if (navigator.share) { await navigator.share({ title: 'Room Ninja', text: 'A tiny ninja lives in this room!', url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied!'); }
  catch (e) { prompt('Copy this link', url); }
};
$('menuBtn').onclick = () => $('menu').classList.toggle('hidden');
$('surfBtn').onclick = () => { opts.showSurfaces = !opts.showSurfaces; $('surfBtn').textContent = `Surfaces: ${opts.showSurfaces ? 'on' : 'off'}`; game && game.setOptions(opts); };
$('filterBtn').onclick = () => { opts.filter = FILTERS[(FILTERS.indexOf(opts.filter) + 1) % FILTERS.length]; $('filterBtn').textContent = `Filter: ${opts.filter}`; game && game.setOptions(opts); };
function buildSwatches() {
  const box = $('swatches'); box.innerHTML = '';
  if (!PALETTE.includes(me.color)) me.color = PALETTE[0];
  for (const c of PALETTE) {
    const b = document.createElement('button');
    b.className = 'sw' + (c === me.color ? ' on' : ''); b.style.background = c; b.setAttribute('aria-label', 'Ninja colour');
    b.onclick = () => {
      me.color = c; store.set('rn-color', c);
      for (const x of box.children) x.classList.toggle('on', x === b);
      // recreate the player's colour live if the game supports it
      if (game && game.setColor) game.setColor(c);
      else if (game && curRoom) { toast('Colour saved! Applies next run 🎨'); }
    };
    box.appendChild(b);
  }
}
buildSwatches();

// touch controls
if (isTouch) {
  $('touch').classList.remove('hidden');
  const bind = (el, key) => {
    const held = new Set();
    const sync = () => { if (game) game.input[key] = held.size > 0; el.classList.toggle('on', held.size > 0); };
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); held.add(e.pointerId); dismissHint(); sync(); });
    const up = e => { held.delete(e.pointerId); sync(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
  };
  bind($('bL'), 'left'); bind($('bR'), 'right'); bind($('bJ'), 'jump');
}
// block page scroll / double-tap zoom on play screen
$('play').addEventListener('touchmove', e => e.preventDefault(), { passive: false });
let lastTap = 0;
document.addEventListener('touchend', e => { const n = Date.now(); if (current === 'play' && n - lastTap < 350) e.preventDefault(); lastTap = n; }, { passive: false });
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => e.preventDefault());
addEventListener('resize', () => {});

// ---------- boot ----------
const q = new URLSearchParams(location.search).get('room');
if (q) openRoomById(q); else { show('home'); loadGrid(); }
