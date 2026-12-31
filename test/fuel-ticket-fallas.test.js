'use strict';
// Fallas que tuvieron los choferes al cargar el ticket de combustible (2026-12-23).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const N=require('../fuel-numbers-v1.js');
const s=fs.readFileSync('sigma.js','utf8');
function fn(n){const p=s.indexOf('function '+n+'(');return (s.slice(p-6,p)==='async '?'async ':'')+s.slice(p,s.indexOf('\n}',p)+2)}
const HELPERS=['_setFuelBusy','_fuelTicketArchivo','_fuelHoy','_conLimite','_fuelEsErrorDeRed','_fuelErrorTransitorio','_fuelJornadaRef','_fuelKmDeJornada'];

function armar(extra={},funcion='guardarCombustible'){
  const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{value:'',style:{},setAttribute(){}});return nodes.get(id)};
  const v={msg:'',campo:null,enviados:[],cola:[],cerrado:0};
  const c=vm.createContext({document:{getElementById:get,querySelectorAll:()=>[],querySelector:()=>null},console:{error(){}},navigator:{onLine:true},setTimeout,clearTimeout,AbortController,Intl,atob,File,
    _actualizarEstadoConexion(){},_fuelTicketEstado(){},_fuelBotonConfirmar(){},_fuelBorradorGuardar(){},_fuelBorradorBorrar(){v.borrado=(v.borrado||0)+1},_fuelMarcar:id=>{v.campo=id},_modalError:(_,m)=>{v.msg=m},
    window:{AuxFuelNumbers:N,_fuelTicketFile:{name:'t.jpg',type:'image/jpeg'}},_truckActual:{truck_id:2,current_km:29856},_jornadasAbiertasCache:[{truck_id:2,log_id:7}],_jornadaActivaLocal:null,
    selectedPayMethod:'efectivo',selectedApp:'',_resolverLogIdLocal:async x=>x,_logIdEsTemporal:()=>false,
    registrarCombustible:async d=>{v.enviados.push(d);return {ok:true,data:{fuel_id:9}}},AuxFuelTickets:{attach:async()=>'x'},obAdd:async o=>{v.cola.push(o)},
    operationFeedback(){},closeModal(){v.cerrado++},cargarScreenCamion(){},calcCombTotal(){},selectPayBtn(){},SUPABASE_URL:'http://x',obtenerAccessToken:async()=>'t',...extra});
  vm.runInContext("let _fuelBusy='',_fuelCreatedAtDevice='2026-12-23T10:00:00.000Z',_fuelKmConfirmado=null,_fuelScanId=0,_fuelFechaElegida=false,_fuelJornadasKm=[],_fuelKmAuto='';const FUEL_LECTURA_MS=40;"+HELPERS.concat(funcion).map(fn).join('\n'),c);
  const llenar=(o={})=>{for(const [k,x] of Object.entries({litros:'57,16',precio:'2.719',km:'29.900',fecha:c._fuelHoy(),...o}))get('cb-'+k).value=x};
  return {c,get,v,llenar,busy:()=>vm.runInContext('_fuelBusy',c)};
}

test('odómetro de otra escala: se frena y pide el de la jornada',()=>{
  for(const [km,ref] of [[806936,29856],[671459,22608],[1234,212377],[156976,757939],[25666,212377],[84252,207584],[6,205000]]){
    const r=N.revisarOdometro(km,ref);assert.equal(r.bloquea,true,`${km} contra ${ref}`);
  }
  assert.match(N.revisarOdometro(806936,29856).aviso,/806\.936 km.*jornada es 29\.856 km/);
  for(const [km,ref] of [[29900,29856],[28000,29856],[212371,212377],[600,0],[1500,300]])assert.ok(!N.revisarOdometro(km,ref).bloquea,`${km} contra ${ref}`);
});

test('el km de otra escala no se guarda aunque se insista',async()=>{
  const {c,v,llenar}=armar();llenar({km:'806.936'});
  await c.guardarCombustible();await c.guardarCombustible();
  assert.equal(v.enviados.length,0);assert.equal(v.campo,'cb-km');assert.match(v.msg,/mismo odómetro que usás en la jornada/);
});

test('el km dudoso se confirma al final, cuando ya no falta nada',async()=>{
  let boton=0;const {c,v,llenar}=armar({selectedPayMethod:'',_fuelBotonConfirmar(){boton++}});llenar({km:'29.000'});
  await c.guardarCombustible();assert.match(v.msg,/medio de pago/);assert.equal(boton,0);
  c.selectedPayMethod='efectivo';await c.guardarCombustible();assert.equal(boton,1);assert.equal(v.enviados.length,0);
  await c.guardarCombustible();assert.equal(v.enviados[0].km_at_load,29000);
});

test('precio por litro imposible: no se guarda',async()=>{
  for(const [precio,re] of [['155.409,88',/total del ticket/],['236,96',/muy bajo/],['2,24',/muy bajo/]]){
    const {c,v,llenar}=armar();llenar({precio});await c.guardarCombustible();
    assert.equal(v.enviados.length,0,precio);assert.equal(v.campo,'cb-precio');assert.match(v.msg,re);
  }
});

test('el total leído como precio por litro se corrige',()=>{
  const r=N.conciliar({litros:'57,16',precio:'155.409,88'});
  assert.equal(r.precio,2718.86);assert.equal(r.total,155409.88);assert.deepEqual(r.corregidos,['precio']);
  assert.equal(N.conciliar({litros:'57,16',precio:'155.409,88',total:'155.409,88'}).precio,2718.86);
});

test('fecha: la de Argentina y nunca futura',async()=>{
  class Fija extends Date{constructor(...a){a.length?super(...a):super('2026-12-18T01:30:00Z')}}
  const {c}=armar({Date:Fija});assert.equal(c._fuelHoy(),'2026-12-17','22:30 del 17 en Argentina');
  const b=armar();b.llenar({fecha:'2999-01-01'});await b.c.guardarCombustible();
  assert.equal(b.v.enviados.length,0);assert.equal(b.v.campo,'cb-fecha');
  assert.doesNotMatch(s.slice(s.indexOf('function openFuelModal'),s.indexOf('async function openPlanModal')),/toISOString\(\)\.slice/);
});

const foto=()=>({name:'t.jpg',type:'image/jpeg',size:4000000});
const conFoto={FileReader:class{readAsDataURL(){this.onload({target:{result:'x'}})}},Image:class{constructor(){this.width=3000;this.height=4000}set src(_){this.onload()}}};
function lector(fetch,extra={}){
  const r=armar({fetch,...conFoto,...extra},'leerTicketCombustible');
  r.c.document.createElement=()=>({getContext:()=>({drawImage(){}}),toDataURL:()=>'data:image/jpeg;base64,'+Buffer.from('liviana').toString('base64')});
  return r;
}
const respuesta=d=>async()=>({ok:true,json:async()=>({success:true,...d})});

test('lectura sin respuesta: libera el formulario, conserva la foto liviana y pide la fecha',async()=>{
  const {c,get,busy}=lector(()=>new Promise(()=>{}));get('cb-fecha').value='2026-12-23';
  await c.leerTicketCombustible({files:[foto()],value:'x'});
  assert.equal(busy(),'');assert.equal(c.window._fuelTicketFile.size,7,'sube la versión liviana, no la de 4 MB');
  assert.match(get('cb-scan-status').textContent,/a mano.*Elegí la fecha/);assert.equal(get('cb-fecha').value,'');
});

test('una lectura vieja no pisa el formulario reabierto',async()=>{
  let soltar;const {c,get}=lector(()=>new Promise(r=>{soltar=r}));
  const p=c.leerTicketCombustible({files:[foto()],value:'x'});await new Promise(r=>setTimeout(r,5));
  vm.runInContext("_fuelScanId++;_setFuelBusy('')",c);soltar(await respuesta({litros:'50'})());await p;
  assert.equal(get('cb-litros').value,'');
});

test('fecha leída: pasada se acepta, futura se descarta y se pide',async()=>{
  const dia=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10);
  let r=lector(respuesta({litros:'50',fecha:dia(12)}));await r.c.leerTicketCombustible({files:[foto()],value:'x'});
  assert.equal(r.get('cb-fecha').value,dia(12));assert.match(r.get('cb-scan-status').textContent,/revisá la fecha/);
  r=lector(respuesta({litros:'50',fecha:dia(-5)}));r.get('cb-fecha').value=dia(0);await r.c.leerTicketCombustible({files:[foto()],value:'x'});
  assert.equal(r.get('cb-fecha').value,'');
});

test('un km imposible leído del ticket no se carga en el campo',async()=>{
  const r=lector(respuesta({litros:'50',km:'2739'}),{_truckActual:{truck_id:6,current_km:212377}});
  await r.c.leerTicketCombustible({files:[foto()],value:'x'});assert.equal(r.get('cb-km').value,'');
  assert.match(r.get('cb-scan-status').textContent,/Falta completar .*km del tablero/);
});

const HSF=[{log_id:7,truck_id:2,log_date:'2026-12-31',km_inicio:31641,km_final:null,status:'open'},{log_id:6,truck_id:2,log_date:'2026-12-28',km_inicio:30590,km_final:31391,status:'closed'}];
test('sin km de referencia en el camión, el del ticket tampoco entra (cargas #738 a #742)',async()=>{
  const r=lector(respuesta({tipo:'edenred_shell',litros:'50',precio_por_litro:'2.700',total:'135.000',km:'808.124',fecha:'2026-12-31'}),{_truckActual:{truck_id:2},_jornadasAbiertasCache:[HSF[0]]});
  await r.c.leerTicketCombustible({files:[foto()],value:'x'});assert.equal(r.get('cb-km').value,'');
  const g=armar({_truckActual:{truck_id:2},_jornadasAbiertasCache:[HSF[0]]});g.c._fuelHoy=()=>'2026-12-31';g.llenar({km:'808.124',fecha:'2026-12-31'});
  await g.c.guardarCombustible();await g.c.guardarCombustible();assert.equal(g.v.enviados.length,0);assert.match(g.v.msg,/no el del ticket/);
  g.get('cb-km').value='31.700';await g.c.guardarCombustible();assert.equal(g.v.enviados[0].km_at_load,31700);
});
test('ticket de un día cerrado: toma el km final de esa jornada y no pisa lo que escribió el chofer',()=>{
  const {c,get}=armar({_truckActual:{truck_id:2},_jornadasAbiertasCache:[HSF[0]]});vm.runInContext('_fuelJornadasKm='+JSON.stringify(HSF),c);
  get('cb-fecha').value='2026-12-28';c._fuelKmDeJornada();assert.equal(get('cb-km').value,'31.391');
  get('cb-fecha').value='2026-12-31';c._fuelKmDeJornada();assert.equal(get('cb-km').value,'','hoy lo mira en el tablero');
  get('cb-km').value='31.650';get('cb-fecha').value='2026-12-28';c._fuelKmDeJornada();assert.equal(get('cb-km').value,'31.650');
});

test('lo que el ticket no trae queda vacío y se pide por su nombre',async()=>{
  const r=lector(respuesta({tipo:'ypf_ruta',litros:'63.620',km:'25666'}),{_truckActual:{truck_id:6,current_km:212377}});
  await r.c.leerTicketCombustible({files:[foto()],value:'x'});
  assert.equal(r.get('cb-litros').value,'63,62');assert.equal(r.get('cb-precio').value,'');assert.equal(r.get('cb-km').value,'');
  assert.match(r.get('cb-scan-status').textContent,/no trae el precio.*Falta completar el precio por litro y el km del tablero/);
});

test('un segundo ticket borra lo que completó el primero, no lo que escribió el chofer',async()=>{
  let n=0;const r=lector(async()=>(await respuesta(n++?{tipo:'ypf_ruta',litros:'30'}:{litros:'50',precio_por_litro:'2.700',estacion:'SHELL 1'})()));
  await r.c.leerTicketCombustible({files:[foto()],value:'x'});assert.equal(r.get('cb-precio').value,'2.700');
  r.get('cb-estacion').value='La de siempre';await r.c.leerTicketCombustible({files:[foto()],value:'x'});
  assert.equal(r.get('cb-litros').value,'30');assert.equal(r.get('cb-precio').value,'');assert.equal(r.get('cb-estacion').value,'La de siempre');
});

test('factura: el precio es lo pagado dividido los litros',async()=>{
  const r=lector(respuesta({tipo:'factura',litros:'45,7471',precio_por_litro:'1828,0583',total:'117003,80'}));
  await r.c.leerTicketCombustible({files:[foto()],value:'x'});assert.equal(r.get('cb-precio').value,'2.557,62');
});

test('si la red falla, la carga y la foto pasan a la cola con la misma clave',async()=>{
  for(const extra of [
    {AuxFuelTickets:{attach:async()=>{throw new Error('Failed to fetch')}}},
    {registrarCombustible:async()=>({ok:false,isValidation:true,errorMsg:'TypeError: Failed to fetch'})},
  ]){
    const {c,v,llenar,busy}=armar(extra);llenar();await c.guardarCombustible();
    assert.equal(v.cola.length,1);assert.equal(v.cola[0].payload.created_at_device,'2026-12-23T10:00:00.000Z');assert.ok(v.cola[0].blobs.ticket);
    assert.equal(v.cerrado,1);assert.equal(v.borrado,1,'ya guardada: no queda borrador');assert.equal(busy(),'');
  }
  const {c,v,llenar}=armar({registrarCombustible:async()=>({ok:false,isValidation:true,errorMsg:'La jornada no corresponde'})});
  llenar();await c.guardarCombustible();assert.equal(v.cola.length,0);assert.match(v.msg,/jornada no corresponde/);assert.equal(v.cerrado,0);
});

test('se puede elegir cámara o galería',()=>{
  const html=fs.readFileSync('Index.html','utf8');
  assert.match(html,/id="cb-ticket-input" accept="image\/\*" capture="environment"/);
  assert.match(html,/id="cb-ticket-galeria" accept="image\/\*" hidden/);
  assert.match(html,/id="cb-galeria-btn"/);
});

// Android cierra la página mientras la cámara está abierta: la carga se retoma al volver.
test('borrador: guarda lo escrito, vence, es de cada chofer y se borra al cerrar',()=>{
  const datos=new Map(),fotos=[];
  const campos={'cb-km':{value:'29.900'},'cb-litros':{value:'57,16'},'modal-combustible':{classList:{contains:()=>true}}};
  const c=vm.createContext({localStorage:{getItem:k=>datos.get(k)??null,setItem:(k,v)=>datos.set(k,v),removeItem:k=>datos.delete(k)},
    document:{getElementById:id=>campos[id]||null},window:{},USUARIO_ACTUAL:{id:'u1'},_truckActual:{truck_id:2},selectedPayMethod:'efectivo',selectedApp:'',
    _fuelCreatedAtDevice:'clave-1',_fuelFechaElegida:false,obCacheSet:async(k,v)=>{fotos.push(v)}});
  vm.runInContext(s.slice(s.indexOf('const FUEL_BORRADOR ='),s.indexOf('function _fuelBorradorLeer('))+['_fuelBorradorLeer','_fuelBorradorGuardar','_fuelBorradorBorrar'].map(fn).join('\n'),c);
  c._fuelBorradorGuardar({esperando:'camara'});
  const b=c._fuelBorradorLeer();
  assert.equal(b.campos.km,'29.900');assert.equal(b.clave,'clave-1');assert.equal(b.esperando,'camara');assert.equal(b.pago,'efectivo');
  c.USUARIO_ACTUAL={id:'u2'};assert.equal(c._fuelBorradorLeer(),null,'otro chofer no lo ve');assert.equal(datos.size,0);
  c.USUARIO_ACTUAL={id:'u1'};c._fuelBorradorGuardar({foto:{size:1}});assert.equal(fotos.at(-1).clave,'clave-1');
  const k=[...datos.keys()][0];datos.set(k,JSON.stringify({...JSON.parse(datos.get(k)),at:Date.now()-61*60000}));assert.equal(c._fuelBorradorLeer(),null,'vence a la hora');
  assert.match(fs.readFileSync('supabase.js','utf8'),/await _hidratarSesionChofer\(\);[\s\S]{0,250}AuxJornadaFoto\.retomar\(\)/);
  assert.match(fs.readFileSync('Index.html','utf8'),/onclick="cerrarCombustible\(\)"/);
});
