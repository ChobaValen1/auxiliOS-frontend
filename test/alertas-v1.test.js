const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const leer=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
/* Sin panel en pantalla: se prueba qué cuenta la campanita y cómo se agrupan los kilómetros. */
function app(rol='administracion',extra={}){
  const guardado=new Map(),insignia={style:{}};
  const consulta=()=>{const q={then:(ok,no)=>Promise.resolve({data:[],count:0,error:null}).then(ok,no)};for(const k of ['select','or','neq','gte','order','limit','in','not'])q[k]=()=>q;return q;};
  const ctx={console:{error(){}},Intl,Date,Promise,localStorage:{getItem:k=>guardado.get(k)??null,setItem:(k,v)=>guardado.set(k,v)},
    document:{readyState:'complete',addEventListener(){},getElementById:id=>id==='alx-bell-badge'?insignia:null},
    PERFIL_USUARIO:{roles:{name:rol}},PAYROLL_TOLERANCIA_RENDICION:500,_INC_TIPO_INFO:{otro:{label:'Otro'}},_alertasGrillaActuales:[],_db:{from:consulta},
    cargarRendicionesPeriodo:async()=>({porChofer:{}}),cargarAlertasGrilla:async()=>[],cargarAlertasKmManual:async()=>[],cargarMantenimientoFlota:async()=>[],...extra};
  ctx.window=ctx;vm.runInNewContext(leer('alertas-v1.js'),ctx);return{A:ctx.AuxAlertas,insignia};
}
const service=(id,kind,text)=>({id:kind+':warn:'+id,n:'N'+id,kind,text,s:{service_id:id,company_name:'SOS',origin:'Calle 1, La Plata, Buenos Aires'}});
const plan=(estado,km)=>({truck_id:1,plan_name:'Aceite',numero_interno:'9',estado,km_restantes:km,current_km:1000,next_due_km:1000+km,manda:'km'});

test('la campanita cuenta sólo lo urgente: servicios y vencidos',async()=>{
  const {A,insignia}=app('administracion',{cargarMantenimientoFlota:async()=>[plan('vencido',-200),plan('proximo',300)],cargarAlertasKmManual:async()=>[{alerta_id:'k',km_ia:1,km_chofer:1}]});
  A.servicios([service(1,'unassigned','35 min tarde')]);await A.refrescar();
  assert.equal(insignia.textContent,'2');assert.equal(insignia.style.display,'flex');
  assert.deepEqual(Array.from(A.actuales(),i=>i.titulo),['Servicio N1 sin asignar','Aceite, móvil 9','Aceite, móvil 9']);
});
test('el Operador ve servicios y no consulta lo de Administración; el Chofer no tiene número',async()=>{
  let pedidos=0;const o=app('operador',{cargarMantenimientoFlota:async()=>{pedidos++;return[];}});
  o.A.servicios([service(1,'late','Atrasado 12 min')]);await o.A.refrescar();assert.equal(o.insignia.textContent,'1');assert.equal(pedidos,0);assert.equal(o.A.actuales()[0].cuando,'12 min tarde');
  const c=app('chofer');c.A.servicios([service(1,'late','Atrasado 12 min')]);assert.equal(c.insignia.style.display,'none');
});
test('un km coincide con la foto hasta 10 de diferencia; sin lectura va aparte',()=>{
  const {A}=app();A.S.km=[[100,100],[110,100],[90,100],[111,100],[100,null],[null,100]].map(([km_chofer,km_ia],i)=>({alerta_id:i,km_chofer,km_ia}));
  const g=A.gruposKm(),ids=l=>Array.from(l,a=>a.alerta_id);assert.deepEqual([ids(g.iguales),ids(g.difieren),ids(g.sinfoto)],[[0,1,2],[3],[4,5]]);
});
test('si una fuente falla se avisa cuál y las demás siguen',async()=>{
  const {A}=app('administracion',{cargarMantenimientoFlota:async()=>{throw new Error('red');},cargarAlertasKmManual:async()=>[{alerta_id:'k'}]});
  await A.refrescar();assert.deepEqual(Array.from(A.S.fallas),['Mantenimiento']);assert.equal(A.S.km.length,1);
});
test('Servicios exporta la alerta que usan el sonido y la campanita',()=>assert.match(leer('operator-services.js'),/Object\.assign\(O,\{[^}]*\bserviceAlert\b/));
test('hay un solo botón de avisos en la barra',()=>{const h=leer('Index.html');assert.match(h,/id="tb-bell"/);assert.doesNotMatch(h,/tb-sonido/);});
test('no repite «móvil» cuando la etiqueta ya lo trae',()=>{
  const {A}=app('operador');A.servicios([{id:'late:warn:1',n:'N1',kind:'late',text:'Atrasado 5 min',s:{service_id:1,company_name:'SOS',driver_name:'Ana',truck_label:'MOVIL 120'}}]);
  assert.match(A.actuales()[0].detalle,/^SOS, Ana, móvil 120/);
});
