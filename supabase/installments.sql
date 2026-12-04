-- 할부 개월 수 저장 칸 추가
-- Supabase 대시보드 → SQL Editor 에 전체 붙여넣고 Run. (여러 번 실행해도 안전)
-- 기존 내역은 모두 1(일시불)로 시작합니다.

alter table public.transactions
  add column if not exists installment_months integer not null default 1;

alter table public.transactions drop constraint if exists transactions_installment_months_check;
alter table public.transactions add constraint transactions_installment_months_check
  check (installment_months between 1 and 60);

notify pgrst, 'reload schema';
