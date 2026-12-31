-- Combustible: el km de la carga es el odómetro de la jornada, no el que dice el ticket.
-- 0) La jornada de la carga la decide la fecha del ticket, no la jornada que esté abierta al cargarlo.
-- 1) create_driver_fuel_record_v1 sólo guarda un km que cierre con la jornada de esa fecha. Si no cierra, la carga
--    entra igual pero sin km («Sin km» en Combustible): un teléfono con la app vieja o la cola sin señal no la pierden.
-- 2) El km del camión se recalcula con las jornadas y los services, sin las cargas: por un ticket con 987.898 km el
--    camión PHG898 saltaba a ese número en cada cierre.
-- No cambia ninguna carga ya guardada.
begin;

-- La jornada del chofer con ese camión según la fecha del ticket: la de ese día o la anterior si siguió después de
-- medianoche; entre las dos, la que cierra con el km. Si no trabajó ese día, la última anterior; si no hay, la siguiente.
-- km_ok: el km entra en la banda (50 km de margen; hasta 1.500 km desde el inicio si sigue abierta).
-- Misma regla que jornadaDe() en fuel-numbers-v1.js.
create or replace function app_private.fuel_journey_for_ticket_v1(p_truck_id integer, p_driver uuid, p_fecha date, p_km integer)
returns table(log_id integer, km_ok boolean)
language sql
stable
security definer
set search_path to 'public', 'app_private', 'pg_temp'
as $function$
  with j as (
    select d.log_id, d.log_date, d.km_inicio ini, d.log_date <= p_fecha as antes,
      d.log_date = p_fecha or (d.log_date < p_fecha and (d.status = 'open'
        or coalesce((d.closed_at at time zone 'America/Argentina/Buenos_Aires')::date >= p_fecha, false))) as cubre,
      case when d.status = 'closed' and d.km_final >= d.km_inicio then d.km_final end as fin
    from public.daily_logs d
    where d.truck_id = p_truck_id and d.driver_id = p_driver and d.status <> 'voided'
  ), b as (
    select j.*, case when fin is null then ini + 1500 when cubre then fin else fin + 1500 end as tope,
      case when fin is null then ini + 1500 when cubre then fin + 50 else fin + 1500 end as hasta
    from j
  )
  select b.log_id, coalesce(not b.antes or coalesce(b.ini, 0) <= 0 or p_km between b.ini - 50 and b.hasta, true)
  from b
  order by b.antes desc, b.cubre desc,
    case when not b.cubre or p_km is null or b.ini is null then 0
         when p_km between b.ini and b.tope then 2
         when p_km between b.ini - 50 and b.hasta then 1 else 0 end desc,
    abs(b.log_date - p_fecha), b.log_id desc
  limit 1
$function$;
revoke all on function app_private.fuel_journey_for_ticket_v1(integer, uuid, date, integer) from public;

do $$
declare
  v_def text;
  v_new text;
  v_ini integer;
  v_fin integer;
begin
  -- Se cambia sólo el tramo que elige la jornada en la función vigente, sin volver a escribir el resto.
  v_def := pg_get_functiondef('public.create_driver_fuel_record_v1(jsonb)'::regprocedure);
  v_ini := position('  if v_log_id is not null then' in v_def);
  v_fin := position('  select fuel_id into v_fuel_id' in v_def);
  if v_ini = 0 or v_fin <= v_ini or position('fuel_journey_for_ticket_v1' in v_def) > 0 then
    raise exception 'create_driver_fuel_record_v1 no es la versión esperada';
  end if;
  v_new := left(v_def, v_ini - 1) ||
    '  -- La fecha del ticket decide la jornada; un km que no cierra con ella no se guarda.' || chr(10) ||
    '  select f.log_id, case when f.km_ok then v_km end into v_log_id, v_km' || chr(10) ||
    '  from app_private.fuel_journey_for_ticket_v1(v_truck_id, v_driver, v_fuel_date, v_km) f;' || chr(10) ||
    '  if v_log_id is null then raise exception ''No hay una jornada valida para registrar la carga''; end if;' || chr(10) || chr(10) ||
    substr(v_def, v_fin);
  execute v_new;

  v_def := pg_get_functiondef('app_private.recompute_truck_odometer_after_correction(integer,integer)'::regprocedure);
  v_new := regexp_replace(v_def, '\s*coalesce\(\(\s*select max\(km_at_load\).*?\), 0\),', '');
  if v_new = v_def or position('fuel_records' in v_new) > 0 or position('daily_logs' in v_new) = 0 or position('maintenance_logs' in v_new) = 0 then
    raise exception 'recompute_truck_odometer_after_correction no es la versión esperada';
  end if;
  execute v_new;
end $$;

notify pgrst, 'reload schema';
commit;
