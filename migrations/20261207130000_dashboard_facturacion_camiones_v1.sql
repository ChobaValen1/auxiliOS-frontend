-- Panel > Resumen: «Facturación por camión».
--
-- Pedido de Valentin (2026-12-07): «no sabemos cuánto factura cada camión».
-- Misma base que dashboard_facturacion_v1 (servicios completed, por fecha
-- programada AR, company_estimated_total sin peajes, km facturados) y mismos
-- filtros, pero agrupado por el móvil que hizo el servicio.
--
-- De dónde sale el camión (operator_services.assigned_truck_id queda NULL al
-- cerrar):
--   1. la asignación que cerró el servicio (status = 'completed');
--   2. si no hay (activados: la asignación queda released/activated), la
--      última asignación con camión;
--   3. si tampoco, operator_services.activation_truck_id.
-- Los servicios tercerizados (logistics_type = 'third_party') van aparte.
--
-- Relevo entregado (operator_service_relays con from_truck y to_truck
-- distintos y handed_over_at): el importe y los km se reparten por los km de
-- cada tramo (decisión de Valentin 2026-12-07). Tramo 1 = origen → punto de
-- intercambio, tramo 2 = punto de intercambio → destino, en línea recta
-- (sólo importa la proporción). Sin coordenadas se reparte mitad y mitad.
--
-- Aditiva: función nueva, no toca dashboard_facturacion_v1.

create or replace function public.dashboard_facturacion_camiones_v1(
  p_desde date default null,
  p_hasta date default null,
  p_empresas uuid[] default null,
  p_bases uuid[] default null,
  p_conceptos uuid[] default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_role  text := app_private.current_auxilios_role();
  v_hasta date := coalesce(p_hasta, (now() at time zone 'America/Argentina/Buenos_Aires')::date);
  v_desde date := coalesce(p_desde, coalesce(p_hasta, (now() at time zone 'America/Argentina/Buenos_Aires')::date) - 29);
  v_out   jsonb;
begin
  if v_role is null or v_role not in ('administracion', 'facturacion', 'supervision') then
    raise exception 'Sin permiso para ver las métricas de Facturación';
  end if;
  if v_desde > v_hasta then
    raise exception 'Período inválido: "desde" es posterior a "hasta"';
  end if;

  with s as (
    select
      s.service_id,
      s.company_id,
      s.logistics_type,
      coalesce(s.company_estimated_total, 0) as monto,
      case
        when coalesce(s.estimated_asphalt_km, 0) + coalesce(s.estimated_gravel_km, 0) > 0
          then coalesce(s.estimated_asphalt_km, 0) + coalesce(s.estimated_gravel_km, 0)
        else coalesce(s.estimated_distance_km, 0)
      end as km,
      s.origin_lat, s.origin_lng, s.destination_lat, s.destination_lng,
      coalesce(
        (select a.truck_id
           from public.operator_service_assignments a
          where a.service_id = s.service_id and a.truck_id is not null
          order by (a.status = 'completed') desc, a.assignment_sequence desc
          limit 1),
        s.activation_truck_id
      ) as truck_id
    from public.operator_services s
    where s.is_test = false
      and s.status = 'completed'
      and (s.scheduled_for at time zone 'America/Argentina/Buenos_Aires')::date between v_desde and v_hasta
      and (p_empresas  is null or cardinality(p_empresas)  = 0 or s.company_id         = any (p_empresas))
      and (p_bases     is null or cardinality(p_bases)     = 0 or s.billing_base_id    = any (p_bases))
      and (p_conceptos is null or cardinality(p_conceptos) = 0 or s.primary_concept_id = any (p_conceptos))
  ),
  rel as (
    select s.service_id, r.from_truck_id, r.to_truck_id,
      -- distancia en línea recta (km) de cada tramo; null si falta un punto
      case when s.origin_lat is not null and r.exchange_lat is not null then
        2 * 6371 * asin(sqrt(
          power(sin(radians(r.exchange_lat - s.origin_lat) / 2), 2) +
          cos(radians(s.origin_lat)) * cos(radians(r.exchange_lat)) *
          power(sin(radians(r.exchange_lng - s.origin_lng) / 2), 2)))
      end as d1,
      case when s.destination_lat is not null and r.exchange_lat is not null then
        2 * 6371 * asin(sqrt(
          power(sin(radians(s.destination_lat - r.exchange_lat) / 2), 2) +
          cos(radians(r.exchange_lat)) * cos(radians(s.destination_lat)) *
          power(sin(radians(s.destination_lng - r.exchange_lng) / 2), 2)))
      end as d2
    from s
    join public.operator_service_relays r on r.service_id = s.service_id
    where r.from_truck_id is not null
      and r.to_truck_id is not null
      and r.from_truck_id <> r.to_truck_id
      and r.handed_over_at is not null
      and s.logistics_type is distinct from 'third_party'
  ),
  partes as (
    -- servicio sin relevo: entero al camión que lo hizo
    select s.service_id, s.company_id,
           case when s.logistics_type = 'third_party' then null else s.truck_id end as truck_id,
           s.logistics_type = 'third_party' as tercerizado,
           1.0::numeric as parte, false as relevo, s.monto, s.km
    from s
    where not exists (select 1 from rel where rel.service_id = s.service_id)
    union all
    -- relevo: cada camión se lleva la parte de sus km
    select s.service_id, s.company_id, x.truck_id, false, x.parte, true, s.monto, s.km
    from s
    join rel on rel.service_id = s.service_id
    cross join lateral (
      select case when coalesce(rel.d1, 0) + coalesce(rel.d2, 0) > 0
                       and rel.d1 is not null and rel.d2 is not null
                  then (rel.d1 / (rel.d1 + rel.d2))::numeric
                  else 0.5 end as p1
    ) q
    cross join lateral (
      values (rel.from_truck_id, q.p1), (rel.to_truck_id, 1 - q.p1)
    ) as x(truck_id, parte)
  ),
  por_prest as (
    select p.truck_id, p.tercerizado, p.company_id,
           sum(p.monto * p.parte) as monto,
           sum(p.km * p.parte)    as km,
           count(distinct p.service_id) as servicios
    from partes p
    group by p.truck_id, p.tercerizado, p.company_id
  ),
  por_camion as (
    select p.truck_id, p.tercerizado,
           sum(p.monto * p.parte) as monto,
           sum(p.km * p.parte)    as km,
           count(distinct p.service_id) as servicios,
           count(distinct p.service_id) filter (where p.relevo) as relevos
    from partes p
    group by p.truck_id, p.tercerizado
  )
  select jsonb_build_object(
    'desde', v_desde,
    'hasta', v_hasta,
    'servicios', (select count(*) from s),
    'monto', round(coalesce((select sum(monto) from s), 0), 2),
    'por_camion', coalesce((
      select jsonb_agg(jsonb_build_object(
               'truck_id',    c.truck_id,
               'tipo_fila',   case when c.tercerizado then 'tercerizado'
                                   when c.truck_id is null then 'sin_camion'
                                   else 'camion' end,
               'interno',     nullif(btrim(t.numero_interno), ''),
               'patente',     t.plate,
               'tipo_equipo', t.tipo_equipo,
               'monto',       round(c.monto, 2),
               'km',          round(c.km, 2),
               'servicios',   c.servicios,
               'relevos',     c.relevos,
               'prestadoras', coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'id',        pp.company_id,
                           'nombre',    coalesce(nullif(btrim(co.trade_name), ''), co.legal_name, 'Sin prestadora'),
                           'monto',     round(pp.monto, 2),
                           'km',        round(pp.km, 2),
                           'servicios', pp.servicios)
                         order by pp.monto desc, pp.servicios desc)
                  from por_prest pp
                  left join public.companies co on co.company_id = pp.company_id
                  where pp.truck_id is not distinct from c.truck_id
                    and pp.tercerizado = c.tercerizado
               ), '[]'::jsonb))
             order by (c.truck_id is null), c.monto desc, c.servicios desc)
      from por_camion c
      left join public.trucks t on t.truck_id = c.truck_id
    ), '[]'::jsonb)
  )
  into v_out;

  return v_out;
end;
$function$;

revoke all on function public.dashboard_facturacion_camiones_v1(date, date, uuid[], uuid[], uuid[]) from public, anon;
grant execute on function public.dashboard_facturacion_camiones_v1(date, date, uuid[], uuid[], uuid[]) to authenticated;
