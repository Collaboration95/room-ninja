import { thumbUrl, listRooms, getRoom, uploadAndScan, bumpPlays, joinRoom, watchRooms, submitScore, topScores, onScores } from './api.js';

const $ = id => document.getElementById(id);
const FALLBACK_PALETTE = ['#e63946', '#3a86ff', '#ffbe0b', '#8338ec', '#06d6a0', '#fb5607'];
let drawNinja = null, PALETTE = FALLBACK_PALETTE, createGame = null;
let CHARS = [{ kind: 'ninja', name: 'Ninja', blurb: 'climbs walls' }, { kind: 'cat', name: 'Neko', blurb: 'triple jump' }, { kind: 'bird', name: 'Birb', blurb: 'flap to fly' }];
let HATS = [], TRAILS = [], ENTR = {}, openPicker = null;
import('./entrance.js').then(m => { ENTR = m.ENTRANCES; updateHero(); }).catch(() => {});
import('./picker.js').then(m => { openPicker = m.openPicker; if (new URLSearchParams(location.search).has('picker')) setTimeout(() => showPicker(), 300); }).catch(e => console.warn('picker.js missing', e));
const ninjaReady = import('./ninja.js').then(m => { HATS = m.HATS || []; TRAILS = m.TRAILS || []; drawNinja = m.drawNinja; if (m.PALETTE) PALETTE = m.PALETTE; if (Array.isArray(m.CHARACTERS) && m.CHARACTERS.length) CHARS = m.CHARACTERS; buildSwatches(); buildChars(); }).catch(e => console.warn('ninja.js missing', e));
const gameReady = import('./game.js').then(m => { createGame = m.createGame; }).catch(e => console.warn('game.js missing', e));

const isTouch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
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
  kind: store.get('rn-kind') || 'ninja',
  hat: store.get('rn-hat') || 'none',
  trail: store.get('rn-trail') || 'none',
};
let clears = parseInt(store.get('rn_clears', '0'), 10) || 0;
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
    if (!canvas.isConnected) return;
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
function makeCard(r, isNew) {
  const b = document.createElement('button');
  b.className = 'card' + (isNew ? ' fresh' : '');
  b.dataset.id = r.id;
  const th = document.createElement('div'); th.className = 'th';
  const im = new Image();
  im.alt = ''; im.decoding = 'async'; im.loading = 'eager';
  const show = () => im.classList.add('in');
  let fellBack = false;
  im.addEventListener('load', show);
  im.addEventListener('error', () => { if (!fellBack) { fellBack = true; im.src = r.image_url; } });
  im.src = thumbUrl(r.image_url);
  if (im.complete && im.naturalWidth) show();
  th.appendChild(im);
  if (r.featured) { const s = document.createElement('span'); s.className = 'star'; s.textContent = '⭐ pick'; th.appendChild(s); }
  if (isNew) { const s = document.createElement('span'); s.className = 'newtag'; s.textContent = 'new!'; th.appendChild(s); setTimeout(() => s.remove(), 6000); }
  const meta = document.createElement('div'); meta.className = 'meta';
  const n = document.createElement('b'); n.textContent = r.title || 'Mystery room';
  const p = document.createElement('i'); p.textContent = `▶ ${r.plays || 0}`;
  meta.append(n, p); b.append(th, meta);
  b.onclick = () => openRoomById(r.id);
  return b;
}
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
  for (const r of rooms) grid.appendChild(makeCard(r, false));
}
const DEFAULT_ROOM = 'ec22a3ea-54dc-490e-ad8a-69ac595c58df'; // Tiny Ninja Buffet Run
$('playNow').onclick = async () => {
  const btn = $('playNow'); btn.disabled = true;
  try {
    try { await openRoomById(DEFAULT_ROOM); return; } catch (e) { /* fall back to a random featured room */ }
    const rooms = await listRooms();
    const feat = rooms.filter(r => r.featured);
    const pool = feat.length ? feat : rooms;
    if (!pool.length) { toast('No rooms yet, snap one!'); return; }
    await openRoomById(pool[Math.floor(Math.random() * pool.length)].id);
  } catch (e) { toast('Could not open a room'); }
  finally { btn.disabled = false; }
};
let unwatch = null;
function startWatch() {
  if (unwatch) return;
  unwatch = watchRooms(r => {
    if (!dRooms.some(x => x.id === r.id)) { dRooms.unshift(r); if ($('play').classList.contains('drawer-open')) renderDrawer(); }
    const grid = $('grid');
    if (grid.querySelector(`[data-id="${r.id}"]`)) return;
    const empty = grid.querySelector('.empty, .skel'); if (empty && !grid.querySelector('.card')) grid.innerHTML = '';
    const card = makeCard(r, true);
    const firstPlain = [...grid.children].find(c => !c.querySelector('.star'));
    grid.insertBefore(card, firstPlain || null);
    if (current === 'home') toast('A new room just landed! 🥷');
  });
}

// ---------- hero / picker ----------
function kindOf(k) { return CHARS.find(c => c.kind === k) || CHARS[0]; }
function updateHero() {
  const n = $('heroName'); if (!n) return;
  n.textContent = kindOf(me.kind).name;
  const e = ENTR[me.kind]; $('heroMove').textContent = e ? `⭐ ${e.name}` : '';
}
function applyLook(sel) {
  Object.assign(me, { kind: sel.kind, color: sel.color, hat: sel.hat, trail: sel.trail });
  store.set('rn-kind', me.kind); store.set('rn-color', me.color); store.set('rn-hat', me.hat); store.set('rn-trail', me.trail);
  updateHero();
  if (game) { try { game.setLook ? game.setLook(me) : (game.setCharacter?.(me.kind), game.setColor?.(me.color)); } catch (e) { /* ignore */ } }
}
let picker = null;
function showPicker() {
  if (picker || !openPicker) return;
  closeDrawer(); $('menu').classList.add('hidden');
  picker = openPicker({ current: { ...me }, clears, onChange: applyLook, onClose: () => { picker = null; } });
}
function buildChars() {
  const m = $('menuChars'); m.innerHTML = '';
  const b = document.createElement('button'); b.className = 'chip'; b.textContent = '🎭 Hero'; b.onclick = showPicker; m.appendChild(b);
  updateHero();
}
$('heroChange').onclick = showPicker;
loopNinja($('heroCv'), (t, c) => ({ kind: me.kind, hat: me.hat, x: c.width * 0.5, y: c.height * 0.96, h: c.height * 0.8, act: Math.sin(t * 0.5) > 0.6 ? 'look' : 'idle', face: 1 }));

function goHome() {
  cleanupPlay(); if (picker) { try { picker.close(); } catch (e) { /* ignore */ } picker = null; }
  try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
  show('home');
  loadGrid();
}

// ---------- upload / scan ----------
let lastFile = null, scanUrl = null, scanTimer = null, scanToken = 0;
const LINES = ['Measuring the tables…', 'Checking chairs for wobble…', 'Finding secret ledges…', 'Stretching hamstrings…', 'Sniffing out sofas…', 'Counting climbable walls…',
  'Asking the lamp if it is sturdy…', 'Looking for dust bunnies…', 'Teaching the ninja about shelves…', 'Testing the vibes of the rug…', 'Bribing the cat to stay off the couch…',
  'Polishing the ninja headband…', 'Calculating maximum bounce…', 'Hiding a snack on the top shelf…', 'Almost there, tying the last shoelace…', 'Still scanning, big rooms take a sec…'];
const SCAN_TIMEOUT = 90000;
function startScanTicker() {
  const st = $('scanStatus'); st.classList.remove('hidden');
  const t0 = Date.now(); let i = -1, last = 0;
  clearInterval(scanTimer);
  const tick = () => {
    const el = (Date.now() - t0) / 1000;
    const idx = Math.min(LINES.length - 1, Math.floor(el / 1.9));
    if (idx !== i) { i = idx; last = el; st.firstChild && (st.firstChild.textContent = LINES[i]); st.style.animation = 'none'; void st.offsetWidth; st.style.animation = ''; }
    $('scanSecs').textContent = `${Math.floor(el)}s`;
    $('scanBar').style.width = `${Math.min(96, (1 - Math.exp(-el / 18)) * 100)}%`;
  };
  st.firstChild.textContent = LINES[0]; tick();
  scanTimer = setInterval(tick, 250);
}
async function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) { toast('Pick a photo please 📸'); return; }
  lastFile = file;
  const token = ++scanToken;
  if (scanUrl) URL.revokeObjectURL(scanUrl);
  scanUrl = URL.createObjectURL(file);
  $('scanImg').src = scanUrl;
  $('scanErr').classList.add('hidden');
  document.querySelector('.bar').classList.remove('hidden');
  startScanTicker();
  show('scan');
  const fail = e => {
    console.warn(e);
    if (token !== scanToken) return;
    clearInterval(scanTimer);
    $('scanStatus').classList.add('hidden');
    $('scanErrMsg').textContent = 'Oh no, the ninja got lost in that room. Try again?';
    $('scanErr').classList.remove('hidden'); document.querySelector('.bar').classList.add('hidden');
  };
  try {
    const room = await Promise.race([
      uploadAndScan(file, () => {}),
      new Promise((_, rej) => setTimeout(() => rej(new Error('scan timeout')), SCAN_TIMEOUT)),
    ]);
    if (token !== scanToken) return;
    clearInterval(scanTimer);
    addMine(room.id);
    try { await startPlay(room); } catch (e) { fail(e); }
  } catch (e) { fail(e); }
}
$('drawerFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; closeDrawer(true); handleFile(f); });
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
let unScores = null, lastMs = 0, hudRaf = 0;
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
    clearInterval(scanTimer); $('scanStatus').firstChild.textContent = 'Waking the ninja…'; $('scanSecs').textContent = ''; $('scanBar').style.width = '30%';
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
  score = 0; hideClear(); setHud(0, 6, 0);
  if (unScores) unScores(); unScores = onScores(room.id, r => { if (r.name === me.name && r.time_ms === lastMs) return; toast(`🏆 ${r.name} cleared it in ${fmt(r.time_ms)}!`); });
  $('roomTitle').textContent = room.title || 'Mystery room';
  $('count').textContent = '👥 1'; $('count').classList.remove('hot');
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
      game = createGame(canvas, { seed: room.id, image: img, kind: me.kind, hat: me.hat, trail: me.trail, surfaces: room.surfaces?.surfaces || room.surfaces || [], color: me.color, onEvent: onGameEvent });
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
  cancelAnimationFrame(hudRaf); hudLoop();
  if (DEMO) setTimeout(() => onGameEvent('clear', { time_ms: 18200, points: 600 }), 1000);
  if (game) {
    channel = joinRoom(room.id, me, g => game && game.setGhosts(g), n => { const c = $('count'); c.textContent = `👥 ${Math.max(1, n)}`; c.classList.toggle('hot', n >= 2); },
      p => toast(`🥷 ${p.name || 'Someone'} joined!`));
    posTimer = setInterval(() => { try { channel.sendPos({ kind: me.kind, ...game.getPlayer() }); } catch (e) { /* ignore */ } }, 100);
  }
}

function cleanupPlay() {
  clearInterval(posTimer); posTimer = null; cancelAnimationFrame(hudRaf);
  if (unScores) { unScores(); unScores = null; }
  hideClear();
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
  }
  if (name === 'snack') { const s = $('score'); s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); }
  if (name === 'clear') {
    const old = clears; clears++; store.set('rn_clears', String(clears));
    const nu = [...HATS, ...TRAILS].filter(it => it.unlock > old && it.unlock <= clears);
    nu.forEach((it, i) => setTimeout(() => toast(`🎁 Unlocked: ${it.emoji} ${it.name}!`), 600 + i * 1900));
    onClear(data || {});
  }
}

const fmt = ms => `${(ms / 1000).toFixed(1)} s`;
function setHud(got, total, ms) { $('score').textContent = `🥟 ${got}/${total} · ${(ms / 1000).toFixed(1)}s`; }
function hudLoop() {
  hudRaf = requestAnimationFrame(hudLoop);
  const r = game?.getRun?.(); if (!r || clearShown) return;
  const total = r.total ?? 6, got = r.collected ?? r.got ?? (total - (r.left ?? total));
  setHud(got, total, r.time_ms ?? r.ms ?? 0);
}

// ---------- clear card ----------
let clearShown = false, clearTimer = null, cLoop = 0;
function hideClear() { clearShown = false; clearTimeout(clearTimer); cancelAnimationFrame(cLoop); $('clear').classList.add('hidden'); }
function onClear(d) {
  if (clearShown) return; clearShown = true;
  const ms = Math.round(d.time_ms || 0), pts = d.points || score;
  clearTimer = setTimeout(() => showClear(ms, pts), 1200);
}
async function showClear(ms, pts) {
  const room = curRoom; if (!room) return;
  lastMs = ms;
  $('clear').classList.remove('hidden');
  $('cTime').textContent = fmt(ms);
  const lb = $('cLb'); lb.innerHTML = '<div class="shim"></div><div class="shim"></div><div class="shim"></div>';
  const cv = $('cNinja'), ctx = cv.getContext('2d'), t0 = performance.now();
  const draw = () => {
    cLoop = requestAnimationFrame(draw);
    if (!drawNinja) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    try { drawNinja(ctx, { kind: me.kind, hat: me.hat, speed: 0, spin: 0, squash: 0, face: 1, color: me.color, ghost: false, t: (performance.now() - t0) / 1000, x: cv.width / 2, y: cv.height * 0.95, h: cv.height * 0.85, act: 'stretch' }); } catch (e) { /* ignore */ }
  };
  draw();
  let mineDone = false;
  if (!DEMO) try { await submitScore({ room_id: room.id, name: me.name, kind: me.kind, color: me.color, time_ms: ms, points: pts }); mineDone = true; } catch (e) { console.warn(e); }
  let rows = [];
  try { rows = await topScores(room.id); } catch (e) { console.warn(e); }
  if (curRoom !== room) return;
  lb.innerHTML = '';
  let marked = false;
  const medals = ['🥇', '🥈', '🥉'];
  rows.forEach((r, i) => {
    const mine = !marked && mineDone && r.name === me.name && r.time_ms === ms;
    if (mine) marked = true;
    const d = document.createElement('div'); if (mine) d.className = 'me';
    const a = document.createElement('span'); a.textContent = medals[i] || `${i + 1}.`;
    const b = document.createElement('b'); b.textContent = r.name;
    const c = document.createElement('span'); c.textContent = fmt(r.time_ms);
    d.append(a, b, c); lb.appendChild(d);
  });
  if (!rows.length) lb.innerHTML = '<div class="none">First clear here! You\'re the champion 👑</div>';
}
$('cAgain').onclick = () => { hideClear(); score = 0; setHud(0, 6, 0); try { game?.restart?.(); } catch (e) { /* ignore */ } };
$('cHome').onclick = () => goHome();
$('cShare').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${curRoom.id}`;
  const text = `I cleared ${curRoom.title || 'this room'} in ${fmt(lastMs)}. Beat me!`;
  try { if (navigator.share) { await navigator.share({ title: 'Room Ninja', text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Link copied!'); } catch (e) { prompt('Copy this link', `${text} ${url}`); }
};

function setHint() {
  const h = $('hint'); $('keys').classList.remove('dim');
  h.textContent = isTouch ? '◀ ▶ run · JUMP · JUMP again to flip' : '← → run · Space jump · jump again to flip · hug walls to climb';
  h.classList.remove('gone'); h.style.display = '';
  hintDone = false;
}
function dismissHint() {
  if (hintDone) return; hintDone = true;
  $('keys').classList.add('dim');
  const h = $('hint'); h.classList.add('gone'); setTimeout(() => { if (hintDone) h.style.display = 'none'; }, 700);
}
addEventListener('keydown', e => { if (current === 'play' && (!isTouch || e.code === 'Space' || e.key === 'ArrowUp')) dismissHint(); });
$('play').addEventListener('pointerdown', e => { if (!isTouch) dismissHint(); });

// top bar
$('backBtn').onclick = goHome;
$('shareBtn').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${curRoom.id}`;
  try {
    if (navigator.share) { await navigator.share({ title: 'Room Ninja', text: 'Come play in my room! 🥷', url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied, send it to a friend!'); }
  catch (e) { prompt('Copy this link', url); }
};
$('menuBtn').onclick = () => $('menu').classList.toggle('hidden');
$('surfBtn').onclick = () => { opts.showSurfaces = !opts.showSurfaces; $('surfBtn').textContent = `Surfaces: ${opts.showSurfaces ? 'on' : 'off'}`; game && game.setOptions(opts); };
$('filterBtn').onclick = () => { opts.filter = FILTERS[(FILTERS.indexOf(opts.filter) + 1) % FILTERS.length]; $('filterBtn').textContent = `Filter: ${opts.filter}`; game && game.setOptions(opts); };
function buildSwatches() {
  const box = $('swatches'); if (!box) return; box.innerHTML = '';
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
buildChars();

// touch controls
if (isTouch) {
  $('touch').classList.remove('hidden'); $('play').classList.add('touch-on');
  const bind = (el, key) => {
    const held = new Set();
    const sync = () => { if (game) game.input[key] = held.size > 0; el.classList.toggle('on', held.size > 0); };
    el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); held.add(e.pointerId); if (key === 'jump') dismissHint(); sync(); });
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

// ---------- rooms drawer ----------
const MY_KEY = 'rn_my_rooms';
const isDesk = () => matchMedia('(min-width: 900px)').matches;
function getMine() { try { const a = JSON.parse(localStorage.getItem(MY_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function addMine(id) { try { const a = getMine().filter(x => x !== id); a.unshift(id); localStorage.setItem(MY_KEY, JSON.stringify(a.slice(0, 30))); } catch (e) { /* ignore */ } }
let dRooms = [];
const roomCache = new Map();
function drow(r) {
  const b = document.createElement('button'); b.className = 'drow' + (curRoom && curRoom.id === r.id ? ' here' : '');
  const im = document.createElement('img'); im.alt = ''; im.loading = 'lazy'; im.src = thumbUrl(r.image_url);
  const t = document.createElement('span'); t.className = 't';
  const n = document.createElement('b'); n.textContent = r.title || 'Mystery room';
  const m = document.createElement('i'); m.textContent = `▶ ${r.plays || 0}`;
  t.append(n, m); b.append(im, t);
  if (curRoom && curRoom.id === r.id) { const g = document.createElement('span'); g.className = 'tag'; g.textContent = "you're here"; b.appendChild(g); }
  b.onclick = () => switchRoom(r);
  return b;
}
async function renderDrawer() {
  const ex = $('exploreRooms'), my = $('myRooms');
  ex.innerHTML = ''; for (const r of dRooms) { roomCache.set(r.id, r); ex.appendChild(drow(r)); }
  if (!dRooms.length) ex.innerHTML = '<div class="dempty">Loading rooms…</div>';
  const ids = getMine().slice(0, 12), rows = [];
  for (const id of ids) {
    let r = roomCache.get(id);
    if (!r) { try { r = await getRoom(id); roomCache.set(id, r); } catch (e) { continue; } }
    rows.push(r);
  }
  my.innerHTML = ''; for (const r of rows) my.appendChild(drow(r));
  if (!rows.length) my.innerHTML = '<div class="dempty">Snap a room and it lives here 🏠</div>';
}
async function refreshDrawer() { renderDrawer(); try { dRooms = await listRooms(); } catch (e) { console.warn(e); } renderDrawer(); }
function openDrawer() { $('play').classList.add('drawer-open'); refreshDrawer(); }
function closeDrawer(force) { $('play').classList.remove('drawer-open'); }
function toggleDrawer() { $('play').classList.contains('drawer-open') ? closeDrawer() : openDrawer(); }
$('heroDrawer').onclick = showPicker;
$('roomsBtn').onclick = toggleDrawer; $('drawerClose').onclick = () => closeDrawer();
let switching = false;
async function switchRoom(r) {
  if (switching || (curRoom && curRoom.id === r.id)) return;
  switching = true;
  const st = $('stage'); st.classList.add('fade');
  try {
    await new Promise(res => setTimeout(res, 220));
    const room = r.surfaces ? r : await getRoom(r.id);
    await startPlay(room);
    toast(`🥷 Teleported to ${room.title || 'a mystery room'}!`);
    if (!isDesk()) closeDrawer(); else renderDrawer();
  } catch (e) { console.warn(e); toast('Could not teleport there'); }
  st.classList.remove('fade'); switching = false;
}
addEventListener('keydown', e => {
  if (current !== 'play' || !isDesk() || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === 'r' || e.key === 'R') toggleDrawer();
  else if ((e.key === '[' || e.key === ']') && dRooms.length) {
    const i = dRooms.findIndex(x => curRoom && x.id === curRoom.id), n = dRooms.length;
    switchRoom(dRooms[(i + (e.key === ']' ? 1 : -1) + n) % n]);
  }
});
if (new URLSearchParams(location.search).has('drawer')) { $('play').classList.add('drawer-open'); refreshDrawer(); }

// ---------- boot ----------
const DEMO = new URLSearchParams(location.search).has('democlear');
const q = new URLSearchParams(location.search).get('room');
if (q) openRoomById(q); else { show('home'); loadGrid(); }
startWatch();

// Sound toggle (sfx lives on the game object; shared module so state persists across rooms)
{
  const btn = document.getElementById('muteBtn');
  const sync = () => { const m = game?.sfx?.muted; btn.textContent = m ? '🔇' : '🔊'; };
  btn?.addEventListener('click', () => { const s = game?.sfx; if (!s) return; s.unlock?.(); s.setMuted(!s.muted); sync(); });
  setInterval(sync, 1000);
}
