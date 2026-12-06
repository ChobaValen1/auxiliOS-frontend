-- Mantenimiento · días en el taller (decisión de Valentin, 2026-12-06: «Ingreso y
-- salida en el arreglo»). Reemplaza la regla del 30/11 de no registrar días fuera
-- de servicio. Dos fechas opcionales en el arreglo:
--   taller_in  = día que el camión entró al taller
--   taller_out = día que salió (vacío mientras sigue adentro)
-- Días parados = taller_out - taller_in (o hoy - taller_in si sigue en el taller).
-- Con eso el Resumen calcula Disponibilidad, Tiempo medio en taller y Días en taller.
-- Aditiva. Los arreglos «En taller» que ya existen toman la fecha del arreglo como ingreso.
begin;

alter table public.truck_repairs add column if not exists taller_in date;
alter table public.truck_repairs add column if not exists taller_out date;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'truck_repairs_taller_fechas_ck') then
    alter table public.truck_repairs add constraint truck_repairs_taller_fechas_ck
      check (taller_out is null or (taller_in is not null and taller_out >= taller_in));
  end if;
end $$;
update public.truck_repairs set taller_in = performed_on where status = 'en_taller' and taller_in is null;

create or replace function app_private.maint_repair_json_v1(p_repair_id bigint, p_uid uuid, p_role text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'repair_id', r.repair_id, 'truck_id', r.truck_id, 'plate', t.plate, 'numero_interno', t.numero_interno,
    'performed_on', r.performed_on, 'taller_in', r.taller_in, 'taller_out', r.taller_out, 'km', r.km, 'hours', r.hours, 'kind', r.kind, 'status', r.status,
    'workshop_id', r.workshop_id, 'workshop_name', w.name,
    'can_see_cost', (p_role in ('administracion', 'supervision') or r.created_by = p_uid),
    'total_cost', case when p_role in ('administracion', 'supervision') or r.created_by = p_uid then r.total_cost end,
    'invoice_number', case when p_role in ('administracion', 'supervision') or r.created_by = p_uid then r.invoice_number end,
    'receipt_path', case when p_role in ('administracion', 'supervision') or r.created_by = p_uid then r.receipt_path end,
    'notes', r.notes, 'needs_review', r.needs_review, 'source', r.source,
    'created_by', r.created_by, 'created_by_name', u.full_name, 'created_at', r.created_at, 'updated_at', r.updated_at,
    'mine', r.created_by = p_uid,
    'can_edit', (p_role = 'administracion' or (p_role = 'chofer' and r.created_by = p_uid and r.status <> 'resuelto')),
    'jobs', coalesce((select jsonb_agg(jsonb_build_object(
        'repair_job_id', rj.repair_job_id, 'system_id', rj.system_id, 'system_name', s.name, 'system_code', s.code,
        'job_id', rj.job_id, 'job_name', j.name, 'other_text', rj.other_text, 'position', rj.position, 'part', rj.part,
        'plan_id', j.plan_id) order by rj.sort_order, rj.repair_job_id)
      from public.truck_repair_jobs rj
      join public.maint_systems s on s.system_id = rj.system_id
      left join public.maint_jobs j on j.job_id = rj.job_id
     where rj.repair_id = r.repair_id), '[]'::jsonb))
  from public.truck_repairs r
  join public.trucks t on t.truck_id = r.truck_id
  left join public.maint_workshops w on w.workshop_id = r.workshop_id
  left join public.users u on u.user_id = r.created_by
  where r.repair_id = p_repair_id
$$;

create or replace function public.maint_repair_save_v1(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_role text := app_private.maint_role_v1(); v_uid uuid := auth.uid();
  v_id bigint := nullif(p->>'repair_id', '')::bigint;
  v_old public.truck_repairs%rowtype;
  v_truck integer := nullif(p->>'truck_id', '')::integer;
  v_date date := coalesce(nullif(p->>'performed_on', '')::date, (now() at time zone 'America/Argentina/Buenos_Aires')::date);
  v_km integer := nullif(p->>'km', '')::integer;
  v_hours integer := nullif(p->>'hours', '')::integer;
  v_kind text := p->>'kind'; v_status text := p->>'status';
  v_ws bigint := nullif(p->>'workshop_id', '')::bigint;
  v_cost numeric := nullif(p->>'total_cost', '')::numeric;
  v_jobs jsonb := coalesce(p->'jobs', '[]'::jsonb);
  v_job jsonb; v_sys bigint; v_jobid bigint; v_other text; v_i integer := 0; v_review boolean := false;
  v_tin date := nullif(p->>'taller_in', '')::date;
  v_tout date := nullif(p->>'taller_out', '')::date;
  v_receipt text := nullif(btrim(coalesce(p->>'receipt_path', '')), '');
begin
  if v_uid is null or v_role not in ('administracion', 'chofer') then
    raise exception 'Sin permiso para cargar arreglos' using errcode = '42501';
  end if;
  if v_id is not null then
    select * into v_old from public.truck_repairs where repair_id = v_id for update;
    if not found then raise exception 'El arreglo ya no existe'; end if;
    if v_role = 'chofer' and (v_old.created_by is distinct from v_uid or v_old.status = 'resuelto') then
      raise exception 'Sólo podés editar tus arreglos mientras no estén resueltos' using errcode = '42501';
    end if;
  end if;
  if v_truck is null or not exists (select 1 from public.trucks t where t.truck_id = v_truck) then raise exception 'Elegí el camión'; end if;
  if v_date > (now() at time zone 'America/Argentina/Buenos_Aires')::date + 1 then raise exception 'La fecha no puede ser futura'; end if;
  if v_kind is null or v_kind not in ('service', 'reparacion', 'control', 'neumaticos', 'siniestro') then raise exception 'Elegí el tipo de arreglo'; end if;
  if v_status is null or v_status not in ('reportado', 'en_taller', 'resuelto', 'cancelado') then raise exception 'Elegí el estado'; end if;
  if v_km is null then raise exception 'Ingresá el kilometraje'; end if;
  if v_km < 0 or coalesce(v_hours, 0) < 0 then raise exception 'Km y horas no pueden ser negativos'; end if;
  if v_cost is not null and (v_cost < 0 or v_cost <> trunc(v_cost)) then raise exception 'El costo va en pesos enteros'; end if;
  if v_ws is not null and not exists (select 1 from public.maint_workshops w where w.workshop_id = v_ws and (w.is_active or w.workshop_id = v_old.workshop_id)) then
    raise exception 'Elegí un taller de la lista';
  end if;
  if v_status = 'resuelto' and v_ws is null then raise exception 'Elegí el taller para marcarlo resuelto'; end if;
  if v_status = 'resuelto' and v_cost is null then raise exception 'Ingresá el costo final para marcarlo resuelto'; end if;
  if v_tout is not null and v_tin is null then raise exception 'Ingresá la fecha de ingreso al taller'; end if;
  if v_tout is not null and v_tout < v_tin then raise exception 'La salida del taller no puede ser antes del ingreso'; end if;
  if v_tin > (now() at time zone 'America/Argentina/Buenos_Aires')::date + 1 or v_tout > (now() at time zone 'America/Argentina/Buenos_Aires')::date + 1 then raise exception 'Las fechas del taller no pueden ser futuras'; end if;
  if jsonb_typeof(v_jobs) <> 'array' or jsonb_array_length(v_jobs) = 0 then raise exception 'Agregá al menos un trabajo'; end if;
  if jsonb_array_length(v_jobs) > 30 then raise exception 'Demasiados trabajos en un arreglo'; end if;
  if v_receipt is not null and v_receipt <> coalesce(v_old.receipt_path, '') and split_part(v_receipt, '/', 1) <> v_uid::text then
    raise exception 'Comprobante inválido';
  end if;
  -- Chofer editando un arreglo con montos de otro no puede llegar acá (sólo edita los suyos).

  if v_id is null then
    insert into public.truck_repairs (truck_id, performed_on, taller_in, taller_out, km, hours, kind, status, workshop_id, total_cost, invoice_number,
           receipt_path, notes, source, created_by, updated_by, resolved_at)
    values (v_truck, v_date, v_tin, v_tout, v_km, v_hours, v_kind, v_status, v_ws, v_cost, nullif(btrim(coalesce(p->>'invoice_number', '')), ''),
           v_receipt, nullif(btrim(coalesce(p->>'notes', '')), ''),
           case when p->>'source' = 'whatsapp' then 'whatsapp' else 'app' end, v_uid, v_uid,
           case when v_status = 'resuelto' then now() end)
    returning repair_id into v_id;
  else
    update public.truck_repairs set truck_id = v_truck, performed_on = v_date, taller_in = v_tin, taller_out = v_tout, km = v_km, hours = v_hours, kind = v_kind,
           status = v_status, workshop_id = v_ws, total_cost = v_cost,
           invoice_number = nullif(btrim(coalesce(p->>'invoice_number', '')), ''), receipt_path = v_receipt,
           notes = nullif(btrim(coalesce(p->>'notes', '')), ''), updated_by = v_uid, updated_at = now(),
           resolved_at = case when v_status = 'resuelto' then coalesce(v_old.resolved_at, now()) end
     where repair_id = v_id;
    delete from public.truck_repair_jobs where repair_id = v_id;
  end if;

  for v_job in select * from jsonb_array_elements(v_jobs) loop
    v_sys := nullif(v_job->>'system_id', '')::bigint;
    v_jobid := nullif(v_job->>'job_id', '')::bigint;
    v_other := nullif(btrim(coalesce(v_job->>'other_text', '')), '');
    if v_sys is null or not exists (select 1 from public.maint_systems s where s.system_id = v_sys) then raise exception 'Elegí el sistema de cada trabajo'; end if;
    if v_jobid is not null and not exists (select 1 from public.maint_jobs j where j.job_id = v_jobid and j.system_id = v_sys) then
      raise exception 'Hay un trabajo que no corresponde a su sistema';
    end if;
    if v_jobid is null and v_other is null then raise exception 'Elegí el trabajo o escribilo en "Otro"'; end if;
    if v_jobid is null then v_review := true; end if;
    insert into public.truck_repair_jobs (repair_id, system_id, job_id, other_text, position, part, sort_order)
    values (v_id, v_sys, v_jobid, case when v_jobid is null then left(v_other, 200) end,
            nullif(v_job->>'position', ''), nullif(left(btrim(coalesce(v_job->>'part', '')), 120), ''), v_i);
    v_i := v_i + 1;
  end loop;

  -- Lo que no entra en las listas lo revisa Administración. Si guarda Administración, queda revisado.
  update public.truck_repairs set needs_review = (v_role = 'chofer' and v_review) or (v_role = 'administracion' and coalesce((p->>'keep_review')::boolean, false))
   where repair_id = v_id;
  perform app_private.maint_sync_plans_v1(v_id);
  return app_private.maint_repair_json_v1(v_id, v_uid, v_role);
end $$;

commit;
