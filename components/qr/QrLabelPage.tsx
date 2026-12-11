'use client'

import type { CSSProperties } from 'react'
import type { QrSettings } from '@/app/actions/qrTags'
import { PAGE_HEIGHT_MM, PAGE_WIDTH_MM, centeredMargins, type QrLabelFormat } from '@/utils/qrLabelFormats'
import styles from './QrLabelPage.module.css'

/** A4 너비를 화면 px로 (CSS 기준 96dpi) */
export const PAGE_WIDTH_PX = (PAGE_WIDTH_MM * 96) / 25.4

type Props = {
  format: QrLabelFormat
  /** 칸마다 코드. null 은 빈 칸 */
  cells: (string | null)[]
  /** 코드별 QR 그림(SVG 문자열) */
  svgFor: (code: string) => string
  settings: QrSettings | null
  /** 위·왼쪽 보정 (mm) */
  offsetTop?: number
  offsetLeft?: number
  /** 칸 테두리 (시험 인쇄용) */
  outline?: boolean
  /** 라벨지 모양 보기: 회색 바탕에 흰 라벨 칸 (화면 미리보기용) */
  sheetView?: boolean
  /** 글자(제목·안내·번호·전화) 표시. 끄면 QR만 칸 가운데에 인쇄한다 */
  showText?: boolean
  /** 화면에서 줄여 보여 줄 배율 */
  scale?: number
}

/** 라벨지 한 장 (인쇄 화면과 라벨 출력 미리보기가 함께 쓴다) */
export default function QrLabelPage({
  format: fmt,
  cells,
  svgFor,
  settings,
  offsetTop = 0,
  offsetLeft = 0,
  outline = false,
  sheetView = false,
  showText = true,
  scale = 1,
}: Props) {
  const margins = centeredMargins(fmt)
  const compact = fmt.height < 30
  const vars = {
    '--page-w': `${PAGE_WIDTH_MM}mm`,
    '--page-h': `${PAGE_HEIGHT_MM}mm`,
    '--cols': fmt.cols,
    '--cell-w': `${fmt.width}mm`,
    '--cell-h': `${fmt.height}mm`,
    '--gap-x': `${fmt.gapX}mm`,
    '--gap-y': `${fmt.gapY}mm`,
    '--pad-top': `${margins.top + offsetTop}mm`,
    '--pad-left': `${margins.left + offsetLeft}mm`,
    '--zoom': scale,
  } as CSSProperties

  return (
    <div className={`${styles.page} ${sheetView ? styles.sheet : ''}`} style={vars}>
      <div className={styles.grid}>
        {cells.map((code, ci) => (
          <div
            key={ci}
            className={[
              styles.cell,
              outline ? styles.outline : '',
              compact ? styles.compact : '',
              showText ? '' : styles.qrOnly,
            ].join(' ')}
          >
            {code ? (
              <>
                <div className={styles.qr} dangerouslySetInnerHTML={{ __html: svgFor(code) }} />
                {showText ? (
                  <div className={styles.text}>
                    {settings?.labelTitle ? <div className={styles.labelTitle}>{settings.labelTitle}</div> : null}
                    {settings?.labelNote ? <div className={styles.labelNote}>{settings.labelNote}</div> : null}
                    <div className={styles.labelCode}>{code}</div>
                    {settings?.labelPhone ? <div className={styles.labelPhone}>{settings.labelPhone}</div> : null}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}
