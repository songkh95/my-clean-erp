'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Phone, Trash2 } from 'lucide-react'
import Button from '@/components/ui/Button'
import InputField from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Table from '@/components/ui/Table'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import PageHeader from '@/components/ui/PageHeader'
import FilterBar from '@/components/ui/FilterBar'
import EmptyState from '@/components/ui/EmptyState'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toast } from '@/components/ui/Toast'
import ServiceForm from '@/components/service/ServiceForm'
import {
  deleteCustomerRequestsAction,
  getRequestFilesAction,
  linkServiceLogAction,
  listCustomerRequestsAction,
  updateCustomerRequestAction,
  type RequestFile,
  type RequestItem,
  type RequestListData,
  type RequestListFilter,
  type RequestStatus,
} from '@/app/actions/customerRequests'
import { STAFF_STATUS, fmtDateTime, fmtPhone, tonerSummary, typeLabel } from '@/utils/customerRequestLabels'
import RequestFiles from './RequestFiles'
import styles from './CustomerRequestInbox.module.css'

type Loaded = Extract<RequestListData, { ok: true }>

const DEFAULT_FILTER: RequestListFilter = { status: 'open', type: 'all', from: '', to: '', q: '', includeTest: false }

/** ERP 고객 요청함 (docs/QR_STICKER_PLAN.md 3.4) */
export default function CustomerRequestInbox() {
  const confirm = useConfirm()
  const [filter, setFilter] = useState<RequestListFilter>(DEFAULT_FILTER)
  const [query, setQuery] = useState('')
  const [data, setData] = useState<Loaded | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())

  const apply = useCallback((res: RequestListData) => {
    setLoading(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setError('')
    setData(res)
  }, [])

  // 검색어는 입력이 멈춘 뒤 반영
  useEffect(() => {
    const t = setTimeout(() => setFilter((f) => (f.q === query ? f : { ...f, q: query })), 300)
    return () => clearTimeout(t)
  }, [query])

  useEffect(() => {
    let alive = true
    listCustomerRequestsAction(filter).then((res) => {
      if (alive) apply(res)
    })
    return () => {
      alive = false
    }
  }, [filter, apply])

  const reload = useCallback(async () => apply(await listCustomerRequestsAction(filter)), [filter, apply])

  const items = useMemo(() => data?.items ?? [], [data])
  const open = items.find((r) => r.id === openId) ?? null
  const pickedItems = items.filter((r) => picked.has(r.id))
  const allPicked = items.length > 0 && items.every((r) => picked.has(r.id))

  const set = <K extends keyof RequestListFilter>(k: K, v: RequestListFilter[K]) => {
    setPicked(new Set())
    setFilter((f) => ({ ...f, [k]: v }))
  }

  const deletePicked = async () => {
    if (pickedItems.length === 0) return
    const real = pickedItems.filter((r) => !r.isTest).length
    const files = pickedItems.reduce((n, r) => n + r.liveFileCount, 0)
    const ok = await confirm({
      title: `선택한 요청 ${pickedItems.length}건을 삭제할까요?`,
      description: [
        real > 0 ? `실제 고객 요청 ${real}건이 포함되어 있습니다.` : '모두 시험 접수입니다.',
        files > 0 ? `남아 있는 첨부 ${files}개도 함께 지웁니다.` : '',
        '삭제하면 되돌릴 수 없습니다. 이 요청으로 만든 서비스 일지는 남습니다.',
      ]
        .filter(Boolean)
        .join('\n'),
      confirmLabel: '삭제',
      danger: true,
    })
    if (!ok) return
    const res = await deleteCustomerRequestsAction(pickedItems.map((r) => r.id))
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast(`요청 ${res.count}건을 삭제했습니다.`)
    setPicked(new Set())
    await reload()
  }

  const togglePick = (id: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const usagePct = data ? Math.round((data.usage.attachmentBytes / (data.usage.capMb * 1024 * 1024)) * 100) : 0

  return (
    <div>
      <PageHeader title="고객 요청" description="기기 QR 스티커로 들어온 토너·A/S·원격 지원 요청입니다." />

      <FilterBar
        summary={
          data ? (
            <>
              <span className={styles.num}>{items.length.toLocaleString('ko-KR')}</span>건 · 새 요청{' '}
              <span className={styles.num}>{data.counts.received.toLocaleString('ko-KR')}</span>
            </>
          ) : null
        }
      >
        <InputField label="검색" placeholder="거래처, 이름, 연락처, 내용, 접수 번호" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select label="상태" value={filter.status} onChange={(e) => set('status', e.target.value as RequestListFilter['status'])}>
          <option value="open">진행 중 (접수·확인·처리)</option>
          <option value="all">전체</option>
          {(Object.keys(STAFF_STATUS) as RequestStatus[]).map((s) => (
            <option key={s} value={s}>
              {STAFF_STATUS[s].label}
            </option>
          ))}
        </Select>
        <Select label="종류" value={filter.type} onChange={(e) => set('type', e.target.value as RequestListFilter['type'])}>
          <option value="all">전체</option>
          <option value="toner">토너 배송</option>
          <option value="as">A/S 요청</option>
          <option value="remote">PC 원격 지원</option>
        </Select>
        <InputField label="시작일" type="date" value={filter.from} onChange={(e) => set('from', e.target.value)} />
        <InputField label="종료일" type="date" value={filter.to} onChange={(e) => set('to', e.target.value)} />
        <Select label="시험 접수" value={filter.includeTest ? 'on' : 'off'} onChange={(e) => set('includeTest', e.target.value === 'on')}>
          <option value="off">빼고 보기</option>
          <option value="on">함께 보기</option>
        </Select>
      </FilterBar>

      <div className={styles.body}>
        {data && (usagePct >= 70 || data.counts.expiringTomorrow > 0 || data.counts.staleReceived > 0) ? (
          <ul className={styles.alerts}>
            {usagePct >= 70 ? (
              <li className={usagePct >= 90 ? styles.dangerText : styles.warnText}>
                첨부 저장 공간을 {usagePct}% 썼습니다. 필요한 파일은 내려받고 지워 주세요. 상한을 넘으면 고객은 사진 없이 글만 접수됩니다.
              </li>
            ) : null}
            {data.counts.expiringTomorrow > 0 ? (
              <li className={styles.warnText}>내일까지 자동 삭제되는 첨부가 {data.counts.expiringTomorrow}개 있습니다.</li>
            ) : null}
            {data.counts.staleReceived > 0 ? (
              <li className={styles.warnText}>하루 넘게 접수 상태인 요청이 {data.counts.staleReceived}건 있습니다. 고객 화면에도 그대로 보입니다.</li>
            ) : null}
          </ul>
        ) : null}

        {pickedItems.length > 0 && (
          <div className={styles.bulkBar}>
            <span className={styles.muted}>
              <span className={styles.num}>{pickedItems.length}</span>건 선택
            </span>
            <Button variant="danger" onClick={deletePicked}>
              <Trash2 size="1em" strokeWidth={1.5} aria-hidden />
              선택 삭제
            </Button>
            <Button variant="ghost" onClick={() => setPicked(new Set())}>
              선택 해제
            </Button>
          </div>
        )}

        {error ? <p className={styles.dangerText}>{error}</p> : null}

        {loading ? (
          <EmptyState>불러오는 중…</EmptyState>
        ) : items.length === 0 ? (
          <EmptyState>{filter.status === 'open' ? '처리할 요청이 없습니다.' : '조건에 맞는 요청이 없습니다.'}</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <th className="center">
                  <input type="checkbox" aria-label="전체 선택" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(items.map((r) => r.id)))} />
                </th>
                <th>접수 일시</th>
                <th className="center">상태</th>
                <th>종류</th>
                <th>거래처</th>
                <th>기계 (위치)</th>
                <th>이름</th>
                <th>연락처</th>
                <th>내용</th>
                <th className="num">첨부</th>
                <th>담당자</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td className="center">
                    <input type="checkbox" aria-label={`${r.requestNo} 선택`} checked={picked.has(r.id)} onChange={() => togglePick(r.id)} />
                  </td>
                  <td className={styles.nowrap}>
                    <button type="button" className={styles.rowLink} onClick={() => setOpenId(r.id)}>
                      {fmtDateTime(r.createdAt)}
                    </button>
                  </td>
                  <td className="center">
                    <span className={styles.badges}>
                      <Badge tone={STAFF_STATUS[r.status].tone}>{STAFF_STATUS[r.status].label}</Badge>
                      {r.isTest ? <Badge tone="neutral">시험</Badge> : null}
                      {r.duplicate ? <Badge tone="warning">중복 가능</Badge> : null}
                    </span>
                  </td>
                  <td className={styles.nowrap}>{typeLabel(r.type)}</td>
                  <td className={styles.nowrap}>{r.clientName || <span className={styles.muted}>미등록</span>}</td>
                  <td>
                    {r.machineLabel.split(' · ')[0]}
                    {r.installLocation ? <span className={styles.muted}> ({r.installLocation})</span> : null}
                  </td>
                  <td className={styles.nowrap}>{r.requesterName}</td>
                  <td className={`${styles.num} ${styles.nowrap}`}>{fmtPhone(r.requesterPhone)}</td>
                  <td className={styles.summary}>{[tonerSummary(r.toner), r.content].filter(Boolean).join(' · ')}</td>
                  <td className="num">{r.fileCount ? `${r.liveFileCount}/${r.fileCount}` : ''}</td>
                  <td className={styles.nowrap}>{r.assigneeName ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>

      {open && <RequestDetail key={open.id} item={open} staff={data?.staff ?? []} onClose={() => setOpenId(null)} onChanged={reload} />}
    </div>
  )
}

// ── 요청 상세 ───────────────────────────────────────────────────────────

function RequestDetail({
  item,
  staff,
  onClose,
  onChanged,
}: {
  item: RequestItem
  staff: { id: string; name: string }[]
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const confirm = useConfirm()
  const [files, setFiles] = useState<RequestFile[] | null>(null)
  const [form, setForm] = useState({
    assigneeId: item.assigneeId ?? '',
    scheduledDate: item.scheduledDate ?? '',
    internalMemo: item.internalMemo,
    customerMessage: item.customerMessage,
  })
  const [saving, setSaving] = useState(false)
  const [logOpen, setLogOpen] = useState(false)

  const loadFiles = useCallback(async () => {
    const res = await getRequestFilesAction(item.id)
    if (res.ok) setFiles(res.files)
    else toast.error(res.message)
  }, [item.id])

  useEffect(() => {
    let alive = true
    getRequestFilesAction(item.id).then((res) => {
      if (!alive) return
      if (res.ok) setFiles(res.files)
      else toast.error(res.message)
    })
    return () => {
      alive = false
    }
  }, [item.id])

  const dirty =
    form.assigneeId !== (item.assigneeId ?? '') ||
    form.scheduledDate !== (item.scheduledDate ?? '') ||
    form.internalMemo !== item.internalMemo ||
    form.customerMessage !== item.customerMessage

  const save = async () => {
    setSaving(true)
    const res = await updateCustomerRequestAction({ id: item.id, ...form, assigneeId: form.assigneeId || null, scheduledDate: form.scheduledDate || null })
    setSaving(false)
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast('저장했습니다.')
    await onChanged()
  }

  const changeStatus = async (status: RequestStatus) => {
    if (status === item.status) return
    const live = (files ?? []).filter((f) => !f.deletedAt)
    if (status === 'done') {
      const notDownloaded = live.filter((f) => !f.downloadedAt).length
      if (notDownloaded > 0) {
        const ok = await confirm({
          title: '완료로 바꿀까요?',
          description: `첨부 ${notDownloaded}개를 아직 내려받지 않았습니다. 완료 후 7일이 지나면 자동 삭제됩니다.`,
          confirmLabel: '완료',
        })
        if (!ok) return
      }
    }
    if (status === 'canceled') {
      const ok = await confirm({
        title: '이 요청을 취소할까요?',
        description: ['장난이나 중복 요청일 때 씁니다. 고객 진행상황에서 보이지 않게 됩니다.', live.length ? `첨부 ${live.length}개는 바로 삭제 대상이 됩니다.` : '']
          .filter(Boolean)
          .join('\n'),
        confirmLabel: '요청 취소',
        danger: true,
      })
      if (!ok) return
    }
    const res = await updateCustomerRequestAction({ id: item.id, status })
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast(`상태를 ${STAFF_STATUS[status].label}(으)로 바꿨습니다.`)
    await Promise.all([onChanged(), loadFiles()])
  }

  const machineModel = item.machineLabel.split(' · ')[0]
  const serial = item.machineLabel.split(' · ')[1] ?? ''
  const symptom = [item.type === 'toner' ? `토너 요청: ${tonerSummary(item.toner)}` : '', item.content, `(고객 요청 ${item.requestNo})`]
    .filter(Boolean)
    .join('\n')

  return (
    <>
      <Modal
        open={!logOpen}
        onClose={onClose}
        size="lg"
        title={`${typeLabel(item.type)} · ${item.requestNo}`}
        footer={
          <div className={styles.foot}>
            <div className={styles.footStatus}>
              <span className={styles.badges}>
                <Badge tone={STAFF_STATUS[item.status].tone}>{STAFF_STATUS[item.status].label}</Badge>
                {item.isTest ? <Badge tone="neutral">시험 접수</Badge> : null}
                {item.duplicate ? <Badge tone="warning">중복 가능</Badge> : null}
              </span>
              <Select label="상태" value={item.status} onChange={(e) => changeStatus(e.target.value as RequestStatus)}>
                {(Object.keys(STAFF_STATUS) as RequestStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STAFF_STATUS[s].label}
                  </option>
                ))}
              </Select>
              {item.status === 'received' ? (
                <Button variant="secondary" onClick={() => changeStatus('confirmed')}>
                  확인함으로 변경
                </Button>
              ) : null}
            </div>
            <div className={styles.footActions}>
              <Button variant="secondary" onClick={onClose}>
                닫기
              </Button>
              <Button variant="primary" onClick={save} disabled={!dirty || saving}>
                {saving ? '저장 중…' : '저장'}
              </Button>
            </div>
          </div>
        }
      >
        <dl className={styles.info}>
          <Info label="접수">{fmtDateTime(item.createdAt)}</Info>
          <Info label="거래처">{item.clientName || '미등록'}</Info>
          <Info label="기계">
            {machineModel}
            {serial ? <span className={styles.muted}> · {serial}</span> : null}
            {item.installLocation ? <span className={styles.muted}> · {item.installLocation}</span> : null}
          </Info>
          <Info label="요청자">{item.requesterName}</Info>
          <Info label="연락처">
            <a href={`tel:${item.requesterPhone}`} className={styles.tel}>
              <Phone size="1em" strokeWidth={1.5} aria-hidden />
              {fmtPhone(item.requesterPhone)}
            </a>
          </Info>
          {item.qrCode ? <Info label="QR">{item.qrCode}</Info> : null}
        </dl>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>요청 내용</h3>
          {item.toner?.length ? <p className={styles.toner}>{tonerSummary(item.toner)}</p> : null}
          <p className={styles.content}>{item.content || <span className={styles.muted}>내용 없음</span>}</p>
        </section>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>첨부</h3>
          {files === null ? (
            <p className={styles.muted}>불러오는 중…</p>
          ) : (
            <RequestFiles files={files} clientName={item.clientName} requestNo={item.requestNo} onChanged={async () => {
              await Promise.all([loadFiles(), onChanged()])
            }} />
          )}
        </section>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>처리</h3>
          <div className={styles.grid}>
            <Select label="담당자" value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
              <option value="">정하지 않음</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <InputField label="방문·배송 예정일" type="date" value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} />
          </div>
          <InputField
            as="textarea"
            rows={2}
            label="고객 안내 메시지"
            maxLength={500}
            placeholder="예: 12일 오전에 토너를 배송합니다."
            hint="고객이 QR 진행상황에서 봅니다."
            value={form.customerMessage}
            onChange={(e) => setForm({ ...form, customerMessage: e.target.value })}
          />
          <InputField
            as="textarea"
            rows={2}
            label="내부 메모"
            maxLength={2000}
            hint="우리만 봅니다."
            value={form.internalMemo}
            onChange={(e) => setForm({ ...form, internalMemo: e.target.value })}
          />
        </section>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>서비스 일지</h3>
          {item.serviceLogId ? (
            <p className={styles.muted}>이 요청으로 만든 서비스 일지가 연결되어 있습니다. 서비스 일지 화면에서 볼 수 있습니다.</p>
          ) : (
            <>
              <p className={styles.muted}>거래처·기계·증상을 채운 일지 입력창을 엽니다. 저장하면 이 요청과 연결됩니다.</p>
              <Button variant="secondary" onClick={() => setLogOpen(true)} disabled={!item.clientId}>
                서비스 일지 만들기
              </Button>
              {!item.clientId ? <p className={styles.muted}>등록된 거래처가 없는 요청은 서비스 일지 화면에서 직접 작성하세요.</p> : null}
            </>
          )}
        </section>
      </Modal>

      {logOpen && (
        <ServiceForm
          isOpen
          onClose={() => setLogOpen(false)}
          onSuccess={() => {}}
          onSaved={async (logId) => {
            const res = await linkServiceLogAction({ requestId: item.id, serviceLogId: logId })
            if (!res.ok) toast.error(`일지는 저장했지만 요청과 잇지 못했습니다: ${res.message}`)
            await onChanged()
          }}
          editData={{
            id: `dummy_request_${item.id}`,
            client_id: item.clientId,
            client_name: item.clientName,
            inventory_id: item.inventoryId,
            machine_model: machineModel,
            inventory: item.inventoryId ? { model_name: machineModel, serial_number: serial || null } : null,
            symptom,
            visit_date: item.scheduledDate || undefined,
          }}
        />
      )}
    </>
  )
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.infoRow}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}
