-- Ahmed_MKCR migration 003: admins, owner-only role control, summary, daily digest
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- server-side only settings (no policies = nobody reads them from the browser)
alter table public.site_settings add column if not exists resend_key text;
alter table public.site_settings add column if not exists digest_to text;
alter table public.site_settings add column if not exists digest_last_sent timestamptz;
alter table public.site_settings add column if not exists site_url text default 'https://ahmed201027.github.io/Ahmed_MKCR/';

-- admin = owner or admin (moderator kept for old data)
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('owner','admin','moderator')); $$;

-- posts: staff can read all, approve/reject (update). delete stays owner-only.
drop policy if exists "posts read visible" on public.posts;
create policy "posts read visible" on public.posts
  for select using (status = 'approved' or author_id = auth.uid() or public.is_staff());

drop policy if exists "posts owner update" on public.posts;
drop policy if exists "posts staff update" on public.posts;
create policy "posts staff update" on public.posts
  for update using (public.is_staff()) with check (public.is_staff());

-- staff can't change the author of a post
create or replace function public.protect_post_author()
returns trigger language plpgsql as $$
begin
  if new.author_id is distinct from old.author_id then raise exception 'author change not allowed'; end if;
  return new;
end; $$;
drop trigger if exists posts_protect_author on public.posts;
create trigger posts_protect_author before update on public.posts for each row execute function public.protect_post_author();

-- owner-only: add/remove admin by username or email
create or replace function public.set_admin_by_identifier(p_ident text, p_make_admin boolean)
returns text language plpgsql security definer set search_path = public, auth
as $$
declare v_id uuid; v_role text; v_name text; v_n int;
begin
  if not public.is_owner() then raise exception 'not allowed'; end if;
  select count(*) into v_n from public.profiles p join auth.users u on u.id = p.id
   where lower(p.username) = lower(trim(p_ident)) or lower(u.email) = lower(trim(p_ident));
  if v_n = 0 then raise exception 'user not found'; end if;
  if v_n > 1 then raise exception 'more than one match, use the email'; end if;
  select p.id, p.role, p.username into v_id, v_role, v_name
    from public.profiles p join auth.users u on u.id = p.id
   where lower(p.username) = lower(trim(p_ident)) or lower(u.email) = lower(trim(p_ident));
  if v_role = 'owner' or v_id = auth.uid() then raise exception 'cannot change the owner'; end if;
  update public.profiles set role = case when p_make_admin then 'admin' else 'user' end where id = v_id;
  return v_name;
end; $$;
revoke execute on function public.set_admin_by_identifier(text, boolean) from public, anon;
grant execute on function public.set_admin_by_identifier(text, boolean) to authenticated;

-- raw digest data (internal)
create or replace function public.digest_data(p_since timestamptz)
returns jsonb language sql stable security definer set search_path = public, auth
as $$
  select jsonb_build_object(
    'since', p_since,
    'signups', coalesce((select jsonb_agg(jsonb_build_object('username', p.username, 'email', u.email, 'created_at', p.created_at) order by p.created_at)
       from public.profiles p join auth.users u on u.id = p.id where p.created_at > p_since), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'edition', x.edition, 'status', x.status, 'uploader', pr.username, 'created_at', x.created_at) order by x.created_at)
       from public.posts x join public.profiles pr on pr.id = x.author_id where x.created_at > p_since), '[]'::jsonb)
  );
$$;
revoke execute on function public.digest_data(timestamptz) from public, anon, authenticated;

-- summary for the admin panel (staff only)
create or replace function public.admin_summary(p_hours int default 24)
returns jsonb language plpgsql stable security definer set search_path = public, auth
as $$
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  return public.digest_data(now() - make_interval(hours => greatest(1, least(coalesce(p_hours,24), 720))));
end; $$;
revoke execute on function public.admin_summary(int) from public, anon;
grant execute on function public.admin_summary(int) to authenticated;

-- html escape
create or replace function public.esc_html(t text)
returns text language sql immutable as $$
  select replace(replace(replace(replace(replace(coalesce(t,''),'&','&amp;'),'<','&lt;'),'>','&gt;'),'"','&quot;'),'''','&#39;');
$$;
revoke execute on function public.esc_html(text) from public, anon, authenticated;

-- build + send the daily digest. Skips when nothing is new. Never includes passwords.
create or replace function public.send_daily_digest(p_force boolean default false)
returns text language plpgsql security definer set search_path = public, auth, extensions
as $$
declare s record; d jsonb; since timestamptz; n_su int; n_po int; html text := ''; r jsonb; rid bigint;
begin
  select * into s from public.site_settings where id = 1;
  if s.resend_key is null or s.digest_to is null then return 'not configured'; end if;
  since := coalesce(s.digest_last_sent, now() - interval '24 hours');
  d := public.digest_data(since);
  n_su := jsonb_array_length(d->'signups'); n_po := jsonb_array_length(d->'posts');
  if n_su = 0 and n_po = 0 and not p_force then return 'nothing new'; end if;

  html := '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#0f1117;color:#e8eaf0;padding:20px;max-width:640px;margin:auto;border-radius:12px">'
    || '<h2 style="margin:0 0 4px">Ahmed_MKCR | ملخص اليوم</h2>'
    || '<p style="color:#9aa3b5;margin:0 0 16px">من ' || to_char(since at time zone 'Africa/Cairo','YYYY-MM-DD HH24:MI') || ' لحد دلوقتي</p>'
    || '<h3>تسجيلات جديدة (' || n_su || ')</h3>';
  if n_su = 0 then html := html || '<p style="color:#9aa3b5">مفيش تسجيلات جديدة.</p>';
  else
    html := html || '<table style="width:100%;border-collapse:collapse;font-size:14px"><tr style="color:#9aa3b5"><td>الاسم</td><td>الإيميل</td><td>الوقت</td></tr>';
    for r in select * from jsonb_array_elements(d->'signups') loop
      html := html || '<tr style="border-top:1px solid #2a2f3d"><td style="padding:6px 0">' || public.esc_html(r->>'username') || '</td><td dir="ltr" style="text-align:right">' || public.esc_html(r->>'email') || '</td><td>' || to_char((r->>'created_at')::timestamptz at time zone 'Africa/Cairo','HH24:MI') || '</td></tr>';
    end loop;
    html := html || '</table>';
  end if;
  html := html || '<details style="margin-top:18px;background:#181c27;border-radius:8px;padding:10px"><summary style="cursor:pointer;font-weight:bold">▼ ' || n_po || ' مود اترفع النهاردة (اضغط للتفاصيل)</summary><ul style="padding-right:18px">';
  for r in select * from jsonb_array_elements(d->'posts') loop
    html := html || '<li style="margin:6px 0"><a style="color:#6fd38a" href="' || public.esc_html(s.site_url) || 'post.html?id=' || (r->>'id') || '">' || public.esc_html(r->>'title') || '</a> | '
      || public.esc_html(case r->>'edition' when 'java' then 'Java' else 'Bedrock' end) || ' | ' || public.esc_html(r->>'uploader') || ' | ' || public.esc_html(case r->>'status' when 'pending' then 'بانتظار المراجعة' when 'approved' then 'منشور' else 'مرفوض' end) || '</li>';
  end loop;
  html := html || '</ul></details>';
  -- fallback for mail clients without <details> support: plain list under the summary line
  html := html || '<p style="color:#9aa3b5;font-size:12px;margin-top:14px">لو الإيميل مش بيفتح القائمة: المودات اتذكرت فوق كلها (' || n_po || ').</p></div>';

  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization','Bearer '||s.resend_key,'Content-Type','application/json'),
    body := jsonb_build_object('from','Ahmed_MKCR <onboarding@resend.dev>','to',jsonb_build_array(s.digest_to),
      'subject','Ahmed_MKCR | ' || n_su || ' تسجيل، ' || n_po || ' مود','html',html)
  ) into rid;
  update public.site_settings set digest_last_sent = now() where id = 1;
  return 'sent request ' || rid;
end; $$;
revoke execute on function public.send_daily_digest(boolean) from public, anon, authenticated;
