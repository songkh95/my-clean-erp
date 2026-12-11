'use client'

import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import Button from '@/components/ui/Button'
import InputField from '@/components/ui/Input'
import Select from '@/components/ui/Select'
import Table from '@/components/ui/Table'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toast } from '@/components/ui/Toast'
import { deleteQrManualAction, listQrManualsAction, saveQrManualAction, type QrManualItem } from '@/app/actions/qrCustomer'
import styles from './QrStickerAdmin.module.css'

type Form = { id?: string; modelName: string; title: string; url: string; body: string; isActive: boolean }

const EMPTY: Form = { modelName: '', title: '', url: '', body: '', isActive: true }

/** 고객 화면 [매뉴얼]에 보이는 목록. 모델을 고르면 그 모델 기계에만, 공통은 모든 기계에 보인다 */
export default function QrManualPanel() {
  const confirm = useConfirm()
  const [items, setItems] = useState<QrManualItem[]>([])
  const [models, setModels] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<Form | null>(null)
  const [saving, setSaving] = useState(false)

  const apply = useCallback((res: Awaited<ReturnType<typeof listQrManualsAction>>) => {
    setLoading(false)
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    setItems(res.items)
    setModels(res.models)
  }, [])

  const load = useCallback(async () => apply(await listQrManualsAction()), [apply])

  useEffect(() => {
    let alive = true
    listQrManualsAction().then((res) => {
      if (alive) apply(res)
    })
    return () => {
      alive = false
    }
  }, [apply])

  const save = async () => {
    if (!form) return
    setSaving(true)
    const res = await saveQrManualAction(form)
    setSaving(false)
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast(form.id ? '매뉴얼을 고쳤습니다.' : '매뉴얼을 추가했습니다.')
    setForm(null)
    await load()
  }

  const remove = async (m: QrManualItem) => {
    const ok = await confirm({ title: `「${m.title}」을 삭제할까요?`, description: '고객 화면에서 바로 사라집니다.', confirmLabel: '삭제', danger: true })
    if (!ok) return
    const res = await deleteQrManualAction(m.id)
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast('삭제했습니다.')
    await load()
  }

  // 지금은 기계가 없는 모델로 등록된 매뉴얼도 고를 수 있게
  const modelOptions = [...new Set([...models, ...(form?.modelName ? [form.modelName] : [])])].sort((a, b) => a.localeCompare(b, 'ko'))

  return (
    <div className={styles.body}>
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>매뉴얼</h2>
          <Button variant="secondary" onClick={() => setForm({ ...EMPTY })}>
            <Plus size="1em" strokeWidth={1.5} aria-hidden />
            매뉴얼 추가
          </Button>
        </div>
        <p className={styles.note}>
          고객이 QR 화면에서 [매뉴얼]을 누르면 보입니다. 제조사 PDF·영상 링크나 짧은 안내 글을 넣으세요. 모델을 고르지 않으면 모든 기계에 보입니다.
        </p>
        {loading ? (
          <EmptyState>불러오는 중</EmptyState>
        ) : items.length === 0 ? (
          <EmptyState>등록된 매뉴얼이 없습니다.</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>모델</th>
                <th>제목</th>
                <th>내용</th>
                <th className="center">상태</th>
                <th className="num" aria-label="동작" />
              </tr>
            </thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id}>
                  <td>{m.modelName ?? <span className={styles.muted}>공통</span>}</td>
                  <td>{m.title}</td>
                  <td className={styles.muted}>{m.url ? '링크' : ''}{m.url && m.body ? ' · ' : ''}{m.body ? '안내 글' : ''}</td>
                  <td className="center">{m.isActive ? <Badge tone="success">보임</Badge> : <Badge tone="neutral">숨김</Badge>}</td>
                  <td className="num">
                    <Button
                      variant="ghost"
                      onClick={() =>
                        setForm({ id: m.id, modelName: m.modelName ?? '', title: m.title, url: m.url ?? '', body: m.body ?? '', isActive: m.isActive })
                      }
                    >
                      수정
                    </Button>
                    <Button variant="ghost" onClick={() => remove(m)}>
                      삭제
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? '매뉴얼 수정' : '매뉴얼 추가'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setForm(null)}>
              취소
            </Button>
            <Button variant="primary" onClick={save} disabled={saving}>
              {saving ? '저장 중…' : '저장'}
            </Button>
          </>
        }
      >
        {form && (
          <>
            <Select label="모델" value={form.modelName} onChange={(e) => setForm({ ...form, modelName: e.target.value })}>
              <option value="">공통 (모든 기계)</option>
              {modelOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
            <InputField label="제목" value={form.title} maxLength={100} placeholder="예: 용지 걸림 해결 방법" onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <InputField label="링크 (선택)" value={form.url} placeholder="https://" onChange={(e) => setForm({ ...form, url: e.target.value })} />
            <InputField
              as="textarea"
              rows={5}
              label="안내 글 (선택)"
              value={form.body}
              maxLength={2000}
              hint="링크나 안내 글 중 하나는 넣어야 합니다."
              onChange={(e) => setForm({ ...form, body: e.target.value })}
            />
            <Select label="고객 화면" value={form.isActive ? 'on' : 'off'} onChange={(e) => setForm({ ...form, isActive: e.target.value === 'on' })}>
              <option value="on">보임</option>
              <option value="off">숨김</option>
            </Select>
          </>
        )}
      </Modal>
    </div>
  )
}
