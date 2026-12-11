'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { createClient } from '@/utils/supabase'
import Button from '@/components/ui/Button'
import InputField from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Modal from '@/components/ui/Modal'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toast } from '@/components/ui/Toast'
import MobileServiceLog from '@/components/mobile/MobileServiceLog'
import type { MobileLogClient } from '@/app/actions/mobileLog'
import {
  assignQrTagAction,
  getMachineNoteAction,
  getQrScanAction,
  unassignQrTagAction,
  updateMachineNoteAction,
  type MachineNote,
  type QrScanResult,
} from '@/app/actions/qrTags'
import styles from './QrStaffScreen.module.css'

type StaffData = Extract<QrScanResult, { kind: 'staff' }>

const UNASSIGN_REASONS = ['잘못 연결', '스티커 교체', '기계 철수', '기타']
const IP_RE = /^((25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)$/

function ipError(ip: string) {
  const v = ip.trim()
  return v && !IP_RE.test(v) ? 'IP 주소 형식이 올바르지 않습니다. 예: 192.168.0.25' : ''
}

function machineLabel(m: Pick<MachineNote, 'modelName' | 'serial'>) {
  return `${m.modelName}${m.serial ? ` · ${m.serial}` : ''}`
}

/** 로그인한 직원이 QR을 찍었을 때 (계획 3.3) */
export default function QrStaffScreen({ initial }: { initial: StaffData }) {
  const confirm = useConfirm()
  const [data, setData] = useState(initial)
  // 연결된 QR에서 [연결 변경]을 누르면 거래처·기계 고르기로 간다
  const [changing, setChanging] = useState(false)
  // 거래처·기계를 고른 뒤 메모를 적고 연결하는 단계
  const [picked, setPicked] = useState<{ client: MobileLogClient; machine: MachineNote } | null>(null)
  const [note, setNote] = useState({ installLocation: '', ipAddress: '', memo: '' })
  const [busy, setBusy] = useState(false)

  const [memoOpen, setMemoOpen] = useState(false)
  const [unassignOpen, setUnassignOpen] = useState(false)
  const [reason, setReason] = useState(UNASSIGN_REASONS[0])
  const [reasonNote, setReasonNote] = useState('')

  const reload = async () => {
    const res = await getQrScanAction(data.code)
    if (res.kind === 'staff') setData(res)
  }

  const handlePick = async (client: MobileLogClient, machine: { id: string }) => {
    const res = await getMachineNoteAction({ inventoryId: machine.id, excludeCode: data.code })
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    setNote({ installLocation: res.machine.installLocation, ipAddress: res.machine.ipAddress, memo: res.machine.memo })
    setPicked({ client, machine: res.machine })
    window.scrollTo(0, 0)
  }

  const handleAssign = async () => {
    if (!picked) return
    const err = ipError(note.ipAddress)
    if (err) {
      toast.error(err)
      return
    }
    const target = `${picked.client.name} · ${machineLabel(picked.machine)}`
    const ok = await confirm({
      title: '이 기계에 연결할까요?',
      description: [
        `${data.code} → ${target}`,
        data.status === 'assigned' && data.machine
          ? `지금 연결된 ${data.machine.clientName || '설치 정보 없음'} · ${machineLabel(data.machine)}에서는 해제됩니다.`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
      confirmLabel: '연결',
    })
    if (!ok) return
    setBusy(true)
    const res = await assignQrTagAction({
      code: data.code,
      inventoryId: picked.machine.inventoryId,
      ...note,
      reason: changing ? '연결 변경' : '',
    })
    setBusy(false)
    if (!res.ok) {
      await confirm({ title: '연결하지 못했습니다', description: res.message, alertOnly: true })
      return
    }
    toast('연결했습니다.')
    setPicked(null)
    setChanging(false)
    await reload()
    window.scrollTo(0, 0)
  }

  const handleSaveMemo = async () => {
    if (!data.machine) return
    const err = ipError(note.ipAddress)
    if (err) {
      toast.error(err)
      return
    }
    setBusy(true)
    const res = await updateMachineNoteAction({ inventoryId: data.machine.inventoryId, ...note })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast('메모를 저장했습니다.')
    setMemoOpen(false)
    await reload()
  }

  const handleUnassign = async () => {
    const text = reason === '기타' ? reasonNote.trim() : reasonNote.trim() ? `${reason} - ${reasonNote.trim()}` : reason
    if (!text) {
      toast.error('해제 사유를 적어 주세요.')
      return
    }
    setBusy(true)
    const res = await unassignQrTagAction({ tagId: data.tagId, reason: text })
    setBusy(false)
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast('연결을 해제했습니다.')
    setUnassignOpen(false)
    await reload()
    window.scrollTo(0, 0)
  }

  const openMemo = () => {
    if (!data.machine) return
    setNote({ installLocation: data.machine.installLocation, ipAddress: data.machine.ipAddress, memo: data.machine.memo })
    setMemoOpen(true)
  }

  const openUnassign = () => {
    setReason(UNASSIGN_REASONS[0])
    setReasonNote('')
    setUnassignOpen(true)
  }

  const staffBar = <StaffBar code={data.code} />

  // ── 폐기한 QR ──
  if (data.status === 'retired') {
    return (
      <Shell code={data.code} subtitle="폐기된 QR" action={staffBar}>
        <p className={styles.note}>
          분실·훼손으로 폐기 처리한 QR입니다. 다시 쓰려면 ERP의 서비스 &gt; QR 스티커에서 폐기를 취소하세요.
        </p>
      </Shell>
    )
  }

  // ── 기계를 고른 뒤: 메모 적고 연결 ──
  if (picked) {
    const ipErr = ipError(note.ipAddress)
    return (
      <Shell
        code={data.code}
        subtitle="기계 메모 · 연결"
        action={staffBar}
        onBack={() => {
          setPicked(null)
          window.scrollTo(0, 0)
        }}
      >
        <dl className={styles.info}>
          <InfoRow label="거래처" value={picked.client.name} />
          <InfoRow label="기계" value={picked.machine.modelName} />
          <InfoRow label="S/N" value={picked.machine.serial || '없음'} />
        </dl>
        {picked.machine.otherCodes.length > 0 ? (
          <p className={styles.warn}>
            이 기계에는 QR {picked.machine.otherCodes.join(', ')}이(가) 이미 연결되어 있습니다. 함께 연결해도 됩니다 (스티커 2장).
          </p>
        ) : null}
        <InputField
          label="설치 위치"
          placeholder="예: 본관 2층 경리팀 출입문 옆"
          value={note.installLocation}
          onChange={(e) => setNote({ ...note, installLocation: e.target.value })}
          hint="고객 화면에도 보입니다 (어느 기계인지 구분용)"
        />
        <InputField
          label="IP 주소"
          inputMode="decimal"
          placeholder="예: 192.168.0.25"
          value={note.ipAddress}
          onChange={(e) => setNote({ ...note, ipAddress: e.target.value })}
          error={ipErr || undefined}
          hint="직원에게만 보입니다"
        />
        <InputField
          label="메모"
          as="textarea"
          rows={3}
          value={note.memo}
          onChange={(e) => setNote({ ...note, memo: e.target.value })}
          hint="재고의 비고와 같은 칸입니다. 직원에게만 보입니다"
        />
        <div className={styles.saveBar}>
          <Button variant="primary" className={styles.saveBtn} onClick={handleAssign} disabled={busy || !!ipErr}>
            {busy ? '연결 중…' : '이 기계에 연결'}
          </Button>
        </div>
      </Shell>
    )
  }

  // ── 미연결 QR, 또는 [연결 변경]: 거래처·기계 고르기 ──
  if (data.status === 'unassigned' || changing) {
    return (
      <MobileServiceLog
        title={`QR ${data.code}`}
        onPickMachine={handlePick}
        headerAction={
          changing ? (
            <Button variant="secondary" onClick={() => setChanging(false)}>
              취소
            </Button>
          ) : (
            staffBar
          )
        }
        topSlot={
          <p className={styles.note}>
            {changing
              ? '새로 연결할 기계를 고르세요. 지금 연결은 연결할 때 해제됩니다.'
              : '아직 기계에 연결되지 않은 QR입니다. 이 스티커를 붙인 기계를 고르세요.'}
          </p>
        }
      />
    )
  }

  // ── 연결된 QR ──
  const m = data.machine
  const machineCard = (
    <div className={styles.card}>
      <dl className={styles.info}>
        <InfoRow label="거래처" value={m?.clientName || '설치 정보 없음'} />
        <InfoRow label="기계" value={m?.modelName || '삭제된 기계'} />
        <InfoRow label="S/N" value={m?.serial || '없음'} />
        <InfoRow label="위치" value={m?.installLocation || '입력 안 함'} muted={!m?.installLocation} />
        <InfoRow label="IP" value={m?.ipAddress || '입력 안 함'} muted={!m?.ipAddress} mono />
        {m?.memo ? <InfoRow label="메모" value={m.memo} wrap /> : null}
      </dl>
      <div className={styles.cardActions}>
        {m ? (
          <button type="button" className={styles.linkBtn} onClick={openMemo}>
            메모 수정
          </button>
        ) : null}
        <button type="button" className={styles.linkBtn} onClick={() => setChanging(true)}>
          연결 변경
        </button>
        <button type="button" className={`${styles.linkBtn} ${styles.linkDanger}`} onClick={openUnassign}>
          연결 해제
        </button>
      </div>
    </div>
  )

  const modals = (
    <>
      <Modal
        open={memoOpen}
        onClose={() => setMemoOpen(false)}
        title="기계 메모 수정"
        size="sm"
        footer={
          <>
            <Button variant="danger" onClick={() => setMemoOpen(false)}>
              취소
            </Button>
            <Button variant="primary" onClick={handleSaveMemo} disabled={busy || !!ipError(note.ipAddress)}>
              저장
            </Button>
          </>
        }
      >
        <InputField label="설치 위치" value={note.installLocation} onChange={(e) => setNote({ ...note, installLocation: e.target.value })} />
        <InputField
          label="IP 주소"
          inputMode="decimal"
          value={note.ipAddress}
          onChange={(e) => setNote({ ...note, ipAddress: e.target.value })}
          error={ipError(note.ipAddress) || undefined}
        />
        <InputField label="메모" as="textarea" rows={3} value={note.memo} onChange={(e) => setNote({ ...note, memo: e.target.value })} />
      </Modal>
      <Modal
        open={unassignOpen}
        onClose={() => setUnassignOpen(false)}
        title="QR 연결 해제"
        size="sm"
        footer={
          <>
            <Button variant="danger" onClick={() => setUnassignOpen(false)}>
              취소
            </Button>
            <Button variant="primary" onClick={handleUnassign} disabled={busy}>
              연결 해제
            </Button>
          </>
        }
      >
        <p className={styles.note}>해제하면 미연결 상태가 되어 바로 다시 연결할 수 있습니다. 해제 기록은 남습니다.</p>
        <Select label="사유" value={reason} onChange={(e) => setReason(e.target.value)}>
          {UNASSIGN_REASONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
        <InputField label={reason === '기타' ? '사유 (필수)' : '메모 (선택)'} value={reasonNote} onChange={(e) => setReasonNote(e.target.value)} />
      </Modal>
    </>
  )

  // 기계가 지금 거래처에 설치되어 있지 않으면 일지를 쓸 수 없다
  if (!m || !m.clientId) {
    return (
      <Shell code={data.code} subtitle="연결된 기계" action={staffBar}>
        {machineCard}
        <p className={styles.warn}>
          {m
            ? '이 기계는 현재 설치된 거래처가 없습니다 (철수·창고). 다른 기계에 붙였다면 [연결 변경]을 누르세요.'
            : '연결된 기계가 삭제되었습니다. [연결 변경]으로 다시 연결하세요.'}
        </p>
        {modals}
      </Shell>
    )
  }

  return (
    <>
      <MobileServiceLog
        key={m.inventoryId}
        title={`QR ${data.code}`}
        preset={{ clientId: m.clientId, machineId: m.inventoryId }}
        headerAction={staffBar}
        topSlot={machineCard}
      />
      {modals}
    </>
  )
}

function InfoRow({ label, value, muted, mono, wrap }: { label: string; value: string; muted?: boolean; mono?: boolean; wrap?: boolean }) {
  return (
    <div className={styles.infoRow}>
      <dt className={styles.infoLabel}>{label}</dt>
      <dd className={`${styles.infoValue} ${muted ? styles.muted : ''} ${mono ? styles.num : ''} ${wrap ? styles.wrap : ''}`}>{value}</dd>
    </div>
  )
}

/** 직원 화면 머리 오른쪽: 고객에게 보이는 화면 미리보기, 로그아웃 */
function StaffBar({ code }: { code: string }) {
  const [busy, setBusy] = useState(false)
  const logout = async () => {
    setBusy(true)
    await createClient().auth.signOut()
    // 로그아웃하면 같은 QR이 고객(로그인 안 한 사람) 화면으로 다시 열린다
    window.location.assign(`/q/${code}`)
  }
  return (
    <div className={styles.staffBar}>
      <Link href={`/q/${code}?view=customer`} className={styles.barLink}>
        고객 화면
      </Link>
      <button type="button" className={styles.barLink} onClick={logout} disabled={busy}>
        로그아웃
      </button>
    </div>
  )
}

function Shell({
  code,
  subtitle,
  onBack,
  action,
  children,
}: {
  code: string
  subtitle: string
  onBack?: () => void
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        {onBack ? (
          <Button variant="ghost" iconOnly size="sm" aria-label="이전 단계" onClick={onBack}>
            <ChevronLeft strokeWidth={1.5} />
          </Button>
        ) : null}
        <div className={styles.headerText}>
          <h1 className={styles.title}>QR {code}</h1>
          <p className={styles.subtitle}>{subtitle}</p>
        </div>
        {action}
      </header>
      {children}
    </div>
  )
}
