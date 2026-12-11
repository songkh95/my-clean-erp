'use server'

import { createClient } from '@/utils/supabase/server'
import type { Json } from '@/types/supabase'

/**
 * QR 스티커 4단계: ERP 고객 요청함 (docs/QR_STICKER_PLAN.md 3.4, 3.8, 6.6).
 * 로그인한 우리 조직 직원만 쓴다 (RLS). 첨부는 임시 보관 → 골라서 내려받기 → 삭제.
 */

export type RequestStatus = 'received' | 'confirmed' | 'in_progress' | 'done' | 'canceled'
export type RequestType = 'toner' | 'as' | 'remote'

export type RequestFile = {
  id: string
  kind: 'image' | 'video'
  sizeBytes: number
  durationSec: number | null
  createdAt: string
  expiresAt: string
  downloadedAt: string | null
  downloadedByName: string | null
  deletedAt: string | null
  /** 볼 수 있는 임시 주소 (1시간). 삭제된 파일은 null */
  url: string | null
  ext: string
}

export type RequestItem = {
  id: string
  requestNo: string
  createdAt: string
  status: RequestStatus
  type: RequestType
  isTest: boolean
  clientId: string | null
  clientName: string
  machineLabel: string
  installLocation: string
  inventoryId: string | null
  qrCode: string
  requesterName: string
  requesterPhone: string
  content: string
  toner: { color: string; qty?: number }[] | null
  assigneeId: string | null
  assigneeName: string | null
  scheduledDate: string | null
  internalMemo: string
  customerMessage: string
  serviceLogId: string | null
  statusChangedAt: string
  doneAt: string | null
  fileCount: number
  liveFileCount: number
  /** 같은 기계에서 7일 안에 같은 종류 요청이 또 있음 */
  duplicate: boolean
}

export type RequestListFilter = {
  status: 'open' | 'all' | RequestStatus
  type: 'all' | RequestType
  from: string
  to: string
  q: string
  includeTest: boolean
}

type Fail = { ok: false; message: string }

const BUCKET = 'customer-request-files'

async function getOrgContext() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { supabase, error: '로그인이 필요합니다.' as const }
  const { data: profile } = await supabase.from('profiles').select('organization_id').eq('id', user.id).single()
  if (!profile?.organization_id) return { supabase, error: '조직 정보를 찾을 수 없습니다.' as const }
  return { supabase, userId: user.id, orgId: profile.organization_id as string }
}

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * 기한이 지난 첨부 정리 (하루 한 번 도는 예약 작업의 예비 장치). 요청함을 열 때 부른다.
 * 저장소 삭제가 성공한 것만 기록에 삭제 시각을 남긴다.
 */
async function cleanupExpired(supabase: Supabase, orgId: string): Promise<number> {
  const { data, error } = await supabase.rpc('qr_expired_files', { p_org: orgId, p_limit: 200 })
  if (error || !data?.length) return 0
  const { error: rmErr } = await supabase.storage.from(BUCKET).remove(data.map((r) => r.storage_path))
  if (rmErr) return 0
  await supabase
    .from('customer_request_files')
    .update({ deleted_at: new Date().toISOString() })
    .in(
      'id',
      data.map((r) => r.id),
    )
  return data.length
}

type Row = {
  id: string
  request_no: string
  created_at: string
  status: string
  request_type: string
  is_test: boolean
  client_id: string | null
  client_name: string | null
  machine_label: string | null
  install_location: string | null
  inventory_id: string | null
  qr_code: string | null
  requester_name: string | null
  requester_phone: string | null
  content: string | null
  toner_items: Json | null
  assignee_id: string | null
  scheduled_date: string | null
  internal_memo: string | null
  customer_message: string | null
  service_log_id: string | null
  status_changed_at: string
  done_at: string | null
  company_name: string | null
}

const ROW_COLUMNS =
  'id, request_no, created_at, status, request_type, is_test, client_id, client_name, machine_label, install_location, inventory_id, qr_code, requester_name, requester_phone, content, toner_items, assignee_id, scheduled_date, internal_memo, customer_message, service_log_id, status_changed_at, done_at, company_name'

function toItem(r: Row, names: Map<string, string>, files: { total: number; live: number }, duplicate: boolean): RequestItem {
  return {
    id: r.id,
    requestNo: r.request_no,
    createdAt: r.created_at,
    status: r.status as RequestStatus,
    type: r.request_type as RequestType,
    isTest: r.is_test,
    clientId: r.client_id,
    clientName: r.client_name ?? r.company_name ?? '',
    machineLabel: r.machine_label ?? '',
    installLocation: r.install_location ?? '',
    inventoryId: r.inventory_id,
    qrCode: r.qr_code ?? '',
    requesterName: r.requester_name ?? '',
    requesterPhone: r.requester_phone ?? '',
    content: r.content ?? '',
    toner: Array.isArray(r.toner_items) ? (r.toner_items as { color: string; qty?: number }[]) : null,
    assigneeId: r.assignee_id,
    assigneeName: r.assignee_id ? names.get(r.assignee_id) ?? null : null,
    scheduledDate: r.scheduled_date,
    internalMemo: r.internal_memo ?? '',
    customerMessage: r.customer_message ?? '',
    serviceLogId: r.service_log_id,
    statusChangedAt: r.status_changed_at,
    doneAt: r.done_at,
    fileCount: files.total,
    liveFileCount: files.live,
    duplicate,
  }
}

async function staffNames(supabase: Supabase, orgId: string) {
  const { data } = await supabase.from('profiles').select('id, name').eq('organization_id', orgId).or('is_deleted.is.null,is_deleted.eq.false')
  return (data ?? []).map((p) => ({ id: p.id, name: p.name?.trim() || '이름 없음' }))
}

export type RequestListData =
  | {
      ok: true
      items: RequestItem[]
      staff: { id: string; name: string }[]
      counts: { received: number; staleReceived: number; expiringTomorrow: number }
      usage: { attachmentBytes: number; capMb: number }
      cleaned: number
    }
  | Fail

export async function listCustomerRequestsAction(filter: RequestListFilter): Promise<RequestListData> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const { supabase, orgId } = ctx

  const cleaned = await cleanupExpired(supabase, orgId)

  let query = supabase.from('customer_requests').select(ROW_COLUMNS).eq('organization_id', orgId).order('created_at', { ascending: false })
  if (filter.status === 'open') query = query.in('status', ['received', 'confirmed', 'in_progress'])
  else if (filter.status !== 'all') query = query.eq('status', filter.status)
  if (filter.type !== 'all') query = query.eq('request_type', filter.type)
  if (!filter.includeTest) query = query.eq('is_test', false)
  if (/^\d{4}-\d{2}-\d{2}$/.test(filter.from)) query = query.gte('created_at', `${filter.from}T00:00:00+09:00`)
  if (/^\d{4}-\d{2}-\d{2}$/.test(filter.to)) query = query.lte('created_at', `${filter.to}T23:59:59.999+09:00`)
  const q = filter.q.trim().replace(/[%,()]/g, ' ').trim()
  if (q) {
    const digits = q.replace(/\D/g, '')
    const ors = [`client_name.ilike.%${q}%`, `company_name.ilike.%${q}%`, `requester_name.ilike.%${q}%`, `content.ilike.%${q}%`, `request_no.ilike.%${q}%`, `machine_label.ilike.%${q}%`, `qr_code.ilike.%${q}%`]
    if (digits.length >= 3) ors.push(`requester_phone.ilike.%${digits}%`)
    query = query.or(ors.join(','))
  }
  const { data: rows, error } = await query.range(0, 499)
  if (error) return { ok: false, message: error.message }
  const list = (rows ?? []) as Row[]
  const ids = list.map((r) => r.id)

  const now = Date.now()
  const tomorrowEnd = new Date(now + 2 * 86400000).toISOString()
  const [staff, filesRes, recentRes, receivedRes, expRes, usageRes, settingsRes] = await Promise.all([
    staffNames(supabase, orgId),
    ids.length
      ? supabase.from('customer_request_files').select('request_id, deleted_at, uploaded_at').in('request_id', ids)
      : Promise.resolve({ data: [] as { request_id: string; deleted_at: string | null; uploaded_at: string | null }[] }),
    // 중복 표시용: 최근 37일 요청 (목록 범위 밖 요청과도 비교)
    supabase
      .from('customer_requests')
      .select('id, inventory_id, request_type, created_at')
      .eq('organization_id', orgId)
      .neq('status', 'canceled')
      .not('inventory_id', 'is', null)
      .gte('created_at', new Date(now - 37 * 86400000).toISOString())
      .range(0, 1999),
    supabase.from('customer_requests').select('status_changed_at').eq('organization_id', orgId).eq('status', 'received').eq('is_test', false),
    supabase
      .from('customer_request_files')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .not('uploaded_at', 'is', null)
      .gt('expires_at', new Date(now).toISOString())
      .lte('expires_at', tomorrowEnd),
    supabase.rpc('get_storage_usage'),
    supabase.from('qr_settings').select('attachment_cap_mb').eq('organization_id', orgId).maybeSingle(),
  ])

  const fileMap = new Map<string, { total: number; live: number }>()
  for (const f of filesRes.data ?? []) {
    if (!f.uploaded_at) continue
    const m = fileMap.get(f.request_id) ?? { total: 0, live: 0 }
    m.total++
    if (!f.deleted_at) m.live++
    fileMap.set(f.request_id, m)
  }

  const recent = recentRes.data ?? []
  const isDuplicate = (r: Row) => {
    if (!r.inventory_id || r.status === 'canceled') return false
    const t = new Date(r.created_at).getTime()
    return recent.some(
      (o) => o.id !== r.id && o.inventory_id === r.inventory_id && o.request_type === r.request_type && Math.abs(new Date(o.created_at).getTime() - t) <= 7 * 86400000,
    )
  }

  const names = new Map(staff.map((s) => [s.id, s.name]))
  const received = receivedRes.data ?? []
  const u = (usageRes.data ?? {}) as Record<string, unknown>

  return {
    ok: true,
    items: list.map((r) => toItem(r, names, fileMap.get(r.id) ?? { total: 0, live: 0 }, isDuplicate(r))),
    staff,
    counts: {
      received: received.length,
      staleReceived: received.filter((r) => now - new Date(r.status_changed_at).getTime() > 86400000).length,
      expiringTomorrow: expRes.count ?? 0,
    },
    usage: { attachmentBytes: Number(u.attachment_bytes) || 0, capMb: settingsRes.data?.attachment_cap_mb ?? (Number(u.attachment_cap_mb) || 700) },
    cleaned,
  }
}

export async function getRequestFilesAction(requestId: string): Promise<{ ok: true; files: RequestFile[] } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const { data, error } = await ctx.supabase
    .from('customer_request_files')
    .select('id, kind, size_bytes, duration_sec, created_at, expires_at, downloaded_at, downloaded_by, deleted_at, storage_path, uploaded_at')
    .eq('request_id', requestId)
    .not('uploaded_at', 'is', null)
    .order('created_at')
  if (error) return { ok: false, message: error.message }
  const rows = data ?? []
  const live = rows.filter((r) => !r.deleted_at)
  const signed = live.length
    ? await ctx.supabase.storage.from(BUCKET).createSignedUrls(
        live.map((r) => r.storage_path),
        3600,
      )
    : { data: [] as { path: string | null; signedUrl: string }[] }
  const urlByPath = new Map((signed.data ?? []).map((s) => [s.path ?? '', s.signedUrl]))
  const staff = await staffNames(ctx.supabase, ctx.orgId)
  const names = new Map(staff.map((s) => [s.id, s.name]))
  return {
    ok: true,
    files: rows.map((r) => ({
      id: r.id,
      kind: r.kind as 'image' | 'video',
      sizeBytes: r.size_bytes,
      durationSec: r.duration_sec,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      downloadedAt: r.downloaded_at,
      downloadedByName: r.downloaded_by ? names.get(r.downloaded_by) ?? null : null,
      deletedAt: r.deleted_at,
      url: r.deleted_at ? null : urlByPath.get(r.storage_path) ?? null,
      ext: /\.([a-z0-9]+)$/i.exec(r.storage_path)?.[1]?.toLowerCase() ?? (r.kind === 'image' ? 'jpg' : 'mp4'),
    })),
  }
}

export async function updateCustomerRequestAction(input: {
  id: string
  status?: RequestStatus
  assigneeId?: string | null
  scheduledDate?: string | null
  internalMemo?: string
  customerMessage?: string
}): Promise<{ ok: true } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const patch: Record<string, unknown> = {}
  if (input.status) {
    if (!['received', 'confirmed', 'in_progress', 'done', 'canceled'].includes(input.status)) return { ok: false, message: '상태가 올바르지 않습니다.' }
    patch.status = input.status
  }
  if (input.assigneeId !== undefined) patch.assignee_id = input.assigneeId || null
  if (input.scheduledDate !== undefined) {
    if (input.scheduledDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.scheduledDate)) return { ok: false, message: '예정일이 올바르지 않습니다.' }
    patch.scheduled_date = input.scheduledDate || null
  }
  if (input.internalMemo !== undefined) patch.internal_memo = input.internalMemo.trim().slice(0, 2000) || null
  if (input.customerMessage !== undefined) patch.customer_message = input.customerMessage.trim().slice(0, 500) || null
  if (Object.keys(patch).length === 0) return { ok: true }
  const { error } = await ctx.supabase.from('customer_requests').update(patch).eq('id', input.id).eq('organization_id', ctx.orgId)
  if (error) return { ok: false, message: error.message }
  return { ok: true }
}

/** 내려받은 파일에 누가 언제 받았는지 남긴다 */
export async function markFilesDownloadedAction(fileIds: string[]): Promise<{ ok: true } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  if (fileIds.length === 0) return { ok: true }
  const { error } = await ctx.supabase
    .from('customer_request_files')
    .update({ downloaded_at: new Date().toISOString(), downloaded_by: ctx.userId })
    .in('id', fileIds)
    .eq('organization_id', ctx.orgId)
  if (error) return { ok: false, message: error.message }
  return { ok: true }
}

/** 고른 첨부를 바로 지운다. 저장소에서 지운 뒤 기록에 삭제 시각만 남긴다 (요청 기록은 유지) */
export async function deleteRequestFilesAction(fileIds: string[]): Promise<{ ok: true; count: number } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  if (fileIds.length === 0) return { ok: true, count: 0 }
  const { data: rows, error } = await ctx.supabase
    .from('customer_request_files')
    .select('id, storage_path')
    .in('id', fileIds)
    .eq('organization_id', ctx.orgId)
    .is('deleted_at', null)
  if (error) return { ok: false, message: error.message }
  if (!rows?.length) return { ok: true, count: 0 }
  const { error: rmErr } = await ctx.supabase.storage.from(BUCKET).remove(rows.map((r) => r.storage_path))
  if (rmErr) return { ok: false, message: `파일을 지우지 못했습니다. ${rmErr.message}` }
  const { error: upErr } = await ctx.supabase
    .from('customer_request_files')
    .update({ deleted_at: new Date().toISOString() })
    .in(
      'id',
      rows.map((r) => r.id),
    )
  if (upErr) return { ok: false, message: upErr.message }
  return { ok: true, count: rows.length }
}

/** 시험 접수만 통째로 지운다 (첨부 파일 먼저) */
/** 고른 요청을 첨부까지 지운다 (실제 요청 포함). 연결된 서비스 일지는 남는다 */
export async function deleteCustomerRequestsAction(ids: string[]): Promise<{ ok: true; count: number } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  if (ids.length === 0) return { ok: true, count: 0 }
  const { data: rows, error } = await ctx.supabase.from('customer_requests').select('id').in('id', ids).eq('organization_id', ctx.orgId)
  if (error) return { ok: false, message: error.message }
  const targetIds = (rows ?? []).map((t) => t.id)
  if (targetIds.length === 0) return { ok: true, count: 0 }
  const { data: files } = await ctx.supabase.from('customer_request_files').select('storage_path').in('request_id', targetIds).is('deleted_at', null)
  if (files?.length) {
    const { error: rmErr } = await ctx.supabase.storage.from(BUCKET).remove(files.map((f) => f.storage_path))
    if (rmErr) return { ok: false, message: `첨부를 지우지 못했습니다. ${rmErr.message}` }
  }
  const { error: delErr } = await ctx.supabase.from('customer_requests').delete().in('id', targetIds).eq('organization_id', ctx.orgId)
  if (delErr) return { ok: false, message: delErr.message }
  return { ok: true, count: targetIds.length }
}

/** 요청에서 만든 서비스 일지를 서로 잇는다 */
export async function linkServiceLogAction(input: { requestId: string; serviceLogId: string }): Promise<{ ok: true } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const { error } = await ctx.supabase
    .from('customer_requests')
    .update({ service_log_id: input.serviceLogId })
    .eq('id', input.requestId)
    .eq('organization_id', ctx.orgId)
  if (error) return { ok: false, message: error.message }
  return { ok: true }
}

/** 사이드바·홈의 "새 요청 N건" (시험 접수 제외) */
export async function getNewRequestCountAction(): Promise<{ received: number; stale: number }> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { received: 0, stale: 0 }
  const { data } = await ctx.supabase
    .from('customer_requests')
    .select('status_changed_at')
    .eq('organization_id', ctx.orgId)
    .eq('status', 'received')
    .eq('is_test', false)
  const rows = data ?? []
  const now = Date.now()
  return { received: rows.length, stale: rows.filter((r) => now - new Date(r.status_changed_at).getTime() > 86400000).length }
}

