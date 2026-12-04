'use client'

import { splitAmount } from '@/lib/data'

const MONTHS = [...Array.from({ length: 23 }, (_, i) => i + 2), 30, 36, 48, 60]

// 할부 개월 선택 (2개월 이상이면 매달 나눠서 반영)
export default function InstallmentField({ total, value, onChange }) {
  const shares = splitAmount(total, value)
  const options = value === 1 || MONTHS.includes(value) ? MONTHS : [...MONTHS, value].sort((a, b) => a - b)
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '14px 16px' }}>
      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>📅 할부</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>다음 달부터 매달 1일에 나눠서 반영돼요</div>
        </div>
        <select value={value} onChange={e => onChange(Number(e.target.value))}
          style={{ flexShrink: 0, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: 16, background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
          <option value={1}>일시불</option>
          {options.map(m => <option key={m} value={m}>{m}개월</option>)}
        </select>
      </label>
      {value > 1 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 10, color: 'var(--text-secondary)' }}>
          <span>총 {total.toLocaleString()}원</span>
          <b style={{ color: 'var(--text-primary)' }}>
            매달 {shares[1].toLocaleString()}원{shares[0] !== shares[1] && ` (첫 달 ${shares[0].toLocaleString()}원)`}
          </b>
        </div>
      )}
    </div>
  )
}
