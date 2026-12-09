// Sueldos: cada servicio cuenta para el día en que empezó la jornada del chofer.
const {test,before,after,beforeEach}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const driver='11111111-1111-4111-8111-111111111111';
const migration=fs.readFileSync('migrations/20261209150000_sueldos_dia_de_jornada_v1.sql','utf8');
let db;
before(async()=>{
  db=new PGlite();
  await db.exec(fs.readFileSync('test/fixtures/completed-payroll-v2.sql','utf8'));
  await db.exec(`alter table operator_services add trip_id integer,add arrived_at timestamptz;
    alter table operator_service_assignments add trip_id integer;
    alter table daily_logs add created_at_device timestamptz,add hora_inicio time,add closed_at timestamptz,add voided_at timestamptz;
    create table trips(trip_id integer primary key,log_id integer,driver_id uuid,fecha_hora_inicio timestamptz);
    create function app_private.completed_driver_services_v2() returns table(service_id uuid,driver_id uuid,completed_at timestamptz,remito_id integer)
      language sql stable as $$ select s.service_id,coalesce(r.driver_id,s.assigned_driver_id),s.completed_at,r.remito_id from public.operator_services s
      left join public.remitos r on r.operator_service_id=s.service_id and r.status='firmado' where s.status='completed' $$;`);
  // Solo la parte que decide el día (las demás funciones usan tablas que el fixture no tiene).
  await db.exec(migration.slice(0,migration.indexOf('-- Desglose por día')));
});
after(async()=>db?.close());
beforeEach(async()=>{await db.exec('truncate operator_services,remitos,trips,daily_logs,operator_service_assignments;');});
async function jornada(id,date,start,closed=null,extra={}){
  await db.query('insert into daily_logs(log_id,driver_id,log_date,created_at_device,hora_inicio,closed_at,voided_at) values($1,$2,$3,$4,$5,$6,$7)',
    [id,driver,date,start,new Date(start).toLocaleTimeString('en-GB',{timeZone:'America/Argentina/Buenos_Aires'}),closed,extra.voided||null]);
}
async function service(completed,extra={}){
  const id=crypto.randomUUID();
  await db.query('insert into operator_services(service_id,status,completed_at,arrived_at,assigned_driver_id,trip_id) values($1,$2,$3,$4,$5,$6)',
    [id,'completed',completed,extra.arrived||null,driver,extra.trip||null]);
  if(extra.remitoLog)await db.query("insert into remitos(remito_id,operator_service_id,driver_id,status,created_at_device,log_id) values($1,$2,$3,'firmado',$4,$5)",[extra.remito||1,id,driver,completed,extra.remitoLog]);
  return id;
}
const day=async id=>(await db.query('select payroll_day::text d,journey_day::text j,journey_match m from app_private.payroll_service_days_v1() where service_id=$1',[id])).rows[0];
const days=async(from,until)=>(await db.query('select service_day::text d,count(*)::int n from app_private.driver_payroll_service_entries_v1($1,$2,$3) group by 1 order by 1',[driver,from,until])).rows;

test('servicio a la 1 AM con la jornada del día anterior abierta cuenta para el día de inicio',async()=>{
  await jornada(1,'2027-03-03','2027-03-03T11:00:00Z'); // 08:00 AR, sigue abierta
  const id=await service('2027-03-04T04:30:00Z',{arrived:'2027-03-04T04:00:00Z'}); // 01:00 AR del 4
  assert.deepEqual(await day(id),{d:'2027-03-03',j:'2027-03-03',m:'time'});
  assert.deepEqual(await days('2027-03-01','2027-04-01'),[{d:'2027-03-03',n:1}]);
});

test('si la jornada ya cerró y empezó otra, cuenta para la nueva',async()=>{
  await jornada(1,'2027-03-03','2027-03-03T11:00:00Z','2027-03-04T03:00:00Z'); // cerró 00:00 AR
  await jornada(2,'2027-03-04','2027-03-04T10:00:00Z');
  const id=await service('2027-03-04T12:00:00Z',{arrived:'2027-03-04T11:30:00Z'});
  assert.equal((await day(id)).d,'2027-03-04');
});

test('con remito: la jornada del remito manda aunque se finalice al día siguiente',async()=>{
  await jornada(1,'2027-03-03','2027-03-03T11:00:00Z','2027-03-03T23:00:00Z');
  await jornada(2,'2027-03-04','2027-03-04T10:00:00Z');
  const id=await service('2027-03-04T11:10:00Z',{remitoLog:1}); // operador finaliza 08:10 AR del 4
  assert.deepEqual(await day(id),{d:'2027-03-03',j:'2027-03-03',m:'remito'});
});

test('jornada anulada no cuenta y sin jornada queda la fecha de finalización',async()=>{
  await jornada(1,'2027-03-03','2027-03-03T11:00:00Z',null,{voided:'2027-03-03T12:00:00Z'});
  const id=await service('2027-03-04T04:30:00Z');
  assert.deepEqual(await day(id),{d:'2027-03-04',j:'2027-03-04',m:'none'});
});

test('cruce de mes: madrugada del 1° de una jornada del 31 cuenta en el mes de la jornada',async()=>{
  await jornada(1,'2027-03-31','2027-03-31T12:00:00Z');
  await service('2027-04-01T04:00:00Z');
  assert.deepEqual(await days('2027-03-01','2027-04-01'),[{d:'2027-03-31',n:1}]);
  assert.deepEqual(await days('2027-04-01','2027-05-01'),[]);
});

test('transición: noviembre 2026 ya aprobado no recibe servicios finalizados en diciembre',async()=>{
  await jornada(1,'2026-11-30','2026-11-30T12:00:00Z');
  const id=await service('2026-12-01T10:08:00Z',{remitoLog:1});
  assert.deepEqual(await day(id),{d:'2026-12-01',j:'2026-11-30',m:'remito'});
  assert.deepEqual(await days('2026-11-01','2026-12-01'),[]);
});

test('remito firmado suelto (servicio aún abierto) va al día de su jornada',async()=>{
  await jornada(1,'2027-03-03','2027-03-03T11:00:00Z');
  await db.query("insert into remitos(remito_id,driver_id,status,created_at_device,log_id) values(9,$1,'firmado','2027-03-04T04:00:00Z',1)",[driver]);
  assert.deepEqual(await days('2027-03-01','2027-04-01'),[{d:'2027-03-03',n:1}]);
});

test('el desglose, comisiones y efectivo usan el mismo día que el conteo',()=>{
  for(const fn of ['payroll_desglose_core_v1','payroll_sales_v3','payroll_matrix_sources_v2','monthly_cash_source_v2','completed_journey_services_v1']){
    const body=migration.slice(migration.indexOf('function app_private.'+fn));
    assert.match(body.slice(0,body.indexOf('$function$;')),/payroll_service_days_v1\(\)|driver_payroll_service_entries_v1/,fn);
  }
  assert.doesNotMatch(migration.slice(migration.indexOf('-- Desglose por día')),/c\.completed_at at time zone/);
});
