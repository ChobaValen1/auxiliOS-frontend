'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8'),src=read('jornada-foto-v1.js'),index=read('Index.html'),sigma=read('sigma.js');
function armar({rol='chofer',camara=true,guardado=null}={}){
  const disco=new Map(guardado?[['auxilios.jornada.borrador.v1',JSON.stringify(guardado)]]:[]),llamadas=[],nodos={};
  const nodo=id=>nodos[id]||={value:'',textContent:'',style:{},checked:false,classList:{contains:()=>nodos[id].abierto===true}};
  const w={AuxCamara:{disponible:()=>camara,abrir:async o=>{llamadas.push(['camara',o.titulo]);return null}}};
  const c=vm.createContext({window:w,console,setTimeout,Date,JSON,localStorage:{getItem:k=>disco.get(k)??null,setItem:(k,v)=>disco.set(k,v),removeItem:k=>disco.delete(k)},
    document:{getElementById:nodo,querySelector:()=>null,addEventListener(){}},toast:m=>llamadas.push(['toast',m]),
    obCacheSet:async()=>{},obCacheGet:async()=>null,goTo:p=>llamadas.push(['goTo',p]),fuelRetomarBorrador:()=>llamadas.push(['combustible']),_fuelBorradorLeer:()=>c.carga||null,
    _resolverLogIdLocal:async v=>v==='TMP-1'?77:v,abrirModalCerrarJornada:j=>{nodo('modal-cerrar-jornada').abierto=true;llamadas.push(['cierre',j.log_id])},
    procesarFotoConIA:async()=>{llamadas.push(['leer'])},onKmManualInput(){},onKmManualInicioInput(){},onHorasInput(){}});
  vm.runInContext(`var USUARIO_ACTUAL={id:'u1'},PERFIL_USUARIO={roles:{name:'${rol}'}},jornadaSeleccionada=null,jornadaParaCerrar=null,fotoKmInicio=null,fotoKmFinal=null,kmIaInicio=null,kmIaFinal=null,kmOrigenInicio=null,kmOrigenFinal=null,horasIaInicio=null,horasIaFinal=null,horasOrigenInicio=null,horasOrigenFinal=null,kmExcepcion=false,_jornadaActivaLocal=null,_jornadasAbiertasCache=[],_selCamionData=[];`+src,c);
  return {c,w,disco,llamadas,nodo,A:w.AuxJornadaFoto};
}
const evento=()=>{const e={frenado:false,preventDefault(){e.frenado=true},currentTarget:{click(){},setAttribute(){},removeAttribute(){}}};return e};
const cierre=x=>({ctx:'cierre',clave:'k',at:Date.now(),user:'u1',jornada:{log_id:5,km_inicio:100},km:'150',foto:true,fotoUrl:'https://x/f.jpg',kmIa:150,kmOrigen:'ia',...x});
test('el chofer usa la cámara de la app; Administración y los navegadores sin cámara, el selector de siempre',()=>{
  let t=armar(),e=evento();t.c.jornadaParaCerrar={log_id:5};t.A.tocar(e,'cierre');assert.equal(e.frenado,true);assert.deepEqual(t.llamadas[0],['camara','Odómetro final']);
  for(const o of [{rol:'administracion'},{camara:false}]){t=armar(o);e=evento();t.A.tocar(e,'cierre');assert.equal(e.frenado,false);assert.equal(t.llamadas.length,0)}
});
test('al iniciar pide el camión antes de abrir la cámara',()=>{const t=armar();t.A.tocar(evento(),'inicio');assert.match(t.llamadas[0][1],/seleccioná un camión/);assert.equal(t.llamadas.length,1)});
test('retoma el cierre con la foto y los km sólo si la jornada sigue abierta',async()=>{
  let t=armar({guardado:cierre()});t.c._jornadaActivaLocal={log_id:5};await t.A.retomar();
  assert.deepEqual(t.llamadas,[['goTo','registro'],['cierre',5]]);assert.equal(t.c.fotoKmFinal,'https://x/f.jpg');assert.equal(t.c.kmOrigenFinal,'ia');assert.equal(t.nodo('cj-km-final').value,'150');
  t=armar({guardado:cierre()});await t.A.retomar();assert.equal(t.llamadas.length,0);assert.equal(t.disco.size,0,'ya cerrada: se descarta');
  t=armar({guardado:cierre({jornada:{log_id:'TMP-1'}})});t.c._jornadasAbiertasCache=[{log_id:77}];await t.A.retomar();assert.deepEqual(t.llamadas[1],['cierre',77]);
});
test('un borrador vencido o de otro chofer no vuelve',async()=>{
  for(const x of [{user:'u2'},{at:Date.now()-3700000}]){const t=armar({guardado:cierre(x)});t.c._jornadaActivaLocal={log_id:5};await t.A.retomar();assert.deepEqual(t.llamadas,[['combustible']]);assert.equal(t.disco.size,0)}
});
test('se retoma un solo formulario: el último que se usó',async()=>{const t=armar({guardado:cierre({at:Date.now()-60000})});t.c._jornadaActivaLocal={log_id:5};t.c.carga={at:Date.now()};await t.A.retomar();assert.deepEqual(t.llamadas,[['combustible']])});
test('cerrar el formulario borra el borrador y un toque afuera no lo cierra',()=>{
  const t=armar({guardado:cierre()});t.A.alCerrar('modal-rendicion-cierre');assert.equal(t.disco.size,1);t.A.alCerrar('modal-cerrar-jornada');assert.equal(t.disco.size,0);
  assert.match(sigma,/function closeModal[\s\S]{0,400}AuxJornadaFoto\?\.alCerrar\(id\)/);assert.match(sigma,/MODALES_SIN_TOQUE_AFUERA = \['modal-combustible', 'modal-nueva-jornada', 'modal-cerrar-jornada'\]/);
  assert.equal(sigma.split('!MODALES_SIN_TOQUE_AFUERA.includes(m.id)').length,3);
});
test('la foto que no se pudo subir al sacarla se sube al iniciar la jornada',()=>assert.match(sigma,/typeof fotoKmInicio !== 'string'\) \{\s*try \{ fotoKmInicio = await _conLimite\(subirFotoOdometro\(fotoKmInicio, 'inicio'[\s\S]{0,300}await iniciarJornada\(/));
test('está conectado en la app',()=>{
  for(const c of ['inicio','cierre'])assert.ok(index.includes(`onclick="AuxJornadaFoto.tocar(event,'${c}')" onchange="AuxJornadaFoto.leer(event,'${c}')"`));
  assert.match(index,/<script src="\/jornada-foto-v1\.js\?v=/);assert.match(read('sw.js'),/'\/jornada-foto-v1\.js'/);assert.match(read('package.json'),/node --check jornada-foto-v1\.js/);
});
