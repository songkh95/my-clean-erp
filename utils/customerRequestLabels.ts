import type { BadgeTone } from '@/components/ui/Badge'
import { REQUEST_TYPE_LABEL, tonerLabel, type QrRequestType } from '@/utils/qrCustomerText'

/** 고객 요청 상태 이름. 직원 화면과 고객 진행상황에서 같은 말을 쓴다 (docs/QR_STICKER_PLAN.md 3.2) */
export type CustomerRequestStatus = 'received' | 'confirmed' | 'in_progress' | 'done' | 'canceled'

export const STAFF_STATUS: Record<CustomerRequestStatus, { label: string; tone: BadgeTone }> = {
  received: { label: '접수', tone: 'warning' },
  confirmed: { label: '확인함', tone: 'neutral' },
  in_progress: { label: '처리 중', tone: 'neutral' },
  done: { label: '완료', tone: 'success' },
  canceled: { label: '취소', tone: 'danger' },
}

export const CUSTOMER_STATUS: Record<Exclude<CustomerRequestStatus, 'canceled'>, string> = {
  received: '접수됨',
  confirmed: '확인함',
  in_progress: '처리 중',
  done: '완료',
}

export const STATUS_FLOW: CustomerRequestStatus[] = ['received', 'confirmed', 'in_progress', 'done']

export function typeLabel(t: string): string {
  return REQUEST_TYPE_LABEL[t as QrRequestType] ?? t
}

/** 토너 요청 한 줄 요약: "토너 검정 (K) 2개 · 기타" */
export function tonerSummary(toner: { color: string; qty?: number }[] | null | undefined): string {
  if (!toner?.length) return ''
  return toner.map((t) => (t.color === 'etc' ? '기타' : `${tonerLabel(t.color)} ${t.qty ?? 1}개`)).join(' · ')
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function fmtPhone(digits: string): string {
  const d = digits.replace(/\D/g, '')
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  return d
}

/** 남은 날 (올림). 이미 지났으면 0 */
export function daysLeft(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000))
}
