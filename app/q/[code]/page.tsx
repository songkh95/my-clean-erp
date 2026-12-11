import type { Metadata } from 'next'
import QrStaffScreen from '@/components/qr/QrStaffScreen'
import QrCustomerScreen from '@/components/qr/QrCustomerScreen'
import { getQrScanAction } from '@/app/actions/qrTags'
import { getQrCustomerAction } from '@/app/actions/qrCustomer'

// 스티커 주소는 검색엔진에 노출하지 않는다 (계획 6.1)
export const metadata: Metadata = { title: 'QR', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

/** 기기 QR 스티커 주소. 로그인한 직원이면 직원 화면, 아니면 고객 문의 화면 (사이드바 없는 셸) */
export default async function QrPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ code: raw }, sp] = await Promise.all([params, searchParams])
  const code = decodeURIComponent(raw).trim().toUpperCase().slice(0, 12)
  const result = await getQrScanAction(code)
  if (result.kind === 'staff') {
    // [고객 화면]: 직원이 로그인한 채로 고객에게 보이는 화면을 미리 본다
    if (sp.view === 'customer') return <QrCustomerScreen view={await getQrCustomerAction(code)} preview />
    return <QrStaffScreen key={result.tagId} initial={result} />
  }
  // 로그인하지 않았거나 다른 조직 계정: 고객 화면 (표는 닫혀 있고 DB 함수가 필요한 값만 준다)
  return <QrCustomerScreen view={await getQrCustomerAction(code)} />
}
