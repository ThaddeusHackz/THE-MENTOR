// Render (or any Node host) entry point for the same API.
import http from 'node:http';
import { createClient } from '@supabase/supabase-js';
import * as pdf from 'pdf-lib';
import { createHandler } from '../supabase/functions/mentor-api/handler.js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, PORT = 8787 } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const handle = createHandler({ db, pdf, env: process.env });

http.createServer(async (req, res) => {
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > 1e6) return res.writeHead(413).end(); chunks.push(c); }
  const headers = { ...req.headers, 'x-forwarded-for': String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').pop().trim() };
  const r = await handle(new Request(`http://x${req.url}`, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log(`the-mentor api on :${PORT}`));
