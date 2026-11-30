-- El chofer veía menos servicios que Administración (ej. Pablo: 138 vs 151 en noviembre 2026).
-- Causa: el resumen del chofer (driver_month_ops_v1) y «Tu actividad» (driver-km-v1.js) cuentan
-- remitos de sus jornadas; Administración (liquidación, driver_payroll_service_count_v2) cuenta
-- servicios finalizados con o sin remito. Los servicios cerrados sin remito
-- (document_status = 'exception_approved', muchos activados por el chofer en origen) quedaban
-- fuera para el chofer.
-- Arreglo: una sola fuente para los dos lados.
--   1) app_private.driver_payroll_service_entries_v1: los servicios que cuenta la liquidación, con su día.
--   2) driver_payroll_service_count_v2 cuenta esas filas (mismo resultado que antes).
--   3) driver_month_ops_v1: 'servicios' y 'por_dia' salen de esa fuente (cobros y km sin cambios).
--   4) get_driver_service_days_v1: servicios por día del chofer logueado, para «Tu actividad».

create or replace function app_private.driver_payroll_service_entries_v1(p_driver uuid, p_from date, p_until date)
returns table(entry_key text, service_day date, service_id uuid, remito_id integer)
language sql stable security definer set search_path to ''
as $function$
  with entries as (
    select 's:'||c.service_id as key, c.completed_at as at, c.service_id, c.remito_id
      from app_private.completed_driver_services_v2() c
     where c.driver_id=p_driver
       and c.completed_at >= (p_from::timestamp at time zone 'America/Argentina/Buenos_Aires')
       and c.completed_at < (p_until::timestamp at time zone 'America/Argentina/Buenos_Aires')
    union all
    -- Remitos firmados sueltos o de servicios todavía abiertos (igual que la liquidación).
    select coalesce('s:'||r.operator_service_id,'r:'||r.remito_id), r.created_at_device, r.operator_service_id, r.remito_id
      from public.remitos r
      left join public.operator_services s on s.service_id=r.operator_service_id
     where r.driver_id=p_driver and r.status='firmado'
       and (s.service_id is null or (s.status not in ('completed','cancelled') and s.logistics_type='own'))
       and not exists(select 1 from public.operator_services x where x.remito_id=r.remito_id and x.status in ('completed','cancelled'))
       and r.created_at_device >= (p_from::timestamp at time zone 'America/Argentina/Buenos_Aires')
       and r.created_at_device < (p_until::timestamp at time zone 'America/Argentina/Buenos_Aires')
  )
  select distinct on (key) key, (at at time zone 'America/Argentina/Buenos_Aires')::date, service_id, remito_id
    from entries order by key, at;
$function$;

revoke all on function app_private.driver_payroll_service_entries_v1(uuid,date,date) from public, anon, authenticated;

create or replace function app_private.driver_payroll_service_count_v2(p_driver uuid, p_from date, p_until date)
returns bigint
language sql stable security definer set search_path to ''
as $function$
  select count(*) from app_private.driver_payroll_service_entries_v1(p_driver,p_from,p_until);
$function$;

create or replace function app_private.driver_month_ops_v1(p_driver uuid, p_from date)
returns jsonb
language sql stable security definer set search_path to ''
as $function$
  with logs as (
    select j.log_id, j.log_date, j.truck_id, j.status,
           case when j.status = 'closed' and j.km_final is not null and j.km_inicio is not null then greatest(0, j.km_final - j.km_inicio) else 0 end as km,
           case when j.horas_final is not null and j.horas_inicio is not null then greatest(0, j.horas_final - j.horas_inicio) else 0 end as horas
      from public.daily_logs j
     where j.driver_id = p_driver and j.status in ('open','closed')
       and j.log_date >= p_from and j.log_date < (p_from + interval '1 month')::date
  ), rem as (
    select r.remito_id, r.log_id, r.addons_version, r.pago_1_metodo, r.pago_1_monto, r.pago_2_metodo, r.pago_2_monto,
           (r.addons_version >= 2
             or exists (select 1 from public.remito_toll_reports t where t.remito_id = r.remito_id)
             or exists (select 1 from public.remito_excess_reports e where e.remito_id = r.remito_id)) as v2
      from public.remitos r join logs l on l.log_id = r.log_id
     where r.status <> 'anulado'
  ), svc as (
    -- Misma fuente que la liquidación: servicios finalizados con o sin remito, una sola vez.
    select e.service_day from app_private.driver_payroll_service_entries_v1(p_driver, p_from, (p_from + interval '1 month')::date) e
  ), lines as (
    select case when pago_1_metodo in ('efectivo','cash') then 'cash' when pago_1_metodo in ('transferencia','transfer') then 'transfer' when pago_1_metodo in ('tarjeta','card') then 'card' else 'other' end m, coalesce(pago_1_monto,0) a
      from rem where not v2 and coalesce(pago_1_monto,0) > 0
    union all
    select case when pago_2_metodo in ('efectivo','cash') then 'cash' when pago_2_metodo in ('transferencia','transfer') then 'transfer' when pago_2_metodo in ('tarjeta','card') then 'card' else 'other' end, coalesce(pago_2_monto,0)
      from rem where not v2 and coalesce(pago_2_monto,0) > 0
    union all
    select coalesce(nullif(x.method,''),'other'), x.amount
      from rem cross join lateral app_private.remito_customer_payment_lines_v1(rem.remito_id) x
     where rem.v2
    union all
    select coalesce(l->>'method','other'), (l->>'amount')::numeric
      from public.service_collection_reports c join rem on rem.remito_id = c.remito_id
      cross join lateral jsonb_array_elements(c.lines) l
     where c.status <> 'rejected'
  ), fuel as (
    select f.liters, f.total_cost
      from public.fuel_records f
      join logs l on l.log_id = app_private.resolve_fuel_journey(f.log_id, f.truck_id, f.fuel_date)
     where coalesce(f.status,'') <> 'voided' and f.voided_at is null
  ), km_days as (
    select l.log_date, sum(l.km) km from logs l group by l.log_date
  ), svc_days as (
    select service_day, count(*) servicios from svc group by service_day
  ), days as (
    select coalesce(k.log_date, s.service_day) log_date, coalesce(k.km,0) km, coalesce(s.servicios,0) servicios
      from km_days k full join svc_days s on s.service_day = k.log_date
  )
  select jsonb_build_object(
    'servicios', (select count(*) from svc),
    'jornadas', (select count(*) from logs),
    'jornadas_cerradas', (select count(*) from logs where status = 'closed'),
    'km', (select coalesce(sum(km),0) from logs),
    'horas_motor', (select round(coalesce(sum(horas),0)::numeric, 1) from logs),
    'cobros', jsonb_build_object(
      'cash', (select coalesce(sum(a),0) from lines where m = 'cash'),
      'transfer', (select coalesce(sum(a),0) from lines where m = 'transfer'),
      'card', (select coalesce(sum(a),0) from lines where m = 'card'),
      'other', (select coalesce(sum(a),0) from lines where m not in ('cash','transfer','card')),
      'total', (select coalesce(sum(a),0) from lines)),
    'combustible', jsonb_build_object(
      'litros', (select coalesce(sum(liters),0) from fuel),
      'costo', (select coalesce(sum(total_cost),0) from fuel)),
    'por_dia', coalesce((select jsonb_agg(jsonb_build_object('fecha', log_date, 'km', km, 'servicios', servicios) order by log_date) from days), '[]'::jsonb)
  );
$function$;

-- «Tu actividad» del chofer: servicios por día (fecha de cierre; remitos sueltos por fecha de carga).
create or replace function public.get_driver_service_days_v1(p_from date, p_to date)
returns table(service_day date, services bigint)
language plpgsql stable security definer set search_path to ''
as $function$
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') <> 'chofer' then
    raise exception 'Sin permiso';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'Período inválido';
  end if;
  return query
    select e.service_day, count(*)
      from app_private.driver_payroll_service_entries_v1(auth.uid(), p_from, p_to + 1) e
     group by e.service_day order by e.service_day;
end $function$;

revoke all on function public.get_driver_service_days_v1(date,date) from public, anon;
grant execute on function public.get_driver_service_days_v1(date,date) to authenticated;
