'use server'

import { createClient } from '@/utils/supabase/server'

/** QR 스티커 1단계: 코드 묶음 만들기, 목록, 설정, 저장 공간 사용량 (docs/QR_STICKER_PLAN.md) */

export type QrTagStatus = 'unassigned' | 'assigned' | 'retired'

export type QrTagItem = {
  id: string
  code: string
  status: QrTagStatus
  batchId: string | null
  clientName: string
  modelName: string
  serial: string
  installLocation: string
  assignedAt: string | null
  lastScannedAt: string | null
  createdAt: string
}

export type QrBatchItem = {
  id: string
  tagCount: number
  labelFormat: string
  createdAt: string
}

export type QrSettings = {
  baseUrl: string
  labelTitle: string
  labelPhone: string
  labelNote: string
  attachmentCapMb: number
  dbLimitMb: number
  retainDaysAfterDone: number
  retainDaysMax: number
}

export type StorageUsage = {
  attachmentBytes: number
  attachmentCapMb: number
  dbBytes: number
  dbLimitMb: number
}

type Fail = { ok: false; message: string }

const MAX_TAGS = 5000
const DEFAULT_NOTE = '고장·토너 요청은 QR을 찍어 주세요'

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

async function loadSettings(supabase: Supabase, orgId: string): Promise<QrSettings> {
  const [{ data: row }, { data: org }] = await Promise.all([
    supabase.from('qr_settings').select('*').eq('organization_id', orgId).maybeSingle(),
    supabase.from('organizations').select('name').eq('id', orgId).maybeSingle(),
  ])
  return {
    baseUrl: row?.base_url ?? '',
    labelTitle: row?.label_title ?? org?.name ?? '',
    labelPhone: row?.label_phone ?? '',
    labelNote: row?.label_note ?? DEFAULT_NOTE,
    attachmentCapMb: row?.attachment_cap_mb ?? 700,
    dbLimitMb: row?.db_limit_mb ?? 500,
    retainDaysAfterDone: row?.retain_days_after_done ?? 7,
    retainDaysMax: row?.retain_days_max ?? 30,
  }
}

async function loadUsage(supabase: Supabase): Promise<StorageUsage | null> {
  const { data, error } = await supabase.rpc('get_storage_usage')
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) return null
  const u = data as Record<string, unknown>
  return {
    attachmentBytes: Number(u.attachment_bytes) || 0,
    attachmentCapMb: Number(u.attachment_cap_mb) || 700,
    dbBytes: Number(u.db_bytes) || 0,
    dbLimitMb: Number(u.db_limit_mb) || 500,
  }
}

export type QrAdminData =
  | { ok: true; tags: QrTagItem[]; batches: QrBatchItem[]; settings: QrSettings; usage: StorageUsage | null }
  | Fail

export async function getQrAdminAction(): Promise<QrAdminData> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const { supabase, orgId } = ctx

  const [tagsRes, batchesRes, settings, usage] = await Promise.all([
    supabase
      .from('qr_tags')
      .select('id, code, status, batch_id, inventory_id, assigned_at, last_scanned_at, created_at')
      .order('created_at', { ascending: false })
      .order('code')
      .range(0, MAX_TAGS - 1),
    supabase
      .from('qr_tag_batches')
      .select('id, tag_count, label_format, created_at')
      .order('created_at', { ascending: false })
      .range(0, 199),
    loadSettings(supabase, orgId),
    loadUsage(supabase),
  ])
  if (tagsRes.error) return { ok: false, message: tagsRes.error.message }
  if (batchesRes.error) return { ok: false, message: batchesRes.error.message }

  const invIds = [...new Set((tagsRes.data ?? []).map((t) => t.inventory_id).filter((v): v is string => !!v))]
  const invMap = new Map<string, { model: string; serial: string; location: string; clientId: string | null }>()
  const clientMap = new Map<string, string>()
  if (invIds.length > 0) {
    const { data: inv } = await supabase
      .from('inventory')
      .select('id, model_name, serial_number, install_location, client_id')
      .in('id', invIds)
    for (const r of inv ?? []) {
      invMap.set(r.id, {
        model: r.model_name ?? '',
        serial: r.serial_number ?? '',
        location: r.install_location ?? '',
        clientId: r.client_id,
      })
    }
    const clientIds = [...new Set([...invMap.values()].map((v) => v.clientId).filter((v): v is string => !!v))]
    if (clientIds.length > 0) {
      const { data: cl } = await supabase.from('clients').select('id, name').in('id', clientIds)
      for (const c of cl ?? []) clientMap.set(c.id, c.name ?? '')
    }
  }

  const tags: QrTagItem[] = (tagsRes.data ?? []).map((t) => {
    const inv = t.inventory_id ? invMap.get(t.inventory_id) : undefined
    return {
      id: t.id,
      code: t.code,
      status: t.status as QrTagStatus,
      batchId: t.batch_id,
      clientName: inv?.clientId ? clientMap.get(inv.clientId) ?? '' : '',
      modelName: inv?.model ?? '',
      serial: inv?.serial ?? '',
      installLocation: inv?.location ?? '',
      assignedAt: t.assigned_at,
      lastScannedAt: t.last_scanned_at,
      createdAt: t.created_at,
    }
  })

  const batches: QrBatchItem[] = (batchesRes.data ?? []).map((b) => ({
    id: b.id,
    tagCount: b.tag_count,
    labelFormat: b.label_format,
    createdAt: b.created_at,
  }))

  return { ok: true, tags, batches, settings, usage }
}

export async function createQrBatchAction(input: { count: number; labelFormat: string }): Promise<{ ok: true; batchId: string } | Fail> {
  const count = Math.floor(Number(input.count))
  if (!Number.isFinite(count) || count < 1 || count > 500) return { ok: false, message: '한 번에 1~500개까지 만들 수 있습니다.' }
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const { data, error } = await ctx.supabase.rpc('create_qr_batch', { p_count: count, p_label_format: input.labelFormat })
  if (error || !data) return { ok: false, message: error?.message ?? 'QR 코드를 만들지 못했습니다.' }
  return { ok: true, batchId: data }
}

export type QrPrintData = { ok: true; codes: string[]; settings: QrSettings; labelFormat: string | null } | Fail

/** 라벨 인쇄용: 묶음 하나 또는 코드 목록 */
export async function getQrPrintAction(input: { batchId?: string; codes?: string[] }): Promise<QrPrintData> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const { supabase, orgId } = ctx

  let query = supabase.from('qr_tags').select('code').order('code')
  let labelFormat: string | null = null
  if (input.batchId) {
    query = query.eq('batch_id', input.batchId)
    const { data: batch } = await supabase.from('qr_tag_batches').select('label_format').eq('id', input.batchId).maybeSingle()
    labelFormat = batch?.label_format ?? null
  } else if (input.codes && input.codes.length > 0) {
    query = query.in('code', input.codes.slice(0, 500))
  } else {
    return { ok: false, message: '인쇄할 QR을 고르세요.' }
  }
  const { data, error } = await query.range(0, 499)
  if (error) return { ok: false, message: error.message }
  const settings = await loadSettings(supabase, orgId)
  return { ok: true, codes: (data ?? []).map((r) => r.code), settings, labelFormat }
}

export async function saveQrSettingsAction(input: QrSettings): Promise<{ ok: true } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }

  const baseUrl = input.baseUrl.trim().replace(/\/+$/, '')
  if (baseUrl && !/^https?:\/\/[^\s/]+(\/[^\s]*)?$/i.test(baseUrl)) {
    return { ok: false, message: 'QR 기본 주소는 https:// 로 시작하는 주소여야 합니다.' }
  }
  const int = (v: number, min: number, max: number, label: string) => {
    const n = Math.floor(Number(v))
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${label}은(는) ${min}~${max} 사이로 입력하세요.`)
    return n
  }
  try {
    const row = {
      organization_id: ctx.orgId,
      base_url: baseUrl || null,
      label_title: input.labelTitle.trim() || null,
      label_phone: input.labelPhone.trim() || null,
      label_note: input.labelNote.trim() || DEFAULT_NOTE,
      attachment_cap_mb: int(input.attachmentCapMb, 10, 1000000, '첨부 저장 상한'),
      db_limit_mb: int(input.dbLimitMb, 100, 10000000, 'DB 한도'),
      retain_days_after_done: int(input.retainDaysAfterDone, 1, 365, '완료 후 보관 일수'),
      retain_days_max: int(input.retainDaysMax, 1, 365, '최대 보관 일수'),
      updated_at: new Date().toISOString(),
    }
    if (row.retain_days_after_done > row.retain_days_max) {
      return { ok: false, message: '완료 후 보관 일수는 최대 보관 일수보다 길 수 없습니다.' }
    }
    const { error } = await ctx.supabase.from('qr_settings').upsert(row, { onConflict: 'organization_id' })
    if (error) return { ok: false, message: error.message }
    return { ok: true }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : '설정을 저장하지 못했습니다.' }
  }
}

async function logEvent(
  supabase: Supabase,
  row: { organization_id: string; tag_id: string; action: 'assign' | 'unassign' | 'retire' | 'restore'; from_inventory_id?: string | null; reason?: string | null; actor_id: string },
) {
  await supabase.from('qr_tag_events').insert(row)
}

/** 연결 해제: 로그인한 우리 조직 직원만 (RLS로도 막힘) */
export async function unassignQrTagAction(input: { tagId: string; reason: string }): Promise<{ ok: true } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const { supabase, orgId, userId } = ctx
  const { data: tag, error: readErr } = await supabase.from('qr_tags').select('id, status, inventory_id').eq('id', input.tagId).maybeSingle()
  if (readErr || !tag) return { ok: false, message: 'QR을 찾을 수 없습니다.' }
  if (tag.status !== 'assigned') return { ok: false, message: '연결되어 있지 않은 QR입니다.' }

  const { error } = await supabase
    .from('qr_tags')
    .update({ status: 'unassigned', inventory_id: null, assigned_at: null, assigned_by: null })
    .eq('id', tag.id)
  if (error) return { ok: false, message: error.message }
  await logEvent(supabase, {
    organization_id: orgId,
    tag_id: tag.id,
    action: 'unassign',
    from_inventory_id: tag.inventory_id,
    reason: input.reason.trim() || null,
    actor_id: userId,
  })
  return { ok: true }
}

/** 폐기(분실·훼손) 또는 폐기 취소. 연결된 QR은 먼저 해제해야 한다 */
export async function setQrTagRetiredAction(input: { tagIds: string[]; retired: boolean }): Promise<{ ok: true; count: number } | Fail> {
  const ids = [...new Set(input.tagIds)].slice(0, 500)
  if (ids.length === 0) return { ok: false, message: 'QR을 고르세요.' }
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const { supabase, orgId, userId } = ctx

  const from = input.retired ? 'unassigned' : 'retired'
  const to = input.retired ? 'retired' : 'unassigned'
  const { data, error } = await supabase.from('qr_tags').update({ status: to }).in('id', ids).eq('status', from).select('id')
  if (error) return { ok: false, message: error.message }
  const changed = data ?? []
  if (changed.length > 0) {
    await supabase.from('qr_tag_events').insert(
      changed.map((t) => ({
        organization_id: orgId,
        tag_id: t.id,
        action: input.retired ? ('retire' as const) : ('restore' as const),
        actor_id: userId,
      })),
    )
  }
  return { ok: true, count: changed.length }
}
