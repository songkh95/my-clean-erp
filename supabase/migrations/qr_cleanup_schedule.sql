-- 고객 요청 첨부 자동 삭제 예약 (docs/QR_STICKER_PLAN.md 3.8)
-- Edge Function qr-cleanup (supabase/functions/qr-cleanup) 을 매일 03:00 (한국 시간) = 18:00 UTC 에 부른다.
-- 부를 때는 공개 anon 키를 쓴다. 함수는 기한이 지난 첨부만 지우므로 누가 불러도 해가 없다.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'qr-cleanup-daily';

select cron.schedule(
  'qr-cleanup-daily',
  '0 18 * * *',
  $job$
  select net.http_post(
    url := 'https://ukihdffhgqpsdtdenuwx.supabase.co/functions/v1/qr-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <NEXT_PUBLIC_SUPABASE_ANON_KEY>'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $job$
);
