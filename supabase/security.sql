-- ============================================================
-- 부부 가계부 보안 설정 (RLS)
-- Supabase 대시보드 → SQL Editor 에 전체 붙여넣고 Run.
-- 여러 번 실행해도 안전합니다.
--
-- 결과:
--   - 로그인하지 않은 사용자(공개 키)는 어떤 데이터도 읽거나 쓸 수 없음
--   - 로그인한 사용자는 "자기 커플"의 데이터만 읽고 쓸 수 있음
--   - 프로필은 회원가입 시 DB가 자동 생성 (이메일 인증 전에도 동작)
--   - 커플 생성/연결은 DB 함수로만 가능 (코드 하나에 최대 2명)
--
-- 문제가 생겨 되돌려야 할 때 (임시로 예전처럼 전부 열기):
--   alter table public.<테이블명> disable row level security;
-- ============================================================


-- 1) 내 커플 ID (RLS 정책에서 사용)
create or replace function public.my_couple_id()
returns uuid
language sql stable security definer
set search_path = public
as $$
  select couple_id from public.profiles where id = auth.uid()
$$;


-- 2) 기존 정책 전부 제거 (예전에 열어둔 정책이 남아 있으면 RLS가 무의미해짐)
do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles','couples','transactions','fixed_expenses','categories','couple_settings','budgets','savings')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;


-- 3) profiles: 나와 배우자 프로필만 조회, 내 프로필만 수정 (커플 연결 필드는 수정 불가)
alter table public.profiles enable row level security;

create policy "profiles_select_me_and_partner" on public.profiles
  for select to authenticated
  using (id = auth.uid() or (couple_id is not null and couple_id = public.my_couple_id()));

create policy "profiles_insert_me" on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

create policy "profiles_update_me" on public.profiles
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

revoke update on public.profiles from anon, authenticated;
grant update (nickname, role) on public.profiles to authenticated;


-- 4) couples: 내 커플만 조회. 생성/연결은 아래 함수로만.
alter table public.couples enable row level security;

create policy "couples_select_mine" on public.couples
  for select to authenticated
  using (id = public.my_couple_id());


-- 5) 커플 데이터 테이블: 같은 커플만 읽기/쓰기
do $$
declare t text;
begin
  foreach t in array array['transactions','fixed_expenses','categories','couple_settings','budgets','savings']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format(
        'create policy "couple_members_only" on public.%I for all to authenticated
           using (couple_id = public.my_couple_id())
           with check (couple_id = public.my_couple_id())', t);
    end if;
  end loop;
end $$;


-- 6) 회원가입 시 프로필 자동 생성 (닉네임/역할은 가입 시 metadata로 전달)
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nickname, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nickname', ''),
    coalesce(new.raw_user_meta_data->>'role', 'h')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- 7) 커플 코드 생성
create or replace function public.create_couple()
returns public.couples
language plpgsql security definer
set search_path = public
as $$
declare
  c public.couples;
  v_code text;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.'; end if;
  loop
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.couples where code = v_code);
  end loop;
  insert into public.couples (code) values (v_code) returning * into c;
  update public.profiles set couple_id = c.id where id = auth.uid();
  return c;
end $$;


-- 8) 커플 코드로 연결 (코드 하나에 최대 2명)
create or replace function public.join_couple(p_code text)
returns public.couples
language plpgsql security definer
set search_path = public
as $$
declare c public.couples;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요.'; end if;
  select * into c from public.couples where code = upper(trim(p_code));
  if not found then raise exception '유효하지 않은 코드예요.'; end if;
  if (select count(*) from public.profiles where couple_id = c.id and id <> auth.uid()) >= 2 then
    raise exception '이미 두 명이 연결된 코드예요.';
  end if;
  update public.profiles set couple_id = c.id where id = auth.uid();
  return c;
end $$;

revoke all on function public.create_couple() from public, anon;
revoke all on function public.join_couple(text) from public, anon;
grant execute on function public.create_couple() to authenticated;
grant execute on function public.join_couple(text) to authenticated;
grant execute on function public.my_couple_id() to authenticated;
