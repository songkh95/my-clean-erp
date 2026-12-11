-- 기기 QR 스티커 3단계 (고객 문의) — docs/QR_STICKER_PLAN.md 3.1, 3.8, 6.1, 6.6
-- 고객 화면은 로그인 없이 쓰므로 표는 계속 닫아 두고, 아래 SECURITY DEFINER 함수로만 DB에 닿는다.
-- 함수 안에서 코드 확인, 입력 검사, 횟수 제한, 첨부 상한을 모두 처리한다.

-- ── 1. 표 보강 ──────────────────────────────────────────────────────────
alter table public.qr_settings add column if not exists business_hours text;
alter table public.qr_settings add column if not exists consent_text text;
alter table public.qr_settings add column if not exists privacy_text text;

alter table public.customer_requests add column if not exists is_test boolean not null default false;
alter table public.customer_requests add column if not exists company_name text;
-- 첨부를 올릴 때만 쓰는 비밀 값 (접수한 화면만 알고 있음)
alter table public.customer_requests add column if not exists upload_token uuid not null default gen_random_uuid();

alter table public.customer_request_files add column if not exists uploaded_at timestamptz;

create index if not exists customer_requests_qr_recent_idx on public.customer_requests (qr_code, created_at desc);
create index if not exists customer_requests_phone_recent_idx on public.customer_requests (organization_id, requester_phone, created_at desc);

-- 매뉴얼 (모델별 또는 공통)
create table if not exists public.qr_manuals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  model_name text,
  title text not null check (char_length(title) between 1 and 100),
  url text check (url is null or url ~* '^https?://'),
  body text check (body is null or char_length(body) <= 2000),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qr_manuals_org_idx on public.qr_manuals (organization_id, model_name);

alter table public.qr_manuals enable row level security;
drop policy if exists "qr_manuals_org" on public.qr_manuals;
create policy "qr_manuals_org" on public.qr_manuals for all to authenticated
  using (organization_id = (select get_my_org_id()))
  with check (organization_id = (select get_my_org_id()));
revoke all on public.qr_manuals from anon;

-- ── 2. 고객 화면 조회 ────────────────────────────────────────────────────
-- 화면에 필요한 값만 돌려준다. IP, S/N, 메모, 주소, 금액은 절대 넣지 않는다.
create or replace function public.qr_lookup(p_code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_tag qr_tags%rowtype;
  v_set qr_settings%rowtype;
  v_org_name text;
  v_inv inventory%rowtype;
  v_client_name text;
  v_company json;
  v_manuals json;
begin
  if v_code !~ '^[2-9A-HJKMNP-Z]{6}$' then
    return json_build_object('status', 'unknown');
  end if;
  select * into v_tag from qr_tags where code = v_code;
  if not found then
    return json_build_object('status', 'unknown');
  end if;

  update qr_tags set last_scanned_at = now() where id = v_tag.id;

  select * into v_set from qr_settings where organization_id = v_tag.organization_id;
  select name into v_org_name from organizations where id = v_tag.organization_id;
  v_company := json_build_object(
    'name', coalesce(nullif(v_set.label_title, ''), v_org_name, ''),
    'phone', coalesce(v_set.label_phone, ''),
    'hours', coalesce(v_set.business_hours, ''),
    'consent', v_set.consent_text,
    'privacy', v_set.privacy_text
  );

  if v_tag.status = 'retired' then
    return json_build_object('status', 'retired', 'code', v_code, 'company', v_company);
  end if;

  if v_tag.status = 'assigned' then
    select * into v_inv from inventory where id = v_tag.inventory_id and coalesce(is_deleted, false) = false;
  end if;
  if v_tag.status <> 'assigned' or v_inv.id is null then
    return json_build_object('status', 'unassigned', 'code', v_code, 'company', v_company);
  end if;

  if v_inv.client_id is not null then
    select name into v_client_name from clients where id = v_inv.client_id and coalesce(is_deleted, false) = false;
  end if;

  select coalesce(json_agg(json_build_object('id', m.id, 'title', m.title, 'url', m.url, 'body', m.body)
                           order by (m.model_name is null), m.sort_order, m.created_at), '[]'::json)
    into v_manuals
  from qr_manuals m
  where m.organization_id = v_tag.organization_id
    and m.is_active
    and (m.model_name is null or upper(trim(m.model_name)) = upper(trim(coalesce(v_inv.model_name, ''))));

  return json_build_object(
    'status', 'assigned',
    'code', v_code,
    'company', v_company,
    'machine', json_build_object(
      'client_name', coalesce(v_client_name, ''),
      'model_name', coalesce(v_inv.model_name, ''),
      'install_location', coalesce(v_inv.install_location, ''),
      'has_client', v_client_name is not null
    ),
    'manuals', v_manuals
  );
end;
$$;

-- ── 3. 요청 접수 ─────────────────────────────────────────────────────────
create or replace function public.qr_submit_request(
  p_code text,
  p_type text,
  p_toner jsonb,
  p_name text,
  p_phone text,
  p_content text,
  p_company text,
  p_consent boolean,
  p_key text,
  p_test boolean default false
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_tag qr_tags%rowtype;
  v_inv inventory%rowtype;
  v_client clients%rowtype;
  v_name text := trim(coalesce(p_name, ''));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_content text := nullif(trim(coalesce(p_content, '')), '');
  v_company text := nullif(trim(coalesce(p_company, '')), '');
  v_key text := nullif(trim(coalesce(p_key, '')), '');
  v_test boolean;
  v_existing customer_requests%rowtype;
  v_item jsonb;
  v_has_etc boolean := false;
  v_toner jsonb;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_seq integer;
  v_no text;
  v_id uuid;
  v_token uuid;
  v_try integer := 0;
begin
  select * into v_tag from qr_tags where code = v_code;
  if not found or v_tag.status = 'retired' then
    raise exception '사용할 수 없는 QR입니다. 고객센터로 연락해 주세요.';
  end if;

  if v_key is null or char_length(v_key) > 64 then
    raise exception '요청 정보가 올바르지 않습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.';
  end if;

  -- 같은 요청을 두 번 보내면 처음 것을 돌려준다
  select * into v_existing from customer_requests where organization_id = v_tag.organization_id and idempotency_key = v_key;
  if found then
    return json_build_object('id', v_existing.id, 'request_no', v_existing.request_no, 'upload_token', v_existing.upload_token, 'duplicate', true);
  end if;

  if p_consent is not true then
    raise exception '개인정보 수집·이용에 동의해 주세요.';
  end if;
  if p_type not in ('toner', 'as', 'remote') then
    raise exception '요청 종류가 올바르지 않습니다.';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 30 then
    raise exception '이름을 1~30자로 입력해 주세요.';
  end if;
  if v_phone !~ '^01[016789][0-9]{7,8}$' then
    raise exception '휴대폰 번호를 확인해 주세요.';
  end if;
  if v_content is not null and char_length(v_content) > 2000 then
    raise exception '내용은 2000자까지 입력할 수 있습니다.';
  end if;
  if v_company is not null and char_length(v_company) > 60 then
    raise exception '회사명은 60자까지 입력할 수 있습니다.';
  end if;

  if p_type = 'toner' then
    if p_toner is null or jsonb_typeof(p_toner) <> 'array' or jsonb_array_length(p_toner) = 0 or jsonb_array_length(p_toner) > 6 then
      raise exception '필요한 토너를 골라 주세요.';
    end if;
    v_toner := '[]'::jsonb;
    for v_item in select * from jsonb_array_elements(p_toner) loop
      if (v_item->>'color') not in ('K', 'C', 'M', 'Y', 'W', 'etc') then
        raise exception '토너 종류가 올바르지 않습니다.';
      end if;
      if (v_item->>'color') = 'etc' then
        v_has_etc := true;
        v_toner := v_toner || jsonb_build_array(jsonb_build_object('color', 'etc'));
      else
        if coalesce(v_item->>'qty', '') !~ '^[0-9]{1,2}$' or (v_item->>'qty')::int not between 1 and 20 then
          raise exception '수량은 1~20개로 입력해 주세요.';
        end if;
        v_toner := v_toner || jsonb_build_array(jsonb_build_object('color', v_item->>'color', 'qty', (v_item->>'qty')::int));
      end if;
    end loop;
    if v_has_etc and v_content is null then
      raise exception '기타를 골랐다면 필요한 소모품을 내용에 적어 주세요.';
    end if;
  elsif v_content is null then
    raise exception '내용을 입력해 주세요.';
  end if;

  if v_tag.status = 'assigned' then
    select * into v_inv from inventory where id = v_tag.inventory_id and coalesce(is_deleted, false) = false;
    if v_inv.client_id is not null then
      select * into v_client from clients where id = v_inv.client_id and coalesce(is_deleted, false) = false;
    end if;
  end if;
  if v_client.id is null and v_company is null then
    raise exception '회사명을 입력해 주세요.';
  end if;

  -- 시험 접수는 그 QR의 조직 직원만 표시할 수 있다
  v_test := coalesce(p_test, false) and coalesce(get_my_org_id() = v_tag.organization_id, false);

  if not v_test then
    if (select count(*) from customer_requests where qr_code = v_code and not is_test and created_at > now() - interval '10 minutes') >= 3 then
      raise exception '짧은 시간에 요청이 많습니다. 잠시 후 다시 시도하거나 고객센터로 전화해 주세요.';
    end if;
    if (select count(*) from customer_requests
        where organization_id = v_tag.organization_id and requester_phone = v_phone and not is_test
          and created_at > now() - interval '1 day') >= 5 then
      raise exception '오늘 이 번호로 접수할 수 있는 요청 수를 넘었습니다. 고객센터로 전화해 주세요.';
    end if;
  end if;

  loop
    v_try := v_try + 1;
    select count(*) + v_try into v_seq from customer_requests
      where organization_id = v_tag.organization_id and (created_at at time zone 'Asia/Seoul')::date = v_today;
    v_no := 'R-' || to_char(v_today, 'YYYYMMDD') || '-' || lpad(v_seq::text, 3, '0');
    begin
      insert into customer_requests (
        organization_id, request_no, qr_code, request_type,
        client_id, client_name, inventory_id, machine_label, install_location,
        toner_items, requester_name, requester_phone, content, consent_at,
        company_name, is_test, idempotency_key
      ) values (
        v_tag.organization_id, v_no, v_code, p_type,
        v_client.id, coalesce(v_client.name, v_company), v_inv.id,
        nullif(trim(coalesce(v_inv.model_name, '') || coalesce(' · ' || nullif(v_inv.serial_number, ''), '')), ''),
        v_inv.install_location,
        case when p_type = 'toner' then v_toner end, v_name, v_phone, v_content, now(),
        v_company, v_test, v_key
      )
      returning id, upload_token into v_id, v_token;
      exit;
    exception when unique_violation then
      -- 같은 키가 동시에 들어온 경우
      select * into v_existing from customer_requests where organization_id = v_tag.organization_id and idempotency_key = v_key;
      if found then
        return json_build_object('id', v_existing.id, 'request_no', v_existing.request_no, 'upload_token', v_existing.upload_token, 'duplicate', true);
      end if;
      if v_try >= 20 then
        raise exception '접수 번호를 만들지 못했습니다. 다시 시도해 주세요.';
      end if;
    end;
  end loop;

  return json_build_object('id', v_id, 'request_no', v_no, 'upload_token', v_token, 'duplicate', false);
end;
$$;

-- ── 4. 첨부 업로드 허가 (계획 3.8, 6.6) ──────────────────────────────────
-- 상한을 넘으면 허가하지 않는다. 요청 글은 이미 저장되어 있으므로 접수는 막히지 않는다.
create or replace function public.qr_request_upload(
  p_request_id uuid,
  p_token uuid,
  p_kind text,
  p_size bigint,
  p_ext text,
  p_duration numeric default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req customer_requests%rowtype;
  v_set qr_settings%rowtype;
  v_cap bigint;
  v_used bigint;
  v_code_today bigint;
  v_count integer;
  v_ext text := lower(coalesce(p_ext, ''));
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  select * into v_req from customer_requests where id = p_request_id and upload_token = p_token;
  if not found or v_req.created_at < now() - interval '1 hour' then
    return json_build_object('allowed', false, 'reason', 'expired');
  end if;
  if v_req.request_type <> 'as' then
    return json_build_object('allowed', false, 'reason', 'type');
  end if;

  if p_kind = 'image' then
    if v_ext not in ('jpg', 'png', 'webp') then v_ext := 'jpg'; end if;
    if p_size is null or p_size <= 0 or p_size > 10 * 1024 * 1024 then
      return json_build_object('allowed', false, 'reason', 'size');
    end if;
    select count(*) into v_count from customer_request_files where request_id = v_req.id and kind = 'image' and deleted_at is null;
    if v_count >= 5 then
      return json_build_object('allowed', false, 'reason', 'count');
    end if;
  elsif p_kind = 'video' then
    if v_ext not in ('mp4', 'mov', 'webm', '3gp') then v_ext := 'mp4'; end if;
    if p_size is null or p_size <= 0 or p_size > 50 * 1024 * 1024 then
      return json_build_object('allowed', false, 'reason', 'size');
    end if;
    if p_duration is not null and p_duration > 31 then
      return json_build_object('allowed', false, 'reason', 'duration');
    end if;
    select count(*) into v_count from customer_request_files where request_id = v_req.id and kind = 'video' and deleted_at is null;
    if v_count >= 1 then
      return json_build_object('allowed', false, 'reason', 'count');
    end if;
  else
    return json_build_object('allowed', false, 'reason', 'type');
  end if;

  -- 같은 QR에서 하루 100MB
  select coalesce(sum(f.size_bytes), 0) into v_code_today
  from customer_request_files f join customer_requests r on r.id = f.request_id
  where r.qr_code = v_req.qr_code and f.created_at > now() - interval '1 day';
  if v_code_today + p_size > 100 * 1024 * 1024 then
    return json_build_object('allowed', false, 'reason', 'daily');
  end if;

  -- 조직 전체 상한 (지우지 않은 첨부 합계)
  select * into v_set from qr_settings where organization_id = v_req.organization_id;
  v_cap := coalesce(v_set.attachment_cap_mb, 700)::bigint * 1024 * 1024;
  select coalesce(sum(size_bytes), 0) into v_used
  from customer_request_files where organization_id = v_req.organization_id and deleted_at is null;
  if v_used + p_size > v_cap then
    return json_build_object('allowed', false, 'reason', 'capacity');
  end if;

  v_path := v_req.organization_id::text || '/' || v_req.id::text || '/' || v_id::text || '.' || v_ext;
  insert into customer_request_files (id, organization_id, request_id, storage_path, kind, size_bytes, duration_sec, expires_at)
  values (v_id, v_req.organization_id, v_req.id, v_path, p_kind, p_size, p_duration,
          now() + make_interval(days => coalesce(v_set.retain_days_max, 30)));

  return json_build_object('allowed', true, 'file_id', v_id, 'path', v_path);
end;
$$;

create or replace function public.qr_confirm_upload(p_file_id uuid, p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  v_path text;
begin
  select f.storage_path into v_path
  from customer_request_files f join customer_requests r on r.id = f.request_id
  where f.id = p_file_id and r.upload_token = p_token and f.deleted_at is null;
  if v_path is null then
    return false;
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'customer-request-files' and o.name = v_path) then
    return false;
  end if;
  update customer_request_files set uploaded_at = now() where id = p_file_id and uploaded_at is null;
  return true;
end;
$$;

-- 저장소 권한에서 쓰는 검사: 허가받았고 아직 올리지 않은 경로인가
create or replace function public.qr_upload_slot_ok(p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from customer_request_files
    where storage_path = p_path and uploaded_at is null and deleted_at is null
      and created_at > now() - interval '1 hour'
  );
$$;

revoke all on function public.qr_lookup(text) from public;
revoke all on function public.qr_submit_request(text, text, jsonb, text, text, text, text, boolean, text, boolean) from public;
revoke all on function public.qr_request_upload(uuid, uuid, text, bigint, text, numeric) from public;
revoke all on function public.qr_confirm_upload(uuid, uuid) from public;
revoke all on function public.qr_upload_slot_ok(text) from public;
grant execute on function public.qr_lookup(text) to anon, authenticated;
grant execute on function public.qr_submit_request(text, text, jsonb, text, text, text, text, boolean, text, boolean) to anon, authenticated;
grant execute on function public.qr_request_upload(uuid, uuid, text, bigint, text, numeric) to anon, authenticated;
grant execute on function public.qr_confirm_upload(uuid, uuid) to anon, authenticated;
grant execute on function public.qr_upload_slot_ok(text) to anon, authenticated;

-- ── 5. 첨부 저장소 (비공개) ──────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('customer-request-files', 'customer-request-files', false, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 올리기: 허가받은 경로 하나에만 (고객은 로그인하지 않으므로 anon 포함)
drop policy if exists "customer_request_files_upload" on storage.objects;
create policy "customer_request_files_upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'customer-request-files' and public.qr_upload_slot_ok(name));

-- 보기·지우기: 우리 조직 직원만 (경로 첫 폴더가 조직 id)
drop policy if exists "customer_request_files_read" on storage.objects;
create policy "customer_request_files_read" on storage.objects for select to authenticated
  using (bucket_id = 'customer-request-files' and (storage.foldername(name))[1] = (select get_my_org_id())::text);

drop policy if exists "customer_request_files_delete" on storage.objects;
create policy "customer_request_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'customer-request-files' and (storage.foldername(name))[1] = (select get_my_org_id())::text);
