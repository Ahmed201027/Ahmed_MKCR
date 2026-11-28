-- ============================================================================
--  Ahmed_MKCR — إعداد قاعدة البيانات على Supabase
--  شغّل الملف ده كامل مرة واحدة: Supabase Dashboard → SQL Editor → New query → Run
--
--  ⚠️ قبل التشغيل: غيّر الإيميل في السطر اللي مكتوب جنبه  <<< OWNER_EMAIL
--     حط نفس الإيميل اللي هتسجل بيه في الموقع، وهو اللي هيبقى المالك الوحيد.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0) إعدادات الموقع (إيميل المالك)
-- ---------------------------------------------------------------------------
create table if not exists public.site_settings (
  id          int primary key default 1 check (id = 1),
  owner_email text not null,
  created_at  timestamptz not null default now()
);

insert into public.site_settings (id, owner_email)
values (1, 'OWNER_EMAIL_HERE')          -- <<< OWNER_EMAIL
on conflict (id) do update set owner_email = excluded.owner_email;

alter table public.site_settings enable row level security;
-- مفيش أي policy: مفيش حد يقرأ أو يكتب الجدول ده من المتصفح.
-- الدوال اللي تحت بس (security definer) هي اللي بتقرأه.

-- ---------------------------------------------------------------------------
-- 1) الملفات الشخصية + الرتب
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null check (char_length(username) between 3 and 24),
  role       text not null default 'user' check (role in ('owner', 'admin', 'moderator', 'user')),
  created_at timestamptz not null default now()
);

create unique index if not exists profiles_username_key on public.profiles (lower(username));
-- مالك واحد بس في الموقع كله
create unique index if not exists profiles_single_owner on public.profiles ((role)) where role = 'owner';

-- هل اللي بيكلمنا هو المالك؟
create or replace function public.is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'owner'
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('owner', 'admin', 'moderator')
  );
$$;

-- إنشاء بروفايل تلقائي مع كل تسجيل، وتحديد المالك بالإيميل
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_owner_email text;
  v_username    text;
  v_role        text := 'user';
begin
  select owner_email into v_owner_email from public.site_settings where id = 1;

  v_username := coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''), split_part(new.email, '@', 1));
  if char_length(v_username) < 3 then
    v_username := v_username || '_' || substr(new.id::text, 1, 4);
  end if;

  if v_owner_email is not null and lower(new.email) = lower(v_owner_email) then
    v_role := 'owner';
  end if;

  begin
    insert into public.profiles (id, username, role)
    values (new.id, left(v_username, 24), v_role);
  exception when unique_violation then
    insert into public.profiles (id, username, role)
    values (new.id, left(v_username, 17) || '_' || substr(new.id::text, 1, 5), v_role);
  end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- منع أي حد يغيّر رتبته بنفسه (الرتبة بتتغير من دالة المالك بس)
create or replace function public.protect_role()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_owner() then
    raise exception 'role change not allowed';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_role on public.profiles;
create trigger profiles_protect_role
  before update on public.profiles
  for each row execute function public.protect_role();

-- المالك بس هو اللي يرقّي/ينزّل رتبة حد، وميقدرش يرقّي حد لـ owner
create or replace function public.set_user_role(target_id uuid, new_role text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_owner() then
    raise exception 'not allowed';
  end if;
  if new_role not in ('admin', 'moderator', 'user') then
    raise exception 'bad role';
  end if;
  if target_id = auth.uid() then
    raise exception 'cannot change own role';
  end if;
  update public.profiles set role = new_role where id = target_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2) الأقسام
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (char_length(name) between 2 and 30),
  slug       text not null unique check (char_length(slug) between 1 and 60),
  created_at timestamptz not null default now()
);

insert into public.categories (name, slug) values
  ('بنايات', 'builds'),
  ('مغامرات', 'adventure'),
  ('أدوات', 'tools'),
  ('باقات مودات', 'modpacks')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 3) البوستات
-- ---------------------------------------------------------------------------
create table if not exists public.posts (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(title) between 4 and 120),
  body           text not null check (char_length(body) between 20 and 8000),
  category_id    uuid references public.categories (id) on delete set null,
  author_id      uuid not null references public.profiles (id) on delete cascade,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  images         text[] not null default '{}',
  video_path     text,
  mod_path       text,
  mod_name       text,
  mod_size       bigint not null default 0 check (mod_size >= 0),
  edition        text not null default 'bedrock' check (edition in ('java', 'bedrock')),
  external_url   text,
  video_url      text,
  downloads      int not null default 0,
  likes_count    int not null default 0,
  comments_count int not null default 0,
  review_note    text,
  created_at     timestamptz not null default now(),
  published_at   timestamptz
);

create index if not exists posts_status_created_idx on public.posts (status, created_at desc);
create index if not exists posts_category_idx on public.posts (category_id);
create index if not exists posts_edition_idx on public.posts (edition, status, created_at desc);
create index if not exists posts_author_idx on public.posts (author_id);

-- ---------------------------------------------------------------------------
-- 4) التعليقات والإعجابات
-- ---------------------------------------------------------------------------
create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments (post_id, created_at);

create table if not exists public.likes (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- عدّادات تلقائية لللايكات والتعليقات
create or replace function public.bump_counts()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_table_name = 'likes' then
    if tg_op = 'INSERT' then
      update public.posts set likes_count = likes_count + 1 where id = new.post_id;
    elsif tg_op = 'DELETE' then
      update public.posts set likes_count = greatest(likes_count - 1, 0) where id = old.post_id;
    end if;
  elsif tg_table_name = 'comments' then
    if tg_op = 'INSERT' then
      update public.posts set comments_count = comments_count + 1 where id = new.post_id;
    elsif tg_op = 'DELETE' then
      update public.posts set comments_count = greatest(comments_count - 1, 0) where id = old.post_id;
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists likes_count_trg on public.likes;
create trigger likes_count_trg
  after insert or delete on public.likes
  for each row execute function public.bump_counts();

drop trigger if exists comments_count_trg on public.comments;
create trigger comments_count_trg
  after insert or delete on public.comments
  for each row execute function public.bump_counts();

-- عدّاد التحميلات (أي زائر يقدر يزوّده، على بوست منشور بس)
create or replace function public.increment_downloads(p_post_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update public.posts
     set downloads = downloads + 1
   where id = p_post_id and status = 'approved';
end;
$$;

-- ---------------------------------------------------------------------------
-- 5) Row Level Security — القواعد الحقيقية للصلاحيات
-- ---------------------------------------------------------------------------
alter table public.profiles   enable row level security;
alter table public.categories enable row level security;
alter table public.posts      enable row level security;
alter table public.comments   enable row level security;
alter table public.likes      enable row level security;

-- profiles
drop policy if exists "profiles read all" on public.profiles;
create policy "profiles read all" on public.profiles
  for select using (true);

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles owner update" on public.profiles;
create policy "profiles owner update" on public.profiles
  for update using (public.is_owner()) with check (public.is_owner());

drop policy if exists "profiles owner delete" on public.profiles;
create policy "profiles owner delete" on public.profiles
  for delete using (public.is_owner());

-- categories
drop policy if exists "categories read all" on public.categories;
create policy "categories read all" on public.categories
  for select using (true);

drop policy if exists "categories owner insert" on public.categories;
create policy "categories owner insert" on public.categories
  for insert to authenticated with check (public.is_owner());

drop policy if exists "categories owner update" on public.categories;
create policy "categories owner update" on public.categories
  for update using (public.is_owner()) with check (public.is_owner());

drop policy if exists "categories owner delete" on public.categories;
create policy "categories owner delete" on public.categories
  for delete using (public.is_owner());

-- posts: القراءة للمنشور، أو لصاحب البوست، أو للمالك
drop policy if exists "posts read visible" on public.posts;
create policy "posts read visible" on public.posts
  for select using (status = 'approved' or author_id = auth.uid() or public.is_owner());

-- أي مستخدم مسجل يقدر يضيف بوست، وبحالة pending بس (مستحيل ينشر نفسه)
drop policy if exists "posts insert own pending" on public.posts;
create policy "posts insert own pending" on public.posts
  for insert to authenticated
  with check (author_id = auth.uid() and status = 'pending');

-- المالك ينشر موداته على طول: يقدر يضيف بوست بأي حالة (approved) من غير مراجعة
drop policy if exists "posts insert owner" on public.posts;
create policy "posts insert owner" on public.posts
  for insert to authenticated
  with check (public.is_owner() and author_id = auth.uid());

-- التعديل والموافقة والرفض والحذف: المالك بس
drop policy if exists "posts owner update" on public.posts;
create policy "posts owner update" on public.posts
  for update using (public.is_owner()) with check (public.is_owner());

drop policy if exists "posts owner delete" on public.posts;
create policy "posts owner delete" on public.posts
  for delete using (public.is_owner());

-- comments
drop policy if exists "comments read visible" on public.comments;
create policy "comments read visible" on public.comments
  for select using (
    exists (
      select 1 from public.posts p
      where p.id = comments.post_id
        and (p.status = 'approved' or p.author_id = auth.uid() or public.is_owner())
    )
  );

drop policy if exists "comments insert own" on public.comments;
create policy "comments insert own" on public.comments
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.posts p
      where p.id = comments.post_id
        and (p.status = 'approved' or p.author_id = auth.uid() or public.is_owner())
    )
  );

drop policy if exists "comments delete own or owner" on public.comments;
create policy "comments delete own or owner" on public.comments
  for delete using (author_id = auth.uid() or public.is_owner());

-- likes
drop policy if exists "likes read all" on public.likes;
create policy "likes read all" on public.likes
  for select using (true);

drop policy if exists "likes insert own" on public.likes;
create policy "likes insert own" on public.likes
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.posts p where p.id = likes.post_id and p.status = 'approved')
  );

drop policy if exists "likes delete own" on public.likes;
create policy "likes delete own" on public.likes
  for delete using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 6) التخزين (Storage): bucket للصور والفيديو، وbucket لملفات المودات
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media', 'media', true, 26214400,
   array['image/jpeg', 'image/png', 'image/webp', 'video/mp4']),
  ('mods', 'mods', true, 52428800,
   array['application/zip', 'application/x-zip-compressed', 'application/octet-stream'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- قراءة عامة (عشان التحميل المباشر يشتغل من غير تسجيل)
drop policy if exists "media public read" on storage.objects;
create policy "media public read" on storage.objects
  for select using (bucket_id = 'media');

drop policy if exists "mods public read" on storage.objects;
create policy "mods public read" on storage.objects
  for select using (bucket_id = 'mods');

-- الرفع: كل مستخدم يرفع في فولدر باسمه بس
drop policy if exists "media upload own folder" on storage.objects;
create policy "media upload own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "mods upload own folder" on storage.objects;
create policy "mods upload own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'mods' and (storage.foldername(name))[1] = auth.uid()::text);

-- الحذف: صاحب الملف أو المالك
drop policy if exists "media delete own or owner" on storage.objects;
create policy "media delete own or owner" on storage.objects
  for delete using (
    bucket_id = 'media'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_owner())
  );

drop policy if exists "mods delete own or owner" on storage.objects;
create policy "mods delete own or owner" on storage.objects
  for delete using (
    bucket_id = 'mods'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_owner())
  );

-- ---------------------------------------------------------------------------
-- 7) الصلاحيات (grants) — Supabase بيعملها افتراضيًا، ودي للتأكيد
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.categories, public.posts, public.comments, public.likes to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.posts, public.categories, public.comments, public.likes to authenticated;
grant delete on public.profiles to authenticated;
grant execute on function public.increment_downloads(uuid) to anon, authenticated;
grant execute on function public.set_user_role(uuid, text) to authenticated;
grant execute on function public.is_owner() to anon, authenticated;
grant execute on function public.is_staff() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8) تحقق سريع (اختياري): نفّذ الاستعلامات دي بعد أول تسجيل دخول
-- ---------------------------------------------------------------------------
-- select id, username, role from public.profiles;                 -- لازم تلاقي حسابك role = owner
-- select count(*) from public.posts;                              -- 0 في الأول
-- select id, name, public from storage.buckets where id in ('media','mods');
