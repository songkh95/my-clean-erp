-- 기기 QR 스티커 4단계 (요청함, 첨부 정리, 고객 진행상황) — docs/QR_STICKER_PLAN.md 3.2, 3.4, 3.8

-- ── 1. 표 보강 ──────────────────────────────────────────────────────────
-- 고객 진행상황 상세: 휴대폰 끝 4자리를 5번 틀리면 10분 잠금
alter table public.customer_requests add column if not exists progress_fail_count integer not null default 0;
alter table public.customer_requests add column if not exists progress_locked_until timestamptz;

create index if not exists customer_requests_org_status_idx on public.customer_requests (organization_id, status, created_at desc);
create index if not exists customer_requests_client_recent_idx on public.customer_requests (client_id, created_at desc);
create index if not exists customer_request_files_request_idx on public.customer_request_files (request_id);

-- 시험 접수만 직원이 지울 수 있다 (실제 요청 기록은 남긴다)
drop policy if exists "customer_requests_delete_test" on public.customer_requests;
create policy "customer_requests_delete_test" on public.customer_requests for delete to authenticated
  using (organization_id = (select get_my_org_id()) and is_test);

-- ── 2. 상태가 바뀔 때: 시각 기록, 첨부 삭제 예정일 조정 (계획 3.8) ─────
create or replace function public.customer_request_status_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_after integer;
  v_max integer;
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    new.status_changed_at := now();
    select coalesce(retain_days_after_done, 7), coalesce(retain_days_max, 30) into v_after, v_max
    from qr_settings where organization_id = new.organization_id;
    v_after := coalesce(v_after, 7);
    v_max := coalesce(v_max, 30);

    if new.status = 'done' then
      new.done_at := now();
      -- 완료 후 7일, 단 처음 정한 최대 기한보다 늦추지 않는다
      update customer_request_files
        set expires_at = least(created_at + make_interval(days => v_max), now() + make_interval(days => v_after))
        where request_id = new.id and deleted_at is null;
    elsif new.status = 'canceled' then
      new.done_at := null;
      -- 취소(장난·중복)는 바로 지울 대상으로
      update customer_request_files set expires_at = now()
        where request_id = new.id and deleted_at is null;
    else
      new.done_at := null;
      if old.status in ('done', 'canceled') then
        update customer_request_files set expires_at = created_at + make_interval(days => v_max)
          where request_id = new.id and deleted_at is null;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists customer_request_status_changed on public.customer_requests;
create trigger customer_request_status_changed
  before update on public.customer_requests
  for each row execute function public.customer_request_status_changed();

revoke all on function public.customer_request_status_changed() from public, anon, authenticated;

-- ── 3. 고객 진행상황 (로그인 없음) ──────────────────────────────────────
-- 범위: 연결된 QR이면 그 거래처의 요청, 아니면 그 QR로 들어온 요청. 최근 90일, 취소 제외.
-- 목록은 요약만. 연락처는 돌려주지 않는다. 시험 접수는 같은 조직 직원에게만 보인다.
create or replace function public.qr_progress_scope(p_code text)
returns table (organization_id uuid, client_id uuid, code text, staff boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tag qr_tags%rowtype;
  v_client uuid;
begin
  select * into v_tag from qr_tags t where t.code = upper(trim(coalesce(p_code, '')));
  if not found or v_tag.status = 'retired' then
    return;
  end if;
  if v_tag.status = 'assigned' then
    select i.client_id into v_client from inventory i where i.id = v_tag.inventory_id and coalesce(i.is_deleted, false) = false;
  end if;
  return query select v_tag.organization_id, v_client, v_tag.code, coalesce(get_my_org_id() = v_tag.organization_id, false);
end;
$$;

create or replace function public.qr_progress_list(p_code text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s record;
  v_items json;
  v_open integer;
begin
  select * into s from qr_progress_scope(p_code);
  if s.organization_id is null then
    return json_build_object('ok', false);
  end if;

  with req as (
    select r.*
    from customer_requests r
    where r.organization_id = s.organization_id
      and r.status <> 'canceled'
      and r.created_at > now() - interval '90 days'
      and (s.staff or not r.is_test)
      and case when s.client_id is not null then r.client_id = s.client_id else r.qr_code = s.code end
    order by r.created_at desc
    limit 50
  )
  select
    coalesce(json_agg(json_build_object(
      'id', id,
      'created_at', created_at,
      'type', request_type,
      'toner', toner_items,
      'location', coalesce(nullif(install_location, ''), machine_label, ''),
      'status', status,
      'scheduled_date', scheduled_date,
      'name', case
        when char_length(coalesce(requester_name, '')) <= 1 then coalesce(requester_name, '')
        when char_length(requester_name) = 2 then left(requester_name, 1) || '*'
        else left(requester_name, 1) || repeat('*', char_length(requester_name) - 2) || right(requester_name, 1)
      end,
      'test', is_test
    ) order by created_at desc), '[]'::json),
    count(*) filter (where status <> 'done')
  into v_items, v_open
  from req;

  return json_build_object('ok', true, 'open', coalesce(v_open, 0), 'items', v_items);
end;
$$;

create or replace function public.qr_progress_detail(p_code text, p_request_id uuid, p_last4 text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
  v_req customer_requests%rowtype;
  v_files json;
begin
  select * into s from qr_progress_scope(p_code);
  if s.organization_id is null then
    return json_build_object('ok', false, 'reason', 'scope');
  end if;

  select * into v_req from customer_requests r
  where r.id = p_request_id
    and r.organization_id = s.organization_id
    and r.status <> 'canceled'
    and r.created_at > now() - interval '90 days'
    and (s.staff or not r.is_test)
    and case when s.client_id is not null then r.client_id = s.client_id else r.qr_code = s.code end
  for update;
  if not found then
    return json_build_object('ok', false, 'reason', 'scope');
  end if;

  if v_req.progress_locked_until is not null and v_req.progress_locked_until > now() then
    return json_build_object('ok', false, 'reason', 'locked',
      'minutes', ceil(extract(epoch from v_req.progress_locked_until - now()) / 60));
  end if;

  if coalesce(p_last4, '') !~ '^[0-9]{4}$' or right(coalesce(v_req.requester_phone, ''), 4) <> p_last4 then
    if v_req.progress_fail_count + 1 >= 5 then
      update customer_requests set progress_fail_count = 0, progress_locked_until = now() + interval '10 minutes' where id = v_req.id;
      return json_build_object('ok', false, 'reason', 'locked', 'minutes', 10);
    end if;
    update customer_requests set progress_fail_count = progress_fail_count + 1 where id = v_req.id;
    return json_build_object('ok', false, 'reason', 'wrong', 'left', 5 - (v_req.progress_fail_count + 1));
  end if;

  if v_req.progress_fail_count > 0 or v_req.progress_locked_until is not null then
    update customer_requests set progress_fail_count = 0, progress_locked_until = null where id = v_req.id;
  end if;

  -- 첨부는 개수와 삭제 여부만 (사진은 보여주지 않음)
  select json_build_object(
    'images', count(*) filter (where kind = 'image'),
    'videos', count(*) filter (where kind = 'video'),
    'deleted', count(*) filter (where deleted_at is not null)
  ) into v_files
  from customer_request_files where request_id = v_req.id and uploaded_at is not null;

  return json_build_object(
    'ok', true,
    'type', v_req.request_type,
    'status', v_req.status,
    'created_at', v_req.created_at,
    'scheduled_date', v_req.scheduled_date,
    'toner', v_req.toner_items,
    'content', v_req.content,
    'location', coalesce(nullif(v_req.install_location, ''), v_req.machine_label, ''),
    'message', v_req.customer_message,
    'files', v_files
  );
end;
$$;

revoke all on function public.qr_progress_scope(text) from public, anon, authenticated;
revoke all on function public.qr_progress_list(text) from public;
revoke all on function public.qr_progress_detail(text, uuid, text) from public;
grant execute on function public.qr_progress_list(text) to anon, authenticated;
grant execute on function public.qr_progress_detail(text, uuid, text) to anon, authenticated;

-- ── 4. 첨부 자동 삭제 대상 (예약 작업과 요청함 열 때 함께 씀) ────────────
-- 기한이 지난 파일, 그리고 허가만 받고 1시간 넘게 올라오지 않은 자리
create or replace function public.qr_expired_files(p_org uuid default null, p_limit integer default 500)
returns table (id uuid, storage_path text)
language sql
stable
security invoker
set search_path = public
as $$
  select f.id, f.storage_path
  from customer_request_files f
  where f.deleted_at is null
    and (p_org is null or f.organization_id = p_org)
    and (f.expires_at <= now() or (f.uploaded_at is null and f.created_at < now() - interval '1 hour'))
  order by f.expires_at
  limit greatest(1, least(coalesce(p_limit, 500), 1000));
$$;

revoke all on function public.qr_expired_files(uuid, integer) from public, anon;
grant execute on function public.qr_expired_files(uuid, integer) to authenticated, service_role;
