import QrLabelSheet from '@/components/qr/QrLabelSheet'

type SearchParams = Promise<Record<string, string | string[] | undefined>>

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** QR 라벨 인쇄 화면 (사이드바 없는 셸, app/layout.tsx) */
export default async function QrLabelPrintPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams
  const codes = (first(sp.codes) ?? '')
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[2-9A-HJKMNP-Z]{6}$/.test(c))
  return <QrLabelSheet batchId={first(sp.batch)} codes={codes.length > 0 ? codes : undefined} format={first(sp.format)} />
}
