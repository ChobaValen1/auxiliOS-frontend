// Recorre la carga de combustible del chofer en 390×844 con las fallas de red reales y la cola del teléfono.
// Uso: node scripts/qa/fuel-ticket-fallas.cjs [carpeta-capturas]
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.cwd(),out=process.argv[2]||require('node:os').tmpdir()+'/auxilios-fuel-ticket';fs.mkdirSync(out,{recursive:true});
const T={'.css':'text/css','.js':'text/javascript','.html':'text/html','.svg':'image/svg+xml','.png':'image/png'};
// Supabase de mentira: la app arranca sin sesión y sin salir a la red.
const SUPA=`window.supabase={createClient:()=>{const q=new Proxy(function(){},{get:(_,k)=>k==='then'?r=>r({data:[],error:null}):()=>q});
return{from:()=>q,rpc:async()=>({data:[],error:null}),channel:()=>q,removeChannel(){},storage:{from:()=>q},auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}}),getUser:async()=>({data:{user:null}}),signOut:async()=>({})}}}};`;
const srv=http.createServer((q,r)=>{let p=new URL(q.url,'http://x').pathname;if(p==='/')p='/Index.html';const f=path.join(root,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end()}r.setHeader('Content-Type',T[path.extname(f)]||'');r.end(fs.readFileSync(f))});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const b=await chromium.launch();
const abrir=async(km,hora)=>{const cx=await b.newContext({viewport:{width:390,height:844},timezoneId:'America/Argentina/Buenos_Aires'}),pg=await cx.newPage();
 await pg.route('**/*',r=>{const u=r.request().url();if(new URL(u).hostname==='127.0.0.1')return r.continue();
  if(/supabase-js/.test(u))return r.fulfill({contentType:'text/javascript',body:SUPA});return r.abort()});
 if(hora)await pg.clock.setFixedTime(new Date(hora));
 await pg.goto('http://127.0.0.1:'+srv.address().port+'/');await pg.waitForTimeout(900);
 await pg.addStyleTag({content:'#pantalla-login{display:none!important}'});
 await pg.evaluate(km=>{_truckActual={truck_id:2,plate:'HSF392',current_km:km};window.obtenerAccessToken=async()=>'x';window.cargarScreenCamion=()=>{};window.__reg=[];
  window.registrarCombustible=async d=>{__reg.push(d);return{ok:true,data:{fuel_id:1}}};AuxFuelTickets.attach=async()=>{window.__att=(window.__att||0)+1};
  window.foto=async()=>{const c=document.createElement('canvas');c.width=2400;c.height=3200;const x=c.getContext('2d');for(let i=0;i<4000;i++){x.fillStyle='hsl('+i%360+' 60% 60%)';x.fillRect(Math.random()*2400,Math.random()*3200,60,60)}const bl=await new Promise(r=>c.toBlob(r,'image/jpeg',.98));return new File([bl],'t.jpg',{type:'image/jpeg'})};
  window.st=()=>({open:document.getElementById('modal-combustible').classList.contains('open'),err:document.getElementById('cb-error').textContent,busy:_fuelBusy,kb:Math.round((window._fuelTicketFile?.size||0)/1024),fecha:document.getElementById('cb-fecha').value,estado:document.getElementById('cb-scan-status').textContent,reg:__reg.length});
  window.llenar=o=>{for(const [k,v] of Object.entries({litros:'57,16',precio:'2.719',km:'29.900',fecha:_fuelHoy(),...o}))document.getElementById('cb-'+k).value=v;selectPayBtn('cb','efectivo');calcCombTotal()};
  window.leer=async d=>{window.fetch=async()=>({ok:true,json:async()=>({success:true,confianza:90,...d})});await leerTicketCombustible({files:[await foto()],value:''})};
  openFuelModal()},km);return pg};
const st=pg=>pg.evaluate(()=>st()),cap=(pg,n)=>pg.screenshot({path:out+'/'+n+'.png'});
const paso=pg=>pg.evaluate(()=>AuxCargaCampos.paso());
await Promise.all([
 (async()=>{const pg=await abrir(212377);await pg.evaluate(()=>leer({tipo:'ypf_ruta',app_pago:'YPF Ruta',litros:'63.620',km:'2525',fecha:_fuelHoy(),estacion:'YPF · APASCO SA'}));
  assert.equal(await pg.inputValue('#cb-litros'),'63,62');assert.equal(await pg.inputValue('#cb-precio'),'');assert.equal(await pg.inputValue('#cb-km'),'');
  assert.deepEqual(await pg.evaluate(()=>[selectedPayMethod,selectedApp]),['app','YPF Ruta']);
  assert.match(await pg.textContent('#cb-scan-status'),/no trae el precio/);assert.equal(await paso(pg),'cb-precio');await cap(pg,'7-ypf-en-ruta');
  await pg.fill('#cb-precio','2.569');await pg.press('#cb-precio','Enter');assert.equal(await paso(pg),'cb-km');await pg.click('#cb-atras');assert.equal(await paso(pg),'cb-precio');await pg.click('#cb-siguiente');
  await pg.fill('#cb-km','212800');await pg.click('#cb-siguiente');assert.equal(await paso(pg),'resumen');assert.equal(await pg.textContent('#cb-total'),'$163.439,78');
  await pg.click('#cb-app');assert.equal(await paso(pg),'cb-pay');await pg.click('#cb-app-select .app-btn2:nth-child(1)');await pg.waitForFunction(()=>AuxCargaCampos.paso()==='resumen');assert.equal(await pg.textContent('#cb-nombre-app'),'Shell Flota');console.log('ok ypf en ruta sin precio ni km')})(),
 (async()=>{const pg=await abrir(undefined,'2026-12-31T15:00:00Z');const js=[{log_id:7,truck_id:2,log_date:'2026-12-31',km_inicio:31641,km_final:null,status:'open'},{log_id:6,truck_id:2,log_date:'2026-12-28',km_inicio:30590,km_final:31391,status:'closed'}];
  await pg.evaluate(js=>{_jornadasAbiertasCache=[js[0]];window.cargarJornadasKm=async()=>js;openFuelModal();return leer({tipo:'edenred_shell',app_pago:'Shell Flota',litros:'57,587',precio_por_litro:'2.719',total:'156.579,05',km:'808.124',fecha:'2026-12-31'})},js);
  assert.equal(await pg.inputValue('#cb-km'),'');assert.equal(await paso(pg),'cb-km');assert.match(await pg.textContent('#cb-pregunta p'),/no en el ticket. Arrancaste en 31\.641/);await pg.waitForTimeout(3200);await cap(pg,'8-km-de-la-jornada');
  await pg.fill('#cb-km','808124');await pg.click('#cb-siguiente');await pg.click('#cb-siguiente');assert.equal(await paso(pg),'cb-km','no se puede insistir');await pg.waitForTimeout(500);await cap(pg,'9-km-del-ticket-frenado');
  await pg.fill('#cb-km','31700');await pg.click('#cb-siguiente');assert.equal(await paso(pg),'resumen');
  await pg.evaluate(()=>{cerrarCombustible();openFuelModal();return leer({tipo:'edenred_shell',app_pago:'Shell Flota',litros:'43,422',precio_por_litro:'2.819',total:'122.406,62',km:'808.425',fecha:'2026-12-28'})});
  assert.equal(await paso(pg),'resumen');assert.equal(await pg.inputValue('#cb-km'),'31.391');await pg.waitForTimeout(3200);await cap(pg,'10-ticket-de-otro-dia');
  await pg.evaluate(()=>{cerrarCombustible();openFuelModal();return leer({tipo:'edenred_shell',app_pago:'Shell Flota',litros:'43,422',precio_por_litro:'2.819',total:'122.406,62'})});
  assert.equal(await paso(pg),'cb-fecha');await pg.click('[data-dia="2026-12-28"]');await pg.waitForFunction(()=>AuxCargaCampos.paso()==='resumen');assert.equal(await pg.inputValue('#cb-km'),'31.391');console.log('ok km de la jornada')})(),
 (async()=>{const pg=await abrir(29856,'2026-12-18T01:30:00Z');assert.equal((await st(pg)).fecha,'2026-12-17');await cap(pg,'1-formulario');console.log('ok fecha argentina')})(),
 (async()=>{const pg=await abrir(29856);await pg.evaluate(()=>leer({litros:'57,16',precio_por_litro:'2.719',total:'155.418,04',km:'806.936',fecha:_fuelHoy(),estacion:'SHELL'}));
  assert.equal(await pg.inputValue('#cb-km'),'');assert.equal(await paso(pg),'cb-km','pregunta sólo lo que falta');await pg.fill('#cb-km','806936');await pg.click('#cb-siguiente');await pg.waitForTimeout(500);
  let e=await st(pg);assert.match(e.err,/mismo odómetro/);assert.equal(e.reg,0);assert.ok(e.kb<2000);await cap(pg,'2-odometro-de-otra-escala');
  await pg.fill('#cb-km','29000');assert.equal((await st(pg)).err,'');await pg.click('#cb-siguiente');await pg.waitForTimeout(500);assert.equal(await paso(pg),'cb-km');await cap(pg,'3-confirmar-km');
  await pg.click('#cb-siguiente');assert.equal(await paso(pg),'cb-pay');await pg.click('#cb-efectivo');await pg.waitForFunction(()=>AuxCargaCampos.paso()==='resumen');await pg.waitForTimeout(600);await cap(pg,'3b-resumen');
  await pg.click('#btn-guardar-combustible');await pg.waitForTimeout(300);e=await st(pg);assert.equal(e.reg,1);assert.equal(e.open,false);console.log('ok odómetro')})(),
 (async()=>{const pg=await abrir(29856);await pg.evaluate(async()=>{const f=await foto();window.fetch=()=>new Promise(()=>{});window.__p=leerTicketCombustible({files:[f],value:''})});
  await pg.waitForTimeout(1500);assert.equal((await st(pg)).busy,'scan');await pg.click('#modal-combustible .modal-close');await pg.evaluate(()=>openFuelModal());let e=await st(pg);assert.ok(e.open);assert.equal(e.busy,'');
  await pg.evaluate(async()=>{const f=await foto();window.__p=leerTicketCombustible({files:[f],value:''})});await pg.waitForTimeout(16500);e=await st(pg);assert.equal(e.busy,'');assert.match(e.estado,/a mano/);assert.equal(e.fecha,'');await cap(pg,'4-lectura-cortada');console.log('ok corte a los 15 s')})(),
 (async()=>{const pg=await abrir(29856);await pg.evaluate(async()=>{await leer({litros:'57,16',fecha:_fuelHoy()});llenar({precio:'155.409,88'});await guardarCombustible()});assert.match((await st(pg)).err,/total del ticket/);await cap(pg,'5-precio-imposible');console.log('ok precio')})(),
 (async()=>{const pg=await abrir(29856);await pg.evaluate(async()=>{
   _db.from=()=>{const q={select:()=>q,eq:()=>q,limit:async()=>({data:__reg.length?[{fuel_id:1,ticket_path:null}]:[]})};return q};
   window.__caida=true;AuxFuelTickets.attach=async()=>{window.__att=(window.__att||0)+1;if(__caida)throw new Error('Failed to fetch')};
   await leer({litros:'57,16',fecha:_fuelHoy()});llenar({});await guardarCombustible()});
  await cap(pg,'6-poca-senal');await pg.waitForTimeout(1200);let e=await st(pg);assert.equal(e.open,false);
  let ops=await pg.evaluate(()=>obPendientes());assert.equal(ops.length,1);assert.equal(ops[0].estado,'pendiente','sigue pendiente, no en error');assert.ok(ops[0].intentos>=1);
  await pg.evaluate(async()=>{__caida=false;await obSync()});ops=await pg.evaluate(()=>obPendientes());assert.equal(ops.length,0);assert.equal((await st(pg)).reg,1,'no duplica la carga');console.log('ok cola')})(),
 // Sin jornada abierta: el ticket viejo se carga igual y va a la jornada de su fecha.
 (async()=>{const pg=await abrir(31391,'2026-12-31T15:00:00Z');await pg.click('#modal-combustible .modal-close');
  await pg.evaluate(async()=>{_truckActual=null;_jornadasAbiertasCache=[];PERFIL_USUARIO={roles:{name:'chofer'}};window.cargarUltimoCamion=async()=>({truck_id:2,plate:'HSF392',current_km:31391});
   window.cargarJornadasKm=async()=>[{log_id:6,truck_id:2,log_date:'2026-12-28',km_inicio:30590,km_final:31391,status:'closed'},{log_id:5,truck_id:2,log_date:'2026-12-26',km_inicio:30124,km_final:30590,status:'closed'}];openFuelModal()});
  await pg.waitForFunction(()=>st().open);await pg.evaluate(()=>leer({tipo:'edenred_shell',app_pago:'Shell Flota',litros:'57,587',precio_por_litro:'2.719',total:'156.579,05',km:'807.713',fecha:'2026-12-26'}));
  assert.equal(await pg.inputValue('#cb-km'),'30.590');assert.equal(await paso(pg),'resumen');await cap(pg,'9-ticket-de-otro-dia');await pg.click('#btn-guardar-combustible');await pg.waitForTimeout(300);
  const r=await pg.evaluate(()=>__reg);assert.equal(r.length,1);assert.equal(r[0].log_id,5);assert.equal(r[0].km_at_load,30590);await cap(pg,'9b-guardada');console.log('ok ticket de otro día sin jornada abierta')})(),
 // Android cierra la página con la cámara abierta: al volver la app arranca de cero y retoma la carga.
 (async()=>{const pg=await abrir(29856);
  const sesion=()=>pg.evaluate(()=>{USUARIO_ACTUAL={id:'u1'};PERFIL_USUARIO={roles:{name:'chofer'}}});
  const reiniciar=async()=>{await pg.reload();await pg.waitForTimeout(900);await pg.addStyleTag({content:'#pantalla-login{display:none!important}'});
   assert.equal(await pg.evaluate(()=>document.getElementById('modal-combustible').classList.contains('open')),false,'el reinicio se lleva el formulario');
   await sesion();await pg.evaluate(async()=>{window.iniciarPresencia=()=>{};window._hidratarSesionChofer=async()=>{};window.cargarScreenCamion=()=>{_truckActual={truck_id:2,plate:'HSF392',current_km:29856}};await inicializarApp()});
   await pg.waitForTimeout(900);return pg.evaluate(()=>({open:document.getElementById('modal-combustible').classList.contains('open'),km:document.getElementById('cb-km').value,litros:document.getElementById('cb-litros').value,pago:selectedPayMethod,app:selectedApp,clave:_fuelCreatedAtDevice,kb:window._fuelTicketFile?.size||0,msg:document.getElementById('cb-scan-status').textContent}))};
  await sesion();const clave=await pg.evaluate(()=>_fuelCreatedAtDevice);
  await pg.mouse.click(195,10);assert.ok(await pg.evaluate(()=>document.getElementById('modal-combustible').classList.contains('open')),'un toque afuera no lo cierra');
  await pg.evaluate(()=>{const k=document.getElementById('cb-km');k.value='29.900';k.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('cb-app').click();document.querySelector('#cb-app-select .app-btn2:nth-child(2)').click()});
  await pg.evaluate(()=>{AuxCamara.disponible=()=>false});let [fc]=await Promise.all([pg.waitForEvent('filechooser'),pg.click('#cb-scan-btn')]);assert.ok(fc,'sin cámara en la app se abre la del teléfono');
  let r=await reiniciar();assert.ok(r.open);assert.equal(r.km.replace('.',''),'29900');assert.equal(r.pago,'app');assert.equal(r.app,'YPF Ruta');assert.equal(r.clave,clave,'misma clave: no duplica');assert.equal(r.kb,0);assert.match(r.msg,/galería/);await cap(pg,'7-retomada-sin-foto');
  await pg.evaluate(async()=>{const c=document.createElement('canvas');c.width=c.height=1000;c.getContext('2d').fillRect(0,0,500,500);const bl=await new Promise(f=>c.toBlob(f,'image/jpeg'));window.obtenerAccessToken=async()=>'x';window.fetch=async()=>({ok:true,json:async()=>({success:true,litros:'57,16',precio_por_litro:'2.719',fecha:_fuelHoy()})});await leerTicketCombustible({files:[new File([bl],'t.jpg',{type:'image/jpeg'})],value:''})});
  await pg.waitForTimeout(300);r=await reiniciar();assert.ok(r.open);assert.equal(r.litros,'57,16');assert.ok(r.kb>0,'la foto también vuelve');assert.match(r.msg,/recuperamos la foto/);await cap(pg,'8-retomada-con-foto');
  await pg.click('#modal-combustible .modal-close');r=await reiniciar();assert.equal(r.open,false,'cerrada con la X no vuelve');
  await pg.evaluate(async()=>{_truckActual={truck_id:2,plate:'HSF392',current_km:29856};window.registrarCombustible=async()=>({ok:true,data:{fuel_id:1}});AuxFuelTickets.attach=async()=>{};openFuelModal();window._fuelTicketFile=new File(['x'],'t.jpg',{type:'image/jpeg'});for(const [k,v] of Object.entries({litros:'57,16',precio:'2.719',km:'29.900'}))document.getElementById('cb-'+k).value=v;selectPayBtn('cb','efectivo');calcCombTotal()});
  await pg.click('#btn-guardar-combustible');await pg.waitForTimeout(500);r=await reiniciar();assert.equal(r.open,false,'guardada no vuelve');console.log('ok reinicio con la cámara')})(),
]);
await b.close();srv.close();console.log('PASS fuel-ticket-fallas')})().catch(e=>{console.error(e);process.exit(1)});
