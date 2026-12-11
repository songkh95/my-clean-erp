'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, MapPin, Search } from 'lucide-react'
import Button from '@/components/ui/Button'
import InputField from '@/components/ui/Input'
import { toast } from '@/components/ui/Toast'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import PartsUsagePicker, { type UsedPartRow } from '@/components/service/PartsUsagePicker'
import ServiceImages, { uploadPendingServiceImages, type LocalFile } from '@/components/service/ServiceImages'
import {
  createServiceLogAction,
  getClientMachinesAction,
  getConsumablesAction,
} from '@/app/actions/service'
import { getMobileLogBootstrapAction, type MobileLogClient } from '@/app/actions/mobileLog'
import { useAppSettings } from '@/hooks/useAppSettings'
import { loadAppSettings } from '@/utils/appSettings'
import { collectKnownMachineModels, resolveMachineModel } from '@/utils/machineModelResolve'
import styles from './MobileServiceLog.module.css'

type Step = 'client' | 'machine' | 'form' | 'done'

type Consumable = Awaited<ReturnType<typeof getConsumablesAction>>[number]

export type MobileLogMachine = {
  id: string
  model_name: string
  serial_number?: string | null
  department?: string | null
}

type Machine = MobileLogMachine

type Props = {
  /** 머리 제목 (기본: 현장 일지) */
  title?: string
  /** 머리 오른쪽 동작 (QR 화면의 메뉴 등) */
  headerAction?: ReactNode
  /** 머리 아래에 끼워 넣을 내용 (QR 기계 정보 등) */
  topSlot?: ReactNode
  /** 주면 기기를 골랐을 때 일지 대신 이 함수를 부른다 (QR 연결). 「기기 지정 안 함」은 숨긴다 */
  onPickMachine?: (client: MobileLogClient, machine: Machine) => void
  /** 이 거래처·기기가 미리 선택된 일지 작성 화면으로 시작 (연결된 QR) */
  preset?: { clientId: string; machineId: string }
}

type GeoState =
  | { status: 'pending' }
  | { status: 'ok'; lat: number; lng: number }
  | { status: 'off'; reason: string }

const NEARBY_LIMIT = 5
const SEARCH_LIMIT = 30

/** 폰의 현지 날짜 (toISOString 은 UTC 라 오전 9시 전에는 전날이 됨) */
function localToday() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function norm(s: string) {
  return s.toLowerCase().replace(/[\s\-()]/g, '')
}

function digits(s: string) {
  return s.replace(/\D/g, '')
}

/** 두 좌표 사이 거리 (미터) */
function distanceM(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000
  const rad = (x: number) => (x * Math.PI) / 180
  const dLat = rad(bLat - aLat)
  const dLng = rad(bLng - aLng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

function formatDistance(m: number) {
  if (m < 1000) return `${Math.round(m / 10) * 10}m`
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)}km`
}

function emptyForm(defaultStatus: string, defaultServiceType: string, managerId: string) {
  return {
    visit_date: localToday(),
    service_type: defaultServiceType,
    status: defaultStatus,
    manager_id: managerId,
    symptom: '',
    action_detail: '',
    meter_bw: '',
    meter_col: '',
    spare_stock: '',
  }
}

export default function MobileServiceLog({ title = '현장 일지', headerAction, topSlot, onPickMachine, preset }: Props = {}) {
  const { settings } = useAppSettings()
  const confirm = useConfirm()
  const serviceTypes =
    settings.service.serviceTypes.length > 0 ? settings.service.serviceTypes : ['A/S', '정기점검', '설치', '철수', '배송']

  const [booting, setBooting] = useState(true)
  const [bootError, setBootError] = useState('')
  const [clients, setClients] = useState<MobileLogClient[]>([])
  const [recentIds, setRecentIds] = useState<string[]>([])
  const [employees, setEmployees] = useState<{ id: string; name: string }[]>([])
  const [myId, setMyId] = useState('')
  const [consumables, setConsumables] = useState<Consumable[]>([])
  const [geo, setGeo] = useState<GeoState>({ status: 'pending' })

  const [step, setStep] = useState<Step>('client')
  const [query, setQuery] = useState('')
  const [client, setClient] = useState<MobileLogClient | null>(null)
  const [machines, setMachines] = useState<Machine[]>([])
  const [machinesLoading, setMachinesLoading] = useState(false)
  const [machine, setMachine] = useState<Machine | null>(null)

  const [form, setForm] = useState(() =>
    emptyForm(settings.service.defaultStatus, settings.service.defaultServiceType, '')
  )
  const [moreOpen, setMoreOpen] = useState(false)
  const [usedParts, setUsedParts] = useState<UsedPartRow[]>([])
  const [pendingImages, setPendingImages] = useState<LocalFile[]>([])
  const [saving, setSaving] = useState(false)
  const [savedMessage, setSavedMessage] = useState('')
  const submittingRef = useRef(false)
  // 첫 화면을 정할 때 한 번만 쓰는 값
  const presetRef = useRef(preset)

  // 첫 데이터
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [boot, cons] = await Promise.all([getMobileLogBootstrapAction(), getConsumablesAction()])
      if (cancelled) return
      if (!boot.ok) {
        setBootError(boot.message)
      } else {
        setClients(boot.clients)
        setRecentIds(boot.recentClientIds)
        setEmployees(boot.employees)
        setMyId(boot.myId)
        // 저장된 설정(기본 상태·구분)은 브라우저에서만 읽을 수 있어 여기서 반영한다
        const s = loadAppSettings().service
        setForm((f) => ({
          ...f,
          status: s.defaultStatus || f.status,
          service_type: s.defaultServiceType || f.service_type,
          manager_id: f.manager_id || boot.myId,
        }))
        // 연결된 QR: 그 거래처·기기를 고른 상태로 바로 일지 작성
        const preset = presetRef.current
        const presetClient = preset ? boot.clients.find((c) => c.id === preset.clientId) : undefined
        if (preset && presetClient) {
          const list = ((await getClientMachinesAction(presetClient.id, preset.machineId)) || []) as Machine[]
          if (cancelled) return
          setClient(presetClient)
          setMachines(list)
          setMachine(list.find((m) => m.id === preset.machineId) ?? null)
          setStep('form')
        }
      }
      setConsumables(cons || [])
      setBooting(false)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  // 폰 위치 (거부해도 나머지 기능은 그대로)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeo({ status: 'off', reason: '이 브라우저는 위치를 지원하지 않습니다.' })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setGeo({ status: 'ok', lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) =>
        setGeo({
          status: 'off',
          reason:
            err.code === err.PERMISSION_DENIED
              ? '위치 권한이 없어 근처 거래처를 표시하지 않습니다.'
              : '현재 위치를 확인하지 못했습니다.',
        }),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 }
    )
  }, [])

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])

  const nearby = useMemo(() => {
    if (geo.status !== 'ok') return []
    return clients
      .filter((c) => c.lat !== null && c.lng !== null)
      .map((c) => ({ client: c, dist: distanceM(geo.lat, geo.lng, c.lat as number, c.lng as number) }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, NEARBY_LIMIT)
  }, [clients, geo])

  const recent = useMemo(
    () => recentIds.map((id) => clientById.get(id)).filter(Boolean) as MobileLogClient[],
    [recentIds, clientById]
  )

  /** 검색 결과. 시리얼로 맞으면 그 시리얼을 함께 돌려줘서 기기 단계를 건너뛴다 */
  const results = useMemo(() => {
    const q = norm(query.trim())
    if (!q) return []
    const qDigits = digits(query)
    const out: { client: MobileLogClient; serial?: string }[] = []
    for (const c of clients) {
      const serial = c.serials.find((s) => norm(s).includes(q))
      const hit =
        norm(c.name).includes(q) ||
        norm(c.address).includes(q) ||
        (qDigits.length >= 3 && digits(c.phone).includes(qDigits)) ||
        Boolean(serial)
      if (hit) out.push({ client: c, serial: serial && !norm(c.name).includes(q) ? serial : undefined })
      if (out.length >= SEARCH_LIMIT) break
    }
    return out
  }, [clients, query])

  const machineModel = useMemo(() => {
    const known = collectKnownMachineModels({
      inventoryModels: machines.map((m) => m.model_name),
      consumables,
    })
    return resolveMachineModel(machine?.model_name || '', known)
  }, [machine?.model_name, machines, consumables])

  const resetForm = () => {
    setForm(emptyForm(settings.service.defaultStatus, settings.service.defaultServiceType, myId))
    setUsedParts([])
    setPendingImages([])
    setMoreOpen(false)
  }

  const pickClient = async (c: MobileLogClient, serial?: string) => {
    setClient(c)
    setMachine(null)
    setMachinesLoading(true)
    setStep('machine')
    const list = ((await getClientMachinesAction(c.id)) || []) as Machine[]
    setMachines(list)
    setMachinesLoading(false)

    const bySerial = serial ? list.find((m) => String(m.serial_number || '') === serial) : undefined
    if (bySerial) return pickMachine(bySerial, c)
    if (list.length === 1) return pickMachine(list[0], c)
    // QR 연결은 기기가 있어야 하므로 기기 단계에 머문다
    if (list.length === 0 && !onPickMachine) return pickMachine(null)
  }

  const pickMachine = (m: Machine | null, forClient: MobileLogClient | null = client) => {
    if (onPickMachine) {
      if (m && forClient) onPickMachine(forClient, m)
      return
    }
    setMachine(m)
    setStep('form')
    window.scrollTo(0, 0)
  }

  const goBack = () => {
    if (step === 'form') {
      // 기기가 1대 이하라 자동으로 넘어온 경우는 거래처 선택으로 바로 돌아간다
      setStep(machines.length > 1 ? 'machine' : 'client')
    } else if (step === 'machine') {
      setStep('client')
    }
    window.scrollTo(0, 0)
  }

  const validateParts = async (): Promise<boolean> => {
    const filled = usedParts.filter((p) => p.consumable_id && Number(p.quantity) !== 0)
    if (filled.some((p) => !Number.isInteger(Number(p.quantity)))) {
      toast.error('소모품 수량은 정수여야 합니다.')
      return false
    }
    if (form.status !== '완료') {
      if (filled.some((p) => Number(p.quantity) < 0)) {
        toast.error('회수(마이너스) 수량은 상태가 「완료」일 때만 저장할 수 있습니다.')
        return false
      }
      return true
    }
    const needed = new Map<string, number>()
    for (const p of filled) needed.set(p.consumable_id, (needed.get(p.consumable_id) || 0) + Number(p.quantity))
    const shortages: string[] = []
    for (const [id, qty] of needed) {
      if (qty <= 0) continue
      const item = consumables.find((c) => c.id === id)
      const available = Number(item?.current_stock) || 0
      if (qty > available) shortages.push(`${item?.model_name || id}: 재고 ${available}, 부족 ${qty - available}개`)
    }
    if (shortages.length === 0) return true
    return confirm({
      title: '재고가 부족한 항목이 있습니다',
      description: (
        <>
          {shortages.map((s) => (
            <div key={s}>{s}</div>
          ))}
          <div>가용분은 바로 차감하고, 부족분은 미입고로 저장합니다.</div>
        </>
      ),
      confirmLabel: '계속 저장',
    })
  }

  const handleSave = async () => {
    if (submittingRef.current || !client) return
    if (!form.manager_id) {
      toast.error('담당자를 선택해 주세요.')
      return
    }
    if (!(await validateParts())) return

    submittingRef.current = true
    setSaving(true)
    try {
      const parts = usedParts
        .filter((p) => p.consumable_id && Number(p.quantity) !== 0)
        .map((p) => ({ consumable_id: p.consumable_id, quantity: Number(p.quantity) }))

      const spare = form.spare_stock.trim()
      const payload = {
        log_kind: 'service',
        client_id: client.id,
        client_name: client.name,
        inventory_id: machine?.id || '',
        machine_model: machineModel || machine?.model_name || '',
        status: form.status,
        service_type: form.service_type,
        visit_date: form.visit_date,
        symptom: form.symptom,
        action_detail: form.action_detail,
        memo: '',
        meter_bw: Number(digits(form.meter_bw)) || 0,
        meter_col: Number(digits(form.meter_col)) || 0,
        manager_id: form.manager_id,
        spare_stock: spare,
        spare_stock_at: spare ? form.visit_date : '',
      }

      const result = await createServiceLogAction(payload, parts)
      if (!result.success || !('id' in result)) {
        await confirm({ title: '저장하지 못했습니다', description: result.message || '다시 시도해 주세요.', alertOnly: true })
        return
      }

      let message = result.message || '일지가 등록되었습니다.'
      if (result.id && pendingImages.length > 0) {
        const up = await uploadPendingServiceImages(result.id, pendingImages)
        if (!up.ok) message = `${message} 다만 사진 저장에 실패했습니다: ${up.message}`
      }
      setSavedMessage(message)
      setStep('done')
      window.scrollTo(0, 0)
    } finally {
      submittingRef.current = false
      setSaving(false)
    }
  }

  const startAnotherSameClient = () => {
    resetForm()
    setStep(machines.length > 1 ? 'machine' : 'form')
    if (machines.length <= 1) setMachine(machines[0] || null)
  }

  const startOver = () => {
    resetForm()
    // 연결된 QR: 같은 기기 일지 화면으로 돌아간다
    if (preset && client?.id === preset.clientId) {
      setStep('form')
      return
    }
    setClient(null)
    setMachine(null)
    setMachines([])
    setQuery('')
    setStep('client')
  }

  const stepTitle: Record<Step, string> = {
    client: onPickMachine ? '연결할 거래처 선택' : '거래처 선택',
    machine: onPickMachine ? '연결할 기기 선택' : '기기 선택',
    form: '일지 작성',
    done: '저장 완료',
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        {/* 연결된 QR로 연 일지는 거래처·기기가 정해져 있어 뒤로 갈 곳이 없다 (바꾸려면 「변경」) */}
        {step === 'machine' || (step === 'form' && !(preset && client?.id === preset.clientId)) ? (
          <Button variant="ghost" iconOnly size="sm" aria-label="이전 단계" onClick={goBack}>
            <ChevronLeft strokeWidth={1.5} />
          </Button>
        ) : null}
        <div className={styles.headerText}>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.subtitle}>{stepTitle[step]}</p>
        </div>
        {headerAction}
      </header>

      {topSlot}

      {booting ? <p className={styles.empty}>불러오는 중…</p> : null}
      {!booting && bootError ? <p className={styles.error}>{bootError}</p> : null}

      {!booting && !bootError && step === 'client' ? (
        <section>
          <div className={styles.searchBox}>
            <Search className={styles.searchIcon} strokeWidth={1.5} aria-hidden />
            <input
              className={styles.searchInput}
              type="search"
              inputMode="search"
              placeholder="거래처명, 전화번호, 주소, 기기 시리얼"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="거래처 검색"
            />
          </div>

          {query.trim() ? (
            <ClientList
              title={`검색 결과 ${results.length}${results.length >= SEARCH_LIMIT ? '+' : ''}건`}
              emptyText="조건에 맞는 거래처가 없습니다."
              rows={results.map((r) => ({
                client: r.client,
                side: r.serial ? `시리얼 ${r.serial}` : undefined,
                onPick: () => pickClient(r.client, r.serial),
              }))}
            />
          ) : (
            <>
              <div className={styles.sectionHead}>
                <h2 className={styles.sectionTitle}>
                  <MapPin className={styles.inlineIcon} strokeWidth={1.5} aria-hidden />
                  근처 거래처
                </h2>
              </div>
              {geo.status === 'pending' ? <p className={styles.note}>현재 위치를 확인하는 중…</p> : null}
              {geo.status === 'off' ? <p className={styles.note}>{geo.reason}</p> : null}
              {geo.status === 'ok' ? (
                <ClientList
                  emptyText="좌표가 등록된 거래처가 없습니다."
                  rows={nearby.map((n) => ({
                    client: n.client,
                    side: formatDistance(n.dist),
                    onPick: () => pickClient(n.client),
                  }))}
                />
              ) : null}

              <ClientList
                title="최근 내가 쓴 일지"
                emptyText="최근에 작성한 일지가 없습니다."
                rows={recent.map((c) => ({ client: c, onPick: () => pickClient(c) }))}
              />
            </>
          )}
        </section>
      ) : null}

      {step === 'machine' && client ? (
        <section>
          <SelectedClient client={client} />
          {machinesLoading ? (
            <p className={styles.empty}>기기 목록을 불러오는 중…</p>
          ) : (
            <ul className={styles.list}>
              {machines.map((m) => (
                <li key={m.id}>
                  <button type="button" className={styles.row} onClick={() => pickMachine(m)}>
                    <span className={styles.rowMain}>
                      <span className={styles.rowName}>{m.model_name}</span>
                      <span className={styles.rowSub}>
                        {[m.serial_number, m.department].filter(Boolean).join(' · ') || '시리얼 없음'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
              {onPickMachine ? (
                machines.length === 0 ? (
                  <li>
                    <p className={styles.note}>이 거래처에 설치된 기기가 없습니다. 재고에서 설치 처리한 뒤 연결하세요.</p>
                  </li>
                ) : null
              ) : (
                <li>
                  <button type="button" className={styles.row} onClick={() => pickMachine(null)}>
                    <span className={styles.rowMain}>
                      <span className={styles.rowNameMuted}>기기 지정 안 함 (일반 방문)</span>
                    </span>
                  </button>
                </li>
              )}
            </ul>
          )}
        </section>
      ) : null}

      {step === 'form' && client ? (
        <section className={styles.formSection}>
          <div className={styles.selectedBlock}>
            <div className={styles.selectedRow}>
              <span className={styles.selectedLabel}>거래처</span>
              <span className={styles.selectedValue}>{client.name}</span>
              <button type="button" className={styles.linkBtn} onClick={() => setStep('client')}>
                변경
              </button>
            </div>
            <div className={styles.selectedRow}>
              <span className={styles.selectedLabel}>기기</span>
              <span className={styles.selectedValue}>
                {machine ? `${machine.model_name}${machine.serial_number ? ` · ${machine.serial_number}` : ''}` : '지정 안 함'}
              </span>
              {machines.length > 1 ? (
                <button type="button" className={styles.linkBtn} onClick={() => setStep('machine')}>
                  변경
                </button>
              ) : null}
            </div>
          </div>

          <div className={styles.grid2}>
            <InputField
              label="방문일자"
              type="date"
              value={form.visit_date}
              onChange={(e) => setForm({ ...form, visit_date: e.target.value })}
            />
            <InputField
              label="구분"
              as="select"
              value={form.service_type}
              onChange={(e) => setForm({ ...form, service_type: e.target.value })}
            >
              {serviceTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </InputField>
          </div>

          <div className={styles.grid2}>
            <InputField
              label="상태"
              as="select"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
            >
              <option value="접수">접수</option>
              <option value="완료">완료</option>
              <option value="보류">보류</option>
            </InputField>
            <InputField
              label="담당자"
              as="select"
              value={form.manager_id}
              onChange={(e) => setForm({ ...form, manager_id: e.target.value })}
            >
              <option value="">직원 선택</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </InputField>
          </div>

          <InputField
            label="증상 / 요청사항"
            as="textarea"
            rows={2}
            value={form.symptom}
            onChange={(e) => setForm({ ...form, symptom: e.target.value })}
          />
          <InputField
            label="조치 내용"
            as="textarea"
            rows={3}
            value={form.action_detail}
            onChange={(e) => setForm({ ...form, action_detail: e.target.value })}
          />

          <div className={styles.grid2}>
            <InputField
              label="카운터 흑백"
              inputMode="numeric"
              className={styles.num}
              value={form.meter_bw}
              onChange={(e) => setForm({ ...form, meter_bw: digits(e.target.value) })}
            />
            <InputField
              label="카운터 칼라"
              inputMode="numeric"
              className={styles.num}
              value={form.meter_col}
              onChange={(e) => setForm({ ...form, meter_col: digits(e.target.value) })}
            />
          </div>

          <ServiceImages pendingFiles={pendingImages} onPendingChange={setPendingImages} />

          <button
            type="button"
            className={styles.moreToggle}
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
          >
            {moreOpen ? '사용 부품 · 현장 재고 접기' : '사용 부품 · 현장 재고 입력'}
          </button>

          {moreOpen ? (
            <div className={styles.moreBody}>
              <PartsUsagePicker
                consumables={consumables}
                usedParts={usedParts}
                onChange={setUsedParts}
                onConsumablesChange={setConsumables}
                machineModel={machineModel}
                productGroup={machineModel}
                status={form.status}
              />
              <InputField
                label="현재 재고 (현장 여유 토너)"
                placeholder="예: K2 / C1 / M0 / Y1"
                value={form.spare_stock}
                onChange={(e) => setForm({ ...form, spare_stock: e.target.value })}
              />
            </div>
          ) : null}

          <div className={styles.saveBar}>
            <Button variant="primary" className={styles.saveBtn} onClick={handleSave} disabled={saving}>
              {saving ? '저장 중…' : '저장'}
            </Button>
          </div>
        </section>
      ) : null}

      {step === 'done' && client ? (
        <section className={styles.done}>
          <p className={styles.doneTitle}>{client.name}</p>
          <p className={styles.note}>{savedMessage}</p>
          <div className={styles.doneActions}>
            <Button variant="secondary" onClick={startAnotherSameClient}>
              같은 거래처 일지 하나 더
            </Button>
            <Button variant="primary" onClick={startOver}>
              처음으로
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  )
}

function SelectedClient({ client }: { client: MobileLogClient }) {
  return (
    <div className={styles.selectedBlock}>
      <div className={styles.selectedRow}>
        <span className={styles.selectedLabel}>거래처</span>
        <span className={styles.selectedValue}>{client.name}</span>
      </div>
    </div>
  )
}

function ClientList({
  title,
  emptyText,
  rows,
}: {
  title?: string
  emptyText: string
  rows: { client: MobileLogClient; side?: string; onPick: () => void }[]
}) {
  return (
    <div>
      {title ? (
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>{title}</h2>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <p className={styles.note}>{emptyText}</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((r) => (
            <li key={r.client.id}>
              <button type="button" className={styles.row} onClick={r.onPick}>
                <span className={styles.rowMain}>
                  <span className={styles.rowName}>{r.client.name}</span>
                  {r.client.address ? <span className={styles.rowSub}>{r.client.address}</span> : null}
                </span>
                {r.side ? <span className={styles.rowSide}>{r.side}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
