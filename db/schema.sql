-- 통합대장 Supabase 저장소 구조
-- 원래 Claude 앱의 저장 묶음(contracts, customers, vendors, ledger, meta/settings)을
-- 표 하나(docs)에 "묶음 이름(col) + 문서 번호(id) + 내용(data)"으로 그대로 담는다.

-- 1) 장부를 볼 수 있는 사람 목록 (사장님 계정). 사용자는 이 표를 고칠 수 없다(넣기·고치기 규칙 없음).
create table if not exists public.members (
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.members enable row level security;
drop policy if exists "본인 확인" on public.members;
create policy "본인 확인" on public.members for select to authenticated using (user_id = auth.uid());

create or replace function public.is_member() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid())
$$;

-- 새로 가입한 계정을 자동으로 장부 주인(members)으로 넣지 않는다.
-- (예전에는 "members가 비어 있으면 다음 가입자를 자동 등록"했다. 사장님 계정이 지워져 members가 비면
--  낯선 사람이 가입만으로 장부 주인이 될 수 있어서 2026-12-19에 없앴다.)
-- 장부 주인을 추가하려면 Supabase 관리 화면(SQL)에서 직접 넣는다:
--   insert into public.members (user_id) values ('<계정 id>');
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();

-- 2) 장부 내용
create table if not exists public.docs (
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
alter table public.docs enable row level security;
drop policy if exists "장부 주인만" on public.docs;
create policy "장부 주인만" on public.docs for all to authenticated
  using (public.is_member()) with check (public.is_member());
alter table public.docs replica identity full;

-- 휴대폰과 PC에 바로 반영되도록 실시간 알림을 켠다.
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 3) 첨부 사진·서류 보관함 (비공개, 20MB까지)
-- 받는 파일 종류도 서버(Supabase)에서 정한다: 사진, PDF, 엑셀, 워드, 한글.
-- 웹페이지(HTML)·SVG·스크립트처럼 열면 실행될 수 있는 종류는 받지 않는다.
-- application/octet-stream은 "그냥 파일"(한글 .hwp처럼 종류를 모르는 파일)이며, 브라우저가 열지 않고 내려받기만 한다.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 20971520, array[
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif',
  'application/pdf',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/x-hwp', 'application/haansofthwp', 'application/vnd.hancom.hwp',
  'application/octet-stream'
])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "첨부 보기" on storage.objects;
drop policy if exists "첨부 올리기" on storage.objects;
drop policy if exists "첨부 지우기" on storage.objects;
create policy "첨부 보기" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.is_member());
create policy "첨부 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.is_member());
create policy "첨부 지우기" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and public.is_member());
