// Foto del odómetro en la evidencia del remito, con la cámara simulada de Chromium.
// Uso: node scripts/qa/remito-odometro-v1.cjs [carpeta-capturas]
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.cwd(),out=process.argv[2]||require('node:os').tmpdir()+'/auxilios-remito-odometro';fs.mkdirSync(out,{recursive:true});
const T={'.css':'text/css','.js':'text/javascript','.html':'text/html','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{let p=new URL(q.url,'http://x').pathname;if(p==='/')p='/Index.html';const f=path.join(root,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.statusCode=404;return r.end()}r.setHeader('Content-Type',T[path.extname(f)]||'');r.end(fs.readFileSync(f))});
const SUPA=`window.supabase={createClient:()=>{const q=new Proxy(function(){},{get:(_,k)=>k==='then'?r=>r({data:[],error:null}):()=>q});
return{from:()=>q,rpc:async()=>({data:[],error:null}),channel:()=>q,removeChannel(){},storage:{from:()=>q},auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}}),getUser:async()=>({data:{user:null}}),signOut:async()=>({})}}}};`;
(async()=>{await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+srv.address().port;
const b=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',...(process.env.CAMARA?['--use-file-for-fake-video-capture='+process.env.CAMARA]:[])]});
const abrir=async(w,h,rol='chofer')=>{const cx=await b.newContext({viewport:{width:w,height:h},permissions:['camera']}),pg=await cx.newPage();
 await pg.route('**/*',r=>{const u=r.request().url();if(new URL(u).hostname==='127.0.0.1')return r.continue();return/supabase-js/.test(u)?r.fulfill({contentType:'text/javascript',body:SUPA}):r.abort()});
 await pg.goto(base+'/');await pg.waitForTimeout(900);await pg.addStyleTag({content:'#pantalla-login{display:none!important}.main{display:flex!important}'});
 await pg.evaluate(rol=>{USUARIO_ACTUAL={id:'u1'};PERFIL_USUARIO={roles:{name:rol}};document.querySelectorAll('.screen').forEach(e=>e.classList.toggle('active',e.id==='screen-remitos'));
  document.querySelectorAll('#screen-remitos > div').forEach(e=>e.style.display=e.id==='remitos-nuevo'?'block':'none');document.querySelectorAll('.rem-step-panel').forEach(p=>p.classList.toggle('active',p.dataset.remitoEvidenceStep==='1'))},rol);return pg};
const elegir=async(pg,n)=>{await pg.click('#rem-add-evidence');await pg.click(`#rem-evidence-sheet [data-evidence="${n}"]`)};
const sacar=async pg=>{await pg.waitForFunction(()=>document.querySelector('.tcam-foto')&&!document.querySelector('.tcam-foto').disabled,null,{timeout:8000});await pg.click('.tcam-foto');await pg.click('[data-t="usar"]')};
const mini='#rem-evidence-list [data-evidence-thumb="1"]';
await Promise.all([
 ...[[390,844],[360,740]].map(async([w,h])=>{const pg=await abrir(w,h);await elegir(pg,1);await pg.waitForSelector('.tcam[data-lista]');await pg.waitForTimeout(700);
  assert.equal(await pg.textContent('.tcam-top strong'),'Odómetro del vehículo');assert.equal(await pg.isVisible('#rem-evidence-sheet'),false);await pg.screenshot({path:`${out}/camara-${w}.png`});
  await sacar(pg);await pg.waitForSelector('.lf-vuelo');await pg.waitForTimeout(900);await pg.screenshot({path:`${out}/lista-${w}.png`});
  const r=await pg.evaluate(mini=>{const i=document.querySelector(mini),q=i.getBoundingClientRect(),f=document.querySelectorAll('#foto-grid input[type="file"]')[1].files;return{ancho:q.width,natural:i.naturalWidth>0,dentro:q.left>=0&&q.right<=innerWidth,sx:document.documentElement.scrollWidth<=innerWidth,n:f.length,tipo:f[0].type,nombre:f[0].name,vuelo:document.querySelectorAll('.lf-vuelo').length,fila:document.querySelector('#rem-evidence-list article').textContent}},mini);
  assert.deepEqual(r,{ancho:76,natural:true,dentro:true,sx:true,n:1,tipo:'image/jpeg',nombre:'odometro.jpg',vuelo:0,fila:'OdómetroFoto lista×'});
  // Volver a sacarla la reemplaza; la X la quita; cerrar la cámara no toca nada.
  await elegir(pg,1);await sacar(pg);await pg.waitForTimeout(700);assert.equal(await pg.locator('#rem-evidence-list article').count(),1);
  await elegir(pg,1);await pg.waitForSelector('.tcam[data-lista]');await pg.click('[data-t="cerrar"]');await pg.waitForTimeout(200);assert.equal(await pg.locator('#rem-evidence-list article').count(),1);
  await pg.click('[data-remove-evidence="1"]');await pg.waitForSelector('.rmv-evidence-empty');console.log('ok',w)}),
 // Sin permiso: quedan la cámara del teléfono y la galería.
 (async()=>{const pg=await abrir(390,844);await pg.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('no','NotAllowedError')}});
  for(const [t,cap] of [['telefono','environment'],['galeria',null]]){await elegir(pg,1);const [fc]=await Promise.all([pg.waitForEvent('filechooser'),pg.click(`.tcam-otras [data-t="${t}"]`)]);assert.equal(await fc.element().getAttribute('capture'),cap);
   if(!cap){await fc.setFiles({name:'tablero.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')});await pg.waitForSelector(mini)}}console.log('ok sin permiso')})(),
 // Las demás fotos, y el odómetro fuera de la app de los choferes, siguen con el selector de siempre.
 (async()=>{for(const [rol,n] of [['chofer',0],['administracion',1]]){const pg=await abrir(390,844,rol);await Promise.all([pg.waitForEvent('filechooser'),elegir(pg,n)]);assert.equal(await pg.locator('.tcam').count(),0)}console.log('ok selector')})(),
]);
await b.close();srv.close();console.log('PASS remito-odometro-v1')})().catch(e=>{console.error(e);process.exit(1)});
