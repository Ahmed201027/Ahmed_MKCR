-- Ahmed_MKCR — ترقية 002: فصل Java عن Bedrock + ملفات كبيرة برابط خارجي + فيديو يوتيوب
-- شغّل الملف ده مرة واحدة في Supabase → SQL Editor.

alter table public.posts add column if not exists edition text not null default 'bedrock';
alter table public.posts add column if not exists external_url text;
alter table public.posts add column if not exists video_url text;

alter table public.posts drop constraint if exists posts_edition_check;
alter table public.posts add constraint posts_edition_check check (edition in ('java', 'bedrock'));

create index if not exists posts_edition_idx on public.posts (edition, status, created_at desc);
