'use client'

import { consumableLabel } from '@/utils/consumableLabel'
import { compactConsumableText, formatConsumableCounts } from '@/utils/consumableCounts'
import { ChevronDown, Image as ImageIcon, Info, MoreVertical, Package, Plus, Search, X } from 'lucide-react'
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import Button from '@/components/ui/Button'
import ServiceForm from '@/components/service/ServiceForm'
import PartsEditModal from '@/components/service/PartsEditModal'
import ServiceImageGallery from '@/components/service/ServiceImageGallery'
import ServiceExcelModal from '@/components/service/ServiceExcelModal'
import EditableCell from '@/components/service/EditableCell'
import ResizableTh from '@/components/service/ResizableTh'
import ServiceLogGuideModal from '@/components/service/ServiceLogGuideModal'
import PanelRefreshButton from '@/components/ui/PanelRefreshButton'
import Modal from '@/components/ui/Modal'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toast } from '@/components/ui/Toast'
import styles from '@/app/service/service.module.css'
import {
  getServiceLogsAction,
  deleteServiceLogAction,
  patchServiceLogAction,
  createServiceLogAction,
  getEmployeesAction,
  getClientMachinesAction,
  checkServiceSchemaAction,
  type ServiceLogKind,
} from '@/app/actions/service'
import { ServiceLog } from '@/app/types'
import { useAppSettings } from '@/hooks/useAppSettings'
import { useSingleFlight } from '@/hooks/useSingleFlight'
import { getMyProfileAction } from '@/app/actions/auth'

export type { ServiceLogKind }

const KIND_META: Record<ServiceLogKind, { title: string; writeLabel: string; showUnvisited: boolean }> = {
  service: { title: '서비스 일지', writeLabel: '+ 일지 작성', showUnvisited: true },
  sales_trip: { title: '판매_출장 일지', writeLabel: '+ 판매_출장 일지 작성', showUnvisited: false },
  short_rental: { title: '단기 렌탈', writeLabel: '+ 단기 렌탈 일지 작성', showUnvisited: false },
}

function clientLabel(log: Partial<ServiceLog> | null | undefined) {
  return log?.client?.name || log?.client_name || '(거래처 없음)'
}

const STATUS_OPTIONS = [
  { value: '미방문', label: '미방문' },
  { value: '접수', label: '접수' },
  { value: '완료', label: '완료' },
  { value: '보류', label: '보류' },
]

type PendingFields = Record<string, string | number | null>
type PeriodPreset = 'all' | 'month' | 'custom'

const COL_KEYS = [
  'no', 'status', 'visit', 'type', 'client', 'machine',
  'symptom', 'action', 'parts', 'manager', 'stock', 'photos', 'memo',
] as const
type ColKey = (typeof COL_KEYS)[number]

const DEFAULT_COL_WIDTHS: Record<ColKey, number> = {
  no: 40,
  status: 56,
  visit: 96,
  type: 72,
  client: 120,
  machine: 130,
  symptom: 140,
  action: 150,
  parts: 110,
  manager: 72,
  stock: 100,
  photos: 56,
  memo: 110,
}

const COL_WIDTHS_KEY = 'service-log-col-widths'
const STATUS_ORDER = ['미방문', '접수', '보류', '완료'] as const

function statusRank(status: string | null | undefined) {
  const i = STATUS_ORDER.indexOf((status || '') as (typeof STATUS_ORDER)[number])
  return i === -1 ? STATUS_ORDER.length : i
}

/** 분류별로 묶은 소모품 목록 ("토너 K(1), C(1), 드럼 K(1), 폐토너통(1)") */
function partsCounts(log: ServiceLog) {
  const list = log.parts_usage
  if (!list || list.length === 0) return []
  const merged = new Map<string, { category: string; color: string; regen: boolean; qty: number; pending: boolean }>()
  for (const p of list) {
    const c = p.consumable || {}
    const category = String((c as any).category || '').trim() || consumableLabel(c)
    const color = String((c as any).color || '').trim()
    const regen = Boolean((c as any).is_regenerated)
    const key = `${category}|${color}|${regen ? 'r' : ''}`
    const prev = merged.get(key)
    const pending = p.stock_status === 'pending'
    if (prev) {
      prev.qty += Number(p.quantity) || 0
      prev.pending = prev.pending || pending
    } else {
      merged.set(key, { category, color, regen, qty: Number(p.quantity) || 0, pending })
    }
  }
  return Array.from(merged.values())
}

/** 카드에 한 줄로 보여줄 교체/배송 요약 */
function partsSummary(log: ServiceLog): string {
  const counts = partsCounts(log)
  if (counts.length === 0) return ''
  return formatConsumableCounts(
    counts.map((c) => ({
      category: c.category,
      color: c.color,
      is_regenerated: c.regen,
      qty: c.qty,
      note: c.pending ? '미입고' : null,
    }))
  )
}

/** 이 행에 적은 재고가 없으면 같은 기기(없으면 거래처)의 마지막 기록을 이어서 쓴다 */
function spareStockOf(log: ServiceLog): { value: string; at: string; own: boolean } | null {
  const own = String(log.spare_stock || '').trim()
  if (own) return { value: compactConsumableText(own), at: log.spare_stock_at || log.visit_date || '-', own: true }
  const carried = String(log.latest_spare_stock || '').trim()
  if (carried) return { value: compactConsumableText(carried), at: log.latest_spare_stock_at || '-', own: false }
  return null
}

function isDummyId(id: string) {
  return id.startsWith('dummy_')
}

/** 「+」로 직접 추가한 빈 입력 줄 (저장 전까지만 화면에 있음) */
/**
 * 목록 순서는 '저장된 값'으로만 잡는다.
 * 지금 쓰고 있는 줄의 날짜·상태를 바꿀 때마다 줄이 다른 자리로 옮겨가지 않도록,
 * 정렬·기간 필터는 아직 저장되지 않은 수정분을 보지 않는다.
 * 저장이 끝나면 목록을 다시 불러오므로 그때 평소 정렬(최신 날짜 위)로 자리를 잡는다.
 */
function orderDateOf(log: ServiceLog): string {
  const kept = (log as any).sort_visit_date
  return String((kept === undefined ? log.visit_date : kept) || '')
}

function orderStatusOf(log: ServiceLog): string {
  const kept = (log as any).sort_status
  return String((kept === undefined ? log.status : kept) || '')
}

function isExtraRowId(id: string) {
  return id.startsWith('dummy_extra_')
}

function daysBetween(from: string, to: string) {
  const a = new Date(from)
  const b = new Date(to)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24))
}

function formatLocalDate(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function todayStr() {
  return formatLocalDate(new Date())
}

function getPeriodRange(
  preset: PeriodPreset,
  year: number,
  month: number,
  customFrom: string,
  customTo: string
): {
  from: string | null
  to: string | null
  includeUnvisited: boolean
} {
  const today = todayStr()
  if (preset === 'all') return { from: null, to: null, includeUnvisited: true }
  if (preset === 'custom') {
    const from = customFrom || '0000-01-01'
    const to = customTo || '9999-12-31'
    return { from, to, includeUnvisited: today >= from && today <= to }
  }
  // month
  const m = String(month).padStart(2, '0')
  const from = `${year}-${m}-01`
  const lastDay = new Date(year, month, 0).getDate()
  const to = `${year}-${m}-${String(lastDay).padStart(2, '0')}`
  return { from, to, includeUnvisited: true }
}

/**
 * 한 줄로 묶는 기준.
 * 기계가 창고를 거쳐 다른 거래처에 재설치되면 이전 거래처의 방문 이력과 섞이면 안 되므로
 * 기계 + 거래처를 함께 키로 쓴다.
 */
function groupKeyOf(log: ServiceLog) {
  return log.inventory_id
    ? `i:${log.inventory_id}@c:${log.client_id || '-'}`
    : `c:${log.client_id || log.id}`
}

function loadColWidths(): Record<ColKey, number> {
  try {
    const raw = localStorage.getItem(COL_WIDTHS_KEY)
    if (!raw) return { ...DEFAULT_COL_WIDTHS }
    const parsed = JSON.parse(raw) as Partial<Record<ColKey, number>>
    return { ...DEFAULT_COL_WIDTHS, ...parsed }
  } catch {
    return { ...DEFAULT_COL_WIDTHS }
  }
}

export default function ServiceLogWorkspace({ logKind = 'service' }: { logKind?: ServiceLogKind }) {
  const meta = KIND_META[logKind] || KIND_META.service
  const { settings } = useAppSettings()
  const runOnce = useSingleFlight()
  const confirm = useConfirm()
  const [logs, setLogs] = useState<ServiceLog[]>([])
  const [pending, setPending] = useState<Record<string, PendingFields>>({})
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [partsModalLog, setPartsModalLog] = useState<ServiceLog | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [selectedLog, setSelectedLog] = useState<ServiceLog | null>(null)
  const [employees, setEmployees] = useState<{ id: string; name: string | null }[]>([])
  const [machineOptions, setMachineOptions] = useState<
    Record<string, { value: string; label: string; department?: string | null }[]>
  >({})
  const [query, setQuery] = useState('')
  const [locked, setLocked] = useState(false)
  const [sortBy, setSortBy] = useState<'client' | 'status' | 'visit'>('client')
  const [clientSort, setClientSort] = useState<'asc' | 'desc'>('asc')
  const [statusSort, setStatusSort] = useState<'asc' | 'desc'>('asc')
  const [visitSort, setVisitSort] = useState<'asc' | 'desc'>('asc')
  const [visitPin, setVisitPin] = useState<'none' | 'visited' | 'unvisited'>('none')
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('month')
  const [periodYear, setPeriodYear] = useState(() => new Date().getFullYear())
  const [periodMonth, setPeriodMonth] = useState(() => new Date().getMonth() + 1)
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [colWidths, setColWidths] = useState<Record<ColKey, number>>(DEFAULT_COL_WIDTHS)
  const [deleteMode, setDeleteMode] = useState(false)
  const [galleryLog, setGalleryLog] = useState<ServiceLog | null>(null)
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({})
  /** 같은 달에 두 번째 방문을 바로 입력하려고 추가한 빈 줄들 */
  const [extraRows, setExtraRows] = useState<ServiceLog[]>([])
  /**
   * 교체/배송 팝업을 열면서 먼저 저장한 줄의 「원래 자리」.
   * 저장이 끝나 목록을 다시 불러와도 그 줄이 위로 튀어 오르지 않게 붙잡아 둔다.
   * 「저장」을 누르면 비워져 평소 정렬(최신 날짜가 위)로 자리를 잡는다.
   */
  const [heldOrder, setHeldOrder] = useState<
    Record<string, { date: string; status: string; asExtra: boolean }>
  >({})
  const [orgLabel, setOrgLabel] = useState('')
  const [myUserId, setMyUserId] = useState<string | null>(null)
  const [schemaWarning, setSchemaWarning] = useState<string | null>(null)
  const [excelOpen, setExcelOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  /* 모바일(≤768px) 헤더 상태 */
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [periodSheetOpen, setPeriodSheetOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const widthsReady = useRef(false)
  const machineCache = React.useRef<
    Record<string, { value: string; label: string; department?: string | null }[]>
  >({})

  const typeOptions = useMemo(
    () => (settings.service.serviceTypes.length > 0
      ? settings.service.serviceTypes
      : ['A/S', '정기점검', '설치', '철수', '배송']
    ).map((t) => ({ value: t, label: t })),
    [settings.service.serviceTypes]
  )

  useEffect(() => {
    try {
      setLocked(localStorage.getItem('service-log-locked') === '1')
      setColWidths(loadColWidths())
      widthsReady.current = true
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    if (!widthsReady.current) return
    try {
      localStorage.setItem(COL_WIDTHS_KEY, JSON.stringify(colWidths))
    } catch { /* ignore */ }
  }, [colWidths])

  const setColWidth = (key: ColKey, next: number) => {
    setColWidths((prev) => ({ ...prev, [key]: next }))
  }

  const fetchLogs = useCallback(async (opts?: { clearPending?: boolean }) => {
    setLoading(true)
    const result = await getServiceLogsAction(logKind)
    if (result.success) {
      const data = result.data as unknown as ServiceLog[]
      setLogs(data)
      if (opts?.clearPending !== false) {
        setPending({})
        setHeldOrder({})
      }
      setLoading(false)
      return { success: true as const, data }
    }
    if ((result as any).message) {
      setSchemaWarning(String((result as any).message))
      setLogs([])
    }
    setLoading(false)
    return { success: false as const, data: [] as ServiceLog[] }
  }, [logKind])

  useEffect(() => {
    fetchLogs()
    getEmployeesAction().then(setEmployees)
    getMyProfileAction().then((res) => {
      if (res.success && res.profile) {
        const label = res.profile.organizationName || res.email || ''
        setOrgLabel(label)
        setMyUserId(res.profile.id)
      }
    })
    checkServiceSchemaAction().then((res) => {
      if (res.success && !res.ok) setSchemaWarning(res.message)
      else setSchemaWarning(null)
    })
  }, [fetchLogs])

  const ensureMachines = async (clientId: string) => {
    if (machineCache.current[clientId]) {
      setMachineOptions((prev) => ({ ...prev, [clientId]: machineCache.current[clientId] }))
      return
    }
    const machines = await getClientMachinesAction(clientId)
    const opts = [
      { value: '', label: '(기기 없음)' },
      ...machines.map((m: { id: string; model_name: string; serial_number: string; department?: string | null }) => ({
        value: m.id,
        label: `${m.model_name} (${m.serial_number})`,
        department: m.department || null,
      })),
    ]
    machineCache.current[clientId] = opts
    setMachineOptions((prev) => ({ ...prev, [clientId]: opts }))
  }

  const displayLogs = useMemo(() => {
    return [...logs, ...extraRows].map((log) => {
      const patch = pending[log.id]
      const held = heldOrder[log.id]
      if (!patch && !held) return log
      const next = { ...log, ...(patch || {}) } as ServiceLog
      // 자리(정렬·기간)는 저장된 값 기준으로 유지한다
      ;(next as any).sort_visit_date =
        held ? held.date : (log as any).sort_visit_date ?? log.visit_date ?? ''
      ;(next as any).sort_status =
        held ? held.status : (log as any).sort_status ?? log.status ?? ''
      if (patch && 'manager_id' in patch) {
        const emp = employees.find((e) => e.id === patch.manager_id)
        next.manager = { name: emp?.name || '' }
      }
      if (patch && 'inventory_id' in patch) {
        const cid = log.client_id || ''
        const opts = (cid ? machineCache.current[cid] || machineOptions[cid] : null) || []
        const opt = opts.find((o: { value: string; label: string }) => o.value === patch.inventory_id)
        if (!patch.inventory_id) {
          next.inventory = undefined
          next.inventory_id = null
        } else if (opt) {
          const match = opt.label.match(/^(.*) \((.*)\)$/)
          next.inventory = match
            ? {
                model_name: match[1],
                serial_number: match[2],
                department: opt.department ?? null,
              }
            : {
                model_name: opt.label,
                serial_number: '',
                department: opt.department ?? null,
              }
        }
      }
      return next
    })
  }, [logs, extraRows, pending, heldOrder, employees, machineOptions])

  const periodRange = useMemo(
    () => getPeriodRange(periodPreset, periodYear, periodMonth, customFrom, customTo),
    [periodPreset, periodYear, periodMonth, customFrom, customTo]
  )

  const periodLogs = useMemo(() => {
    const { from, to, includeUnvisited } = periodRange
    const inPeriod = !from || !to
      ? displayLogs
      : displayLogs.filter((log) => {
          const keptDate = orderDateOf(log)
          const isUnvisited = orderStatusOf(log) === '미방문' || isDummyId(log.id) || !keptDate
          if (isExtraRowId(log.id)) return true
          if (isUnvisited) return includeUnvisited
          return keptDate >= from && keptDate <= to
        })

    // 같은 기기/거래처에 기간 내 실일지가 있으면 미방문 더미는 숨김 (통계·목록 중복 방지)
    const keysWithReal = new Set(
      inPeriod.filter((l) => !isDummyId(l.id)).map((l) => groupKeyOf(l))
    )
    return inPeriod.filter((l) => isExtraRowId(l.id) || !isDummyId(l.id) || !keysWithReal.has(groupKeyOf(l)))
  }, [displayLogs, periodRange])

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return periodLogs
    return periodLogs.filter((log) => {
      const hay = [
        log.status,
        log.visit_date,
        log.prev_visit_date,
        log.service_type,
        log.client?.name,
        log.client_name,
        log.inventory?.model_name,
        log.machine_model,
        log.inventory?.serial_number,
        log.inventory?.department,
        log.symptom,
        log.action_detail,
        log.memo,
        log.manager?.name,
        ...(log.parts_usage || []).map((p) => p.consumable?.model_name),
        ...(log.parts_usage || []).map((p) => consumableLabel(p.consumable)),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [periodLogs, query])

  const sortedLogs = useMemo(() => {
    const list = [...filteredLogs]
    const clientDir = clientSort === 'asc' ? 1 : -1
    list.sort((a, b) => {
      const nameA = a.client?.name || a.client_name || ''
      const nameB = b.client?.name || b.client_name || ''
      const byName = nameA.localeCompare(nameB, 'ko')
      if (byName !== 0) return byName * clientDir
      const dateA = orderDateOf(a)
      const dateB = orderDateOf(b)
      if (dateA !== dateB) {
        if (!dateA) return 1
        if (!dateB) return -1
        return dateB.localeCompare(dateA)
      }
      const byCreated = String(b.created_at || '').localeCompare(String(a.created_at || ''))
      if (byCreated !== 0) return byCreated
      const modelA = a.inventory?.model_name || ''
      const modelB = b.inventory?.model_name || ''
      return modelA.localeCompare(modelB, 'ko')
    })
    return list
  }, [filteredLogs, clientSort])

  /**
   * 「+」로 만든 줄은 교체/배송 때문에 먼저 저장되더라도 「저장」을 누르기 전까지는
   * 대표 줄 밑에 그대로 둔다. 안 그러면 날짜가 같아 새 줄이 대표가 되면서 위로 올라간다.
   */
  const isHeldExtra = useCallback(
    (id: string) => Boolean(heldOrder[id]?.asExtra),
    [heldOrder]
  )

  /** 기계(또는 거래처)당 대표 1행 + 펼침 시 과거 방문 */
  const rowGroups = useMemo(() => {
    const buckets = new Map<string, ServiceLog[]>()
    const order: string[] = []
    for (const log of sortedLogs) {
      const key = groupKeyOf(log)
      if (!buckets.has(key)) {
        buckets.set(key, [])
        order.push(key)
      }
      buckets.get(key)!.push(log)
    }

    return order.map((key) => {
      const items = buckets.get(key) || []
      const extras = items.filter((l) => isExtraRowId(l.id) || isHeldExtra(l.id))
      const dummies = items.filter((l) => isDummyId(l.id) && !isExtraRowId(l.id))
      const reals = items
        .filter((l) => !isDummyId(l.id) && !isHeldExtra(l.id))
        .sort((a, b) => {
          const byDate = orderDateOf(b).localeCompare(orderDateOf(a))
          if (byDate !== 0) return byDate
          // 같은 날 방문이 여러 건이면 나중에 적은 것이 위
          return String(b.created_at || '').localeCompare(String(a.created_at || ''))
        })
      // 방문 기록이 있으면 최신 방문이 대표, 없으면 미방문
      const primary = reals[0] || dummies[0] || extras[0] || items[0]
      const history = reals.filter((l) => l.id !== primary.id)
      return { key, primary, history, extras: extras.filter((l) => l.id !== primary.id) }
    })
  }, [sortedLogs, isHeldExtra])

  const statsMonthPrefix = useMemo(() => {
    if (periodPreset === 'month') {
      return `${periodYear}-${String(periodMonth).padStart(2, '0')}`
    }
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  }, [periodPreset, periodYear, periodMonth])

  const isPeriodStatLog = (log: ServiceLog) => {
    const visit = orderDateOf(log)
    if (orderStatusOf(log) === '미방문' || isDummyId(log.id) || !visit) return true
    if (periodPreset === 'custom') {
      const { from, to } = periodRange
      if (!from || !to) return true
      return visit >= from && visit <= to
    }
    return visit.startsWith(statsMonthPrefix)
  }

  /** 선택 기간 방문 완료: 상태가 완료인 건 */
  const isMonthVisitedLog = (log: ServiceLog) =>
    orderStatusOf(log) === '완료' && isPeriodStatLog(log)

  /** 선택 기간 미방문: 완료 이외(접수·보류·미방문 등) */
  const isMonthUnvisitedLog = (log: ServiceLog) =>
    orderStatusOf(log) !== '완료' && isPeriodStatLog(log)

  /** 이번 달 방문 완료/미방문 클릭 시 해당 그룹을 위로 / 상태 정렬 시 상태끼리 묶음 */
  const displayRowGroups = useMemo(() => {
    let groups = rowGroups

    if (visitPin !== 'none') {
      const scored = groups.map((g, index) => {
        const unvisited = isMonthUnvisitedLog(g.primary)
        const visited = isMonthVisitedLog(g.primary)
        let rank = 1
        if (visitPin === 'visited') rank = visited ? 0 : 1
        if (visitPin === 'unvisited') rank = unvisited ? 0 : 1
        return { g, index, rank }
      })
      scored.sort((a, b) => (a.rank - b.rank) || (a.index - b.index))
      groups = scored.map((s) => s.g)
    }

    if (sortBy === 'visit') {
      const dir = visitSort === 'asc' ? 1 : -1
      groups = [...groups].sort((a, b) => {
        // 날짜 없는 건(미방문)은 방향과 상관없이 아래로
        const da = orderDateOf(a.primary)
        const db = orderDateOf(b.primary)
        if (!da && !db) return 0
        if (!da) return 1
        if (!db) return -1
        return da.localeCompare(db) * dir
      })
    }

    if (sortBy === 'status') {
      const statusDir = statusSort === 'asc' ? 1 : -1
      const clientDir = clientSort === 'asc' ? 1 : -1
      groups = [...groups].sort((a, b) => {
        const byStatus = (statusRank(orderStatusOf(a.primary)) - statusRank(orderStatusOf(b.primary))) * statusDir
        if (byStatus !== 0) return byStatus
        const nameA = a.primary.client?.name || a.primary.client_name || ''
        const nameB = b.primary.client?.name || b.primary.client_name || ''
        return nameA.localeCompare(nameB, 'ko') * clientDir
      })
    }

    return groups
  }, [rowGroups, visitPin, statsMonthPrefix, periodPreset, periodRange, sortBy, statusSort, clientSort, visitSort])

  const summaryStats = useMemo(() => {
    // 저장 전 빈 줄은 통계에 넣지 않는다
    const source = periodLogs.filter((l) => !isExtraRowId(l.id))
    const clientIds = new Set<string>()
    const machineIds = new Set<string>()

    let monthVisited = 0
    let monthUnvisited = 0

    for (const log of source) {
      if (log.client_id) clientIds.add(log.client_id)
      if (log.inventory_id) machineIds.add(log.inventory_id)

      if (isMonthUnvisitedLog(log)) {
        monthUnvisited += 1
        continue
      }
      if (isMonthVisitedLog(log)) {
        monthVisited += 1
      }
    }

    return {
      clientCount: clientIds.size,
      machineCount: machineIds.size,
      monthVisited,
      monthUnvisited,
      rowCount: rowGroups.length,
    }
  }, [periodLogs, rowGroups.length, statsMonthPrefix, periodPreset, periodRange])

  /** 「+」: 이 거래처·기기에 같은 달 방문을 하나 더 적을 수 있는 빈 줄을 만든다 */
  const addExtraRow = (base: ServiceLog) => {
    if (locked) return
    const { from, to } = periodRange
    const today = todayStr()
    // 보고 있는 기간 안에 있어야 줄이 보이므로, 오늘이 기간 밖이면 기간 시작일로 맞춘다
    const visitDate = !from || !to || (today >= from && today <= to) ? today : from
    const id = `dummy_extra_${base.client_id || 'c'}_${base.inventory_id || 'none'}_${Date.now()}`
    const row: ServiceLog = {
      ...base,
      id,
      status: '접수',
      service_type: base.service_type || 'A/S',
      visit_date: visitDate,
      symptom: '',
      action_detail: '',
      memo: '',
      spare_stock: '',
      spare_stock_at: null,
      meter_bw: 0,
      meter_col: 0,
      manager_id: myUserId || null,
      manager: undefined,
      parts_usage: [],
      images: [],
      // 자리는 「+」를 누른 줄이 그 순간 있던 자리를 그대로 쓴다 (쓰는 중에 옮겨가지 않게)
      sort_visit_date: orderDateOf(base),
      sort_status: orderStatusOf(base),
    } as unknown as ServiceLog
    setExtraRows((prev) => [...prev, row])
  }

  /** 저장 전 빈 줄 치우기 */
  const removeExtraRow = (id: string) => {
    setExtraRows((prev) => prev.filter((r) => r.id !== id))
    setPending((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
  }

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const tableMinWidth = useMemo(
    () => COL_KEYS.reduce((sum, key) => sum + colWidths[key], 0),
    [colWidths]
  )

  const dirtyCount = Object.keys(pending).length

  const queueEdit = (log: ServiceLog, fields: PendingFields) => {
    if (locked) return
    setPending((prev) => {
      const merged: PendingFields = { ...(prev[log.id] || {}), ...fields }

      if ('spare_stock' in fields && !('spare_stock_at' in fields)) {
        merged.spare_stock_at = todayStr()
      }

      if (isDummyId(log.id)) {
        const status = String(merged.status ?? log.status)
        if (status === '미방문' && !('status' in fields)) {
          merged.status = '접수'
        }
        const visit = merged.visit_date ?? log.visit_date
        if (!visit && !('visit_date' in fields)) {
          merged.visit_date = todayStr()
        }
        if (!merged.service_type && !log.service_type && !('service_type' in fields)) {
          merged.service_type = 'A/S'
        }
      }

      return { ...prev, [log.id]: merged }
    })
  }

  const openLogEditor = (log: ServiceLog) => {
    if (locked) return
    // 미방문(dummy) 행은 아직 저장된 일지가 아니므로 내용을 채운 「새 일지」로 연다
    setSelectedLog(log)
    setIsModalOpen(true)
  }

  const handleSaveAll = () => runOnce('save-all', async () => {
    if (locked) return toast.error('잠금 상태입니다. 잠금을 해제한 뒤 저장하세요.')
    if (dirtyCount === 0) return toast.error('저장할 변경 사항이 없습니다.')

    setSaving(true)
    const savedIds: string[] = []
    const errors: string[] = []

    try {
      for (const [id, fields] of Object.entries(pending)) {
        const base = logs.find((l) => l.id === id) || extraRows.find((l) => l.id === id)
        if (!base) {
          errors.push('일부 행을 찾을 수 없습니다. 새로고침 후 다시 시도하세요.')
          continue
        }

        if (isDummyId(id)) {
          const merged = { ...base, ...fields } as ServiceLog
          if (!merged.client_id) {
            errors.push(`${merged.client?.name || '거래처'}: 거래처 정보가 없습니다.`)
            continue
          }
          // 담당자 미선택 시 로그인 사용자로 자동 지정
          if (!merged.manager_id) {
            merged.manager_id = myUserId || employees[0]?.id || null
          }
          if (!merged.manager_id) {
            errors.push(`${merged.client?.name || '거래처'}: 담당자를 선택해 주세요.`)
            continue
          }
          const status = merged.status === '미방문' ? '접수' : merged.status
          const result = await createServiceLogAction(
            {
              log_kind: logKind,
              client_id: merged.client_id,
              client_name: merged.client_name || merged.client?.name || null,
              inventory_id: merged.inventory_id || null,
              status,
              service_type: merged.service_type || 'A/S',
              visit_date: merged.visit_date || todayStr(),
              symptom: merged.symptom || '',
              action_detail: merged.action_detail || '',
              memo: merged.memo || '',
              spare_stock: merged.spare_stock || '',
              spare_stock_at: merged.spare_stock_at || (merged.spare_stock ? todayStr() : null),
              meter_bw: merged.meter_bw || 0,
              meter_col: merged.meter_col || 0,
              manager_id: merged.manager_id,
            },
            []
          )
          if (!result.success) {
            errors.push(`등록 실패 (${clientLabel(merged)}): ${result.message}`)
            continue
          }
          savedIds.push(id)
        } else {
          const result = await patchServiceLogAction(id, fields)
          if (!result.success) {
            errors.push(result.message)
            continue
          }
          savedIds.push(id)
        }
      }

      // 성공한 항목만 pending에서 제거 (실패분은 화면 내용 유지)
      if (savedIds.length > 0) {
        setPending((prev) => {
          const next = { ...prev }
          for (const id of savedIds) delete next[id]
          return next
        })
        setExtraRows((prev) => prev.filter((r) => !savedIds.includes(r.id)))
        // 저장했으니 붙잡아 둔 자리를 풀고 평소 정렬(최신 날짜가 위)로 돌려놓는다
        setHeldOrder({})
        await fetchLogs({ clearPending: false })
      }

      if (errors.length > 0 && savedIds.length > 0) {
        await confirm({ title: '일부만 저장되었습니다.', description: errors.join('\n'), alertOnly: true })
      } else if (errors.length > 0) {
        await confirm({ title: '저장되지 않았습니다.', description: errors.join('\n'), alertOnly: true })
      } else if (savedIds.length > 0) {
        toast('저장되었습니다.')
      } else {
        toast.error('저장할 수 있는 항목이 없습니다.')
      }
    } finally {
      setSaving(false)
    }
  })

  const handleDelete = (id: string) => runOnce(`delete:${id}`, async () => {
    if (locked) return
    const ok = await confirm({
      title: '이 일지를 삭제할까요?',
      description: '완료된 건은 사용한 소모품 재고가 복구됩니다.',
      confirmLabel: '삭제',
      danger: true,
    })
    if (!ok) return
    const result = await deleteServiceLogAction(id)
    if (result.success) {
      setPending((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      fetchLogs()
    } else {
      toast.error(result.message || '삭제하지 못했습니다.')
    }
  })

  const handleClose = () => {
    setIsModalOpen(false)
    setSelectedLog(null)
  }

  /** 표에서 입력 중인 한 행을 DB에 반영 (교체/배송 팝업 전에 연결) */
  const persistSingleRow = async (
    base: ServiceLog,
    fields: PendingFields
  ): Promise<{ success: boolean; message: string; id?: string }> => {
    if (isDummyId(base.id)) {
      const merged = { ...base, ...fields } as ServiceLog
      if (!merged.client_id) {
        return { success: false, message: `${merged.client?.name || '거래처'}: 거래처 정보가 없습니다.` }
      }
      let managerId = merged.manager_id || myUserId || employees[0]?.id || null
      if (!managerId) {
        return { success: false, message: `${merged.client?.name || '거래처'}: 담당자를 선택해 주세요.` }
      }
      const status = merged.status === '미방문' ? '접수' : merged.status || '접수'
      const result = await createServiceLogAction(
        {
          log_kind: logKind,
          client_id: merged.client_id,
          client_name: merged.client_name || merged.client?.name || null,
          inventory_id: merged.inventory_id || null,
          status,
          service_type: merged.service_type || 'A/S',
          visit_date: merged.visit_date || todayStr(),
          symptom: merged.symptom || '',
          action_detail: merged.action_detail || '',
          memo: merged.memo || '',
          spare_stock: merged.spare_stock || '',
          spare_stock_at: merged.spare_stock_at || (merged.spare_stock ? todayStr() : null),
          meter_bw: merged.meter_bw || 0,
          meter_col: merged.meter_col || 0,
          manager_id: managerId,
        },
        []
      )
      if (!result.success) {
        return { success: false, message: `일지 등록 실패: ${result.message}` }
      }
      return { success: true, message: result.message, id: result.id }
    }

    if (Object.keys(fields).length === 0) {
      return { success: true, message: 'ok', id: base.id }
    }

    const result = await patchServiceLogAction(base.id, fields)
    if (!result.success) {
      return { success: false, message: result.message }
    }
    return { success: true, message: result.message, id: base.id }
  }

  const openPartsEdit = async (log: ServiceLog) => {
    if (locked) return

    const dirty = pending[log.id]
    const needsPersist = isDummyId(log.id) || Boolean(dirty)

    if (!needsPersist) {
      setPartsModalLog(log)
      return
    }

    setSaving(true)
    try {
      // 표에 입력한 증상·조치 등을 같은 일지에 먼저 붙인 뒤 교체/배송 팝업 오픈
      // 이때 줄이 저장되면서 최신 날짜가 되어 위로 올라가 버리므로, 원래 자리를 적어 둔다
      const keepDate = orderDateOf(log)
      const keepStatus = orderStatusOf(log)
      const wasExtra = isExtraRowId(log.id)
      const wasNew = isDummyId(log.id)
      const fields: PendingFields = { ...(dirty || {}) }
      if (isDummyId(log.id)) {
        if (!fields.status && log.status === '미방문') fields.status = '접수'
        if (!fields.visit_date && !log.visit_date) fields.visit_date = todayStr()
        if (!fields.service_type && !log.service_type) fields.service_type = 'A/S'
      }

      const saved = await persistSingleRow(log, fields)
      if (!saved.success || !saved.id) {
        await confirm({
          title: '일지를 저장하지 못했습니다.',
          description: saved.message || '표 내용을 확인한 뒤 다시 시도하세요.',
          alertOnly: true,
        })
        return
      }

      setPending((prev) => {
        const next = { ...prev }
        delete next[log.id]
        return next
      })
      // 「+」로 만든 빈 줄은 이제 진짜 일지가 되었으니 치우고, 그 자리를 새 일지가 물려받는다
      if (wasExtra) setExtraRows((prev) => prev.filter((r) => r.id !== log.id))
      setHeldOrder((prev) => ({
        ...prev,
        [saved.id as string]: { date: keepDate, status: keepStatus, asExtra: wasExtra },
      }))

      // 목록 전체를 다시 불러올 때까지 기다리면 팝업이 늦게 뜬다.
      // 방금 저장한 내용은 이미 알고 있으므로 그것으로 바로 열고, 목록은 뒤에서 맞춘다.
      const target = {
        ...log,
        ...fields,
        id: saved.id,
        parts_usage: wasNew ? [] : log.parts_usage || [],
      } as ServiceLog

      setPartsModalLog(target)
      void fetchLogs({ clearPending: false })
    } finally {
      setSaving(false)
    }
  }

  const toggleLock = () => {
    setLocked((prev) => {
      const next = !prev
      try {
        localStorage.setItem('service-log-locked', next ? '1' : '0')
      } catch { /* ignore */ }
      return next
    })
  }

  const employeeOptions = [
    { value: '', label: '(미지정)' },
    ...employees.map((e) => ({ value: e.id, label: e.name || '(이름 없음)' })),
  ]

  const SORT_CHIPS = [
    { key: 'client' as const, label: '거래처명' },
    { key: 'visit' as const, label: '방문일' },
    { key: 'status' as const, label: '상태' },
  ]

  const sortDirOf = (key: 'client' | 'status' | 'visit') =>
    key === 'client' ? clientSort : key === 'status' ? statusSort : visitSort

  /** 같은 기준을 다시 누르면 오름↔내림, 다른 기준은 오름차순부터 */
  const cycleSort = (key: 'client' | 'status' | 'visit') => {
    const flip = (d: 'asc' | 'desc') => (d === 'asc' ? 'desc' : 'asc')
    const setDir = key === 'client' ? setClientSort : key === 'status' ? setStatusSort : setVisitSort
    if (sortBy === key) setDir((d) => flip(d))
    else {
      setSortBy(key)
      setDir('asc')
    }
  }

  const periodLabel =
    periodPreset === 'all'
      ? '전체 기간'
      : periodPreset === 'custom'
        ? `${customFrom || '처음'} ~ ${customTo || '오늘'}`
        : `${periodYear}년 ${periodMonth}월`

  const renderVisitDisplay = (log: ServiceLog) => {
    const current = log.visit_date || ''
    const prev = log.prev_visit_date
    const gap = current && prev ? daysBetween(prev, current) : (prev ? daysBetween(prev, todayStr()) : null)

    return (
      <div className={styles.visitStack}>
        <span>{current || <span className={styles.emptyCell}>-</span>}</span>
        {prev ? (
          <span className={styles.prevVisit}>
            이전 {prev}
            {gap !== null && gap >= 0 ? <span className={styles.prevGap}> · {gap}일</span> : null}
          </span>
        ) : (
          <span className={styles.prevVisit}>이전 없음</span>
        )}
      </div>
    )
  }

  const renderLogRow = (
    log: ServiceLog,
    displayNo: number | string,
    opts: {
      groupKey: string
      historyCount: number
      expanded: boolean
      isHistory: boolean
      isExtra?: boolean
    }
  ) => {
    const dummy = isDummyId(log.id)
    const extra = isExtraRowId(log.id)
    const dirty = Boolean(pending[log.id])
    const completed = log.status === '완료' && !dummy
    const hasImages = Array.isArray(log.images) && log.images.length > 0
    const imageCount = hasImages ? log.images!.length : 0
    const cid = log.client_id || ''
    const machineOpts = (cid ? machineOptions[cid] || machineCache.current[cid] : null) || [
      { value: '', label: '(기기 없음)' },
      ...(log.inventory_id && log.inventory
        ? [{ value: log.inventory_id, label: `${log.inventory.model_name} (${log.inventory.serial_number})` }]
        : []),
    ]
    const canExpand = !opts.isHistory && opts.historyCount > 0

    return (
      <tr
        key={log.id}
        className={`${styles.tr} ${completed ? styles.trCompleted : styles.trNormal} ${dirty ? styles.trDirty : ''}`}
      >
        <td
          className={`${styles.td} ${styles.tdCenter} ${styles.tdNo}`}
          onDoubleClick={() => openLogEditor(log)}
          title="더블클릭: 일지 수정 · 거래처명 클릭으로도 수정"
        >
          <div className={styles.noCell}>
            {extra ? (
              <button
                type="button"
                className={styles.deleteBtn}
                title="추가한 빈 줄 치우기 (저장 전)"
                aria-label="추가한 빈 줄 치우기"
                onClick={(e) => {
                  e.stopPropagation()
                  removeExtraRow(log.id)
                }}
              >
                <X size="1em" strokeWidth={1.5} aria-hidden />
              </button>
            ) : deleteMode && !dummy ? (
              <button
                type="button"
                className={styles.deleteBtn}
                title="삭제"
                aria-label="일지 삭제"
                disabled={locked}
                onClick={(e) => {
                  e.stopPropagation()
                  handleDelete(log.id)
                }}
              >
                <X size="1em" strokeWidth={1.5} aria-hidden />
              </button>
            ) : null}
            <span className={opts.isHistory ? styles.historyNo : undefined}>{displayNo}</span>
          </div>
        </td>
        <EditableCell
          value={log.status}
          type="select"
          options={STATUS_OPTIONS}
          disabled={locked}
          className={styles.tdCenter}
          display={
            <span className={`${styles.badge} ${
              log.status === '완료' ? styles.statusCompleted :
              log.status === '보류' ? styles.statusHold :
              log.status === '미방문' ? styles.statusUnvisited : styles.statusReceived
            }`}>
              {log.status}
            </span>
          }
          onSave={(v) => queueEdit(log, { status: v })}
        />

        <EditableCell
          value={log.visit_date || ''}
          type="date"
          disabled={locked}
          className={styles.tdCenter}
          display={renderVisitDisplay(log)}
          onSave={(v) => queueEdit(log, { visit_date: v })}
        />

        <EditableCell
          value={log.service_type || ''}
          type="select"
          options={typeOptions}
          disabled={locked}
          className={styles.tdCenter}
          display={log.service_type || <span className={styles.emptyCell}>-</span>}
          onSave={(v) => queueEdit(log, { service_type: v })}
        />

        <td
          className={styles.td}
          title={locked ? undefined : '클릭: 일지 수정'}
        >
          <span className={styles.clientNameCell}>
            {opts.isHistory ? <span className={styles.historyIndent}>↳</span> : null}
            {log.client?.is_deleted ? (
              <span className={styles.clientWarn} title="삭제된 거래처 — 일지 데이터는 유지됩니다">!</span>
            ) : null}
            <button
              type="button"
              className={`${styles.clientNameBtn} ${log.client?.is_deleted ? styles.clientDeletedName : ''}`}
              title={locked ? undefined : '클릭: 일지 수정'}
              disabled={locked}
              onClick={(e) => {
                e.stopPropagation()
                openLogEditor(log)
              }}
            >
              <span>
                {clientLabel(log)}
                {log.inventory?.department
                  ? `(${log.inventory.department})`
                  : ''}
              </span>
            </button>
            {canExpand ? (
              <button
                type="button"
                className={styles.visitCountBtn}
                title={`이번 기간 방문 ${opts.historyCount + 1}회 — ${opts.expanded ? '접기' : '펼치기'}`}
                aria-label={`이번 기간 방문 ${opts.historyCount + 1}회`}
                aria-expanded={opts.expanded}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleExpand(opts.groupKey)
                }}
              >
                {opts.historyCount + 1}
              </button>
            ) : null}
            {!opts.isHistory && !opts.isExtra && !locked && log.client_id ? (
              <button
                type="button"
                className={styles.addVisitBtn}
                title="이 거래처에 방문 한 건 더 입력"
                aria-label="방문 한 건 더 입력"
                onClick={(e) => {
                  e.stopPropagation()
                  addExtraRow(log)
                }}
              >
                <Plus size="1em" strokeWidth={1.5} aria-hidden />
              </button>
            ) : null}
          </span>
        </td>

        <EditableCell
          value={log.inventory_id || ''}
          type="select"
          options={machineOpts}
          disabled={locked}
          onBeforeEdit={() => {
            if (log.client_id) ensureMachines(log.client_id)
          }}
          display={
            log.inventory
              ? <>{log.inventory.model_name} <span className={styles.sn}>({log.inventory.serial_number})</span></>
              : log.machine_model
                ? <>{log.machine_model}</>
                : <span className={styles.emptyCell}>-</span>
          }
          onSave={(v) => queueEdit(log, { inventory_id: v || null })}
        />

        <EditableCell
          value={log.symptom || ''}
          type="textarea"
          clamp
          disabled={locked}
          className={styles.tdWrap}
          onSave={(v) => queueEdit(log, { symptom: v })}
        />

        <EditableCell
          value={log.action_detail || ''}
          type="textarea"
          clamp
          disabled={locked}
          className={styles.tdWrap}
          onSave={(v) => queueEdit(log, { action_detail: v })}
        />

        <td
          className={`${styles.td} ${styles.tdClamp} ${!locked ? styles.tdEditable : styles.tdReadonly} ${styles.tdWrap}`}
          onClick={() => {
            if (locked || saving) return
            void openPartsEdit(log)
          }}
          title={
            locked
              ? undefined
              : dirty || dummy
                ? '표에 입력한 내용을 이 일지에 저장한 뒤 교체/배송을 엽니다'
                : '클릭하여 토너·드럼·부품 선택'
          }
        >
          <div
            className={styles.clampInner}
            title={
              log.parts_usage && log.parts_usage.length > 0
                ? Array.from(new Set(log.parts_usage.map((p) => String(p.consumable?.model_name || "").trim()).filter(Boolean))).join(", ")
                : undefined
            }
          >
            {partsSummary(log) || <span className={styles.emptyCell}>-</span>}
          </div>
        </td>

        <EditableCell
          value={log.manager_id || ''}
          type="select"
          options={employeeOptions}
          disabled={locked}
          className={styles.tdCenter}
          display={log.manager?.name || <span className={styles.emptyCell}>-</span>}
          onSave={(v) => queueEdit(log, { manager_id: v || null })}
        />

        <EditableCell
          value={log.spare_stock || ''}
          type="text"
          clamp
          disabled={locked}
          className={styles.tdWrap}
          display={(() => {
            const own = String(log.spare_stock || '').trim()
            const carried = String(log.latest_spare_stock || '').trim()
            if (!own && !carried) return <span className={styles.emptyCell}>-</span>
            const value = compactConsumableText(own || carried)
            const at = own
              ? (log.spare_stock_at || log.visit_date || '-')
              : (log.latest_spare_stock_at || '-')
            return (
              <span className={own ? undefined : styles.spareCarried} title={own ? undefined : '이전에 기록한 재고'}>
                {value}
                <span className={styles.spareDate}> ({at})</span>
              </span>
            )
          })()}
          onSave={(v) => queueEdit(log, { spare_stock: v })}
        />

        <td className={`${styles.td} ${styles.tdCenter}`}>
          {dummy ? (
            <span className={styles.emptyCell}>-</span>
          ) : (
            <button
              type="button"
              className={hasImages ? styles.photoBtnHas : styles.photoBtn}
              title={hasImages ? `사진 ${imageCount}장 — 클릭하여 보기` : '사진 없음 — 클릭 후 추가 안내'}
              onClick={() => setGalleryLog(log)}
            >
              {hasImages ? (
                <>
                  <svg className={styles.photoSvg} width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
                    <circle cx="9" cy="10" r="1.5" fill="currentColor" />
                    <path d="M5 17l4.5-4.5L13 16l2.5-2.5L19 17" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  </svg>
                  <span className={styles.photoCount}>{imageCount}</span>
                </>
              ) : (
                <span className={styles.photoEmpty}>없음</span>
              )}
            </button>
          )}
        </td>

        <EditableCell
          value={log.memo || ''}
          type="textarea"
          disabled={locked}
          className={styles.tdWrap}
          onSave={(v) => queueEdit(log, { memo: v })}
        />
      </tr>
    )
  }

  /** 모바일(≤768px)용 카드 한 장. 데스크톱 표와 같은 데이터를 세로로 보여준다. */
  const renderLogCard = (
    log: ServiceLog,
    opts: {
      groupKey: string
      historyCount: number
      expanded: boolean
      isHistory: boolean
      isExtra?: boolean
    }
  ) => {
    const dummy = isDummyId(log.id)
    const extra = isExtraRowId(log.id)
    const dirty = Boolean(pending[log.id])
    const hasImages = Array.isArray(log.images) && log.images.length > 0
    const imageCount = hasImages ? log.images!.length : 0
    const canExpand = !opts.isHistory && opts.historyCount > 0
    const parts = partsSummary(log)
    const stock = spareStockOf(log)
    const machine = log.inventory
      ? `${log.inventory.model_name}${log.inventory.serial_number ? ` (${log.inventory.serial_number})` : ''}`
      : log.machine_model || ''
    const meta = [log.visit_date || '날짜 없음', log.service_type, log.manager?.name]
      .filter(Boolean)
      .join(' · ')

    return (
      <div
        key={`card-${log.id}`}
        className={`${styles.card} ${opts.isHistory ? styles.cardHistory : ''} ${dirty ? styles.cardDirty : ''}`}
      >
        <button
          type="button"
          className={styles.cardMain}
          onClick={() => openLogEditor(log)}
          disabled={locked}
          title={locked ? undefined : '탭하면 전체 내용'}
        >
          <span className={styles.cardTop}>
            <span className={styles.cardClient}>
              {log.client?.is_deleted ? <span className={styles.clientWarn}>!</span> : null}
              {clientLabel(log)}
              {log.inventory?.department ? `(${log.inventory.department})` : ''}
            </span>
            <span className={`${styles.badge} ${
              log.status === '완료' ? styles.statusCompleted :
              log.status === '보류' ? styles.statusHold :
              log.status === '미방문' ? styles.statusUnvisited : styles.statusReceived
            }`}>
              {log.status}
            </span>
          </span>
          <span className={styles.cardMeta}>{meta}</span>
          {machine ? <span className={styles.cardMachine}>{machine}</span> : null}
          {/* 일지 내용과 그날 적은 현재 재고는 형광 표시 (DESIGN_SYSTEM.md 2.3) */}
          {log.symptom ? (
            <span className={styles.cardLine}>
              <span className={styles.markNote}>{log.symptom}</span>
            </span>
          ) : null}
          {log.action_detail ? (
            <span className={`${styles.cardLine} ${styles.cardAction}`}>
              <span className={styles.markNote}>{log.action_detail}</span>
            </span>
          ) : null}
          {stock ? (
            <span className={`${styles.cardStock} ${stock.own ? '' : styles.spareCarried}`}>
              <span className={styles.cardStockLabel}>현재 재고</span>
              {stock.own ? <span className={styles.markStock}>{stock.value}</span> : stock.value}
              <span className={styles.cardStockLabel}>({stock.at})</span>
            </span>
          ) : null}
          {parts ? (
            <span className={styles.cardParts}>
              <Package size="1em" strokeWidth={1.5} aria-hidden /> {parts}
            </span>
          ) : null}
          {dirty ? <span className={styles.cardDirtyTag}>미저장</span> : null}
        </button>

        <div className={styles.cardSide}>
          {extra ? (
            <button
              type="button"
              className={styles.cardIconBtn}
              aria-label="추가한 빈 줄 치우기"
              onClick={() => removeExtraRow(log.id)}
            >
              <X size="1em" strokeWidth={1.5} aria-hidden />
            </button>
          ) : deleteMode && !dummy ? (
            <button
              type="button"
              className={`${styles.cardIconBtn} ${styles.cardDeleteBtn}`}
              aria-label="삭제"
              disabled={locked}
              onClick={() => handleDelete(log.id)}
            >
              <X size="1em" strokeWidth={1.5} aria-hidden />
            </button>
          ) : null}
          {!dummy ? (
            <button
              type="button"
              className={styles.cardIconBtn}
              aria-label={hasImages ? `사진 ${imageCount}장 보기` : '사진 없음'}
              onClick={() => setGalleryLog(log)}
            >
              <ImageIcon size="1em" strokeWidth={1.5} aria-hidden />
              {hasImages ? <span className={styles.cardPhotoCount}>{imageCount}</span> : null}
            </button>
          ) : null}
          {canExpand ? (
            <button
              type="button"
              className={styles.visitCountBtn}
              aria-label={`이번 기간 방문 ${opts.historyCount + 1}회`}
              aria-expanded={opts.expanded}
              onClick={() => toggleExpand(opts.groupKey)}
            >
              {opts.historyCount + 1}
            </button>
          ) : null}
          {!opts.isHistory && !opts.isExtra && !locked && log.client_id ? (
            <button
              type="button"
              className={styles.cardIconBtn}
              aria-label="방문 한 건 더 입력"
              onClick={() => addExtraRow(log)}
            >
              <Plus size="1em" strokeWidth={1.5} aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className={styles.container}>
      {schemaWarning ? (
        <div
          style={{
            marginBottom: 10,
            padding: '10px 12px',
            borderRadius: 8,
            border: '1px solid #fcd34d',
            background: '#fffbeb',
            color: '#92400e',
            fontSize: '0.82rem',
            lineHeight: 1.45,
            whiteSpace: 'pre-wrap',
          }}
        >
          <strong>DB 설정 필요</strong>
          {'\n'}
          {schemaWarning}
        </div>
      ) : null}
      {/* 모바일(768px 이하) 헤더: 2줄 */}
      <div className={styles.mobileBar}>
        <div className={styles.mobileRow}>
          <h2 className={styles.mobileTitle}>{meta.title}</h2>
          {dirtyCount > 0 ? <span className={styles.dirtyBadge}>미저장 {dirtyCount}</span> : null}
          <button
            type="button"
            className={styles.mobileIconBtn}
            aria-label="찾기"
            aria-expanded={mobileSearchOpen}
            onClick={() => setMobileSearchOpen((v) => !v)}
          >
            <Search size="1em" strokeWidth={1.5} aria-hidden />
          </button>
          <button
            type="button"
            className={styles.mobileIconBtn}
            aria-label="메뉴"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            <MoreVertical size="1em" strokeWidth={1.5} aria-hidden />
          </button>
        </div>

        {mobileSearchOpen ? (
          <input
            className={styles.mobileSearch}
            type="search"
            autoFocus
            placeholder="찾기 (거래처, 증상, S/N, 담당자…)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        ) : null}

        {mobileMenuOpen ? (
          <div className={styles.mobileMenu}>
            <button type="button" className={styles.mobileMenuItem} onClick={() => { toggleLock(); setMobileMenuOpen(false) }}>
              {locked ? '잠금 해제' : '잠금'}
            </button>
            <button
              type="button"
              className={styles.mobileMenuItem}
              disabled={locked}
              onClick={() => { setSelectedLog(null); setIsModalOpen(true); setMobileMenuOpen(false) }}
            >
              {meta.writeLabel.replace('+ ', '')}
            </button>
            {logKind === 'service' ? (
              <button type="button" className={styles.mobileMenuItem} onClick={() => { setExcelOpen(true); setMobileMenuOpen(false) }}>
                엑셀
              </button>
            ) : null}
            <button
              type="button"
              className={`${styles.mobileMenuItem} ${styles.mobileMenuDanger}`}
              disabled={locked}
              onClick={() => { setDeleteMode((v) => !v); setMobileMenuOpen(false) }}
            >
              {deleteMode ? '삭제 취소' : '삭제'}
            </button>
            <button type="button" className={styles.mobileMenuItem} onClick={() => { setGuideOpen(true); setMobileMenuOpen(false) }}>
              사용 안내
            </button>
          </div>
        ) : null}

        <div className={styles.mobileRow}>
          <button type="button" className={styles.periodPickBtn} onClick={() => setPeriodSheetOpen(true)}>
            <span>{periodLabel}</span>
            <ChevronDown size="1em" strokeWidth={1.5} aria-hidden />
          </button>
          <button
            type="button"
            className={styles.countBtn}
            aria-expanded={statsOpen}
            onClick={() => setStatsOpen((v) => !v)}
          >
            <span>{summaryStats.rowCount}건</span>
            <ChevronDown size="1em" strokeWidth={1.5} aria-hidden />
          </button>
        </div>

        {statsOpen ? (
          <div className={styles.mobileStats}>
            <button
              type="button"
              className={`${styles.statBtn} ${visitPin === 'none' ? styles.statBtnActive : ''}`}
              onClick={() => { setVisitPin('none'); setClientSort('asc') }}
            >
              거래처 <strong>{summaryStats.clientCount}</strong>
            </button>
            <span className={styles.statItem}>기계 <strong>{summaryStats.machineCount}</strong></span>
            <button
              type="button"
              className={`${styles.statBtn} ${visitPin === 'visited' ? styles.statBtnActive : ''}`}
              onClick={() => setVisitPin((v) => (v === 'visited' ? 'none' : 'visited'))}
            >
              방문 완료 <strong>{summaryStats.monthVisited}</strong>
            </button>
            <button
              type="button"
              className={`${styles.statBtn} ${styles.statWarnBtn} ${visitPin === 'unvisited' ? styles.statBtnActiveWarn : ''}`}
              onClick={() => setVisitPin((v) => (v === 'unvisited' ? 'none' : 'unvisited'))}
            >
              미방문 <strong>{summaryStats.monthUnvisited}</strong>
            </button>
          </div>
        ) : null}
      </div>

      <div className={styles.headerSection}>
        <div className={styles.headerLeft}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h2 className={styles.title} style={{ margin: 0 }}>{meta.title}</h2>
            <Button variant="ghost" size="sm" iconOnly aria-label="사용 안내" title="사용 안내" onClick={() => setGuideOpen(true)}>
              <Info size="1em" strokeWidth={1.5} aria-hidden />
            </Button>
          </div>
          <p className={styles.hint}>
            {orgLabel ? <>현재 회사: <strong>{orgLabel}</strong> · </> : null}
            {locked
              ? '잠금 중 — 조회만 가능합니다.'
              : '셀을 클릭해 수정한 뒤 [저장]을 누르세요. 헤더 오른쪽 세로바를 드래그하면 열 너비를 조절할 수 있습니다.'}
          </p>
          <div className={styles.toolbar}>
            <PanelRefreshButton
              onRefresh={async () => {
                await fetchLogs()
              }}
            />
            <input
              className={styles.searchInput}
              type="search"
              placeholder="찾기 (거래처, 증상, S/N, 담당자…)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <span className={`${styles.hint} ${styles.searchResult}`}>
                <Button variant="secondary" size="sm"
                  type="button"
                  onClick={() => setQuery('')}>
                  초기화
                </Button>
                {sortedLogs.length}건 표시
              </span>
            )}
            {dirtyCount > 0 && !locked && (
              <span className={styles.dirtyBadge}>미저장 {dirtyCount}건</span>
            )}
          </div>
        </div>

        <div className={styles.headerActions}>
          <Button
            variant="outline"
            size="sm"
            onClick={toggleLock}
          >
            {locked ? '잠금 해제' : '잠금'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { setSelectedLog(null); setIsModalOpen(true) }}
            disabled={locked}
          >
            {meta.writeLabel}
          </Button>
          {logKind === 'service' ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setExcelOpen(true)}
          >
            엑셀
          </Button>
          ) : null}
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              if (locked) return toast.error('잠금 상태입니다.')
              setDeleteMode((v) => !v)
            }}
            disabled={locked}
          >
            {deleteMode ? '삭제 취소' : '삭제'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSaveAll}
            disabled={locked || saving || dirtyCount === 0}
          >
            {saving ? '저장 중…' : '저장'}
          </Button>
        </div>
      </div>

      <div className={styles.filterStatsRow}>
        <div className={styles.periodBar}>
          <span className={styles.periodLabel}>기간</span>
          <div className={styles.periodYear}>
            <button
              type="button"
              className={styles.periodYearBtn}
              title="이전 해"
              onClick={() => {
                setPeriodYear((y) => y - 1)
                if (periodPreset === 'all') setPeriodPreset('month')
              }}
            >
              ‹
            </button>
            <span className={styles.periodYearLabel}>{periodYear}년</span>
            <button
              type="button"
              className={styles.periodYearBtn}
              title="다음 해"
              onClick={() => {
                setPeriodYear((y) => y + 1)
                if (periodPreset === 'all') setPeriodPreset('month')
              }}
            >
              ›
            </button>
          </div>
          <div className={styles.periodBtns}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <button
                key={m}
                type="button"
                className={`${styles.periodBtn} ${periodPreset === 'month' && periodMonth === m ? styles.periodBtnActive : ''}`}
                onClick={() => {
                  setPeriodPreset('month')
                  setPeriodMonth(m)
                }}
              >
                {m}월
              </button>
            ))}
            <button
              type="button"
              className={`${styles.periodBtn} ${periodPreset === 'all' ? styles.periodBtnActive : ''}`}
              onClick={() => setPeriodPreset('all')}
            >
              전체
            </button>
            <button
              type="button"
              className={`${styles.periodBtn} ${periodPreset === 'custom' ? styles.periodBtnActive : ''}`}
              onClick={() => setPeriodPreset('custom')}
            >
              기간지정
            </button>
          </div>
          {periodPreset === 'custom' && (
            <div className={styles.periodCustom}>
              <input
                type="date"
                className={styles.periodDate}
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
              />
              <span className={styles.periodTilde}>~</span>
              <input
                type="date"
                className={styles.periodDate}
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className={styles.statsBar}>
          <button
            type="button"
            className={`${styles.statBtn} ${visitPin === 'none' ? styles.statBtnActive : ''}`}
            title="클릭: 거래처끼리 묶인 기본 정렬로"
            onClick={() => {
              setVisitPin('none')
              setClientSort('asc')
            }}
          >
            거래처 <strong>{summaryStats.clientCount}</strong>
          </button>
          <span className={styles.statDivider} />
          <span className={styles.statItem}>
            기계 <strong>{summaryStats.machineCount}</strong>
          </span>
          <span className={styles.statDivider} />
          <button
            type="button"
            className={`${styles.statBtn} ${visitPin === 'visited' ? styles.statBtnActive : ''}`}
            title="클릭: 이번 달 방문 완료한 건을 위로"
            onClick={() => setVisitPin((v) => (v === 'visited' ? 'none' : 'visited'))}
          >
            이번 달 방문 완료 <strong>{summaryStats.monthVisited}</strong>
          </button>
          <span className={styles.statDivider} />
          <button
            type="button"
            className={`${styles.statBtn} ${styles.statWarnBtn} ${visitPin === 'unvisited' ? styles.statBtnActiveWarn : ''}`}
            title="클릭: 이번 달 미방문(완료 이외)을 위로"
            onClick={() => setVisitPin((v) => (v === 'unvisited' ? 'none' : 'unvisited'))}
          >
            이번 달 미방문 <strong>{summaryStats.monthUnvisited}</strong>
          </button>
          <span className={styles.statDivider} />
          <span className={styles.statItem}>
            표시 행 <strong>{summaryStats.rowCount}</strong>
          </span>
        </div>
      </div>

      <div className={styles.sortBar}>
        <span className={styles.sortBarLabel}>정렬</span>
        {SORT_CHIPS.map((c) => {
          const active = sortBy === c.key
          return (
            <button
              key={c.key}
              type="button"
              className={`${styles.sortChip} ${active ? styles.sortChipActive : ''}`}
              aria-pressed={active}
              onClick={() => cycleSort(c.key)}
            >
              {c.label}{active ? (sortDirOf(c.key) === 'asc' ? ' ↑' : ' ↓') : ''}
            </button>
          )
        })}
      </div>

      <div className={`${styles.cardList} ${locked ? styles.cardListLocked : ''}`}>
        {loading ? (
          <div className={styles.emptyResult}>로딩 중...</div>
        ) : displayRowGroups.length === 0 ? (
          <div className={styles.emptyResult}>
            {query || periodPreset !== 'all'
              ? '조건에 맞는 기록이 없습니다. 위에서 「전체」 기간을 눌러 보세요.'
              : '이 회사(조직)에는 아직 일지가 없습니다.'}
          </div>
        ) : (
          displayRowGroups.flatMap((group) => {
            const expanded = Boolean(expandedKeys[group.key])
            const cards = [
              renderLogCard(group.primary, {
                groupKey: group.key,
                historyCount: group.history.length,
                expanded,
                isHistory: false,
              }),
            ]
            group.extras.forEach((ex) => {
              cards.push(
                renderLogCard(ex, {
                  groupKey: group.key,
                  historyCount: 0,
                  expanded,
                  isHistory: false,
                  isExtra: true,
                })
              )
            })
            if (expanded) {
              group.history.forEach((h) => {
                cards.push(
                  renderLogCard(h, {
                    groupKey: group.key,
                    historyCount: 0,
                    expanded: true,
                    isHistory: true,
                  })
                )
              })
            }
            return cards
          })
        )}
      </div>

      <div className={`${styles.tableContainer} ${locked ? styles.tableContainerLocked : ''}`}>
        <table className={styles.table} style={{ minWidth: Math.max(tableMinWidth, 100), width: '100%' }}>
          <colgroup>
            {COL_KEYS.map((key) => (
              <col key={key} style={{ width: colWidths[key] }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <ResizableTh className={styles.th} width={colWidths.no} minWidth={32} onResize={(w) => setColWidth('no', w)}>No</ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.status} minWidth={48} onResize={(w) => setColWidth('status', w)}>
                <button
                  type="button"
                  className={styles.sortThBtn}
                  onClick={() => {
                    if (sortBy === 'status') {
                      setStatusSort((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                    } else {
                      setSortBy('status')
                      setStatusSort('asc')
                    }
                  }}
                  title="상태별로 묶어서 정렬"
                >
                  상태{sortBy === 'status' ? (statusSort === 'asc' ? ' ↑' : ' ↓') : ''}
                </button>
              </ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.visit} minWidth={72} onResize={(w) => setColWidth('visit', w)}>
                <button
                  type="button"
                  className={styles.sortThBtn}
                  onClick={() => cycleSort('visit')}
                  title="방문일자로 정렬"
                >
                  방문일자{sortBy === 'visit' ? (visitSort === 'asc' ? ' ↑' : ' ↓') : ''}
                </button>
              </ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.type} minWidth={52} onResize={(w) => setColWidth('type', w)}>구분</ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.client} minWidth={72} onResize={(w) => setColWidth('client', w)}>
                <button
                  type="button"
                  className={styles.sortThBtn}
                  onClick={() => {
                    if (sortBy === 'client') {
                      setClientSort((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                    } else {
                      setSortBy('client')
                    }
                  }}
                  title="거래처명으로 묶어서 정렬"
                >
                  거래처명{sortBy === 'client' ? (clientSort === 'asc' ? ' ↑' : ' ↓') : ''}
                </button>
              </ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.machine} minWidth={80} onResize={(w) => setColWidth('machine', w)}>기기정보</ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.symptom} minWidth={80} onResize={(w) => setColWidth('symptom', w)}>증상/요청</ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.action} minWidth={80} onResize={(w) => setColWidth('action', w)}>조치내용</ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.parts} minWidth={72} onResize={(w) => setColWidth('parts', w)}>교체/배송</ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.manager} minWidth={52} onResize={(w) => setColWidth('manager', w)}>담당자</ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.stock} minWidth={72} onResize={(w) => setColWidth('stock', w)}>현재 재고</ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.photos} minWidth={48} onResize={(w) => setColWidth('photos', w)}>사진</ResizableTh>
              <ResizableTh className={styles.th} width={colWidths.memo} minWidth={72} onResize={(w) => setColWidth('memo', w)}>메모</ResizableTh>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={13} className={styles.td}>
                  <div className={styles.emptyResult}>로딩 중...</div>
                </td>
              </tr>
            ) : displayRowGroups.length === 0 ? (
              <tr>
                <td colSpan={13} className={styles.td}>
                  <div className={styles.emptyResult}>
                    {query || periodPreset !== 'all'
                      ? '조건에 맞는 기록이 없습니다. 상단에서 「전체」 기간을 눌러 보세요.'
                      : (
                        <>
                          이 회사(조직)에는 아직 일지가 없습니다.
                          <br />
                          새 회원가입(새 회사 만들기)으로 들어오면 데이터가 비어 보입니다.
                          예전에 쓰던 내용이 필요하면 <strong>예전 계정으로 다시 로그인</strong>하세요.
                        </>
                      )}
                  </div>
                </td>
              </tr>
            ) : (
              displayRowGroups.flatMap((group, index) => {
                const expanded = Boolean(expandedKeys[group.key])
                const rows = [
                  renderLogRow(group.primary, index + 1, {
                    groupKey: group.key,
                    historyCount: group.history.length,
                    expanded,
                    isHistory: false,
                  }),
                ]
                group.extras.forEach((ex, xi) => {
                  rows.push(
                    renderLogRow(ex, `${index + 1}+${xi + 1}`, {
                      groupKey: group.key,
                      historyCount: 0,
                      expanded,
                      isHistory: false,
                      isExtra: true,
                    })
                  )
                })
                if (expanded) {
                  group.history.forEach((h, hi) => {
                    rows.push(
                      renderLogRow(h, `${index + 1}-${hi + 1}`, {
                        groupKey: group.key,
                        historyCount: 0,
                        expanded: true,
                        isHistory: true,
                      })
                    )
                  })
                }
                return rows
              })
            )}
          </tbody>
        </table>
      </div>

      {dirtyCount > 0 && !locked ? (
        <div className={styles.mobileSaveBar}>
          <Button variant="primary" onClick={handleSaveAll} disabled={saving}>
            {saving ? '저장 중…' : `저장 ${dirtyCount}건`}
          </Button>
        </div>
      ) : null}

      <Modal
        open={periodSheetOpen}
        onClose={() => setPeriodSheetOpen(false)}
        title="기간 선택"
        size="sm"
      >
        <div className={styles.sheetYear}>
          <button type="button" className={styles.periodYearBtn} aria-label="이전 해" onClick={() => setPeriodYear((y) => y - 1)}>‹</button>
          <span className={styles.periodYearLabel}>{periodYear}년</span>
          <button type="button" className={styles.periodYearBtn} aria-label="다음 해" onClick={() => setPeriodYear((y) => y + 1)}>›</button>
        </div>
        <div className={styles.sheetMonths}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <button
              key={m}
              type="button"
              className={`${styles.periodBtn} ${periodPreset === 'month' && periodMonth === m ? styles.periodBtnActive : ''}`}
              onClick={() => { setPeriodPreset('month'); setPeriodMonth(m); setPeriodSheetOpen(false) }}
            >
              {m}월
            </button>
          ))}
        </div>
        <div className={styles.sheetRow}>
          <button
            type="button"
            className={`${styles.periodBtn} ${periodPreset === 'all' ? styles.periodBtnActive : ''}`}
            onClick={() => { setPeriodPreset('all'); setPeriodSheetOpen(false) }}
          >
            전체
          </button>
          <button
            type="button"
            className={`${styles.periodBtn} ${periodPreset === 'custom' ? styles.periodBtnActive : ''}`}
            onClick={() => setPeriodPreset('custom')}
          >
            기간지정
          </button>
        </div>
        {periodPreset === 'custom' ? (
          <div className={styles.sheetRow}>
            <input type="date" className={styles.periodDate} value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
            <span className={styles.periodTilde}>~</span>
            <input type="date" className={styles.periodDate} value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
          </div>
        ) : null}
      </Modal>

      {logKind === 'service' ? (
      <ServiceExcelModal
        isOpen={excelOpen}
        onClose={() => setExcelOpen(false)}
        logs={logs}
        onImported={() => {
          fetchLogs()
        }}
      />
      ) : null}

      <ServiceForm
        isOpen={isModalOpen}
        onClose={handleClose}
        onSuccess={fetchLogs}
        editData={selectedLog}
        logKind={logKind}
      />

      <PartsEditModal
        isOpen={Boolean(partsModalLog)}
        log={partsModalLog}
        locked={locked}
        onClose={() => setPartsModalLog(null)}
        onSuccess={() => {
          // 다른 행의 표 입력(pending)은 유지
          void fetchLogs({ clearPending: false })
        }}
      />

      {galleryLog && (
        <ServiceImageGallery
          logId={galleryLog.id}
          clientName={clientLabel(galleryLog)}
          locked={locked}
          onClose={() => {
            setGalleryLog(null)
            fetchLogs()
          }}
          onEditLog={() => {
            const log = galleryLog
            setGalleryLog(null)
            openLogEditor(log)
          }}
        />
      )}

      <ServiceLogGuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  )
}
