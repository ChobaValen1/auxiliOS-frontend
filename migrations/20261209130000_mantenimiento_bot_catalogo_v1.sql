-- Catálogo para el bot de WhatsApp: mismo contenido que maint_catalog_v1 pero
-- sin depender de la sesión (el bot corre con service_role). Sólo lectura.
create or replace function public.maint_bot_catalog_v1()
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'workshops', coalesce((select jsonb_agg(jsonb_build_object('workshop_id', w.workshop_id, 'name', w.name, 'is_active', w.is_active) order by w.name) from public.maint_workshops w where w.is_active), '[]'::jsonb),
    'systems', coalesce((select jsonb_agg(jsonb_build_object('system_id', s.system_id, 'code', s.code, 'name', s.name) order by s.sort_order, s.name) from public.maint_systems s where s.is_active), '[]'::jsonb),
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('job_id', j.job_id, 'system_id', j.system_id, 'name', j.name) order by j.sort_order, j.name) from public.maint_jobs j where j.is_active), '[]'::jsonb),
    'trucks', coalesce((select jsonb_agg(jsonb_build_object('truck_id', t.truck_id, 'plate', t.plate) order by t.plate) from public.trucks t where not coalesce(t.is_test, false) and t.status = 'active'), '[]'::jsonb))
$$;
revoke all on function public.maint_bot_catalog_v1() from public, anon, authenticated;
grant execute on function public.maint_bot_catalog_v1() to service_role;
