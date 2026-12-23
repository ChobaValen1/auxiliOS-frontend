// Foto del odómetro al iniciar y finalizar la jornada, con la cámara simulada de Chromium y la app reiniciada.
// Uso: node scripts/qa/jornada-foto-v1.cjs [carpeta-capturas]
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.cwd(),out=process.argv[2]||require('node:os').tmpdir()+'/auxilios-jornada-foto';fs.mkdirSync(out,{recursive:true});
const T={'.css':'text/css','.js':'text/javascript','.html':'text/html','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{let p=new URL(q.url,'http://x').pathname;if(p==='/')p='/Index.html';const f=path.join(root,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end()}r.setHeader('Content-Type',T[path.extname(f)]||'');r.end(fs.readFileSync(f))});
const SUPA=`window.supabase={createClient:()=>{const q=new Proxy(function(){},{get:(_,k)=>k==='then'?r=>r({data:[],error:null}):()=>q});
return{from:()=>q,rpc:async()=>({data:[],error:null}),channel:()=>q,removeChannel(){},storage:{from:()=>q},auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}}),getUser:async()=>({data:{user:null}}),signOut:async()=>({})}}}};`;
const F={inicio:{modal:'modal-nueva-jornada',pre:'nj',km:'nj-km-inicio'},cierre:{modal:'modal-cerrar-jornada',pre:'cj',km:'cj-km-final'}};
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port;
const b=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const preparar=pg=>pg.evaluate(()=>{
 USUARIO_ACTUAL={id:'u1'};PERFIL_USUARIO={roles:{name:'chofer'}};
 const camion={truck_id:2,plate:'HSF392',brand:'Iveco',model:'Tector',current_km:29856,has_open_journey:false};
 window.jornada={log_id:9,truck_id:2,km_inicio:29856,horas_inicio:null,log_date:'2026-12-23',trucks:camion};
 window.__guardado=[];window.iniciarPresencia=()=>{};window._finalizarInicializacion=async()=>{};window.cargarDisponibilidadCamiones=async()=>[camion];window._cargarHorasInicioCierre=async()=>{};
 window.subirFotoOdometro=async()=>'https://x.test/odometro.jpg';window.llamarIA_Real=async()=>({success:true,km_extraido:29990});
 window._detectarDesvioGrillaChofer=async()=>null;window._serviciosPendientesCierreJornada=async()=>[];window.actualizarPantallaJornadas=async()=>{};window.abrirRendicion=async()=>{};window._refrescarPlanesCamion=async()=>{};
 window.iniciarJornada=async d=>{__guardado.push(d);return{success:true}};window.cerrarJornada=async(id,d)=>{__guardado.push(d);return true}});
const arrancar=async pg=>{await pg.waitForTimeout(900);await pg.addStyleTag({content:'#pantalla-login{display:none!important}'});await preparar(pg)};
const abrir=async(ctx,{w=390,h=844}={})=>{const cx=await b.newContext({viewport:{width:w,height:h},permissions:['camera']}),pg=await cx.newPage();
 await pg.route('**/*',r=>{const u=r.request().url();if(new URL(u).hostname==='127.0.0.1')return r.continue();return/supabase-js/.test(u)?r.fulfill({contentType:'text/javascript',body:SUPA}):r.abort()});await pg.goto(base+'/');await arrancar(pg);
 await pg.evaluate(async ctx=>{goTo('registro');if(ctx==='inicio'){_camionActual=jornada.trucks;await abrirModalNuevaJornada()}else abrirModalCerrarJornada(jornada)},ctx);return pg};
const reiniciar=async(pg,ctx,antes)=>{await pg.reload();await arrancar(pg);assert.equal(await abierto(pg,ctx),false);if(antes)await pg.evaluate(antes);
 await pg.evaluate(async ctx=>{window._hidratarSesionChofer=async()=>{if(ctx==='inicio')await mostrarPantallaSeleccionCamion();else _jornadaActivaLocal={log_id:9}};await inicializarApp()},ctx);await pg.waitForTimeout(800)};
const abierto=(pg,ctx)=>pg.evaluate(id=>document.getElementById(id).classList.contains('open'),F[ctx].modal);
const lista=pg=>pg.waitForFunction(()=>document.querySelector('.tcam-foto')&&!document.querySelector('.tcam-foto').disabled,null,{timeout:8000});
const sacar=async pg=>{await lista(pg);await pg.click('.tcam-foto');await pg.click('[data-t="usar"]')};
const caja=ctx=>`#${F[ctx].pre}-foto-box`,confirmar=ctx=>ctx==='inicio'?'#btn-confirmar-inicio':'#btn-confirmar-cierre';
const cabe=async(pg,ctx,w,h)=>{const r=await pg.evaluate(id=>{const m=document.querySelector('#'+id+' .modal-box').getBoundingClientRect();return{l:m.left,r:m.right,b:m.bottom,sx:document.documentElement.scrollWidth}},F[ctx].modal);assert.ok(r.l>=0&&r.r<=w&&r.b<=h+1&&r.sx<=w,JSON.stringify(r))};
await Promise.all(['inicio','cierre'].flatMap(ctx=>{const {pre,km}=F[ctx];return[
 ...[[390,844],[360,740]].map(async([w,h])=>{const pg=await abrir(ctx,{w,h});await pg.mouse.click(w/2,4);assert.ok(await abierto(pg,ctx),'un toque afuera no lo cierra');
  await pg.click(caja(ctx));await lista(pg);await pg.waitForTimeout(700);assert.match(await pg.textContent('.tcam-top strong'),ctx==='inicio'?/inicial/:/final/);await pg.screenshot({path:`${out}/${ctx}-camara-${w}.png`});
  await sacar(pg);await pg.waitForFunction(id=>document.getElementById(id).value==='29990',km);await pg.waitForTimeout(1900);await cabe(pg,ctx,w,h);
  const odo=await pg.evaluate(({pre,km})=>{const r=document.querySelector(`#${pre}-km-result .lf-odo`).getBoundingClientRect(),c=document.getElementById(km).closest('.modal-body').getBoundingClientRect();
   const cifras=[...document.querySelectorAll(`#${pre}-km-result .lf-tambor`)].map(t=>{const m=t.getBoundingClientRect(),y=m.top+m.height/2;return[...t.querySelectorAll('i')].find(i=>{const q=i.getBoundingClientRect();return q.top<=y&&q.bottom>y})?.textContent}).join('');
   return{cifras,visto:r.top>=c.top&&r.bottom<=c.bottom&&r.left>=c.left&&r.right<=c.right,vuelo:document.querySelectorAll('.lf-vuelo').length,estado:document.querySelector(`#${pre}-foto-status`).textContent}},{pre,km});
  assert.deepEqual(odo,{cifras:'029990',visto:true,vuelo:0,estado:'Foto guardada'});await pg.screenshot({path:`${out}/${ctx}-leido-${w}.png`});
  await pg.waitForTimeout(200);await reiniciar(pg,ctx);assert.ok(await abierto(pg,ctx),'vuelve a abrirse');assert.equal(await pg.inputValue('#'+km),'29990');assert.match(await pg.textContent(`#${pre}-foto-hint`),/recuperamos/);await cabe(pg,ctx,w,h);await pg.screenshot({path:`${out}/${ctx}-recuperado-${w}.png`});
  await pg.click(confirmar(ctx));await pg.waitForFunction(()=>__guardado.length===1);const g=await pg.evaluate(()=>__guardado[0]);
  assert.equal(g.kmInicioOrigen||g.kmFinalOrigen,'ia');assert.match(g.fotoKmInicio||g.fotoKmFinal,/^https/);await pg.waitForTimeout(300);assert.equal(await abierto(pg,ctx),false);
  await reiniciar(pg,ctx);assert.equal(await abierto(pg,ctx),false,'guardada no vuelve');console.log('ok',ctx,w)}),
 // La app se cierra mientras lee: vuelve y lee la foto guardada.
 (async()=>{const pg=await abrir(ctx);await pg.evaluate(()=>{window.subirFotoOdometro=()=>new Promise(()=>{})});await pg.click(caja(ctx));await sacar(pg);await pg.waitForTimeout(500);
  await reiniciar(pg,ctx);await pg.waitForFunction(id=>document.getElementById(id).value==='29990',km);
  await pg.click(`#${F[ctx].modal} .modal-close`);await reiniciar(pg,ctx);assert.equal(await abierto(pg,ctx),false,'con la X no vuelve');console.log('ok',ctx,'cortado mientras leía')})(),
 // Sin permiso: cámara del teléfono, y el teléfono cierra la app. Después, sin poder subir la foto.
 (async()=>{const pg=await abrir(ctx);await pg.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('no','NotAllowedError')}});await pg.click(caja(ctx));await pg.waitForSelector('[data-t="telefono"]:visible');
  let [fc]=await Promise.all([pg.waitForEvent('filechooser'),pg.click('[data-t="telefono"]')]);assert.equal(await fc.element().getAttribute('id'),pre+'-foto-km');assert.equal(await fc.element().getAttribute('capture'),'environment');
  await reiniciar(pg,ctx);assert.ok(await abierto(pg,ctx));assert.match(await pg.textContent(`#${pre}-foto-hint`),/no llegó/);await pg.screenshot({path:`${out}/${ctx}-sin-foto.png`});
  await pg.evaluate(()=>{let n=0;window.subirFotoOdometro=async f=>{if(!n++)throw new Error('sin red');window.__subida=f.name;return'https://x.test/tarde.jpg'}});
  await pg.click(caja(ctx));await sacar(pg);await pg.waitForSelector('#'+km+':visible');await pg.fill('#'+km,'29995');await pg.click(confirmar(ctx));await pg.waitForFunction(()=>__guardado.length===1);
  if(ctx==='inicio')assert.deepEqual(await pg.evaluate(()=>[__subida,__guardado[0].fotoKmInicio,__guardado[0].kmInicioOrigen]),['odometro.jpg','https://x.test/tarde.jpg','manual_ia_fallo']);
  else assert.equal(await pg.evaluate(()=>__guardado[0].fotoKmFinal instanceof File),true);console.log('ok',ctx,'sin permiso y sin red')})(),
]}));
await b.close();srv.close();console.log('PASS jornada-foto-v1')})().catch(e=>{console.error(e);process.exit(1)});
