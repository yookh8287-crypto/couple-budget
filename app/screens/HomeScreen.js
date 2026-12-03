'use client'

import { useState, useMemo } from 'react'
import TransactionItem from '@/app/components/TransactionItem'
import TransactionFilter, { applyFilter } from '@/app/components/TransactionFilter'
import { formatKRW, formatMan, filterByMember, fixedNameSet, isFixedTx, monthStats, comparePeriod, buildCutSuggestions, sumPoints } from '@/lib/data'
import { X } from 'lucide-react'

const MONTHS = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월']

// 지난달 대비 증감 표시 (지출은 늘면 빨강)
function Delta({ value, suffix = '' }) {
  if (value === 0) return <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>변동 없음</span>
  const up = value > 0
  return (
    <span style={{ fontSize: 11, fontWeight: 600, color: up ? 'var(--red)' : 'var(--green)' }}>
      {up ? '▲' : '▼'} {formatMan(value)}{suffix}
    </span>
  )
}

export default function HomeScreen({ transactions, fixedList, onToggleUnnecessary, onUpdate, onToggleExcluded, onToggleHidden, coupleId }) {
  const [member, setMember] = useState('all')
  const [monthIdx, setMonthIdx] = useState(new Date().getMonth())
  const [year, setYear] = useState(new Date().getFullYear())
  const [modal, setModal] = useState(null)
  const [filter, setFilter] = useState('latest')
  const [modalFilter, setModalFilter] = useState('latest')

  function changeMonth(d) {
    const date = new Date(year, monthIdx + d, 1)
    setYear(date.getFullYear())
    setMonthIdx(date.getMonth())
  }

  function openModal(type) {
    setModal(type)
    setModalFilter('latest')
  }

  const nameSet = useMemo(() => fixedNameSet(fixedList), [fixedList])
  const memberTx = useMemo(() => filterByMember(transactions, member), [transactions, member])

  // 이번 달(전체) / 비교용(이번 달은 오늘까지 vs 지난달 같은 기간)
  const period = comparePeriod(year, monthIdx)
  const cur = monthStats(memberTx, nameSet, year, monthIdx)
  const curPart = monthStats(memberTx, nameSet, year, monthIdx, period.curUpto)
  const prev = monthStats(memberTx, nameSet, period.prevY, period.prevM, period.prevUpto)
  const prevFull = monthStats(memberTx, nameSet, period.prevY, period.prevM)
  const variableDelta = curPart.variable - prev.variable
  const suggestions = buildCutSuggestions(curPart.cats, prev.cats, 2)

  const fixedPct = cur.expense > 0 ? Math.round((cur.fixed / cur.expense) * 100) : 0

  // 목록 (excluded 포함, TransactionItem에서 그레이+취소선 처리)
  const monthList = memberTx.filter(t => {
    const d = new Date(t.date)
    return d.getFullYear() === year && d.getMonth() === monthIdx
  })
  const active = monthList.filter(t => !t.excluded)
  const monthPoints = sumPoints(monthList)
  const yearPoints = sumPoints(memberTx.filter(t => new Date(t.date).getFullYear() === year))
  const fixedTx = active.filter(t => t.amount < 0 && isFixedTx(t, nameSet))
  const variableTx = active.filter(t => t.amount < 0 && !isFixedTx(t, nameSet))
  const incomeTx = active.filter(t => t.amount > 0)

  const modalConfig = {
    fixed: { title: '고정 지출', list: applyFilter(fixedTx, modalFilter), summary: `-${formatKRW(cur.fixed)}`, count: fixedTx.length },
    variable: { title: '고정외 지출', list: applyFilter(variableTx, modalFilter), summary: `-${formatKRW(cur.variable)}`, count: variableTx.length },
    income: { title: '수입 내역', list: applyFilter(incomeTx, modalFilter), summary: formatKRW(cur.income), summaryColor: 'var(--green)', count: incomeTx.length },
    all: { title: '전체 거래 내역', list: applyFilter(monthList, modalFilter), summary: null, count: monthList.length },
  }

  return (
    <div style={{ paddingBottom: 90 }}>
      <div className="topbar">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 18, fontWeight: 700 }}>우리 가계부</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button onClick={() => changeMonth(-1)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--text-secondary)', padding: '2px 6px' }}>‹</button>
            <span style={{ fontSize: 13, fontWeight: 600, minWidth: 72, textAlign: 'center' }}>{year}년 {MONTHS[monthIdx]}</span>
            <button onClick={() => changeMonth(1)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--text-secondary)', padding: '2px 6px' }}>›</button>
          </div>
        </div>
      </div>

      <div className="member-tabs">
        {[['all', '전체'], ['h', '👨 남편'], ['w', '👩 아내']].map(([val, label]) => (
          <button key={val} className={`member-tab ${member === val ? 'active' : ''}`} onClick={() => setMember(val)}>
            {label}
          </button>
        ))}
      </div>

      {/* 이번 달 리포트 */}
      <div className="card" style={{ marginTop: 12 }}>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>{MONTHS[monthIdx]} 총 지출</div>
        <div style={{ fontSize: 28, fontWeight: 700, marginBottom: 12 }}>{formatKRW(cur.expense)}</div>

        {/* 고정 vs 고정외 비율 바 */}
        <div style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: 'var(--bg-secondary)', marginBottom: 12 }}>
          <div style={{ width: `${fixedPct}%`, background: 'var(--text-tertiary)' }} />
          <div style={{ flex: 1, background: cur.variable > 0 ? 'var(--blue)' : 'transparent' }} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div className="stat-box" onClick={() => openModal('fixed')} style={{ cursor: 'pointer' }}>
            <div className="stat-label">
              <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 2, background: 'var(--text-tertiary)', marginRight: 5 }} />
              고정
            </div>
            <div className="stat-value">{formatKRW(cur.fixed)}</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{fixedTx.length}건</div>
          </div>
          <div className="stat-box" onClick={() => openModal('variable')} style={{ cursor: 'pointer' }}>
            <div className="stat-label">
              <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 2, background: 'var(--blue)', marginRight: 5 }} />
              고정외
            </div>
            <div className="stat-value">{formatKRW(cur.variable)}</div>
            <div style={{ marginTop: 2 }}><Delta value={variableDelta} /></div>
          </div>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 8, textAlign: 'right' }}>
          고정외 증감은 {period.label} 대비
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border)', marginTop: 12, paddingTop: 12 }}>
          <div onClick={() => openModal('income')} style={{ cursor: 'pointer' }}>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>수입</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--green)' }}>{formatKRW(cur.income)}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>저축률</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: cur.savingsRate !== null && cur.savingsRate < 0 ? 'var(--red)' : 'var(--text-primary)' }}>
              {cur.savingsRate !== null ? `${cur.savingsRate}%` : '-'}
              {prevFull.savingsRate !== null && (
                <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--text-secondary)', marginLeft: 6 }}>지난달 {prevFull.savingsRate}%</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 포인트로 아낀 돈 */}
      {monthPoints > 0 && (
        <div className="card" style={{ marginTop: 10, padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>🎁 포인트로 아낀 돈</span>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--green)' }}>{formatKRW(monthPoints)}</div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{year}년 누적 {formatKRW(yearPoints)}</div>
          </div>
        </div>
      )}

      {/* 줄여볼 항목 */}
      {suggestions.length > 0 && (
        <div className="card" style={{ marginTop: 10, padding: '16px 18px' }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>💡 이번 달 줄여볼 항목</div>
          {suggestions.map(s => (
            <div key={s.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{s.icon} {s.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 1 }}>
                  {s.count}회 · 회당 {formatMan(s.avg)}
                  {s.reduce > 0 && ` · ${s.reduce}회 줄이면 ${formatMan(s.saving)} 절약`}
                </div>
              </div>
              <div style={{ flexShrink: 0, marginLeft: 8 }}>
                {s.delta > 0 ? <Delta value={s.delta} /> : <span style={{ fontSize: 12, fontWeight: 600 }}>{formatMan(s.amount)}</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px 0' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>최근 거래 내역</span>
        <button onClick={() => openModal('all')} style={{ fontSize: 12, color: 'var(--blue)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
          자세히 보기 →
        </button>
      </div>

      <TransactionFilter value={filter} onChange={setFilter} />

      <div style={{ background: 'var(--bg-primary)', borderRadius: 'var(--radius-lg)', margin: '4px 16px 0', overflow: 'hidden', border: '1px solid var(--border)' }}>
        {monthList.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 0', fontSize: 13, color: 'var(--text-secondary)' }}>
            {year}년 {MONTHS[monthIdx]} 거래 내역이 없어요<br />
            <span style={{ fontSize: 12 }}>설정에서 뱅크샐러드 내역을 가져와보세요</span>
          </div>
        ) : (
          applyFilter(monthList, filter).slice(0, 5).map(tx => (
            <TransactionItem key={tx.id} tx={tx} onToggleUnnecessary={onToggleUnnecessary} onUpdate={onUpdate} onToggleExcluded={onToggleExcluded} onToggleHidden={onToggleHidden} coupleId={coupleId} />
          ))
        )}
      </div>

      {modal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={() => setModal(null)}>
          <div style={{ background: 'var(--bg-primary)', borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 430, maxHeight: '85vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: '20px 20px 8px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{modalConfig[modal].title}</span>
                <button onClick={() => setModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>
                  <X size={22} />
                </button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                {modalConfig[modal].summary && (
                  <span style={{ fontSize: 14, fontWeight: 700, color: modalConfig[modal].summaryColor || 'var(--text-primary)' }}>
                    {modalConfig[modal].summary}
                  </span>
                )}
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', marginLeft: 'auto' }}>
                  총 {modalConfig[modal].count}건
                </span>
              </div>
            </div>
            <div style={{ padding: '0 0 4px' }}>
              <TransactionFilter value={modalFilter} onChange={setModalFilter} />
            </div>
            <div style={{ overflowY: 'auto', flex: 1, paddingBottom: 20 }}>
              {modalConfig[modal].list.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 0', fontSize: 13, color: 'var(--text-secondary)' }}>내역이 없어요</div>
              ) : (
                modalConfig[modal].list.map(tx => (
                  <TransactionItem key={tx.id} tx={tx} onToggleUnnecessary={onToggleUnnecessary} onUpdate={onUpdate} onToggleExcluded={onToggleExcluded} onToggleHidden={onToggleHidden} coupleId={coupleId} />
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
