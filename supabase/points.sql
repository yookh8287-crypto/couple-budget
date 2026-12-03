-- 카드 포인트 사용액 저장 칸 추가
-- Supabase 대시보드 → SQL Editor 에 전체 붙여넣고 Run. (여러 번 실행해도 안전)
-- 기존 내역은 모두 0(포인트 미사용)으로 시작합니다.

alter table public.transactions
  add column if not exists points_used integer not null default 0;

alter table public.transactions drop constraint if exists transactions_points_used_check;
alter table public.transactions add constraint transactions_points_used_check
  check (points_used >= 0 and points_used <= abs(amount));

notify pgrst, 'reload schema';
