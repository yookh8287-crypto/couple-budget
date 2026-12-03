'use client'

import { useState, useEffect } from 'react'
import { Link, ChevronRight, Users, Download, LogOut, Moon, Sun } from 'lucide-react'
import { supabase } from '@/lib/data'

function formatDateTimeKR(isoStr) {
  if (!isoStr) return null
  const d = new Date(isoStr)
  return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}

function Toggle({ value, onChange }) {
  return (
    <div onClick={onChange} style={{ width: 44, height: 26, borderRadius: 13, cursor: 'pointer', background: value ? 'var(--blue)' : 'var(--border)', position: 'relative', transition: 'background 0.2s' }}>
      <div style={{ position: 'absolute', top: 3, left: value ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: 'white', transition: 'left 0.2s' }} />
    </div>
  )
}

export default function SettingsScreen({ onImport, onSignOut, user, profile, coupleId }) {
  const [darkMode, setDarkMode] = useState(false)
  const [coupleCode, setCoupleCode] = useState('')
  const [partnerProfile, setPartnerProfile] = useState(null)
  const [lastImportAt, setLastImportAt] = useState(null)
  const [lastImportDate, setLastImportDate] = useState(null)

  useEffect(() => {
    const theme = localStorage.getItem('theme')
    setDarkMode(theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches))
    if (coupleId) {
      loadCoupleInfo()
    }
  }, [coupleId])

  async function loadCoupleInfo() {
    const { data } = await supabase.from('couples').select('code').eq('id', coupleId).single()
    if (data) setCoupleCode(data.code)

    const { data: profiles } = await supabase.from('profiles').select('*').eq('couple_id', coupleId)
    if (profiles) {
      const partner = profiles.find(p => p.id !== user?.id)
      if (partner) setPartnerProfile(partner)
    }

    const { data: settings } = await supabase.from('couple_settings')
      .select('last_import_at, last_import_date')
      .eq('couple_id', coupleId)
      .eq('user_id', user?.id)
      .maybeSingle()
    if (settings?.last_import_at) {
      setLastImportAt(settings.last_import_at)
      setLastImportDate(settings.last_import_date)
    }
  }

  function toggleDarkMode() {
    const next = !darkMode
    setDarkMode(next)
    localStorage.setItem('theme', next ? 'dark' : 'light')
    document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light')
  }

  return (
    <div style={{ paddingBottom: 90 }}>
      <div className="topbar">
        <span style={{ fontSize: 18, fontWeight: 700 }}>설정</span>
      </div>

      {/* 내 프로필 */}
      <div className="card" style={{ marginTop: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 48, height: 48, borderRadius: '50%', background: profile?.role === 'h' ? 'var(--blue-light)' : '#fce8f3', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>
            {profile?.role === 'h' ? '👨' : '👩'}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{profile?.nickname || '사용자'}</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{user?.email}</div>
          </div>
          <button onClick={onSignOut} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'none', fontSize: 13, color: 'var(--text-secondary)', cursor: 'pointer' }}>
            <LogOut size={14} /> 로그아웃
          </button>
        </div>
      </div>

      {/* 배우자 초대 */}
      <div className="card" style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <Users size={18} color="var(--blue)" />
          <span style={{ fontSize: 14, fontWeight: 700 }}>배우자 초대</span>
        </div>
        {partnerProfile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'var(--green-light)', borderRadius: 'var(--radius-sm)', marginBottom: 12 }}>
            <span style={{ fontSize: 20 }}>{partnerProfile.role === 'h' ? '👨' : '👩'}</span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{partnerProfile.nickname}</div>
              <div style={{ fontSize: 11, color: 'var(--green)' }}>● 연결됨</div>
            </div>
          </div>
        )}
        {coupleCode ? (
          <div style={{ textAlign: 'center', padding: '16px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', marginBottom: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>배우자에게 아래 코드를 알려주세요</div>
            <div style={{ fontSize: 32, fontWeight: 700, letterSpacing: 8, color: 'var(--blue)' }}>{coupleCode}</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 8 }}>배우자가 회원가입 후 이 코드를 입력하면 연결돼요</div>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '16px 0', fontSize: 13, color: 'var(--text-secondary)' }}>코드를 불러오는 중...</div>
        )}
        <button onClick={() => { if (coupleCode) { navigator.clipboard?.writeText(coupleCode); alert(`코드 ${coupleCode} 가 복사됐어요!`) } }} style={{ width: '100%', padding: '12px', borderRadius: 'var(--radius-sm)', border: '1px dashed var(--border)', background: 'none', fontSize: 13, color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Link size={14} /> 코드 복사하기
        </button>
      </div>

      {/* 화면 설정 */}
      <div className="card" style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {darkMode ? <Moon size={18} color="var(--blue)" /> : <Sun size={18} color="var(--blue)" />}
            <span style={{ fontSize: 14, fontWeight: 700 }}>다크 모드</span>
          </div>
          <Toggle value={darkMode} onChange={toggleDarkMode} />
        </div>
      </div>

      {/* 데이터 가져오기 */}
      <div className="card" style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <Download size={18} color="var(--blue)" />
          <span style={{ fontSize: 14, fontWeight: 700 }}>데이터 가져오기</span>
        </div>
        {lastImportAt && (
          <div style={{ padding: '8px 12px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>마지막 가져오기</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>
              📅 {formatDateTimeKR(lastImportAt)}
            </div>
            {lastImportDate && (
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                다음 가져오기 시 이 날짜 이후부터 자동 설정돼요
              </div>
            )}
          </div>
        )}
        <button onClick={onImport} style={{ width: '100%', padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 22 }}>🏦</span>
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>뱅크샐러드 가져오기</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>엑셀 파일로 내역 한번에 가져오기</div>
            </div>
          </div>
          <ChevronRight size={18} color="var(--text-tertiary)" />
        </button>
      </div>

      <div style={{ textAlign: 'center', marginTop: 20, fontSize: 12, color: 'var(--text-tertiary)' }}>우리 가계부 v0.1.0</div>
    </div>
  )
}
