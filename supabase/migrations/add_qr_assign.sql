-- 기기 QR 스티커 2단계 (연결) — docs/QR_STICKER_PLAN.md 3.3
-- QR 연결, 이력, 기계 메모(설치 위치·IP·메모)를 한 번에 저장한다. 하나라도 실패하면 모두 되돌린다.
-- SECURITY INVOKER: 호출한 직원의 권한(RLS)으로 실행되므로 다른 조직의 QR·기계는 보이지도 않는다.

create or replace function public.assign_qr_tag(
  p_code text,
  p_inventory_id uuid,
  p_install_location text,
  p_ip_address text,
  p_memo text,
  p_reason text default null
)
returns json
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org uuid := get_my_org_id();
  v_tag qr_tags%rowtype;
  v_inv inventory%rowtype;
  v_ip text := nullif(trim(coalesce(p_ip_address, '')), '');
begin
  if v_org is null then
    raise exception '로그인이 필요합니다.';
  end if;

  select * into v_tag from qr_tags where code = upper(trim(p_code)) for update;
  if not found then
    raise exception '확인할 수 없는 QR입니다.';
  end if;
  if v_tag.status = 'retired' then
    raise exception '폐기된 QR입니다. QR 스티커 화면에서 폐기를 취소한 뒤 연결하세요.';
  end if;

  select * into v_inv from inventory where id = p_inventory_id for update;
  if not found or coalesce(v_inv.is_deleted, false) then
    raise exception '기계를 찾을 수 없습니다.';
  end if;

  if v_ip is not null and v_ip !~ '^((25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])$' then
    raise exception 'IP 주소 형식이 올바르지 않습니다. 예: 192.168.0.25';
  end if;

  -- 다른 기계에 연결되어 있던 QR이면 해제 이력을 먼저 남긴다
  if v_tag.status = 'assigned' and v_tag.inventory_id is distinct from p_inventory_id then
    insert into qr_tag_events (organization_id, tag_id, action, from_inventory_id, to_inventory_id, reason, actor_id)
    values (v_tag.organization_id, v_tag.id, 'unassign', v_tag.inventory_id, p_inventory_id,
            coalesce(nullif(trim(p_reason), ''), '연결 변경'), auth.uid());
  end if;

  if v_tag.status is distinct from 'assigned' or v_tag.inventory_id is distinct from p_inventory_id then
    update qr_tags
    set status = 'assigned', inventory_id = p_inventory_id, assigned_at = now(), assigned_by = auth.uid()
    where id = v_tag.id;

    insert into qr_tag_events (organization_id, tag_id, action, from_inventory_id, to_inventory_id, reason, actor_id)
    values (v_tag.organization_id, v_tag.id, 'assign', v_tag.inventory_id, p_inventory_id,
            nullif(trim(p_reason), ''), auth.uid());
  end if;

  update inventory
  set install_location = nullif(trim(coalesce(p_install_location, '')), ''),
      ip_address = v_ip,
      memo = nullif(trim(coalesce(p_memo, '')), ''),
      location_updated_at = now(),
      location_updated_by = auth.uid()
  where id = p_inventory_id;

  return json_build_object('tag_id', v_tag.id, 'inventory_id', p_inventory_id);
end;
$$;

revoke all on function public.assign_qr_tag(text, uuid, text, text, text, text) from public, anon;
grant execute on function public.assign_qr_tag(text, uuid, text, text, text, text) to authenticated;
