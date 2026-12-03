'use client'

import { useState } from 'react'

// 포인트 사용 체크 + 금액 수정 (체크하면 전액이 기본값)
export default function PointField({ total, value, onChange }) {
  const [on, setOn] = useState(value > 0) // 금액을 지우는 동안에도 입력칸 유지
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '14px 16px' }}>
      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>🎁 포인트 사용</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>체크하면 전액, 일부만 썼다면 금액을 고쳐주세요</div>
        </div>
        <input type="checkbox" checked={on} onChange={() => { setOn(!on); onChange(on ? 0 : total) }}
          style={{ width: 22, height: 22, flexShrink: 0, accentColor: 'var(--blue)' }} />
      </label>
      {on && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              inputMode="numeric"
              aria-label="포인트 사용 금액"
              value={value.toLocaleString()}
              onFocus={e => e.target.select()}
              onChange={e => {
                const n = parseInt(e.target.value.replace(/\D/g, ''), 10) || 0
                onChange(Math.min(total, n))
              }}
              style={{ flex: 1, minWidth: 0, padding: '11px 14px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: 16, textAlign: 'right', outline: 'none', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}
            />
            <span style={{ fontSize: 14 }}>원</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 8, color: 'var(--text-secondary)' }}>
            <span>실제 지출</span>
            <b style={{ color: 'var(--text-primary)' }}>{(total - value).toLocaleString()}원</b>
          </div>
        </div>
      )}
    </div>
  )
}
