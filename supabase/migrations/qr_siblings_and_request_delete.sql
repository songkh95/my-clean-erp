-- 고객 QR 화면: 같은 거래처에 QR이 연결된 다른 기계 목록 (모델·위치·코드만, S/N 없음)
-- 고객 요청함: 실제 요청도 같은 회사 직원이 지울 수 있게

create or replace function public.qr_lookup(p_code text)
 returns json
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_tag qr_tags%rowtype;
  v_set qr_settings%rowtype;
  v_org_name text;
  v_inv inventory%rowtype;
  v_client_name text;
  v_company json;
  v_manuals json;
  v_siblings json := '[]'::json;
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

    select coalesce(json_agg(json_build_object('code', t.code, 'model_name', coalesce(i.model_name, ''), 'install_location', coalesce(i.install_location, ''))
                             order by i.install_location nulls last, i.model_name, t.code), '[]'::json)
      into v_siblings
    from qr_tags t
    join inventory i on i.id = t.inventory_id and coalesce(i.is_deleted, false) = false
    where t.organization_id = v_tag.organization_id
      and t.status = 'assigned'
      and t.id <> v_tag.id
      and i.client_id = v_inv.client_id;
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
    'siblings', v_siblings,
    'manuals', v_manuals
  );
end;
$function$;

drop policy if exists customer_requests_delete_test on public.customer_requests;
create policy customer_requests_delete on public.customer_requests
  for delete to authenticated
  using (organization_id = (select get_my_org_id()));
