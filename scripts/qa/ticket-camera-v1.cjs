// Cámara del ticket en 390×844 y 360×740 con la cámara simulada de Chromium.
// Uso: node scripts/qa/ticket-camera-v1.cjs [carpeta-capturas]
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.cwd(),out=process.argv[2]||require('node:os').tmpdir()+'/auxilios-ticket-camera';fs.mkdirSync(out,{recursive:true});
const T={'.css':'text/css','.js':'text/javascript','.html':'text/html','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{let p=new URL(q.url,'http://x').pathname;if(p==='/')p='/Index.html';const f=path.join(root,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end()}r.setHeader('Content-Type',T[path.extname(f)]||'');r.end(fs.readFileSync(f))});
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port;
const b=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const abrir=async({w=390,h=844,antes}={})=>{const cx=await b.newContext({viewport:{width:w,height:h},permissions:['camera']}),pg=await cx.newPage();
 await pg.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await pg.goto(base+'/');await pg.waitForTimeout(800);await pg.addStyleTag({content:'#pantalla-login{display:none!important}'});
 await pg.evaluate(()=>{_truckActual={truck_id:2,plate:'HSF392',current_km:29856};window.obtenerAccessToken=async()=>'x';window.__pistas=[];
  const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async c=>{const s=await g(c);__pistas.push(...s.getTracks());return s};
  const f=window.fetch;window.fetch=async(u,o)=>String(u).includes('procesar-ticket')?{ok:true,json:async()=>({success:true,litros:'57,16',precio_por_litro:'2.719',fecha:_fuelHoy()})}:f(u,o)});
 if(antes)await pg.evaluate(antes);
 await pg.evaluate(()=>openFuelModal());await pg.click('#cb-scan-btn');return pg};
const lista=pg=>pg.waitForFunction(()=>document.querySelector('.tcam-foto')&&!document.querySelector('.tcam-foto').disabled,null,{timeout:8000});
const vivas=pg=>pg.evaluate(()=>__pistas.filter(t=>t.readyState==='live').length);
const formulario=pg=>pg.evaluate(()=>document.getElementById('modal-combustible').classList.contains('open'));
await Promise.all([
 ...[[390,844],[360,740]].map(async([w,h])=>{const pg=await abrir({w,h});await lista(pg);await pg.waitForTimeout(1000);await pg.screenshot({path:`${out}/camara-${w}.png`});
  await pg.click('.tcam-foto');await pg.waitForSelector('[data-t="usar"]:visible');assert.equal(await vivas(pg),0,'se apaga al sacar');await pg.screenshot({path:`${out}/revisar-${w}.png`});
  for(const x of await pg.$$eval('.tcam button',els=>els.filter(e=>e.offsetParent).map(e=>{const r=e.getBoundingClientRect();return{b:r.bottom,r:r.right,l:r.left,h:r.height}})))assert.ok(x.b<=h&&x.r<=w&&x.l>=0&&x.h>=44,JSON.stringify(x));
  await pg.click('[data-t="repetir"]');await lista(pg);await pg.click('.tcam-foto');await pg.click('[data-t="usar"]');
  await pg.waitForFunction(()=>document.getElementById('cb-litros').value==='57,16');assert.ok(await formulario(pg));
  const r=await pg.evaluate(()=>({n:document.querySelectorAll('.tcam').length,kb:window._fuelTicketFile.size,tipo:window._fuelTicketFile.type,estado:history.state?.tcam||false}));
  assert.equal(r.n,0);assert.ok(r.kb>1000);assert.equal(r.tipo,'image/jpeg');assert.equal(r.estado,false,'no deja una entrada en el historial');assert.equal(await vivas(pg),0);console.log('ok sacar, repetir y usar',w)}),
 (async()=>{const pg=await abrir();await lista(pg);await pg.goBack();await pg.waitForTimeout(300);assert.equal(await pg.locator('.tcam').count(),0);assert.ok(await formulario(pg),'Atrás vuelve al formulario');assert.equal(await vivas(pg),0);
  await pg.click('#cb-scan-btn');await lista(pg);await pg.keyboard.press('Escape');await pg.waitForTimeout(300);assert.equal(await pg.locator('.tcam').count(),0);assert.ok(await formulario(pg));
  await pg.click('#cb-scan-btn');await lista(pg);await pg.click('.tcam-x');await pg.waitForTimeout(300);assert.ok(await formulario(pg));assert.equal(await vivas(pg),0);console.log('ok Atrás, Escape y X')})(),
 (async()=>{const pg=await abrir();await lista(pg);const ver=v=>pg.evaluate(v=>{Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))},v);
  await ver(true);assert.equal(await vivas(pg),0,'se apaga al salir');await ver(false);await lista(pg);assert.equal(await vivas(pg),1);console.log('ok salir y volver')})(),
 (async()=>{const pg=await abrir({antes:()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('no','NotAllowedError')}}});await pg.waitForSelector('[data-t="telefono"]:visible');assert.match(await pg.textContent('.tcam-guia'),/permiso/);const g=await pg.locator('.tcam-guia').boundingBox();assert.ok(g.x>=0&&g.x+g.width<=390,'el aviso entra en la pantalla');await pg.screenshot({path:out+'/sin-permiso.png'});
  let [fc]=await Promise.all([pg.waitForEvent('filechooser'),pg.click('[data-t="telefono"]')]);assert.equal(await fc.element().getAttribute('id'),'cb-ticket-input');assert.equal(await pg.locator('.tcam').count(),0);await pg.waitForTimeout(200);
  await pg.click('#cb-scan-btn');await pg.waitForSelector('[data-t="telefono"]:visible');[fc]=await Promise.all([pg.waitForEvent('filechooser'),pg.click('.tcam-otras [data-t="galeria"]')]);assert.equal(await fc.element().getAttribute('id'),'cb-ticket-galeria');console.log('ok sin permiso')})(),
 (async()=>{const pg=await abrir({antes:()=>{const g=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=c=>new Promise(r=>setTimeout(()=>r(g(c)),13000))}});await pg.waitForSelector('[data-t="telefono"]:visible',{timeout:13000});await pg.waitForTimeout(2500);assert.equal(await vivas(pg),0,'la que llega tarde se apaga');console.log('ok sin respuesta')})(),
]);
await b.close();srv.close();console.log('PASS ticket-camera-v1')})().catch(e=>{console.error(e);process.exit(1)});
