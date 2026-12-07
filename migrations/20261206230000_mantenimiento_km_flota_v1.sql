-- Mantenimiento · Resumen (maqueta v13 aprobada por Valentin el 2026-12-06):
-- km recorridos por camión y por mes, para calcular el costo por km y la matriz
-- de rentabilidad, y el tipo de móvil y la foto de cada camión (para la imagen). Sale de las jornadas (daily_logs.km_recorridos), sólo jornadas cerradas.
-- Sólo lectura; Administración y Supervisión (el chofer no ve el Resumen).
begin;

create or replace function public.maint_fleet_km_v1(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_role text := app_private.maint_role_v1();
begin
  if auth.uid() is null or v_role not in ('administracion', 'supervision') then
    raise exception 'Sin permiso para ver el resumen de Mantenimiento' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'trucks', coalesce((select jsonb_agg(jsonb_build_object('truck_id', t.truck_id, 'tipo_equipo', t.tipo_equipo, 'foto_url', t.foto_url) order by t.truck_id)
                          from public.trucks t where not coalesce(t.is_test, false)), '[]'::jsonb),
    'km', coalesce((
    select jsonb_agg(jsonb_build_object('truck_id', x.truck_id, 'ym', x.ym, 'km', x.km, 'jornadas', x.n) order by x.truck_id, x.ym)
      from (select d.truck_id, to_char(d.log_date, 'YYYY-MM') as ym,
                   sum(greatest(coalesce(d.km_recorridos, 0), 0))::bigint as km, count(*) as n
              from public.daily_logs d
             where d.truck_id is not null
               and d.log_date between p_from and p_to
               and d.status = 'closed'
             group by d.truck_id, to_char(d.log_date, 'YYYY-MM')) x
  ), '[]'::jsonb));
end $$;

revoke all on function public.maint_fleet_km_v1(date, date) from public, anon;
grant execute on function public.maint_fleet_km_v1(date, date) to authenticated;

commit;
