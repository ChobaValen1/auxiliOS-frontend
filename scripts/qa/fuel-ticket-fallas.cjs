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
await Promise.all([
 (async()=>{const pg=await abrir(29856,'2026-12-18T01:30:00Z');assert.equal((await st(pg)).fecha,'2026-12-17');await cap(pg,'1-formulario');console.log('ok fecha argentina')})(),
 (async()=>{const pg=await abrir(29856);await pg.evaluate(()=>leer({litros:'57,16',precio_por_litro:'2.719',total:'155.418,04',km:'806.936',fecha:_fuelHoy(),estacion:'SHELL'}));
  assert.equal(await pg.inputValue('#cb-km'),'');await pg.fill('#cb-km','806936');await pg.click('#cb-efectivo');await pg.click('#btn-guardar-combustible');await pg.waitForTimeout(4000);
  let e=await st(pg);assert.match(e.err,/mismo odómetro/);assert.equal(e.reg,0);assert.ok(e.kb<2000);await cap(pg,'2-odometro-de-otra-escala');
  await pg.fill('#cb-km','29000');assert.equal((await st(pg)).err,'');await pg.click('#btn-guardar-combustible');await pg.waitForTimeout(3500);await cap(pg,'3-confirmar-km');
  await pg.click('#cb-km-confirmar');await pg.waitForTimeout(300);e=await st(pg);assert.equal(e.reg,1);assert.equal(e.open,false);console.log('ok odómetro')})(),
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
]);
await b.close();srv.close();console.log('PASS fuel-ticket-fallas')})().catch(e=>{console.error(e);process.exit(1)});
