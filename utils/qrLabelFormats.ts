/**
 * QR 스티커 라벨지 규격 (A4, 단위 mm). docs/QR_STICKER_PLAN.md 4.3
 * 여백은 칸 묶음을 종이 가운데에 놓은 값이다. 제품마다 조금씩 다르므로 인쇄 화면에서 위·왼쪽 보정을 한다.
 */
export type QrLabelFormat = {
  id: string
  name: string
  cols: number
  rows: number
  /** 칸 크기 */
  width: number
  height: number
  /** 칸 사이 간격 */
  gapX: number
  gapY: number
}

export const QR_LABEL_FORMATS: QrLabelFormat[] = [
  { id: 'a4_21', name: 'A4 21칸 (3×7, 63.5×38.1mm)', cols: 3, rows: 7, width: 63.5, height: 38.1, gapX: 2.5, gapY: 0 },
  { id: 'a4_24', name: 'A4 24칸 (3×8, 64×33.9mm)', cols: 3, rows: 8, width: 64, height: 33.9, gapX: 2.5, gapY: 0 },
  { id: 'a4_40', name: 'A4 40칸 (4×10, 48.5×25.4mm)', cols: 4, rows: 10, width: 48.5, height: 25.4, gapX: 0, gapY: 0 },
]

export const DEFAULT_QR_LABEL_FORMAT = 'a4_24'

export const PAGE_WIDTH_MM = 210
export const PAGE_HEIGHT_MM = 297

export function findQrLabelFormat(id: string | null | undefined): QrLabelFormat {
  return QR_LABEL_FORMATS.find((f) => f.id === id) ?? QR_LABEL_FORMATS.find((f) => f.id === DEFAULT_QR_LABEL_FORMAT)!
}

/** 칸 묶음을 종이 가운데에 놓을 때의 위·왼쪽 여백 */
export function centeredMargins(f: QrLabelFormat) {
  const w = f.cols * f.width + (f.cols - 1) * f.gapX
  const h = f.rows * f.height + (f.rows - 1) * f.gapY
  return { left: (PAGE_WIDTH_MM - w) / 2, top: (PAGE_HEIGHT_MM - h) / 2 }
}

/** 스티커에 들어갈 주소. 기본 주소가 없으면 지금 접속한 주소를 쓴다 */
export function qrTagUrl(baseUrl: string, code: string, fallbackOrigin: string) {
  const base = (baseUrl || fallbackOrigin).replace(/\/+$/, '')
  return `${base}/q/${code}`
}
