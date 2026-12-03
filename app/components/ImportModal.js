'use client'

import { useState, useRef, useEffect } from 'react'
import { X, CheckCircle, AlertCircle } from 'lucide-react'
import * as XLSX from 'xlsx'
import { supabase, getFixedExpenses, fixedNameSet, isFixedTx, mapBanksaladCategory, isOwnTransfer, isCardPayment, CATEGORY_ICONS, EXPENSE_CATEGORIES, INCOME_CATEGORIES, fetchAllRows, normalizeName } from '@/lib/data'

function todayParts() {
  const now = new Date()
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')]
}

function formatDateTimeKR(isoStr) {
  if (!isoStr) return null
  const d = new Date(isoStr)
  return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}

export default function ImportModal({ onClose, onImport, onReview, coupleId, who, userId }) {
  const [step, setStep] = useState('upload')
  const [parsed, setParsed] = useState([])
  const [duplicates, setDuplicates] = useState([])
  const [transferFixIds, setTransferFixIds] = useState([]) // 기존 내역 중 제외 처리할 내계좌이체
  const [learnedCount, setLearnedCount] = useState(0)
  const [inserted, setInserted] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [startDate, setStartDate] = useState(() => { const [y, m] = todayParts(); return `${y}-${m}-01` })
  const [endDate, setEndDate] = useState(() => todayParts().join('-'))
  const [lastImportAt, setLastImportAt] = useState(null)
  const fileRef = useRef()

  // 마지막 가져오기 기록이 있으면 그 다음 날부터 시작
  useEffect(() => {
    if (coupleId && userId) {
      supabase.from('couple_settings')
        .select('last_import_at, last_import_date')
        .eq('couple_id', coupleId)
        .eq('user_id', userId)
        .maybeSingle()
        .then(({ data }) => {
          if (data?.last_import_at) {
            setLastImportAt(data.last_import_at)
            if (data.last_import_date) setStartDate(data.last_import_date)
          }
        })
    }
  }, [coupleId, userId])

  function parseAmount(raw) {
    if (!raw) return 0
    return parseInt(String(raw).replace(/[^0-9-]/g, '')) || 0
  }

  function parseDate(raw) {
    if (!raw && raw !== 0) return null
    if (typeof raw === 'number') {
      const d = new Date(Math.round((raw - 25569) * 86400 * 1000))
      const y = d.getUTCFullYear()
      const mo = String(d.getUTCMonth() + 1).padStart(2, '0')
      const day = String(d.getUTCDate()).padStart(2, '0')
      return `${y}-${mo}-${day}`
    }
    const s = String(raw).trim()
    const m = s.match(/(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})/)
    if (m) return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`
    return null
  }

  async function handleFile(file) {
    setError('')
    setLoading(true)
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array' })

      let ws = null
      for (const sheetName of wb.SheetNames) {
        const sheet = wb.Sheets[sheetName]
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
        if (rows.length > 0) {
          const firstRow = rows[0].map(c => String(c).trim())
          if (firstRow.includes('날짜')) { ws = sheet; break }
        }
      }
      if (!ws) {
        setError('날짜 컬럼을 찾을 수 없어요. 뱅크샐러드 엑셀 파일인지 확인해주세요.')
        setLoading(false)
        return
      }

      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
      const headers = rows[0].map(c => String(c).trim())

      const col = (name) => headers.indexOf(name)
      const dateCol = col('날짜')
      const bigCatCol = col('대분류')
      const smallCatCol = col('소분류')
      const nameCol = col('내용')
      const amountCol = col('금액')
      const paymentCol = col('결제수단')
      const memoCol = col('메모')
      const typeCol = col('타입')


      // 등록된 고정지출과 이름이 같으면 정기 결제로 표시
      const fixedNames = fixedNameSet(await getFixedExpenses(coupleId))

      // 기존 내역 전체 (중복 체크 + 가게별로 마지막에 지정한 카테고리 기억)
      const existingAll = await fetchAllRows(() => supabase
        .from('transactions')
        .select('id, name, amount, date, category, icon, excluded')
        .eq('couple_id', coupleId)
        .order('date', { ascending: false })
        .order('id', { ascending: true }))
      const learned = {}
      for (const t of existingAll) {
        const key = `${normalizeName(t.name)}|${t.amount > 0 ? '+' : '-'}`
        // 고정 카테고리에 있는 것만 기억 ('기타'와 예전 카테고리는 제외)
        const valid = t.amount > 0 ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
        if (learned[key] || t.category === '기타' || !valid.some(c => c.name === t.category)) continue
        learned[key] = { category: t.category, icon: CATEGORY_ICONS[t.category] }
      }
      let learnedHits = 0

      const txList = []
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i]
        if (!row || row.every(c => c === '')) continue

        const date = parseDate(row[dateCol])
        if (!date) continue

        if (startDate && date < startDate) continue
        if (endDate && date > endDate) continue

        const amount = parseAmount(row[amountCol])
        if (amount === 0) continue

        const name = String(row[nameCol] || '').trim() || '내역없음'
        const big = row[bigCatCol]
        const small = smallCatCol >= 0 ? row[smallCatCol] : ''
        const transfer = isOwnTransfer(big, small, typeCol >= 0 ? row[typeCol] : '')

        const cardPayment = !transfer && amount < 0 && isCardPayment(big, small)

        // 카테고리: 같은 가게에 예전에 지정한 카테고리 > 뱅크샐러드 분류 변환
        const prev = transfer || cardPayment ? null : learned[`${normalizeName(name)}|${amount > 0 ? '+' : '-'}`]
        if (prev) learnedHits++
        const category = transfer ? '내계좌이체' : cardPayment ? '기타' : prev?.category || mapBanksaladCategory(big, small, amount)
        const icon = prev?.icon || CATEGORY_ICONS[category] || (amount > 0 ? '💰' : '💳')
        const payment = paymentCol >= 0 ? String(row[paymentCol] || '').trim() : ''
        const memo = memoCol >= 0 ? String(row[memoCol] || '').trim() : ''

        txList.push({
          date,
          name,
          amount,
          category,
          icon,
          who: who || 'h',
          recurring: !transfer && !cardPayment && isFixedTx({ name }, fixedNames),
          unnecessary: false,
          excluded: transfer || cardPayment, // 내계좌이체·카드대금은 목록엔 보이되 합계에서 제외
          hidden: false,
          couple_id: coupleId,
          memo,
          payment_method: payment,
        })
      }

      if (txList.length === 0) {
        setError('가져올 내역이 없어요. 날짜 범위를 확인해주세요.')
        setLoading(false)
        return
      }

      // 중복 체크 (날짜|이름|금액)
      const existingMap = {}
      for (const t of existingAll) {
        const key = `${t.date}|${t.name}|${t.amount}`
        if (!existingMap[key]) existingMap[key] = []
        existingMap[key].push(t)
      }
      const newTxs = []
      const dupTxs = []
      const fixIds = []
      for (const tx of txList) {
        const key = `${tx.date}|${tx.name}|${tx.amount}`
        if (existingMap[key]) {
          dupTxs.push(tx)
          // 예전에 가져온 내계좌이체가 합계에 포함돼 있으면 제외 처리 대상
          if (tx.category === '내계좌이체') existingMap[key].filter(t => !t.excluded).forEach(t => fixIds.push(t.id))
        } else newTxs.push(tx)
      }

      setParsed(newTxs)
      setDuplicates(dupTxs)
      setTransferFixIds([...new Set(fixIds)])
      setLearnedCount(learnedHits)
      setStep('preview')
    } catch (e) {
      setError('파일을 읽는 중 오류가 발생했어요: ' + e.message)
    }
    setLoading(false)
  }

  async function handleConfirm() {
    if (parsed.length === 0 && transferFixIds.length === 0) return
    setLoading(true)
    try {
      if (parsed.length > 0) setInserted((await onImport(parsed)) || [])

      // 기존 내계좌이체 내역 제외 처리
      for (let i = 0; i < transferFixIds.length; i += 200) {
        const ids = transferFixIds.slice(i, i + 200)
        const { error: fixError } = await supabase.from('transactions')
          .update({ excluded: true, category: '내계좌이체', icon: CATEGORY_ICONS['내계좌이체'] })
          .in('id', ids)
        if (fixError) throw fixError
      }

      const now = new Date().toISOString()
      const nextStartDate = (() => {
        const d = new Date(endDate)
        d.setDate(d.getDate() + 1)
        return d.toISOString().split('T')[0]
      })()

      const { data: existing } = await supabase
        .from('couple_settings')
        .select('id')
        .eq('couple_id', coupleId)
        .eq('user_id', userId)
        .maybeSingle()

      if (existing?.id) {
        await supabase.from('couple_settings').update({
          last_import_at: now,
          last_import_date: nextStartDate,
          updated_at: now,
        }).eq('id', existing.id)
      } else {
        await supabase.from('couple_settings').insert({
          couple_id: coupleId,
          user_id: userId,
          last_import_at: now,
          last_import_date: nextStartDate,
          updated_at: now,
        })
      }

      setStep('done')
    } catch (e) {
      setError('저장 중 오류가 발생했어요.')
    }
    setLoading(false)
  }

  const canConfirm = parsed.length > 0 || transferFixIds.length > 0
  const reviewList = inserted.filter(t => !t.excluded)

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: 'var(--bg-primary)', borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 430, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>

        <div style={{ padding: '20px 20px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 22 }}>🏦</span>
            <span style={{ fontSize: 16, fontWeight: 700 }}>뱅크샐러드 가져오기</span>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}><X size={22} /></button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, padding: '16px 20px 32px' }}>

          {lastImportAt && step === 'upload' && (
            <div style={{ padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', marginBottom: 16, fontSize: 12, color: 'var(--text-secondary)' }}>
              내 마지막 가져오기: <strong style={{ color: 'var(--text-primary)' }}>{formatDateTimeKR(lastImportAt)}</strong>
            </div>
          )}

          {step === 'upload' && (
            <>
              <div style={{ marginBottom: 20 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 10 }}>가져올 날짜 범위</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
                    style={{ flex: 1, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: 14, background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }} />
                  <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>~</span>
                  <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
                    style={{ flex: 1, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: 14, background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }} />
                </div>
              </div>

              <div onClick={() => fileRef.current?.click()}
                style={{ border: '2px dashed var(--border)', borderRadius: 'var(--radius-md)', padding: '40px 20px', textAlign: 'center', cursor: 'pointer', background: 'var(--bg-secondary)' }}>
                <div style={{ fontSize: 36, marginBottom: 12 }}>📂</div>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>엑셀 파일 선택</div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>뱅크샐러드 → 내보내기 → 엑셀(.xlsx)</div>
              </div>
              <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }}
                onChange={e => { if (e.target.files[0]) handleFile(e.target.files[0]) }} />

              {error && (
                <div style={{ marginTop: 14, padding: '12px 14px', background: '#fff0f0', borderRadius: 'var(--radius-sm)', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <AlertCircle size={16} color="#e03" style={{ flexShrink: 0, marginTop: 1 }} />
                  <span style={{ fontSize: 13, color: '#c00' }}>{error}</span>
                </div>
              )}
              {loading && <div style={{ textAlign: 'center', marginTop: 20, color: 'var(--text-secondary)', fontSize: 14 }}>파일 분석 중...</div>}
            </>
          )}

          {step === 'preview' && (
            <>
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>가져오기 미리보기</div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <div style={{ flex: 1, padding: '12px', background: 'var(--green-light)', borderRadius: 'var(--radius-sm)', textAlign: 'center' }}>
                    <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--green)' }}>{parsed.length}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>새 내역</div>
                  </div>
                  <div style={{ flex: 1, padding: '12px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', textAlign: 'center' }}>
                    <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-secondary)' }}>{duplicates.length}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>중복 (건너뜀)</div>
                  </div>
                </div>
              </div>

              {(transferFixIds.length > 0 || learnedCount > 0 || parsed.some(t => t.excluded)) && (
                <div style={{ padding: '10px 12px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', marginBottom: 12, fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                  {parsed.some(t => t.excluded) && <div>↔️ 내계좌이체·카드대금 {parsed.filter(t => t.excluded).length}건은 합계에서 제외돼요</div>}
                  {transferFixIds.length > 0 && <div>↔️ 이미 있는 내계좌이체 {transferFixIds.length}건을 합계에서 제외해요</div>}
                  {learnedCount > 0 && <div>🏷️ {learnedCount}건은 예전에 지정한 카테고리로 넣어요</div>}
                </div>
              )}

              {parsed.length > 0 && (
                <div style={{ maxHeight: 280, overflowY: 'auto', marginBottom: 16 }}>
                  {parsed.slice(0, 30).map((tx, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', marginBottom: 6 }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{tx.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{tx.date} · {tx.category}</div>
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                        {tx.amount < 0 ? '-' : '+'}{Math.abs(tx.amount).toLocaleString()}원
                      </div>
                    </div>
                  ))}
                  {parsed.length > 30 && (
                    <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-secondary)', padding: '8px 0' }}>
                      외 {parsed.length - 30}건 더...
                    </div>
                  )}
                </div>
              )}

              {error && (
                <div style={{ marginBottom: 14, padding: '12px 14px', background: '#fff0f0', borderRadius: 'var(--radius-sm)', fontSize: 13, color: '#c00' }}>{error}</div>
              )}

              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => { setStep('upload'); setParsed([]); setDuplicates([]); setTransferFixIds([]); setLearnedCount(0); setError('') }}
                  style={{ flex: 1, padding: '14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'none', fontSize: 14, fontWeight: 600, cursor: 'pointer', color: 'var(--text-secondary)' }}>
                  다시 선택
                </button>
                <button onClick={handleConfirm} disabled={loading || !canConfirm}
                  style={{ flex: 2, padding: '14px', borderRadius: 'var(--radius-md)', border: 'none', background: canConfirm ? 'var(--blue)' : 'var(--border)', color: 'white', fontSize: 14, fontWeight: 700, cursor: canConfirm ? 'pointer' : 'default' }}>
                  {loading ? '저장 중...' : parsed.length > 0 ? `${parsed.length}건 가져오기` : `내계좌이체 ${transferFixIds.length}건 제외하기`}
                </button>
              </div>
            </>
          )}

          {step === 'done' && (
            <div style={{ textAlign: 'center', padding: '30px 0' }}>
              <CheckCircle size={52} color="var(--green)" style={{ marginBottom: 16 }} />
              <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>가져오기 완료!</div>
              <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 28 }}>
                {parsed.length}건이 추가됐어요.
                {transferFixIds.length > 0 && <><br />내계좌이체 {transferFixIds.length}건을 합계에서 제외했어요.</>}
              </div>
              {reviewList.length > 0 && onReview ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 10px' }}>
                  <button onClick={() => onReview(reviewList)} style={{ padding: '14px', borderRadius: 'var(--radius-md)', background: 'var(--blue)', color: 'white', border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
                    새 내역 {reviewList.length}건 카테고리·메모 확인하기
                  </button>
                  <button onClick={onClose} style={{ padding: '12px', borderRadius: 'var(--radius-md)', background: 'none', border: 'none', color: 'var(--text-secondary)', fontSize: 14, cursor: 'pointer' }}>
                    나중에 할게요
                  </button>
                </div>
              ) : (
                <button onClick={onClose} style={{ padding: '14px 40px', borderRadius: 'var(--radius-md)', background: 'var(--blue)', color: 'white', border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
                  확인
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}