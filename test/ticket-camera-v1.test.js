'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8'),src=read('ticket-camera-v1.js'),sigma=read('sigma.js');
const cargar=w=>{vm.runInNewContext(src,{window:w});return w.AuxCamara};
test('sin cámara en el navegador o fuera de https no se ofrece',()=>{
  const nav={mediaDevices:{getUserMedia(){}}};
  assert.equal(cargar({navigator:nav,isSecureContext:true}).disponible(),true);
  assert.equal(cargar({navigator:nav,isSecureContext:false}).disponible(),false);
  assert.equal(cargar({navigator:{},isSecureContext:true}).disponible(),false);
});
test('cada falla de la cámara dice qué pasó',()=>{
  const {motivo}=cargar({});
  assert.match(motivo({name:'NotAllowedError'}),/permiso/);assert.match(motivo({name:'NotFoundError'}),/No encontramos/);assert.match(motivo(new Error('x')),/No se pudo abrir/);
});
test('escanear usa la cámara de la app y cae a la del teléfono',async()=>{
  const cuerpo=sigma.slice(sigma.indexOf('async function abrirCamaraTicket'),sigma.indexOf('async function leerTicketCombustible'));
  const probar=async(camara,abierto=true)=>{const v={clicks:[],leidas:[]};
    const c=vm.createContext({_fuelBusy:'',window:{AuxCamara:camara},document:{getElementById:id=>({click(){v.clicks.push(id)},classList:{contains:()=>abierto}})},leerTicketCombustible:async i=>{v.leidas.push(i.files[0])}});
    vm.runInContext(cuerpo,c);await c.abrirCamaraTicket();return v};
  assert.deepEqual((await probar(undefined)).clicks,['cb-ticket-input']);
  assert.deepEqual((await probar({disponible:()=>true,abrir:async()=>'foto'})).leidas,['foto']);
  assert.deepEqual((await probar({disponible:()=>true,abrir:async()=>null})).leidas,[]);
  assert.deepEqual((await probar({disponible:()=>true,abrir:async()=>'foto'},false)).leidas,[],'si se cerró el formulario no se lee');
});
test('la cámara se carga con la app y queda en el caché',()=>{
  const index=read('Index.html');
  assert.match(index,/<script src="\/ticket-camera-v1\.js\?v=/);assert.match(index,/href="\/ticket-camera-v1\.css\?v=/);assert.match(index,/onclick="abrirCamaraTicket\(\)"/);
  assert.match(read('sw.js'),/'\/ticket-camera-v1\.js','\/ticket-camera-v1\.css'/);assert.match(read('package.json'),/node --check ticket-camera-v1\.js/);
});
