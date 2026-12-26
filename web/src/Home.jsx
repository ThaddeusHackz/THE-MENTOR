import { useEffect, useMemo, useRef, useState } from 'react';
import { api, money } from './api.js';
import { Aurora, Reveal, tilt } from './fx.jsx';

function Modal({ onClose, label, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} aria-label={label} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
    <button className="x" onClick={() => ref.current.close()} aria-label="Close">×</button>{children}</dialog>;
}

function Video({ v, onPlay }) {
  return <button className="card video" onClick={() => onPlay(v)} {...tilt}>
    <span className="thumb" style={v.youtube_id ? { backgroundImage: `url(https://i.ytimg.com/vi/${v.youtube_id}/hqdefault.jpg)` } : undefined}><i>▶</i></span>
    <strong>{v.title}</strong><small>{v.description}</small></button>;
}

function Player({ v, onClose }) {
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { if (!v.youtube_id) api('play', { id: v.id }).then((r) => setUrl(r.url), (e) => setErr(e.message)); }, [v]);
  return <Modal onClose={onClose} label={v.title}>
    {v.youtube_id
      ? <iframe title={v.title} src={`https://www.youtube-nocookie.com/embed/${v.youtube_id}?autoplay=1`} allow="autoplay; encrypted-media; fullscreen" />
      : url ? <video src={url} controls autoPlay controlsList="nodownload" /> : <p>{err || 'Loading…'}</p>}
    <h3>{v.title}</h3><p>{v.description}</p></Modal>;
}

function Book({ b }) {
  const [mode, setMode] = useState(null);
  const [preview, setPreview] = useState('');
  const [order, setOrder] = useState(null);
  const [err, setErr] = useState('');
  const run = (fn) => { setErr(''); fn().catch((e) => setErr(e.message)); };
  return <article className="card book" {...tilt}>
    <div className="cover"><span>{b.title}</span></div>
    <h3>{b.title}</h3><p>{b.summary}</p>
    <div className="row"><b>{money(b.price_cents, b.currency)}</b>
      <button className="ghost" onClick={() => run(async () => { setPreview((await api('preview', { id: b.id })).url); setMode('preview'); })}>Preview page 1</button>
      <button onClick={() => setMode('buy')}>Buy</button></div>
    {err && <p className="err" role="alert">{err}</p>}
    {mode && <Modal onClose={() => setMode(null)} label={b.title}>
      {mode === 'preview' ? <><iframe title="First page preview" src={`${preview}#toolbar=0`} className="pdf" /><a href={preview} target="_blank" rel="noreferrer">Open preview in a new tab</a></>
        : order ? <><h3>Order {order.orderRef} received</h3><p>Pay the mentor {money(b.price_cents, b.currency)} and quote <b>{order.orderRef}</b>. Save this access code now. It is shown only once.</p><code className="code">{order.code}</code><p>After payment is confirmed, enter the code under “Get your book”.</p></>
        : <form onSubmit={(e) => { e.preventDefault(); const email = e.target.email.value; run(async () => setOrder(await api('order', { ebookId: b.id, email }))); }}>
          <h3>Buy “{b.title}”</h3><label>Your email<input name="email" type="email" required /></label><button>Create order</button>{err && <p className="err">{err}</p>}</form>}
    </Modal>}
  </article>;
}

export default function Home() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [ai, setAi] = useState(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [play, setPlay] = useState(null);
  const [dl, setDl] = useState('');
  const [link, setLink] = useState('');
  useEffect(() => { api('home').then(setData, (e) => setErr(e.message)); }, []);
  useEffect(() => {
    const k = (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setAiOpen(true); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? data?.videos.filter((v) => words.every((w) => `${v.title} ${v.description}`.toLowerCase().includes(w))) : null;
  }, [q, data]);
  const groups = data && [...data.sections, { id: null, title: 'More lessons' }]
    .map((s) => ({ ...s, videos: data.videos.filter((v) => v.section_id === s.id) })).filter((s) => s.videos.length);

  async function askAi(e) {
    e.preventDefault();
    const text = e.target.q.value.trim();
    if (!text) return;
    setBusy(true);
    try { setAi({ q: text, ...(await api('search', { q: text })) }); } catch (x) { setAi({ q: text, error: x.message, results: [], youtube: [] }); }
    setBusy(false);
  }

  return <>
    <nav><a href="#" className="logo">the<em>mentor</em></a>
      <div><a href="#lessons" onClick={(e) => { e.preventDefault(); document.getElementById('lessons').scrollIntoView(); }}>Lessons</a>
        <a href="#books" onClick={(e) => { e.preventDefault(); document.getElementById('books').scrollIntoView(); }}>Ebooks</a>
        <a href="#live" onClick={(e) => { e.preventDefault(); document.getElementById('live').scrollIntoView(); }}>Live</a>
        <a href="#/admin">Admin</a></div></nav>
    <header><Aurora />
      <h1>{'Learn from someone who has'.split(' ').map((w, i) => <span key={i} style={{ animationDelay: `${i * 90}ms` }}>{w} </span>)}<em>walked it.</em></h1>
      <p>Video lessons, books and live rooms from your mentor.</p>
      <div className="search"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lessons…" aria-label="Search lessons" />
        <button className="spark" onClick={() => setAiOpen(true)}>✦ AI search</button></div>
    </header>
    <main>
      {err && <p className="err" role="alert">{err}</p>}
      {!data && !err && <div className="grid">{[0, 1, 2].map((i) => <div key={i} className="skeleton" />)}</div>}
      <section id="lessons">
        {found ? <><h2>{found.length} result{found.length === 1 ? '' : 's'}</h2><div className="grid">{found.map((v) => <Video key={v.id} v={v} onPlay={setPlay} />)}</div></>
          : groups?.length ? groups.map((s) => <Reveal key={s.id}><h2>{s.title}</h2><div className="grid">{s.videos.map((v) => <Video key={v.id} v={v} onPlay={setPlay} />)}</div></Reveal>)
          : data && <p className="empty">No lessons yet. The first ones will appear here.</p>}
      </section>
      <section id="books"><Reveal><h2>Ebooks</h2>
        {data?.ebooks.length ? <div className="grid">{data.ebooks.map((b) => <Book key={b.id} b={b} />)}</div> : <p className="empty">No books published yet.</p>}
        <form className="get" onSubmit={(e) => { e.preventDefault(); setLink(''); setDl('Preparing your copy…'); api('download', { code: e.target.code.value.trim() }).then((r) => { setLink(r.url); setDl(''); }, (x) => setDl(x.message)); }}>
          <label>Get your book<input name="code" placeholder="Access code" required autoComplete="off" /></label><button>Unlock</button>
          <span role="status">{dl}{link && <a href={link}>Download your copy (link lasts 2 minutes)</a>}</span></form>
      </Reveal></section>
      <section id="live"><Reveal><h2>Live rooms</h2>
        {data?.rooms.length ? <ul className="rooms">{data.rooms.map((r) => <li key={r.id}><div><strong>{r.title}</strong><time>{new Date(r.starts_at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}</time></div>
          <a className="btn" href={`https://meet.jit.si/${encodeURIComponent(r.slug)}`} target="_blank" rel="noreferrer">Join room</a></li>)}</ul> : <p className="empty">No live sessions scheduled.</p>}
      </Reveal></section>
    </main>
    <footer>The Mentor</footer>
    {aiOpen && <Modal onClose={() => setAiOpen(false)} label="AI search">
      <form onSubmit={askAi} className="search"><input name="q" autoFocus placeholder="What do you want to learn?" aria-label="Ask" /><button className="spark">{busy ? '…' : 'Ask'}</button></form>
      {ai && <>{ai.error && <p className="err">{ai.error}</p>}
        <p>{ai.results.length ? `Closest lessons for “${ai.q}”` : `Nothing here yet for “${ai.q}”.`}</p>
        <div className="grid small">{[...ai.results, ...ai.youtube.map((y) => ({ ...y, id: y.youtube_id, description: 'From YouTube' }))].map((v) => <Video key={v.id} v={v} onPlay={(x) => { setPlay(x); }} />)}</div>
        <a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(ai.q)}`} target="_blank" rel="noreferrer">Search YouTube for this ↗</a></>}
    </Modal>}
    {play && <Player v={play} onClose={() => setPlay(null)} />}
  </>;
}
