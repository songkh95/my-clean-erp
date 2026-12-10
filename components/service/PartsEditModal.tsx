'use client'

import { toast } from '@/components/ui/Toast'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import Button from '@/components/ui/Button'
import PartsUsagePicker, { type UsedPartRow } from '@/components/service/PartsUsagePicker'
import {
  getConsumablesAction,
  updateServicePartsAction,
} from '@/app/actions/service'
import {
  getMachineModelOptionsAction,
  rollbackDraftConsumablesAction,
} from '@/app/actions/consumable'
import { ServiceLog } from '@/app/types'
import styles from '@/app/service/service.module.css'
import {
  collectKnownMachineModels,
  rawMachineModelFromLog,
  resolveMachineModel,
} from '@/utils/machineModelResolve'

/**
 * 소모품 목록과 기기 모델은 팝업을 열 때마다 받아 오면 그만큼 늦게 그려진다.
 * 한 번 받아 둔 것을 바로 보여 주고, 최신 값은 뒤에서 받아 덮어쓴다.
 */
let cachedConsumables: any[] | null = null
let cachedModels: string[] | null = null

interface Props {
  isOpen: boolean
  log: ServiceLog | null
  locked?: boolean
  onClose: () => void
  onSuccess: () => void
}

export default function PartsEditModal({ isOpen, log, locked = false, onClose, onSuccess }: Props) {
  const [loading, setLoading] = useState(false)
  const [consumables, setConsumables] = useState<any[]>([])
  const [knownModels, setKnownModels] = useState<string[]>([])
  const [usedParts, setUsedParts] = useState<UsedPartRow[]>([])
  const sessionCreatedRef = useRef<string[]>([])
  const sessionLinkedRef = useRef<{ consumable_id: string; machine_model: string }[]>([])
  const savedRef = useRef(false)
  const confirm = useConfirm()

  const creditById = useMemo(() => {
    const map: Record<string, number> = {}
    if (log?.status !== '완료' || !log.parts_usage) return map
    for (const p of log.parts_usage) {
      const id = p.consumable?.id || p.consumable_id
      if (!id) continue
      if (p.stock_status === 'pending' || p.stock_status === 'none') continue
      map[id] = (map[id] || 0) + (Number(p.quantity) || 0)
    }
    return map
  }, [log])

  const rawModel = useMemo(() => rawMachineModelFromLog(log), [log])

  const machineModel = useMemo(() => {
    const known = collectKnownMachineModels({
      inventoryModels: knownModels,
      consumables,
    })
    return resolveMachineModel(rawModel, known)
  }, [rawModel, knownModels, consumables])

  useEffect(() => {
    if (!isOpen || !log) return
    savedRef.current = false
    sessionCreatedRef.current = []
    sessionLinkedRef.current = []

    const load = async () => {
      // 지난번에 받아 둔 게 있으면 먼저 그려 놓고 기다리지 않는다
      if (cachedConsumables) setConsumables(cachedConsumables)
      if (cachedModels) setKnownModels(cachedModels)

      Promise.all([getConsumablesAction(), getMachineModelOptionsAction()])
        .then(([list, models]) => {
          cachedConsumables = list
          cachedModels = models
          setConsumables(list)
          setKnownModels(models)
        })
        .catch(() => { /* 목록을 못 받아도 이미 받아 둔 것으로 쓴다 */ })

      const wasDone = log.status === '완료'
      const parts = (log.parts_usage || []).map((p: any) => {
        const current = Number(p.consumable?.current_stock) || 0
        const prevQty = Number(p.quantity) || 0
        const credited = wasDone && p.stock_status !== 'pending' && p.stock_status !== 'none'
        return {
          consumable_id: p.consumable?.id || p.consumable_id,
          quantity: prevQty,
          max_stock: credited ? current + prevQty : current,
        }
      }).filter((p: UsedPartRow) => p.consumable_id)

      const merged = new Map<string, UsedPartRow>()
      for (const p of parts) {
        const prev = merged.get(p.consumable_id)
        if (prev) {
          merged.set(p.consumable_id, {
            consumable_id: p.consumable_id,
            quantity: prev.quantity + p.quantity,
            max_stock: Math.max(prev.max_stock, p.max_stock),
          })
        } else {
          merged.set(p.consumable_id, p)
        }
      }
      setUsedParts(Array.from(merged.values()))
    }
    load()
  }, [isOpen, log])

  const handleCancel = async () => {
    if (!savedRef.current) {
      const created = [...sessionCreatedRef.current]
      if (created.length > 0) {
        const remove = await confirm({
          title: '방금 등록한 소모품도 삭제할까요?',
          description:
            `이번 화면에서 새로 등록한 소모품 ${created.length}건이 있습니다.
` +
            `일지에 저장하지 않고 닫습니다.`,
          confirmLabel: '소모품도 삭제',
          cancelLabel: '재고에 남김',
          danger: true,
        })
        if (remove) await rollbackDraftConsumablesAction(created)
      }
    }
    onClose()
  }

  const handleSave = async () => {
    if (!log || locked) return
    if (log.status !== '완료' && usedParts.some((p) => Number(p.quantity) < 0)) {
      toast.error('회수(마이너스) 수량은 상태가 「완료」일 때만 저장할 수 있습니다.')
      return
    }
    setLoading(true)
    const payload = usedParts
      .filter((p) => p.consumable_id && Number(p.quantity) !== 0)
      .map((p) => ({ consumable_id: p.consumable_id, quantity: Number(p.quantity) }))

    const res = await updateServicePartsAction(log.id, payload)
    setLoading(false)
    if (!res.success) {
      await confirm({
        title: '소모품을 저장하지 못했습니다.',
        description: res.message || '잠시 후 다시 시도하세요.',
        alertOnly: true,
      })
      return
    }
    savedRef.current = true
    sessionCreatedRef.current = []
    sessionLinkedRef.current = []
    toast(res.message || '저장되었습니다.')
    onSuccess()
    onClose()
  }

  if (!isOpen || !log) return null

  const clientLabel = log.client?.name || log.client_name || '거래처'
  const machineLabel =
    log.inventory
      ? `${log.inventory.model_name} (${log.inventory.serial_number})`
      : machineModel || rawModel || '기기 미지정'

  return (
    <div className={styles.modalOverlay} onClick={handleCancel}>
      <div
        className={styles.modal}
        style={{ width: 720, maxWidth: '94vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 6 }}>
          교체 / 배송 · 소모품
        </h2>
        <p style={{ margin: '0 0 14px', fontSize: '0.78rem', color: '#6b7280' }}>
          {clientLabel}
          {' · '}
          {machineLabel}
          {' · '}상태: {log.status}
          {' — 「부품 저장」을 눌러야 일지에 반영됩니다.'}
        </p>
        {!machineModel ? (
          <p style={{ margin: '0 0 12px', fontSize: '0.78rem', color: '#b45309' }}>
            일지에 기기 모델이 없습니다. 일지를 열어 대상 기기를 입력·선택한 뒤 다시 시도해 주세요.
          </p>
        ) : null}

        <PartsUsagePicker
          consumables={consumables}
          usedParts={usedParts}
          onChange={setUsedParts}
          onConsumablesChange={setConsumables}
          machineModel={machineModel}
          productGroup={machineModel}
          status={log.status}
          creditById={creditById}
          disabled={locked}
          onSessionCreated={(id) => {
            sessionCreatedRef.current = [...sessionCreatedRef.current, id]
          }}
          onSessionLinked={(pair) => {
            sessionLinkedRef.current = [...sessionLinkedRef.current, pair]
          }}
        />

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
          <Button variant="danger" type="button" onClick={handleCancel}>취소</Button>
          <Button variant="primary" type="button" disabled={locked || loading} onClick={handleSave}>
            {loading ? '저장 중…' : '부품 저장'}
          </Button>
        </div>
      </div>
    </div>
  )
}
