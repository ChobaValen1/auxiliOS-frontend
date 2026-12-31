'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const BUILD=read('config.js').match(/AUXILIOS_BUILD_ID = '([^']+)'/)[1];

function montarSW(red){
  const guardado=new Map(),handlers={},pedidos=[];
  const clave=(r,o)=>{const u=new URL(typeof r==='string'?r:r.url,'https://app.test');return o?.ignoreSearch?u.pathname:u.pathname+u.search;};
  const buscar=(r,o)=>{for(const [k,v] of guardado)if((o?.ignoreSearch?k.split('?')[0]:k)===clave(r,o))return v.clone();};
  const cache={match:async(r,o)=>buscar(r,o),put:async(r,v)=>{guardado.set(clave(r),v);},addAll:async l=>{for(const r of l)guardado.set(clave(r),new Response('precarga',{headers:{date:new Date().toUTCString()}}));}};
  const self={location:{origin:'https://app.test'},addEventListener:(n,f)=>{handlers[n]=f;},skipWaiting(){},clients:{claim(){}}};
  vm.runInNewContext(read('sw.js'),{self,URL,Date,Response,caches:{open:async()=>cache,match:cache.match,keys:async()=>[],delete:async()=>{}},fetch:async r=>{pedidos.push(clave(r));return red(clave(r));}});
  const pedir=async ruta=>{let r;const detras=[];handlers.fetch({request:{url:'https://app.test'+ruta,mode:'no-cors'},respondWith:p=>{r=p;},waitUntil:p=>detras.push(p)});const res=await r;await Promise.all(detras);return res.text();};
  return{handlers,guardado,pedidos,pedir};
}
const resp=(texto,hace=0)=>new Response(texto,{headers:{date:new Date(Date.now()-hace).toUTCString()}});

test('la versión de sw.js es la misma que pide la app',()=>{
  assert.equal(read('sw.js').match(/BUILD_ID='([^']+)'/)[1],BUILD);
  assert.ok(read('Index.html').includes('sigma.js?v='+BUILD));
});
test('un archivo con versión ya guardado no espera a la red; uno nuevo se baja y se guarda',async()=>{
  const sw=montarSW(()=>resp('red'));
  assert.equal(await sw.pedir('/a.js?v=1'),'red');
  assert.equal(await sw.pedir('/a.js?v=1'),'red');
  assert.deepEqual(sw.pedidos,['/a.js?v=1']);
  await sw.pedir('/a.js?v=2');assert.deepEqual(sw.pedidos,['/a.js?v=1','/a.js?v=2']);
});
test('una copia vieja se entrega igual y se renueva por detrás',async()=>{
  const sw=montarSW(()=>resp('nuevo'));sw.guardado.set('/a.css?v=1',resp('viejo',3600e3));
  assert.equal(await sw.pedir('/a.css?v=1'),'viejo');
  assert.equal(await sw.pedir('/a.css?v=1'),'nuevo');
});
test('sin versión sigue yendo primero a la red',async()=>{
  const sw=montarSW(()=>resp('red'));await sw.pedir('/payroll-view.js');await sw.pedir('/payroll-view.js');
  assert.equal(sw.pedidos.length,2);
});
test('sin internet sirve lo precargado, con o sin versión',async()=>{
  const sw=montarSW(()=>{throw new TypeError('sin red');});let p;sw.handlers.install({waitUntil:x=>{p=x;}});await p;
  assert.ok(sw.guardado.has('/sigma.js?v='+BUILD));
  assert.equal(await sw.pedir('/sigma.js?v='+BUILD),'precarga');
  assert.equal(await sw.pedir('/sigma.js?v=otra'),'precarga');
  assert.equal(await sw.pedir('/sigma.js'),'precarga');
});
test('el arranque pide juntos todos los módulos que después ejecuta en orden',()=>{
  const src=read('config.js'),links=[];
  const doc={getElementById:()=>null,querySelector:()=>null,createElement:()=>({}),head:{appendChild:l=>links.push(l)},body:{},documentElement:{dataset:{},classList:{add(){},toggle(){}}},addEventListener(){}};
  const cuerpo=src.slice(src.indexOf('const AUXILIOS_ASSET_VERSION'),src.indexOf("window.addEventListener('DOMContentLoaded'"));
  vm.runInNewContext(cuerpo,{window:{AUXILIOS_BUILD_ID:BUILD},document:doc,encodeURIComponent});
  const criticos=src.slice(src.indexOf('async function loadCriticalAuxiliosModules'),src.indexOf('function loadGeographicBasesInBackground'));
  const esperados=[...criticos.matchAll(/loadAuxilios(?:Module|Style)\(/g)].length;
  assert.ok(esperados>60);assert.equal(links.length,esperados);
  assert.ok(links.every(l=>l.rel==='preload'&&l.href.endsWith('?v='+BUILD)));
});
test('la app arranca con la página lista, sin esperar imágenes ni marcos ajenos',()=>{
  assert.match(read('supabase.js'),/'DOMContentLoaded', \(\) => setTimeout\(esperarSigmaYArrancar, 0\)/);
  for(const f of ['supabase.js','sigma.js'])assert.doesNotMatch(read(f),/window\.addEventListener\('load'/,f);
});
