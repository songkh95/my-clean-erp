'use client'

import { useState } from 'react'
import { zipSync } from 'fflate'
import { Download, Trash2 } from 'lucide-react'
import Button from '@/components/ui/Button'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { toast } from '@/components/ui/Toast'
import { deleteRequestFilesAction, markFilesDownloadedAction, type RequestFile } from '@/app/actions/customerRequests'
import { daysLeft, fmtDate } from '@/utils/customerRequestLabels'
import styles from './CustomerRequestInbox.module.css'

const safe = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || '요청'

const fmtSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))}KB` : `${(b / 1024 / 1024).toFixed(1)}MB`)

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/**
 * 고객 요청 첨부: 골라서 내려받기 → 삭제 (docs/QR_STICKER_PLAN.md 3.8).
 * 1개는 그 파일 그대로, 여러 개는 ZIP 하나. 파일 이름은 거래처_접수번호_01.jpg
 */
export default function RequestFiles({
  files,
  clientName,
  requestNo,
  onChanged,
}: {
  files: RequestFile[]
  clientName: string
  requestNo: string
  onChanged: () => Promise<void>
}) {
  const confirm = useConfirm()
  const live = files.filter((f) => !f.deletedAt)
  const gone = files.filter((f) => f.deletedAt)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)

  const nameOf = (f: RequestFile) => {
    const no = String(files.indexOf(f) + 1).padStart(2, '0')
    return `${safe(clientName)}_${safe(requestNo)}_${no}.${f.ext}`
  }

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const allOn = live.length > 0 && live.every((f) => picked.has(f.id))
  const targets = live.filter((f) => picked.has(f.id))

  const download = async () => {
    if (targets.length === 0) return
    setBusy('download')
    try {
      const blobs = await Promise.all(
        targets.map(async (f) => {
          if (!f.url) throw new Error('파일 주소가 없습니다. 창을 다시 열어 주세요.')
          const res = await fetch(f.url)
          if (!res.ok) throw new Error('파일을 받지 못했습니다. 창을 다시 열어 주세요.')
          return { f, blob: await res.blob() }
        }),
      )
      if (blobs.length === 1) {
        saveBlob(blobs[0].blob, nameOf(blobs[0].f))
      } else {
        const entries: Record<string, Uint8Array> = {}
        for (const { f, blob } of blobs) entries[nameOf(f)] = new Uint8Array(await blob.arrayBuffer())
        // 사진·영상은 이미 압축되어 있어 묶기만 한다
        const zipped = zipSync(entries, { level: 0 })
        saveBlob(new Blob([zipped.slice().buffer], { type: 'application/zip' }), `${safe(clientName)}_${safe(requestNo)}.zip`)
      }
      await markFilesDownloadedAction(targets.map((f) => f.id))
      toast(`${targets.length}개를 내려받았습니다.`)
      await onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '내려받지 못했습니다.')
    } finally {
      setBusy(null)
    }
  }

  const remove = async () => {
    if (targets.length === 0) return
    const notDownloaded = targets.filter((f) => !f.downloadedAt).length
    const ok = await confirm({
      title: `선택한 ${targets.length}개 파일을 삭제할까요?`,
      description: [
        '삭제하면 되돌릴 수 없습니다. 요청 기록에는 삭제했다는 흔적만 남습니다.',
        notDownloaded > 0 ? `이 중 ${notDownloaded}개는 아직 내려받지 않았습니다.` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      confirmLabel: '삭제',
      danger: true,
    })
    if (!ok) return
    setBusy('delete')
    const res = await deleteRequestFilesAction(targets.map((f) => f.id))
    setBusy(null)
    if (!res.ok) {
      toast.error(res.message)
      return
    }
    toast(`${res.count}개를 삭제했습니다.`)
    setPicked(new Set())
    await onChanged()
  }

  if (files.length === 0) return <p className={styles.muted}>첨부 없음</p>

  const goneImages = gone.filter((f) => f.kind === 'image').length
  const goneVideos = gone.filter((f) => f.kind === 'video').length
  const lastGone = gone.reduce<string | null>((m, f) => (!m || (f.deletedAt ?? '') > m ? f.deletedAt : m), null)

  return (
    <div>
      {live.length > 0 && (
        <>
          <div className={styles.fileBar}>
            <label className={styles.check}>
              <input type="checkbox" checked={allOn} onChange={() => setPicked(allOn ? new Set() : new Set(live.map((f) => f.id)))} />
              <span>전체 선택</span>
            </label>
            <Button variant="secondary" onClick={download} disabled={targets.length === 0 || busy !== null}>
              <Download size="1em" strokeWidth={1.5} aria-hidden />
              {busy === 'download' ? '받는 중…' : targets.length > 1 ? `선택 내려받기 (ZIP ${targets.length}개)` : '선택 내려받기'}
            </Button>
            <Button variant="danger" onClick={remove} disabled={targets.length === 0 || busy !== null}>
              <Trash2 size="1em" strokeWidth={1.5} aria-hidden />
              선택 삭제
            </Button>
          </div>
          <ul className={styles.files}>
            {live.map((f) => {
              const left = daysLeft(f.expiresAt)
              return (
                <li key={f.id} className={styles.file}>
                  <a href={f.url ?? undefined} target="_blank" rel="noopener noreferrer" className={styles.fileThumb} aria-label="크게 보기">
                    {f.kind === 'image' ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.url ?? ''} alt="" />
                    ) : (
                      <video src={f.url ?? undefined} muted playsInline preload="metadata" />
                    )}
                  </a>
                  <label className={styles.fileMeta}>
                    <input type="checkbox" checked={picked.has(f.id)} onChange={() => toggle(f.id)} aria-label={`${nameOf(f)} 선택`} />
                    <span className={styles.fileText}>
                      <span>
                        {f.kind === 'image' ? '사진' : `영상${f.durationSec ? ` ${Math.round(f.durationSec)}초` : ''}`}
                        <span className={styles.muted}> · {fmtSize(f.sizeBytes)}</span>
                      </span>
                      <span className={left <= 3 ? styles.warnText : styles.muted}>{left === 0 ? '오늘 자동 삭제' : `${left}일 후 자동 삭제`}</span>
                      {f.downloadedAt ? (
                        <span className={styles.muted}>
                          내려받음 {fmtDate(f.downloadedAt)}
                          {f.downloadedByName ? ` ${f.downloadedByName}` : ''}
                        </span>
                      ) : null}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {gone.length > 0 && (
        <p className={styles.muted}>
          {[goneImages ? `사진 ${goneImages}장` : '', goneVideos ? `영상 ${goneVideos}개` : ''].filter(Boolean).join(' · ')} ({fmtDate(lastGone)} 삭제됨)
        </p>
      )}
    </div>
  )
}
