create extension if not exists pgcrypto with schema extensions;
create extension if not exists vector with schema extensions;

create table public.mentor_admins (id uuid primary key default gen_random_uuid(), username text unique not null, pass_hash text not null);
create table public.mentor_sessions (token_hash text primary key, admin_id uuid not null references public.mentor_admins on delete cascade, expires_at timestamptz not null);
create table public.mentor_attempts (id bigint generated always as identity primary key, ip text not null, kind text not null, at timestamptz not null default now());
create index mentor_attempts_at on public.mentor_attempts (kind, at);
create table public.mentor_sections (id uuid primary key default gen_random_uuid(), title text not null, position int not null default 0, created_at timestamptz not null default now());
create table public.mentor_videos (
  id uuid primary key default gen_random_uuid(),
  section_id uuid references public.mentor_sections on delete set null,
  title text not null, description text not null default '',
  kind text not null check (kind in ('upload','youtube')),
  youtube_id text, storage_path text,
  embedding extensions.vector(384),
  created_at timestamptz not null default now());
create table public.mentor_ebooks (
  id uuid primary key default gen_random_uuid(),
  title text not null, summary text not null default '',
  price_cents int not null check (price_cents >= 0), currency text not null default 'GHS',
  full_path text not null, preview_path text not null,
  created_at timestamptz not null default now());
create table public.mentor_orders (
  id uuid primary key default gen_random_uuid(),
  ebook_id uuid not null references public.mentor_ebooks on delete cascade,
  email text not null, code_hash text not null unique,
  status text not null default 'pending' check (status in ('pending','paid','revoked')),
  downloads int not null default 0, created_at timestamptz not null default now());
create table public.mentor_rooms (id uuid primary key default gen_random_uuid(), title text not null, starts_at timestamptz not null, slug text not null, created_at timestamptz not null default now());

-- Row level security on, no policies: only the server (service role) can read or write.
do $$ declare t text; begin
  foreach t in array array['admins','sessions','attempts','sections','videos','ebooks','orders','rooms'] loop
    execute format('alter table public.mentor_%I enable row level security', t);
    execute format('revoke all on public.mentor_%I from anon, authenticated', t);
  end loop;
end $$;

create function public.mentor_check_login(u text, p text) returns uuid language sql security definer set search_path = '' as
$$ select id from public.mentor_admins where username = u and pass_hash = extensions.crypt(p, pass_hash) $$;
create function public.mentor_set_password(a uuid, p text) returns void language sql security definer set search_path = '' as
$$ update public.mentor_admins set pass_hash = extensions.crypt(p, extensions.gen_salt('bf', 12)) where id = a $$;

create function public.mentor_search(q text, e extensions.vector(384) default null)
returns table (id uuid, title text, description text, kind text, youtube_id text, section_id uuid, score real)
language sql stable security definer set search_path = public, extensions as $$
  select * from (
    select v.id, v.title, v.description, v.kind, v.youtube_id, v.section_id,
      (ts_rank(to_tsvector('simple', v.title || ' ' || v.description), websearch_to_tsquery('simple', q))
       + case when v.title ilike '%' || q || '%' then 1 when v.description ilike '%' || q || '%' then 0.5 else 0 end
       + case when e is null or v.embedding is null then 0 else greatest(0, 1 - (v.embedding <=> e) - 0.75) * 3 end)::real as score
    from public.mentor_videos v) s
  where s.score > 0 order by s.score desc limit 30 $$;

revoke execute on function public.mentor_check_login(text,text), public.mentor_set_password(uuid,text), public.mentor_search(text,extensions.vector) from public, anon, authenticated;
grant execute on function public.mentor_check_login(text,text), public.mentor_set_password(uuid,text), public.mentor_search(text,extensions.vector) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('mentor-videos','mentor-videos', false, 52428800, array['video/mp4','video/webm','video/quicktime']),
  ('mentor-ebooks','mentor-ebooks', false, 26214400, array['application/pdf'])
on conflict (id) do nothing;
