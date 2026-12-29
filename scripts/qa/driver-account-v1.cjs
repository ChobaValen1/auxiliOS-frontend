// Recorre Mi cuenta del chofer (credencial, camión, notificaciones, pantalla, contraseña y salida) con un chofer inventado.
// Uso: node scripts/qa/driver-account-v1.cjs [carpeta-capturas]
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.cwd(),out=process.argv[2]||require('node:os').tmpdir()+'/auxilios-cuenta-chofer';fs.mkdirSync(out,{recursive:true});
const T={'.css':'text/css','.js':'text/javascript','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const SUPA=`window.supabase={createClient:()=>{const q=new Proxy(function(){},{get:(_,k)=>k==='then'?r=>r({data:[],error:null}):()=>q});
return{from:()=>q,rpc:async()=>({data:[],error:null}),channel:()=>q,removeChannel(){},storage:{from:()=>q},auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}}),updateUser:async d=>{(window.__claves=window.__claves||[]).push(d);return{error:window.__error||null}},signOut:async()=>({})}}}};`;
const srv=http.createServer((q,r)=>{let p=new URL(q.url,'http://x').pathname;if(p==='/')p='/Index.html';const f=path.join(root,p);if(p==='/sw.js'||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end()}r.setHeader('content-type',T[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f))});
const PERFIL={user_id:'u1',full_name:'Martín Aguirre',legajo:'CH-014',dni:'30123456',phone:'11 5555-0142',email:'martin@ejemplo.com',license_number:'30123456',license_expiry:'2028-08-14',roles:{name:'chofer'}};
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const b=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});
const abrir=async({w=390,h=844,tema='dark',perfil={},jornada=false,quieto=false}={})=>{
 const cx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:2,hasTouch:w<700,reducedMotion:quieto?'reduce':'no-preference',timezoneId:'America/Argentina/Buenos_Aires'}),pg=await cx.newPage();pg.errs=[];pg.on('pageerror',e=>pg.errs.push(e.message));
 await pg.route('**/*',r=>{const u=r.request().url(),host=new URL(u).hostname;if(host==='127.0.0.1'||/^fonts\./.test(host))return r.continue();if(/supabase-js/.test(u))return r.fulfill({contentType:'text/javascript',body:SUPA});return r.abort()});
 await pg.addInitScript(t=>{try{if(!localStorage.getItem('auxilios.theme'))localStorage.setItem('auxilios.theme',t)}catch{}},tema);
 await pg.goto('http://127.0.0.1:'+srv.address().port+'/');await pg.waitForTimeout(900);
 await pg.addStyleTag({content:'#pantalla-login{display:none!important}'});
 await pg.evaluate(({p,j})=>{USUARIO_ACTUAL={id:'u1'};PERFIL_USUARIO=p;_camionActual={truck_id:2,plate:'HSF392'};_jornadasAbiertasCache=j?[{log_id:1}]:[];_jornadaActivaLocal=null;
  window.__camion=0;window.mostrarPantallaSeleccionCamion=()=>{__camion++};window.__salio=0;window.logoutUsuario=async()=>{__salio++};openSettingsHub()},{p:{...PERFIL,...perfil},j:jornada});
 return pg};
const cap=(pg,n)=>pg.screenshot({path:out+'/'+n+'.png'}),quietud=pg=>pg.waitForTimeout(1500),vista=pg=>pg.evaluate(()=>AuxCuentaChofer.vista());
const entra=async(pg,n)=>{const d=await pg.evaluate(()=>{const v=document.querySelector('.cta-vista');return[v.scrollHeight-v.clientHeight,v.scrollWidth-v.clientWidth]});assert.ok(d[0]<=0&&d[1]<=0,n+' entra sin desplazarse: '+d)};
{const pg=await abrir();await pg.waitForTimeout(260);await cap(pg,'0-entrando');await quietud(pg);await cap(pg,'1-inicio');await entra(pg,'inicio');
 assert.equal(await pg.textContent('.cta-frente h3'),'Martín Aguirre');assert.match(await pg.textContent('.cta-frente'),/30\.123\.456/);
 await pg.click('.cta-credencial');await quietud(pg);await cap(pg,'2-licencia');assert.equal(await pg.getAttribute('.cta-girar','aria-pressed'),'true');assert.match(await pg.textContent('.cta-dorso'),/14 de agosto de 2028/);
 await pg.click('.cta-girar');await quietud(pg);
 const c=await pg.locator('.cta-credencial').boundingBox();await pg.mouse.move(c.x+80,c.y+80);await pg.mouse.down();await pg.mouse.move(c.x+230,c.y+30,{steps:8});await pg.waitForTimeout(500);await cap(pg,'3-inclinada');await pg.mouse.up();assert.equal(await pg.getAttribute('.cta-girar','aria-pressed'),'false','arrastrar no la da vuelta');
 await pg.click('[data-ir="tema"]');await quietud(pg);await cap(pg,'4-pantalla');await entra(pg,'pantalla');
 await pg.click('[data-tema="light"]');await pg.waitForTimeout(210);await cap(pg,'5-cambiando-tema');await quietud(pg);await cap(pg,'6-pantalla-claro');assert.equal(await pg.evaluate(()=>document.documentElement.dataset.theme),'light');
 await pg.keyboard.press('ArrowLeft');await quietud(pg);assert.equal(await pg.evaluate(()=>AuxTheme.get()),'dark');
 await pg.keyboard.press('Escape');await quietud(pg);assert.equal(await vista(pg),'inicio');assert.equal(await pg.evaluate(()=>document.activeElement.dataset.ir),'tema','el foco vuelve a la fila');
 await pg.click('[data-camion]');assert.equal(await pg.evaluate(()=>__camion),1);assert.equal(await vista(pg),'');assert.deepEqual(pg.errs,[]);console.log('ok credencial, pantalla y camión')}
{const pg=await abrir();await pg.click('[data-ir="clave"]');await quietud(pg);await pg.fill('.cta-campo input','abc');await pg.keyboard.press('Enter');assert.match(await pg.textContent('#cta-error'),/al menos 6/);await pg.waitForTimeout(400);await cap(pg,'7-contrasena-corta');
 await pg.fill('.cta-campo input','camion77');await pg.click('.cta-vista [data-ver]');await pg.waitForTimeout(250);await cap(pg,'8-contrasena');await entra(pg,'contraseña');await pg.keyboard.press('Enter');await quietud(pg);assert.equal(await vista(pg),'repetir');
 await pg.fill('.cta-campo input','camion78');await pg.keyboard.press('Enter');assert.match(await pg.textContent('#cta-error'),/No coincide/);assert.equal(await pg.evaluate(()=>(window.__claves||[]).length),0);
 await pg.evaluate(()=>{__error={message:'Failed to fetch'}});await pg.fill('.cta-campo input','camion77');await pg.keyboard.press('Enter');await pg.waitForTimeout(200);assert.match(await pg.textContent('#cta-error'),/No hay señal/);
 await pg.evaluate(()=>{__error=null});await pg.keyboard.press('Enter');await pg.waitForTimeout(1900);assert.equal(await vista(pg),'lista');assert.deepEqual(await pg.evaluate(()=>__claves.at(-1)),{password:'camion77'});await cap(pg,'9-contrasena-lista');
 await pg.click('.cta-vista .cta-principal');await quietud(pg);await pg.evaluate(()=>{window.obCount=async()=>2});await pg.click('[data-salir]');await pg.waitForTimeout(700);await cap(pg,'10-cerrar-sesion');
 await pg.keyboard.press('Escape');await pg.waitForTimeout(400);assert.equal(await pg.locator('.cta-hojita').count(),0);assert.equal(await pg.evaluate(()=>__salio),0);await pg.click('[data-salir]');await pg.waitForTimeout(500);await pg.click('[data-salir-si]');assert.equal(await pg.evaluate(()=>__salio),1);
 assert.deepEqual(pg.errs,[]);console.log('ok contraseña y salida')}
{const en=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
 const pg=await abrir({jornada:true,perfil:{full_name:'Juan Ignacio Fernández Echeverría',license_expiry:en(12),license_number:null}});await quietud(pg);await cap(pg,'11-con-jornada-y-licencia');await entra(pg,'con jornada');
 assert.equal(await pg.locator('[data-camion]').count(),0);assert.match(await pg.textContent('.cta-fila.es-fija'),/HSF392.*Cerrá la jornada/);assert.match(await pg.textContent('.cta-licencia'),/vence en 1[123] días/);console.log('ok jornada abierta')}
const push=(pg,e)=>pg.evaluate(e=>{AuxAvisosPush.S.estado=e;document.querySelectorAll('[data-push-panel]').forEach(p=>{p.innerHTML='<p>'+e+'</p>'})},e);
{const pg=await abrir();await pg.evaluate(()=>{AuxCuentaChofer.cerrar();AuxAvisosPush.S.estado='prendido'});await pg.waitForTimeout(400);await pg.evaluate(()=>{window.__avisos=[];Object.defineProperty(navigator.serviceWorker,'ready',{value:Promise.resolve({showNotification:async(t,o)=>{__avisos.push([t,o.body])}})});openSettingsHub()});await quietud(pg);
 assert.match(await pg.textContent('[data-ir="avisos"]'),/Activadas, también con AuxiliOS cerrado/);await pg.click('[data-ir="avisos"]');await quietud(pg);await entra(pg,'notificaciones');await cap(pg,'15-notificaciones');
 assert.equal(await pg.locator('.cta-ondas i.on').count(),4);await pg.evaluate(()=>{window.__notas=0;const o=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(...a){__notas++;return o.apply(this,a)}});
 await pg.click('.cta-campana');await pg.waitForTimeout(230);await cap(pg,'16-campana-sonando');assert.ok(await pg.evaluate(()=>__notas)>0,'la campana suena');
 await pg.focus('[data-snd="volumen"]');await pg.keyboard.press('Home');await pg.waitForTimeout(300);assert.equal(await pg.locator('.cta-ondas i.on').count(),1);assert.equal(await pg.evaluate(()=>AuxSonidos.leer().volumen),5);await pg.keyboard.press('End');await pg.waitForTimeout(300);assert.equal(await pg.locator('.cta-ondas i.on').count(),5);assert.equal(await pg.textContent('.cta-volumen output'),'100%');
 await pg.click('.cta-llave');await pg.waitForTimeout(500);await cap(pg,'17-campana-apagada');assert.equal(await pg.evaluate(()=>AuxSonidos.leer().activo),false);assert.ok(await pg.locator('[data-snd="volumen"]').isDisabled());await pg.click('.cta-llave');
 await pg.click('[data-push-probar]');await pg.waitForTimeout(200);assert.match((await pg.evaluate(()=>__avisos))[0].join(' '),/Te asignaron un servicio.*prueba/);
 await push(pg,'sin-servicio');await pg.waitForTimeout(100);assert.equal(await pg.locator('.cta-push button').count(),0);await cap(pg,'18-sin-servicio');
 await push(pg,'apagado');await pg.waitForTimeout(100);await cap(pg,'19-sin-activar');await entra(pg,'sin activar');
 await pg.evaluate(()=>{AuxAvisosPush.S.clave='x';Object.defineProperty(Notification,'permission',{value:'default',configurable:true})});await pg.click('[data-push-activar]');await pg.waitForTimeout(900);assert.equal(await pg.locator('.axp').count(),1,'activar abre el pedido de permiso');await cap(pg,'20-pedir-permiso');
 await pg.keyboard.press('Escape');assert.equal(await vista(pg),'avisos');assert.deepEqual(pg.errs,[]);console.log('ok notificaciones')}
for(const [n,o] of [['21-notificaciones-claro',{tema:'light'}],['22-notificaciones-chico',{w:360,h:640}],['23-notificaciones-computadora',{w:1280,h:860}],['24-sin-movimiento',{quieto:true}]]){const pg=await abrir(o);await pg.evaluate(()=>{AuxAvisosPush.S.estado='prendido'});await pg.click('[data-ir="avisos"]');await quietud(pg);await pg.click('.cta-campana');await cap(pg,n);if(o.w!==360)await entra(pg,n);assert.deepEqual(pg.errs,[])}
for(const [n,o] of [['12-claro',{tema:'light'}],['13-celular-chico',{w:360,h:640}],['14-computadora',{w:1280,h:860}]]){const pg=await abrir(o);await quietud(pg);await cap(pg,n);if(o.w!==360)await entra(pg,n)}
{const pg=await abrir({quieto:true});assert.equal(await pg.evaluate(()=>document.querySelector('.cta-credencial').style.getPropertyValue('--gy')),'0.00deg');await pg.click('[data-ir="tema"]');assert.equal(await pg.locator('.cta-saliente').count(),0);console.log('ok sin movimiento')}
await b.close();srv.close();console.log('PASS driver-account-v1')})().catch(e=>{console.error(e);process.exit(1)});
