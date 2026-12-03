-- Mantenimiento v1: todos los arreglos de cada camión con una ficha estándar.
-- Ficha acordada con Valentin el 2026-11-30 (ver /mantenimiento-whatsapp/FICHA-ESTANDAR.md):
--   * 1 arreglo = 1 ingreso al taller, con 1 o más trabajos.
--   * Sistemas, trabajos y talleres salen de listas que mantiene Administración.
--   * Costo = precio final. Comprobante opcional. Sin días fuera de servicio.
--   * Cargan Administración y choferes. El chofer ve todos los arreglos pero los
--     montos sólo de los que cargó él (se enmascaran en el servidor).
-- Aditiva: no borra nada. maintenance_logs sigue siendo el registro que usan las
-- alertas de los planes de service; cuando un arreglo Resuelto incluye un trabajo
-- ligado a un plan, se escribe ahí su fila (repair_id) y el contador se reinicia.

begin;

-- ── Listas ───────────────────────────────────────────────────────────────
create table if not exists public.maint_workshops (
  workshop_id bigint generated always as identity primary key,
  name text not null check (length(btrim(name)) between 2 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists maint_workshops_name_uq on public.maint_workshops (lower(btrim(name)));

create table if not exists public.maint_systems (
  system_id bigint generated always as identity primary key,
  code text not null unique,
  name text not null check (length(btrim(name)) between 2 and 60),
  sort_order integer not null default 100,
  is_active boolean not null default true
);
create unique index if not exists maint_systems_name_uq on public.maint_systems (lower(btrim(name)));

create table if not exists public.maint_jobs (
  job_id bigint generated always as identity primary key,
  system_id bigint not null references public.maint_systems(system_id),
  name text not null check (length(btrim(name)) between 2 and 80),
  plan_id bigint references public.master_service_plans(id),
  uses_position boolean not null default false,
  sort_order integer not null default 100,
  is_active boolean not null default true
);
create unique index if not exists maint_jobs_name_uq on public.maint_jobs (system_id, lower(btrim(name)));

-- ── Arreglos ─────────────────────────────────────────────────────────────
create table if not exists public.truck_repairs (
  repair_id bigint generated always as identity primary key,
  truck_id integer not null references public.trucks(truck_id),
  performed_on date not null,
  km integer check (km is null or km >= 0),
  hours integer check (hours is null or hours >= 0),
  kind text not null check (kind in ('service', 'reparacion', 'control', 'neumaticos', 'siniestro')),
  status text not null check (status in ('reportado', 'en_taller', 'resuelto', 'cancelado')),
  workshop_id bigint references public.maint_workshops(workshop_id),
  total_cost numeric(14, 0) check (total_cost is null or total_cost >= 0),
  invoice_number text check (invoice_number is null or length(invoice_number) <= 40),
  receipt_path text,
  notes text check (notes is null or length(notes) <= 1000),
  needs_review boolean not null default false,
  source text not null default 'app' check (source in ('app', 'whatsapp', 'cierre_jornada', 'service_anterior')),
  created_by uuid references public.users(user_id),
  created_at timestamptz not null default now(),
  updated_by uuid references public.users(user_id),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  legacy_maintenance_id integer unique,
  legacy_log_id integer unique
);
create index if not exists truck_repairs_truck_idx on public.truck_repairs (truck_id, performed_on desc);
create index if not exists truck_repairs_date_idx on public.truck_repairs (performed_on desc);
create index if not exists truck_repairs_open_idx on public.truck_repairs (status) where status in ('reportado', 'en_taller');

create table if not exists public.truck_repair_jobs (
  repair_job_id bigint generated always as identity primary key,
  repair_id bigint not null references public.truck_repairs(repair_id) on delete cascade,
  system_id bigint not null references public.maint_systems(system_id),
  job_id bigint references public.maint_jobs(job_id),
  other_text text check (other_text is null or length(other_text) <= 200),
  position text check (position is null or position in ('delantero', 'trasero', 'del_izq', 'del_der', 'tras_izq', 'tras_der', 'todas')),
  part text check (part is null or length(part) <= 120),
  sort_order integer not null default 0,
  check (job_id is not null or length(btrim(coalesce(other_text, ''))) > 0)
);
create index if not exists truck_repair_jobs_repair_idx on public.truck_repair_jobs (repair_id);

alter table public.maintenance_logs add column if not exists repair_id bigint references public.truck_repairs(repair_id) on delete set null;
create index if not exists maintenance_logs_repair_idx on public.maintenance_logs (repair_id);

-- Todo pasa por las funciones de abajo (enmascaran montos y validan la ficha).
alter table public.maint_workshops enable row level security;
alter table public.maint_systems enable row level security;
alter table public.maint_jobs enable row level security;
alter table public.truck_repairs enable row level security;
alter table public.truck_repair_jobs enable row level security;
revoke all on public.maint_workshops, public.maint_systems, public.maint_jobs, public.truck_repairs, public.truck_repair_jobs from anon, authenticated;

-- ── Listas iniciales ─────────────────────────────────────────────────────
insert into public.maint_systems (code, name, sort_order) values
  ('motor', 'Motor', 10),
  ('lubricacion', 'Lubricación y filtros', 20),
  ('transmision', 'Transmisión', 30),
  ('frenos', 'Frenos', 40),
  ('suspension', 'Suspensión y dirección', 50),
  ('neumaticos', 'Neumáticos', 60),
  ('electrico', 'Eléctrico y aire acondicionado', 70),
  ('carroceria', 'Carrocería y cabina', 80),
  ('remolque', 'Equipo de remolque', 90),
  ('otro', 'Otro', 999)
on conflict (code) do nothing;

-- Un trabajo por cada plan de service activo: cargarlo reinicia el contador del plan.
insert into public.maint_jobs (system_id, name, plan_id, uses_position, sort_order)
select s.system_id, btrim(regexp_replace(p.name, '\s+', ' ', 'g')), p.id,
       (p.name ilike '%freno%' or p.name ilike '%pastilla%' or p.name ilike '%cubierta%'), 10
  from public.master_service_plans p
  join public.maint_systems s on s.code = case
         when p.name ilike '%aceite%' or p.name ilike '%filtro%' or p.name ilike '%venteo%' then 'lubricacion'
         when p.name ilike '%correa%' then 'motor'
         when p.name ilike '%freno%' or p.name ilike '%pastilla%' or p.name ilike '%cinta%' then 'frenos'
         when p.name ilike '%cubierta%' then 'neumaticos'
         when p.name ilike '%ruleman%' or p.name ilike '%grasa%' or p.name ilike '%caja%' or p.name ilike '%diferencial%' then 'transmision'
         else 'otro' end
 where coalesce(p.activo, true)
on conflict do nothing;

insert into public.maint_jobs (system_id, name, uses_position, sort_order)
select s.system_id, j.name, j.pos, j.ord
  from (values
    ('motor', 'Compresor de aire', false, 20), ('motor', 'Bomba de agua', false, 21), ('motor', 'Radiador / refrigerante', false, 22),
    ('motor', 'Inyección', false, 23), ('motor', 'Embrague', false, 24), ('motor', 'Escape', false, 25),
    ('lubricacion', 'Filtro de gasoil', false, 20), ('lubricacion', 'Filtro de aire', false, 21), ('lubricacion', 'Agregado de aceite', false, 22),
    ('transmision', 'Caja de cambios', false, 20), ('transmision', 'Diferencial', false, 21), ('transmision', 'Cardán', false, 22),
    ('frenos', 'Discos', true, 20), ('frenos', 'Campanas', true, 21), ('frenos', 'Líquido de frenos', false, 22), ('frenos', 'ABS', false, 23),
    ('suspension', 'Amortiguadores', true, 10), ('suspension', 'Elásticos', true, 11), ('suspension', 'Extremos / rótulas', true, 12),
    ('suspension', 'Bujes', true, 13), ('suspension', 'Dirección', false, 14),
    ('neumaticos', 'Alineación y balanceo', false, 20), ('neumaticos', 'Reparación / gomería', true, 21), ('neumaticos', 'Rotación', false, 22),
    ('electrico', 'Batería', false, 10), ('electrico', 'Luces', true, 11), ('electrico', 'Fusibles', false, 12), ('electrico', 'Alternador', false, 13),
    ('electrico', 'Arranque', false, 14), ('electrico', 'Tablero', false, 15), ('electrico', 'Cableado', false, 16),
    ('electrico', 'Aire acondicionado', false, 17), ('electrico', 'Calefacción', false, 18),
    ('carroceria', 'Espejos', true, 10), ('carroceria', 'Vidrios', true, 11), ('carroceria', 'Chapa y pintura', false, 12),
    ('carroceria', 'Cerraduras', false, 13), ('carroceria', 'Asientos', false, 14),
    ('remolque', 'Plancha', false, 10), ('remolque', 'Malacate / cable', false, 11), ('remolque', 'Hidráulica', false, 12),
    ('remolque', 'Grúa', false, 13), ('remolque', 'Balizas', false, 14), ('remolque', 'Eslingas / cadenas', false, 15)
  ) as j(code, name, pos, ord)
  join public.maint_systems s on s.code = j.code
on conflict do nothing;

insert into public.maint_workshops (name, is_active) values
  ('Diaz Cars', true), ('Pinacars', true), ('Interno (lo hicimos nosotros)', true), ('Taller Diego', false)
on conflict do nothing;

-- ── Helpers ──────────────────────────────────────────────────────────────
create or replace function app_private.maint_role_v1()
returns text language sql stable security definer set search_path to '' as $$
  select coalesce(app_private.current_auxilios_role(), '')
$$;

-- Escribe (o borra) las filas de maintenance_logs de los trabajos ligados a planes.
create or replace function app_private.maint_sync_plans_v1(p_repair_id bigint)
returns void language plpgsql security definer set search_path to '' as $$
declare r public.truck_repairs%rowtype; v_ws text;
begin
  select * into r from public.truck_repairs where repair_id = p_repair_id;
  if r.repair_id is null or r.status <> 'resuelto' then
    delete from public.maintenance_logs where repair_id = p_repair_id;
    return;
  end if;
  select w.name into v_ws from public.maint_workshops w where w.workshop_id = r.workshop_id;
  delete from public.maintenance_logs m
   where m.repair_id = p_repair_id
     and m.master_plan_id not in (
       select j.plan_id from public.truck_repair_jobs rj join public.maint_jobs j on j.job_id = rj.job_id
        where rj.repair_id = p_repair_id and j.plan_id is not null);
  update public.maintenance_logs m set
         truck_id = r.truck_id, performed_at = r.performed_on,
         km_at_service = r.km, hours_at_service = r.hours,
         next_due_km = case when r.km is not null and p.interval_km > 0 then r.km + p.interval_km end,
         next_due_hours = case when r.hours is not null and p.interval_hours > 0 then r.hours + p.interval_hours end,
         workshop_name = v_ws, notes = 'Arreglo #' || r.repair_id
    from public.master_service_plans p
   where m.repair_id = p_repair_id and p.id = m.master_plan_id;
  insert into public.maintenance_logs (truck_id, master_plan_id, performed_at, km_at_service, hours_at_service,
         next_due_km, next_due_hours, workshop_name, notes, repair_id)
  select distinct on (j.plan_id) r.truck_id, j.plan_id, r.performed_on, r.km, r.hours,
         case when r.km is not null and p.interval_km > 0 then r.km + p.interval_km end,
         case when r.hours is not null and p.interval_hours > 0 then r.hours + p.interval_hours end,
         v_ws,
         'Arreglo #' || r.repair_id, r.repair_id
    from public.truck_repair_jobs rj
    join public.maint_jobs j on j.job_id = rj.job_id and j.plan_id is not null
    join public.master_service_plans p on p.id = j.plan_id
   where rj.repair_id = p_repair_id
     and not exists (select 1 from public.maintenance_logs m where m.repair_id = p_repair_id and m.master_plan_id = j.plan_id);
end $$;

-- Pasa al nuevo esquema los services viejos y los "¿Ingresó al taller?" del cierre.
-- Se puede correr de nuevo: sólo toma lo que todavía no pasó.
create or replace function app_private.maint_backfill_legacy_v1()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_services integer := 0; v_cierres integer := 0; m record; v_id bigint; v_job bigint; v_sys bigint;
        v_text text; v_code text;
begin
  for m in select ml.* from public.maintenance_logs ml
            where ml.repair_id is null
              and not exists (select 1 from public.truck_repairs r where r.legacy_maintenance_id = ml.maintenance_id)
            order by ml.maintenance_id loop
    insert into public.truck_repairs (truck_id, performed_on, km, hours, kind, status, workshop_id, total_cost, notes,
           source, created_at, updated_at, resolved_at, legacy_maintenance_id)
    values (m.truck_id, m.performed_at, m.km_at_service, m.hours_at_service, 'service', 'resuelto',
           (select w.workshop_id from public.maint_workshops w
             where lower(replace(w.name, ' ', '')) = lower(replace(btrim(coalesce(m.workshop_name, '')), ' ', '')) limit 1),
           m.cost, nullif(btrim(concat_ws(' · ',
             case when m.workshop_name is not null and not exists (select 1 from public.maint_workshops w
               where lower(replace(w.name, ' ', '')) = lower(replace(btrim(m.workshop_name), ' ', ''))) then 'Taller: ' || m.workshop_name end,
             m.notes)), ''),
           'service_anterior', coalesce(m.created_at, now()), coalesce(m.created_at, now()), coalesce(m.created_at, now()), m.maintenance_id)
    returning repair_id into v_id;
    select j.job_id, j.system_id into v_job, v_sys from public.maint_jobs j where j.plan_id = m.master_plan_id order by j.job_id limit 1;
    if v_job is null then
      select s.system_id into v_sys from public.maint_systems s where s.code = 'otro';
      insert into public.truck_repair_jobs (repair_id, system_id, other_text)
      values (v_id, v_sys, coalesce((select p.name from public.master_service_plans p where p.id = m.master_plan_id), 'Service'));
    else
      insert into public.truck_repair_jobs (repair_id, system_id, job_id) values (v_id, v_sys, v_job);
    end if;
    update public.maintenance_logs set repair_id = v_id where maintenance_id = m.maintenance_id;
    v_services := v_services + 1;
    v_job := null; v_sys := null;
  end loop;

  for m in select dl.* from public.daily_logs dl
            where coalesce(dl.in_workshop, false) and length(btrim(coalesce(dl.workshop_detail, ''))) > 0
              and dl.voided_at is null and dl.truck_id is not null
              and not exists (select 1 from public.truck_repairs r where r.legacy_log_id = dl.log_id)
            order by dl.log_id loop
    v_text := btrim(regexp_replace(m.workshop_detail, '^\s*(Mantenimiento|Preventivo|Repuestos|Reparación|Reparacion|Eléctrico|Electrico|Otro)\s*:\s*', '', 'i'));
    v_code := case when m.workshop_detail ~* '^\s*el[eé]ctrico' then 'electrico'
                   when m.workshop_detail ~* 'alinea|balanceo|gomer' then 'neumaticos'
                   when m.workshop_detail ~* 'freno' then 'frenos'
                   else 'otro' end;
    insert into public.truck_repairs (truck_id, performed_on, km, kind, status, notes, needs_review, source,
           created_by, created_at, updated_at, resolved_at, legacy_log_id)
    values (m.truck_id, m.log_date, m.km_final,
           case when m.workshop_detail ~* '^\s*preventivo' then 'control' else 'reparacion' end,
           'resuelto', 'Cargado en el cierre de jornada: ' || m.workshop_detail, true, 'cierre_jornada',
           (select u.user_id from public.users u where u.user_id = m.driver_id),
           coalesce(m.closed_at, m.created_at, now()), coalesce(m.closed_at, m.created_at, now()), coalesce(m.closed_at, m.created_at, now()), m.log_id)
    returning repair_id into v_id;
    insert into public.truck_repair_jobs (repair_id, system_id, other_text)
    select v_id, s.system_id, left(coalesce(nullif(v_text, ''), m.workshop_detail), 200) from public.maint_systems s where s.code = v_code;
    v_cierres := v_cierres + 1;
  end loop;
  return jsonb_build_object('services', v_services, 'cierres', v_cierres);
end $$;

-- Una fila de arreglo como la ve quien pregunta (montos enmascarados para el chofer).
create or replace function app_private.maint_repair_json_v1(p_repair_id bigint, p_uid uuid, p_role text)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'repair_id', r.repair_id, 'truck_id', r.truck_id, 'plate', t.plate, 'numero_interno', t.numero_interno,
    'performed_on', r.performed_on, 'km', r.km, 'hours', r.hours, 'kind', r.kind, 'status', r.status,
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

-- ── API ──────────────────────────────────────────────────────────────────
create or replace function public.maint_catalog_v1()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_role text := app_private.maint_role_v1();
begin
  if auth.uid() is null or v_role not in ('administracion', 'supervision', 'chofer') then
    raise exception 'Sin permiso para ver Mantenimiento' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'workshops', coalesce((select jsonb_agg(jsonb_build_object('workshop_id', w.workshop_id, 'name', w.name, 'is_active', w.is_active) order by w.is_active desc, w.name) from public.maint_workshops w), '[]'::jsonb),
    'systems', coalesce((select jsonb_agg(jsonb_build_object('system_id', s.system_id, 'code', s.code, 'name', s.name, 'sort_order', s.sort_order, 'is_active', s.is_active) order by s.sort_order, s.name) from public.maint_systems s), '[]'::jsonb),
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('job_id', j.job_id, 'system_id', j.system_id, 'name', j.name, 'plan_id', j.plan_id, 'plan_name', p.name, 'uses_position', j.uses_position, 'sort_order', j.sort_order, 'is_active', j.is_active) order by j.sort_order, j.name) from public.maint_jobs j left join public.master_service_plans p on p.id = j.plan_id), '[]'::jsonb),
    'trucks', coalesce((select jsonb_agg(jsonb_build_object('truck_id', t.truck_id, 'plate', t.plate, 'numero_interno', t.numero_interno, 'current_km', t.current_km, 'current_hours', t.current_hours, 'registra_horas', t.registra_horas, 'status', t.status, 'brand', t.brand, 'model', t.model) order by t.numero_interno nulls last, t.plate) from public.trucks t where not coalesce(t.is_test, false)), '[]'::jsonb),
    'plans', case when v_role = 'administracion' then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name) from public.master_service_plans p where coalesce(p.activo, true)), '[]'::jsonb) else '[]'::jsonb end,
    'role', v_role);
end $$;

create or replace function public.maint_repairs_list_v1(p_from date default null, p_to date default null, p_truck_id integer default null, p_include_open boolean default true, p_limit integer default 500)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_role text := app_private.maint_role_v1(); v_uid uuid := auth.uid();
begin
  if v_uid is null or v_role not in ('administracion', 'supervision', 'chofer') then
    raise exception 'Sin permiso para ver Mantenimiento' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(app_private.maint_repair_json_v1(x.repair_id, v_uid, v_role) order by x.performed_on desc, x.repair_id desc)
      from (select r.repair_id, r.performed_on from public.truck_repairs r
             where (p_truck_id is null or r.truck_id = p_truck_id)
               and ((p_from is null or r.performed_on >= p_from) and (p_to is null or r.performed_on <= p_to)
                    or (p_include_open and r.status in ('reportado', 'en_taller')))
             order by r.performed_on desc, r.repair_id desc
             limit greatest(1, least(coalesce(p_limit, 500), 2000))) x), '[]'::jsonb);
end $$;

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
  if jsonb_typeof(v_jobs) <> 'array' or jsonb_array_length(v_jobs) = 0 then raise exception 'Agregá al menos un trabajo'; end if;
  if jsonb_array_length(v_jobs) > 30 then raise exception 'Demasiados trabajos en un arreglo'; end if;
  if v_receipt is not null and v_receipt <> coalesce(v_old.receipt_path, '') and split_part(v_receipt, '/', 1) <> v_uid::text then
    raise exception 'Comprobante inválido';
  end if;
  -- Chofer editando un arreglo con montos de otro no puede llegar acá (sólo edita los suyos).

  if v_id is null then
    insert into public.truck_repairs (truck_id, performed_on, km, hours, kind, status, workshop_id, total_cost, invoice_number,
           receipt_path, notes, source, created_by, updated_by, resolved_at)
    values (v_truck, v_date, v_km, v_hours, v_kind, v_status, v_ws, v_cost, nullif(btrim(coalesce(p->>'invoice_number', '')), ''),
           v_receipt, nullif(btrim(coalesce(p->>'notes', '')), ''),
           case when p->>'source' = 'whatsapp' then 'whatsapp' else 'app' end, v_uid, v_uid,
           case when v_status = 'resuelto' then now() end)
    returning repair_id into v_id;
  else
    update public.truck_repairs set truck_id = v_truck, performed_on = v_date, km = v_km, hours = v_hours, kind = v_kind,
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

create or replace function public.maint_repair_delete_v1(p_repair_id bigint)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_role text := app_private.maint_role_v1(); v_uid uuid := auth.uid(); r public.truck_repairs%rowtype;
begin
  select * into r from public.truck_repairs where repair_id = p_repair_id for update;
  if not found then return jsonb_build_object('ok', true); end if;
  if v_uid is null or not (v_role = 'administracion' or (v_role = 'chofer' and r.created_by = v_uid and r.status <> 'resuelto')) then
    raise exception 'Sin permiso para borrar este arreglo' using errcode = '42501';
  end if;
  delete from public.maintenance_logs where repair_id = p_repair_id;
  delete from public.truck_repairs where repair_id = p_repair_id;
  return jsonb_build_object('ok', true, 'receipt_path', r.receipt_path);
end $$;

-- Listas: alta, cambio de nombre y activar/desactivar (no se borran: quedan en el historial).
create or replace function public.maint_catalog_save_v1(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_kind text := p->>'kind'; v_id bigint := nullif(p->>'id', '')::bigint;
        v_name text := btrim(regexp_replace(coalesce(p->>'name', ''), '\s+', ' ', 'g'));
        v_active boolean := coalesce((p->>'is_active')::boolean, true); v_new bigint;
begin
  if auth.uid() is null or app_private.maint_role_v1() <> 'administracion' then
    raise exception 'Sólo Administración edita las listas' using errcode = '42501';
  end if;
  if length(v_name) < 2 then raise exception 'Escribí un nombre'; end if;
  begin
    if v_kind = 'workshop' then
      if v_id is null then insert into public.maint_workshops (name, is_active) values (v_name, v_active) returning workshop_id into v_new;
      else update public.maint_workshops set name = v_name, is_active = v_active where workshop_id = v_id returning workshop_id into v_new; end if;
    elsif v_kind = 'system' then
      if v_id is null then
        insert into public.maint_systems (code, name, sort_order, is_active)
        values ('s' || (select coalesce(max(system_id), 0) + 1 from public.maint_systems), v_name, coalesce(nullif(p->>'sort_order', '')::integer, 500), v_active)
        returning system_id into v_new;
      else update public.maint_systems set name = v_name, is_active = v_active where system_id = v_id returning system_id into v_new; end if;
    elsif v_kind = 'job' then
      if v_id is null then
        insert into public.maint_jobs (system_id, name, plan_id, uses_position, is_active)
        values (nullif(p->>'system_id', '')::bigint, v_name, nullif(p->>'plan_id', '')::bigint, coalesce((p->>'uses_position')::boolean, false), v_active)
        returning job_id into v_new;
      else
        update public.maint_jobs set name = v_name, is_active = v_active,
               plan_id = case when p ? 'plan_id' then nullif(p->>'plan_id', '')::bigint else plan_id end,
               uses_position = coalesce((p->>'uses_position')::boolean, uses_position)
         where job_id = v_id returning job_id into v_new;
      end if;
    else
      raise exception 'Lista desconocida';
    end if;
  exception when unique_violation then
    raise exception 'Ya existe "%" en la lista', v_name;
  end;
  if v_new is null then raise exception 'No se encontró el elemento'; end if;
  return jsonb_build_object('ok', true, 'id', v_new);
end $$;

revoke all on function public.maint_catalog_v1(), public.maint_repairs_list_v1(date, date, integer, boolean, integer),
  public.maint_repair_save_v1(jsonb), public.maint_repair_delete_v1(bigint), public.maint_catalog_save_v1(jsonb) from public, anon;
grant execute on function public.maint_catalog_v1(), public.maint_repairs_list_v1(date, date, integer, boolean, integer),
  public.maint_repair_save_v1(jsonb), public.maint_repair_delete_v1(bigint), public.maint_catalog_save_v1(jsonb) to authenticated;
revoke all on function app_private.maint_role_v1(), app_private.maint_sync_plans_v1(bigint), app_private.maint_backfill_legacy_v1(),
  app_private.maint_repair_json_v1(bigint, uuid, text) from public, anon, authenticated;

-- ── Comprobantes (privados: los ve quien lo subió y Administración/Supervisión) ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('maintenance-receipts', 'maintenance-receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;
drop policy if exists maintenance_receipts_insert_own on storage.objects;
create policy maintenance_receipts_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'maintenance-receipts' and (storage.foldername(name))[1] = (select auth.uid())::text
              and app_private.current_auxilios_role() in ('administracion', 'chofer'));
drop policy if exists maintenance_receipts_select on storage.objects;
create policy maintenance_receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'maintenance-receipts' and ((storage.foldername(name))[1] = (select auth.uid())::text
         or app_private.current_auxilios_role() in ('administracion', 'supervision')));

-- ── Control de flota: "En taller" ahora sale de los arreglos en estado En taller ──
do $do$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.get_fleet_control_v1()'::regprocedure);
  if position('maint_open_taller' in v_def) = 0 then
    v_def := replace(v_def,
      $a$'in_workshop', coalesce(l.in_workshop, false), 'workshop_detail', l.workshop_detail,$a$,
      $b$'in_workshop', coalesce(l.in_workshop, false) or mt.repair_id is not null, 'workshop_detail', coalesce(mt.detalle, l.workshop_detail), 'maint_open_taller', mt.repair_id,$b$);
    v_def := replace(v_def,
      $a$    left join public.users u on u.user_id = l.driver_id$a$,
      $b$    left join public.users u on u.user_id = l.driver_id
    left join lateral (
      select r.repair_id, concat_ws(' · ', w.name, (select string_agg(coalesce(j.name, rj.other_text), ', ' order by rj.sort_order)
               from public.truck_repair_jobs rj left join public.maint_jobs j on j.job_id = rj.job_id where rj.repair_id = r.repair_id)) detalle
        from public.truck_repairs r left join public.maint_workshops w on w.workshop_id = r.workshop_id
       where r.truck_id = t.truck_id and r.status = 'en_taller'
       order by r.performed_on desc, r.repair_id desc limit 1) mt on true$b$);
    if position('maint_open_taller' in v_def) = 0 or position('truck_repairs' in v_def) = 0 then
      raise exception 'get_fleet_control_v1 cambió: revisar el reemplazo de En taller';
    end if;
    execute v_def;
  end if;
end $do$;

select app_private.maint_backfill_legacy_v1();

commit;
