'use client'

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Download } from 'lucide-react'
import Button from '@/components/ui/Button'
import { toast } from '@/components/ui/Toast'
import styles from '@/app/settings/settings.module.css'
import qrStyles from './MobileLogQrSettings.module.css'

const MOBILE_LOG_PATH = '/m/log'

function isLocalOrigin(origin: string) {
  return /\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(origin)
}

/** 복합기 스티커용 QR: 찍으면 모바일 현장 일지(/m/log)가 열린다. 모든 스티커에 같은 QR */
export default function MobileLogQrSettings() {
  // 설정 > 서비스 탭을 눌렀을 때만 그려지므로 브라우저 주소를 바로 읽어도 된다
  const [url, setUrl] = useState(() =>
    typeof window === 'undefined' ? '' : window.location.origin + MOBILE_LOG_PATH
  )
  const [svg, setSvg] = useState('')

  useEffect(() => {
    if (!url) return
    let cancelled = false
    // 오류 정정 M: 스티커가 조금 긁혀도 읽힘. 여백(margin) 2칸은 인쇄 시 인식에 필요
    QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 })
      .then((out) => {
        if (!cancelled) setSvg(out)
      })
      .catch(() => {
        if (!cancelled) setSvg('')
      })
    return () => {
      cancelled = true
    }
  }, [url])

  const download = (blob: Blob, name: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const downloadSvg = () => {
    if (!svg) return
    download(new Blob([svg], { type: 'image/svg+xml' }), 'qr-현장일지.svg')
  }

  const downloadPng = async () => {
    try {
      // 인쇄용 고해상도 (약 3cm @ 300dpi 이상)
      const dataUrl = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 1024 })
      const blob = await (await fetch(dataUrl)).blob()
      download(blob, 'qr-현장일지.png')
    } catch {
      toast.error('PNG 파일을 만들지 못했습니다.')
    }
  }

  const local = url ? isLocalOrigin(url) : false

  return (
    <div>
      <div className={styles.field}>
        <label className={styles.label} htmlFor="mobile-log-qr-url">QR 주소</label>
        <input
          id="mobile-log-qr-url"
          className={styles.input}
          value={url}
          onChange={(e) => setUrl(e.target.value.trim())}
        />
        {local ? (
          <span className={qrStyles.warn}>
            지금 주소는 이 컴퓨터에서만 열립니다. 폰에서 열리도록 배포된 주소(예: https://우리도메인{MOBILE_LOG_PATH})로 바꿔 주세요.
          </span>
        ) : (
          <span className={styles.hint}>모든 복합기 스티커에 같은 QR을 붙입니다. 찍으면 거래처를 고르고 바로 일지를 씁니다.</span>
        )}
      </div>

      {svg ? (
        <div className={qrStyles.preview} dangerouslySetInnerHTML={{ __html: svg }} aria-label="현장 일지 QR 미리보기" />
      ) : null}

      <div className={qrStyles.actions}>
        <Button variant="secondary" onClick={downloadSvg} disabled={!svg}>
          <Download strokeWidth={1.5} aria-hidden />
          SVG 내려받기
        </Button>
        <Button variant="secondary" onClick={downloadPng} disabled={!url}>
          <Download strokeWidth={1.5} aria-hidden />
          PNG 내려받기
        </Button>
      </div>
    </div>
  )
}
