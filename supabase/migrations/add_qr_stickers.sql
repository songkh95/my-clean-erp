-- 기기 QR 스티커 1단계 (기반) — docs/QR_STICKER_PLAN.md
-- 번호 QR(qr_tags)을 미리 만들어 인쇄하고, 붙일 때 기계(inventory)와 연결한다.
-- 고객 요청(customer_requests)과 임시 첨부(customer_request_files)는 표만 만들고,
-- 고객이 쓰는 공개 함수는 3단계에서 추가한다. 이 단계에서는 로그인한 우리 조직 직원만 읽고 쓴다.

-- ── 1. 기계 메모 (설치 위치, IP) ─────────────────────────────────────────
alter table public.inventory add column if not exists install_location text;
alter table public.inventory add column if not exists ip_address text;
alter table public.inventory add column if not exists location_updated_at timestamptz;
alter table public.inventory add column if not exists location_updated_by uuid references auth.users (id) on delete set null;

comment on column public.inventory.install_location is '설치 위치 (예: 본관 2층 경리팀). 고객 QR 화면에도 표시';
comment on column public.inventory.ip_address is '복합기 IP. 직원에게만 표시';

-- ── 2. QR 설정 (조직별 한 줄) ────────────────────────────────────────────
create table if not exists public.qr_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  base_url text,
  label_title text,
  label_phone text,
  label_note text not null default '고장·토너 요청은 QR을 찍어 주세요',
  attachment_cap_mb integer not null default 700 check (attachment_cap_mb between 10 and 1000000),
  db_limit_mb integer not null default 500 check (db_limit_mb between 100 and 10000000),
  retain_days_after_done integer not null default 7 check (retain_days_after_done between 1 and 365),
  retain_days_max integer not null default 30 check (retain_days_max between 1 and 365),
  updated_at timestamptz not null default now()
);

comment on table public.qr_settings is 'QR 스티커·고객 요청 설정 (QR 기본 주소, 라벨 문구, 첨부 저장 상한, 보관 기간)';

-- ── 3. 출력 묶음, 스티커, 이력 ───────────────────────────────────────────
create table if not exists public.qr_tag_batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  tag_count integer not null check (tag_count between 1 and 500),
  label_format text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.qr_tags (
  id uuid primary key default gen_random_uuid(),
  -- 헷갈리는 글자(0, 1, I, L, O)를 뺀 31종 문자 6자리. 주소에 들어가므로 전체에서 하나뿐이어야 한다
  code text not null unique check (code ~ '^[2-9A-HJKMNP-Z]{6}$'),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  batch_id uuid references public.qr_tag_batches (id) on delete set null,
  inventory_id uuid references public.inventory (id) on delete set null,
  status text not null default 'unassigned' check (status in ('unassigned', 'assigned', 'retired')),
  assigned_at timestamptz,
  assigned_by uuid references auth.users (id) on delete set null,
  last_scanned_at timestamptz,
  created_at timestamptz not null default now(),
  -- 연결 상태와 연결된 기계가 항상 맞아야 한다
  constraint qr_tags_assigned_has_machine check ((status = 'assigned') = (inventory_id is not null))
);

create index if not exists qr_tags_org_status_idx on public.qr_tags (organization_id, status);
create index if not exists qr_tags_inventory_idx on public.qr_tags (inventory_id) where inventory_id is not null;
create index if not exists qr_tags_batch_idx on public.qr_tags (batch_id);

create table if not exists public.qr_tag_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  tag_id uuid not null references public.qr_tags (id) on delete cascade,
  action text not null check (action in ('assign', 'unassign', 'retire', 'restore')),
  from_inventory_id uuid references public.inventory (id) on delete set null,
  to_inventory_id uuid references public.inventory (id) on delete set null,
  reason text,
  actor_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists qr_tag_events_tag_idx on public.qr_tag_events (tag_id, created_at desc);

-- ── 4. 고객 요청과 임시 첨부 (표만, 공개 함수는 3단계) ────────────────────
create table if not exists public.customer_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  request_no text not null,
  qr_code text,
  request_type text not null check (request_type in ('toner', 'as', 'remote')),
  -- 접수 시점 스냅샷 (기계가 나중에 이동해도 과거 요청의 거래처가 바뀌지 않게)
  client_id uuid references public.clients (id) on delete set null,
  client_name text,
  inventory_id uuid references public.inventory (id) on delete set null,
  machine_label text,
  install_location text,
  toner_items jsonb,
  requester_name text,
  requester_phone text,
  content text,
  consent_at timestamptz,
  status text not null default 'received' check (status in ('received', 'confirmed', 'in_progress', 'done', 'canceled')),
  assignee_id uuid references auth.users (id) on delete set null,
  scheduled_date date,
  internal_memo text,
  customer_message text,
  service_log_id uuid references public.service_logs (id) on delete set null,
  idempotency_key text,
  status_changed_at timestamptz not null default now(),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, request_no),
  unique (organization_id, idempotency_key)
);

create index if not exists customer_requests_org_status_idx on public.customer_requests (organization_id, status, created_at desc);
create index if not exists customer_requests_client_idx on public.customer_requests (client_id, created_at desc);
create index if not exists customer_requests_inventory_idx on public.customer_requests (inventory_id, created_at desc);

create table if not exists public.customer_request_files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  request_id uuid not null references public.customer_requests (id) on delete cascade,
  storage_path text not null,
  kind text not null check (kind in ('image', 'video')),
  file_name text,
  size_bytes bigint not null check (size_bytes >= 0),
  duration_sec numeric,
  expires_at timestamptz not null,
  downloaded_at timestamptz,
  downloaded_by uuid references auth.users (id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists customer_request_files_request_idx on public.customer_request_files (request_id);
-- 아직 지우지 않은 첨부만 빠르게 합산·정리하기 위한 색인
create index if not exists customer_request_files_live_idx
  on public.customer_request_files (organization_id, expires_at) where deleted_at is null;

-- ── 5. 권한 (RLS): 로그인한 우리 조직 직원만 ─────────────────────────────
alter table public.qr_settings enable row level security;
alter table public.qr_tag_batches enable row level security;
alter table public.qr_tags enable row level security;
alter table public.qr_tag_events enable row level security;
alter table public.customer_requests enable row level security;
alter table public.customer_request_files enable row level security;

drop policy if exists "qr_settings_org" on public.qr_settings;
create policy "qr_settings_org" on public.qr_settings for all to authenticated
  using (organization_id = (select get_my_org_id()))
  with check (organization_id = (select get_my_org_id()));

drop policy if exists "qr_tag_batches_org" on public.qr_tag_batches;
create policy "qr_tag_batches_org" on public.qr_tag_batches for all to authenticated
  using (organization_id = (select get_my_org_id()))
  with check (organization_id = (select get_my_org_id()));

drop policy if exists "qr_tags_org" on public.qr_tags;
create policy "qr_tags_org" on public.qr_tags for all to authenticated
  using (organization_id = (select get_my_org_id()))
  with check (organization_id = (select get_my_org_id()));

-- 이력은 남기기만 하고 고치거나 지우지 않는다
drop policy if exists "qr_tag_events_select" on public.qr_tag_events;
create policy "qr_tag_events_select" on public.qr_tag_events for select to authenticated
  using (organization_id = (select get_my_org_id()));
drop policy if exists "qr_tag_events_insert" on public.qr_tag_events;
create policy "qr_tag_events_insert" on public.qr_tag_events for insert to authenticated
  with check (organization_id = (select get_my_org_id()));

-- 고객 요청은 고객 공개 함수(3단계)로만 들어온다. 직원은 읽고 상태만 바꾼다
drop policy if exists "customer_requests_select" on public.customer_requests;
create policy "customer_requests_select" on public.customer_requests for select to authenticated
  using (organization_id = (select get_my_org_id()));
drop policy if exists "customer_requests_update" on public.customer_requests;
create policy "customer_requests_update" on public.customer_requests for update to authenticated
  using (organization_id = (select get_my_org_id()))
  with check (organization_id = (select get_my_org_id()));

drop policy if exists "customer_request_files_select" on public.customer_request_files;
create policy "customer_request_files_select" on public.customer_request_files for select to authenticated
  using (organization_id = (select get_my_org_id()));
drop policy if exists "customer_request_files_update" on public.customer_request_files;
create policy "customer_request_files_update" on public.customer_request_files for update to authenticated
  using (organization_id = (select get_my_org_id()))
  with check (organization_id = (select get_my_org_id()));

-- ── 6. QR 코드 묶음 만들기 ───────────────────────────────────────────────
-- 무작위 코드를 만들고, 이미 있는 코드와 겹치면 다시 만든다 (code 고유 제약으로 보장)
create or replace function public.create_qr_batch(p_count integer, p_label_format text)
returns uuid
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  v_org uuid := get_my_org_id();
  v_batch uuid;
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; -- 31자
  v_code text;
  v_made integer := 0;
  v_tries integer := 0;
  v_byte integer;
begin
  if v_org is null then
    raise exception '조직 정보를 찾을 수 없습니다.';
  end if;
  if p_count is null or p_count < 1 or p_count > 500 then
    raise exception '한 번에 1~500개까지 만들 수 있습니다.';
  end if;

  insert into qr_tag_batches (organization_id, tag_count, label_format, created_by)
  values (v_org, p_count, coalesce(nullif(trim(p_label_format), ''), 'custom'), auth.uid())
  returning id into v_batch;

  while v_made < p_count loop
    v_tries := v_tries + 1;
    if v_tries > p_count * 20 then
      raise exception 'QR 코드를 만들지 못했습니다. 다시 시도해 주세요.';
    end if;

    v_code := '';
    while length(v_code) < 6 loop
      v_byte := get_byte(gen_random_bytes(1), 0);
      -- 248(=31×8) 이상은 버려서 글자마다 확률을 똑같이 맞춘다
      if v_byte < 248 then
        v_code := v_code || substr(v_alphabet, (v_byte % 31) + 1, 1);
      end if;
    end loop;

    insert into qr_tags (code, organization_id, batch_id)
    values (v_code, v_org, v_batch)
    on conflict (code) do nothing;

    if found then
      v_made := v_made + 1;
    end if;
  end loop;

  return v_batch;
end;
$$;

-- ── 7. 기계 삭제 시 QR 연결 자동 해제 ────────────────────────────────────
create or replace function public.qr_unassign_on_inventory_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv uuid := old.id;
begin
  if tg_op = 'UPDATE' and not (coalesce(old.is_deleted, false) = false and new.is_deleted = true) then
    return new;
  end if;

  insert into qr_tag_events (organization_id, tag_id, action, from_inventory_id, reason, actor_id)
  select t.organization_id, t.id, 'unassign', v_inv, '기계 삭제', auth.uid()
  from qr_tags t
  where t.inventory_id = v_inv and t.status = 'assigned';

  update qr_tags
  set status = 'unassigned', inventory_id = null, assigned_at = null, assigned_by = null
  where inventory_id = v_inv;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists qr_unassign_on_inventory_soft_delete on public.inventory;
create trigger qr_unassign_on_inventory_soft_delete
  after update of is_deleted on public.inventory
  for each row execute function public.qr_unassign_on_inventory_delete();

drop trigger if exists qr_unassign_on_inventory_hard_delete on public.inventory;
create trigger qr_unassign_on_inventory_hard_delete
  before delete on public.inventory
  for each row execute function public.qr_unassign_on_inventory_delete();

-- ── 8. 저장 공간 사용량 (첨부 상한·DB 감시, 계획 6.6) ────────────────────
create or replace function public.get_storage_usage()
returns json
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org uuid := get_my_org_id();
  v_attach bigint;
  v_cap integer;
  v_db_limit integer;
begin
  if v_org is null then
    raise exception '조직 정보를 찾을 수 없습니다.';
  end if;

  select coalesce(sum(size_bytes), 0) into v_attach
  from customer_request_files
  where organization_id = v_org and deleted_at is null;

  select attachment_cap_mb, db_limit_mb into v_cap, v_db_limit
  from qr_settings where organization_id = v_org;

  return json_build_object(
    'attachment_bytes', v_attach,
    'attachment_cap_mb', coalesce(v_cap, 700),
    'db_bytes', pg_database_size(current_database()),
    'db_limit_mb', coalesce(v_db_limit, 500)
  );
end;
$$;

revoke all on function public.create_qr_batch(integer, text) from public, anon;
grant execute on function public.create_qr_batch(integer, text) to authenticated;
revoke all on function public.get_storage_usage() from public, anon;
grant execute on function public.get_storage_usage() to authenticated;
revoke all on function public.qr_unassign_on_inventory_delete() from public, anon, authenticated;

-- 로그인하지 않은 사용자(anon)는 새 표를 볼 수도 없게 한다 (고객 공개 화면은 3단계의 함수로만)
revoke all on public.qr_settings, public.qr_tag_batches, public.qr_tags, public.qr_tag_events,
  public.customer_requests, public.customer_request_files from anon;
