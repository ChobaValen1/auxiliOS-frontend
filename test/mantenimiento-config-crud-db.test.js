// Mantenimiento > Configuración: eliminar sólo lo nunca usado, plan validado, sólo Administración escribe.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const SUPER = '00000000-0000-0000-0000-00000000000b';
const CHOFER = '00000000-0000-0000-0000-00000000000c';
let db;

const BASE = `
create role anon; create role authenticated;
create schema auth; create schema app_private; create schema storage;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub','')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id serial primary key, bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name, '/') $$;
create table public.roles (role_id serial primary key, name text);
create table public.users (user_id uuid primary key, role_id int references public.roles, full_name text, is_active boolean default true);
create function app_private.current_auxilios_role() returns text language sql stable security definer set search_path to 'public' as $$
  select r.name from public.users u join public.roles r on r.role_id = u.role_id where u.user_id = auth.uid() and coalesce(u.is_active, true) limit 1 $$;
create table public.trucks (truck_id serial primary key, plate text, numero_interno text, current_km int, current_hours int, registra_horas boolean, is_test boolean default false, status text default 'active', brand text, model text);
create table public.master_service_plans (id bigserial primary key, name text, trigger_type text, interval_km int, interval_hours int, alert_before_km int, activo boolean default true);
create table public.truck_subscriptions (id bigserial primary key, truck_id int, master_plan_id bigint references public.master_service_plans(id) on delete cascade, is_active boolean default true);
create table public.truck_type_plans (tipo_equipo text, master_plan_id bigint references public.master_service_plans(id) on delete cascade);
create table public.maintenance_logs (maintenance_id serial primary key, truck_id int, plan_id int, master_plan_id int, performed_at date, km_at_service int, hours_at_service int,
  next_due_km int, next_due_hours int, workshop_name text, cost numeric, notes text, created_at timestamptz default now());
create table public.daily_logs (log_id serial primary key, driver_id uuid, truck_id int, log_date date, km_final int, in_workshop boolean, workshop_detail text,
  voided_at timestamptz, closed_at timestamptz, created_at timestamptz default now(), status text default 'closed', hora_fin time, hora_inicio time);
create function public.get_fleet_control_v1() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  return jsonb_build_object('trucks', coalesce((
    select jsonb_agg(jsonb_build_object('truck_id', t.truck_id,
      'in_workshop', coalesce(l.in_workshop, false), 'workshop_detail', l.workshop_detail, 'driver_name', u.full_name))
    from public.trucks t
    left join lateral (select dl.* from public.daily_logs dl where dl.truck_id = t.truck_id and dl.status = 'open' limit 1) l on true
    left join public.users u on u.user_id = l.driver_id), '[]'::jsonb));
end $f$;
insert into public.roles (name) values ('administracion'), ('supervision'), ('chofer');
insert into public.users values ('${ADMIN}', 1, 'Admin'), ('${SUPER}', 2, 'Super'), ('${CHOFER}', 3, 'Pablo');
insert into public.trucks (plate, numero_interno, current_km) values ('NQZ933', '7', 184000);
insert into public.master_service_plans (name, interval_km) values ('Service Aceite', 10000);
`;

async function as(uid) { await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: uid })]); }
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const del = (kind, id) => one('select public.maint_catalog_delete_v1($1::jsonb) r', [JSON.stringify({ kind, id })]);
const savePlan = (p) => one('select public.maint_plan_save_v1($1::jsonb) r', [JSON.stringify(p)]);
const saveCat = (p) => one('select public.maint_catalog_save_v1($1::jsonb) r', [JSON.stringify(p)]);

before(async () => {
  db = new PGlite();
  await db.exec(BASE);
  await db.exec(fs.readFileSync('migrations/20261130150000_mantenimiento_arreglos_v1.sql', 'utf8'));
  await db.exec(fs.readFileSync('migrations/20261207010000_mantenimiento_config_crud_v1.sql', 'utf8'));
});
after(async () => db.close());

test('un taller nuevo sin uso se elimina; con arreglos no', async () => {
  await as(ADMIN);
  const nuevo = (await saveCat({ kind: 'workshop', name: 'Taller Prueba' })).r;
  assert.equal((await del('workshop', nuevo.id)).r.ok, true);
  const usado = (await one(`select workshop_id id from public.maint_workshops limit 1`)).id;
  await db.query(`insert into public.truck_repairs (truck_id, performed_on, kind, status, workshop_id, created_by) values (1, '2026-12-01', 'reparacion', 'resuelto', ${usado}, '${ADMIN}')`);
  await assert.rejects(del('workshop', usado), /arreglo\(s\): dalo de baja/);
  const uso = (await one('select public.maint_catalog_usage_v1() r')).r;
  assert.equal(Number(uso.workshop[usado]), 1);
});

test('un sistema con trabajos o con uso no se elimina', async () => {
  await as(ADMIN);
  const sys = (await saveCat({ kind: 'system', name: 'Sistema Prueba' })).r.id;
  const job = (await saveCat({ kind: 'job', name: 'Trabajo Prueba', system_id: sys })).r.id;
  await assert.rejects(del('system', sys), /trabajo\(s\) en su lista/);
  assert.equal((await del('job', job)).r.ok, true);
  assert.equal((await del('system', sys)).r.ok, true);
  const conUso = (await one('select system_id id from public.truck_repair_jobs limit 1'));
  if (conUso) await assert.rejects(del('system', conUso.id), /dalo de baja/);
});

test('un plan en uso (camión, tipo o trabajo) no se elimina; uno libre sí', async () => {
  await as(ADMIN);
  const libre = (await savePlan({ name: 'Plan libre', trigger_type: 'km', interval_km: 5000 })).r.id;
  assert.equal((await del('plan', libre)).r.ok, true);
  const p = (await savePlan({ name: 'Plan con camión', trigger_type: 'km', interval_km: 8000 })).r.id;
  await db.query(`insert into public.truck_subscriptions (truck_id, master_plan_id) values (1, ${p})`);
  await assert.rejects(del('plan', p), /lo tienen 1 camión/);
  await db.query(`delete from public.truck_subscriptions`);
  await db.query(`insert into public.truck_type_plans values ('grua', ${p})`);
  await assert.rejects(del('plan', p), /base de 1 tipo/);
  await db.query(`delete from public.truck_type_plans`);
  assert.equal((await del('plan', p)).r.ok, true);
  const ligado = (await one(`select plan_id id from public.maint_jobs where plan_id is not null limit 1`)).id;
  await assert.rejects(del('plan', ligado), /dalo de baja/);
});

test('el plan se valida: nombre único, intervalos y aviso previo', async () => {
  await as(ADMIN);
  await assert.rejects(savePlan({ name: 'service aceite', trigger_type: 'km', interval_km: 1000 }), /Ya existe/);
  await assert.rejects(savePlan({ name: 'AB', trigger_type: 'km', interval_km: 1000 }), /nombre/);
  await assert.rejects(savePlan({ name: 'Sin tipo', trigger_type: '', interval_km: 1000 }), /cómo se mide/);
  await assert.rejects(savePlan({ name: 'Sin km', trigger_type: 'km' }), /cuántos km/);
  await assert.rejects(savePlan({ name: 'Sin hs', trigger_type: 'both', interval_km: 1000 }), /cuántas horas/);
  await assert.rejects(savePlan({ name: 'Aviso alto', trigger_type: 'km', interval_km: 1000, alert_before_km: 1000 }), /aviso previo/);
  const ok = (await savePlan({ name: 'Horas', trigger_type: 'hours', interval_hours: 250, interval_km: 9999 })).r.id;
  const row = await one(`select interval_km, interval_hours from public.master_service_plans where id = ${ok}`);
  assert.equal(row.interval_km, null);
  assert.equal(row.interval_hours, 250);
  // Editar el mismo plan con su propio nombre no choca consigo mismo.
  await savePlan({ id: ok, name: 'Horas', trigger_type: 'hours', interval_hours: 300 });
});

test('Supervisión lee el uso pero no escribe; el chofer no entra', async () => {
  await as(SUPER);
  assert.ok((await one('select public.maint_catalog_usage_v1() r')).r.plan);
  await assert.rejects(del('workshop', 1), /Sólo Administración/);
  await assert.rejects(savePlan({ name: 'X plan', trigger_type: 'km', interval_km: 1000 }), /Sólo Administración/);
  await as(CHOFER);
  await assert.rejects(one('select public.maint_catalog_usage_v1() r'), /Sin acceso/);
});
