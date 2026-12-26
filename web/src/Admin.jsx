import { useCallback, useEffect, useState } from 'react';
import { api, money, put, session } from './api.js';

async function upload(type, file) {
  const r = await api('uploadUrl', { type, name: file.name });
  await put(r.url, file, file.type || (type === 'video' ? 'video/mp4' : 'application/pdf'));
  return r.path;
}
async function firstPage(file) {
  const { PDFDocument } = await import('pdf-lib');
  const src = await PDFDocument.load(await file.arrayBuffer());
  const out = await PDFDocument.create();
  const [p] = await out.copyPages(src, [0]);
  out.addPage(p);
  return new File([await out.save()], 'preview.pdf', { type: 'application/pdf' });
}

export default function Admin() {
  const [signedIn, setIn] = useState(Boolean(session.get()));
  const [data, setData] = useState(null);
  const [orders, setOrders] = useState([]);
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    try { setData(await api('home')); setOrders((await api('orders')).orders); }
    catch (e) { if (e.status === 401) { session.set(''); setIn(false); } setMsg(e.message); }
  }, []);
  useEffect(() => { if (signedIn) load(); }, [signedIn, load]);
  const submit = (fn, done = 'Saved') => async (e) => {
    e.preventDefault();
    const form = e.currentTarget, button = form.querySelector('button');
    button.disabled = true; setMsg('Working…');
    try { await fn(Object.fromEntries(new FormData(form))); form.reset(); setMsg(done); await load(); }
    catch (x) { setMsg(x.message); }
    button.disabled = false;
  };
  const act = (action, body) => api(action, body).then(load, (e) => setMsg(e.message));

  if (!signedIn) return <main className="admin login"><a href="#" className="logo">the<em>mentor</em></a>
    <form className="panel" onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); try { session.set((await api('login', f)).token); setMsg(''); setIn(true); } catch (x) { setMsg(x.message); } }}>
      <h2>Admin sign in</h2><label>Username<input name="username" autoComplete="username" required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label><button>Sign in</button><p className="err" role="alert">{msg}</p></form></main>;

  return <main className="admin">
    <div className="row"><a href="#" className="logo">the<em>mentor</em></a><button className="ghost" onClick={() => { session.set(''); setIn(false); }}>Sign out</button></div>
    <p role="status" className="status">{msg}</p>
    <div className="panels">
      <form className="panel" onSubmit={submit((f) => api('addSection', f))}><h3>New section</h3><label>Title<input name="title" required /></label><button>Add section</button></form>
      <form className="panel" onSubmit={submit(async (f) => api('addVideo', { ...f, file: undefined, path: f.youtube ? null : f.file.size ? await upload('video', f.file) : null }), 'Lesson published')}>
        <h3>Publish a lesson</h3><label>Title<input name="title" required /></label><label>Description<textarea name="description" /></label>
        <label>Section<select name="sectionId"><option value="">None</option>{data?.sections.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
        <label>YouTube link<input name="youtube" placeholder="https://youtu.be/…" /></label><label>or upload a video (max 50 MB)<input name="file" type="file" accept="video/mp4,video/webm,video/quicktime" /></label><button>Publish</button></form>
      <form className="panel" onSubmit={submit(async (f) => api('addEbook', { title: f.title, summary: f.summary, price: f.price, currency: f.currency, fullPath: await upload('ebook', f.file), previewPath: await upload('ebook', await firstPage(f.file)) }), 'Ebook published')}>
        <h3>Publish an ebook</h3><label>Title<input name="title" required /></label><label>Summary<textarea name="summary" required /></label>
        <label>Price<input name="price" type="number" min="0" step="0.01" required /></label><label>Currency<select name="currency"><option>GHS</option><option>USD</option><option>EUR</option><option>GBP</option></select></label>
        <label>PDF (max 25 MB)<input name="file" type="file" accept="application/pdf" required /></label><button>Publish</button></form>
      <form className="panel" onSubmit={submit((f) => api('addRoom', { title: f.title, startsAt: new Date(f.startsAt).toISOString() }))}><h3>Schedule a live room</h3><label>Title<input name="title" required /></label><label>Starts<input name="startsAt" type="datetime-local" required /></label><button>Schedule</button></form>
      <form className="panel" onSubmit={async (e) => { e.preventDefault(); try { await api('changePassword', { password: e.currentTarget.password.value }); session.set(''); setIn(false); setMsg('Password changed. Sign in again.'); } catch (x) { setMsg(x.message); } }}>
        <h3>Change password</h3><label>New password (12+ characters)<input name="password" type="password" minLength="12" autoComplete="new-password" required /></label><button>Change</button></form>
    </div>
    <h2>Orders</h2>
    <ul className="rooms">{orders.map((o) => <li key={o.id}><div><strong>{o.id.slice(0, 8)} · {o.email}</strong><time>{o.mentor_ebooks?.title} · {o.mentor_ebooks && money(o.mentor_ebooks.price_cents, o.mentor_ebooks.currency)} · {o.status} · {o.downloads} downloads</time></div>
      <span>{o.status !== 'paid' && <button onClick={() => act('setOrder', { id: o.id, status: 'paid' })}>Mark paid</button>} {o.status !== 'revoked' && <button className="ghost" onClick={() => act('setOrder', { id: o.id, status: 'revoked' })}>Revoke</button>}</span></li>)}</ul>
    <h2>Published</h2>
    <ul className="rooms">{data && ['sections', 'videos', 'ebooks', 'rooms'].flatMap((t) => data[t].map((x) => <li key={x.id}><div><strong>{x.title}</strong><time>{t.slice(0, -1)}</time></div><button className="ghost" onClick={() => confirm(`Delete “${x.title}”?`) && act('remove', { table: t, id: x.id })}>Delete</button></li>))}</ul>
  </main>;
}
