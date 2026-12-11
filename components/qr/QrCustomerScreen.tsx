'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bell, BookOpen, Camera, ChevronDown, ChevronLeft, ChevronRight, Minus, Monitor, Package, Phone, Plus, Video, Wrench, X } from 'lucide-react'
import Button from '@/components/ui/Button'
import InputField from '@/components/ui/Input'
import Modal from '@/components/ui/Modal'
import { toast } from '@/components/ui/Toast'
import { getQrProgressAction, submitQrRequestAction, type QrCustomerView, type QrProgressItem, type QrSibling } from '@/app/actions/qrCustomer'
import QrProgressView from './QrProgressView'
import { REQUEST_TYPE_LABEL, TONER_OPTIONS, type QrRequestType, type TonerColor } from '@/utils/qrCustomerText'
import {
  MAX_PHOTOS,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_SEC,
  readVideoDuration,
  resizePhoto,
  uploadRequestFiles,
  videoMime,
  type PendingFile,
  type UploadOutcome,
} from '@/utils/qrUpload'
import base from './QrStaffScreen.module.css'
import styles from './QrCustomerScreen.module.css'

type Mode = 'home' | QrRequestType | 'manual' | 'progress' | 'done'

type Done = { requestNo: string; type: QrRequestType; test: boolean; upload: UploadOutcome | null; fileCount: number }

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`

function formatPhone(raw: string) {
  const d = raw.replace(/\D/g, '').slice(0, 11)
  if (d.length < 4) return d
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
}

const phoneOk = (v: string) => /^01[016789]\d{7,8}$/.test(v.replace(/\D/g, ''))

/**
 * 로그인하지 않은 고객이 QR을 찍었을 때 보는 화면 (docs/QR_STICKER_PLAN.md 3.1~3.4).
 * preview: 직원이 로그인한 채로 미리 보는 경우. 이때 보낸 요청은 시험 접수로 저장된다.
 */
export default function QrCustomerScreen({ view, preview = false }: { view: QrCustomerView; preview?: boolean }) {
  const [mode, setMode] = useState<Mode>('home')
  const [done, setDone] = useState<Done | null>(null)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [progress, setProgress] = useState<{ open: number; items: QrProgressItem[] } | null>(null)
  const progressCode = view.status === 'unknown' || view.status === 'retired' ? '' : view.code

  const loadProgress = useCallback(async () => {
    if (!progressCode) return
    const res = await getQrProgressAction(progressCode)
    if (res.ok) setProgress({ open: res.open, items: res.items })
  }, [progressCode])

  useEffect(() => {
    if (!progressCode) return
    let alive = true
    getQrProgressAction(progressCode).then((res) => {
      if (alive && res.ok) setProgress({ open: res.open, items: res.items })
    })
    return () => {
      alive = false
    }
  }, [progressCode])

  // 휴대폰 뒤로 가기로 화면을 떠나지 않고 처음 화면으로 돌아오게
  useEffect(() => {
    const onPop = () => setMode((m) => (m === 'home' || m === 'done' ? m : 'home'))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const go = (m: Mode) => {
    if (m !== 'home' && m !== 'done' && mode === 'home') window.history.pushState({ qr: m }, '')
    setMode(m)
    window.scrollTo(0, 0)
  }
  const back = () => {
    if (window.history.state?.qr) window.history.back()
    else setMode('home')
  }

  if (view.status === 'unknown') {
    return (
      <div className={base.page}>
        <header className={base.header}>
          <div className={base.headerText}>
            <h1 className={base.title}>확인할 수 없는 QR</h1>
          </div>
        </header>
        {preview && <PreviewNote code="" />}
        <p className={base.note}>등록되지 않은 QR입니다. 스티커에 적힌 고객센터로 연락해 주세요.</p>
      </div>
    )
  }

  const { company, code } = view
  const machine = view.status === 'assigned' ? view.machine : null
  const canRequest = view.status !== 'retired'

  const title =
    mode === 'home' || mode === 'done'
      ? (machine?.hasClient ? machine.clientName : company.name) || '고객 요청'
      : mode === 'manual'
        ? '매뉴얼'
        : mode === 'progress'
          ? '진행상황'
          : REQUEST_TYPE_LABEL[mode]

  return (
    <div className={base.page}>
      <header className={base.header}>
        {mode !== 'home' && mode !== 'done' ? (
          <button type="button" className={styles.backBtn} onClick={back} aria-label="뒤로">
            <ChevronLeft size="1.25em" strokeWidth={1.5} aria-hidden />
          </button>
        ) : null}
        <div className={base.headerText}>
          <h1 className={base.title}>{title}</h1>
          <p className={base.subtitle}>QR {code}</p>
        </div>
        {progress && mode !== 'progress' ? (
          <button
            type="button"
            className={styles.bellBtn}
            onClick={() => go('progress')}
            aria-label={progress.open > 0 ? `진행상황, 진행 중 ${progress.open}건` : '진행상황'}
          >
            <Bell size="1.25em" strokeWidth={1.5} aria-hidden />
            {progress.open > 0 ? <span className={styles.bellCount}>{progress.open}</span> : null}
          </button>
        ) : null}
      </header>

      {preview && <PreviewNote code={code} />}

      {mode === 'home' && (
        <>
          {view.status === 'retired' ? (
            <p className={base.warn}>사용할 수 없는 QR입니다. 아래 고객센터로 연락해 주세요.</p>
          ) : machine ? (
            <section className={base.card}>
              <dl className={base.info}>
                <MachineRow
                  key={code}
                  value={machine.modelName || '-'}
                  siblings={view.status === 'assigned' ? view.siblings : []}
                  preview={preview}
                />
                {machine.installLocation ? <Row label="위치" value={machine.installLocation} /> : null}
              </dl>
              <p className={styles.small}>기계 정보가 다르면 요청하기 전에 고객센터로 알려 주세요.</p>
            </section>
          ) : (
            <p className={base.note}>아직 기계가 등록되지 않은 QR입니다. 요청할 때 회사명을 함께 적어 주세요.</p>
          )}

          {canRequest && (
            <nav className={styles.menu} aria-label="요청 종류">
              <MenuRow icon={<Package size="1.25em" strokeWidth={1.5} aria-hidden />} label="토너 배송" hint="필요한 색과 수량을 고릅니다" onClick={() => go('toner')} />
              <MenuRow icon={<Wrench size="1.25em" strokeWidth={1.5} aria-hidden />} label="A/S 요청" hint="고장 증상과 사진·영상을 보냅니다" onClick={() => go('as')} />
              <MenuRow icon={<Monitor size="1.25em" strokeWidth={1.5} aria-hidden />} label="PC 원격 지원" hint="인쇄·스캔 설정 등 PC 문제" onClick={() => go('remote')} />
              {machine && (
                <MenuRow icon={<BookOpen size="1.25em" strokeWidth={1.5} aria-hidden />} label="매뉴얼" hint="사용법과 간단한 해결 방법" onClick={() => go('manual')} />
              )}
            </nav>
          )}
        </>
      )}

      {mode === 'progress' && progress && <QrProgressView code={code} items={progress.items} preview={preview} />}

      {mode === 'manual' && view.status === 'assigned' && (
        <section>
          {view.manuals.length === 0 ? (
            <p className={base.note}>등록된 매뉴얼이 없습니다.</p>
          ) : (
            <ul className={styles.manuals}>
              {view.manuals.map((m) => (
                <li key={m.id} className={styles.manual}>
                  {m.url ? (
                    <a href={m.url} target="_blank" rel="noopener noreferrer" className={styles.manualTitle}>
                      {m.title}
                      <ChevronRight size="1em" strokeWidth={1.5} aria-hidden />
                    </a>
                  ) : (
                    <div className={styles.manualTitle}>{m.title}</div>
                  )}
                  {m.body ? <p className={styles.manualBody}>{m.body}</p> : null}
                </li>
              ))}
            </ul>
          )}
          <p className={base.note}>해결되지 않으면 A/S를 요청해 주세요.</p>
          <Button variant="secondary" className={base.saveBtn} onClick={() => setMode('as')}>
            A/S 요청
          </Button>
        </section>
      )}

      {(mode === 'toner' || mode === 'as' || mode === 'remote') && (
        <RequestForm
          key={mode}
          type={mode}
          code={code}
          needCompany={!machine?.hasClient}
          consentText={company.consent}
          preview={preview}
          onPrivacy={() => setPrivacyOpen(true)}
          onDone={(d) => {
            setDone(d)
            // 폼에서 쌓인 기록은 비워 두고 완료 화면으로
            if (window.history.state?.qr) window.history.replaceState(null, '')
            setMode('done')
            loadProgress()
            window.scrollTo(0, 0)
          }}
        />
      )}


      {mode === 'done' && done && (
        <section>
          <p className={styles.doneLabel}>{done.test ? '시험 접수 번호' : '접수 번호'}</p>
          <p className={styles.doneNo}>{done.requestNo}</p>
          <p className={base.note}>
            {REQUEST_TYPE_LABEL[done.type]}이 접수되었습니다. 담당자가 확인한 뒤 연락드립니다. 처리 상황은 오른쪽 위 알림 아이콘에서 볼 수 있습니다.
            {company.hours ? ` 영업시간(${company.hours}) 외에 접수한 요청은 다음 영업일에 확인합니다.` : ''}
          </p>
          {done.upload && done.upload.failed > 0 ? (
            <p className={base.warn}>
              첨부 {done.fileCount}개 중 {done.upload.failed}개는 {done.upload.reason ?? '문제가 생겨서'} 올리지 못했습니다. 요청은 정상
              접수되었습니다. 필요하면 담당자가 연락드릴 때 보내 주세요.
            </p>
          ) : done.upload && done.upload.uploaded > 0 ? (
            <p className={base.note}>첨부 {done.upload.uploaded}개를 함께 보냈습니다.</p>
          ) : null}
          {done.test ? <p className={styles.small}>직원 미리보기에서 보낸 요청이라 시험 접수로 저장되었습니다.</p> : null}
          <div className={base.actions}>
            {company.phone ? (
              <a href={`tel:${company.phone.replace(/[^\d+]/g, '')}`} className={styles.callBtn}>
                <Phone size="1em" strokeWidth={1.5} aria-hidden />
                고객센터 전화 {company.phone}
              </a>
            ) : null}
            <Button variant="secondary" className={base.saveBtn} onClick={() => setMode('home')}>
              처음으로
            </Button>
          </div>
        </section>
      )}

      <Modal
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        title="개인정보 처리방침"
        footer={
          <Button variant="secondary" onClick={() => setPrivacyOpen(false)}>
            닫기
          </Button>
        }
      >
        <p className={styles.privacy}>{company.privacy}</p>
      </Modal>

      <footer className={styles.footer}>
        {company.name ? <div className={styles.footerName}>{company.name}</div> : null}
        {company.phone ? (
          <a href={`tel:${company.phone.replace(/[^\d+]/g, '')}`} className={styles.footerLink}>
            고객센터 {company.phone}
          </a>
        ) : null}
        {company.hours ? <div>영업시간 {company.hours}</div> : null}
        <button type="button" className={styles.footerLink} onClick={() => setPrivacyOpen(true)}>
          개인정보 처리방침
        </button>
        {!preview ? (
          <Link href={`/login?next=${encodeURIComponent(`/q/${code}`)}`} className={styles.footerLink}>
            직원 로그인
          </Link>
        ) : null}
      </footer>
    </div>
  )
}

function PreviewNote({ code }: { code: string }) {
  return (
    <div className={base.preview}>
      직원 미리보기: 로그인하지 않은 고객에게 이렇게 보입니다. 여기서 보낸 요청은 시험 접수로 저장됩니다.
      {code ? (
        <>
          {' '}
          <Link href={`/q/${code}`} className={styles.inlineLink}>
            직원 화면으로 돌아가기
          </Link>
        </>
      ) : null}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className={base.infoRow}>
      <dt className={base.infoLabel}>{label}</dt>
      <dd className={base.infoValue}>{value}</dd>
    </div>
  )
}

/** 기계 줄. 같은 거래처에 QR이 붙은 다른 기계가 있으면 아래 화살표로 골라 그 QR 화면으로 간다 */
function MachineRow({ value, siblings, preview }: { value: string; siblings: QrSibling[]; preview: boolean }) {
  const [open, setOpen] = useState(false)
  if (siblings.length === 0) return <Row label="기계" value={value} />
  return (
    <div className={base.infoRow}>
      <dt className={base.infoLabel}>기계</dt>
      <dd className={base.infoValue}>
        <button type="button" className={styles.machineToggle} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${value}, 같은 거래처의 다른 기계 고르기`}>
          <span>{value}</span>
          <ChevronDown size="1em" strokeWidth={1.5} aria-hidden className={open ? styles.chevronUp : undefined} />
        </button>
        {open && (
          <ul className={styles.siblings}>
            {siblings.map((m) => (
              <li key={m.code}>
                <Link href={`/q/${m.code}${preview ? '?view=customer' : ''}`} className={styles.sibling}>
                  <span>{m.modelName || '기계'}</span>
                  {m.installLocation ? <span className={styles.siblingSub}>{m.installLocation}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </dd>
    </div>
  )
}

function MenuRow({ icon, label, hint, onClick }: { icon: React.ReactNode; label: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.menuRow} onClick={onClick}>
      <span className={styles.menuIcon}>{icon}</span>
      <span className={styles.menuText}>
        <span className={styles.menuLabel}>{label}</span>
        <span className={styles.menuHint}>{hint}</span>
      </span>
      <ChevronRight size="1.1em" strokeWidth={1.5} aria-hidden className={styles.menuChevron} />
    </button>
  )
}

// ── 요청 입력 ──────────────────────────────────────────────────────────

type Errors = Partial<Record<'toner' | 'content' | 'company' | 'name' | 'phone' | 'consent' | 'files', string>>

function RequestForm({
  type,
  code,
  needCompany,
  consentText,
  preview,
  onPrivacy,
  onDone,
}: {
  type: QrRequestType
  code: string
  needCompany: boolean
  consentText: string
  preview: boolean
  onPrivacy: () => void
  onDone: (d: Done) => void
}) {
  const [key] = useState(newKey)
  const [toner, setToner] = useState<Partial<Record<TonerColor, number>>>({})
  const [content, setContent] = useState('')
  const [company, setCompany] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [consent, setConsent] = useState(false)
  const [website, setWebsite] = useState('')
  const [files, setFiles] = useState<PendingFile[]>([])
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const videoInput = useRef<HTMLInputElement>(null)
  const filesRef = useRef(files)

  // 화면을 떠날 때 미리보기 주소 정리
  useEffect(() => {
    filesRef.current = files
  }, [files])
  useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl)), [])

  const etcPicked = toner.etc !== undefined
  const photos = files.filter((f) => f.kind === 'image')
  const video = files.find((f) => f.kind === 'video')

  const toggleToner = (c: TonerColor) =>
    setToner((t) => {
      const next = { ...t }
      if (next[c] !== undefined) delete next[c]
      else next[c] = c === 'etc' ? 0 : 1
      return next
    })

  const setQty = (c: TonerColor, q: number) => setToner((t) => ({ ...t, [c]: Math.min(20, Math.max(1, q)) }))

  const addPhotos = async (list: FileList | null) => {
    if (!list?.length) return
    const room = MAX_PHOTOS - photos.length
    const picked = Array.from(list).slice(0, room)
    if (list.length > room) toast(`사진은 ${MAX_PHOTOS}장까지 보낼 수 있습니다.`)
    const added: PendingFile[] = []
    for (const file of picked) {
      try {
        const blob = await resizePhoto(file)
        added.push({ id: newKey(), kind: 'image', blob, name: file.name, previewUrl: URL.createObjectURL(blob), durationSec: null })
      } catch (e) {
        toast(e instanceof Error ? e.message : '사진을 추가하지 못했습니다.')
      }
    }
    setFiles((f) => [...f, ...added])
  }

  const addVideo = async (list: FileList | null) => {
    const file = list?.[0]
    if (!file) return
    const mime = videoMime(file)
    if (!mime) {
      toast('이 형식의 영상은 보낼 수 없습니다. 휴대폰 카메라로 찍은 영상을 골라 주세요.')
      return
    }
    if (file.size > MAX_VIDEO_BYTES) {
      toast('영상은 50MB까지 보낼 수 있습니다. 30초 안으로 짧게 찍어 주세요.')
      return
    }
    const sec = await readVideoDuration(file)
    if (sec != null && sec > MAX_VIDEO_SEC + 0.5) {
      toast(`영상은 ${MAX_VIDEO_SEC}초까지 보낼 수 있습니다.`)
      return
    }
    const blob = new Blob([file], { type: mime })
    setFiles((f) => [
      ...f.filter((x) => x.kind !== 'video'),
      { id: newKey(), kind: 'video', blob, name: file.name, previewUrl: URL.createObjectURL(blob), durationSec: sec },
    ])
  }

  const removeFile = (id: string) =>
    setFiles((f) => {
      const hit = f.find((x) => x.id === id)
      if (hit) URL.revokeObjectURL(hit.previewUrl)
      return f.filter((x) => x.id !== id)
    })

  const validate = (): Errors => {
    const e: Errors = {}
    if (type === 'toner' && Object.keys(toner).length === 0) e.toner = '필요한 토너를 골라 주세요.'
    if (type === 'toner' && etcPicked && !content.trim()) e.content = '기타를 골랐다면 필요한 소모품을 적어 주세요.'
    if (type !== 'toner' && !content.trim()) e.content = type === 'as' ? '고장 증상을 적어 주세요.' : '도움이 필요한 내용을 적어 주세요.'
    if (needCompany && !company.trim()) e.company = '회사명을 적어 주세요.'
    if (!name.trim()) e.name = '이름을 적어 주세요.'
    if (!phoneOk(phone)) e.phone = '휴대폰 번호를 확인해 주세요.'
    if (!consent) e.consent = '개인정보 수집·이용에 동의해야 접수할 수 있습니다.'
    return e
  }

  const submit = async () => {
    if (busy) return
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length > 0) {
      toast('입력하지 않은 칸이 있습니다.')
      return
    }
    setBusy(true)
    setProgress('접수하는 중')
    const res = await submitQrRequestAction({
      code,
      type,
      toner: (Object.entries(toner) as [TonerColor, number][]).map(([color, qty]) => (color === 'etc' ? { color } : { color, qty })),
      name,
      phone,
      content,
      company,
      consent,
      key,
      test: preview,
      website,
    })
    if (!res.ok) {
      setBusy(false)
      setProgress(null)
      toast(res.message)
      return
    }
    let upload: UploadOutcome | null = null
    if (type === 'as' && files.length > 0 && res.id) {
      setProgress(`첨부 보내는 중 0/${files.length}`)
      upload = await uploadRequestFiles(res.id, res.uploadToken, files, (n) => setProgress(`첨부 보내는 중 ${n}/${files.length}`))
    }
    onDone({ requestNo: res.requestNo, type, test: res.test, upload, fileCount: files.length })
  }

  return (
    <form
      className={styles.form}
      onSubmit={(ev) => {
        ev.preventDefault()
        submit()
      }}
      noValidate
    >
      {type === 'toner' && (
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>필요한 토너</legend>
          <ul className={styles.tonerList}>
            {TONER_OPTIONS.map((o) => {
              const on = toner[o.color] !== undefined
              return (
                <li key={o.color} className={styles.tonerRow}>
                  <label className={styles.check}>
                    <input type="checkbox" checked={on} onChange={() => toggleToner(o.color)} />
                    <span>{o.label}</span>
                  </label>
                  {on && o.color !== 'etc' ? (
                    <div className={styles.qty}>
                      <button type="button" className={styles.qtyBtn} onClick={() => setQty(o.color, (toner[o.color] ?? 1) - 1)} aria-label={`${o.label} 수량 줄이기`}>
                        <Minus size="1em" strokeWidth={1.5} aria-hidden />
                      </button>
                      <span className={styles.qtyValue}>{toner[o.color]}개</span>
                      <button type="button" className={styles.qtyBtn} onClick={() => setQty(o.color, (toner[o.color] ?? 1) + 1)} aria-label={`${o.label} 수량 늘리기`}>
                        <Plus size="1em" strokeWidth={1.5} aria-hidden />
                      </button>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
          {errors.toner ? <p className={styles.error}>{errors.toner}</p> : null}
        </fieldset>
      )}

      <InputField
        as="textarea"
        rows={type === 'toner' ? 2 : 4}
        label={type === 'toner' ? (etcPicked ? '필요한 소모품 (필수)' : '요청 내용 (선택)') : type === 'as' ? '고장 증상' : '도움이 필요한 내용'}
        placeholder={
          type === 'toner'
            ? etcPicked
              ? '예: 스테이플 심 2통'
              : '전달할 내용이 있으면 적어 주세요'
            : type === 'as'
              ? '예: 복사하면 세로로 검은 줄이 생겨요'
              : '예: 새 PC에서 스캔이 안 돼요'
        }
        value={content}
        maxLength={2000}
        onChange={(ev) => setContent(ev.target.value)}
        error={errors.content}
      />

      {type === 'as' && (
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>사진·영상 (선택)</legend>
          <p className={styles.small}>
            사진 {MAX_PHOTOS}장, 영상 1개({MAX_VIDEO_SEC}초)까지 보낼 수 있습니다. 증상이 보이게 찍어 주시면 빨리 해결할 수 있습니다.
          </p>
          {files.length > 0 && (
            <ul className={styles.thumbs}>
              {files.map((f) => (
                <li key={f.id} className={styles.thumb}>
                  {f.kind === 'image' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.previewUrl} alt="첨부 사진" />
                  ) : (
                    <video src={f.previewUrl} muted playsInline preload="metadata" />
                  )}
                  <button type="button" className={styles.thumbRemove} onClick={() => removeFile(f.id)} aria-label="첨부 빼기">
                    <X size="1em" strokeWidth={1.5} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className={styles.attachBtns}>
            <Button type="button" variant="secondary" onClick={() => photoInput.current?.click()} disabled={photos.length >= MAX_PHOTOS || busy}>
              <Camera size="1em" strokeWidth={1.5} aria-hidden />
              사진 {photos.length}/{MAX_PHOTOS}
            </Button>
            <Button type="button" variant="secondary" onClick={() => videoInput.current?.click()} disabled={busy}>
              <Video size="1em" strokeWidth={1.5} aria-hidden />
              {video ? '영상 바꾸기' : '영상'}
            </Button>
          </div>
          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(ev) => {
              addPhotos(ev.target.files)
              ev.target.value = ''
            }}
          />
          <input
            ref={videoInput}
            type="file"
            accept="video/*"
            hidden
            onChange={(ev) => {
              addVideo(ev.target.files)
              ev.target.value = ''
            }}
          />
        </fieldset>
      )}

      {needCompany && (
        <InputField label="회사명" value={company} maxLength={60} onChange={(ev) => setCompany(ev.target.value)} error={errors.company} autoComplete="organization" />
      )}
      <InputField label="이름" value={name} maxLength={30} onChange={(ev) => setName(ev.target.value)} error={errors.name} autoComplete="name" />
      <InputField
        label="휴대폰 번호"
        type="tel"
        inputMode="numeric"
        placeholder="010-0000-0000"
        value={phone}
        onChange={(ev) => setPhone(formatPhone(ev.target.value))}
        error={errors.phone}
        autoComplete="tel"
      />

      {/* 사람에게는 보이지 않는 칸 (봇 거르기) */}
      <div className={styles.trap} aria-hidden>
        <label>
          웹사이트
          <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(ev) => setWebsite(ev.target.value)} />
        </label>
      </div>

      <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>개인정보 수집·이용 동의</legend>
        <p className={styles.consentText}>{consentText}</p>
        <label className={styles.check}>
          <input type="checkbox" checked={consent} onChange={(ev) => setConsent(ev.target.checked)} />
          <span>동의합니다 (필수)</span>
        </label>
        <button type="button" className={styles.inlineLink} onClick={onPrivacy}>
          개인정보 처리방침 보기
        </button>
        {errors.consent ? <p className={styles.error}>{errors.consent}</p> : null}
      </fieldset>

      <div className={base.saveBar}>
        <Button type="submit" className={base.saveBtn} disabled={busy}>
          {progress ?? (preview ? '시험 접수하기' : '접수하기')}
        </Button>
      </div>
    </form>
  )
}
