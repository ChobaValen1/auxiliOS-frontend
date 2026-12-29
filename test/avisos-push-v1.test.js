const {test,before,after,beforeEach}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {PGlite}=require('@electric-sql/pglite');
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002',S='20000000-0000-4000-8000-000000000001';
const K='B'.repeat(87),H='a'.repeat(22),FCM='https://fcm.googleapis.com/fcm/send/abc';
let pg;
const como=(uid,rol)=>pg.query("select set_config('test.uid',$1,false),set_config('test.role',$2,false)",[uid,rol]);
const guardar=(endpoint=FCM)=>pg.query('select save_push_subscription_v1($1,$2,$3)',[endpoint,K,H]);
const avisos=async()=>(await pg.query('select body,headers from net.llamadas order by n')).rows;
before(async()=>{
  pg=new PGlite();
  await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema app_private;create schema vault;create schema net;
   grant usage on schema auth,app_private to authenticated;
   create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
   create function app_private.current_auxilios_role() returns text language sql as $$select current_setting('test.role',true)$$;
   create table users(user_id uuid primary key,is_active boolean default true);
   create table operator_services(service_id uuid primary key,assigned_driver_id uuid,status text,service_order_number text,scheduled_for timestamptz,origin text);
   create table vault.decrypted_secrets(name text,decrypted_secret text);
   create function vault.create_secret(s text,n text) returns void language sql as $$insert into vault.decrypted_secrets values(n,s)$$;
   create table net.llamadas(n serial,url text,body jsonb,headers jsonb);
   create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds int) returns bigint language plpgsql as $$begin if url='falla' then raise exception 'sin red';end if;insert into net.llamadas(url,body,headers) values(url,body,headers);return 1;end$$;`);
  const sql=fs.readFileSync('migrations/20261229120000_avisos_push_chofer_v1.sql','utf8');
  assert.match(sql,/create extension if not exists pg_net/);
  await pg.exec(sql.replace(/create extension[^;]+;/,''));
});
after(()=>pg.close());
beforeEach(async()=>{await pg.exec(`reset role;truncate operator_services,users cascade;truncate net.llamadas,vault.decrypted_secrets;insert into users values('${A}'),('${B}');insert into vault.decrypted_secrets values('avisos_push_url','https://x/avisos-push'),('avisos_push_secreto','s3');`);await como(A,'chofer');});

test('asignar avisa una vez al chofer, sin cliente ni dirección',async()=>{
  await guardar();
  await pg.query("insert into operator_services values($1,null,'pending','SOS-1',null,'Calle 1')",[S]);
  await pg.query("update operator_services set assigned_driver_id=$1,status='assigned'",[A]);
  await pg.exec("update operator_services set status='assigned'");await pg.exec("update operator_services set status='at_origin'");await pg.exec("update operator_services set status='assigned'");
  const r=await avisos();assert.equal(r.length,1);
  assert.deepEqual(r[0].body,{driver_id:A,service_id:S,numero:'SOS-1',programado:null});assert.equal(r[0].headers['x-avisos-secreto'],'s3');
});
test('reasignar avisa sólo al nuevo; sin suscripción o suspendido no se llama a nadie',async()=>{
  await guardar();await pg.query("insert into operator_services values($1,$2,'assigned','1')",[S,B]);assert.equal((await avisos()).length,0);
  await pg.query('update operator_services set assigned_driver_id=$1',[A]);assert.equal((await avisos()).length,1);
  await pg.query('update users set is_active=false where user_id=$1',[A]);await pg.exec("update operator_services set status='pending'");await pg.exec("update operator_services set status='assigned'");
  assert.equal((await avisos()).length,1);
});
test('sin claves en Vault no hace nada, y un aviso que falla no impide asignar',async()=>{
  await guardar();await pg.exec('truncate vault.decrypted_secrets');
  await pg.query("insert into operator_services values($1,$2,'assigned','1')",[S,A]);assert.equal((await avisos()).length,0);
  await pg.exec("insert into vault.decrypted_secrets values('avisos_push_url','falla'),('avisos_push_secreto','s')");
  await pg.query('update operator_services set assigned_driver_id=null');await pg.query('update operator_services set assigned_driver_id=$1',[A]);
  assert.equal((await pg.query('select assigned_driver_id a from operator_services')).rows[0].a,A);
});
test('permisos: sólo choferes, sólo servidores de navegadores, y el teléfono pasa al último que lo activó',async()=>{
  await pg.exec('set role authenticated');
  for(const mala of ['http://fcm.googleapis.com/x','https://interno.local/x','https://fcm.googleapis.com.malo.com/x','https://malo.com/https://fcm.googleapis.com/'])await assert.rejects(guardar(mala),/inválida/);
  await guardar('https://web.push.apple.com/abc');await guardar();await como(B,'chofer');await pg.query('select delete_push_subscription_v1($1)',[FCM]);
  await assert.rejects(pg.query('select * from push_subscriptions'),/permission denied/);
  await pg.exec('reset role');assert.equal((await pg.query('select count(*)::int n from push_subscriptions where user_id=$1',[A])).rows[0].n,2,'no borra la de otro');
  await guardar();assert.equal((await pg.query('select user_id u from push_subscriptions where endpoint=$1',[FCM])).rows[0].u,B);
  await como(A,'operador');await assert.rejects(guardar(),/choferes/);
});
test('las claves se generan una sola vez y sólo las lee la función',async()=>{
  const k=async(...a)=>(await pg.query(`select avisos_push_claves_v1(${a.map((_,i)=>'$'+(i+1))}) k`,a)).rows[0].k;
  await pg.exec('set role service_role');assert.deepEqual(await k(),{publica:null,privada:null,secreto:'s3'});
  assert.equal((await k('p1','x1')).publica,'p1');assert.equal((await k('p2','x2')).privada,'x1');
  await pg.exec('reset role;set role authenticated');await assert.rejects(k(),/permission denied/);await pg.exec('reset role');
});
test('sw.js: con la app a la vista la notificación va muda; cerrada, vibra; al tocarla abre los servicios',async()=>{
  const ev={},avisadas=[],mensajes=[];let ventanas=[],abierta=null;
  const self={addEventListener:(n,f)=>{ev[n]=f;},location:{origin:'https://x'},registration:{showNotification:async(t,o)=>avisadas.push([t,o])},clients:{matchAll:async()=>ventanas,openWindow:async u=>{abierta=u;}}};
  vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,URL,caches:{},fetch(){}});
  const emitir=async(n,e)=>{let p;ev[n]({...e,waitUntil:x=>{p=x;}});await p;};
  const data={json:()=>({id:'servicio-1',titulo:'Te asignaron un servicio',texto:'Servicio 1.'})};
  await emitir('push',{data});assert.equal(avisadas[0][1].silent,undefined);assert.ok(avisadas[0][1].vibrate);
  ventanas=[{visibilityState:'visible',postMessage:m=>mensajes.push(m),focus:async()=>{}}];
  await emitir('push',{data});assert.equal(avisadas[1][1].silent,true);assert.equal(avisadas[1][1].vibrate,undefined,'silent con vibrate es un error del navegador');
  await emitir('push',{data:null});assert.equal(avisadas[2][0],'AuxiliOS');
  await emitir('notificationclick',{notification:{close(){}}});assert.equal(mensajes[0].tipo,'abrir-servicios');
  ventanas=[];await emitir('notificationclick',{notification:{close(){}}});assert.equal(abierta,'/');
});
test('el chofer no puede cerrar el modal: sólo permitir, salir de la cuenta o pasar si falla la red',async()=>{
  const armar=async(permiso,respuesta,{rol='chofer',falla=false,clave=K}={})=>{
    const ev={},llamadas=[],clases=()=>({add(){},remove(){}});let modal=null;
    const texto={innerHTML:'',focus(){m.foco=true;},classList:clases(),querySelector:()=>({focus(){m.foco=true;}})};
    const document={readyState:'complete',visibilityState:'visible',documentElement:{classList:clases()},querySelectorAll:()=>[],addEventListener:(n,f)=>{ev[n]=f;},body:{appendChild(x){modal=x;}},
      createElement:()=>({dataset:{},classList:{add(){modal=null;},remove(){}},setAttribute(){},contains:()=>false,remove(){},querySelectorAll:()=>[],querySelector:()=>texto})};
    const Notification={permission:permiso,requestPermission:async()=>Notification.permission=respuesta};
    const sub={toJSON:()=>({endpoint:FCM,keys:{}}),unsubscribe:async()=>{}},reg={pushManager:{getSubscription:async()=>null,subscribe:async()=>sub},showNotification:async()=>{}};
    const window={document,Notification,PushManager:1,addEventListener(){}},ctx={window,document,Notification,Uint8Array,atob,Date,Promise,setTimeout:(f,t)=>setTimeout(f,t).unref(),navigator:{userAgent:'Android',serviceWorker:{ready:Promise.resolve(reg),getRegistration:async()=>reg,addEventListener(){}}},
      PERFIL_USUARIO:{user_id:A,roles:{name:rol}},_db:{functions:{invoke:async()=>({data:{clave}})},rpc:async n=>{llamadas.push(n);return falla?{error:{}}:{};}}};
    vm.runInNewContext(fs.readFileSync('avisos-push-v1.js','utf8'),ctx);await window.AuxAvisosPush.revisar();
    const m={ev,llamadas,Notification,paso:()=>modal?modal.dataset.paso:null,acciones:()=>[...texto.innerHTML.matchAll(/data-push="(\w+)"/g)].map(x=>x[1]),
      tocar:async a=>{assert.ok(m.acciones().includes(a),a);ev.click({target:{closest:()=>({dataset:{push:a}})}});await new Promise(r=>setTimeout(r,20));}};
    return m;
  };
  let m=await armar('default','default');assert.equal(m.paso(),'pedir');
  let frenado=false;m.ev.keydown({key:'Escape',preventDefault(){frenado=true;},stopImmediatePropagation(){}});assert.ok(frenado);assert.equal(m.paso(),'pedir');
  assert.deepEqual(m.acciones(),['prender','salir']);m.foco=false;m.ev.focusin({target:{}});assert.ok(m.foco,'el foco no pasa a lo de atrás');
  await m.tocar('prender');assert.equal(m.paso(),'falta');assert.deepEqual(m.acciones(),['prender','salir']);
  m.Notification.requestPermission=async()=>m.Notification.permission='granted';
  await m.tocar('prender');assert.equal(m.paso(),'listo');assert.deepEqual(m.llamadas,['save_push_subscription_v1']);
  m=await armar('default','denied');await m.tocar('prender');assert.equal(m.paso(),'bloqueado');assert.deepEqual(m.acciones(),['revisar','salir']);
  await m.tocar('revisar');assert.equal(m.paso(),'bloqueado');
  m=await armar('default','granted',{falla:true});await m.tocar('prender');assert.equal(m.paso(),'error');await m.tocar('pasar');assert.equal(m.paso(),null);
  assert.equal((await armar('granted')).paso(),null,'ya activado');assert.equal((await armar('default','',{rol:'operador'})).paso(),null);
  assert.equal((await armar('default','',{clave:null})).paso(),null,'si el servidor no contesta, se puede trabajar');
});
