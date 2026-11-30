// Mantenimiento v1: la ficha estándar se valida en el servidor y el chofer no ve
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
create table public.trucks (truck_id serial primary key, plate text, numero_interno text, current_km int, current_hours int, registra_horas boolean, is_test boolean default false, status text default 'active', brand text, model text);
create table public.master_service_plans (id bigserial primary key, name text, trigger_type text, interval_km int, interval_hours int, alert_before_km int, activo boolean default true);
create table public.maintenance_logs (maintenance_id serial primary key, truck_id int, plan_id int, master_plan_id int, performed_at date, km_at_service int, hours_at_service int,
  next_due_km int, next_due_hours int, workshop_name text, cost numeric, notes text, created_at timestamptz default now());
create table public.daily_logs (log_id serial primary key, driver_id uuid, truck_id int, log_date date, km_final int, in_workshop boolean, workshop_detail text,
  voided_at timestamptz, closed_at timestamptz, created_at timestamptz default now(), status text default 'closed', hora_fin time, hora_inicio time);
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
  await db.exec(fs.readFileSync('migrations/20261130150000_mantenimiento_arreglos_v1.sql', 'utf8'));
});
after(async () => db.close());

test('la migración pasa los services viejos y los textos del cierre de jornada', async () => {
  const rows = (await db.query('select * from public.truck_repairs order by repair_id')).rows;
  assert.equal(rows.length, 4);
  const services = rows.filter((r) => r.source === 'service_anterior');
  assert.equal(services.length, 2);
  const diaz = services.find((r) => r.legacy_maintenance_id === 1);
  assert.equal(diaz.status, 'resuelto');
  assert.ok(diaz.workshop_id, '"DIaz cars" se unifica con el taller Diaz Cars');
  const raro = services.find((r) => r.legacy_maintenance_id === 2);
  assert.equal(raro.workshop_id, null);
  assert.match(raro.notes, /Taller: Taller Raro/);
  assert.equal((await call('select count(*)::int n from public.maintenance_logs where repair_id is null')).n, 0);
  const cierres = rows.filter((r) => r.source === 'cierre_jornada');
  assert.equal(cierres.length, 2);
  assert.ok(cierres.every((r) => r.needs_review && r.created_by === CHOFER));
  const electrico = (await call(`select s.code, rj.other_text from public.truck_repair_jobs rj join public.maint_systems s using (system_id)
    join public.truck_repairs r using (repair_id) where r.legacy_log_id = 1`));
  assert.equal(electrico.code, 'electrico');
  assert.equal(electrico.other_text, 'se miró el tema de la fusilera');
  // Volver a correr no duplica.
  assert.deepEqual((await call('select app_private.maint_backfill_legacy_v1() r')).r, { services: 0, cierres: 0 });
});

test('cada plan de service queda como un trabajo de la lista y los nombres se limpian', async () => {
  await as(ADMIN);
  const cat = await catalog();
  const correa = cat.jobs.find((j) => j.plan_id === 2);
  assert.equal(correa.name, 'Cambio de Correa Poli V');
  assert.equal(cat.systems.find((s) => s.system_id === correa.system_id).code, 'motor');
  assert.equal(cat.systems.length, 10, 'entra en una lista de WhatsApp');
  assert.ok(cat.workshops.find((w) => w.name === 'Taller Diego' && !w.is_active));
});

test('el chofer carga un arreglo, ve su monto y el plan se reinicia', async () => {
  await as(ADMIN);
  const cat = await catalog();
  await as(CHOFER);
  const r = await save({
    truck_id: 1, km: 184320, kind: 'service', status: 'resuelto', workshop_id: wsId(cat, 'Pinacars'), total_cost: 310000,
    jobs: [{ system_id: sysOf(cat, 'Service Aceite y filtros TIPO 3'), job_id: jobId(cat, 'Service Aceite y filtros TIPO 3') }],
  });
  assert.equal(Number(r.total_cost), 310000);
  assert.equal(r.can_see_cost, true);
  assert.equal(r.can_edit, false, 'resuelto: ya no lo edita el chofer');
  assert.equal(r.needs_review, false);
  const log = await call('select * from public.maintenance_logs where repair_id = $1', [r.repair_id]);
  assert.equal(log.master_plan_id, 1);
  assert.equal(log.next_due_km, 194320);
  assert.equal(log.workshop_name, 'Pinacars');
  await assert.rejects(save({ ...r, repair_id: r.repair_id, status: 'reportado', jobs: [{ system_id: sysOf(cat, 'Batería'), job_id: jobId(cat, 'Batería') }] }), /mientras no estén resueltos/);
});

test('otro chofer ve el arreglo sin montos ni comprobante; Supervisión y Administración los ven', async () => {
  await as(ADMIN);
  const cat = await catalog();
  await as(CHOFER);
  const mio = await save({ truck_id: 2, km: 92000, kind: 'reparacion', status: 'resuelto', workshop_id: wsId(cat, 'Diaz Cars'), total_cost: 97000,
    invoice_number: 'B 0003-12871', receipt_path: `${CHOFER}/factura.jpg`,
    jobs: [{ system_id: sysOf(cat, 'Batería'), job_id: jobId(cat, 'Batería') }] });
  await as(CHOFER2);
  const ajeno = (await list()).find((x) => x.repair_id === mio.repair_id);
  assert.equal(ajeno.total_cost, null);
  assert.equal(ajeno.invoice_number, null);
  assert.equal(ajeno.receipt_path, null);
  assert.equal(ajeno.can_see_cost, false);
  assert.equal(ajeno.can_edit, false);
  assert.equal(ajeno.jobs[0].job_name, 'Batería');
  await assert.rejects(call('select public.maint_repair_delete_v1($1) r', [mio.repair_id]), /Sin permiso/);
  await as(SUPER);
  assert.equal(Number((await list()).find((x) => x.repair_id === mio.repair_id).total_cost), 97000);
  await assert.rejects(save({ truck_id: 1, km: 1, kind: 'control', status: 'reportado', jobs: [{ system_id: 1, other_text: 'x' }] }), /Sin permiso/);
  await as(OPER);
  await assert.rejects(list(), /Sin permiso/);
});

test('las reglas de la ficha: taller y costo para resolver, trabajos de la lista, pesos enteros', async () => {
  await as(ADMIN);
  const cat = await catalog();
  const frenos = sysOf(cat, 'Discos');
  const base = { truck_id: 1, km: 185000, kind: 'reparacion', status: 'resuelto', workshop_id: wsId(cat, 'Pinacars'), total_cost: 1000, jobs: [{ system_id: frenos, job_id: jobId(cat, 'Discos'), position: 'delantero' }] };
  await assert.rejects(save({ ...base, workshop_id: null }), /taller/);
  await assert.rejects(save({ ...base, total_cost: null }), /costo final/);
  await assert.rejects(save({ ...base, total_cost: 10.5 }), /pesos enteros/);
  await assert.rejects(save({ ...base, km: null }), /kilometraje/);
  await assert.rejects(save({ ...base, jobs: [] }), /al menos un trabajo/);
  await assert.rejects(save({ ...base, jobs: [{ system_id: sysOf(cat, 'Batería'), job_id: jobId(cat, 'Discos') }] }), /no corresponde/);
  await assert.rejects(save({ ...base, jobs: [{ system_id: frenos }] }), /Otro/);
  await assert.rejects(save({ ...base, workshop_id: wsId(cat, 'Taller Diego') }), /taller de la lista/);
  await assert.rejects(save({ ...base, receipt_path: `${CHOFER}/robado.jpg` }), /Comprobante/);
  const reportado = await save({ ...base, status: 'reportado', workshop_id: null, total_cost: null });
  assert.equal(reportado.status, 'reportado');
});

test('lo que el chofer carga como "Otro" queda para revisar y Administración lo limpia al guardar', async () => {
  await as(CHOFER);
  const r = await save({ truck_id: 2, km: 92100, kind: 'reparacion', status: 'reportado', notes: 'mañana lo llevo',
    jobs: [{ system_id: 5, other_text: 'ruido adelante', position: 'del_izq' }] });
  assert.equal(r.needs_review, true);
  assert.equal(r.can_edit, true);
  const editado = await save({ ...r, repair_id: r.repair_id, km: 92150 });
  assert.equal(editado.km, 92150);
  await as(ADMIN);
  const cat = await catalog();
  const revisado = await save({ ...r, repair_id: r.repair_id, status: 'en_taller', workshop_id: wsId(cat, 'Diaz Cars'),
    jobs: [{ system_id: sysOf(cat, 'Amortiguadores'), job_id: jobId(cat, 'Amortiguadores'), position: 'del_izq' }] });
  assert.equal(revisado.needs_review, false);
  const fleet = (await call('select public.get_fleet_control_v1() r')).r.trucks.find((t) => t.truck_id === 2);
  assert.equal(fleet.in_workshop, true, 'Control de flota muestra el móvil En taller');
  assert.match(fleet.workshop_detail, /Diaz Cars · Amortiguadores/);
});

test('pasar un service resuelto a otro estado o borrarlo saca la fila del plan', async () => {
  await as(ADMIN);
  const cat = await catalog();
  const job = { system_id: sysOf(cat, 'Cambio de Correa Poli V'), job_id: jobId(cat, 'Cambio de Correa Poli V') };
  const r = await save({ truck_id: 2, km: 95000, kind: 'service', status: 'resuelto', workshop_id: wsId(cat, 'Pinacars'), total_cost: 0, jobs: [job] });
  const n = async () => (await call('select count(*)::int n from public.maintenance_logs where repair_id = $1', [r.repair_id])).n;
  assert.equal(await n(), 1);
  await save({ ...r, repair_id: r.repair_id, status: 'cancelado', jobs: [job] });
  assert.equal(await n(), 0);
  await save({ ...r, repair_id: r.repair_id, status: 'resuelto', jobs: [job] });
  assert.equal(await n(), 1);
  await call('select public.maint_repair_delete_v1($1) r', [r.repair_id]);
  assert.equal(await n(), 0);
});

test('las listas las edita sólo Administración y no se repiten nombres', async () => {
  await as(CHOFER);
  await assert.rejects(call(`select public.maint_catalog_save_v1('{"kind":"workshop","name":"Nuevo"}'::jsonb) r`), /Sólo Administración/);
  await as(ADMIN);
  await assert.rejects(call(`select public.maint_catalog_save_v1('{"kind":"workshop","name":"  pinacars "}'::jsonb) r`), /Ya existe/);
  const nuevo = (await call(`select public.maint_catalog_save_v1('{"kind":"workshop","name":"Gomería Ruta 11"}'::jsonb) r`)).r;
  assert.equal(nuevo.ok, true);
  const job = (await call(`select public.maint_catalog_save_v1('{"kind":"job","system_id":9,"name":"Cambio de cable de malacate"}'::jsonb) r`)).r;
  assert.ok(job.id);
});
