-- Pedidos entrantes: lo que la extensión lee en el portal de la prestadora (SOS y Cardinal), para cargarlo sin copiar a mano.
-- Sólo agrega: dos tablas nuevas y tres funciones. No toca servicios ni facturación.
--  * La lista devuelve también la vía por la que entró cada servicio reciente (portal o chofer); el resto es carga manual.
--  * Un pedido desaparece de la lista cuando existe un servicio de esa prestadora con el mismo número, o si se descarta.
--  * Un dato vacío nunca borra uno ya leído.

create table if not exists public.inbound_service_orders(
  order_id uuid primary key default gen_random_uuid(),
  portal text not null check (portal ~ '^[A-Z]{2,20}$'),
  order_number text not null check (order_number ~ '^[0-9A-Za-z-]{4,30}$'),
  derived_at timestamptz,
  data jsonb not null default '{}'::jsonb,
  first_seen_at timestamptz not null default now(),
  last_listed_at timestamptz,
  updated_at timestamptz not null default now(),
  created_by uuid,
  discarded_at timestamptz,
  discarded_by uuid,
  unique(portal,order_number)
);
create index if not exists inbound_service_orders_recent_idx on public.inbound_service_orders(first_seen_at desc) where discarded_at is null;

create table if not exists public.inbound_order_portals(
  portal text primary key,
  session_ok boolean not null default true,
  last_read_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Se leen y escriben sólo por las funciones de abajo.
alter table public.inbound_service_orders enable row level security;
alter table public.inbound_order_portals enable row level security;
revoke all on public.inbound_service_orders, public.inbound_order_portals from public, anon, authenticated;

create or replace function public.save_inbound_orders_v1(p_orders jsonb, p_portals jsonb default '[]'::jsonb)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare o jsonb; p jsonb; v_data jsonb; v_portal text; v_read timestamptz; n integer:=0;
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','operador') then raise exception 'Sin permiso para recibir pedidos'; end if;
  if jsonb_typeof(coalesce(p_orders,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_orders,'[]'::jsonb))>50 then raise exception 'Lista de pedidos inválida'; end if;
  if jsonb_typeof(coalesce(p_portals,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_portals,'[]'::jsonb))>10 then raise exception 'Lista de portales inválida'; end if;

  for o in select value from jsonb_array_elements(coalesce(p_orders,'[]'::jsonb)) loop
    -- Sólo los datos conocidos, como texto corto y sin vacíos.
    select coalesce(jsonb_object_agg(e.key,left(btrim(e.value),500)),'{}'::jsonb) into v_data
      from jsonb_each_text(case when jsonb_typeof(o->'datos')='object' then o->'datos' else '{}'::jsonb end) e
     where btrim(coalesce(e.value,''))<>'' and e.key in ('patente','vehiculo','color','origen','origen_localidad','destino','destino_localidad','telefono','cliente','diagnostico','movil','importe','peaje','observaciones','zona','prioridad','programado','origen_provincia','destino_provincia','anio','referencia','referencia_servicio','completo','tipo');
    insert into public.inbound_service_orders as t(portal,order_number,derived_at,data,created_by)
    values(o->>'portal',o->>'numero',(o->>'derivado')::timestamptz,v_data,auth.uid())
    on conflict(portal,order_number) do update set data=t.data||excluded.data,derived_at=coalesce(excluded.derived_at,t.derived_at),updated_at=now();
    n:=n+1;
  end loop;

  for p in select value from jsonb_array_elements(coalesce(p_portals,'[]'::jsonb)) loop
    v_portal:=p->>'portal';
    if v_portal is null or v_portal !~ '^[A-Z]{2,20}$' then raise exception 'Portal inválido'; end if;
    -- La hora de la computadora puede estar adelantada: nunca se guarda una lectura del futuro.
    v_read:=case when p->>'leido' is not null then least(to_timestamp((p->>'leido')::double precision/1000),now()) end;
    insert into public.inbound_order_portals as t(portal,session_ok,last_read_at) values(v_portal,coalesce((p->>'sesion')::boolean,false),v_read)
    -- Con dos computadoras, manda la que leyó último: una sesión cerrada no tapa una lectura buena reciente.
    on conflict(portal) do update set
      session_ok=case when excluded.session_ok then true when t.last_read_at>now()-interval '3 minutes' then t.session_ok else false end,
      last_read_at=greatest(t.last_read_at,excluded.last_read_at),updated_at=now();
    if coalesce((p->>'sesion')::boolean,false) and v_read is not null and jsonb_typeof(p->'numeros')='array' then
      update public.inbound_service_orders t set last_listed_at=greatest(coalesce(t.last_listed_at,v_read),v_read)
       where t.portal=v_portal and t.order_number in (select jsonb_array_elements_text(p->'numeros'));
    end if;
  end loop;
  return jsonb_build_object('saved',n);
end
$function$;

create or replace function public.list_inbound_orders_v1()
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare v_role text:=app_private.current_auxilios_role();
begin
  if auth.uid() is null or coalesce(v_role,'') not in ('administracion','operador','supervision') then raise exception 'Sin permiso para ver pedidos'; end if;
  return jsonb_build_object(
    'orders',coalesce((select jsonb_agg(jsonb_build_object(
        'order_id',t.order_id,'portal',t.portal,'order_number',t.order_number,'derived_at',t.derived_at,'data',t.data,
        'first_seen_at',t.first_seen_at,'company_id',c.company_id,
        -- Ya no está en la lista del portal: lo anularon, lo cerraron o lo tomó otro.
        'gone',coalesce(t.last_listed_at<s.last_read_at-interval '3 minutes',false)
      ) order by coalesce(t.derived_at,t.first_seen_at))
      from public.inbound_service_orders t
      left join public.inbound_order_portals s on s.portal=t.portal
      left join lateral (select k.company_id from public.companies k where upper(btrim(coalesce(k.trade_name,k.legal_name)))=t.portal and k.status='active' and not k.is_test order by k.created_at limit 1) c on true
      where t.discarded_at is null and t.first_seen_at>now()-interval '3 days'
        and not exists(select 1 from public.operator_services v where v.company_id=c.company_id and v.created_at>now()-interval '30 days'
          and regexp_replace(coalesce(v.service_order_number,''),'[^0-9A-Za-z-]','','g')=t.order_number)
    ),'[]'::jsonb),
    'portals',coalesce((select jsonb_agg(jsonb_build_object('portal',portal,'session_ok',session_ok,'last_read_at',last_read_at)) from public.inbound_order_portals),'[]'::jsonb),
    'sources',coalesce((select jsonb_object_agg(x.service_id,x.via) from (
      select v.service_id,coalesce(
        (select t.portal from public.inbound_service_orders t join public.companies k on upper(btrim(coalesce(k.trade_name,k.legal_name)))=t.portal
          where k.company_id=v.company_id and t.order_number=regexp_replace(coalesce(v.service_order_number,''),'[^0-9A-Za-z-]','','g') limit 1),
        -- Sólo si el servicio nació del ingreso del chofer; si ya existía y se le asoció un remito, lo cargó un operador.
        (select 'CHOFER' from public.driver_service_intakes i where i.linked_service_id=v.service_id and i.created_at<=v.created_at limit 1)) via
      from public.operator_services v where v.created_at>now()-interval '30 days' or v.status not in ('completed','cancelled')) x where x.via is not null),'{}'::jsonb),
    'now',now());
end
$function$;

create or replace function public.discard_inbound_order_v1(p_order_id uuid, p_discard boolean default true)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','operador') then raise exception 'Sin permiso para descartar pedidos'; end if;
  update public.inbound_service_orders set discarded_at=case when p_discard then now() end,discarded_by=case when p_discard then auth.uid() end,updated_at=now() where order_id=p_order_id;
  if not found then raise exception 'El pedido ya no existe'; end if;
end
$function$;

revoke all on function public.save_inbound_orders_v1(jsonb,jsonb), public.list_inbound_orders_v1(), public.discard_inbound_order_v1(uuid,boolean) from public, anon;
grant execute on function public.save_inbound_orders_v1(jsonb,jsonb), public.list_inbound_orders_v1(), public.discard_inbound_order_v1(uuid,boolean) to authenticated;
