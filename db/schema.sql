-- 통합대장 Supabase 저장소 구조
-- 원래 Claude 앱의 저장 묶음(contracts, customers, vendors, ledger, meta/settings)을
-- 표 하나(docs)에 "묶음 이름(col) + 문서 번호(id) + 내용(data)"으로 그대로 담는다.

-- 1) 장부를 볼 수 있는 사람 목록: 맨 처음 가입한 사람(사장님)만 자동으로 들어간다.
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

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 아직 아무도 없을 때 가입한 첫 사람만 장부 주인으로 등록한다. 그 뒤 가입자는 장부를 볼 수 없다.
  if not exists (select 1 from public.members) then
    insert into public.members (user_id) values (new.id);
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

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
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 20971520)
on conflict (id) do nothing;

drop policy if exists "첨부 보기" on storage.objects;
drop policy if exists "첨부 올리기" on storage.objects;
drop policy if exists "첨부 지우기" on storage.objects;
create policy "첨부 보기" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.is_member());
create policy "첨부 올리기" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.is_member());
create policy "첨부 지우기" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and public.is_member());
