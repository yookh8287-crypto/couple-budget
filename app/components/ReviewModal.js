'use client'

import { useState, useEffect, useRef } from 'react'
import { X, ChevronLeft, ChevronRight, Check } from 'lucide-react'
import PointField from './PointField'
import { supabase, CATEGORY_ICONS, normalizeName, notifyDataChanged, pointsOf } from '@/lib/data'

const FALLBACK = {
  expense: ['식비', '외식', '카페', '교통', '주거', '구독', '건강', '의료', '여가', '쇼핑', '교육', '금융', '기타'],
  income: ['급여', '상여금', '이자', '용돈', '환급', '기타수입'],
}

// 가져온 새 내역을 한 장씩 넘기며 카테고리·메모 확인
export default function ReviewModal({ list, coupleId, onClose }) {
  const [idx, setIdx] = useState(0)
  const [drafts, setDrafts] = useState(() =>
    Object.fromEntries(list.map(t => [t.id, { category: t.category, icon: t.icon, memo: t.memo || '', points: pointsOf(t), touched: false }]))
  )
  const [cats, setCats] = useState({
    expense: FALLBACK.expense.map(name => ({ name, icon: CATEGORY_ICONS[name] })),
    income: FALLBACK.income.map(name => ({ name, icon: CATEGORY_ICONS[name] })),
  })
  const [saving, setSaving] = useState(false)
  const savedRef = useRef({}) // 이 화면에서 이미 저장한 값

  useEffect(() => {
    supabase.from('categories').select('name, icon, type').eq('couple_id', coupleId).order('created_at')
      .then(({ data }) => {
        if (!data || data.length === 0) return
        setCats({
          expense: data.filter(c => c.type === 'expense'),
          income: data.filter(c => c.type === 'income'),
        })
      })
  }, [coupleId])

  const tx = list[idx]
  const draft = drafts[tx.id]
  const options = tx.amount > 0 ? cats.income : cats.expense
  const isLast = idx === list.length - 1

  // 카테고리 선택 → 아직 손대지 않은 같은 가게 내역에도 미리 적용
  function pickCategory(cat) {
    const key = normalizeName(tx.name)
    setDrafts(prev => {
      const next = { ...prev, [tx.id]: { ...prev[tx.id], category: cat.name, icon: cat.icon, touched: true } }
      list.forEach((t, i) => {
        if (i > idx && normalizeName(t.name) === key && !prev[t.id].touched) {
          next[t.id] = { ...prev[t.id], category: cat.name, icon: cat.icon }
        }
      })
      return next
    })
  }

  function setMemo(memo) {
    setDrafts(prev => ({ ...prev, [tx.id]: { ...prev[tx.id], memo, touched: true } }))
  }

  function setPoints(points) {
    setDrafts(prev => ({ ...prev, [tx.id]: { ...prev[tx.id], points, touched: true } }))
  }

  // 바뀐 것만 저장
  async function saveCurrent() {
    const d = drafts[tx.id]
    const base = savedRef.current[tx.id] || { category: tx.category, memo: tx.memo || '', points: pointsOf(tx) }
    if (d.category === base.category && d.memo === base.memo && d.points === base.points) return true
    const updates = { category: d.category, icon: d.icon, memo: d.memo }
    if (d.points !== base.points) updates.points_used = d.points
    const { error } = await supabase.from('transactions').update(updates).eq('id', tx.id)
    if (error) {
      console.error(error)
      alert('저장하지 못했어요. 잠시 후 다시 시도해주세요.')
      return false
    }
    savedRef.current[tx.id] = d
    return true
  }

  async function go(delta) {
    setSaving(true)
    const ok = await saveCurrent()
    setSaving(false)
    if (!ok) return
    if (delta > 0 && isLast) { finish(); return }
    setIdx(i => Math.min(Math.max(i + delta, 0), list.length - 1))
  }

  function finish() {
    notifyDataChanged()
    onClose()
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 110, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ background: 'var(--bg-primary)', borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 430, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        {/* 헤더 + 진행률 */}
        <div style={{ padding: '18px 20px 12px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontSize: 16, fontWeight: 700 }}>새 내역 확인 <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{idx + 1} / {list.length}</span></span>
            <button onClick={finish} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}><X size={22} /></button>
          </div>
          <div className="progress-bar">
            <div className="progress-fill fill-green" style={{ width: `${((idx + 1) / list.length) * 100}%` }} />
          </div>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, padding: '18px 20px' }}>
          {/* 거래 요약 */}
          <div style={{ padding: '16px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', marginBottom: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 700, wordBreak: 'break-all' }}>{draft.icon} {tx.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  {tx.date}{tx.payment_method ? ` · ${tx.payment_method}` : ''}
                </div>
              </div>
              <div style={{ fontSize: 17, fontWeight: 700, flexShrink: 0, color: tx.amount > 0 ? 'var(--green)' : 'var(--text-primary)' }}>
                {tx.amount > 0 ? '+' : '-'}{Math.abs(tx.amount).toLocaleString()}원
              </div>
            </div>
          </div>

          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>카테고리</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 18 }}>
            {options.map(cat => {
              const on = draft.category === cat.name
              return (
                <button key={cat.name} onClick={() => pickCategory(cat)} style={{
                  padding: '7px 12px', borderRadius: 20, fontSize: 13, cursor: 'pointer',
                  border: `1px solid ${on ? 'var(--blue)' : 'var(--border)'}`,
                  background: on ? 'var(--blue-light)' : 'var(--bg-primary)',
                  color: on ? 'var(--blue)' : 'var(--text-secondary)',
                  fontWeight: on ? 700 : 400,
                }}>{cat.icon} {cat.name}</button>
              )
            })}
          </div>

          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>메모</div>
          <input
            value={draft.memo}
            onChange={e => setMemo(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') go(1) }}
            placeholder="예: 친구 생일 저녁"
            style={{ width: '100%', padding: '12px 14px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: 16, outline: 'none', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
          />

          {tx.amount < 0 && (
            <div style={{ marginTop: 18 }}>
              <PointField key={tx.id} total={Math.abs(tx.amount)} value={draft.points} onChange={setPoints} />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, padding: '12px 20px 28px', borderTop: '1px solid var(--border)' }}>
          <button onClick={() => go(-1)} disabled={idx === 0 || saving} style={{
            flex: 1, padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'none',
            fontSize: 14, fontWeight: 600, cursor: idx === 0 ? 'default' : 'pointer', color: idx === 0 ? 'var(--text-tertiary)' : 'var(--text-secondary)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
          }}><ChevronLeft size={16} /> 이전</button>
          <button onClick={() => go(1)} disabled={saving} style={{
            flex: 2, padding: '14px', borderRadius: 'var(--radius-md)', border: 'none', background: 'var(--blue)', color: 'white',
            fontSize: 14, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
          }}>
            {isLast ? <><Check size={16} /> 완료</> : <>다음 <ChevronRight size={16} /></>}
          </button>
        </div>
      </div>
    </div>
  )
}
