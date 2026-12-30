const {test,before,after,beforeEach}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {PGlite}=require('@electric-sql/pglite');
const OP='10000000-0000-4000-8000-000000000001',CH='10000000-0000-4000-8000-000000000002',AD='10000000-0000-4000-8000-000000000003';
const sid=n=>`20000000-0000-4000-8000-00000000000${n}`,K='B'.repeat(87),H='a'.repeat(22),FCM='https://fcm.googleapis.com/fcm/send/';
let pg;
const como=(uid,rol)=>pg.query("select set_config('test.uid',$1,false),set_config('test.role',$2,false)",[uid,rol]);
const servicio=(n,estado,{hora=-30,creado=-30,...o}={})=>pg.query(`insert into operator_services(service_id,status,service_order_number,service_number,scheduled_for,created_at,granted_delay_minutes,arrived_at,driver_activated,is_test) values($1,$2,$3,$4,now()+$5*interval '1 min',now()+$6*interval '1 min',$7,$8,$9,$10)`,[sid(n),estado,o.sinOrden?'':'SOS-'+n,'AX-'+n,hora,creado,o.demora??null,o.arribo??null,!!o.activado,!!o.prueba]);
const pedido=(n,portal='SOS',o={})=>pg.query(`insert into inbound_service_orders(portal,order_number,first_seen_at,discarded_at,auto_service_id) values($1,$2,now()-$3*interval '1 min',$4,$5)`,[portal,'P-'+n,o.min??0,o.descartado?new Date():null,o.auto??null]);
const correr=async()=>{await pg.exec('truncate net.llamadas');await pg.exec('select app_private.push_operator_alerts_v1()');return (await pg.query('select body b from net.llamadas order by n')).rows.map(r=>r.b);};
before(async()=>{
  pg=new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema app_private;create schema vault;create schema net;create schema cron;
   grant usage on schema auth,app_private to authenticated;
   create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
   create function app_private.current_auxilios_role() returns text language sql as $$select current_setting('test.role',true)$$;
   create table roles(role_id int primary key,name text);insert into roles values(1,'operador'),(2,'chofer'),(3,'administracion');
   create table users(user_id uuid primary key,role_id int,is_active boolean default true);
   create table operator_services(service_id uuid primary key,assigned_driver_id uuid,status text,service_order_number text,service_number text,scheduled_for timestamptz,estimated_arrival_at timestamptz,granted_delay_minutes int,arrived_at timestamptz,created_at timestamptz,driver_activated boolean,is_test boolean);
   create table inbound_service_orders(order_id uuid primary key default gen_random_uuid(),portal text,order_number text,first_seen_at timestamptz,discarded_at timestamptz,auto_service_id uuid);
   create table vault.decrypted_secrets(name text,decrypted_secret text);
   create function vault.create_secret(s text,n text) returns void language sql as $$insert into vault.decrypted_secrets values(n,s)$$;
   create table cron.tareas(n text,cada text,que text);create function cron.schedule(a text,b text,c text) returns bigint language sql as $$insert into cron.tareas values(a,b,c);select 1::bigint$$;
   create table net.llamadas(n serial,url text,body jsonb,headers jsonb);
   create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds int) returns bigint language plpgsql as $$begin insert into net.llamadas(url,body,headers) values(url,body,headers);return 1;end$$;`);
  for(const f of ['20261229120000_avisos_push_chofer_v1','20261229200000_avisos_push_operador_v1'])await pg.exec(fs.readFileSync(`migrations/${f}.sql`,'utf8').replace(/create extension[^;]+;/,''));
});
after(()=>pg.close());
beforeEach(async()=>{await pg.exec(`reset role;truncate operator_services,users,inbound_service_orders cascade;truncate net.llamadas,vault.decrypted_secrets,app_private.push_operator_notices;insert into users values('${OP}',1),('${CH}',2),('${AD}',3);insert into vault.decrypted_secrets values('avisos_push_url','https://x/avisos-push'),('avisos_push_secreto','s3');`);
  await como(OP,'operador');await pg.query('select save_push_subscription_v1($1,$2,$3,$4)',[FCM+'op',K,H,false]);});

test('sin asignar: avisa una sola vez, a los 10 minutos de cargado, sin cliente ni dirección',async()=>{
  await servicio(1,'pending',{hora:-60,creado:-5});assert.deepEqual(await correr(),[],'recién cargado con la hora pasada');
  await pg.exec("update operator_services set created_at=now()-interval '11 min'");
  const [a,...mas]=await correr();assert.equal(mas.length,0);
  assert.deepEqual([a.para,a.servicio,a.titulo],['operadores',sid(1),'Servicio sin asignar']);assert.match(a.texto,/^Servicio SOS-1\. Era para las \d\d:\d\d y no tiene chofer\.$/);
  assert.deepEqual(await correr(),[]);
  await pg.exec("update operator_services set scheduled_for=now()-interval '20 min'");assert.equal((await correr()).length,1,'cambió la hora: es otro aviso');
});
test('atrasado: por demora otorgada o arribo estimado, y no si ya arribó',async()=>{
  await servicio(1,'assigned',{hora:-90,creado:-90,demora:60,sinOrden:true});const [a]=await correr();assert.equal(a.titulo,'Servicio atrasado');assert.match(a.texto,/^Servicio AX-1\. Tenía que llegar/);
  await servicio(2,'assigned',{hora:-90,creado:-90,demora:120});await servicio(3,'at_origin',{hora:-90,creado:-90,demora:60,arribo:new Date()});await servicio(4,'assigned',{hora:-90,creado:-90});
  assert.deepEqual(await correr(),[],'a tiempo, arribado o sin hora prometida');
});
test('varios juntos van en un solo aviso; no cuentan los activados, los de prueba, los programados ni los viejos',async()=>{
  await servicio(1,'pending');await servicio(2,'assigned',{hora:-90,creado:-90,demora:60});await servicio(3,'assigned',{hora:-90,creado:-90,demora:60});
  await servicio(4,'pending',{activado:true});await servicio(5,'pending',{prueba:true});await servicio(6,'pending',{hora:60});await servicio(7,'pending',{hora:-800,creado:-800});
  const r=await correr();assert.equal(r.length,1);assert.equal(r[0].titulo,'3 servicios necesitan atención');assert.equal(r[0].texto,'1 sin asignar y 2 atrasados.');assert.equal(r[0].servicio,undefined);
});
test('pedidos: sólo si ese AuxiliOS ya los muestra; no los cargados a mano, descartados, viejos ni cotizaciones',async()=>{
  await pedido(1);assert.deepEqual(await correr(),[]);
  await pg.query('select save_push_subscription_v1($1,$2,$3,$4)',[FCM+'op',K,H,true]);
  const [a]=await correr();assert.deepEqual([a.titulo,a.texto,a.pedidos],['Pedido nuevo de SOS','Pedido P-1.',true]);assert.deepEqual(await correr(),[]);
  await pedido(2,'SOS',{descartado:true});await pedido(3,'SOS',{min:30});await pedido(4,'24SIETE');await pedido(5);await pg.query("insert into operator_services(service_id,status,service_order_number,created_at) values($1,'assigned','P-5',now())",[sid(5)]);
  assert.deepEqual(await correr(),[]);
  await pedido(6,'CARDINAL');await pedido(7,'CARDINAL',{auto:sid(1)});const [b]=await correr();assert.equal(b.titulo,'2 pedidos nuevos');
});
test('sin operadores suscriptos o sin la dirección en Vault no se llama a nadie',async()=>{
  await servicio(1,'pending');await pg.exec("delete from vault.decrypted_secrets where name='avisos_push_url'");assert.deepEqual(await correr(),[]);
  await pg.exec('delete from push_subscriptions;truncate app_private.push_operator_notices');await como(CH,'chofer');await pg.query('select save_push_subscription_v1($1,$2,$3)',[FCM+'ch',K,H]);
  await pg.exec("insert into vault.decrypted_secrets values('avisos_push_url','https://x')");assert.deepEqual(await correr(),[],'el chofer no recibe lo del operador');
});
test('permisos y tareas programadas',async()=>{
  assert.deepEqual((await pg.query('select n,cada from cron.tareas order by n')).rows,[{n:'avisos-push-limpieza',cada:'17 7 * * *'},{n:'avisos-push-operador',cada:'* * * * *'}]);
  await como(AD,'administracion');await pg.query('select save_push_subscription_v1($1,$2,$3)',[FCM+'ad',K,H]);await pg.query("update users set is_active=false where user_id=$1",[OP]);
  assert.deepEqual((await pg.query('select endpoint e from avisos_push_operadores_v1()')).rows.map(r=>r.e),[FCM+'ad'],'un usuario suspendido no recibe');
  await pg.exec('set role authenticated');await assert.rejects(pg.query('select * from avisos_push_operadores_v1()'),/permission denied/);await assert.rejects(pg.query('select app_private.push_operator_alerts_v1()'),/permission denied/);
  await como(AD,'supervision');await assert.rejects(pg.query('select save_push_subscription_v1($1,$2,$3)',[FCM+'x',K,H]),/no recibe avisos/);await pg.exec('reset role');
});
test('sw.js: no avisa dos veces con AuxiliOS abierto, y abre el servicio al tocar',async()=>{
  const ev={},avisadas=[],mensajes=[];let ventanas=[],abierta=null;
  const self={addEventListener:(n,f)=>{ev[n]=f;},location:{origin:'https://x'},registration:{showNotification:async(t,o)=>avisadas.push([t,o])},clients:{matchAll:async()=>ventanas,openWindow:async u=>{abierta=u;}}};
  vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,URL,MessageChannel,setTimeout:f=>setTimeout(f,400),clearTimeout,caches:{},fetch(){}});
  const emitir=async(n,e)=>{let p;ev[n]({...e,waitUntil:x=>{p=x;}});await p;};
  const data={json:()=>({para:'operador',id:'a',titulo:'Servicio atrasado',texto:'x',servicio:sid(1)})};
  const v=(visibilityState,suena,url='https://x/')=>({url,visibilityState,focus:async()=>{},postMessage(m,p){mensajes.push(m);if(p&&suena!=null)p[0].postMessage(suena);if(p)p[0].close?.();}});
  const caso=async l=>{ventanas=l;avisadas.length=0;await emitir('push',{data});return avisadas.map(a=>a[1].silent===true?'mudo':'suena');};
  assert.deepEqual(await caso([]),['suena']);
  assert.deepEqual(await caso([v('visible',true)]),[],'a la vista ya avisó la app');
  assert.deepEqual(await caso([v('hidden',true)]),['mudo'],'en otra pestaña: cartel mudo y Campana');
  assert.deepEqual(await caso([v('hidden',false)]),['suena']);assert.deepEqual(await caso([v('hidden',null)]),['suena'],'pestaña dormida');
  assert.deepEqual(await caso([v('visible',true,'https://x/solo.html')]),['suena'],'otra página del sitio no cuenta');
  const n={close(){},data:{servicio:sid(1)}};ventanas=[];await emitir('notificationclick',{notification:n});assert.equal(abierta,'/?servicio='+sid(1));
  mensajes.length=0;ventanas=[v('hidden')];await emitir('notificationclick',{notification:n});assert.deepEqual({...mensajes[0]},{tipo:'abrir-servicios',servicio:sid(1)});
});
