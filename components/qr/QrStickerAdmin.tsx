'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { ChevronDown, ChevronUp, Download, Eye, Printer, Unlink } from 'lucide-react'
import Button from '@/components/ui/Button'
import InputField from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Table from '@/components/ui/Table'
import Badge, { type BadgeTone } from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import Tabs from '@/components/ui/Tabs'
import PageHeader from '@/components/ui/PageHeader'
import FilterBar from '@/components/ui/FilterBar'
import EmptyState from '@/components/ui/EmptyState'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toast } from '@/components/ui/Toast'
import {
  createQrBatchAction,
  getQrAdminAction,
  saveQrSettingsAction,
  setQrTagRetiredAction,
  unassignQrTagAction,
  type QrBatchItem,
  type QrSettings,
  type QrTagItem,
  type QrTagStatus,
  type StorageUsage,
} from '@/app/actions/qrTags'
import { DEFAULT_QR_LABEL_FORMAT, QR_LABEL_FORMATS, findQrLabelFormat, qrTagUrl } from '@/utils/qrLabelFormats'
import { DEFAULT_CONSENT_TEXT, DEFAULT_PRIVACY_TEXT } from '@/utils/qrCustomerText'
import { useSortableData } from '@/utils/tableSort'
import QrManualPanel from './QrManualPanel'
import QrLabelPage, { PAGE_WIDTH_PX } from './QrLabelPage'
import styles from './QrStickerAdmin.module.css'

type TabId = 'tags' | 'manuals' | 'settings'
type StatusFilter = 'all' | QrTagStatus

const STATUS_LABEL: Record<QrTagStatus, { label: string; tone: BadgeTone }> = {
  assigned: { label: '연결', tone: 'success' },
  unassigned: { label: '미연결', tone: 'neutral' },
  retired: { label: '폐기', tone: 'danger' },
}

/** 상태 정렬 순서: 연결 → 미연결 → 폐기 */
const STATUS_ORDER: Record<QrTagStatus, number> = { assigned: 0, unassigned: 1, retired: 2 }

type TagSortKey = 'status' | 'client'

const UNASSIGN_REASONS = ['잘못 연결', '스티커 교체', '기계 철수', '기타']

const MB = 1024 * 1024

function fmtDate(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`
}

function fmtMb(bytes: number) {
  const mb = bytes / MB
  return mb < 10 ? mb.toFixed(1) : Math.round(mb).toLocaleString('ko-KR')
}

/** 라벨 출력 미리보기에 쓰는 예시 번호 (실제 번호는 만들 때 정해진다) */
const SAMPLE_CODE = 'ABC123'

function openPrint(params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString()
  window.open(`/service/qr-stickers/print?${qs}`, '_blank', 'noopener')
}

export default function QrStickerAdmin() {
  const confirm = useConfirm()
  const [tab, setTab] = useState<TabId>('tags')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [tags, setTags] = useState<QrTagItem[]>([])
  const [batches, setBatches] = useState<QrBatchItem[]>([])
  const [settings, setSettings] = useState<QrSettings | null>(null)
  const [usage, setUsage] = useState<StorageUsage | null>(null)

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [batchFilter, setBatchFilter] = useState('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const [printOpen, setPrintOpen] = useState(false)
  const [newCount, setNewCount] = useState('24')
  const [newFormat, setNewFormat] = useState(DEFAULT_QR_LABEL_FORMAT)
  const [creating, setCreating] = useState(false)
  // 라벨 출력 미리보기
  const [previewSheet, setPreviewSheet] = useState(true)
  const [sampleSvg, setSampleSvg] = useState('')
  const [previewEl, setPreviewEl] = useState<HTMLDivElement | null>(null)
  const [previewScale, setPreviewScale] = useState(0.3)

  const [unassignTarget, setUnassignTarget] = useState<QrTagItem | null>(null)
  const [unassignReason, setUnassignReason] = useState(UNASSIGN_REASONS[0])
  const [unassignNote, setUnassignNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [viewTag, setViewTag] = useState<QrTagItem | null>(null)

  const load = useCallback(async () => {
    const res = await getQrAdminAction()
    if (!res.ok) {
      setLoadError(res.message)
      setLoading(false)
      return
    }
    setLoadError('')
    setTags(res.tags)
    setBatches(res.batches)
    setSettings(res.settings)
    setUsage(res.usage)
    setLoading(false)
  }, [])

  useEffect(() => {
    let alive = true
    getQrAdminAction().then((res) => {
      if (!alive) return
      if (!res.ok) {
        setLoadError(res.message)
      } else {
        setTags(res.tags)
        setBatches(res.batches)
        setSettings(res.settings)
        setUsage(res.usage)
      }
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [])

  const batchNo = useMemo(() => {
    // 오래된 묶음부터 1번
    const m = new Map<string, number>()
    ;[...batches].reverse().forEach((b, i) => m.set(b.id, i + 1))
    return m
  }, [batches])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tags.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (batchFilter !== 'all' && t.batchId !== batchFilter) return false
      if (!q) return true
      return [t.code, t.clientName, t.modelName, t.serial, t.installLocation].some((v) => v.toLowerCase().includes(q))
    })
  }, [tags, query, statusFilter, batchFilter])

  const counts = useMemo(() => {
    const c = { assigned: 0, unassigned: 0, retired: 0 }
    for (const t of tags) c[t.status] += 1
    return c
  }, [tags])

  // 표 머리 클릭 정렬: 오름차순 → 내림차순 → 기본 순서
  const { sortedItems: sortedTags, sortState, requestSort } = useSortableData<QrTagItem, TagSortKey>(
    filtered,
    (t, key) => (key === 'status' ? STATUS_ORDER[t.status] : t.clientName),
  )

  const sortTh = (key: TagSortKey, label: string, className?: string) => {
    const dir = sortState?.key === key ? sortState.direction : null
    return (
      <th className={className} aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}>
        <button type="button" className={styles.sortBtn} onClick={() => requestSort(key)} title="눌러서 정렬">
          {label}
          {dir === 'asc' ? <ChevronUp size="1em" strokeWidth={1.5} aria-hidden /> : null}
          {dir === 'desc' ? <ChevronDown size="1em" strokeWidth={1.5} aria-hidden /> : null}
        </button>
      </th>
    )
  }

  const allChecked = filtered.length > 0 && filtered.every((t) => selected.has(t.id))
  const selectedTags = tags.filter((t) => selected.has(t.id))

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (allChecked) filtered.forEach((t) => next.delete(t.id))
      else filtered.forEach((t) => next.add(t.id))
      return next
    })
  }

  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  useEffect(() => {
    if (!printOpen || !settings) return
    let alive = true
    QRCode.toString(qrTagUrl(settings.baseUrl, SAMPLE_CODE, window.location.origin), {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 1,
    }).then((svg) => {
      if (alive) setSampleSvg(svg)
    })
    return () => {
      alive = false
    }
  }, [printOpen, settings])

  useEffect(() => {
    if (!previewEl) return
    const ro = new ResizeObserver(([entry]) => {
      // 종이 테두리 2px 만큼 여유를 둔다
      setPreviewScale(Math.min(1, entry.contentRect.width / (PAGE_WIDTH_PX + 2)))
    })
    ro.observe(previewEl)
    return () => ro.disconnect()
  }, [previewEl])

  const previewFormat = findQrLabelFormat(newFormat)
  const previewPerPage = previewFormat.cols * previewFormat.rows
  const previewCount = Math.min(500, Number(newCount) || 0)
  const previewPages = Math.max(1, Math.ceil(previewCount / previewPerPage))
  const previewCells = Array.from({ length: previewPerPage }, (_, i) => (i < previewCount ? SAMPLE_CODE : null))

  const handleCreate = async () => {
    const count = Number(newCount)
    if (!Number.isInteger(count) || count < 1 || count > 500) {
      toast.error('1~500 사이의 개수를 입력하세요.')
      return
    }
    setCreating(true)
    const res = await createQrBatchAction({ count, labelFormat: newFormat })
    setCreating(false)
    if (!res.ok) {
      await confirm({ title: 'QR 코드를 만들지 못했습니다', description: res.message, alertOnly: true })
      return
    }
    setPrintOpen(false)
    toast(`QR 코드 ${count}개를 만들었습니다.`)
    openPrint({ batch: res.batchId, format: newFormat })
    await load()
  }

  const handleRetire = async (retired: boolean) => {
    const targets = selectedTags.filter((t) => t.status === (retired ? 'unassigned' : 'retired'))
    const skipped = selectedTags.length - targets.length
    if (targets.length === 0) {
      toast.error(retired ? '폐기할 수 있는 QR이 없습니다. 연결된 QR은 먼저 연결을 해제하세요.' : '폐기된 QR을 고르세요.')
      return
    }
    const ok = await confirm({
      title: retired ? `QR ${targets.length}개를 폐기할까요?` : `QR ${targets.length}개를 다시 쓸 수 있게 할까요?`,
      description: [
        retired ? '분실하거나 훼손된 스티커를 폐기합니다. 폐기한 QR은 고객이 찍어도 접수되지 않습니다.' : '폐기를 취소하면 미연결 상태가 됩니다.',
        skipped > 0 ? `상태가 맞지 않는 ${skipped}개는 건너뜁니다.` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      confirmLabel: retired ? '폐기' : '폐기 취소',
      danger: retired,
    })
    if (!ok) return
    const res = await setQrTagRetiredAction({ tagIds: targets.map((t) => t.id), retired })
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast(retired ? `${res.count}개를 폐기했습니다.` : `${res.count}개를 미연결로 되돌렸습니다.`)
    setSelected(new Set())
    await load()
  }

  const handleUnassign = async () => {
    if (!unassignTarget) return
    const reason = unassignReason === '기타' ? unassignNote.trim() : unassignNote.trim() ? `${unassignReason} - ${unassignNote.trim()}` : unassignReason
    if (!reason) {
      toast.error('해제 사유를 적어 주세요.')
      return
    }
    setBusy(true)
    const res = await unassignQrTagAction({ tagId: unassignTarget.id, reason })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast(`${unassignTarget.code} 연결을 해제했습니다.`)
    setUnassignTarget(null)
    await load()
  }

  return (
    <div>
      <PageHeader
        title="QR 스티커"
        description="번호 QR을 미리 인쇄해 두고, 기계에 붙일 때 직원 폰으로 찍어 연결합니다."
        actions={
          <Button variant="primary" onClick={() => setPrintOpen(true)}>
            <Printer size="1em" strokeWidth={1.5} aria-hidden />
            라벨 출력
          </Button>
        }
      />

      <Tabs<TabId>
        aria-label="QR 스티커 구역"
        items={[
          { id: 'tags', label: 'QR 목록' },
          { id: 'manuals', label: '매뉴얼' },
          { id: 'settings', label: '설정' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {loadError ? <p className={styles.error}>{loadError}</p> : null}

      {tab === 'tags' && (
        <>
          <FilterBar
            summary={
              <>
                총 <span className={styles.num}>{tags.length.toLocaleString('ko-KR')}</span>개 · 연결{' '}
                <span className={styles.num}>{counts.assigned.toLocaleString('ko-KR')}</span> · 미연결{' '}
                <span className={styles.num}>{counts.unassigned.toLocaleString('ko-KR')}</span>
                {counts.retired > 0 ? (
                  <>
                    {' '}· 폐기 <span className={styles.num}>{counts.retired.toLocaleString('ko-KR')}</span>
                  </>
                ) : null}
              </>
            }
          >
            <InputField label="검색" placeholder="코드, 거래처, 모델, S/N" value={query} onChange={(e) => setQuery(e.target.value)} />
            <Select label="상태" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
              <option value="all">전체</option>
              <option value="assigned">연결</option>
              <option value="unassigned">미연결</option>
              <option value="retired">폐기</option>
            </Select>
            <Select label="출력 묶음" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
              <option value="all">전체</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {batchNo.get(b.id)}번 · {fmtDate(b.createdAt)} · {b.tagCount}개
                </option>
              ))}
            </Select>
          </FilterBar>

          <div className={styles.body}>
            {selected.size > 0 && (
              <div className={styles.bulkBar}>
                <span className={styles.bulkCount}>
                  <span className={styles.num}>{selected.size}</span>개 선택
                </span>
                <Button
                  variant="secondary"
                  onClick={() => openPrint({ codes: selectedTags.map((t) => t.code).join(','), format: DEFAULT_QR_LABEL_FORMAT })}
                >
                  <Printer size="1em" strokeWidth={1.5} aria-hidden />
                  선택 인쇄
                </Button>
                <Button variant="secondary" onClick={() => handleRetire(false)}>
                  폐기 취소
                </Button>
                <Button variant="danger" onClick={() => handleRetire(true)}>
                  폐기
                </Button>
                <Button variant="ghost" onClick={() => setSelected(new Set())}>
                  선택 해제
                </Button>
              </div>
            )}

            {loading ? (
              <EmptyState>불러오는 중…</EmptyState>
            ) : tags.length === 0 ? (
              <EmptyState>아직 만든 QR이 없습니다. 오른쪽 위 [라벨 출력]으로 QR을 만들어 인쇄하세요.</EmptyState>
            ) : filtered.length === 0 ? (
              <EmptyState>조건에 맞는 QR이 없습니다.</EmptyState>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <th className="center">
                      <input type="checkbox" aria-label="전체 선택" checked={allChecked} onChange={toggleAll} />
                    </th>
                    <th>코드</th>
                    {sortTh('status', '상태', 'center')}
                    {sortTh('client', '거래처')}
                    <th>기계</th>
                    <th>설치 위치</th>
                    <th className="center">연결일</th>
                    <th className="center">마지막 스캔</th>
                    <th className="center">QR</th>
                    <th className="num" aria-label="동작" />
                  </tr>
                </thead>
                <tbody>
                  {sortedTags.map((t) => (
                    <tr key={t.id}>
                      <td className="center">
                        <input type="checkbox" aria-label={`${t.code} 선택`} checked={selected.has(t.id)} onChange={() => toggleOne(t.id)} />
                      </td>
                      <td className={styles.code}>{t.code}</td>
                      <td className="center">
                        <Badge tone={STATUS_LABEL[t.status].tone}>{STATUS_LABEL[t.status].label}</Badge>
                      </td>
                      <td>{t.clientName || <span className={styles.muted}>{t.status === 'assigned' ? '설치 정보 없음' : ''}</span>}</td>
                      <td>
                        {t.modelName}
                        {t.serial ? <span className={styles.muted}> · {t.serial}</span> : null}
                      </td>
                      <td>{t.installLocation}</td>
                      <td className="center">{fmtDate(t.assignedAt)}</td>
                      <td className="center">{fmtDate(t.lastScannedAt)}</td>
                      <td className="center">
                        <Button variant="ghost" onClick={() => setViewTag(t)}>
                          <Eye size="1em" strokeWidth={1.5} aria-hidden />
                          보기
                        </Button>
                      </td>
                      <td className="num">
                        {t.status === 'assigned' ? (
                          <Button
                            variant="ghost"
                            onClick={() => {
                              setUnassignReason(UNASSIGN_REASONS[0])
                              setUnassignNote('')
                              setUnassignTarget(t)
                            }}
                          >
                            <Unlink size="1em" strokeWidth={1.5} aria-hidden />
                            연결 해제
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
            <p className={styles.note}>
              기계 연결은 스티커를 붙인 뒤 로그인한 폰으로 QR을 찍어서 합니다 (다음 단계에서 열림).
            </p>
          </div>
        </>
      )}

      {tab === 'manuals' && <QrManualPanel />}

      {tab === 'settings' && settings && (
        <QrSettingsPanel
          key={JSON.stringify(settings)}
          initial={settings}
          usage={usage}
          onSaved={async () => {
            toast('설정을 저장했습니다.')
            await load()
          }}
        />
      )}

      <Modal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title="라벨 출력"
        size="lg"
        footer={
          <>
            <Button variant="danger" onClick={() => setPrintOpen(false)}>
              취소
            </Button>
            <Button variant="primary" onClick={handleCreate} disabled={creating}>
              {creating ? '만드는 중…' : '새 QR 만들고 인쇄'}
            </Button>
          </>
        }
      >
        <div className={styles.printGrid}>
          <div>
            <Select label="라벨지 규격" value={newFormat} onChange={(e) => setNewFormat(e.target.value)}>
              {QR_LABEL_FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
            <InputField
              label="만들 개수"
              inputMode="numeric"
              value={newCount}
              onChange={(e) => setNewCount(e.target.value.replace(/\D/g, ''))}
              hint={`한 장에 ${previewPerPage}칸. 한 번에 최대 500개`}
            />
            <label className={styles.check}>
              <input type="checkbox" checked={previewSheet} onChange={(e) => setPreviewSheet(e.target.checked)} />
              라벨지 모양 보기
            </label>
            <p className={styles.note}>
              끄면 종이에 인쇄되는 내용만 보입니다. 라벨지 모양은 미리보기에서만 보이고 인쇄되지 않습니다.
            </p>
            <p className={styles.note}>
              새 코드는 거래처와 상관없는 번호입니다. 인쇄 화면에서 위치 보정과 시험 인쇄를 할 수 있습니다.
            </p>
          </div>
          <div className={styles.preview}>
            <div className={styles.previewHead}>
              <span className={styles.subTitle}>미리보기</span>
              <span className={styles.muted}>
                첫 장 · 전체 <span className={styles.num}>{previewPages}</span>장
              </span>
            </div>
            <div ref={setPreviewEl} className={styles.previewPaper}>
              <QrLabelPage
                format={previewFormat}
                cells={previewCells}
                svgFor={() => sampleSvg}
                settings={settings}
                sheetView={previewSheet}
                scale={previewScale}
              />
            </div>
            <p className={styles.note}>번호와 QR은 예시입니다. 실제 번호는 만들 때 정해집니다.</p>
          </div>
        </div>
        {batches.length > 0 && (
          <div className={styles.reprint}>
            <h3 className={styles.subTitle}>이전 묶음 다시 인쇄</h3>
            <ul className={styles.batchList}>
              {batches.slice(0, 8).map((b) => (
                <li key={b.id} className={styles.batchRow}>
                  <span>
                    {batchNo.get(b.id)}번 · {fmtDate(b.createdAt)} · <span className={styles.num}>{b.tagCount}</span>개
                    <span className={styles.muted}> · {findQrLabelFormat(b.labelFormat).name}</span>
                  </span>
                  <Button variant="secondary" onClick={() => openPrint({ batch: b.id, format: b.labelFormat })}>
                    인쇄
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>

      <QrViewModal tag={viewTag} baseUrl={settings?.baseUrl ?? ''} onClose={() => setViewTag(null)} />

      <Modal
        open={!!unassignTarget}
        onClose={() => setUnassignTarget(null)}
        title="QR 연결 해제"
        size="sm"
        footer={
          <>
            <Button variant="danger" onClick={() => setUnassignTarget(null)}>
              취소
            </Button>
            <Button variant="primary" onClick={handleUnassign} disabled={busy}>
              연결 해제
            </Button>
          </>
        }
      >
        {unassignTarget && (
          <p className={styles.note}>
            {unassignTarget.code} · {unassignTarget.clientName || '설치 정보 없음'} · {unassignTarget.modelName}
            {'\n'}해제하면 미연결 상태가 되어 바로 다른 기계에 다시 연결할 수 있습니다. 해제 기록은 남습니다.
          </p>
        )}
        <Select label="사유" value={unassignReason} onChange={(e) => setUnassignReason(e.target.value)}>
          {UNASSIGN_REASONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
        <InputField
          label={unassignReason === '기타' ? '사유 (필수)' : '메모 (선택)'}
          value={unassignNote}
          onChange={(e) => setUnassignNote(e.target.value)}
        />
      </Modal>
    </div>
  )
}

function QrSettingsPanel({
  initial,
  usage,
  onSaved,
}: {
  initial: QrSettings
  usage: StorageUsage | null
  onSaved: () => Promise<void>
}) {
  const [form, setForm] = useState(() => ({
    baseUrl: initial.baseUrl,
    labelTitle: initial.labelTitle,
    labelPhone: initial.labelPhone,
    labelNote: initial.labelNote,
    attachmentCapMb: String(initial.attachmentCapMb),
    dbLimitMb: String(initial.dbLimitMb),
    retainDaysAfterDone: String(initial.retainDaysAfterDone),
    retainDaysMax: String(initial.retainDaysMax),
    businessHours: initial.businessHours,
    // 비어 있으면 기본 초안을 넣어 두고 고쳐 쓰게 한다
    consentText: initial.consentText || DEFAULT_CONSENT_TEXT,
    privacyText: initial.privacyText || DEFAULT_PRIVACY_TEXT,
  }))
  const [saving, setSaving] = useState(false)
  const [origin] = useState(() => (typeof window === 'undefined' ? '' : window.location.origin))

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))
  const digits = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value.replace(/\D/g, '') }))

  const effectiveBase = (form.baseUrl.trim() || origin).replace(/\/+$/, '')
  const baseWarning = !form.baseUrl.trim()
    ? '아직 정하지 않아 지금 접속한 주소로 인쇄됩니다. 스티커에 인쇄된 주소는 나중에 바꿀 수 없으니, 실제 부착용은 회사 도메인을 정한 뒤 인쇄하세요.'
    : /localhost|127\.0\.0\.1/.test(form.baseUrl)
      ? '이 주소는 이 컴퓨터에서만 열립니다. 고객 폰에서는 열리지 않습니다.'
      : ''

  const save = async () => {
    setSaving(true)
    const res = await saveQrSettingsAction({
      baseUrl: form.baseUrl,
      labelTitle: form.labelTitle,
      labelPhone: form.labelPhone,
      labelNote: form.labelNote,
      attachmentCapMb: Number(form.attachmentCapMb),
      dbLimitMb: Number(form.dbLimitMb),
      retainDaysAfterDone: Number(form.retainDaysAfterDone),
      retainDaysMax: Number(form.retainDaysMax),
      businessHours: form.businessHours,
      consentText: form.consentText,
      privacyText: form.privacyText,
    })
    setSaving(false)
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    await onSaved()
  }

  const attachPct = usage ? Math.round((usage.attachmentBytes / (usage.attachmentCapMb * MB)) * 100) : 0
  const dbPct = usage ? Math.round((usage.dbBytes / (usage.dbLimitMb * MB)) * 100) : 0
  const level = (pct: number) => (pct >= 90 ? styles.danger : pct >= 70 ? styles.warning : '')

  return (
    <div className={styles.body}>
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>QR 주소</h2>
        <div className={styles.narrow}>
          <InputField
            label="QR 기본 주소"
            placeholder={origin || 'https://회사도메인'}
            value={form.baseUrl}
            onChange={set('baseUrl')}
            hint={`스티커 주소 예: ${effectiveBase}/q/K7PX2A`}
          />
          {baseWarning ? <p className={styles.warnText}>{baseWarning}</p> : null}
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>라벨 문구</h2>
        <div className={styles.narrow}>
          <InputField label="회사명" value={form.labelTitle} onChange={set('labelTitle')} />
          <InputField label="고객센터 전화" placeholder="예: 02-123-4567" value={form.labelPhone} onChange={set('labelPhone')} />
          <InputField label="안내 문구" value={form.labelNote} onChange={set('labelNote')} />
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>고객 화면</h2>
        <div className={styles.narrow}>
          <InputField
            label="영업시간"
            placeholder="예: 평일 09:00~18:00"
            value={form.businessHours}
            maxLength={100}
            onChange={set('businessHours')}
            hint="고객 화면 바닥글과 접수 완료 화면에 보입니다."
          />
          <InputField
            as="textarea"
            rows={5}
            label="개인정보 수집·이용 동의 문구"
            value={form.consentText}
            maxLength={2000}
            onChange={set('consentText')}
            hint="요청 입력 화면의 동의 칸 위에 보입니다."
          />
          <InputField
            as="textarea"
            rows={10}
            label="개인정보 처리방침"
            value={form.privacyText}
            maxLength={10000}
            onChange={set('privacyText')}
            hint="고객 화면의 [개인정보 처리방침]에 보입니다."
          />
          {!initial.consentText || !initial.privacyText ? (
            <p className={styles.warnText}>
              기본 초안이 들어 있습니다. 실제 고객에게 공개하기 전에 회사에서 내용을 확인하고 저장하세요.
            </p>
          ) : null}
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>저장 공간</h2>
        {usage ? (
          <dl className={styles.usage}>
            <div className={styles.usageRow}>
              <dt>A/S 첨부 (임시 보관)</dt>
              <dd className={level(attachPct)}>
                <span className={styles.num}>{fmtMb(usage.attachmentBytes)}</span>MB / <span className={styles.num}>{usage.attachmentCapMb.toLocaleString('ko-KR')}</span>MB
                <span className={styles.muted}> · {attachPct}%</span>
              </dd>
            </div>
            <div className={styles.usageRow}>
              <dt>DB</dt>
              <dd className={level(dbPct)}>
                <span className={styles.num}>{fmtMb(usage.dbBytes)}</span>MB / <span className={styles.num}>{usage.dbLimitMb.toLocaleString('ko-KR')}</span>MB
                <span className={styles.muted}> · {dbPct}%</span>
              </dd>
            </div>
          </dl>
        ) : (
          <p className={styles.note}>사용량을 불러오지 못했습니다.</p>
        )}
        <p className={styles.note}>
          첨부가 상한을 넘으면 고객은 사진 없이 글만 접수됩니다. 요청 접수와 요청 보기는 막히지 않습니다. 70%부터 경고합니다.
        </p>
        <div className={styles.grid}>
          <InputField label="첨부 저장 상한 (MB)" inputMode="numeric" value={form.attachmentCapMb} onChange={digits('attachmentCapMb')} hint="무료 요금제 1GB 기준 700" />
          <InputField label="DB 한도 (MB)" inputMode="numeric" value={form.dbLimitMb} onChange={digits('dbLimitMb')} hint="요금제의 DB 용량" />
          <InputField label="완료 후 첨부 보관 (일)" inputMode="numeric" value={form.retainDaysAfterDone} onChange={digits('retainDaysAfterDone')} />
          <InputField label="최대 첨부 보관 (일)" inputMode="numeric" value={form.retainDaysMax} onChange={digits('retainDaysMax')} hint="완료하지 않아도 이 기간이 지나면 삭제" />
        </div>
      </section>

      <div className={styles.actions}>
        <Button variant="primary" onClick={save} disabled={saving}>
          {saving ? '저장 중…' : '저장'}
        </Button>
      </div>
    </div>
  )
}

/** QR 한 장 크게 보기: 그림, 코드, 주소, PNG 내려받기 */
function QrViewModal({ tag, baseUrl, onClose }: { tag: QrTagItem | null; baseUrl: string; onClose: () => void }) {
  const [svg, setSvg] = useState('')
  const [origin] = useState(() => (typeof window === 'undefined' ? '' : window.location.origin))
  const url = tag ? qrTagUrl(baseUrl, tag.code, origin) : ''

  useEffect(() => {
    if (!url) return
    let alive = true
    QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }).then((s) => {
      if (alive) setSvg(s)
    })
    return () => {
      alive = false
    }
  }, [url])

  const downloadPng = async () => {
    if (!tag) return
    const dataUrl = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 1024 })
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = `QR_${tag.code}.png`
    a.click()
  }

  return (
    <Modal
      open={!!tag}
      onClose={onClose}
      title={tag ? `QR ${tag.code}` : 'QR'}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={downloadPng}>
            <Download size="1em" strokeWidth={1.5} aria-hidden />
            PNG 내려받기
          </Button>
          <Button variant="secondary" onClick={onClose}>
            닫기
          </Button>
        </>
      }
    >
      {tag && (
        <div className={styles.qrView}>
          <div className={styles.qrImage} dangerouslySetInnerHTML={{ __html: url && svg ? svg : '' }} />
          <div className={styles.qrCodeText}>{tag.code}</div>
          <div className={styles.qrUrl}>{url}</div>
          <p className={styles.note}>
            {tag.status === 'assigned'
              ? `${tag.clientName || '설치 정보 없음'} · ${tag.modelName}${tag.installLocation ? ` · ${tag.installLocation}` : ''}`
              : tag.status === 'retired'
                ? '폐기된 QR입니다.'
                : '아직 기계에 연결되지 않은 QR입니다.'}
            {!baseUrl ? '\nQR 기본 주소가 정해지지 않아 지금 접속한 주소로 만든 그림입니다.' : ''}
          </p>
        </div>
      )}
    </Modal>
  )
}
