'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import Button from '@/components/ui/Button'
import { getQrProgressDetailAction, type QrProgressDetail, type QrProgressItem } from '@/app/actions/qrCustomer'
import { CUSTOMER_STATUS, fmtDate, tonerSummary, typeLabel } from '@/utils/customerRequestLabels'
import base from './QrStaffScreen.module.css'
import styles from './QrCustomerScreen.module.css'

/**
 * 고객 진행상황 (docs/QR_STICKER_PLAN.md 3.2). 목록은 요약만 누구나,
 * 상세는 요청할 때 적은 휴대폰 번호 끝 4자리를 넣어야 열린다. 연락처는 보여주지 않는다.
 */
export default function QrProgressView({ code, items, preview }: { code: string; items: QrProgressItem[]; preview: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null)

  if (items.length === 0) {
    return <p className={base.note}>최근 90일 동안 접수된 요청이 없습니다.</p>
  }

  return (
    <section>
      <p className={styles.small}>최근 90일 동안 이 회사에서 접수한 요청입니다. 내용을 보려면 요청할 때 적은 휴대폰 번호 끝 4자리를 넣어 주세요.</p>
      <ul className={styles.progressList}>
        {items.map((r) => {
          const open = openId === r.id
          return (
            <li key={r.id} className={styles.progressItem}>
              <button type="button" className={styles.progressRow} onClick={() => setOpenId(open ? null : r.id)} aria-expanded={open}>
                <span className={styles.progressMain}>
                  <span className={styles.progressTitle}>
                    {typeLabel(r.type)}
                    {r.toner?.length ? <span className={styles.progressSub}> · {tonerSummary(r.toner)}</span> : null}
                  </span>
                  <span className={styles.progressSub}>
                    {fmtDate(r.createdAt)} 접수{r.location ? ` · ${r.location}` : ''}
                    {r.name ? ` · ${r.name}` : ''}
                    {preview && r.test ? ' · 시험 접수' : ''}
                  </span>
                </span>
                <span className={r.status === 'done' ? styles.stageDone : r.status === 'received' ? styles.stageWait : styles.stage}>
                  {CUSTOMER_STATUS[r.status]}
                  {r.status === 'in_progress' && r.scheduledDate ? ` · ${fmtDate(r.scheduledDate)} 예정` : ''}
                </span>
                {open ? (
                  <ChevronDown size="1em" strokeWidth={1.5} aria-hidden className={styles.menuChevron} />
                ) : (
                  <ChevronRight size="1em" strokeWidth={1.5} aria-hidden className={styles.menuChevron} />
                )}
              </button>
              {open && <ProgressDetail code={code} requestId={r.id} />}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function ProgressDetail({ code, requestId }: { code: string; requestId: string }) {
  const [last4, setLast4] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<QrProgressDetail | null>(null)

  const check = async () => {
    setBusy(true)
    const res = await getQrProgressDetailAction({ code, requestId, last4 })
    setBusy(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setError('')
    setDetail(res.detail)
  }

  if (!detail) {
    return (
      <form
        className={styles.progressCheck}
        onSubmit={(e) => {
          e.preventDefault()
          check()
        }}
      >
        <label className={styles.legend} htmlFor={`last4-${requestId}`}>
          휴대폰 번호 끝 4자리
        </label>
        <div className={styles.progressCheckRow}>
          <input
            id={`last4-${requestId}`}
            className={styles.last4}
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={last4}
            onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
          <Button type="submit" variant="secondary" disabled={last4.length !== 4 || busy}>
            {busy ? '확인 중…' : '내용 보기'}
          </Button>
        </div>
        {error ? <p className={styles.error}>{error}</p> : null}
      </form>
    )
  }

  const filesText =
    detail.files.images + detail.files.videos === 0
      ? ''
      : detail.files.deleted > 0 && detail.files.deleted >= detail.files.images + detail.files.videos
        ? '첨부 보관 기간이 지났습니다.'
        : [detail.files.images ? `사진 ${detail.files.images}장` : '', detail.files.videos ? `영상 ${detail.files.videos}개` : ''].filter(Boolean).join(' · ') + ' 보냄'

  return (
    <div className={styles.progressDetail}>
      {detail.message ? (
        <div className={styles.progressMessage}>
          <span className={styles.legend}>담당자 안내</span>
          <p>{detail.message}</p>
        </div>
      ) : null}
      {detail.status === 'in_progress' && detail.scheduledDate ? <p className={base.note}>{fmtDate(detail.scheduledDate)} 방문·배송 예정</p> : null}
      {detail.toner?.length ? <p className={styles.progressTitle}>{tonerSummary(detail.toner)}</p> : null}
      {detail.content ? <p className={styles.manualBody}>{detail.content}</p> : null}
      {filesText ? <p className={styles.small}>{filesText}</p> : null}
    </div>
  )
}
