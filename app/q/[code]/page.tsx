import type { Metadata } from 'next'
import QrStaffScreen from '@/components/qr/QrStaffScreen'
import QrGuestScreen from '@/components/qr/QrGuestScreen'
import { getQrScanAction } from '@/app/actions/qrTags'

// 스티커 주소는 검색엔진에 노출하지 않는다 (계획 6.1)
export const metadata: Metadata = { title: 'QR', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

/** 기기 QR 스티커 주소. 로그인한 직원이면 직원 화면, 아니면 안내 화면 (사이드바 없는 셸) */
export default async function QrPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params
  const code = decodeURIComponent(raw).trim().toUpperCase().slice(0, 12)
  const result = await getQrScanAction(code)
  if (result.kind === 'staff') return <QrStaffScreen key={result.tagId} initial={result} />
  return <QrGuestScreen code={code} unknown={result.kind === 'unknown'} />
}
