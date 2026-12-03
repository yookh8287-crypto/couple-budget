'use client'

import { useState, useMemo } from 'react'
import { Settings2, Plus } from 'lucide-react'
import FixedExpenseModal from '../components/FixedExpenseModal'
import { supabase, formatKRW, normalizeName, txInMonth, findFixedCandidates, syncRecurringFlag, notifyDataChanged, pointsOf } from '@/lib/data'

const MONTHS = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월']
const WHO_LABEL = { h: '남편', w: '아내', both: '공동' }

const STATUS = {
  paid:    { label: '결제됨', color: 'var(--green)', bg: 'var(--green-light)' },
  planned: { label: '예정',   color: 'var(--blue)',  bg: 'var(--blue-light)' },
  unknown: { label: '미확인', color: 'var(--orange)', bg: 'var(--orange-light)' },
  missed:  { label: '미결제', color: 'var(--text-secondary)', bg: 'var(--bg-secondary)' },
}

// 선택한 달 기준으로 결제일이 지났는지 판단해 상태 결정
function getStatus(matched, day, y, m) {
  if (matched.length > 0) return 'paid'
  const now = new Date()
  const cur = now.getFullYear() * 12 + now.getMonth()
  const sel = y * 12 + m
  if (sel > cur) return 'planned'
  if (sel < cur) return 'missed'
  return day > now.getDate() ? 'planned' : 'unknown'
}

export default function FixedScreen({ transactions, fixedList, coupleId }) {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [monthIdx, setMonthIdx] = useState(now.getMonth())
  const [showManage, setShowManage] = useState(false)
  const [registering, setRegistering] = useState(null)

  function changeMonth(d) {
    const date = new Date(year, monthIdx + d, 1)
    setYear(date.getFullYear())
    setMonthIdx(date.getMonth())
  }

  const monthTx = useMemo(() => txInMonth(transactions, year, monthIdx), [transactions, year, monthIdx])

  const rows = useMemo(() => fixedList.map(f => {
    const key = normalizeName(f.name)
    const matched = monthTx.filter(t => normalizeName(t.name) === key)
    const paid = matched.reduce((s, t) => s + Math.abs(t.amount), 0)
    const points = matched.reduce((s, t) => s + pointsOf(t), 0)
    const expected = Math.abs(f.amount)
    return {
      ...f,
      expected,
      paid, // 결제 금액 (포인트 포함, 등록 금액과 비교용)
      points,
      diff: matched.length > 0 ? paid - expected : 0,
      paidDate: matched[0]?.date,
      status: getStatus(matched, f.day_of_month, year, monthIdx),
    }
  }), [fixedList, monthTx, year, monthIdx])

  const expectedTotal = rows.reduce((s, r) => s + Math.max(0, r.expected - r.points), 0)
  const paidTotal = rows.reduce((s, r) => s + r.paid - r.points, 0)
  const pointTotal = rows.reduce((s, r) => s + r.points, 0)
  const paidCount = rows.filter(r => r.status === 'paid').length
  const income = monthTx.filter(t => t.amount > 0 && !t.excluded).reduce((s, t) => s + t.amount, 0)
  const incomeRatio = income > 0 ? Math.round((expectedTotal / income) * 100) : null
  const changed = rows.filter(r => r.diff !== 0)

  const candidates = useMemo(
    () => findFixedCandidates(transactions, fixedList, year, monthIdx).slice(0, 5),
    [transactions, fixedList, year, monthIdx]
  )

  async function registerCandidate(tx) {
    setRegistering(tx.id)
    const { error } = await supabase.from('fixed_expenses').insert({
      couple_id: coupleId,
      name: tx.name,
      amount: -Math.abs(tx.amount),
      category: tx.category || '기타',
      icon: tx.icon || '💳',
      who: tx.who || 'both',
      day_of_month: new Date(tx.date).getDate(),
    })
    if (error) alert('등록 중 오류가 발생했어요.')
    else {
      await syncRecurringFlag(coupleId, tx.name, true)
      notifyDataChanged()
    }
    setRegistering(null)
  }

  // 실제 결제 금액으로 등록 금액 갱신 (구독료 인상 등)
  async function updateAmount(r) {
    const { error } = await supabase.from('fixed_expenses').update({ amount: -Math.abs(r.paid) }).eq('id', r.id)
    if (error) alert('변경 중 오류가 발생했어요.')
    else notifyDataChanged()
  }

  const pct = expectedTotal > 0 ? Math.min(100, Math.round((paidTotal / expectedTotal) * 100)) : paidCount > 0 ? 100 : 0

  return (
    <div style={{ paddingBottom: 90 }}>
      <div className="topbar">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 18, fontWeight: 700 }}>고정 지출</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button onClick={() => changeMonth(-1)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--text-secondary)', padding: '2px 6px' }}>‹</button>
            <span style={{ fontSize: 13, fontWeight: 600, minWidth: 72, textAlign: 'center' }}>{year}년 {MONTHS[monthIdx]}</span>
            <button onClick={() => changeMonth(1)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--text-secondary)', padding: '2px 6px' }}>›</button>
          </div>
        </div>
      </div>

      {/* 요약 */}
      <div className="card" style={{ marginTop: 12 }}>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>월 고정 지출 (등록 기준{pointTotal > 0 ? `, 🎁 포인트 ${formatKRW(pointTotal)} 제외` : ''})</div>
        <div style={{ fontSize: 28, fontWeight: 700, marginBottom: 14 }}>{formatKRW(expectedTotal)}</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
          <div className="stat-box">
            <div className="stat-label">결제 완료</div>
            <div className="stat-value">{paidCount} / {rows.length}건</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">수입 대비</div>
            <div className="stat-value" style={{ color: incomeRatio !== null && incomeRatio >= 50 ? 'var(--red)' : 'var(--text-primary)' }}>
              {incomeRatio !== null ? `${incomeRatio}%` : '-'}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 5 }}>
          <span>실제 결제 {formatKRW(paidTotal)}</span>
          <span>{pct}%</span>
        </div>
        <div className="progress-bar">
          <div className="progress-fill fill-green" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* 금액 변동 알림 */}
      {changed.length > 0 && (
        <div className="card" style={{ marginTop: 10, padding: '14px 16px' }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>⚠️ 등록 금액과 다르게 결제됐어요</div>
          {changed.map(r => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12, padding: '5px 0' }}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.icon} {r.name}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <span style={{ fontWeight: 600, color: r.diff > 0 ? 'var(--red)' : 'var(--green)' }}>
                  {r.diff > 0 ? '+' : '-'}{formatKRW(Math.abs(r.diff))}
                </span>
                <button onClick={() => updateAmount(r)} style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--blue)', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                  이 금액으로
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 목록 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px 8px' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>고정 지출 목록</span>
        <button onClick={() => setShowManage(true)} style={{ fontSize: 12, color: 'var(--blue)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
          <Settings2 size={14} /> 관리
        </button>
      </div>

      <div style={{ background: 'var(--bg-primary)', borderRadius: 'var(--radius-lg)', margin: '0 16px', overflow: 'hidden' }}>
        {rows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '28px 16px', fontSize: 13, color: 'var(--text-secondary)' }}>
            등록된 고정 지출이 없어요<br />
            <span style={{ fontSize: 12 }}>‘관리’에서 추가하거나 아래 후보를 등록해보세요</span>
          </div>
        ) : rows.map((r, i) => {
          const st = STATUS[r.status]
          return (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '13px 16px', borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span style={{ fontSize: 22 }}>{r.icon}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                    매월 {r.day_of_month}일 · {r.category} · {WHO_LABEL[r.who] || '공동'}
                    {r.paidDate && ` · ${new Date(r.paidDate).getDate()}일 결제`}
                  </div>
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{formatKRW(r.status === 'paid' ? r.paid - r.points : r.expected)}</div>
                {r.points > 0 && <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>🎁 {formatKRW(r.points)} 사용</div>}
                <span style={{ fontSize: 10, fontWeight: 600, color: st.color, background: st.bg, padding: '2px 7px', borderRadius: 6 }}>{st.label}</span>
              </div>
            </div>
          )
        })}
      </div>

      {/* 고정지출 후보 */}
      {candidates.length > 0 && (
        <>
          <div style={{ padding: '18px 20px 8px' }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>💡 고정 지출 후보</div>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 2 }}>최근 3개월 중 매달 한 번씩 나간 지출이에요</div>
          </div>
          <div style={{ background: 'var(--bg-primary)', borderRadius: 'var(--radius-lg)', margin: '0 16px', overflow: 'hidden' }}>
            {candidates.map((c, i) => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 16px', borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span style={{ fontSize: 20 }}>{c.icon || '💳'}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{formatKRW(Math.abs(c.amount))} · {c.monthCount}개월 연속</div>
                  </div>
                </div>
                <button onClick={() => registerCandidate(c)} disabled={registering === c.id} style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--blue)', background: 'none', color: 'var(--blue)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                  <Plus size={13} /> 등록
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {showManage && (
        <FixedExpenseModal onClose={() => setShowManage(false)} coupleId={coupleId} />
      )}
    </div>
  )
}
