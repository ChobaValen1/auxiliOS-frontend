const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const leer=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const cargar=(f,extra={})=>{const c={console,...extra};vm.runInNewContext(leer(f),c);return c};
const plano=x=>JSON.parse(JSON.stringify(x));
const {AuxRemitoTercerizado:R}=cargar('remito-tercerizado-v1.js');
const T=cargar('remito-tercerizado-operador-v1.js',{location:{origin:'https://app'}}).AuxRemitoTercero;
const envio=import('../supabase/functions/remito-tercerizado/envio.mjs');

test('la patente se muestra separada según el formato',()=>{
  assert.equal(R.patente('ab123cd'),'AB 123 CD');assert.equal(R.patente('ABC 123'),'ABC 123');assert.equal(R.patente('a123bcd'),'A 123 BCD');assert.equal(R.patente(' XX-1 '),'XX-1');
});
test('cada paso pide sólo lo suyo y el envío pide todo',()=>{
  const d={cliente:'Ana',documento:'',presente:true,servicio:true,sin_danos:true,foto:null,firmada:false},campo=(x,n)=>plano(R.falta({...d,...x},n))?.campo??null;
  assert.equal(campo({cliente:' '},1),'cliente');assert.equal(campo({documento:'123'},1),'documento');assert.equal(campo({},1),null);assert.equal(campo({},2),'foto');
  const f={foto:{},documento:'30111222'};
  assert.equal(campo({...f,documento:''},3),'documento');assert.equal(campo(f,3),'firma');assert.equal(campo({...f,servicio:false},3),'servicio');assert.equal(campo({...f,sin_danos:false},3),'sin_danos');
  assert.equal(campo({...f,firmada:true},3),null);assert.equal(campo({...f,documento:'',presente:false,firmada:true},3),null);
});
test('la página es pública: ruta propia, sin indexar, sin sesión y fuera de la caché de la app',()=>{
  const v=JSON.parse(leer('vercel.json')).rewrites.map(r=>r.source);assert.ok(v.indexOf('/t/:token')>=0&&v.indexOf('/t/:token')<v.indexOf('/(.*)'));
  const h=leer('remito-tercerizado.html');assert.match(h,/noindex/);assert.match(h,/no-referrer/);assert.doesNotMatch(h,/sigma\.js|supabase\.js/);
  assert.match(leer('sw.js'),/pathname\.startsWith\('\/t\/'\)/);assert.doesNotMatch(leer('remito-tercerizado-v1.js'),/peaje/i);
});
test('el operador sólo ve «Enviar remito» si está asignado al tercerizado y no hay remito firmado',()=>{
  const s={logistics_type:'third_party',status:'assigned'};
  assert.equal(T.puedeEnviar(s),true);assert.equal(T.puedeEnviar({...s,logistics_type:'own'}),false);assert.equal(T.puedeEnviar({...s,status:'pending'}),false);
  assert.equal(T.puedeEnviar({...s,remito_id:1,document_status:'submitted'}),false);
  const l=leer('operator-service-lifecycle.js');assert.match(l,/\['send_outsourced_remito','Enviar remito'\]/);assert.match(l,/AuxRemitoTercero\.enviar\(id\)/);
});
test('el mensaje de WhatsApp lleva el servicio y el link',()=>{
  const m=T.mensaje({provider_name:'Grúas Ejemplo',service_number:'75021',plate:'AB123CD',vehicle:'Fiat Cronos',origin:'A',destination:'B',token:'t1'});
  assert.match(m,/Grúas Ejemplo/);assert.match(m,/75021/);assert.match(m,/A → B/);assert.match(m,/https:\/\/app\/t\/t1$/);
});
test('copiar lleva el mensaje completo, no sólo el link',()=>{
  const o=leer('remito-tercerizado-operador-v1.js');assert.match(o,/writeText\(mensaje\(d\)\)/);assert.match(o,/Copiar mensaje y link/);
});
test('la revisión muestra quién lo hizo y la foto, y nada en los remitos del chofer',()=>{
  assert.equal(T.resumen({remito:{document_source:'auxilios_driver'}}),'');
  const h=T.resumen({remito:{document_source:'external_provider',driver_name:'<b>G</b>',customer_present:false,signature_url:'javascript:x'},reported:{evidence:[{kind:'vehicle_front',bucket:'b',path:'p"q'}]}});
  assert.match(h,/&#60;b&#62;G/);assert.match(h,/no estaba/);assert.match(h,/Ver foto de la patente/);assert.doesNotMatch(h,/javascript:|p"q/);
});

const PNG=new Uint8Array([0x89,0x50,0x4e,0x47,1,2,3,4,5,6,7,8,9]),JPG=new Uint8Array([0xff,0xd8,0xff,0xe0,1,2,3,4,5,6,7,8,9]);
function escena({estado='open',guardar={data:{ok:true,remito_number:'REM-1'}},subir={}}={}){
  const log=[];const db={rpc:async(n,a)=>{log.push([n,a]);return n.startsWith('get_')?{data:estado&&{state:estado}}:guardar},storage:{from:b=>({upload:async(p,_,o)=>{log.push(['subir',b,p,o.contentType]);return subir[b]?{error:{message:'x'}}:{}},remove:async p=>{log.push(['borrar',b,p[0]])},getPublicUrl:p=>({data:{publicUrl:'https://s/'+b+'/'+p}})})}};
  return{db,log};
}
const form=(x={})=>{const f=new FormData(),d={token:'a'.repeat(32),operacion:'11111111-1111-4111-8111-111111111111',datos:JSON.stringify({cliente:'Ana',documento:'30111222',presente:true,servicio:true,sin_danos:true}),foto:new Blob([JPG]),firma:new Blob([PNG]),...x};for(const k in d)if(d[k]!=null)f.set(k,d[k]);return f};
test('envío: sube foto y firma a sus lugares y guarda con lo que declaró el tercerizado',async()=>{
  const {enviar}=await envio,{db,log}=escena(),r=await enviar(form(),db,()=>'id');
  assert.deepEqual(r,{status:200,body:{ok:true,numero:'REM-1'}});
  assert.deepEqual(log.filter(l=>l[0]==='subir').map(l=>l.slice(1)),[['remito-evidence-v2','tercerizados/id.jpg','image/jpeg'],['firmas','tercerizados/id.png','image/png']]);
  const p=log.at(-1)[1].p_payload;assert.equal(p.customer_present,true);assert.equal(p.signature_url,'https://s/firmas/tercerizados/id.png');assert.equal(p.photo.size_bytes,JPG.length);
});
test('envío: con un link vencido o inventado, o archivos que no son imágenes, no se sube nada',async()=>{
  const {enviar}=await envio;
  for(const [op,f,status] of [[{estado:'expired'},{},410],[{estado:null},{},410],[{},{token:'x'},404],[{},{operacion:'x'},400],[{},{foto:new Blob(['<script>'])},400],[{},{firma:null},400],[{},{firma:new Blob([JPG])},400],[{},{datos:'{'},400]]){const {db,log}=escena(op);assert.equal((await enviar(form(f),db)).status,status);assert.ok(!log.some(l=>l[0]==='subir'));}
});
test('envío: si no se guarda, borra lo subido; con un corte de red lo conserva',async()=>{
  const {enviar}=await envio;
  let e=escena({guardar:{error:{code:'P0001',message:'LINK_SENT'}}}),r=await enviar(form(),e.db);assert.equal(r.status,409);assert.equal(r.body.state,'sent');assert.equal(e.log.filter(l=>l[0]==='borrar').length,2);
  e=escena({guardar:{error:{code:'',message:'fetch failed'}}});r=await enviar(form(),e.db);assert.equal(r.status,503);assert.ok(!e.log.some(l=>l[0]==='borrar'));
  e=escena({subir:{firmas:true}});r=await enviar(form(),e.db);assert.equal(r.status,503);assert.equal(e.log.filter(l=>l[0]==='borrar').length,2);
});
test('envío: el reintento de algo ya guardado responde bien sin volver a subir',async()=>{
  const {enviar}=await envio,{db,log}=escena({estado:'sent',guardar:{data:{ok:true,repeated:true,remito_number:'REM-9'}}});
  assert.equal((await enviar(form(),db)).body.numero,'REM-9');assert.ok(!log.some(l=>l[0]==='subir'));
});
