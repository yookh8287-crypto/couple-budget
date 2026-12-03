-- 남은 카테고리 정리 (fixed_categories.sql 실행 후에 Run. 여러 번 실행해도 안전)
-- 내역은 지우지 않습니다. 원래 카테고리는 backup 스키마에 있습니다.

do $$
begin

-- 1) 백업 안 된 내역이 있으면 추가 백업
insert into backup.transactions_category
  select id, category, icon from public.transactions t
  where not exists (select 1 from backup.transactions_category b where b.id = t.id);
insert into backup.fixed_expenses_category
  select id, category, icon from public.fixed_expenses f
  where not exists (select 1 from backup.fixed_expenses_category b where b.id = f.id);

-- 2) 카드대금: 합계에서 제외
update public.transactions set excluded = true, category = '기타', icon = '💳'
  where amount < 0 and category in ('카드대금', '카드');

-- 3) 지출 내역
update public.transactions x set category = m.new_name from (values
  ('마트','식비'), ('편의점','식비'), ('고기','식비'),
  ('맥주/호프','외식'), ('패스트푸드','외식'), ('피자','외식'), ('치킨','외식'),
  ('베이커리','카페'), ('디저트/떡','카페'),
  ('주차','교통'), ('정비/수리','교통'),
  ('관리비','주거'), ('인터넷','주거'), ('휴대폰','주거'),
  ('비뇨기과','건강'), ('약국','건강'), ('보조식품','건강'),
  ('영화','여가'), ('도서','여가'),
  ('아울렛/몰','쇼핑'), ('인터넷쇼핑','쇼핑'), ('생필품','쇼핑'), ('화장품','쇼핑'),
  ('동물병원','반려견'), ('사료/간식','반려견'),
  ('이자/대출','금융'), ('보험','금융'), ('은행','금융'), ('저축','금융'), ('투자','금융'),
  ('경조/선물','기타'), ('선물','기타'), ('기부','기타'), ('기부/헌금','기타'),
  ('모름','기타'), ('이체','기타'), ('밍','기타')
) as m(old_name, new_name)
  where x.category = m.old_name and x.amount < 0;

-- 4) 수입 내역
update public.transactions x set category = m.new_name from (values
  ('회사 환급','환급'), ('환급/재결재','환급'),
  ('이체','기타수입'), ('밍','기타수입'), ('저축','기타수입'), ('투자','기타수입'),
  ('모임통장','기타수입'), ('생활비','기타수입')
) as m(old_name, new_name)
  where x.category = m.old_name and x.amount > 0;

-- 4-1) 모임통장·생활비 수입: 합계에서 제외 (이미 기타수입으로 옮긴 뒤에도 적용되도록 백업의 원래 이름으로 찾음)
update public.transactions t set excluded = true
  from backup.transactions_category b
  where b.id = t.id and t.amount > 0 and b.category in ('모임통장', '생활비');

-- 5) 고정 지출 (금액 부호와 상관없이 지출로 처리)
update public.fixed_expenses x set category = m.new_name from (values
  ('이자/대출','금융'), ('보험','금융'), ('저축','금융'), ('통신','주거'), ('기부','기타')
) as m(old_name, new_name)
  where x.category = m.old_name;

-- 6) 앞선 SQL에서 고정 지출의 이자·용돈이 수입으로 옮겨졌다면 바로잡기
update public.fixed_expenses f
  set category = case replace(b.category, ' ', '') when '이자' then '금융' else '기타' end
  from backup.fixed_expenses_category b
  where b.id = f.id and f.category = '기타수입' and replace(b.category, ' ', '') in ('이자', '용돈');

-- 7) 아이콘 통일
update public.transactions x set icon = i.icon from (values
  ('식비','🛒'), ('외식','🍽️'), ('카페','☕'), ('교통','⛽'), ('주거','🏠'), ('건강','🏥'),
  ('여가','🎮'), ('쇼핑','🛍️'), ('반려견','🐶'), ('금융','💳'), ('기타','💳'),
  ('기타수입','💸'), ('환급','↩️')
) as i(name, icon) where x.category = i.name and x.icon is distinct from i.icon;
update public.fixed_expenses x set icon = i.icon from (values
  ('주거','🏠'), ('금융','💳'), ('기타','💳')
) as i(name, icon) where x.category = i.name and x.icon is distinct from i.icon;

end $$;

-- 남은 카테고리 (결과가 없으면 정리 끝)
with names as (
  select '내역' as "어디", case when amount > 0 then '수입' else '지출' end as "종류", category from public.transactions
  union all
  select '고정 지출', case when amount > 0 then '양수' else '음수' end, category from public.fixed_expenses
)
select "어디", "종류", coalesce(category, '(없음)') as "남은 카테고리", count(*) as "건수"
from names
where category is null or category not in
  ('식비','외식','카페','교통','주거','건강','여가','쇼핑','육아','반려견','업무용','금융','기타','급여','기타수입','환급','내계좌이체')
group by 1, 2, 3
order by 1, 2, 4 desc;

-- 카드대금 제외를 취소하려면 (필요할 때만 -- 를 지우고 실행)
-- update public.transactions t set excluded = false from backup.transactions_category b where b.id = t.id and t.amount < 0 and b.category in ('카드대금', '카드');
-- 모임통장·생활비 제외를 취소하려면
-- update public.transactions t set excluded = false from backup.transactions_category b where b.id = t.id and t.amount > 0 and b.category in ('모임통장', '생활비');
