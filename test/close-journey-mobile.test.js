const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('sigma.js','utf8');
function fn(name){const p=source.indexOf('function '+name+'(');assert.ok(p>=0);return (source.slice(p-6,p)==='async '?'async ':'')+source.slice(p,source.indexOf('\n}',p)+2);}
test('closing a journey no longer asks about the workshop: repairs go to Mantenimiento',()=>{
  const html=fs.readFileSync('Index.html','utf8');
  assert.doesNotMatch(html,/cj-taller-toggle-row|Ingresó al taller hoy/);
  const close=fn('confirmarCerrarJornada');
  assert.doesNotMatch(close,/enTaller|cj-workshop-detail/);
  assert.match(close,/inWorkshop: +false/);
});
for(const uploadFails of [false,true])test('OCR failure retains '+(uploadFails?'the file for retry at save':'the uploaded photo for audit'),async()=>{
  const nodes=new Map();
  const get=id=>{if(!nodes.has(id))nodes.set(id,{style:{},textContent:'',value:'',disabled:false});return nodes.get(id);};
  const file={name:'odometro.jpg'};
  const c=vm.createContext({document:{getElementById:get},navigator:{onLine:true},jornadaParaCerrar:{km_inicio:100},toast(){},console,setTimeout,clearTimeout,
    subirFotoOdometro:async()=>{if(uploadFails)throw Error('offline');return 'https://example.test/photo.jpg';},
    llamarIA_Real:async()=>({success:false}),
    // Camión sin horómetro: el bloque de horas no participa.
    _horasNecesitaInicio:()=>false,_horasNecesitaCierre:()=>false,_horasReferencia:()=>null,_horasDesdeIA(){}});
  vm.runInContext('let fotoKmFinal=null,kmIaFinal=null,kmOrigenFinal=null,horasIaInicio=null,horasOrigenInicio=null,horasIaFinal=null,horasOrigenFinal=null;'+fn('_conLimite')+fn('procesarFotoConIA'),c);
  await c.procesarFotoConIA({target:{files:[file]}},'cierre');
  assert.equal(vm.runInContext('fotoKmFinal',c),uploadFails?file:'https://example.test/photo.jpg');
  assert.equal(vm.runInContext('kmOrigenFinal',c),'manual_ia_fallo');
  assert.equal(get('cj-km-manual-area').style.display,'block');
  assert.equal(get('btn-confirmar-cierre').disabled,false);
  assert.match(get('cj-foto-status').textContent,/No se pudo analizar/);
  assert.match(get('cj-foto-hint').textContent,/manualmente.*auditoría/);
});
