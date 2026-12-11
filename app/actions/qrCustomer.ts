'use server'

import { createClient } from '@/utils/supabase/server'
import type { Json } from '@/types/supabase'
import { DEFAULT_CONSENT_TEXT, DEFAULT_PRIVACY_TEXT, type QrRequestType, type TonerColor } from '@/utils/qrCustomerText'

/**
 * QR 스티커 3단계: 로그인하지 않은 고객의 요청 접수 (docs/QR_STICKER_PLAN.md 3.1~3.4).
 * 표는 닫혀 있고 DB 함수(qr_lookup, qr_submit_request)로만 닿는다. 거래처·기계는 DB가 코드로 찾는다.
 * 첨부 파일은 브라우저가 qr_request_upload 허가를 받아 저장소에 직접 올린다 (서버를 거치지 않음).
 */

export type QrCompany = { name: string; phone: string; hours: string; consent: string; privacy: string }
export type QrManual = { id: string; title: string; url: string | null; body: string | null }

export type QrCustomerView =
  | { status: 'unknown' }
  | { status: 'retired' | 'unassigned'; code: string; company: QrCompany }
  | {
      status: 'assigned'
      code: string
      company: QrCompany
      machine: { clientName: string; modelName: string; installLocation: string; hasClient: boolean }
      manuals: QrManual[]
    }

const CODE_RE = /^[2-9A-HJKMNP-Z]{6}$/

const str = (v: unknown) => (typeof v === 'string' ? v : '')

export async function getQrCustomerAction(rawCode: string): Promise<QrCustomerView> {
  const code = rawCode.trim().toUpperCase()
  if (!CODE_RE.test(code)) return { status: 'unknown' }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('qr_lookup', { p_code: code })
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) return { status: 'unknown' }
  const r = data as Record<string, unknown>
  const c = (r.company ?? {}) as Record<string, unknown>
  const company: QrCompany = {
    name: str(c.name),
    phone: str(c.phone),
    hours: str(c.hours),
    consent: str(c.consent).trim() || DEFAULT_CONSENT_TEXT,
    privacy: str(c.privacy).trim() || DEFAULT_PRIVACY_TEXT,
  }
  if (r.status === 'retired' || r.status === 'unassigned') return { status: r.status, code, company }
  if (r.status !== 'assigned') return { status: 'unknown' }
  const m = (r.machine ?? {}) as Record<string, unknown>
  const manuals = Array.isArray(r.manuals) ? (r.manuals as Record<string, unknown>[]) : []
  return {
    status: 'assigned',
    code,
    company,
    machine: {
      clientName: str(m.client_name),
      modelName: str(m.model_name),
      installLocation: str(m.install_location),
      hasClient: m.has_client === true,
    },
    manuals: manuals.map((x) => ({
      id: str(x.id),
      title: str(x.title),
      url: str(x.url) || null,
      body: str(x.body) || null,
    })),
  }
}

export type QrSubmitInput = {
  code: string
  type: QrRequestType
  toner: { color: TonerColor; qty?: number }[]
  name: string
  phone: string
  content: string
  company: string
  consent: boolean
  key: string
  /** 직원 미리보기에서 보낸 시험 접수 (DB가 같은 조직 직원인지 다시 확인) */
  test: boolean
  /** 사람에게는 보이지 않는 칸. 채워져 있으면 봇으로 보고 저장하지 않는다 */
  website?: string
}

export type QrSubmitResult =
  | { ok: true; id: string; requestNo: string; uploadToken: string; test: boolean }
  | { ok: false; message: string }

export async function submitQrRequestAction(input: QrSubmitInput): Promise<QrSubmitResult> {
  if (input.website && input.website.trim()) {
    // 봇: 접수된 것처럼 보이게만 한다
    return { ok: true, id: '', requestNo: 'R-접수', uploadToken: '', test: false }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('qr_submit_request', {
    p_code: input.code,
    p_type: input.type,
    p_toner: (input.type === 'toner' ? input.toner : null) as Json,
    p_name: input.name,
    p_phone: input.phone,
    p_content: input.content,
    p_company: input.company,
    p_consent: input.consent,
    p_key: input.key,
    p_test: input.test,
  })
  if (error) {
    // DB 함수가 보낸 안내 문구는 그대로, 그 밖의 오류는 일반 문구로
    const msg = /[가-힣]/.test(error.message) ? error.message : '접수하지 못했습니다. 잠시 후 다시 시도하거나 고객센터로 전화해 주세요.'
    return { ok: false, message: msg }
  }
  const r = (data ?? {}) as Record<string, unknown>
  return { ok: true, id: str(r.id), requestNo: str(r.request_no), uploadToken: str(r.upload_token), test: input.test }
}

// ── 매뉴얼 관리 (로그인한 직원) ─────────────────────────────────────────

type Fail = { ok: false; message: string }

export type QrManualItem = {
  id: string
  modelName: string | null
  title: string
  url: string | null
  body: string | null
  sortOrder: number
  isActive: boolean
}

async function getOrgContext() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { supabase, error: '로그인이 필요합니다.' as const }
  const { data: profile } = await supabase.from('profiles').select('organization_id').eq('id', user.id).single()
  if (!profile?.organization_id) return { supabase, error: '조직 정보를 찾을 수 없습니다.' as const }
  return { supabase, orgId: profile.organization_id as string }
}

export async function listQrManualsAction(): Promise<{ ok: true; items: QrManualItem[]; models: string[] } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const [{ data, error }, { data: inv }] = await Promise.all([
    ctx.supabase.from('qr_manuals').select('*').eq('organization_id', ctx.orgId).order('model_name', { nullsFirst: true }).order('sort_order').order('created_at'),
    ctx.supabase.from('inventory').select('model_name').eq('organization_id', ctx.orgId).eq('is_deleted', false).not('client_id', 'is', null).range(0, 4999),
  ])
  if (error) return { ok: false, message: error.message }
  const models = [...new Set((inv ?? []).map((r) => (r.model_name ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'))
  return {
    ok: true,
    models,
    items: (data ?? []).map((r) => ({
      id: r.id,
      modelName: r.model_name,
      title: r.title,
      url: r.url,
      body: r.body,
      sortOrder: r.sort_order,
      isActive: r.is_active,
    })),
  }
}

export async function saveQrManualAction(input: {
  id?: string
  modelName: string
  title: string
  url: string
  body: string
  isActive: boolean
}): Promise<{ ok: true } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const title = input.title.trim()
  const url = input.url.trim()
  const body = input.body.trim()
  if (!title || title.length > 100) return { ok: false, message: '제목을 1~100자로 입력하세요.' }
  if (url && !/^https?:\/\/\S+$/i.test(url)) return { ok: false, message: '링크는 https:// 로 시작해야 합니다.' }
  if (!url && !body) return { ok: false, message: '링크나 안내 글 중 하나는 넣어야 합니다.' }
  if (body.length > 2000) return { ok: false, message: '안내 글은 2000자까지 입력할 수 있습니다.' }
  const row = {
    organization_id: ctx.orgId,
    model_name: input.modelName.trim() || null,
    title,
    url: url || null,
    body: body || null,
    is_active: input.isActive,
    updated_at: new Date().toISOString(),
  }
  const { error } = input.id
    ? await ctx.supabase.from('qr_manuals').update(row).eq('id', input.id).eq('organization_id', ctx.orgId)
    : await ctx.supabase.from('qr_manuals').insert(row)
  if (error) return { ok: false, message: error.message }
  return { ok: true }
}

export async function deleteQrManualAction(id: string): Promise<{ ok: true } | Fail> {
  const ctx = await getOrgContext()
  if ('error' in ctx) return { ok: false, message: ctx.error ?? '오류' }
  const { error } = await ctx.supabase.from('qr_manuals').delete().eq('id', id).eq('organization_id', ctx.orgId)
  if (error) return { ok: false, message: error.message }
  return { ok: true }
}
