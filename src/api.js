import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';

const URL_ = 'https://dfmflkcichlyvwnoauqn.supabase.co';
const KEY = 'sb_publishable_6tl589QC6WuZlKylfX9AqA_4X88l5Zf';
export const supabase = createClient(URL_, KEY, { realtime: { params: { eventsPerSecond: 20 } } });

export async function listRooms() {
  const { data, error } = await supabase
    .from('rooms')
    .select('id,created_at,image_url,width,height,title,plays,featured')
    .order('featured', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(24);
  if (error) throw error;
  return data || [];
}

export async function getRoom(id) {
  const { data, error } = await supabase.from('rooms').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function bumpPlays(id) {
  try { await supabase.rpc('bump_plays', { room_id: id }); } catch (e) { /* ignore */ }
}

export function thumbUrl(url) {
  return typeof url === 'string' ? url.replace(/(\.[a-zA-Z0-9]+)(\?.*)?$/, '_t$1$2') : url;
}

async function downscale(file, maxSide = 1280, q = 0.85) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  const blob = await new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('encode failed'))), 'image/jpeg', q));
  return { blob, width: w, height: h };
}

// Returns { room, localUrl } where localUrl is an object URL of the downscaled photo.
// onStage('prepare'|'upload'|'scan', info)
export async function uploadAndScan(file, onStage = () => {}) {
  onStage('prepare');
  const { blob, width, height } = await downscale(file);
  onStage('upload', { blob });
  const uid = crypto.randomUUID();
  const path = `uploads/${uid}.jpg`;
  downscale(file, 420, 0.75)
    .then(t => supabase.storage.from('rooms').upload(`uploads/${uid}_t.jpg`, t.blob, { contentType: 'image/jpeg', upsert: false }))
    .catch(e => console.warn('thumb upload failed', e));
  const up = await supabase.storage.from('rooms').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (up.error) throw up.error;
  onStage('scan');
  const { data, error } = await supabase.functions.invoke('scan-room', { body: { path, width, height } });
  if (error) throw error;
  if (!data || data.error || !data.room) throw new Error((data && data.error) || 'scan failed');
  return data.room;
}

export function joinRoom(id, me, onGhosts, onCount, onJoin) {
  const ghosts = new Map();
  const channel = supabase.channel(`room:${id}`, {
    config: { broadcast: { self: false }, presence: { key: me.id } },
  });
  const emit = () => onGhosts && onGhosts([...ghosts.values()].map(g => g.p));
  channel.on('broadcast', { event: 'pos' }, ({ payload }) => {
    if (!payload || payload.id === me.id) return;
    ghosts.set(payload.id, { p: payload, t: performance.now() });
    emit();
  });
  let synced = false;
  channel.on('presence', { event: 'join' }, ({ key, newPresences }) => {
    if (!synced || key === me.id) return;
    try { for (const p of newPresences || []) if (p.id !== me.id) onJoin && onJoin(p); } catch (e) { /* ignore */ }
  });
  channel.on('presence', { event: 'sync' }, () => {
    setTimeout(() => { synced = true; }, 0);
    try { onCount && onCount(Object.keys(channel.presenceState()).length); } catch (e) { /* ignore */ }
  });
  let subscribed = false;
  channel.subscribe(status => {
    if (status === 'SUBSCRIBED') {
      subscribed = true;
      channel.track({ id: me.id, name: me.name, color: me.color }).catch(() => {});
    }
  });
  let last = 0;
  const sweep = setInterval(() => {
    const now = performance.now();
    let changed = false;
    for (const [k, g] of ghosts) if (now - g.t > 3000) { ghosts.delete(k); changed = true; }
    if (changed) emit();
  }, 1000);
  return {
    sendPos(p) {
      const now = performance.now();
      if (!subscribed || now - last < 100) return;
      last = now;
      channel.send({ type: 'broadcast', event: 'pos', payload: { ...p, id: me.id, name: me.name, color: p.color || me.color, kind: p.kind || me.kind || 'ninja' } }).catch(() => {});
    },
    leave() {
      clearInterval(sweep);
      try { supabase.removeChannel(channel); } catch (e) { /* ignore */ }
    },
  };
}

export function watchRooms(onInsert) {
  try {
    const ch = supabase.channel('rooms-feed')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'rooms' }, ({ new: r }) => { if (r && r.id) onInsert(r); })
      .subscribe();
    return () => { try { supabase.removeChannel(ch); } catch (e) { /* ignore */ } };
  } catch (e) { return () => {}; }
}

export async function submitScore({ room_id, name, kind, color, time_ms, points }) {
  const { error } = await supabase.from('scores').insert({ room_id, name, kind, color, time_ms: Math.round(time_ms), points: Math.round(points || 0) });
  if (error) throw error;
}

export async function topScores(room_id, n = 5) {
  const { data, error } = await supabase.from('scores').select('name,kind,color,time_ms,points')
    .eq('room_id', room_id).order('time_ms', { ascending: true }).limit(n);
  if (error) throw error;
  return data || [];
}

export function onScores(room_id, cb) {
  try {
    const ch = supabase.channel(`scores:${room_id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'scores', filter: `room_id=eq.${room_id}` }, ({ new: r }) => { if (r) cb(r); })
      .subscribe();
    return () => { try { supabase.removeChannel(ch); } catch (e) { /* ignore */ } };
  } catch (e) { return () => {}; }
}
