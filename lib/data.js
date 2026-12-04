import { supabase } from './supabase'
export { supabase }

// 1000건 제한을 넘어 전부 불러오기 (Supabase는 한 번에 최대 1000건만 반환)
const PAGE = 1000
export async function fetchAllRows(buildQuery) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await buildQuery().range(from, from + PAGE - 1)
    if (error) { console.error(error); break }
    rows.push(...(data || []))
    if (!data || data.length < PAGE) break
  }
  return rows
}

// 거래 내역 불러오기 (couple_id 기반, 전체)
export async function getTransactions(coupleId) {
  return fetchAllRows(() => supabase
    .from('transactions')
    .select('*')
    .eq('couple_id', coupleId)
    .order('date', { ascending: false })
    .order('id', { ascending: true }))
}

// 거래 내역 추가
export async function addTransaction(tx, coupleId) {
  const { data, error } = await supabase
    .from('transactions')
    .insert([{ ...tx, couple_id: coupleId }])
    .select()
  if (error) console.error(error)
  return data?.[0]
}

// 불필요 소비 토글
export async function toggleUnnecessary(id, value) {
  const { error } = await supabase
    .from('transactions')
    .update({ unnecessary: value })
    .eq('id', id)
  if (error) console.error(error)
}

// 숫자 포맷
export function formatKRW(amount) {
  const abs = Math.abs(amount)
  return (amount < 0 ? '-' : '') + abs.toLocaleString() + '원'
}

// 날짜 포맷
export function formatDate(dateStr) {
  const d = new Date(dateStr)
  const today = new Date()
  const diff = Math.floor((today - d) / 86400000)
  if (diff === 0) return '오늘'
  if (diff === 1) return '어제'
  return `${d.getMonth() + 1}/${d.getDate()}`
}

// ───── 포인트 ─────

// 카드 포인트로 낸 금액 (지출만)
export function pointsOf(tx) {
  if (tx.amount >= 0) return 0
  return Math.min(Math.abs(tx.amount), Math.max(0, tx.points_used || 0))
}

// 실제 지출 금액 (결제 금액 - 포인트)
export function netAmount(tx) {
  return Math.abs(tx.amount) - pointsOf(tx)
}

// 포인트로 아낀 금액 합계
export function sumPoints(transactions) {
  return transactions.reduce((s, t) => s + (t.excluded ? 0 : pointsOf(t)), 0)
}

// 포인트 사용액 저장 (성공하면 true)
export async function savePoints(id, points) {
  const { error } = await supabase.from('transactions').update({ points_used: points }).eq('id', id)
  if (error) {
    console.error(error)
    alert('포인트를 저장하지 못했어요. 잠시 후 다시 시도해주세요.')
  }
  return !error
}

// ───── 할부 ─────

// 할부 금액 나누기 (나누어떨어지지 않는 금액은 첫 달에)
export function splitAmount(total, months) {
  const base = Math.floor(total / months)
  return Array.from({ length: months }, (_, i) => i === 0 ? total - base * (months - 1) : base)
}

// 할부 내역을 달마다 한 건씩으로 펼침 (DB에는 원본 한 건만 저장)
// 첫 달은 결제한 날, 다음 달부터는 1일. 포인트도 같은 비율로 나눔
export function expandInstallments(transactions) {
  if (!transactions.some(t => t.amount < 0 && t.installment_months > 1)) return transactions
  const rows = transactions.flatMap(t => {
    const total = t.installment_months || 1
    if (t.amount >= 0 || total < 2) return [t]
    const gross = Math.abs(t.amount)
    const points = pointsOf(t)
    const [y, m] = t.date.split('-').map(Number)
    let paid = 0, pointsPaid = 0
    return splitAmount(gross, total).map((share, i) => {
      paid += share
      const pointShare = Math.floor(points * paid / gross) - pointsPaid
      pointsPaid += pointShare
      const month = m - 1 + i
      const date = i === 0 ? t.date
        : `${y + Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, '0')}-01`
      return {
        ...t,
        id: i === 0 ? t.id : `${t.id}#${i + 1}`,
        date,
        amount: -share,
        points_used: pointShare,
        installment: { no: i + 1, total },
        origin: t, // 수정·저장은 항상 원본 기준
      }
    })
  })
  return rows.sort((a, b) => b.date < a.date ? -1 : b.date > a.date ? 1 : 0)
}

// 멤버 필터
export function filterByMember(transactions, member) {
  if (member === 'all') return transactions
  return transactions.filter(t => t.who === member || t.who === 'both')
}

// 카테고리별 집계
export function getCategoryTotals(transactions) {
  const map = {}
  transactions.forEach(t => {
    if (t.amount < 0 && netAmount(t) > 0) {
      if (!map[t.category]) map[t.category] = 0
      map[t.category] += netAmount(t)
    }
  })
  return Object.entries(map)
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount)
}

// ───── 고정지출 ─────

// 고정지출 목록 (매월 결제일 순)
export async function getFixedExpenses(coupleId) {
  const { data, error } = await supabase
    .from('fixed_expenses')
    .select('*')
    .eq('couple_id', coupleId)
    .order('day_of_month', { ascending: true })
  if (error) console.error(error)
  return data || []
}

// 거래명 비교용 정규화 (공백/대소문자 무시)
export function normalizeName(name) {
  return String(name || '').replace(/\s+/g, '').toLowerCase()
}

// 고정지출 이름 Set
export function fixedNameSet(fixedList) {
  return new Set(fixedList.map(f => normalizeName(f.name)))
}

// 거래가 고정지출에 해당하는지
export function isFixedTx(tx, nameSet) {
  return nameSet.has(normalizeName(tx.name))
}

// 해당 월(y, m: 0-based)의 거래만
export function txInMonth(transactions, y, m) {
  return transactions.filter(t => {
    const d = new Date(t.date)
    return d.getFullYear() === y && d.getMonth() === m
  })
}

// 고정지출 후보: 최근 3개월 중 2개월 이상, 매달 1번씩 같은 이름으로 나간 지출
export function findFixedCandidates(transactions, fixedList, y, m) {
  const nameSet = fixedNameSet(fixedList)
  const months = [0, 1, 2].map(i => {
    const d = new Date(y, m - i, 1)
    return `${d.getFullYear()}-${d.getMonth()}`
  })
  const groups = {}
  for (const t of transactions) {
    if (t.amount >= 0 || t.excluded || t.installment) continue // 할부는 고정지출 후보 아님
    const d = new Date(t.date)
    const key = `${d.getFullYear()}-${d.getMonth()}`
    if (!months.includes(key)) continue
    const n = normalizeName(t.name)
    if (!n || nameSet.has(n)) continue
    const g = groups[n] || (groups[n] = { perMonth: {}, latest: t })
    g.perMonth[key] = (g.perMonth[key] || 0) + 1
    if (t.date > g.latest.date) g.latest = t
  }
  return Object.values(groups)
    .filter(g => {
      const counts = Object.values(g.perMonth)
      return counts.length >= 2 && Math.max(...counts) === 1
    })
    .map(g => ({ ...g.latest, monthCount: Object.keys(g.perMonth).length }))
    .sort((a, b) => a.amount - b.amount)
}

// 고정지출 추가/삭제 시 같은 이름 거래의 정기 표시 동기화
export async function syncRecurringFlag(coupleId, name, value) {
  const { error } = await supabase
    .from('transactions')
    .update({ recurring: value })
    .eq('couple_id', coupleId)
    .eq('name', name)
  if (error) console.error(error)
}

// 거래/고정지출이 바뀌었음을 앱 전체에 알림 (page.js에서 다시 불러옴)
export function notifyDataChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('data-changed'))
}


// ───── 카테고리 ─────

// 앱 기본 카테고리 (이 목록 한 곳에서 관리)
export const EXPENSE_CATEGORIES = [
  { name: '식비', icon: '🛒' }, { name: '외식', icon: '🍽️' }, { name: '카페', icon: '☕' },
  { name: '교통', icon: '⛽' }, { name: '주거', icon: '🏠' }, { name: '건강', icon: '🏥' },
  { name: '여가', icon: '🎮' }, { name: '쇼핑', icon: '🛍️' }, { name: '육아', icon: '🍼' },
  { name: '반려견', icon: '🐶' }, { name: '업무용', icon: '💼' }, { name: '금융', icon: '💳' },
  { name: '기타', icon: '💳' },
]

export const INCOME_CATEGORIES = [
  { name: '급여', icon: '💰' }, { name: '기타수입', icon: '💸' }, { name: '환급', icon: '↩️' },
]

export const CATEGORY_ICONS = {
  ...Object.fromEntries([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].map(c => [c.name, c.icon])),
  '내계좌이체': '↔️',
}

// 뱅크샐러드 '내계좌이체' 내역인지 (합계에서 제외할 대상)
export function isOwnTransfer(...fields) {
  return fields.some(v => String(v || '').replace(/\s+/g, '') === '내계좌이체')
}

// 카드대금 결제 내역인지 (카드 사용 내역과 중복되므로 합계에서 제외)
export function isCardPayment(...fields) {
  return fields.some(v => String(v || '').replace(/\s+/g, '') === '카드대금')
}

// 뱅크샐러드 대분류/소분류 → 앱 카테고리
export function mapBanksaladCategory(big, small, amount) {
  const b = String(big || '').trim()
  const sm = String(small || '').trim()
  const has = (str, ...keys) => keys.some(k => str.includes(k))

  if (isOwnTransfer(b, sm)) return '내계좌이체'
  if (amount > 0) {
    const t = `${b} ${sm}`
    if (has(t, '급여', '월급', '상여', '보너스')) return '급여'
    if (has(t, '환급', '환불', '취소')) return '환급'
    return '기타수입'
  }

  if (CATEGORY_ICONS[b] && !['식비', '기타'].includes(b)) return b // 이미 앱 카테고리명
  if (has(`${b} ${sm}`, '반려', '애견', '강아지', '동물병원', '사료')) return '반려견'
  if (has(`${b} ${sm}`, '육아', '자녀')) return '육아'
  if (has(b, '업무')) return '업무용'
  if (has(`${b} ${sm}`, '구독', '스트리밍', 'OTT')) return '여가'
  if (has(b, '카페', '간식')) return '카페'
  if (has(b, '술', '유흥')) return '외식'
  if (b === '식비') return !sm || has(sm, '식재료', '마트', '장보기', '편의점') ? '식비' : '외식'
  if (has(b, '교통', '자동차')) return '교통'
  if (has(b, '주거', '통신')) return '주거'
  if (has(b, '의료', '건강')) return '건강'
  if (has(b, '문화', '여가', '여행', '숙박')) return '여가'
  if (has(b, '교육', '학습')) return '여가'
  if (has(b, '쇼핑', '생활', '뷰티', '미용', '패션')) return '쇼핑'
  if (has(b, '금융', '보험', '대출', '저축', '투자')) return '금융'
  return '기타'
}


// ───── 월별 리포트 ─────

// 만원 단위 짧은 표기 (예: 32,000 → 3.2만원)
export function formatMan(amount) {
  const abs = Math.abs(amount)
  if (abs < 10000) return abs.toLocaleString() + '원'
  const man = abs / 10000
  return (man >= 100 ? Math.round(man).toLocaleString() : man.toFixed(1).replace(/\.0$/, '')) + '만원'
}

// 한 달 집계 (uptoDay가 있으면 그 날짜까지만)
export function monthStats(transactions, nameSet, y, m, uptoDay = null) {
  const list = txInMonth(transactions, y, m).filter(t =>
    !t.excluded && (uptoDay === null || new Date(t.date).getDate() <= uptoDay)
  )
  let income = 0, fixed = 0, variable = 0, unnecessary = 0
  const cats = {}
  for (const t of list) {
    if (t.amount > 0) { income += t.amount; continue }
    const amt = netAmount(t) // 포인트로 낸 금액은 지출에서 뺌
    if (amt === 0) continue
    if (t.unnecessary) unnecessary += amt
    if (isFixedTx(t, nameSet)) { fixed += amt; continue }
    variable += amt
    const c = cats[t.category || '기타'] || (cats[t.category || '기타'] = { name: t.category || '기타', icon: t.icon, amount: 0, count: 0, list: [] })
    c.amount += amt
    c.count += 1
    c.list.push(t)
  }
  const expense = fixed + variable
  return {
    income, expense, fixed, variable, unnecessary,
    savingsRate: income > 0 ? Math.round(((income - expense) / income) * 100) : null,
    cats: Object.values(cats).sort((a, b) => b.amount - a.amount),
  }
}

// 비교 기간: 이번 달을 보고 있으면 지난달 "같은 기간"(1일~오늘)과 비교
export function comparePeriod(y, m) {
  const now = new Date()
  const isCurrent = y === now.getFullYear() && m === now.getMonth()
  const prev = new Date(y, m - 1, 1)
  const prevDays = new Date(prev.getFullYear(), prev.getMonth() + 1, 0).getDate()
  return {
    curUpto: isCurrent ? now.getDate() : null,
    prevY: prev.getFullYear(),
    prevM: prev.getMonth(),
    prevUpto: isCurrent ? Math.min(now.getDate(), prevDays) : null,
    label: isCurrent ? '지난달 같은 기간' : '지난달',
  }
}

// 줄이기 어려운 필수 항목은 제안에서 제외
const ESSENTIAL_CATS = ['건강', '주거', '금융']

// 줄여볼 항목: 지난달보다 많이 늘어난 고정외 카테고리 (없으면 많이 쓴 순)
export function buildCutSuggestions(curCats, prevCats, limit = 3) {
  const prevMap = Object.fromEntries(prevCats.map(c => [c.name, c.amount]))
  const items = curCats
    .filter(c => !ESSENTIAL_CATS.includes(c.name))
    .map(c => {
      const avg = Math.round(c.amount / c.count)
      const reduce = c.count >= 2 ? Math.max(1, Math.round(c.count * 0.25)) : 0
      return { ...c, delta: c.amount - (prevMap[c.name] || 0), avg, reduce, saving: avg * reduce }
    })
  const increased = items.filter(c => c.delta > 0).sort((a, b) => b.delta - a.delta)
  return (increased.length > 0 ? increased : items).slice(0, limit)
}
