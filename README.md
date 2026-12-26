# THE MENTOR

Video lessons in sections (uploads or YouTube), lesson search and AI search, ebooks with a first-page preview and access-code delivery, and scheduled live rooms (Jitsi).

| Path | What |
|---|---|
| `web/` | Vite + React site (Vercel) |
| `supabase/functions/mentor-api/` | API, running live as a Supabase Edge Function |
| `server/node.mjs`, `render.yaml` | The same API for Render |
| `supabase/migrations/` | Database schema |

```bash
npm install && npm test
cd web && npm install && npm run build
```

The site calls the Supabase function by default. Set `VITE_API_URL` to use the Render deployment instead. AI (meaning-based) search runs on Supabase only; Render falls back to text search. Set `YOUTUBE_API_KEY` to include YouTube results inside AI search.

**Admin:** `/#/admin`. The first admin row is inserted by hand in SQL, never committed:

```sql
insert into mentor_admins(username, pass_hash) values ('<name>', extensions.crypt('<password>', extensions.gen_salt('bf', 12)));
```

**Ebook protection:** files sit in private storage, the preview is a separate one-page file, full copies need an access code on an order the admin marked paid, each copy is stamped with the buyer's email, and downloads are capped at 5. No system can stop a buyer from sharing a file they have downloaded.

Payments are confirmed by hand. No card processor is connected.
