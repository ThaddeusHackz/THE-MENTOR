// Portable API: runs on Supabase Edge Functions and on Node (Render). POST JSON {action, ...}.
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const randomToken = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
export function youtubeId(input) {
  const s = String(input || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www|m)\./, '');
    let id = null;
    if (host === 'youtu.be') id = u.pathname.slice(1);
    else if (host === 'youtube.com') id = u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1];
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch { return null; }
}
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization, apikey', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });
class Fail extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const need = (v, name, max = 4000) => {
  const s = String(v ?? '').trim();
  if (!s) throw new Fail(`${name} is required`);
  if (s.length > max) throw new Fail(`${name} is too long`);
  return s;
};
const ok = ({ data, error }) => { if (error) { console.error(error); throw new Fail('Database error', 500); } return data; };

export function createHandler({ db, embed = async () => null, pdf, env = {} }) {
  const bucket = (b) => db.storage.from(b);

  async function limit(ip, kind, max) {
    const since = new Date(Date.now() - 15 * 60e3).toISOString();
    const { count } = await db.from('mentor_attempts').select('id', { count: 'exact', head: true }).eq('kind', kind).eq('ip', ip).gte('at', since);
    if ((count ?? 0) >= max) throw new Fail('Too many attempts. Try again in 15 minutes.', 429);
    // Global ceiling so rotating IPs cannot brute force.
    const all = await db.from('mentor_attempts').select('id', { count: 'exact', head: true }).eq('kind', kind).gte('at', since);
    if ((all.count ?? 0) >= max * 20) throw new Fail('Too many attempts. Try again later.', 429);
    ok(await db.from('mentor_attempts').insert({ ip, kind }));
  }

  async function admin(req) {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
    if (!/^[0-9a-f]{64}$/.test(token)) throw new Fail('Sign in required', 401);
    const row = ok(await db.from('mentor_sessions').select('admin_id').eq('token_hash', await sha256(token)).gt('expires_at', new Date().toISOString()).maybeSingle());
    if (!row) throw new Fail('Session expired', 401);
    return row.admin_id;
  }

  const actions = {
    async home() {
      const [sections, videos, ebooks, rooms] = await Promise.all([
        db.from('mentor_sections').select('id,title,position').order('position').order('created_at'),
        db.from('mentor_videos').select('id,section_id,title,description,kind,youtube_id,created_at').order('created_at', { ascending: false }),
        db.from('mentor_ebooks').select('id,title,summary,price_cents,currency').order('created_at', { ascending: false }),
        db.from('mentor_rooms').select('id,title,starts_at,slug').gte('starts_at', new Date(Date.now() - 3 * 3600e3).toISOString()).order('starts_at'),
      ]);
      return { sections: ok(sections), videos: ok(videos), ebooks: ok(ebooks), rooms: ok(rooms) };
    },
    async search({ q }) {
      const query = need(q, 'Search', 200);
      const vector = await embed(query).catch(() => null);
      const results = ok(await db.rpc('mentor_search', { q: query, e: vector }));
      let youtube = [];
      if (env.YOUTUBE_API_KEY) {
        const url = new URL('https://www.googleapis.com/youtube/v3/search');
        url.search = new URLSearchParams({ part: 'snippet', type: 'video', maxResults: '8', safeSearch: 'strict', q: query, key: env.YOUTUBE_API_KEY });
        const r = await fetch(url).then((x) => x.json()).catch(() => ({}));
        youtube = (r.items || []).map((i) => ({ youtube_id: i.id.videoId, title: i.snippet.title }));
      }
      return { results, youtube, semantic: Boolean(vector) };
    },
    async play({ id }) {
      const v = ok(await db.from('mentor_videos').select('storage_path,kind').eq('id', need(id, 'id')).maybeSingle());
      if (!v || v.kind !== 'upload') throw new Fail('Video not found', 404);
      return { url: ok(await bucket('mentor-videos').createSignedUrl(v.storage_path, 3600)).signedUrl };
    },
    async preview({ id }) {
      const b = ok(await db.from('mentor_ebooks').select('preview_path').eq('id', need(id, 'id')).maybeSingle());
      if (!b) throw new Fail('Ebook not found', 404);
      return { url: ok(await bucket('mentor-ebooks').createSignedUrl(b.preview_path, 300)).signedUrl };
    },
    async order({ ebookId, email }, req, ip) {
      await limit(ip, 'order', 8);
      const mail = need(email, 'Email', 200).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new Fail('Enter a valid email');
      const code = randomToken(16);
      const row = ok(await db.from('mentor_orders').insert({ ebook_id: need(ebookId, 'ebook'), email: mail, code_hash: await sha256(code) }).select('id').single());
      return { orderRef: row.id.slice(0, 8), code };
    },
    async download({ code }, req, ip) {
      await limit(ip, 'download', 15);
      const o = ok(await db.from('mentor_orders').select('id,email,status,downloads,ebook_id').eq('code_hash', await sha256(need(code, 'Access code', 64))).maybeSingle());
      if (!o) throw new Fail('That access code is not valid', 404);
      if (o.status !== 'paid') throw new Fail(o.status === 'revoked' ? 'This order was revoked' : 'Payment not confirmed yet', 402);
      if (o.downloads >= 5) throw new Fail('Download limit reached. Contact the mentor.', 429);
      const book = ok(await db.from('mentor_ebooks').select('full_path').eq('id', o.ebook_id).single());
      const file = ok(await bucket('mentor-ebooks').download(book.full_path));
      const doc = await pdf.PDFDocument.load(await file.arrayBuffer());
      const stamp = `Licensed to ${o.email} - order ${o.id.slice(0, 8)}`.replace(/[^\x20-\x7e]/g, '?');
      for (const page of doc.getPages()) page.drawText(stamp, { x: 24, y: 14, size: 8, opacity: 0.55 });
      const out = await doc.save();
      const path = `deliveries/${o.id}.pdf`;
      ok(await bucket('mentor-ebooks').upload(path, out, { contentType: 'application/pdf', upsert: true }));
      ok(await db.from('mentor_orders').update({ downloads: o.downloads + 1 }).eq('id', o.id));
      return { url: ok(await bucket('mentor-ebooks').createSignedUrl(path, 120, { download: 'ebook.pdf' })).signedUrl };
    },

    async login({ username, password }, req, ip) {
      await limit(ip, 'login', 6);
      const id = ok(await db.rpc('mentor_check_login', { u: need(username, 'Username', 80), p: need(password, 'Password', 200) }));
      if (!id) throw new Fail('Wrong username or password', 401);
      const token = randomToken();
      ok(await db.from('mentor_sessions').delete().lt('expires_at', new Date().toISOString()));
      ok(await db.from('mentor_sessions').insert({ token_hash: await sha256(token), admin_id: id, expires_at: new Date(Date.now() + 8 * 3600e3).toISOString() }));
      return { token };
    },
  };

  const adminActions = {
    async changePassword({ password }, id) {
      if (String(password || '').length < 12) throw new Fail('Use at least 12 characters');
      ok(await db.rpc('mentor_set_password', { a: id, p: password }));
      ok(await db.from('mentor_sessions').delete().eq('admin_id', id));
      return { ok: true };
    },
    async addSection({ title }) { ok(await db.from('mentor_sections').insert({ title: need(title, 'Title', 120) })); return { ok: true }; },
    async uploadUrl({ type, name }) {
      const ext = String(name || '').split('.').pop().toLowerCase();
      const video = type === 'video';
      if (!(video ? ['mp4', 'webm', 'mov'] : ['pdf']).includes(ext)) throw new Fail('Unsupported file type');
      const b = video ? 'mentor-videos' : 'mentor-ebooks';
      const path = `${randomToken(16)}.${ext}`;
      return { path, url: ok(await bucket(b).createSignedUploadUrl(path)).signedUrl };
    },
    async addVideo({ title, description, sectionId, youtube, path }) {
      const t = need(title, 'Title', 160);
      const d = String(description || '').slice(0, 2000);
      const yid = youtube ? youtubeId(youtube) : null;
      if (youtube && !yid) throw new Fail('That is not a YouTube video link');
      if (!yid && !/^[0-9a-f]{32}\.(mp4|webm|mov)$/.test(path || '')) throw new Fail('Add a YouTube link or upload a file');
      const embedding = await embed(`${t}. ${d}`).catch(() => null);
      ok(await db.from('mentor_videos').insert({ title: t, description: d, section_id: sectionId || null, kind: yid ? 'youtube' : 'upload', youtube_id: yid, storage_path: yid ? null : path, embedding }));
      return { ok: true };
    },
    async addEbook({ title, summary, price, currency, fullPath, previewPath }) {
      const cents = Math.round(Number(price) * 100);
      if (!Number.isFinite(cents) || cents < 0) throw new Fail('Enter a valid price');
      for (const p of [fullPath, previewPath]) if (!/^[0-9a-f]{32}\.pdf$/.test(p || '')) throw new Fail('Upload the PDF first');
      const preview = ok(await bucket('mentor-ebooks').download(previewPath));
      const doc = await pdf.PDFDocument.load(await preview.arrayBuffer());
      if (doc.getPageCount() !== 1) throw new Fail('Preview must contain only the first page');
      ok(await db.from('mentor_ebooks').insert({ title: need(title, 'Title', 160), summary: need(summary, 'Summary', 3000), price_cents: cents, currency: String(currency || 'GHS').slice(0, 3).toUpperCase(), full_path: fullPath, preview_path: previewPath }));
      return { ok: true };
    },
    async addRoom({ title, startsAt }) {
      const at = new Date(startsAt);
      if (Number.isNaN(+at)) throw new Fail('Choose a date and time');
      ok(await db.from('mentor_rooms').insert({ title: need(title, 'Title', 160), starts_at: at.toISOString(), slug: `TheMentor-${randomToken(9)}` }));
      return { ok: true };
    },
    async remove({ table, id }) {
      if (!['sections', 'videos', 'ebooks', 'rooms'].includes(table)) throw new Fail('Unknown item');
      ok(await db.from(`mentor_${table}`).delete().eq('id', need(id, 'id')));
      return { ok: true };
    },
    async orders() {
      return { orders: ok(await db.from('mentor_orders').select('id,email,status,downloads,created_at,mentor_ebooks(title,price_cents,currency)').order('created_at', { ascending: false }).limit(200)) };
    },
    async setOrder({ id, status }) {
      if (!['pending', 'paid', 'revoked'].includes(status)) throw new Fail('Unknown status');
      ok(await db.from('mentor_orders').update({ status }).eq('id', need(id, 'id')));
      return { ok: true };
    },
  };

  return async function handle(req) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (req.method !== 'POST') return json({ ok: true, service: 'the-mentor' });
    try {
      const body = await req.json().catch(() => { throw new Fail('Invalid JSON'); });
      const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
      const name = String(body.action);
      if (Object.hasOwn(actions, name)) return json(await actions[name](body, req, ip));
      if (Object.hasOwn(adminActions, name)) return json(await adminActions[name](body, await admin(req)));
      throw new Fail('Unknown action', 404);
    } catch (e) {
      if (!(e instanceof Fail)) console.error(e);
      return json({ error: e instanceof Fail ? e.message : 'Something went wrong' }, e.status || 500);
    }
  };
}
