'use strict';
// El km de cada carga es el odómetro de la jornada (Valentin, 2026-12-31). Casos reales de diciembre de 2026.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const N=require('../fuel-numbers-v1.js'),{revisar}=require('../carga-campos-v1.js');
const HSF=[{log_id:1532,log_date:'2026-12-31',km_inicio:31641,km_final:null,status:'open'},{log_id:1508,log_date:'2026-12-28',km_inicio:30590,km_final:31391,status:'closed'},{log_id:1500,log_date:'2026-12-26',km_inicio:30124,km_final:30590,status:'closed'}];

test('la jornada que manda es la de la fecha del ticket',()=>{
  assert.equal(N.jornadaDe(HSF,'2026-12-31').inicio,31641);assert.equal(N.jornadaDe(HSF,'2026-12-31').cerrada,false);
  assert.equal(N.jornadaDe(HSF,'2026-12-28').ultimo,31391);
  assert.equal(N.jornadaDe(HSF,'2026-12-27').ultimo,30590,'sin jornada ese día vale la anterior');
  assert.equal(N.jornadaDe(HSF,'2026-12-01'),null);assert.equal(N.jornadaDe([],'2026-12-31'),null);
  assert.equal(N.jornadaDe([{...HSF[0],status:'voided'}],'2026-12-31'),null);
});
test('si la jornada siguió después de medianoche, decide el km',()=>{
  // Carga #714: ticket del 27/12, hecho a las 00:04 en la jornada del 26, que cerró 00:25.
  const l=[{log_id:2,log_date:'2026-12-27',km_inicio:234301,km_final:234603,status:'closed',closed_at:'2026-12-28T00:10:00Z'},{log_id:1,log_date:'2026-12-26',km_inicio:233394,km_final:234301,status:'closed',closed_at:'2026-12-27T03:25:04Z'}];
  assert.equal(N.jornadaDe(l,'2026-12-27',234297).log_id,1);assert.equal(N.jornadaDe(l,'2026-12-27',234500).log_id,2);
  assert.equal(N.jornadaDe(l,'2026-12-27').log_id,2);assert.equal(N.jornadaDe(l,'2026-12-27',987898).log_id,2);
  const s=N.jornadaDe(HSF,'2026-12-30',31500);assert.equal(s.log_id,1508);assert.equal(s.cubre,false);assert.deepEqual(N.revisarKmJornada(31500,s),{},'no trabajó ese día: el camión pudo moverse');
});
test('el km del ticket que no es el de la jornada no pasa ni insistiendo',()=>{
  const j=N.jornadaDe(HSF,'2026-12-31');
  for(const km of [808124,1234,987898,31590,33142])assert.match(N.revisarKmJornada(km,j).error,/mismo odómetro que fotografiás/,String(km));
  for(const km of [31641,31800,31591,33141])assert.deepEqual(N.revisarKmJornada(km,j),{},String(km));
  const e=revisar('cb-km','808.124',N,31641,'2026-12-31',j);assert.match(e.msg,/arrancó en 31\.641 km, así que tiene que estar entre 31\.591 y 33\.141/);assert.equal(e.confirmar,undefined);
  assert.equal(revisar('cb-km','31.700',N,31641,'2026-12-31',j),null);
});
test('la jornada abierta trae el km del camión y el ticket ya no completa el km',()=>{
  const sb=fs.readFileSync('supabase.js','utf8'),s=fs.readFileSync('sigma.js','utf8');
  const f=sb.slice(sb.indexOf('async function cargarJornadasAbiertas'),sb.indexOf('async function cargarJornadasKm'));
  assert.match(f,/trucks\([^)]*current_km/);assert.doesNotMatch(s,/N\.km\(d\.km\)/);
});

test('servidor: guarda la carga sin km si no es el de la jornada, y las cargas no mueven el odómetro del camión',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  const mig=f=>fs.readFileSync('migrations/'+f,'utf8');
  const hotfix=mig('20260908193000_fuel_capture_and_odometer_epochs_hotfix.sql');
  const funcion=(sql,nombre)=>{const i=sql.search(new RegExp('create or replace function '+nombre.replace('.','\\.'),'i'));assert.ok(i>=0,nombre);const tag=/as (\$\w*\$)/i.exec(sql.slice(i))[1];const a=sql.indexOf(tag,i),b=sql.indexOf(tag,a+tag.length);return sql.slice(i,b+tag.length)+';'};
  await db.exec(`create schema app_private;create schema auth;create role authenticated;create role anon;
   create function auth.uid() returns uuid language sql as $$select '11111111-1111-4111-8111-111111111111'::uuid$$;
   create function app_private.current_auxilios_role() returns text language sql as $$select 'chofer'::text$$;
   create table trucks(truck_id int primary key,current_km int,odometer_epoch_started_at timestamptz,odometer_epoch_base_km int);
   create table daily_logs(log_id int primary key,truck_id int,driver_id uuid,log_date date,km_inicio int,km_final int,status text,updated_at timestamptz,closed_at timestamptz,created_at timestamptz default now());
   create table maintenance_logs(truck_id int,km_at_service int,created_at timestamptz default now());
   create table fuel_records(fuel_id serial primary key,truck_id int,log_id int,fuel_date date,liters numeric,price_per_liter numeric,km_at_load int,payment_method text,payment_app text,gas_station text,created_at_device timestamptz,created_by uuid,status text default 'active',created_at timestamptz default now());
   ${funcion(hotfix,'app_private.recompute_truck_odometer_after_correction')}
   ${funcion(hotfix,'public.create_driver_fuel_record_v1')}`);
  await db.exec(mig('20261231140000_combustible_km_de_jornada_v1.sql'));
  await assert.rejects(db.exec(mig('20261231140000_combustible_km_de_jornada_v1.sql')),/no es la versión esperada/);await db.exec('rollback');
  await db.exec(`insert into trucks values(2,31391,null,0);
   insert into daily_logs(log_id,truck_id,driver_id,log_date,km_inicio,km_final,status,closed_at) values(1500,2,auth.uid(),'2026-12-26',30124,30590,'closed','2026-12-27 03:25Z'),(1504,2,auth.uid(),'2026-12-27',30590,30700,'closed','2026-12-27 23:00Z'),(1508,2,auth.uid(),'2026-12-28',30700,31391,'closed','2026-12-29 01:00Z'),(1532,2,auth.uid(),'2026-12-31',31641,null,'open',null);`);
  let n=0;const cargar=async(fecha,km)=>{await db.query('select create_driver_fuel_record_v1($1::jsonb)',[JSON.stringify({truck_id:2,log_id:1532,fuel_date:fecha,liters:50,price_per_liter:2700,km_at_load:km,payment_method:'efectivo',created_at_device:`2026-12-31T10:00:${String(n++).padStart(2,'0')}Z`})]);return (await db.query('select km_at_load k from fuel_records order by fuel_id desc limit 1')).rows[0].k};
  assert.equal(await cargar('2026-12-31',808124),null);assert.equal(await cargar('2026-12-31',31700),31700);
  assert.equal(await cargar('2026-12-28',31391),31391);assert.equal(await cargar('2026-12-28',808425),null);
  assert.equal(await cargar('2026-12-31',31590),null);assert.equal(await cargar('2026-12-31',31591),31591);assert.equal(await cargar('2026-12-31',33141),33141);assert.equal(await cargar('2026-12-31',33142),null);
  assert.equal(await cargar('2026-12-01',5000),5000,'sin jornada con qué comparar no se descarta');
  const log=async(fecha,km)=>{await cargar(fecha,km);return (await db.query('select log_id l from fuel_records order by fuel_id desc limit 1')).rows[0].l};
  assert.equal(await log('2026-12-28',31000),1508,'va a la jornada del ticket aunque el teléfono mande la abierta');
  assert.equal(await log('2026-12-27',30580),1500,'pasó la medianoche: decide el km');assert.equal(await log('2026-12-27',30650),1504);assert.equal(await log('2026-12-27',null),1504);
  assert.equal(await log('2026-12-30',31500),1508,'no trabajó ese día: la última anterior');assert.equal(await log('2026-12-31',31700),1532);
  assert.equal(n,15);
  await db.exec('update fuel_records set km_at_load=987898 where fuel_id=1');
  assert.equal((await db.query('select app_private.recompute_truck_odometer_after_correction(2,null) k')).rows[0].k,31641);
});
