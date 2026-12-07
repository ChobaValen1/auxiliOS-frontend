-- Mantenimiento > Configuración: reglas CRUD de talleres, sistemas, trabajos y planes de service.
--  · maint_catalog_usage_v1: cuánto se usa cada ítem (para mostrarlo y decidir si se puede eliminar).
--  · maint_catalog_delete_v1: elimina SÓLO lo que nunca se usó; si tiene uso, hay que darlo de baja.
--  · maint_plan_save_v1: crea/edita un plan de service con validación (nombre único, intervalos).
-- Sólo Administración escribe; Supervisión puede leer el uso.
begin;

create or replace function public.maint_catalog_usage_v1()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if auth.uid() is null or app_private.maint_role_v1() not in ('administracion', 'supervision') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'workshop', coalesce((select jsonb_object_agg(w.workshop_id::text, (select count(*) from public.truck_repairs r where r.workshop_id = w.workshop_id))
                           from public.maint_workshops w), '{}'::jsonb),
    'system', coalesce((select jsonb_object_agg(s.system_id::text,
                 (select count(*) from public.truck_repair_jobs rj where rj.system_id = s.system_id)
               + (select count(*) from public.maint_jobs j where j.system_id = s.system_id))
                         from public.maint_systems s), '{}'::jsonb),
    'job', coalesce((select jsonb_object_agg(j.job_id::text, (select count(*) from public.truck_repair_jobs rj where rj.job_id = j.job_id))
                      from public.maint_jobs j), '{}'::jsonb),
    'plan', coalesce((select jsonb_object_agg(p.id::text, jsonb_build_object(
                 'camiones', (select count(*) from public.truck_subscriptions s where s.master_plan_id = p.id and coalesce(s.is_active, true)),
                 'tipos', (select count(*) from public.truck_type_plans b where b.master_plan_id = p.id),
                 'services', (select count(*) from public.maintenance_logs m where m.master_plan_id = p.id),
                 'trabajos', (select count(*) from public.maint_jobs j where j.plan_id = p.id)))
                       from public.master_service_plans p), '{}'::jsonb));
end $$;

create or replace function public.maint_catalog_delete_v1(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_kind text := p->>'kind'; v_id bigint := nullif(p->>'id', '')::bigint; v_n bigint;
begin
  if auth.uid() is null or app_private.maint_role_v1() <> 'administracion' then
    raise exception 'Sólo Administración elimina de las listas' using errcode = '42501';
  end if;
  if v_id is null then raise exception 'Falta el elemento'; end if;
  if v_kind = 'workshop' then
    select count(*) into v_n from public.truck_repairs where workshop_id = v_id;
    if v_n > 0 then raise exception 'Este taller tiene % arreglo(s): dalo de baja en vez de eliminarlo', v_n; end if;
    delete from public.maint_workshops where workshop_id = v_id;
  elsif v_kind = 'system' then
    select count(*) into v_n from public.truck_repair_jobs where system_id = v_id;
    if v_n > 0 then raise exception 'Este sistema se usó en % trabajo(s) cargado(s): dalo de baja', v_n; end if;
    select count(*) into v_n from public.maint_jobs where system_id = v_id;
    if v_n > 0 then raise exception 'Este sistema tiene % trabajo(s) en su lista: eliminá o mové esos trabajos primero', v_n; end if;
    delete from public.maint_systems where system_id = v_id;
  elsif v_kind = 'job' then
    select count(*) into v_n from public.truck_repair_jobs where job_id = v_id;
    if v_n > 0 then raise exception 'Este trabajo se usó en % arreglo(s): dalo de baja', v_n; end if;
    delete from public.maint_jobs where job_id = v_id;
  elsif v_kind = 'plan' then
    select count(*) into v_n from public.truck_subscriptions where master_plan_id = v_id;
    if v_n > 0 then raise exception 'Este plan lo tienen % camión(es): dalo de baja', v_n; end if;
    select count(*) into v_n from public.truck_type_plans where master_plan_id = v_id;
    if v_n > 0 then raise exception 'Este plan es base de % tipo(s) de móvil: sacalo de la lista del tipo o dalo de baja', v_n; end if;
    select count(*) into v_n from public.maintenance_logs where master_plan_id = v_id;
    if v_n > 0 then raise exception 'Este plan tiene % service(s) en el historial: dalo de baja', v_n; end if;
    select count(*) into v_n from public.maint_jobs where plan_id = v_id;
    if v_n > 0 then raise exception 'Este plan está ligado a % trabajo(s) de la lista: dalo de baja', v_n; end if;
    delete from public.master_service_plans where id = v_id;
  else
    raise exception 'Lista desconocida';
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.maint_plan_save_v1(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_id bigint := nullif(p->>'id', '')::bigint;
        v_name text := btrim(regexp_replace(coalesce(p->>'name', ''), '\s+', ' ', 'g'));
        v_type text := p->>'trigger_type';
        v_km integer := nullif(p->>'interval_km', '')::integer;
        v_hs integer := nullif(p->>'interval_hours', '')::integer;
        v_alert integer := coalesce(nullif(p->>'alert_before_km', '')::integer, 500);
        v_new bigint;
begin
  if auth.uid() is null or app_private.maint_role_v1() <> 'administracion' then
    raise exception 'Sólo Administración edita los planes' using errcode = '42501';
  end if;
  if length(v_name) < 3 then raise exception 'Escribí el nombre del plan (mínimo 3 letras)'; end if;
  if v_type not in ('km', 'hours', 'both') then raise exception 'Elegí cómo se mide el plan'; end if;
  if v_type in ('km', 'both') and coalesce(v_km, 0) <= 0 then raise exception 'Cargá cada cuántos km se repite'; end if;
  if v_type in ('hours', 'both') and coalesce(v_hs, 0) <= 0 then raise exception 'Cargá cada cuántas horas se repite'; end if;
  if v_type = 'hours' then v_km := null; elsif v_type = 'km' then v_hs := null; end if;
  if v_alert < 0 or (v_km is not null and v_alert >= v_km) then raise exception 'El aviso previo tiene que ser menor que el intervalo'; end if;
  if exists (select 1 from public.master_service_plans m where lower(btrim(m.name)) = lower(v_name) and (v_id is null or m.id <> v_id)) then
    raise exception 'Ya existe un plan "%"', v_name;
  end if;
  if v_id is null then
    insert into public.master_service_plans (name, trigger_type, interval_km, interval_hours, alert_before_km, activo)
    values (v_name, v_type, v_km, v_hs, v_alert, true) returning id into v_new;
  else
    update public.master_service_plans set name = v_name, trigger_type = v_type, interval_km = v_km, interval_hours = v_hs,
           alert_before_km = v_alert, activo = coalesce((p->>'activo')::boolean, activo)
     where id = v_id returning id into v_new;
  end if;
  if v_new is null then raise exception 'No se encontró el plan'; end if;
  return jsonb_build_object('ok', true, 'id', v_new);
end $$;

revoke all on function public.maint_catalog_usage_v1(), public.maint_catalog_delete_v1(jsonb), public.maint_plan_save_v1(jsonb) from public, anon;
grant execute on function public.maint_catalog_usage_v1(), public.maint_catalog_delete_v1(jsonb), public.maint_plan_save_v1(jsonb) to authenticated;

commit;
