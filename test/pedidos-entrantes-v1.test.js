const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const P=require('../pedidos-entrantes-v1.js');
const Sos=require('../extension-pedidos/sos-parser.js');

const SOS={patente:'EOB6XXX',vehiculo:'VOLKSWAGEN GOL 1.9 D',color:'AZUL',origen:'DIAGONAL 112 39',origen_localidad:'LA PLATA · PC1',destino_localidad:'TOLOSA · PN1',telefono:'221 555-0101',diagnostico:'GRUA',peaje:'Ida a cargo del cliente / Vuelta sin cargo.'};

test('el formulario recibe sólo lo que el portal trae',()=>{
  const c=P.campos({order_number:'20261228302141',data:SOS});
  assert.deepEqual([c.vehicle_make,c.vehicle_model,c.vehicle_plate,c.customer_phone],['VOLKSWAGEN','GOL 1.9 D','EOB6XXX','2215550101']);
  assert.equal('customer_name' in c,false);
  assert.equal('destination' in c,false);
  assert.match(c.operator_notes,/Destino informado: TOLOSA$/m);
  assert.deepEqual(Object.keys(P.campos({order_number:'1',data:{}})),['service_order_number']);
});
test('dice qué falta completar',()=>{
  assert.deepEqual(P.faltantes(SOS),['patente completa','dirección de destino']);
  assert.match(P.faltantes({diagnostico:'GRUA'})[0],/Abrí el servicio/);
  assert.equal(P.patenteTapada('AD***AR'),true);
  assert.equal(P.patenteTapada('AX123XX'),false);
});
test('avisa cuando el portal dejó de leerse',()=>{
  const ahora=Date.parse('2026-12-28T16:00:00Z');
  assert.deepEqual(P.alertas([{portal:'SOS',session_ok:true,last_read_at:'2026-12-28T15:59:00Z'}],ahora),[]);
  assert.match(P.alertas([{portal:'SOS',session_ok:true,last_read_at:'2026-12-28T15:40:00Z'}],ahora)[0],/hace 20 min/);
  assert.match(P.alertas([{portal:'SOS',session_ok:false}],ahora)[0],/Se cerró la sesión/);
});
test('lector de SOS: fecha del número y datos vacíos que no borran',()=>{
  assert.equal(Sos.derivadoISO('20261228302141','11:36'),'2026-12-28T11:36:00-03:00');
  assert.equal(Sos.derivadoISO('20261228302141',''),null);
  assert.deepEqual(Sos.unir({patente:'AB123CD'},{patente:'',color:'GRIS'}),{patente:'AB123CD',color:'GRIS'});
});
test('la extensión sólo entra a SOS y a AuxiliOS, y no hace clics ni envía formularios',()=>{
  const m=JSON.parse(read('extension-pedidos/manifest.json'));
  assert.deepEqual(m.permissions,['storage']);
  assert.equal(m.host_permissions,undefined);
  for(const s of m.content_scripts)for(const u of s.matches)assert.doesNotMatch(u,/\/\/\*|<all_urls>/);
  assert.doesNotMatch(read('extension-pedidos/sos-portal.js')+read('extension-pedidos/sos-parser.js'),/\.click\(|\.submit\(|__doPostBack|method:/);
});

const SETUP=`create role anon;create role authenticated;create schema auth;create schema app_private;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('t.uid',true),'')::uuid$$;
create function app_private.current_auxilios_role() returns text language sql as $$select current_setting('t.role',true)$$;
create table public.companies(company_id uuid primary key default gen_random_uuid(),trade_name text,legal_name text,status text default 'active',is_test boolean default false,created_at timestamptz default now());
create table public.operator_services(service_id uuid default gen_random_uuid(),company_id uuid,service_order_number text,status text default 'pending',created_at timestamptz default now());
create table public.driver_service_intakes(intake_id uuid default gen_random_uuid(),linked_service_id uuid,created_at timestamptz default now());
insert into public.companies(trade_name,legal_name) values('SOS','Sos'),('Cardinal','Cardinal');`;
async function base(){const db=new PGlite();await db.exec(SETUP);await db.exec(read('migrations/20261228170000_pedidos_entrantes_v1.sql'));
  const como=r=>db.query(`select set_config('t.role',$1,false),set_config('t.uid','11111111-1111-1111-1111-111111111111',false)`,[r]);await como('operador');
  return{db,como,guardar:(o,p=[])=>db.query('select public.save_inbound_orders_v1($1,$2) r',[JSON.stringify(o),JSON.stringify(p)]),listar:async()=>(await db.query('select public.list_inbound_orders_v1() r')).rows[0].r};}
const N='20261228302141',ped=(datos={},numero=N)=>({portal:'SOS',numero,derivado:'2026-12-28T11:36:00-03:00',datos});

test('SQL: guarda sin duplicar, no borra con vacíos y descarta claves desconocidas',async()=>{
  const {guardar,listar}=await base();
  await guardar([ped({patente:'EOB6XXX',clave:'x'})]);await guardar([ped({patente:' ',color:'AZUL'})]);
  const r=await listar();
  assert.equal(r.orders.length,1);assert.deepEqual(r.orders[0].data,{patente:'EOB6XXX',color:'AZUL'});assert.ok(r.orders[0].company_id);
});
test('SQL: sale de la bandeja al existir el servicio, aunque el número se haya pegado con basura',async()=>{
  const {db,guardar,listar}=await base();await guardar([ped(),ped({},'20261228302458')]);
  await db.query(`insert into public.operator_services(company_id,service_order_number) select company_id,': '||chr(9)||$1 from public.companies where trade_name='SOS'`,[N]);
  await db.query(`insert into public.operator_services(company_id,service_order_number) select company_id,'20261228302458' from public.companies where trade_name='Cardinal'`);
  assert.deepEqual((await listar()).orders.map(o=>o.order_number),['20261228302458']);
});
test('SQL: marca los que ya no figuran en el portal y registra la sesión cerrada',async()=>{
  const {db,guardar,listar}=await base(),t=Date.now();
  await guardar([ped(),ped({},'20261228302458')],[{portal:'SOS',sesion:true,leido:t-600000,numeros:[N,'20261228302458']}]);
  await guardar([],[{portal:'SOS',sesion:true,leido:t,numeros:['20261228302458']}]);
  let r=await listar();assert.deepEqual(Object.fromEntries(r.orders.map(o=>[o.order_number,o.gone])),{[N]:true,'20261228302458':false});
  await guardar([],[{portal:'SOS',sesion:false}]);r=await listar();assert.equal(r.portals[0].session_ok,true,'una lectura buena reciente de otra PC manda');
  await db.exec(`update public.inbound_order_portals set last_read_at=now()-interval '10 minutes'`);await guardar([],[{portal:'SOS',sesion:false}]);
  r=await listar();assert.equal(r.portals[0].session_ok,false);assert.ok(Date.now()-Date.parse(r.portals[0].last_read_at)>5e5,'la sesión cerrada no cuenta como lectura');
});
test('SQL: la vía de cada servicio sale del pedido o del ingreso del chofer',async()=>{
  const {db,guardar,listar}=await base();await guardar([ped()]);
  const crear=async(empresa,numero,desde='now()')=>(await db.query(`insert into public.operator_services(company_id,service_order_number,created_at) select company_id,$2,${desde} from public.companies where trade_name=$1 returning service_id`,[empresa,numero])).rows[0].service_id;
  const portal=await crear('SOS',N),mano=await crear('SOS','999'),otra=await crear('Cardinal',N),chofer=await crear('Cardinal','55'),asociado=await crear('Cardinal','56',"now()-interval '1 day'");
  await db.query(`insert into public.driver_service_intakes(linked_service_id,created_at) values($1,now()-interval '1 hour'),($2,now())`,[chofer,asociado]);
  assert.deepEqual((await listar()).sources,{[portal]:'SOS',[chofer]:'CHOFER'},`sin vía: ${mano} ${otra} ${asociado}`);
});
test('estado y espera del pedido dicen qué hacer',()=>{
  const ahora=Date.parse('2026-12-28T16:00:00Z'),a=min=>({portal:'SOS',derived_at:new Date(ahora-min*60000).toISOString(),data:{}});
  assert.equal(P.estado(a(1)).label,'Nuevo');
  assert.deepEqual([P.estado({...a(1),data:SOS}).label,P.estado({...a(1),data:SOS}).nota],['Listo para cargar','Falta patente completa, dirección de destino']);
  assert.equal(P.estado({...a(1),data:SOS,gone:true}).label,'Fuera de SOS');
  assert.deepEqual([0,14,15,30].map(m=>P.espera(a(m),ahora).nivel),['info','info','warn','danger']);
  assert.equal(P.espera(a(42),ahora).texto,'Espera 42 min');
});
test('la fila va en la tabla con cualquier vista y escapa lo que viene del portal',()=>{
  const h=P.fila({order_id:'1',portal:'SOS',order_number:'123',derived_at:'2026-12-28T14:36:00Z',data:{diagnostico:'<img src=x onerror=1>',origen:'A'}},['when','code','route','status','actions'],k=>k);
  assert.equal((h.match(/<td /g)||[]).length,5);assert.match(h,/data-inbound-id="1"/);assert.doesNotMatch(h,/data-service-id|<img/);assert.match(h,/11:36/);assert.match(h,/Portal SOS/);
  const o=read('operator-services.js');assert.match(o,/\['inbound','Entrantes'\]/);assert.match(o,/S\.visibleRows=rows;/,'el mapa sólo recibe servicios');
});
test('SQL: permisos y descarte',async()=>{
  const {db,como,guardar,listar}=await base();await guardar([ped()]);const id=(await listar()).orders[0].order_id;
  await como('supervision');assert.equal((await listar()).orders.length,1);await assert.rejects(guardar([ped()]),/Sin permiso/);await assert.rejects(db.query('select public.discard_inbound_order_v1($1)',[id]),/Sin permiso/);
  await como('chofer');await assert.rejects(listar(),/Sin permiso/);
  await como('operador');await db.query('select public.discard_inbound_order_v1($1)',[id]);await guardar([ped({color:'ROJO'})]);assert.equal((await listar()).orders.length,0,'un descartado no vuelve');
  await assert.rejects(guardar([ped({},"1' or")]),/check/);
  const priv=(await db.query(`select has_table_privilege('authenticated','public.inbound_service_orders','select') t,has_function_privilege('anon','public.list_inbound_orders_v1()','execute') f`)).rows[0];assert.deepEqual(priv,{t:false,f:false});
});
