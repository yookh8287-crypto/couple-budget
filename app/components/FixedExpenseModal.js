'use client'

import { useState, useEffect } from 'react'
import { X, Plus, Trash2, Check, Pencil } from 'lucide-react'
import { supabase, syncRecurringFlag, notifyDataChanged } from '@/lib/data'

const CATEGORIES = ['식비', '외식', '카페', '교통', '주거', '구독', '건강', '의료', '여가', '쇼핑', '교육', '금융', '기타']
const ICONS = { '식비': '🛒', '외식': '🍽️', '카페': '☕', '교통': '⛽', '주거': '🏠', '구독': '📺', '건강': '🏋️', '의료': '🏥', '여가': '🎮', '쇼핑': '🛍️', '교육': '📚', '금융': '💳', '기타': '💳' }

export default function FixedExpenseModal({ onClose, coupleId, onChange }) {
  const [fixedList, setFixedList] = useState([])
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ name: '', amount: '', category: '주거', who: 'both', day_of_month: 1 })
  const [loading, setLoading] = useState(false)
  const [editingId, setEditingId] = useState(null) // 수정 중인 항목 id

  useEffect(() => { loadFixed() }, [])

  async function loadFixed() {
    const { data } = await supabase.from('fixed_expenses').select('*').eq('couple_id', coupleId)
    setFixedList(data || [])
  }

  function startEdit(f) {
    setEditingId(f.id)
    setForm({ name: f.name, amount: String(Math.abs(f.amount)), category: f.category || '기타', who: f.who || 'both', day_of_month: f.day_of_month || 1 })
    setShowAdd(true)
  }

  function closeForm() {
    setShowAdd(false)
    setEditingId(null)
    setForm({ name: '', amount: '', category: '주거', who: 'both', day_of_month: 1 })
  }

  // 추가 또는 수정 저장
  async function saveFixed() {
    const name = form.name.trim()
    if (!name || !form.amount) return
    setLoading(true)
    const row = {
      name,
      amount: -Math.abs(parseInt(form.amount)),
      category: form.category,
      icon: ICONS[form.category] || '💳',
      who: form.who,
      day_of_month: Math.min(31, Math.max(1, parseInt(form.day_of_month) || 1)),
    }
    const before = fixedList.find(f => f.id === editingId)
    const { error } = editingId
      ? await supabase.from('fixed_expenses').update(row).eq('id', editingId)
      : await supabase.from('fixed_expenses').insert([{ ...row, couple_id: coupleId }])
    if (!error) {
      if (before && before.name !== name) await syncRecurringFlag(coupleId, before.name, false)
      await syncRecurringFlag(coupleId, name, true)
      await loadFixed()
      onChange?.()
      notifyDataChanged()
      closeForm()
    } else alert('저장 중 오류가 발생했어요.')
    setLoading(false)
  }

  async function deleteFixed(id) {
    const target = fixedList.find(f => f.id === id)
    await supabase.from('fixed_expenses').delete().eq('id', id)
    if (target) await syncRecurringFlag(coupleId, target.name, false)
    await loadFixed()
    onChange?.()
    notifyDataChanged()
  }

  const inputStyle = { width: '100%', padding: '11px 14px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: 14, color: 'var(--text-primary)', background: 'var(--bg-primary)', outline: 'none' }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div style={{ background: 'var(--bg-primary)', borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 430, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '20px 20px 12px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>고정 지출 관리</span>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}><X size={22} /></button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, padding: '12px 16px 32px' }}>
          {fixedList.length === 0 && !showAdd && (
            <div style={{ textAlign: 'center', padding: '24px 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              등록된 고정 지출이 없어요<br />
              <span style={{ fontSize: 12 }}>아래 + 버튼으로 추가해보세요</span>
            </div>
          )}

          {fixedList.map(f => (
            <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', background: editingId === f.id ? 'var(--blue-light)' : 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', marginBottom: 8 }}>
              <div onClick={() => startEdit(f)} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 22 }}>{f.icon}</span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{f.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{f.category} · 매월 {f.day_of_month}일 · {f.who === 'h' ? '남편' : f.who === 'w' ? '아내' : '공동'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--red)' }}>{Math.abs(f.amount).toLocaleString()}원</span>
                <button onClick={() => startEdit(f)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary)' }}><Pencil size={15} /></button>
                <button onClick={() => deleteFixed(f.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary)' }}><Trash2 size={15} /></button>
              </div>
            </div>
          ))}

          {showAdd && (
            <div style={{ background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', padding: '14px', marginBottom: 8 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{editingId ? '고정 지출 수정' : '고정 지출 추가'}</div>
                <input style={inputStyle} placeholder="항목명 (예: 대출 이자)" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
                <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: -6 }}>카드·통장 내역에 찍히는 이름과 같아야 자동으로 연결돼요</div>
                <input style={inputStyle} placeholder="금액" type="number" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
                <select style={inputStyle} value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                  {CATEGORIES.map(c => <option key={c} value={c}>{ICONS[c]} {c}</option>)}
                </select>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[['both', '공동'], ['h', '남편'], ['w', '아내']].map(([val, label]) => (
                    <button key={val} onClick={() => setForm(f => ({ ...f, who: val }))} style={{ flex: 1, padding: '8px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: 12, cursor: 'pointer', background: form.who === val ? 'var(--blue)' : 'var(--bg-primary)', color: form.who === val ? 'white' : 'var(--text-secondary)' }}>{label}</button>
                  ))}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', flexShrink: 0 }}>매월</span>
                  <input style={{ ...inputStyle, width: 70 }} type="number" min="1" max="31" value={form.day_of_month} onChange={e => setForm(f => ({ ...f, day_of_month: e.target.value }))} />
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', flexShrink: 0 }}>일</span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={closeForm} style={{ flex: 1, padding: '10px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'none', fontSize: 13, cursor: 'pointer', color: 'var(--text-secondary)' }}>취소</button>
                  <button onClick={saveFixed} disabled={loading} style={{ flex: 2, padding: '10px', borderRadius: 'var(--radius-sm)', border: 'none', background: 'var(--blue)', color: 'white', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <Check size={14} /> {editingId ? '저장' : '추가'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {!showAdd && (
            <button onClick={() => setShowAdd(true)} style={{ width: '100%', padding: '12px', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--border)', background: 'none', fontSize: 13, color: 'var(--blue)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontWeight: 600 }}>
              <Plus size={15} /> 고정 지출 추가
            </button>
          )}
        </div>

      </div>
    </div>
  )
}