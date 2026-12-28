-- migration-004-games.sql
-- قسم الألعاب والتطبيقات على نفس الموقع: جدول + عدّاد تحميل + bucketين + سياسات RLS.
-- يتنفّذ مرة واحدة من SQL Editor في مشروع Supabase. آمن للتشغيل أكتر من مرة.

-- 1) الجدول
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('game','app')),
  title text not null check (char_length(title) between 4 and 120),
  description text not null check (char_length(description) between 20 and 8000),
  category text not null default 'عام' check (char_length(category) between 1 and 40),
  version text not null default '1.0' check (char_length(version) between 1 and 20),
  cover_path text,
  shots text[] not null default '{}',
  code text,
  file_path text,
  file_name text,
  file_size bigint not null default 0 check (file_size >= 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text,
  downloads integer not null default 0,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  constraint games_payload check (
    (kind = 'game' and code is not null and char_length(code) between 100 and 2000000)
    or (kind = 'app' and file_path is not null)
  )
);

create index if not exists games_status_created_idx on public.games (status, created_at desc);
create index if not exists games_owner_idx on public.games (owner_id);
create index if not exists games_kind_idx on public.games (kind);

alter table public.games enable row level security;

-- 2) السياسات
drop policy if exists "games read approved" on public.games;
create policy "games read approved" on public.games
  for select using (status = 'approved' or owner_id = auth.uid() or public.is_staff());

drop policy if exists "games insert own pending" on public.games;
create policy "games insert own pending" on public.games
  for insert to authenticated
  with check (owner_id = auth.uid() and status = 'pending');

drop policy if exists "games owner update own pending" on public.games;
create policy "games owner update own pending" on public.games
  for update to authenticated
  using (owner_id = auth.uid() and status = 'pending')
  with check (owner_id = auth.uid() and status = 'pending');

drop policy if exists "games staff update" on public.games;
create policy "games staff update" on public.games
  for update to authenticated
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists "games owner or staff delete" on public.games;
create policy "games owner or staff delete" on public.games
  for delete to authenticated
  using (owner_id = auth.uid() or public.is_staff());

-- 3) عدّاد التحميلات (لعبة/تطبيق منشور بس)
create or replace function public.increment_game_downloads(p_game_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.games
     set downloads = downloads + 1
   where id = p_game_id and status = 'approved';
$$;

revoke all on function public.increment_game_downloads(uuid) from public;
grant execute on function public.increment_game_downloads(uuid) to anon, authenticated;

-- 4) التخزين: bucket للصور (عام) وbucket للتطبيقات (عام، لأن التطبيق بيتحمّل)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('games-media', 'games-media', true, 5242880,
   array['image/jpeg','image/png','image/webp']),
  ('game-apps', 'game-apps', true, 52428800,
   array['application/vnd.android.package-archive','application/zip','application/octet-stream'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "games media public read" on storage.objects;
create policy "games media public read" on storage.objects
  for select using (bucket_id = 'games-media');

drop policy if exists "games media upload own folder" on storage.objects;
create policy "games media upload own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'games-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "games media delete own or staff" on storage.objects;
create policy "games media delete own or staff" on storage.objects
  for delete to authenticated
  using (bucket_id = 'games-media'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));

drop policy if exists "game apps public read" on storage.objects;
create policy "game apps public read" on storage.objects
  for select using (bucket_id = 'game-apps');

drop policy if exists "game apps upload own folder" on storage.objects;
create policy "game apps upload own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'game-apps' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "game apps delete own or staff" on storage.objects;
create policy "game apps delete own or staff" on storage.objects
  for delete to authenticated
  using (bucket_id = 'game-apps'
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));

-- 5) فحص سريع بعد التنفيذ
-- select id, name, public from storage.buckets where id in ('games-media','game-apps');
-- select relrowsecurity from pg_class where relname = 'games';
