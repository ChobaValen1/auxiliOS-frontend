// Mantenimiento · Resumen: km por camión y días en el taller (migraciones del 2026-12-06).
// (Base copiada de mantenimiento-arreglos-db.test.js.) Antes: la ficha estándar se valida en el servidor y el chofer no ve
// montos de arreglos ajenos. Corre la migración real sobre PGlite con un esquema mínimo.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

const ADMIN = '00000000-0000-0000-0000-00000000000a';
const SUPER = '00000000-0000-0000-0000-00000000000b';
const CHOFER = '00000000-0000-0000-0000-00000000000c';
const CHOFER2 = '00000000-0000-0000-0000-00000000000d';
const OPER = '00000000-0000-0000-0000-00000000000e';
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
create table public.trucks (truck_id serial primary key, plate text, numero_interno text, current_km int, current_hours int, registra_horas boolean, is_test boolean default false, status text default 'active', brand text, model text, tipo_equipo text, foto_url text);
create table public.master_service_plans (id bigserial primary key, name text, trigger_type text, interval_km int, interval_hours int, alert_before_km int, activo boolean default true);
create table public.maintenance_logs (maintenance_id serial primary key, truck_id int, plan_id int, master_plan_id int, performed_at date, km_at_service int, hours_at_service int,
  next_due_km int, next_due_hours int, workshop_name text, cost numeric, notes text, created_at timestamptz default now());
create table public.daily_logs (log_id serial primary key, driver_id uuid, truck_id int, log_date date, km_final int, in_workshop boolean, workshop_detail text,
  voided_at timestamptz, closed_at timestamptz, created_at timestamptz default now(), status text default 'closed', hora_fin time, hora_inicio time, km_recorridos int);
create function public.get_fleet_control_v1() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin
  return jsonb_build_object('trucks', coalesce((
    select jsonb_agg(jsonb_build_object(
      'truck_id', t.truck_id,
      'in_workshop', coalesce(l.in_workshop, false), 'workshop_detail', l.workshop_detail,
      'driver_name', u.full_name))
    from public.trucks t
    left join lateral (
      select dl.* from public.daily_logs dl where dl.truck_id = t.truck_id and dl.status = 'open' limit 1) l on true
    left join public.users u on u.user_id = l.driver_id
  ), '[]'::jsonb));
end
$f$;
insert into public.roles (name) values ('administracion'), ('supervision'), ('chofer'), ('operador');
insert into public.users values ('${ADMIN}', 1, 'Admin'), ('${SUPER}', 2, 'Super'), ('${CHOFER}', 3, 'Pablo'), ('${CHOFER2}', 3, 'Martín'), ('${OPER}', 4, 'Operador');
insert into public.trucks (plate, numero_interno, current_km) values ('NQZ933', '7', 184000), ('AH232YY', '3', 90000);
insert into public.master_service_plans (name, interval_km) values ('Service Aceite y filtros TIPO 3', 10000), ('Cambio de Correa  Poli V', 50000), ('Pastilla de Freno (Traseras y Delanteres)', 30000);
insert into public.maintenance_logs (truck_id, master_plan_id, performed_at, km_at_service, next_due_km, workshop_name, cost)
  values (1, 1, '2026-11-26', 180000, 190000, 'DIaz cars', null), (2, 2, '2026-10-01', 80000, 130000, 'Taller Raro', 1000);
insert into public.daily_logs (driver_id, truck_id, log_date, km_final, in_workshop, workshop_detail)
  values ('${CHOFER}', 1, '2026-11-20', 183000, true, 'Eléctrico: se miró el tema de la fusilera'),
         ('${CHOFER}', 2, '2026-11-21', 91000, true, 'Repuestos: Bateria'),
         ('${CHOFER}', 2, '2026-11-22', 91500, false, null);
`;

async function as(uid) { await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: uid })]); }
async function call(sql, params = []) { return (await db.query(sql, params)).rows[0]; }
async function save(payload) { return (await call('select public.maint_repair_save_v1($1::jsonb) r', [JSON.stringify(payload)])).r; }
async function list(...args) { return (await call('select public.maint_repairs_list_v1(null, null, null, true, 500) r')).r; }
async function catalog() { return (await call('select public.maint_catalog_v1() r')).r; }
const jobId = (cat, name) => cat.jobs.find((j) => j.name === name).job_id;
const sysOf = (cat, name) => cat.jobs.find((j) => j.name === name).system_id;
const wsId = (cat, name) => cat.workshops.find((w) => w.name === name).workshop_id;

before(async () => {
  db = new PGlite();
  await db.exec(BASE);
  for (const f of ['20261130150000_mantenimiento_arreglos_v1', '20261206230000_mantenimiento_km_flota_v1', '20261206231000_mantenimiento_dias_taller_v1']) {
    await db.exec(fs.readFileSync('migrations/' + f + '.sql', 'utf8'));
  }
});
after(async () => db.close());

test('km por camión y mes: sólo jornadas cerradas, con tipo y foto; el chofer no lo ve', async () => {
  await db.exec(`update public.trucks set tipo_equipo = 'grua' where truck_id = 1;
    update public.daily_logs set km_recorridos = 300;
    insert into public.daily_logs (driver_id, truck_id, log_date, km_recorridos, status) values ('${CHOFER}', 1, '2026-11-25', 999, 'voided'), ('${CHOFER}', 1, '2026-10-02', 120, 'closed');`);
  await as(SUPER);
  const r = (await call(`select public.maint_fleet_km_v1('2026-01-01', '2026-12-31') r`)).r;
  assert.deepEqual(r.km.filter((x) => x.truck_id === 1).map((x) => [x.ym, Number(x.km), x.jornadas]), [['2026-10', 120, 1], ['2026-11', 300, 1]]);
  assert.equal(r.trucks.find((t) => t.truck_id === 1).tipo_equipo, 'grua');
  await as(CHOFER);
  await assert.rejects(call(`select public.maint_fleet_km_v1('2026-01-01', '2026-12-31') r`), /Sin permiso/);
});

test('días en el taller: ingreso y salida opcionales, salida no antes del ingreso', async () => {
  await as(ADMIN);
  const cat = await catalog();
  const job = { system_id: sysOf(cat, 'Batería'), job_id: jobId(cat, 'Batería') };
  const a = await save({ truck_id: 2, km: 92000, kind: 'reparacion', status: 'en_taller', taller_in: '2026-11-20', jobs: [job] });
  assert.equal(a.taller_in, '2026-11-20');
  assert.equal(a.taller_out, null);
  const b = await save({ ...a, repair_id: a.repair_id, status: 'resuelto', workshop_id: wsId(cat, 'Pinacars'), total_cost: 50000, taller_out: '2026-11-24', jobs: [job] });
  assert.equal(b.taller_out, '2026-11-24');
  await assert.rejects(save({ ...b, repair_id: b.repair_id, taller_out: '2026-11-19', jobs: [job] }), /antes del ingreso/);
  await assert.rejects(save({ ...b, repair_id: b.repair_id, taller_in: '', taller_out: '2026-11-24', jobs: [job] }), /fecha de ingreso/);
  const sin = await save({ truck_id: 2, km: 92100, kind: 'control', status: 'resuelto', workshop_id: wsId(cat, 'Pinacars'), total_cost: 0, jobs: [job] });
  assert.equal(sin.taller_in, null, 'las fechas son opcionales');
});
