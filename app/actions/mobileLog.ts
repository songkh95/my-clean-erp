'use server'

import { createClient } from '@/utils/supabase/server'

/** 모바일 현장 일지(/m/log)에서 거래처를 고를 때 쓰는 가벼운 거래처 정보 */
export type MobileLogClient = {
  id: string
  name: string
  address: string
  phone: string
  lat: number | null
  lng: number | null
  /** 이 거래처에 설치된 기기 시리얼 (시리얼 검색용) */
  serials: string[]
}

export type MobileLogBootstrap =
  | {
      ok: true
      myId: string
      clients: MobileLogClient[]
      /** 내가 최근 일지를 쓴 거래처 (최근 순, 최대 5곳) */
      recentClientIds: string[]
      employees: { id: string; name: string }[]
    }
  | { ok: false; message: string }

type ClientRow = {
  id: string
  name: string | null
  address: string | null
  address_detail: string | null
  phone: string | null
  office_phone: string | null
  map_lat?: number | null
  map_lng?: number | null
}

const MAX_ROWS = 5000
const RECENT_LIMIT = 5

function toNum(v: unknown): number | null {
  const n = Number(v)
  return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n
}

/**
 * 첫 화면에 필요한 것을 한 번에 가져온다.
 * 검색과 거리 계산은 폰에서 처리하므로 거래처 목록을 통째로 내려준다 (이름·주소·전화·좌표·시리얼만).
 */
export async function getMobileLogBootstrapAction(): Promise<MobileLogBootstrap> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, message: '로그인이 필요합니다.' }
  const { data: profile } = await supabase.from('profiles').select('organization_id').eq('id', user.id).single()
  const orgId = profile?.organization_id
  if (!orgId) return { ok: false, message: '조직 정보가 없습니다.' }

  const clientsQuery = async (): Promise<ClientRow[]> => {
    const withCoords = await supabase
      .from('clients')
      .select('id, name, address, address_detail, phone, office_phone, map_lat, map_lng')
      .eq('organization_id', orgId)
      .eq('is_deleted', false)
      .order('name')
      .range(0, MAX_ROWS - 1)
    if (!withCoords.error) return withCoords.data || []
    // map_lat/map_lng 컬럼이 아직 없는 환경
    const plain = await supabase
      .from('clients')
      .select('id, name, address, address_detail, phone, office_phone')
      .eq('organization_id', orgId)
      .eq('is_deleted', false)
      .order('name')
      .range(0, MAX_ROWS - 1)
    return plain.data || []
  }

  const machinesQuery = async () => {
    const res = await supabase
      .from('inventory')
      .select('client_id, serial_number')
      .eq('organization_id', orgId)
      .eq('status', '설치')
      .not('client_id', 'is', null)
      .range(0, MAX_ROWS - 1)
    return (res.data || []) as { client_id: string | null; serial_number: string | null }[]
  }

  const recentQuery = async () => {
    const res = await supabase
      .from('service_logs')
      .select('client_id, visit_date, created_at')
      .eq('organization_id', orgId)
      .eq('manager_id', user.id)
      .not('client_id', 'is', null)
      .order('visit_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(40)
    return (res.data || []) as { client_id: string | null }[]
  }

  const employeesQuery = async () => {
    const res = await supabase
      .from('profiles')
      .select('id, name')
      .eq('organization_id', orgId)
      .or('is_deleted.is.null,is_deleted.eq.false')
      .order('name', { ascending: true })
    return (res.data || []) as { id: string; name: string | null }[]
  }

  const [clientRows, machineRows, recentRows, employeeRows] = await Promise.all([
    clientsQuery(),
    machinesQuery(),
    recentQuery(),
    employeesQuery(),
  ])

  const serialsByClient = new Map<string, string[]>()
  for (const m of machineRows) {
    const serial = String(m.serial_number || '').trim()
    if (!m.client_id || !serial) continue
    const list = serialsByClient.get(m.client_id) || []
    list.push(serial)
    serialsByClient.set(m.client_id, list)
  }

  const clients: MobileLogClient[] = clientRows.map((c) => ({
    id: String(c.id),
    name: String(c.name || ''),
    address: [c.address, c.address_detail].filter(Boolean).join(' ').trim(),
    phone: String(c.phone || c.office_phone || ''),
    lat: toNum(c.map_lat),
    lng: toNum(c.map_lng),
    serials: serialsByClient.get(String(c.id)) || [],
  }))

  const known = new Set(clients.map((c) => c.id))
  const recentClientIds: string[] = []
  for (const r of recentRows) {
    const id = r.client_id ? String(r.client_id) : ''
    if (!id || !known.has(id) || recentClientIds.includes(id)) continue
    recentClientIds.push(id)
    if (recentClientIds.length >= RECENT_LIMIT) break
  }

  return {
    ok: true,
    myId: user.id,
    clients,
    recentClientIds,
    employees: employeeRows.map((e) => ({ id: String(e.id), name: String(e.name || '') })),
  }
}
