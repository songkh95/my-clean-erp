import { createClient } from '@/utils/supabase'

/**
 * 고객 요청 첨부 올리기 (브라우저에서만). docs/QR_STICKER_PLAN.md 3.8, 6.6
 * 1) qr_request_upload 로 허가와 경로를 받고 2) 그 경로에만 저장소에 올리고 3) qr_confirm_upload 로 완료 표시.
 * 요청 글은 이미 저장된 뒤라서, 여기서 실패해도 접수는 유지된다.
 */

export const MAX_PHOTOS = 5
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024
export const MAX_VIDEO_SEC = 30

const BUCKET = 'customer-request-files'
const VIDEO_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
}

export type PendingFile = {
  id: string
  kind: 'image' | 'video'
  blob: Blob
  name: string
  previewUrl: string
  durationSec: number | null
}

/** 사진을 긴 변 1600px JPEG로 줄인다 (폰 원본 3~5MB → 보통 300~600KB) */
export function resizePhoto(file: File, maxEdge = 1600, quality = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      URL.revokeObjectURL(url)
      if (!ctx) {
        reject(new Error('사진을 처리할 수 없습니다.'))
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('사진을 처리할 수 없습니다.'))), 'image/jpeg', quality)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('이 사진 형식은 올릴 수 없습니다.'))
    }
    img.src = url
  })
}

function extOf(name: string) {
  const m = /\.([a-z0-9]+)$/i.exec(name)
  return m ? m[1].toLowerCase() : ''
}

export function videoMime(file: File): string | null {
  if (Object.values(VIDEO_MIME).includes(file.type)) return file.type
  return VIDEO_MIME[extOf(file.name)] ?? null
}

/** 영상 길이(초). 읽지 못하면 null */
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    v.preload = 'metadata'
    const done = (sec: number | null) => {
      URL.revokeObjectURL(url)
      resolve(sec)
    }
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null)
    v.onerror = () => done(null)
    setTimeout(() => done(null), 5000)
    v.src = url
  })
}

const REASON_TEXT: Record<string, string> = {
  capacity: '저장 공간이 가득 차서',
  daily: '오늘 올릴 수 있는 용량을 넘어서',
  count: '올릴 수 있는 개수를 넘어서',
  size: '파일이 너무 커서',
  duration: '영상이 너무 길어서',
  expired: '접수 후 시간이 지나서',
  type: '이 요청에는 첨부할 수 없어서',
}

export type UploadOutcome = { uploaded: number; failed: number; reason: string | null }

export async function uploadRequestFiles(
  requestId: string,
  token: string,
  files: PendingFile[],
  onProgress?: (done: number) => void,
): Promise<UploadOutcome> {
  const supabase = createClient()
  let uploaded = 0
  let failed = 0
  let reason: string | null = null
  for (const f of files) {
    try {
      const ext = f.kind === 'image' ? 'jpg' : extOf(f.name) || 'mp4'
      const { data: grant, error } = await supabase.rpc('qr_request_upload', {
        p_request_id: requestId,
        p_token: token,
        p_kind: f.kind,
        p_size: f.blob.size,
        p_ext: ext,
        ...(f.durationSec != null ? { p_duration: Math.round(f.durationSec * 10) / 10 } : {}),
      })
      const g = (grant ?? {}) as { allowed?: boolean; reason?: string; path?: string; file_id?: string }
      if (error || !g.allowed || !g.path || !g.file_id) {
        failed++
        reason = reason ?? REASON_TEXT[g.reason ?? ''] ?? '문제가 생겨서'
        continue
      }
      const contentType = f.kind === 'image' ? 'image/jpeg' : f.blob.type || 'video/mp4'
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(g.path, f.blob, { contentType, upsert: false })
      if (upErr) {
        failed++
        reason = reason ?? '전송에 실패해서'
        continue
      }
      await supabase.rpc('qr_confirm_upload', { p_file_id: g.file_id, p_token: token })
      uploaded++
    } catch {
      failed++
      reason = reason ?? '전송에 실패해서'
    } finally {
      onProgress?.(uploaded + failed)
    }
  }
  return { uploaded, failed, reason }
}
