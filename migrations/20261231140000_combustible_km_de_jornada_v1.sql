-- Combustible: el km de la carga es el odómetro de la jornada, no el que dice el ticket.
-- 1) create_driver_fuel_record_v1 sólo guarda un km que cierre con la jornada de esa fecha. Si no cierra, la carga
--    entra igual pero sin km («Sin km» en Combustible): un teléfono con la app vieja o la cola sin señal no la pierden.
-- 2) El km del camión se recalcula con las jornadas y los services, sin las cargas: por un ticket con 987.898 km el
--    camión PHG898 saltaba a ese número en cada cierre.
-- No cambia ninguna carga ya guardada.
begin;

-- La jornada que manda: la última del chofer con ese camión que empezó ese día o antes. Misma regla que
-- jornadaDe() en fuel-numbers-v1.js: 50 km de margen y hasta 1.500 km desde el inicio si sigue abierta.
create or replace function app_private.fuel_km_en_jornada_v1(p_truck_id integer, p_driver uuid, p_fecha date, p_km integer)
returns boolean
language sql
stable
security definer
set search_path to 'public', 'app_private', 'pg_temp'
as $function$
  select coalesce((
    select p_km between d.km_inicio - 50
                    and case when d.status = 'closed' and d.km_final >= d.km_inicio then d.km_final + 50 else d.km_inicio + 1500 end
    from public.daily_logs d
    where d.truck_id = p_truck_id and d.driver_id = p_driver and d.status <> 'voided'
      and d.km_inicio > 0 and d.log_date <= p_fecha
    order by d.log_date desc, d.log_id desc
    limit 1
  ), true) -- sin jornada con qué comparar no se descarta
$function$;
revoke all on function app_private.fuel_km_en_jornada_v1(integer, uuid, date, integer) from public;

do $$
declare
  v_def text;
  v_new text;
begin
  -- Se agrega el control a la función vigente, sin volver a escribir el resto.
  v_def := pg_get_functiondef('public.create_driver_fuel_record_v1(jsonb)'::regprocedure);
  v_new := replace(v_def, '  insert into public.fuel_records(',
    '  if v_km is not null and not app_private.fuel_km_en_jornada_v1(v_truck_id, v_driver, v_fuel_date, v_km) then' || chr(10) ||
    '    v_km := null; -- no es el odómetro de la jornada' || chr(10) ||
    '  end if;' || chr(10) || chr(10) ||
    '  insert into public.fuel_records(');
  if v_new = v_def or position('fuel_km_en_jornada_v1' in v_def) > 0 then
    raise exception 'create_driver_fuel_record_v1 no es la versión esperada';
  end if;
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
