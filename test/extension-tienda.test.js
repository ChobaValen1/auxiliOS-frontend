const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const {manifestDeTienda}=require('../scripts/extension-tienda.cjs');
const X=require('../extension-instalar-v1.js');
const base=()=>JSON.parse(read('extension-pedidos/manifest.json'));

test('el paquete de la tienda no lleva la dirección de prueba ni permisos de más',()=>{
  const m=manifestDeTienda(base(),'1.0.0');
  assert.equal(m.version,'1.0.0');
  assert.doesNotMatch(JSON.stringify(m),/-git-/);
  assert.deepEqual(m.permissions,['storage']);
  assert.equal(m.host_permissions,undefined);
  assert.ok(m.description.length<=132);
  for(const f of [...Object.values(m.icons),m.background.service_worker,m.options_page,...m.content_scripts.flatMap(s=>s.js)])assert.ok(fs.existsSync(path.join(__dirname,'..','extension-pedidos',f)),f);
});
test('no hay código remoto ni en línea',()=>{
  for(const f of fs.readdirSync(path.join(__dirname,'..','extension-pedidos')).filter(f=>/\.(js|html)$/.test(f)))assert.doesNotMatch(read('extension-pedidos/'+f),/\beval\(|new Function|import\(|importScripts|<script(?! src="aviso\.js")|\son\w+="/,f);
});

test('los scripts nuevos no tienen errores de sintaxis',()=>{
  for(const f of ['fondo.js','aviso.js'])assert.doesNotThrow(()=>new vm.Script(read('extension-pedidos/'+f)),f);
});

function comun(permiso){
  const oyentes=[],datos=permiso?{permiso}:{};
  const chrome={runtime:{id:'x'},storage:{local:{get:async()=>({...datos}),set:async o=>Object.assign(datos,o)},onChanged:{addListener:f=>oyentes.push(f)}}};
  const g={chrome,Date,JSON,Object,Promise,Math,Number};g.globalThis=g;
  vm.runInNewContext(read('extension-pedidos/pedidos-comun.js'),g);
  return {C:g.AuxPedidosComun,cambiar:v=>oyentes.forEach(f=>f({permiso:{newValue:v}}))};
}
test('sin aceptar el aviso no se lee nada, y al apagarla se deja de leer',async()=>{
  const {C,cambiar}=comun();let n=0;
  await C.tarea(()=>n++);assert.equal(n,0);assert.equal(C.permitido(),false);
  cambiar({version:1});await C.tarea(()=>n++);assert.equal(n,1);
  cambiar(undefined);await C.tarea(()=>n++);assert.equal(n,1);
  const ya=comun({version:1});await ya.C.tarea(()=>n++);assert.equal(n,2);
});
test('todo lo que toca un portal pasa por el permiso',()=>{
  assert.match(read('extension-pedidos/auxilios-puente.js'),/if \(!todo\.permiso\) return;/);
  assert.match(read('extension-pedidos/claims-portal.js'),/function refrescar\(\) \{\s*if \(!C\.permitido\(\)/);
  assert.match(read('extension-pedidos/sos-portal.js'),/function usar\(\) \{ if \(C\.viva\(\) && C\.permitido\(\)/);
});
test('el botón sabe si viene de la tienda y si falta aceptar',()=>{
  const url='https://chromewebstore.google.com/detail/x';
  assert.equal(X.estado(undefined,{},url),'falta');
  assert.equal(X.estado(X.VERSION,{},url),'mudar');
  assert.equal(X.estado('0.1.0',{tienda:true,permiso:true},url),'lista');
  assert.equal(X.estado(X.VERSION,{tienda:true,permiso:false},url),'aceptar');
  assert.equal(X.estado(X.VERSION,{permiso:false},''),'aceptar');
});
test('la política de privacidad y el aviso dicen lo que pide Google',()=>{
  const p=read('extension-privacidad.html');
  assert.match(p,/Limited Use/);assert.match(p,/Chrome Web Store/);
  assert.match(read('extension-pedidos/aviso.html'),/auxilios-arg\.vercel\.app\/extension-privacidad\.html/);
});
