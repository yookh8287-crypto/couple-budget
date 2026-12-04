'use client'

import { useState, useEffect, useCallback } from 'react'
import { X, Check } from 'lucide-react'
import PointField from './PointField'
import InstallmentField from './InstallmentField'
import { supabase, syncRecurringFlag, notifyDataChanged, pointsOf, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/lib/data'

function Toggle({ value, onChange }) {
  return (
    <div onClick={onChange} style={{
      width: 44, height: 26, borderRadius: 13, cursor: 'pointer',
      background: value ? 'var(--blue)' : 'var(--border)',
      position: 'relative', transition: 'background 0.2s', flexShrink: 0,
    }}>
      <div style={{
        position: 'absolute', top: 3, left: value ? 21 : 3,
        width: 20, height: 20, borderRadius: '50%', background: 'white', transition: 'left 0.2s',
      }} />
    </div>
  )
}

export default function TransactionDetailModal({ tx, coupleId, onClose, onUpdate }) {
  const isIncome = tx.amount > 0

  const [category, setCategory] = useState(tx.category || '')
  const [memo, setMemo] = useState(tx.memo || '')
  const [unnecessary, setUnnecessary] = useState(tx.unnecessary || false)
  const [excluded, setExcluded] = useState(tx.excluded || false)
  const [recurring, setRecurring] = useState(tx.recurring || false)
  const [points, setPoints] = useState(pointsOf(tx))
  const [months, setMonths] = useState(tx.installment_months || 1)
  const [saving, setSaving] = useState(false)
  const [laterCount, setLaterCount] = useState(0)
  const [applyLater, setApplyLater] = useState(false)
  const categories = isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES

  // 이 날짜 이후의 같은 이름 내역만 (지난 내역은 건드리지 않음)
  const laterSameName = useCallback(query => {
    const q = query.eq('couple_id', coupleId).eq('name', tx.name).gt('date', tx.date)
    return tx.amount > 0 ? q.gt('amount', 0) : q.lt('amount', 0)
  }, [coupleId, tx.name, tx.date, tx.amount])

  // 이후 같은 이름 내역 수 — 카테고리 함께 변경용
  useEffect(() => {
    if (!coupleId) return
    laterSameName(supabase.from('transactions').select('id', { count: 'exact', head: true }))
      .then(({ count }) => setLaterCount(count || 0))
  }, [coupleId, laterSameName])

  const categoryChanged = category !== (tx.category || '')

  async function handleSave() {
    setSaving(true)
    try {
      const icon = categories.find(c => c.name === category)?.icon || tx.icon
      const updates = { category, icon, memo, unnecessary, excluded, recurring }
      if (points !== pointsOf(tx)) updates.points_used = points
      if (months !== (tx.installment_months || 1)) updates.installment_months = months

      const { error } = await supabase.from('transactions').update(updates).eq('id', tx.id)
      if (error) throw error

      // 정기지출 토글 ON → fixed_expenses에 자동 등록
      if (recurring && !tx.recurring) {
        // 이미 등록된 고정지출인지 확인
        const { data: existing } = await supabase
          .from('fixed_expenses')
          .select('id')
          .eq('couple_id', coupleId)
          .eq('name', tx.name)
          .maybeSingle()

        if (!existing) {
          const day = new Date(tx.date).getDate()
          await supabase.from('fixed_expenses').insert({
            couple_id: coupleId,
            name: tx.name,
            amount: Math.round(tx.amount / months), // 할부면 한 달 금액
            category: category,
            icon: icon,
            who: tx.who || 'both',
            day_of_month: day,
          })
        }
      }

      // 정기지출 토글 OFF → fixed_expenses에서 제거
      if (!recurring && tx.recurring) {
        await supabase.from('fixed_expenses')
          .delete()
          .eq('couple_id', coupleId)
          .eq('name', tx.name)
      }

      // 선택한 경우에만, 이후 같은 이름 내역도 같은 카테고리로
      const bulk = categoryChanged && applyLater && laterCount > 0
      if (bulk) {
        const { error: bulkError } = await laterSameName(supabase.from('transactions').update({ category, icon }))
        if (bulkError) throw bulkError
      }

      if (recurring !== !!tx.recurring) {
        await syncRecurringFlag(coupleId, tx.name, recurring)
      }
      if (bulk || recurring !== !!tx.recurring) notifyDataChanged()

      onUpdate({ ...tx, ...updates })
    } catch (e) {
      console.error(e)
      alert('저장하지 못했어요. 잠시 후 다시 시도해주세요.')
    }
    setSaving(false)
  }

  const labelStyle = { fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8, display: 'block' }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: 'var(--bg-primary)', borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 430, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>

        {/* 헤더 (저장 버튼 항상 보이게 고정) */}
        <div style={{ flexShrink: 0, padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 17, fontWeight: 700 }}>내역 상세</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button onClick={handleSave} disabled={saving} style={{
              padding: '10px 18px', borderRadius: 'var(--radius-sm)', background: 'var(--blue)', color: 'white', border: 'none',
              fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
            }}>
              <Check size={16} /> {saving ? '저장 중...' : '저장'}
            </button>
            <button onClick={onClose} aria-label="닫기" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex' }}><X size={22} /></button>
          </div>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: '20px 20px 32px', display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* 거래 요약 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontSize: 36 }}>{tx.icon}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{tx.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{tx.date}{tx.payment_method ? ` · ${tx.payment_method}` : ''}</div>
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: isIncome ? 'var(--green)' : 'var(--text-primary)' }}>
              {isIncome ? '+' : '-'}{Math.abs(tx.amount).toLocaleString()}원
            </div>
          </div>

          {/* 카테고리 */}
          <div>
            <label style={labelStyle}>카테고리</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {categories.map(cat => (
                <button key={cat.name} onClick={() => setCategory(cat.name)} style={{
                  padding: '6px 12px', borderRadius: 20, border: '1px solid var(--border)',
                  fontSize: 13, cursor: 'pointer',
                  background: category === cat.name ? 'var(--blue-light)' : 'var(--bg-primary)',
                  color: category === cat.name ? 'var(--blue)' : 'var(--text-secondary)',
                  fontWeight: category === cat.name ? 700 : 400,
                }}>
                  {cat.icon} {cat.name}
                </button>
              ))}
            </div>
          </div>

          {categoryChanged && laterCount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', background: 'var(--blue-light)', borderRadius: 'var(--radius-sm)', marginTop: -8 }}>
              <span style={{ fontSize: 13, color: 'var(--blue)', fontWeight: 600 }}>이후 같은 이름 내역 {laterCount}건도 함께 변경</span>
              <Toggle value={applyLater} onChange={() => setApplyLater(v => !v)} />
            </div>
          )}

          {/* 메모 */}
          <div>
            <label style={labelStyle}>메모</label>
            <input
              value={memo}
              onChange={e => setMemo(e.target.value)}
              placeholder="메모를 입력하세요"
              style={{
                width: '100%', padding: '12px 14px', border: '1px solid var(--border)',
                borderRadius: 'var(--radius-sm)', fontSize: 14, outline: 'none',
                background: 'var(--bg-primary)', color: 'var(--text-primary)',
              }}
            />
          </div>

          {!isIncome && <InstallmentField total={Math.abs(tx.amount)} value={months} onChange={setMonths} />}

          {!isIncome && <PointField total={Math.abs(tx.amount)} value={points} onChange={setPoints} />}

          {/* 토글 옵션 - 지출만 */}
          {!isIncome && (
            <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden', flexShrink: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>🚩 불필요한 소비</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>분석탭에서 따로 집계돼요</div>
                </div>
                <Toggle value={unnecessary} onChange={() => setUnnecessary(v => !v)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>🚫 합계에서 제외</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>수입/지출 합계에 포함되지 않아요</div>
                </div>
                <Toggle value={excluded} onChange={() => setExcluded(v => !v)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>🔁 고정 지출</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {recurring && !tx.recurring ? '고정 탭에 등록되고, 같은 이름 내역도 고정으로 분류돼요' : '매월 반복되는 지출이에요'}
                  </div>
                </div>
                <Toggle value={recurring} onChange={() => setRecurring(v => !v)} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}