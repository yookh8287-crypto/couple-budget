-- 카테고리를 고정 목록(지출 13개, 수입 3개)으로 바꾸기
-- Supabase SQL Editor에 전체 붙여넣고 Run. 여러 번 실행해도 안전합니다.
--   1) 원래 카테고리를 backup 스키마에 보관 (앱에서는 접근 불가)
--   2) 확실한 카테고리만 고정 목록으로 변경
--   3) 설정에서 수정하던 카테고리 목록을 모두 삭제 (내역은 지우지 않음)
--   4) 자동으로 옮기지 못한 카테고리를 결과로 보여줌

do $$
begin

-- 1) 백업
create schema if not exists backup;
execute 'create table if not exists backup.transactions_category as select id, category, icon from public.transactions with no data';
execute 'create table if not exists backup.fixed_expenses_category as select id, category, icon from public.fixed_expenses with no data';
execute 'create table if not exists backup.categories as select * from public.categories with no data';

insert into backup.transactions_category
  select id, category, icon from public.transactions t
  where not exists (select 1 from backup.transactions_category b where b.id = t.id);
insert into backup.fixed_expenses_category
  select id, category, icon from public.fixed_expenses f
  where not exists (select 1 from backup.fixed_expenses_category b where b.id = f.id);
insert into backup.categories
  select * from public.categories c
  where not exists (select 1 from backup.categories b where b.id = c.id);

-- 2) 옛 이름 → 고정 카테고리 (띄어쓰기는 무시, kind: e=모두, i=수입만)
update public.transactions x set category = m.new_name from (values
  ('카페/간식','카페','e'), ('술/유흥','외식','e'),
  ('자동차','교통','e'), ('주거/통신','주거','e'),
  ('의료','건강','e'), ('의료/건강','건강','e'), ('건강/의료','건강','e'),
  ('구독','여가','e'), ('교육','여가','e'), ('교육/학습','여가','e'),
  ('문화/여가','여가','e'), ('여행/숙박','여가','e'), ('여행','여가','e'),
  ('생활','쇼핑','e'), ('온라인쇼핑','쇼핑','e'), ('패션/쇼핑','쇼핑','e'), ('뷰티/미용','쇼핑','e'),
  ('자녀/육아','육아','e'), ('자녀','육아','e'),
  ('반려동물','반려견','e'), ('강아지','반려견','e'), ('애견','반려견','e'),
  ('업무','업무용','e'), ('미분류','기타','e'),
  ('상여금','급여','i'), ('월급','급여','i'), ('이자','기타수입','i'), ('용돈','기타수입','i'),
  ('수입','기타수입','i'), ('금융수입','기타수입','i')
) as m(old_name, new_name, kind)
  where replace(x.category, ' ', '') = m.old_name and (m.kind = 'e' or x.amount > 0);
update public.fixed_expenses x set category = m.new_name from (values
  ('카페/간식','카페','e'), ('술/유흥','외식','e'),
  ('자동차','교통','e'), ('주거/통신','주거','e'),
  ('의료','건강','e'), ('의료/건강','건강','e'), ('건강/의료','건강','e'),
  ('구독','여가','e'), ('교육','여가','e'), ('교육/학습','여가','e'),
  ('문화/여가','여가','e'), ('여행/숙박','여가','e'), ('여행','여가','e'),
  ('생활','쇼핑','e'), ('온라인쇼핑','쇼핑','e'), ('패션/쇼핑','쇼핑','e'), ('뷰티/미용','쇼핑','e'),
  ('자녀/육아','육아','e'), ('자녀','육아','e'),
  ('반려동물','반려견','e'), ('강아지','반려견','e'), ('애견','반려견','e'),
  ('업무','업무용','e'), ('미분류','기타','e'),
  ('상여금','급여','i'), ('월급','급여','i'), ('이자','기타수입','i'), ('용돈','기타수입','i'),
  ('수입','기타수입','i'), ('금융수입','기타수입','i')
) as m(old_name, new_name, kind)
  where replace(x.category, ' ', '') = m.old_name and (m.kind = 'e' or x.amount > 0);

-- 아이콘 통일
update public.transactions x set icon = i.icon from (values
  ('식비','🛒'), ('외식','🍽️'), ('카페','☕'), ('교통','⛽'), ('주거','🏠'), ('건강','🏥'),
  ('여가','🎮'), ('쇼핑','🛍️'), ('육아','🍼'), ('반려견','🐶'), ('업무용','💼'), ('금융','💳'),
  ('기타','💳'), ('급여','💰'), ('기타수입','💸'), ('환급','↩️'), ('내계좌이체','↔️')
) as i(name, icon)
  where x.category = i.name and x.icon is distinct from i.icon;
update public.fixed_expenses x set icon = i.icon from (values
  ('식비','🛒'), ('외식','🍽️'), ('카페','☕'), ('교통','⛽'), ('주거','🏠'), ('건강','🏥'),
  ('여가','🎮'), ('쇼핑','🛍️'), ('육아','🍼'), ('반려견','🐶'), ('업무용','💼'), ('금융','💳'),
  ('기타','💳'), ('급여','💰'), ('기타수입','💸'), ('환급','↩️'), ('내계좌이체','↔️')
) as i(name, icon)
  where x.category = i.name and x.icon is distinct from i.icon;

-- 3) 수정 가능한 카테고리 목록 삭제
delete from public.categories where true;

end $$;

-- 4) 자동으로 옮기지 못한 카테고리 (결과가 없으면 정리 끝)
with names as (
  select '내역' as "어디", case when amount > 0 then '수입' else '지출' end as "종류", category from public.transactions
  union all
  select '고정 지출', case when amount > 0 then '수입' else '지출' end, category from public.fixed_expenses
)
select "어디", "종류", coalesce(category, '(없음)') as "남은 카테고리", count(*) as "건수"
from names
where category is null or category not in
  ('식비','외식','카페','교통','주거','건강','여가','쇼핑','육아','반려견','업무용','금융','기타','급여','기타수입','환급','내계좌이체')
group by 1, 2, 3
order by 1, 2, 4 desc;

-- 되돌리기 (필요할 때만 아래 세 문장의 -- 를 지우고 실행)
-- update public.transactions t set category = b.category, icon = b.icon from backup.transactions_category b where b.id = t.id;
-- update public.fixed_expenses f set category = b.category, icon = b.icon from backup.fixed_expenses_category b where b.id = f.id;
-- insert into public.categories select * from backup.categories b where not exists (select 1 from public.categories c where c.id = b.id);
