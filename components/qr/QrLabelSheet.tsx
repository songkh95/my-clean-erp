'use client'

import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { Printer } from 'lucide-react'
import Button from '@/components/ui/Button'
import InputField from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import { getQrPrintAction, type QrSettings } from '@/app/actions/qrTags'
import {
  PAGE_HEIGHT_MM,
  PAGE_WIDTH_MM,
  QR_LABEL_FORMATS,
  centeredMargins,
  findQrLabelFormat,
  qrTagUrl,
} from '@/utils/qrLabelFormats'
import styles from './QrLabelSheet.module.css'

type Props = {
  batchId?: string
  codes?: string[]
  format?: string
}

/** 보정값 입력: -10 ~ 10mm, 0.5mm 단위 */
function parseOffset(v: string) {
  const n = Number(v)
  if (!Number.isFinite(n)) return 0
  return Math.max(-10, Math.min(10, n))
}

export default function QrLabelSheet({ batchId, codes: codesParam, format }: Props) {
  const [codes, setCodes] = useState<string[]>([])
  const [settings, setSettings] = useState<QrSettings | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [formatId, setFormatId] = useState(() => findQrLabelFormat(format).id)
  const [dy, setDy] = useState('0')
  const [dx, setDx] = useState('0')
  const [skip, setSkip] = useState('0')
  const [outline, setOutline] = useState(false)
  const [svgs, setSvgs] = useState<Record<string, string>>({})
  const [origin] = useState(() => (typeof window === 'undefined' ? '' : window.location.origin))

  const codesKey = (codesParam ?? []).join(',')

  useEffect(() => {
    let alive = true
    getQrPrintAction({ batchId, codes: codesKey ? codesKey.split(',') : undefined }).then((res) => {
      if (!alive) return
      if (!res.ok) setError(res.message)
      else {
        setCodes(res.codes)
        setSettings(res.settings)
        if (!format && res.labelFormat) setFormatId(findQrLabelFormat(res.labelFormat).id)
      }
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [batchId, codesKey, format])

  useEffect(() => {
    if (!settings) return
    let alive = true
    Promise.all(
      codes.map(async (code) => {
        const svg = await QRCode.toString(qrTagUrl(settings.baseUrl, code, origin), {
          type: 'svg',
          errorCorrectionLevel: 'M',
          margin: 1,
        })
        return [code, svg] as const
      }),
    ).then((pairs) => {
      if (alive) setSvgs(Object.fromEntries(pairs))
    })
    return () => {
      alive = false
    }
  }, [codes, settings, origin])

  const fmt = findQrLabelFormat(formatId)
  const perPage = fmt.cols * fmt.rows
  const skipN = Math.max(0, Math.min(perPage - 1, Math.floor(Number(skip) || 0)))
  const margins = centeredMargins(fmt)
  const compact = fmt.height < 30

  // 첫 장의 앞 칸은 비워 둔다 (쓰다 남은 라벨지용)
  const pages = useMemo(() => {
    const cells: (string | null)[] = [...Array(skipN).fill(null), ...codes]
    const out: (string | null)[][] = []
    for (let i = 0; i < cells.length; i += perPage) out.push(cells.slice(i, i + perPage))
    return out
  }, [codes, skipN, perPage])

  const baseUrl = settings?.baseUrl ?? ''
  const baseWarning = !settings
    ? ''
    : !baseUrl
      ? `QR 기본 주소가 정해지지 않아 지금 주소(${origin})로 인쇄됩니다. 스티커에 인쇄된 주소는 나중에 바꿀 수 없습니다. 시험 인쇄만 하고, 실제 부착용은 설정에서 회사 도메인을 정한 뒤 인쇄하세요.`
      : /localhost|127\.0\.0\.1/.test(baseUrl)
        ? 'QR 기본 주소가 이 컴퓨터 주소입니다. 고객 폰에서는 열리지 않습니다.'
        : ''

  const sheetVars = {
    '--page-w': `${PAGE_WIDTH_MM}mm`,
    '--page-h': `${PAGE_HEIGHT_MM}mm`,
    '--cols': fmt.cols,
    '--cell-w': `${fmt.width}mm`,
    '--cell-h': `${fmt.height}mm`,
    '--gap-x': `${fmt.gapX}mm`,
    '--gap-y': `${fmt.gapY}mm`,
    '--pad-top': `${margins.top + parseOffset(dy)}mm`,
    '--pad-left': `${margins.left + parseOffset(dx)}mm`,
  } as React.CSSProperties

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarHead}>
          <h1 className={styles.title}>QR 라벨 인쇄</h1>
          <span className={styles.summary}>
            <span className={styles.num}>{codes.length}</span>개 · <span className={styles.num}>{pages.length}</span>장
          </span>
          <Button variant="primary" onClick={() => window.print()} disabled={loading || codes.length === 0}>
            <Printer size="1em" strokeWidth={1.5} aria-hidden />
            인쇄
          </Button>
        </div>
        <div className={styles.controls}>
          <Select label="라벨지 규격" value={formatId} onChange={(e) => setFormatId(e.target.value)}>
            {QR_LABEL_FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
          <InputField label="위 보정 (mm)" inputMode="decimal" value={dy} onChange={(e) => setDy(e.target.value)} hint="+는 아래로" />
          <InputField label="왼쪽 보정 (mm)" inputMode="decimal" value={dx} onChange={(e) => setDx(e.target.value)} hint="+는 오른쪽으로" />
          <InputField
            label="앞에서 건너뛸 칸"
            inputMode="numeric"
            value={skip}
            onChange={(e) => setSkip(e.target.value.replace(/\D/g, ''))}
            hint="쓰다 남은 라벨지용"
          />
          <label className={styles.check}>
            <input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} />
            칸 테두리 표시 (시험 인쇄용)
          </label>
        </div>
        <p className={styles.note}>
          인쇄 창에서 배율은 실제 크기(100%), 여백은 없음으로 고르세요. 먼저 일반 종이에 테두리를 켜고 인쇄해 라벨지와 겹쳐 본 뒤 보정하세요.
        </p>
        {baseWarning ? <p className={styles.warn}>{baseWarning}</p> : null}
        {error ? <p className={styles.error}>{error}</p> : null}
        {loading ? <p className={styles.note}>불러오는 중…</p> : null}
      </div>

      <div className={styles.pages} style={sheetVars}>
        {pages.map((cells, pi) => (
          <div key={pi} className={styles.page}>
            <div className={styles.grid}>
              {cells.map((code, ci) => (
                <div key={ci} className={`${styles.cell} ${outline ? styles.outline : ''} ${compact ? styles.compact : ''}`}>
                  {code ? (
                    <>
                      <div className={styles.qr} dangerouslySetInnerHTML={{ __html: svgs[code] ?? '' }} />
                      <div className={styles.text}>
                        {settings?.labelTitle ? <div className={styles.labelTitle}>{settings.labelTitle}</div> : null}
                        {settings?.labelNote ? <div className={styles.labelNote}>{settings.labelNote}</div> : null}
                        <div className={styles.labelCode}>{code}</div>
                        {settings?.labelPhone ? <div className={styles.labelPhone}>{settings.labelPhone}</div> : null}
                      </div>
                    </>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
