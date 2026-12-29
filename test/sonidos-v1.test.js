const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('sonidos-v1.js','utf8');
/* Navegador mínimo: varias pestañas comparten almacenamiento. */
function pestana({rol='operador',user='u1',almacen=new Map(),servicios=[],estado='visible'}={}){
  const doc={},win={},toasts=[],notas=[];let vuelta=null;
  const localStorage={getItem:k=>almacen.has(k)?almacen.get(k):null,setItem:(k,v)=>almacen.set(k,v)};
  const nodo=()=>({frequency:{},gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},start(){notas.push(1);},stop(){}});
  class AudioContext{constructor(){this.state='running';this.currentTime=0;}createOscillator(){return nodo();}createGain(){return nodo();}resume(){return Promise.resolve();}}
  const document={readyState:'complete',visibilityState:estado,addEventListener:(n,f)=>(doc[n]=doc[n]||[]).push(f),getElementById:()=>null,querySelectorAll:()=>[]};
  const estadoRpc={servicios,llamadas:0};
  const ctx={document,localStorage,AudioContext,navigator:{},setTimeout:f=>{f();},setInterval:f=>{vuelta=f;},PERFIL_USUARIO:{user_id:user,roles:{name:rol}},toast:m=>toasts.push(m),
    addEventListener:(n,f)=>{win[n]=f;},_db:{rpc:async()=>{estadoRpc.llamadas++;return{data:estadoRpc.servicios};}},
    OperatorServices:{serviceAlert:s=>s.a||null},AuxPedidosEntrantes:{cargas:0,async cargar(){this.cargas++;}}};
  ctx.window=ctx;vm.runInNewContext(src,ctx);
  return{ctx,doc,win,toasts,notas,document,estadoRpc,A:ctx.AuxSonidos,tocarPantalla:()=>doc.pointerdown.forEach(f=>f({target:{closest:()=>null}})),mirar:()=>ctx.AuxSonidos.mirar()};
}
const tarde=(id,level='warn')=>({service_id:id,service_order_number:'N'+id,a:{kind:'unassigned',level,text:'5 min tarde'}});

test('no suena antes del primer toque; después sí, y apagado no',async()=>{
  const p=pestana();assert.equal(await p.A.sonar('pedido','a'),false);
  p.tocarPantalla();assert.equal(await p.A.sonar('pedido','b'),true);assert.ok(p.notas.length);
  p.A.guardar({activo:false});assert.equal(await p.A.sonar('pedido','c'),false);
});
test('la preferencia es de cada usuario',()=>{
  const almacen=new Map();pestana({almacen}).A.guardar({activo:false,volumen:20});
  assert.equal(pestana({almacen}).A.leer().volumen,20);assert.equal(pestana({almacen,user:'u2'}).A.leer().activo,true);
});
test('dos pestañas abiertas: suena una sola',async()=>{
  const almacen=new Map(),a=pestana({almacen}),b=pestana({almacen});a.tocarPantalla();b.tocarPantalla();
  assert.deepEqual([await a.A.sonar('pedido','x'),await b.A.sonar('pedido','x')],[true,false]);
});
test('lo que ya estaba al abrir no suena; lo nuevo suena una vez y dice por qué',async()=>{
  const p=pestana({servicios:[tarde(1)]});p.tocarPantalla();await p.mirar();assert.equal(p.notas.length,0);
  p.estadoRpc.servicios=[tarde(1),tarde(2)];await p.mirar();const n=p.notas.length;assert.ok(n);assert.deepEqual(p.toasts,['Servicio N2 sin asignar: 5 min tarde']);
  await p.mirar();assert.equal(p.notas.length,n);
});
test('con otra pestaña adelante busca pedidos, suena y muestra el motivo al volver',async()=>{
  const p=pestana({estado:'hidden'});p.tocarPantalla();await p.mirar();assert.equal(p.ctx.AuxPedidosEntrantes.cargas,1);
  p.estadoRpc.servicios=[tarde(3)];await p.mirar();assert.ok(p.notas.length);assert.equal(p.toasts.length,0);
  p.document.visibilityState='visible';p.doc.visibilitychange.forEach(f=>f());assert.equal(p.toasts.length,1);
});
test('chofer y otros roles no consultan los servicios de Operaciones; Facturación no tiene sonidos',async()=>{
  const c=pestana({rol:'chofer'});await c.mirar();assert.equal(c.estadoRpc.llamadas,0);c.tocarPantalla();c.win['auxilios:servicio-asignado']({detail:{id:'9'}});await new Promise(setImmediate);assert.ok(c.notas.length);
  const f=pestana({rol:'facturacion'});f.tocarPantalla();assert.equal(await f.A.sonar('pedido','z'),false);assert.equal(f.A.panelHtml(),'');
});
