-- Carga automática de los pedidos de los portales. Queda APAGADA hasta que un administrador la prenda.
-- Suma una tabla de una fila, columnas en los pedidos entrantes y cuatro funciones; no cambia nada de lo que ya existe.
-- Sólo entran los pedidos vistos después de prenderla: lo que ya estaba en la lista se sigue cargando a mano.

create table if not exists public.inbound_auto_load_settings (
  only_row boolean primary key default true check (only_row),
  enabled boolean not null default false,
  enabled_at timestamptz,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.inbound_auto_load_settings(only_row) values(true) on conflict do nothing;
alter table public.inbound_auto_load_settings enable row level security;
revoke all on public.inbound_auto_load_settings from public, anon, authenticated;

alter table public.inbound_service_orders
  add column if not exists auto_service_id uuid,
  add column if not exists auto_created_at timestamptz,
  add column if not exists auto_pending text[] not null default '{}',
  add column if not exists auto_notes text[] not null default '{}',
  add column if not exists auto_concept_id uuid,
  add column if not exists auto_base_id uuid,
  add column if not exists auto_saved_at timestamptz,
  add column if not exists auto_reviewed_at timestamptz,
  add column if not exists auto_reviewed_by uuid;
create index if not exists inbound_service_orders_auto_service_idx on public.inbound_service_orders(auto_service_id) where auto_service_id is not null;

create or replace function public.set_inbound_auto_load_v1(p_enabled boolean)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v public.inbound_auto_load_settings;
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'')<>'administracion' then raise exception 'Sólo Administración puede cambiar la carga automática'; end if;
  update public.inbound_auto_load_settings set
    enabled_at=case when p_enabled and not enabled then now() when p_enabled then enabled_at end,
    enabled=coalesce(p_enabled,false),updated_by=auth.uid(),updated_at=now()
   where only_row returning * into v;
  return jsonb_build_object('enabled',v.enabled,'enabled_at',v.enabled_at);
end
$function$;

-- Crea el servicio de un pedido. La fila del pedido queda bloqueada mientras tanto: si dos computadoras
-- lo intentan a la vez, la segunda espera y encuentra que ya está cargado.
create or replace function public.create_service_from_inbound_v1(p_order_id uuid, p_token text, p_payload jsonb, p_pending text[] default '{}', p_notes text[] default '{}')
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare o public.inbound_service_orders; v_set public.inbound_auto_load_settings; v_company uuid; v_payload jsonb; r jsonb;
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','operador') then raise exception 'Sin permiso para cargar pedidos'; end if;
  select * into v_set from public.inbound_auto_load_settings where only_row;
  if not coalesce(v_set.enabled,false) then return jsonb_build_object('ok',false,'motivo','apagada'); end if;
  select * into o from public.inbound_service_orders where order_id=p_order_id for update;
  if not found or o.discarded_at is not null then return jsonb_build_object('ok',false,'motivo','descartado'); end if;
  if o.auto_service_id is not null then return jsonb_build_object('ok',false,'motivo','ya_cargado'); end if;
  if o.first_seen_at<v_set.enabled_at then return jsonb_build_object('ok',false,'motivo','anterior'); end if;
  if o.claimed_token is distinct from p_token and o.claimed_at>now()-interval '3 minutes' then return jsonb_build_object('ok',false,'motivo','tomado'); end if;
  select k.company_id into v_company from public.companies k
   where upper(regexp_replace(coalesce(k.trade_name,k.legal_name),'[^0-9A-Za-z]','','g'))=o.portal and k.status='active' and not k.is_test order by k.created_at limit 1;
  if v_company is null then raise exception 'Falta crear la prestadora % en AuxiliOS',o.portal; end if;
  -- El mismo número ya está en Servicios, en esta prestadora o en otra.
  if exists(select 1 from public.operator_services v where v.created_at>now()-interval '30 days'
      and (v.company_id=v_company or v.status<>'cancelled')
      and regexp_replace(coalesce(v.service_order_number,''),'[^0-9A-Za-z-]','','g') in (o.order_number,regexp_replace(o.order_number,'-1$',''))) then
    return jsonb_build_object('ok',false,'motivo','ya_cargado');
  end if;
  -- Prestadora y número salen del pedido, y nunca se asigna chofer ni móvil: eso lo decide el operador.
  v_payload:=coalesce(p_payload,'{}'::jsonb)-'assigned_driver_id'-'assigned_truck_id'||jsonb_build_object('company_id',v_company,'service_order_number',o.order_number);
  if btrim(coalesce(v_payload->>'origin',''))='' or btrim(coalesce(v_payload->>'destination',''))='' then raise exception 'Faltan el origen o el destino'; end if;
  r:=public.create_operator_service_v4_km_v1(v_payload);
  update public.inbound_service_orders set auto_service_id=(r->>'service_id')::uuid,auto_created_at=now(),
    auto_pending=coalesce(p_pending,'{}'),auto_notes=coalesce(p_notes,'{}'),auto_concept_id=nullif(v_payload->>'primary_concept_id','')::uuid,auto_base_id=nullif(v_payload->>'billing_base_id','')::uuid,
    claimed_by=null,claimed_token=null,claimed_at=null,updated_at=now()
   where order_id=p_order_id;
  return jsonb_build_object('ok',true,'service_id',r->>'service_id');
end
$function$;

-- Si está prendida y, de los servicios que se cargaron solos, qué quedó sin validar.
-- Direcciones, km y peajes se miran en el servicio: al completarlos la marca se va sola.
create or replace function public.list_auto_loaded_services_v1()
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','operador','supervision') then raise exception 'Sin permiso para ver pedidos'; end if;
  return jsonb_build_object(
    'enabled',coalesce((select enabled from public.inbound_auto_load_settings where only_row),false),
    'enabled_at',(select enabled_at from public.inbound_auto_load_settings where only_row),
    'services',coalesce((select jsonb_object_agg(v.service_id,jsonb_build_object(
        'portal',o.portal,'created_at',o.auto_created_at,
        'gone',v.status='pending' and coalesce(o.last_listed_at<p.last_read_at-interval '3 minutes',false),
        'notes',case when o.auto_reviewed_at is null and o.auto_saved_at is null then to_jsonb(o.auto_notes) else '[]'::jsonb end,
        'pending',case when o.auto_reviewed_at is not null then '[]'::jsonb else to_jsonb(array_remove(array[
          case when v.origin_lat is null or 'origen'=any(o.auto_pending) and o.auto_saved_at is null then 'origen' end,
          case when v.destination_lat is null or 'destino'=any(o.auto_pending) and o.auto_saved_at is null then 'destino' end,
          case when 'recorrido'=any(o.auto_pending) and o.auto_saved_at is null then 'recorrido' end,
          case when coalesce(v.estimated_distance_km,0)=0 then 'km' end,
          case when v.toll_coverage_mode is null then 'peajes' end,
          case when 'tipo'=any(o.auto_pending) and o.auto_saved_at is null and v.primary_concept_id=o.auto_concept_id then 'tipo' end,
          case when 'base'=any(o.auto_pending) and o.auto_saved_at is null and v.billing_base_id=o.auto_base_id then 'base' end,
          case when 'demora'=any(o.auto_pending) and o.auto_saved_at is null and coalesce(v.granted_delay_minutes,0)=0 then 'demora' end,
          case when coalesce(v.vehicle_plate,'')='' or coalesce(v.vehicle_make_model,'')='' then 'vehiculo' end],null)) end))
      from public.inbound_service_orders o join public.operator_services v on v.service_id=o.auto_service_id
      left join public.inbound_order_portals p on p.portal=o.portal
      where v.status not in ('completed','cancelled') or o.auto_created_at>now()-interval '3 days'),'{}'::jsonb));
end
$function$;

-- p_all: el operador dice que está todo bien. Si no, sólo guardó el formulario: vio base, tipo y demora.
create or replace function public.review_auto_loaded_service_v1(p_service_id uuid, p_all boolean default false)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','operador') then raise exception 'Sin permiso para revisar servicios'; end if;
  update public.inbound_service_orders set auto_saved_at=now(),
    auto_reviewed_at=case when p_all then now() else auto_reviewed_at end,auto_reviewed_by=case when p_all then auth.uid() else auto_reviewed_by end
   where auto_service_id=p_service_id;
end
$function$;

-- Las coordenadas que Cardinal informa de cada punta. Se suman a los datos que ya acepta la función que recibe los pedidos, sea cual sea su versión.
do $do$
declare f text:=pg_get_functiondef('public.save_inbound_orders_v1(jsonb,jsonb)'::regprocedure); g text;
begin
  if position('''origen_geo''' in f)=0 then
    g:=replace(f,'e.key in (''patente'',','e.key in (''origen_geo'',''destino_geo'',''patente'',');
    if g=f then raise exception 'No se encontró la lista de datos de save_inbound_orders_v1'; end if;
    execute g;
  end if;
end
$do$;

revoke all on function public.set_inbound_auto_load_v1(boolean), public.create_service_from_inbound_v1(uuid,text,jsonb,text[],text[]), public.list_auto_loaded_services_v1(), public.review_auto_loaded_service_v1(uuid,boolean) from public, anon;
grant execute on function public.set_inbound_auto_load_v1(boolean), public.create_service_from_inbound_v1(uuid,text,jsonb,text[],text[]), public.list_auto_loaded_services_v1(), public.review_auto_loaded_service_v1(uuid,boolean) to authenticated;
