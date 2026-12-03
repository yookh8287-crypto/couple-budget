-- 카테고리 합치기 (Supabase SQL Editor에 전체 붙여넣고 Run. 여러 번 실행해도 안전)
--   의료 → 건강 / 구독, 교육 → 여가 / 상여금 → 급여 / 이자, 용돈 → 기타수입
-- 바꾸기 전 카테고리는 backup 스키마에 보관합니다. (앱에서는 접근 불가)
-- 되돌리는 방법은 맨 아래에 있습니다.

begin;

-- 1) 백업
create schema if not exists backup;
create table if not exists backup.transactions_category as
  select id, category, icon from public.transactions with no data;
create table if not exists backup.fixed_expenses_category as
  select id, category, icon from public.fixed_expenses with no data;
create table if not exists backup.categories as
  select * from public.categories with no data;

insert into backup.transactions_category
  select id, category, icon from public.transactions t
  where (category in ('건강','의료','구독','교육') or (amount > 0 and category in ('상여금','이자','용돈')))
    and not exists (select 1 from backup.transactions_category b where b.id = t.id);
insert into backup.fixed_expenses_category
  select id, category, icon from public.fixed_expenses f
  where (category in ('건강','의료','구독','교육') or (amount > 0 and category in ('상여금','이자','용돈')))
    and not exists (select 1 from backup.fixed_expenses_category b where b.id = f.id);
insert into backup.categories
  select * from public.categories c
  where not exists (select 1 from backup.categories b where b.id = c.id);

-- 2) 합칠 대상 카테고리가 없으면 추가
insert into public.categories (couple_id, name, icon, type)
  select distinct c.couple_id, v.name, v.icon, v.type
  from public.categories c
  join (values
    ('건강','🏥','expense','의료'), ('여가','🎮','expense','구독'), ('여가','🎮','expense','교육'),
    ('급여','💰','income','상여금'), ('기타수입','💸','income','이자'), ('기타수입','💸','income','용돈')
  ) as v(name, icon, type, old) on c.name = v.old and c.type = v.type
  where not exists (
    select 1 from public.categories x
    where x.couple_id = c.couple_id and x.name = v.name and x.type = v.type);

-- 3) 합쳐진 카테고리는 목록에서 제거, 건강 아이콘 정리
delete from public.categories
  where (type = 'expense' and name in ('의료','구독','교육'))
     or (type = 'income' and name in ('상여금','이자','용돈'));
update public.categories set icon = '🏥' where type = 'expense' and name = '건강' and icon = '🏋️';

-- 4) 예전 내역과 고정 지출 변경
update public.transactions set category = '건강', icon = '🏥' where category in ('건강','의료');
update public.transactions set category = '여가', icon = '🎮' where category in ('구독','교육');
update public.transactions set category = '급여', icon = '💰' where amount > 0 and category = '상여금';
update public.transactions set category = '기타수입', icon = '💸' where amount > 0 and category in ('이자','용돈');

update public.fixed_expenses set category = '건강', icon = '🏥' where category in ('건강','의료');
update public.fixed_expenses set category = '여가', icon = '🎮' where category in ('구독','교육');
update public.fixed_expenses set category = '급여', icon = '💰' where amount > 0 and category = '상여금';
update public.fixed_expenses set category = '기타수입', icon = '💸' where amount > 0 and category in ('이자','용돈');

commit;

-- 되돌리기 (필요할 때만 아래 네 문장의 -- 를 지우고 실행)
-- update public.transactions t set category = b.category, icon = b.icon from backup.transactions_category b where b.id = t.id;
-- update public.fixed_expenses f set category = b.category, icon = b.icon from backup.fixed_expenses_category b where b.id = f.id;
-- update public.categories c set name = b.name, icon = b.icon from backup.categories b where b.id = c.id and b.name = '건강';
-- insert into public.categories select * from backup.categories b where not exists (select 1 from public.categories c where c.id = b.id);
