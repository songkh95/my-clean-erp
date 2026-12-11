// 고객 요청 첨부 자동 삭제 (docs/QR_STICKER_PLAN.md 3.8)
// Supabase 예약 작업(pg_cron)이 하루 한 번 부른다. 기한이 지난 파일을 저장소에서 지우고 기록에 삭제 시각을 남긴다.
// 저장소 삭제가 실패하면 기록을 건드리지 않아 다음 실행 때 다시 시도한다 (기록만 지워지고 파일이 남는 일 방지).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const BUCKET = 'customer-request-files'
const BATCH = 500

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async () => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  let removed = 0
  for (let round = 0; round < 10; round++) {
    const { data, error } = await supabase.rpc('qr_expired_files', { p_org: null, p_limit: BATCH })
    if (error) return json({ ok: false, removed, error: error.message }, 500)
    const rows = (data ?? []) as { id: string; storage_path: string }[]
    if (rows.length === 0) break

    const { error: rmErr } = await supabase.storage.from(BUCKET).remove(rows.map((r) => r.storage_path))
    if (rmErr) return json({ ok: false, removed, error: rmErr.message }, 500)

    const { error: upErr } = await supabase
      .from('customer_request_files')
      .update({ deleted_at: new Date().toISOString() })
      .in(
        'id',
        rows.map((r) => r.id),
      )
    if (upErr) return json({ ok: false, removed, error: upErr.message }, 500)

    removed += rows.length
    if (rows.length < BATCH) break
  }
  return json({ ok: true, removed })
})
