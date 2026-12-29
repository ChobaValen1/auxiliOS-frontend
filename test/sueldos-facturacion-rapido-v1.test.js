// Sueldos y Facturación más rápidos: la migración se aplica entera y da lo mismo que antes. Datos inventados.
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');
const leer=f=>fs.readFileSync(f,'utf8');
const migration=leer('migrations/20261229000000_sueldos_facturacion_mas_rapido_v1.sql');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333';
/* Toma la última definición de una función dentro de un archivo. */
function funcion(archivo,nombre){
  const s=leer(archivo),re=new RegExp('create (?:or replace )?function "?'+nombre.replace('.','"?\\."?')+'"?\\s*\\(','ig');let m,i=-1;while((m=re.exec(s)))i=m.index;
  assert.ok(i>=0,nombre);const tag=/\bas\s+(\$[a-z_]*\$)/i.exec(s.slice(i)),ini=i+tag.index+tag[0].length;
  return s.slice(i,s.indexOf(';',s.indexOf(tag[1],ini)+tag[1].length-1)+1).replace(/^create function/i,'create or replace function');
}
let db;
const dias=async(f,chofer)=>(await db.query(`select * from ${f} where driver_id=$1 order by service_id`,[chofer])).rows;
before(async()=>{
  db=new PGlite();
  await db.exec(leer('test/fixtures/completed-payroll-v2.sql'));
  await db.exec(`set check_function_bodies=off;
    alter table operator_services add trip_id integer,add arrived_at timestamptz,add if not exists administrative_commercial jsonb,add if not exists activation_kind text,add if not exists activation_driver_id uuid,add if not exists billing_status text,add if not exists scheduled_for timestamptz;
    alter table operator_service_assignments add trip_id integer;
    alter table daily_logs add created_at_device timestamptz,add hora_inicio time,add closed_at timestamptz,add voided_at timestamptz;
    create table trips(trip_id integer primary key,log_id integer,driver_id uuid,fecha_hora_inicio timestamptz);
    alter table remito_excess_reports add excess_report_id uuid default gen_random_uuid(),add concept_id uuid,add quantity numeric,add currency text default 'ARS';
    alter table service_toggle_marks add remito_id integer;alter table operator_services add if not exists currency text default 'ARS';
    create table operator_service_items(service_id uuid,concept_id uuid,item_role text,quantity numeric,subtotal numeric);
    alter table operator_services add if not exists service_order_number text,add if not exists service_number text,add if not exists vehicle_plate text,add if not exists origin text,add if not exists destination text,add if not exists estimated_distance_km numeric,add if not exists document_status text;
    create table operator_service_relays(service_id uuid,from_driver_id uuid,to_driver_id uuid,handed_over_at timestamptz);`);
  const rel='migrations/20261113200000_relevo_remito_primer_chofer_v2.sql',dia='migrations/20261214120000_sueldos_dia_de_jornada_v1.sql';
  await db.exec(funcion(rel,'app_private.completed_driver_services_v2'));
  for(const f of ['app_private.payroll_day_v1','app_private.payroll_service_days_v1','app_private.driver_payroll_service_entries_v1','app_private.monthly_cash_source_v2','app_private.payroll_sales_v3','app_private.payroll_matrix_sources_v2','app_private.completed_journey_services_v1','app_private.payroll_desglose_core_v1','public.service_journey_match_v1'])await db.exec(funcion(dia,f));
  await db.exec(funcion('supabase/migrations/20261026125228_operator_sales_commissions_v3.sql','app_private.payroll_matrix_sources_v3'));
  await db.exec(funcion('migrations/20261129120000_chofer_cuenta_servicios_sin_remito_v1.sql','app_private.driver_payroll_service_count_v2'));
  await db.exec(funcion('migrations/20260826181259_remito_addons_review_v2.sql','app_private.calculate_operator_service_billing_quote_v2'));
  // El repositorio guarda una versión con otros espacios que la de producción.
  await db.exec(funcion('migrations/20260818023000_operator_invoices_v1.sql','public.list_operator_billing_services_v3').replace(/jsonb_build_object\(\s*'rows',v_rows,/,"jsonb_build_object('rows',v_rows,"));
  const s=async(id,x)=>{const r={service_id:`00000000-0000-4000-8000-0000000000${id}`,status:'completed',completed_at:'2027-03-04T12:00:00Z',...x},k=Object.keys(r);await db.query(`insert into operator_services(${k}) values(${k.map((_,i)=>'$'+(i+1))})`,Object.values(r));return r.service_id;};
  await db.query("insert into daily_logs(log_id,driver_id,log_date,created_at_device,hora_inicio) values(1,$1,'2027-03-03','2027-03-03T11:00:00Z','08:00'),(2,$2,'2027-03-04','2027-03-04T11:00:00Z','08:00')",[A,B]);
  await s('01',{assigned_driver_id:A});
  const firmado=await s('02',{assigned_driver_id:A});                       // lo firmó otro chofer
  await db.query("insert into remitos(remito_id,operator_service_id,driver_id,status,firmado_at,log_id) values(1,$1,$2,'firmado','2027-03-04T12:00Z',2)",[firmado,B]);
  await db.query("insert into remitos(remito_id,driver_id,status,firmado_at,log_id) values(2,$1,'firmado','2027-03-04T12:00Z',2)",[B]);
  await s('03',{remito_id:2});                                               // remito unido sólo desde el servicio
  await s('04',{assigned_driver_id:A,driver_activated:true,activation_driver_id:C});
  await s('05',{assigned_driver_id:A,driver_activated:true,activation_kind:'movement'});
  const viejo=await s('06',{});                                              // sólo queda la asignación
  await db.query("insert into operator_service_assignments(service_id,driver_id,assigned_at) values($1,$2,'2027-03-04T10:00Z')",[viejo,C]);
  const relevo=await s('07',{assigned_driver_id:B});
  await db.query("insert into operator_service_relays values($1,$2,$3,'2027-03-04T11:00Z')",[relevo,A,B]);
  await s('08',{assigned_driver_id:A,status:'cancelled'});await s('09',{assigned_driver_id:A,logistics_type:'outsourced'});
  await db.exec(migration);
});
after(async()=>db?.close());

test('cada chofer recibe exactamente los mismos servicios y días que con el cálculo anterior',async()=>{
  const cuantos={};
  for(const c of [A,B,C]){
    const antes=await dias('app_private.payroll_service_days_v1()',c);cuantos[c]=antes.length;
    assert.deepEqual(await dias(`app_private.payroll_service_days_v2(array['${c}']::uuid[],null)`,c),antes);
    assert.equal((await db.query('select count(*)::int n from app_private.payroll_service_days_v2(array[$1]::uuid[],null) where driver_id<>$1',[c])).rows[0].n,0);
  }
  assert.deepEqual(cuantos,{[A]:2,[B]:3,[C]:2});
  assert.equal((await db.query('select count(*)::int n from app_private.payroll_service_days_v2(null,array[]::uuid[])')).rows[0].n,0);
  assert.equal((await db.query("select count(*)::int n from app_private.payroll_service_days_v2(null,array['00000000-0000-4000-8000-000000000007']::uuid[])")).rows[0].n,2);
});

test('ningún cálculo por chofer recorre todos los servicios',async()=>{
  const {rows}=await db.query("select proname from pg_proc where prosrc like '%payroll_service_days_v1()%'");
  assert.deepEqual(rows,[]);
});

test('las funciones nuevas no quedan al alcance de los usuarios',async()=>{
  for(const f of ['completed_driver_services_v3','payroll_service_days_v2'])
    assert.equal((await db.query(`select has_function_privilege('authenticated','app_private.${f}(uuid[],uuid[])','execute') p`)).rows[0].p,false);
});

test('Facturación cotiza una sola vez sin peajes y devuelve una lista vacía cuando no hay servicios',async()=>{
  const def=(await db.query("select prosrc from pg_proc where proname='calculate_operator_service_billing_quote_v2'")).rows[0].prosrc;
  assert.match(def,/if v_toll_input=0 then v_quote_with_legacy_toll:=v_service_quote; else/);
  await db.exec("create or replace function app_private.current_auxilios_role() returns text language sql as $$select 'administracion'$$");
  await db.exec('alter table companies add if not exists trade_name text,add if not exists legal_name text;alter table service_concepts add if not exists name text;create table if not exists billing_bases(base_id uuid,name text)');
  for(const c of ['vehicle_make_model text','customer_name text','estimated_asphalt_km numeric','estimated_gravel_km numeric','company_estimated_total numeric','company_id uuid','primary_concept_id uuid','billing_base_id uuid'])await db.exec('alter table operator_services add if not exists '+c);
  const lista=async()=>(await db.query('select public.list_operator_billing_services_v3(null,null,null,null) v')).rows[0].v.rows;
  assert.deepEqual(await lista(),[]);
  await db.query("insert into companies(company_id,legal_name) values($1,'Prestadora de prueba')",[C]);
  await db.query("update operator_services set company_id=$1,billing_status='pending',scheduled_for=completed_at,company_estimated_total=100 where status='completed'",[C]);
  const filas=await lista();assert.equal(filas.length,8);assert.equal(filas[0].current_company_amount,100);assert.ok(filas[0].pricing_error);
});
