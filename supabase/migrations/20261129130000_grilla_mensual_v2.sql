-- Grilla mensual v2: notas, segundo chofer, horarios, cambios del día y lectura para operadores.
--
-- Todo es aditivo: el código anterior sigue funcionando con esta migración aplicada.
-- driver2_id no lleva FK a propósito: con dos FK a users, el embed users(full_name)
-- que usa el código actual pasa a ser ambiguo en PostgREST y la grilla deja de cargar.
-- La validez del segundo chofer la controla el trigger.

alter table public.asignaciones_grilla
  add column if not exists driver2_id   uuid,
  add column if not exists hora_desde   time,
  add column if not exists hora_hasta   time,
  add column if not exists hora_desde2  time,
  add column if not exists hora_hasta2  time,
  add column if not exists nota         text,
  add column if not exists updated_at   timestamptz,
  add column if not exists updated_by   uuid,
  add column if not exists cambio_previo jsonb;

alter table public.asignaciones_grilla drop constraint if exists chk_grilla_nota_largo;
alter table public.asignaciones_grilla add constraint chk_grilla_nota_largo check (nota is null or char_length(nota) <= 500);

alter table public.asignaciones_grilla drop constraint if exists chk_grilla_driver2;
alter table public.asignaciones_grilla add constraint chk_grilla_driver2 check (
  driver2_id is null or (estado = 'asignado' and driver2_id is distinct from driver_id)
);

create index if not exists idx_grilla_driver2 on public.asignaciones_grilla (driver2_id, fecha) where driver2_id is not null;

-- Fecha de hoy en Argentina (la grilla es por día calendario local).
create or replace function app_private.grilla_hoy() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$;

-- Marca de "cambio del día": si se cambia quién maneja (o franco/taller) de un día que ya llegó,
-- se guarda cómo estaba para mostrarlo en la grilla. Notas y horarios no cuentan como cambio.
create or replace function app_private.grilla_v2_before_write() returns trigger
language plpgsql security definer set search_path = '' as $f$
declare
  v_hoy date := app_private.grilla_hoy();
  v_nombre text;
  v_nombre2 text;
begin
  if new.driver2_id is not null and not exists (select 1 from public.users u where u.user_id = new.driver2_id) then
    raise exception 'El segundo chofer no existe' using errcode = '23503';
  end if;
  if new.nota is not null then
    new.nota := nullif(btrim(new.nota), '');
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();

  if tg_op = 'UPDATE' then
    if (old.estado, old.driver_id, old.driver2_id) is distinct from (new.estado, new.driver_id, new.driver2_id) then
      if new.fecha <= v_hoy then
        -- Se conserva el estado original del día si hubo varios cambios.
        if old.cambio_previo is not null and (old.cambio_previo->>'fecha_cambio')::date = v_hoy then
          new.cambio_previo := old.cambio_previo || jsonb_build_object('at', now(), 'por', auth.uid());
        else
          select full_name into v_nombre from public.users where user_id = old.driver_id;
          select full_name into v_nombre2 from public.users where user_id = old.driver2_id;
          new.cambio_previo := jsonb_build_object(
            'estado', old.estado, 'driver_id', old.driver_id, 'nombre', v_nombre,
            'driver2_id', old.driver2_id, 'nombre2', v_nombre2,
            'fecha_cambio', v_hoy, 'at', now(), 'por', auth.uid());
        end if;
      else
        new.cambio_previo := null; -- planificación a futuro: no es un cambio no previsto
      end if;
    else
      new.cambio_previo := old.cambio_previo;
    end if;
  else
    new.cambio_previo := null; -- completar una celda vacía no es un cambio
  end if;
  return new;
end $f$;
revoke all on function app_private.grilla_v2_before_write() from public, anon, authenticated;

drop trigger if exists trg_grilla_v2_before_write on public.asignaciones_grilla;
create trigger trg_grilla_v2_before_write before insert or update on public.asignaciones_grilla
  for each row execute function app_private.grilla_v2_before_write();

-- Lectura: los operadores ven la grilla (sin editar) y el chofer también ve los días en que es segundo chofer.
drop policy if exists grid_read_management on public.asignaciones_grilla;
create policy grid_read_management on public.asignaciones_grilla for select to authenticated
  using (app_private.current_auxilios_role() in ('administracion', 'supervision', 'operador'));

drop policy if exists grid_read_driver_own on public.asignaciones_grilla;
create policy grid_read_driver_own on public.asignaciones_grilla for select to authenticated
  using (driver_id = auth.uid() or driver2_id = auth.uid());

-- Datos de la grilla para administración, supervisión y operadores, con nombres.
-- El operador no lee users ni daily_logs directo, por eso va todo junto acá (sin importes).
create or replace function public.grilla_rango_v1(p_desde date, p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare
  v_hoy date := app_private.grilla_hoy();
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(), '') not in ('administracion', 'supervision', 'operador') then
    raise exception 'Sin permiso para ver la grilla' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 62 then
    raise exception 'Rango de fechas inválido' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'trucks', coalesce((select jsonb_agg(jsonb_build_object('truck_id', t.truck_id, 'plate', t.plate, 'numero_interno', t.numero_interno)
        order by t.numero_interno) from public.trucks t where t.status in ('active', 'activo')), '[]'::jsonb),
    'choferes', coalesce((select jsonb_agg(jsonb_build_object('user_id', u.user_id, 'full_name', u.full_name) order by u.full_name)
        from public.users u where u.role_id = 3), '[]'::jsonb),
    'asignaciones', coalesce((select jsonb_agg(jsonb_build_object(
        'asignacion_id', g.asignacion_id, 'fecha', g.fecha, 'truck_id', g.truck_id, 'estado', g.estado,
        'driver_id', g.driver_id, 'driver2_id', g.driver2_id,
        'hora_desde', to_char(g.hora_desde, 'HH24:MI'), 'hora_hasta', to_char(g.hora_hasta, 'HH24:MI'),
        'hora_desde2', to_char(g.hora_desde2, 'HH24:MI'), 'hora_hasta2', to_char(g.hora_hasta2, 'HH24:MI'),
        'nota', g.nota, 'cambio_previo', g.cambio_previo, 'updated_at', g.updated_at,
        'users', case when u1.user_id is null then null else jsonb_build_object('full_name', u1.full_name) end,
        'chofer2', case when u2.user_id is null then null else jsonb_build_object('full_name', u2.full_name) end,
        'trucks', jsonb_build_object('numero_interno', t.numero_interno, 'plate', t.plate)))
      from public.asignaciones_grilla g
      join public.trucks t on t.truck_id = g.truck_id
      left join public.users u1 on u1.user_id = g.driver_id
      left join public.users u2 on u2.user_id = g.driver2_id
      where g.fecha between p_desde and p_hasta), '[]'::jsonb),
    'feriados', coalesce((select jsonb_agg(jsonb_build_object('fecha', f.fecha, 'nombre', f.nombre))
        from public.feriados f where f.fecha between p_desde and p_hasta), '[]'::jsonb),
    'logs', coalesce((select jsonb_agg(jsonb_build_object(
        'log_id', d.log_id, 'driver_id', d.driver_id, 'truck_id', d.truck_id, 'log_date', d.log_date,
        'hora_inicio', d.hora_inicio, 'status', d.status, 'grilla_motivo', d.grilla_motivo,
        'users', jsonb_build_object('full_name', u.full_name),
        'trucks', jsonb_build_object('numero_interno', t.numero_interno, 'plate', t.plate)))
      from public.daily_logs d
      left join public.users u on u.user_id = d.driver_id
      left join public.trucks t on t.truck_id = d.truck_id
      where d.log_date between p_desde and least(p_hasta, v_hoy) and d.status::text <> 'voided'), '[]'::jsonb)
  );
end $f$;
revoke all on function public.grilla_rango_v1(date, date) from public, anon;
grant execute on function public.grilla_rango_v1(date, date) to authenticated;
