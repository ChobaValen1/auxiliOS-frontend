const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const P=require('../pedidos-entrantes-v1.js');
const Sos=require('../extension-pedidos/sos-parser.js');
const Asist=require('../extension-pedidos/asistmanager-parser.js');
const SosC=require('../extension-pedidos/sos-completo.js');
const Claims=require('../extension-pedidos/claims-parser.js');
const Ike=require('../extension-pedidos/ike-parser.js');
const Wayla=require('../extension-pedidos/wayla-parser.js');
const {unir}=require('../extension-pedidos/pedidos-comun.js');

const SOS={patente:'EOB6XXX',vehiculo:'VOLKSWAGEN GOL 1.9 D',color:'AZUL',origen:'DIAGONAL 112 39',origen_localidad:'LA PLATA · PC1',destino_localidad:'TOLOSA · PN1',telefono:'221 555-0101',diagnostico:'GRUA',peaje:'Ida a cargo del cliente / Vuelta sin cargo.'};

test('el formulario recibe sólo lo que el portal trae',()=>{
  const c=P.campos({order_number:'20261228302141',data:SOS});
  assert.deepEqual([c.vehicle_make,c.vehicle_model,c.vehicle_plate,c.customer_phone],['VOLKSWAGEN','GOL 1.9 D','EOB6XXX','2215550101']);
  assert.equal('customer_name' in c,false);
  assert.equal('destination' in c,false);
  assert.match(c.operator_notes,/Destino informado: TOLOSA$/m);
  assert.deepEqual(Object.keys(P.campos({order_number:'1',data:{}})),['service_order_number']);
});
test('dice qué falta completar',()=>{
  assert.deepEqual(P.faltantes(SOS),['patente completa','dirección de destino']);
  assert.match(P.faltantes({diagnostico:'GRUA'})[0],/Abrí el servicio/);
  assert.equal(P.patenteTapada('AD***AR'),true);
  assert.equal(P.patenteTapada('AX123XX'),false);
});
test('avisa cuando el portal dejó de leerse',()=>{
  const ahora=Date.parse('2026-12-28T16:00:00Z');
  assert.deepEqual(P.alertas([{portal:'SOS',session_ok:true,last_read_at:'2026-12-28T15:59:00Z'}],ahora),[]);
  assert.match(P.alertas([{portal:'SOS',session_ok:true,last_read_at:'2026-12-28T15:40:00Z'}],ahora)[0],/hace 20 min/);
  assert.match(P.alertas([{portal:'SOS',session_ok:false}],ahora)[0],/Se cerró la sesión/);
});
test('lector de SOS: fecha del número y datos vacíos que no borran',()=>{
  assert.equal(Sos.derivadoISO('20261228302141','11:36'),'2026-12-28T11:36:00-03:00');
  assert.equal(Sos.derivadoISO('20261228302141',''),null);
  assert.deepEqual(unir({patente:'AB123CD'},{patente:'',color:'GRIS'}),{patente:'AB123CD',color:'GRIS'});
});
test('la extensión sólo entra a los portales y a AuxiliOS, y no hace clics ni envía formularios',()=>{
  const m=JSON.parse(read('extension-pedidos/manifest.json'));
  assert.deepEqual(m.permissions,['storage']);
  assert.equal(m.host_permissions,undefined);
  for(const s of m.content_scripts)for(const u of s.matches)assert.doesNotMatch(u,/\/\/\*|<all_urls>/);
  for(const f of ['pedidos-comun','sos-portal','sos-parser','asistmanager-parser','claims-parser','wayla-parser','wayla-portal','ike-parser'])assert.doesNotMatch(read(`extension-pedidos/${f}.js`),/\.click\(|\.submit\(|dispatchEvent|__doPostBack|XMLHttpRequest/,f);
  assert.doesNotMatch(read('extension-pedidos/sos-completo.js')+read('extension-pedidos/sos-portal.js'),/btnOpc|btnServicio|btnDemo|\.click\(|\.submit\(/,'no nombra ningún botón de SOS');
  // Dos clics en total: el que selecciona un pedido en AsistManager y el que cambia de solapa en 24siete.
  for(const [f,clic] of [['asistmanager-portal','celda.click()'],['claims-portal','a.click()']]){const s=read(`extension-pedidos/${f}.js`);assert.equal(s.split('.click(').length,2,f);assert.ok(s.includes(clic),f);assert.doesNotMatch(s,/fetch\(|\.submit\(|dispatchEvent|XMLHttpRequest/,f);}
  // IKE: un solo lugar hace clic, y nunca nombra un botón que cambie el pedido.
  const ike=read('extension-pedidos/ike-portal.js');assert.match(ike,/ir\('\/auxservices'\)/,'el operador no tiene Depósitos en el menú');assert.doesNotMatch(ike,/\/deposits/);assert.equal(ike.split('.click(').length,2);assert.doesNotMatch(ike,/fetch\(|\.submit\(|XMLHttpRequest|location\.(reload|assign)|aceptar|procesar|editar|nueva|rechazar|cancelar|guardia/i);
  assert.doesNotMatch(read('extension-pedidos/wayla-portal.js'),/fetch\(|location\.(reload|assign)/);
});
test('la descarga de AuxiliOS es la extensión tal cual, y la versión coincide',()=>{
  const dir=path.join(__dirname,'..','extension-pedidos'),archivos=fs.readdirSync(dir),zip=fs.readFileSync(path.join(__dirname,'..','descargas','auxilios-extension.zip'));
  assert.equal(zip.readUInt16LE(zip.length-12),archivos.length);
  for(const f of archivos)assert.ok(zip.includes(fs.readFileSync(path.join(dir,f)))&&zip.includes(Buffer.from(f)),`${f}: rehacer con npm run extension`);
  const X=require('../extension-instalar-v1.js');
  assert.equal(X.VERSION,JSON.parse(read('extension-pedidos/manifest.json')).version);
  assert.deepEqual([X.estado(undefined),X.estado(''),X.estado('0.5.9'),X.estado(X.VERSION),X.estado('0.10.0')],['falta','vieja','vieja','lista','lista']);
  assert.equal(X.sirve('Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36'),true);
  assert.equal(X.sirve('Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile Safari/537.36'),false);
});
test('24siete: una oferta no se carga hasta que la confirman, y las perdidas no aparecen',()=>{
  const p=estado=>({order_id:'1',order_number:'56700',portal:'24SIETE',company_id:'c',first_seen_at:'2026-12-28T16:00:00Z',data:{estado,patente:'AB123CD',origen:'CALLE 8 776',destino:'CALLE 9 1'}});
  assert.equal(P.estado(p('Pendiente cotizar')).label,'Para cotizar');
  assert.equal(P.estado(p('Cotizada')).label,'Cotizado');
  assert.equal(P.estado(p('Confirmada')).label,'Listo para cargar');
  assert.equal(P.estado({...p('Confirmada'),company_id:null}).nota,'Falta crear la prestadora 24siete en AuxiliOS');
  assert.deepEqual(['Perdida','Negativo','Confirmada'].map(e=>P.oferta(p(e))),['cerrada','cerrada','']);
  assert.equal(Claims.fase('Pend confirmación'),'oferta');assert.equal(Claims.fase('Confirmada'),'confirmado');
  assert.equal(Claims.fecha('28/12/2026 14:05'),'2026-12-28T14:05:00-03:00');
  const ahora=Date.parse('2026-12-28T16:00:00Z');
  assert.equal(P.alertas([{portal:'WAYLA',session_ok:true,last_read_at:'2026-12-27T16:00:00Z'}],ahora).length,0);
  assert.equal(P.alertas([{portal:'WAYLA',session_ok:true,last_read_at:'2026-12-28T15:00:00Z'}],ahora).length,1);
});
test('IKE: base, demora, peajes y móvil salen de la hoja, y la patente se completa sólo si coincide',()=>{
  const c={numero:'Nº EXP. 900101-1',vehiculo:'FORD KA 2019, NEGRO',matricula:'AD***SR, 2357-AD708SR',averia:'Remolque',asistido:'Ana Prueba',telefono:'+5492215550000',cobertura:'Extracciones: Sin cobertura Maniobras: Limitada a 57.163 $ Peajes: Ilimitada',
    recogida:'C. 1 &amp; C. 2, B1900 La Plata, Provincia de Buenos Aires, Argentina',notaRecogida:'portón verde',entrega:'Taller Uno, Libertad 1772, B1602 Florida, Provincia de Buenos Aires, Argentina',
    ejecucion:'Servicio carretero Origen depósito: Base Piñeyro Demora propuesta de 90 minutos Usuario: X',movil:'Grúa Movil 116 (M116)',pasos:[{cuando:'29/12/26 23:50',que:'En subasta'},{cuando:"23:55+8'",que:'Aceptado proveedor'},{cuando:'00:40',que:'Localizado'}],notas:['viaja sola'],formulario:[['¿Las ruedas giran? *','Sí'],['Comentarios (opcional)','']]};
  const p=Ike.pedido(c),d=p.datos;
  assert.deepEqual([p.portal,p.numero,p.derivado,d.prometida,d.llegada],['IKE','900101-1','2026-12-29T23:55:00-03:00','2026-12-30T04:25:00.000Z','00:40']);
  assert.deepEqual([d.patente,d.vehiculo,d.anio,d.color,d.telefono,d.movil_asignado,d.zona,d.peaje],['AD708SR','FORD KA','2019','NEGRO','2215550000','M116','Base Piñeyro','Ilimitada']);
  assert.deepEqual([d.origen,d.origen_localidad,d.destino,d.destino_localidad,d.referencia,d.referencia_servicio],['C. 1 & C. 2','La Plata','Libertad 1772','Florida','Origen: portón verde. Destino: Taller Uno','Las ruedas giran: Sí']);
  assert.equal(Ike.patente('AE***CQ, 1-AD708SR'),'AE***CQ');assert.equal(Ike.patente('NLO***, 2054-NLO449'),'NLO449');
  assert.deepEqual(Ike.direccion('Av. Siempreviva 742, C1000AAA Cdad. Autónoma de Buenos Aires, Argentina'),{calle:'Av. Siempreviva 742',localidad:'Ciudad Autónoma de Buenos Aires',provincia:'',lugar:''});
  assert.equal(Ike.direccion('Calle 80, Provincia de Buenos Aires, Argentina').localidad,'');
  assert.deepEqual(['Pendiente proveedor','Aceptado proveedor','En reparación','Finalizado','Anulado'].map(Ike.fase),['subasta','curso','curso','terminado','']);
  assert.deepEqual(['Aceptado proveedor','Aceptado','Localizado'].map(estado=>P.enPortal({estado},'IKE')),['libre','asignado','llegada']);assert.equal(P.enPortal({estado:'ACEPTADO'},'SOS'),'libre');
  assert.deepEqual(['Ilimitada','Sin cobertura','Limitada a 57.163 $'].map(P.formatoPeajes),['provider_roundtrip','customer_roundtrip','']);
  const s={portal:'IKE',order_id:'1',order_number:'1-1',company_id:'c',first_seen_at:'2026-12-30T13:00:00Z',data:{estado:'En subasta'}};
  assert.equal(P.oferta(s),'cotizar');assert.equal(P.estado(s).label,'En subasta');assert.match(P.estado(s).nota,/demora en Nexus/);
  assert.equal(P.oferta({...s,data:{estado:'Aceptado proveedor'}}),'');assert.equal(P.enSubasta({...s,portal:'SOS'}),false);
  const bases=[{base_id:1,name:'Base Pìñeyro'},{base_id:2,name:'Base La Plata'}];assert.equal(P.basePortal(bases,'Base Piñeyro').id,1);assert.equal(P.basePortal(bases,'Base Pinamar'),null);assert.equal(P.basePortal(bases,''),null);
  assert.equal(P.demoraPrometida({derived_at:p.derivado,data:d}),90);
});
test('el vencimiento de un servicio cargado sale del portal, sólo mientras no terminó',async()=>{
  const {db}=await base();await db.exec(read('migrations/20261230120000_pedidos_entrantes_vencimiento_v1.sql'));
  const q=async()=>(await db.query('select public.list_inbound_due_v1() r')).rows[0].r;
  const co=(await db.query("select company_id from public.companies where upper(btrim(coalesce(trade_name,legal_name)))='SOS' limit 1")).rows[0].company_id;
  await db.query("insert into public.inbound_service_orders(portal,order_number,derived_at,data) values('SOS','20261230300001','2026-12-30T12:42:00Z','{\"prometida\":\"2026-12-30T13:48:00.000Z\"}')");
  assert.deepEqual(await q(),{});
  const id=(await db.query("insert into public.operator_services(company_id,service_order_number,status) values($1,' 20261230300001','assigned') returning service_id",[co])).rows[0].service_id;
  const r=(await q())[id];assert.equal(r.portal,'SOS');assert.equal(r.vence,'2026-12-30T13:48:00.000Z');assert.equal(Date.parse(r.desde),Date.parse('2026-12-30T12:42:00Z'));
  await db.query("update public.operator_services set status='completed'");assert.deepEqual(await q(),{});
  await db.close();
});
test('IKE sin localidad: la dirección de Google se ofrece, pero la confirma una persona',async()=>{
  const D=require('../direcciones-v1.js'),mapa=t=>({buscar:async()=>[{mainText:'Calle 80',secondaryText:'Provincia de Buenos Aires',placeId:'x'}],punto:async()=>({texto:t,id:'x',lat:-34.9,lng:-58})}),sit={calle:'Calle 80',localidad:'',texto:'Calle 80'};
  assert.equal((await D.reconocer(sit,'Provincia de Buenos Aires','','',mapa('Calle 80, Provincia de Buenos Aires, Argentina'))).nivel,'probable');
  assert.equal(await D.reconocer(sit,'Provincia de Buenos Aires','','',mapa('Calle 80, Necochea, Provincia de Buenos Aires, Argentina')),null);
});
test('Wayla: lee por títulos y no inventa',()=>{
  const p=Wayla.pedido({orden:'#A-10234',creacion:'28/12/2026 14:05',origen:'Calle 7 850, La Plata, Buenos Aires',destino:'---',km:'12 km',tipodeasistencia:'Remolque',vehiculo:'Ford Ka (AB 123 CD)',estado:'Asignada'});
  assert.deepEqual([p.numero,p.datos.patente,p.datos.vehiculo,p.datos.origen,p.datos.origen_localidad,p.datos.kms,'destino' in p.datos],['A-10234','AB123CD','Ford Ka','Calle 7 850','La Plata','12',false]);
  assert.equal(Wayla.pedido({orden:'x'}),null);
});
test('dice qué quedó sin validar',()=>{
  const d={company_id:'1',primary_concept_id:'2',origin_lat:-34,destination_lat:-35,billing_base_id:'3',estimated_distance_km:10};
  assert.deepEqual(P.sinValidar({data:d}),[]);
  assert.deepEqual(P.sinValidar({data:{...d,destination_lat:''}}),['la dirección de destino']);
  assert.deepEqual(P.sinValidar({data:{...d,destination_lat:''},items:[{concept_id:'2',single_address:true}]}),[]);
  assert.deepEqual(P.sinValidar({data:{...d,estimated_distance_km:0}}),['los kilómetros']);
});

const COMPLETO=[['SERVICIO: 20261227301381','h'],['- FECHA: 27/12/2026','h'],['Datos del cliente','t1'],['Titular:','a'],['PRUEBA ANA','b'],['Patente:','c'],['ABC1XXX','d'],['Marca:','e'],['PEUGEOT 207 COMPACT','f'],['Modelo:','g'],['2013','g2'],['Color:','i'],['Teléfono del cliente:','k'],['2215550101','l'],
 ['Origen','m'],['Destino','n'],['Provincia:','o'],['BUENOS AIRES','p'],['Provincia:','q'],['BUENOS AIRES','r'],['Localidad:','s'],['LA PAZ','t'],['Localidad:','u'],['VILLA ELVIRA','v'],['Calle / Altura:','w'],['ÁREA DE SERVICIOS 10','x'],['Calle / Altura:','y'],['CALLE 10 2330','z'],
 ['Referencia de Localización:','a1'],['Referencia de Origen REFERENCIA: en la estación','a2'],['Referencia de Destino REFERENCIA: entre 79 y 80','a2'],['Referencia de Servicio:','a3'],['Datos adicionales del servicio','a4'],['Diagnóstico:','a5'],['GRUA','a6'],['Peaje:','a7'],['Sin cargo.','a8'],['Otro texto','a9']].map(([t,celda])=>({t,celda}));
test('«Servicio Completo»: titular, destino exacto y referencias, sin mezclar origen y destino',()=>{
  const r=Sos.completoDeTextos(COMPLETO),d=r.datos;assert.equal(r.numero,'20261227301381');
  assert.deepEqual([d.cliente,d.origen,d.origen_localidad,d.destino,d.destino_localidad,d.destino_provincia,d.anio,d.peaje],['PRUEBA ANA','ÁREA DE SERVICIOS 10','LA PAZ','CALLE 10 2330','VILLA ELVIRA','BUENOS AIRES','2013','Sin cargo.']);
  assert.match(d.referencia,/estación.*entre 79 y 80$/);assert.equal('color' in d,false);assert.equal('referencia_servicio' in d,false);
  const uno=Sos.completoDeTextos(COMPLETO.filter(x=>!['y','z'].includes(x.celda))).datos;assert.equal('origen' in uno||'destino' in uno,false,'con una sola calle no se adivina de quién es');
  assert.equal(Sos.completoDeTextos([{t:'Servicio: 20261227301381',celda:'a'}]),null);
});
test('la base sugerida sale sólo de las habilitadas para la prestadora y no pisa la que eligió el operador',async()=>{
  const B={base_id:'e',name:'Etcheverry',latitude:-35.0745,longitude:-58.0816},puestas=[];globalThis.cambiarBaseServicio=async id=>{puestas.push(id);};
  const w=(bases,base='')=>({portalAuto:{},context:{bases},data:{origin_lat:-34.92,origin_lng:-57.95,billing_base_id:base}});
  try{await P.origenListo(w([B]));await P.origenListo(w([]));await P.origenListo(w([B],'otra'));}finally{delete globalThis.cambiarBaseServicio;}
  assert.deepEqual(puestas,['e'],'La Plata queda más cerca, pero no está habilitada');
});
test('la etiqueta de la base compara sólo las habilitadas',()=>{
  const B=[['p','Pinamar',-37.1,-56.88],['e','Etcheverry',-35.0745,-58.0816],['l','La Plata',-34.9383,-57.973]].map(([base_id,name,latitude,longitude])=>({base_id,name,latitude,longitude}));
  const e=(base,bases=B,lat=-34.92)=>P.etiquetaBase({context:{bases},data:{billing_base_id:base,origin_lat:lat,origin_lng:-57.95}});
  assert.deepEqual(['l','e','p'].map(b=>e(b).texto.split(' · ')[0]),['Más cercana','2.ª más cercana','Más lejana']);
  assert.equal(e('e',B.slice(0,2)).nivel,'cerca','sin La Plata habilitada, Etcheverry es la más cercana');
  assert.deepEqual([e(''),e('l',[B[2]]),e('l',B,'')],[null,null,null]);
});
test('la dirección se pone sola únicamente si es la misma y hay una sola',()=>{
  const s=(mainText,secondaryText)=>({mainText,secondaryText}),d={calle:'CALLE 10 2330',localidad:'VILLA ELVIRA'},LP='La Plata, Provincia de Buenos Aires, Argentina';
  assert.equal(P.direccionSegura(d,[s('C. 10 2330','Berisso, Provincia de Buenos Aires'),s('C. 10 2330',LP)]),1);
  for(const l of [[s('C. 10 233',LP)],[s('Diag. 10 2330',LP)],[s('C. 10 bis 2330',LP)],[s('C. 110 2330',LP)],[s('C. 10',LP)],[s('C. 10 2330',LP),s('Calle 10 2330','Villa Elvira')],[]])assert.equal(P.direccionSegura(d,l),-1,JSON.stringify(l));
  assert.equal(P.direccionSegura({calle:'ÁREA DE SERVICIOS 10',localidad:'LA PAZ'},[s('Área de Servicio','La Paz, Entre Ríos')]),-1);
  assert.equal(P.direccionSegura({calle:'AV SAN MARTIN 632',localidad:'BERNAL'},[s('Av. Gral. San Martín 632','Bernal, Provincia de Buenos Aires')]),0);
});
test('tipo de servicio y base sugeridos',()=>{
  const it=(name,x={})=>({concept_id:name,name,can_be_primary:true,available:true,has_price:true,...x}),I=[it('Liviano'),it('Semipesado'),it('UML',{single_address:true})];
  const d={vehiculo:'FORD RANGER 3.2',origen:'CALLE 1 20',origen_localidad:'LA PLATA · PC1',destino:'CALLE 2 30',destino_localidad:'LA PLATA'},t=x=>P.tipoSugerido({...d,...x},I)?.id;
  assert.deepEqual([t({}),t({vehiculo:'FIAT CRONOS'}),t({destino:'Calle 1 20'}),t({vehiculo:'BAJAJ BOXER 150'}),t({vehiculo:'PEUGEOT BOXER 1.9'})],['Semipesado','Liviano','UML','Liviano','Semipesado']);
  assert.deepEqual([t({destino:''}),t({diagnostico:'ASISTENCIA AL VIAJERO'}),t({vehiculo:''}),P.tipoSugerido(d,[it('Semipesado',{has_price:false})])],[undefined,undefined,undefined,null]);
  const B=[{base_id:'e',name:'Etcheverry',latitude:'-35.0745',longitude:'-58.0816'},{base_id:'l',name:'La Plata',latitude:'-34.9383',longitude:'-57.973'}];
  assert.equal(P.baseCercana(B,-34.92,-57.95).id,'l');assert.equal(P.baseCercana(B,'',''),null);assert.equal(P.baseCercana([...B,{base_id:'x',latitude:null,longitude:null}],-34.92,-57.95),null);
});

const AM={identifier:'_BPC4400001-1',empresa:'Cardinal',horainicio:'2026/12/28 11:53',localidad:'? Melchor Romero',patente:'AB-123-CD',vehiculo:'Ranger / FORD',desperfecto:'Sistema eléctrico'};
const AMD={ubicacion:'Provincia de Buenos Aires == Melchor Romero == Calle 172  & Calle 529, Melchor Romero, Partido de La Plata, Buenos Aires, Melchor Romero == CALLE 530 / CALLE 171 Y CALLE 172*-*',destino:'Provincia de Buenos Aires == San Carlos == AV 44 2017, La Plata, Buenos Aires, San Carlos == 9h a 18h.',titular:'PRUEBA ANA',telefono:'—',tiposervicioinicial:'Vehículos / REMOLQUE',observaciones:'Llave en guantera Cia.Origen: x | Geo.DiagnosticoOrigen: y'};
test('lector de Cardinal: la lista trae lo que muestra y el detalle completa',()=>{
  const l=Asist.pedido(AM);assert.deepEqual([l.portal,l.numero,l.derivado],['CARDINAL','4400001-1','2026-12-28T11:53:00-03:00']);
  assert.deepEqual(l.datos,{patente:'AB-123-CD',vehiculo:'FORD Ranger',origen_localidad:'Melchor Romero',diagnostico:'Sistema eléctrico'});
  const d=Asist.pedido({...AM,...AMD,identifier:'',cod:'4400001-1'}).datos;
  assert.deepEqual([d.origen,d.origen_localidad,d.origen_provincia,d.destino,d.destino_localidad],['Calle 172 & Calle 529','Melchor Romero','Provincia de Buenos Aires','AV 44 2017','San Carlos']);
  assert.equal('telefono' in d,false);assert.equal(d.observaciones,'Llave en guantera');assert.equal(d.referencia,'Origen: CALLE 530 / CALLE 171 Y CALLE 172. Destino: 9h a 18h.');
  assert.equal(Asist.pedido({...AM,empresa:'Otra'}),null);assert.equal(Asist.pedido({...AM,identifier:'x'}),null);assert.deepEqual(Asist.direccion('Sin Destino'),{});
});
test('lector de Cardinal: las coordenadas de la lista, sólo si son un punto',()=>{
  const g=(a,b)=>{const d=Asist.pedido({...AM,origengeo:a,destinogeo:b}).datos;return [d.origen_geo,d.destino_geo];};
  assert.deepEqual(g('-34.9,-57.9,-34.9,-57.9','-35.0123456789,-58.1,-35.0,-58.1'),['-34.900000,-57.900000','-35.012346,-58.100000']);
  assert.deepEqual(g(',,,','[object Object]'),[undefined,undefined]);
});
test('lector de Cardinal: lee aunque el operador haya ocultado «Empresa» e «Identifier»',()=>{
  const celda=(t,tagName='TD')=>({textContent:t,tagName}),doc=(titulos,...filas)=>({querySelectorAll:q=>q==='table'?[{querySelectorAll:()=>titulos.map(t=>celda(t,'TH')),rows:[{cells:titulos.map(t=>celda(t,'TH'))},...filas.map(f=>({cells:f.map(x=>celda(x))}))]}]:[]});
  const d=doc(['Movil','HoraInicio','Patente','CodAutorizacion'],['Movil 1','2026/12/28 11:53','AB-123-CD','4400001-1'],['','2026/12/28 12:00','AC-456-EF','4400002-1']);
  assert.deepEqual(Asist.leerLista(d,{}),[]);assert.deepEqual(Asist.sinEmpresa(d,{}),['4400001-1','4400002-1']);
  const l=Asist.leerLista(d,{'4400001-1':'Cardinal','4400002-1':'Otra'});
  assert.deepEqual([l.length,l[0].numero,l[0].datos.patente,l[0].datos.estado,l[0].datos.movil_asignado],[1,'4400001-1','AB-123-CD','ASIGNADO','Movil 1']);
  assert.deepEqual(Asist.sinEmpresa(d,{'4400001-1':'Cardinal','4400002-1':'Otra'}),[]);
  assert.equal(Asist.celdaPedido(d,'4400002-1').textContent,'AC-456-EF');assert.equal(Asist.celdaPedido(d,'9999999-1'),null);
  const v=doc(['Identifier','Empresa','Movil','Patente'],['_BPC4400003-1','Cardinal','','AD']);
  assert.deepEqual([Asist.leerLista(v)[0].numero,Asist.sinEmpresa(v,{}).length],['4400003-1',0]);
  assert.equal(Asist.leerLista(doc(['Unidad','Chofer'],['M1','X'])),null);
});
test('un pedido de Cardinal: estado, tipo y campos',()=>{
  const p=x=>({portal:'CARDINAL',order_number:'4400001-1',data:Asist.pedido({...AM,...x}).datos}),I=[{concept_id:'u',name:'UML',single_address:true},{concept_id:'s',name:'Semipesado'}].map(x=>({...x,can_be_primary:true,available:true,has_price:true}));
  assert.deepEqual([P.estado(p({})).label,P.estado(p(AMD)).label,P.estado(p(AMD)).nota],['Nuevo','Listo para cargar','']);
  const local=p({...AMD,destino:'Sin Destino',tiposervicioinicial:'Vehículos / MECANICA LIGERA'});assert.equal(P.estado(local).nota,'');
  assert.deepEqual([P.tipoSugerido(local.data,I).id,P.tipoSugerido(p(AMD).data,I).id],['u','s']);
  const c=P.campos(p(AMD));assert.deepEqual([c.service_order_number,c.vehicle_make,c.vehicle_model,c.vehicle_plate],['4400001-1','FORD','Ranger','AB123CD']);
  const m=P.campos({order_number:'1',data:{vehiculo:'MERCEDES BENZ SPRINTER'}});assert.deepEqual([m.vehicle_make,m.vehicle_model],['MERCEDES BENZ','SPRINTER']);
  assert.equal(P.viaTexto('CARDINAL'),'Portal Cardinal');assert.match(P.alertas([{portal:'CARDINAL',session_ok:true}],Date.now())[0],/Asignador/);
});
test('reconoce la dirección aunque Google la abrevie, y no la confunde con otra',()=>{
  const PB=', Provincia de Buenos Aires',va=(calle,localidad,mainText,zona)=>P.direccionSegura({calle,localidad},[{mainText,secondaryText:zona}]);
  for(const x of [['INTENDENTE CELESTINO GALVÁN 1106','LUIS GUILLON','Int. Celestino Galván 1106','Luis Guillon'+PB],['AVENIDA V. FAIR 337','MONTE GRANDE','Vicente Fair 337','Monte Grande'+PB],['PASEO 128 1189','VILLA GESELL','P.º. 128 1189','Villa Gesell'+PB],['LOS LAURELES - 502 2534','Gobernador Costa','Los Laureles 2534','Gdor. Costa'+PB],['Calle 149 1100 & Calle 13','Berisso','C. 149 & C. 13','Berisso'+PB],['AV PUEYRREDON (ESQUINA VALENTIN GOMEZ)','Ciudad Autónoma de Buenos Aires','Av. Pueyrredón & Valentín Gómez','Buenos Aires'],['PRESIDENTE CARLOS PELLEGRINI 1','GENERAL MADARIAGA','Carlos Pellegrini 1','General Juan Madariaga'+PB]])assert.equal(va(...x),0,x[0]);
  for(const x of [['PASEO 128 1189','VILLA GESELL','Av. 128 1189','Villa Gesell'+PB],['V. LOPEZ 337','MONTE GRANDE','Vicente Fair 337','Monte Grande'+PB],['J. PEREZ 100','LANUS','Juan Gomez 100','Lanus'+PB],['AV PUEYRREDON 100','Ciudad Autónoma de Buenos Aires','Av. Pueyrredón 100','San Martín, Buenos Aires'],['Calle 149 1100 & Calle 13','Berisso','C. 1100 & C. 13','Berisso'+PB]])assert.equal(va(...x),-1,x[0]);
});
test('sin altura o con la calle sola no se da por validada',()=>{
  const s=(mainText,z)=>[{mainText,secondaryText:z+', Provincia de Buenos Aires'}];
  for(const x of [['RUTA 74','General Madariaga','RP74'],['RUTA 74 0','General Madariaga','Ruta 74'],['PASEO 128','Villa Gesell','Paseo 128'],['DIAG 74','La Plata','Diag. 74']])assert.equal(P.direccionSegura({calle:x[0].replace(/ 0$/,''),localidad:x[1]},s(x[2],x[1])),-1,x[0]);
  const c={calle:'CALLE 467 158',localidad:'MELCHOR ROMERO'};
  assert.deepEqual([P.tieneAltura(c,'C. 467, Melchor Romero, Provincia de Buenos Aires'),P.tieneAltura(c,'C. 467 158, B1896 La Plata'),P.tieneAltura({calle:'Calle 1 & Calle 2'},'C. 1')],[false,true,true]);
  const e={calle:'Calle 149 & Calle 13'};
  assert.deepEqual([P.tieneAltura(e,'Melchor Romero, Provincia de Buenos Aires'),P.tieneAltura(e,'Cambaceres & Perseverancia, B1923 Berisso')],[false,true]);
  const z={localidad:'GENERAL MADARIAGA'};
  assert.deepEqual(['Mendoza, Morón, Buenos Aires Province','Ruta 74, General Juan Madariaga, Buenos Aires'].map(secondaryText=>P.enZona(z,{secondaryText})),[false,true]);
});
test('la referencia del portal: separa origen y destino, y corrige una esquina cargada como altura',()=>{
  const sos={referencia:'Referencia de Origen REFERENCIA: ruta 11 mano a ostende > fte a casino > Referencia de Destino REFERENCIA: ESQ BUENOS AIRES>'},car={referencia:'Origen: E/ 12 Y 13. Destino: E/ 43 Y 44 // TALLER//'};
  assert.deepEqual(['origen','destino'].map(l=>P.referenciaDe(sos,l)),['ruta 11 mano a ostende > fte a casino','ESQ BUENOS AIRES']);
  assert.deepEqual(['origen','destino'].map(l=>P.referenciaDe(car,l)),['E/ 12 Y 13','E/ 43 Y 44 // TALLER//']);
  assert.deepEqual(['origen','destino'].map(l=>P.referenciaDe({referencia:'SIN MARCAS'},l)),['SIN MARCAS','']);
  const l=(referencia,origen='CALLE 467 158')=>P.lugarDe({origen,origen_localidad:'MELCHOR ROMERO',referencia},'origen').calle;
  assert.deepEqual([l('CTE> CORRIGE ORIGEN 467 ESQ 158> VHC EN Calle>'),l('467 ESQ 160'),l('1467 ESQ 158'),l('')],['Calle 467 & Calle 158','CALLE 467 158','CALLE 467 158','CALLE 467 158']);
});
test('si Google no la encuentra, pregunta de otra forma',()=>{
  const PB='Provincia de Buenos Aires';
  assert.deepEqual(P.consultas({calle:'Calle 172 & Calle 529',localidad:'Melchor Romero',texto:'Calle 172 & Calle 529, Melchor Romero'},PB,''),['Calle 172 & Calle 529, Melchor Romero, '+PB,'Calle 172 & Calle 529, La Plata, '+PB,'Calle 529 & Calle 172, La Plata, '+PB]);
  assert.equal(P.consultas({calle:'RUTA 11 398',localidad:'VALERIA DEL MAR',texto:'x'},'BUENOS AIRES','ruta 11 mano a ostende > fte a casino valeria > vhc en ruta')[1],'casino valeria, VALERIA DEL MAR, BUENOS AIRES');
  assert.equal(P.consultas({calle:'RUTA 74',localidad:'MADARIAGA',texto:'x'},'','ESTACION DE SERV AXION')[1],'ESTACION DE servicio AXION, MADARIAGA');
  assert.equal(P.consultas({calle:'CALLE 10 2330',localidad:'LA PLATA',texto:'x'},'','e/ 5 y 6').length,1);
  assert.equal(P.pista({portalAuto:{donde:'SOS',pistas:{origin:'ESTACION'}}},'origin'),'SOS indica: ESTACION');assert.equal(P.pista({},'origin'),'');
});
test('las indicaciones de SOS van una por renglón',()=>{
  assert.equal(P.observaciones({referencia_servicio:'HORA HASTA: 16:00 LLAVES DEL VEHICULO: SI RECIBE VEHICULO: TALLER TELEFONO RECIBE VEHICULO: 1100'}),'Referencia de servicio:\nHORA HASTA: 16:00\nLLAVES DEL VEHICULO: SI\nRECIBE VEHICULO: TALLER\nTELEFONO RECIBE VEHICULO: 1100');
  assert.equal(P.campos({order_number:'1',data:{vehiculo:'VW FOX 1.6'}}).vehicle_make,'VOLKSWAGEN');
});
test('una esquina sólo coincide con la misma esquina',()=>{
  const s=mainText=>({mainText,secondaryText:'La Plata, Provincia de Buenos Aires, Argentina'}),d={calle:'Calle 607 & Calle 10',localidad:'La Plata'};
  assert.equal(P.direccionSegura(d,[s('C. 607 10'),s('C. 10 & C. 607')]),1);
  for(const l of [[s('C. 607 10')],[s('C. 607 & C. 11')],[s('C. 607 & C. 10'),s('C. 10 y C. 607')]])assert.equal(P.direccionSegura(d,l),-1);
  assert.equal(P.direccionSegura({calle:'CALLE 607 10',localidad:'LA PLATA'},[s('C. 607 & C. 10')]),-1);
});

test('estado, móvil y hora prometida del portal',()=>{
  const f={numero:'20261228302968',derivado:'12:35',asignado:'13:50',llegada:'14:53',demora:'-107',movil:'3388',estado:'LLEGADA'},A=Date.parse('2026-12-28T18:07:00Z');
  const d=(x,t=A)=>{const r=Sos.pedidoDeFila({...f,...x},t);return{...r,derived_at:r.derivado,data:r.datos,portal:'SOS'};};
  assert.equal(P.demoraPrometida(d({})),30,'al llegar el contador se detiene');
  assert.equal(P.demoraPrometida(d({derivado:'15:01',llegada:'',demora:'70',estado:'ASIGNADO'})),75);
  assert.equal(P.demoraPrometida(d({derivado:'23:50',llegada:'00:40',demora:'-20'})),30,'cruza la medianoche');
  assert.equal(P.demoraPrometida(d({demora:''})),0);
  assert.deepEqual(P.reloj(d({}),A),{nivel:'danger',texto:'Arribado en SOS 14:53, sin cargar'});
  assert.deepEqual(P.reloj(d({derivado:'13:22',llegada:'',demora:'16',estado:'ASIGNADO'}),A),{nivel:'info',texto:'Asignado, vence en 16 min'});
  assert.deepEqual(P.reloj(d({derivado:'13:22',llegada:'',demora:'-70',estado:'ASIGNADO'}),A),{nivel:'danger',texto:'Demora vencida hace 1 h 10 min'});
  assert.match(P.reloj(d({llegada:'',estado:'ACEPTADO'}),A).texto,/^Espera/);
  const c=Asist.pedido({...AM,movil:'Movil 120',horaprometida:'2026/12/28 12:38',horallegada:''},true).datos;assert.deepEqual([c.estado,c.movil_asignado,c.prometida],['ASIGNADO','Movil 120','2026-12-28T12:38:00-03:00']);
  assert.equal(P.demoraPrometida({derived_at:'2026-12-28T11:53:00-03:00',data:c}),45);assert.equal(Asist.pedido({...AM,movil:'',horallegada:''},true).datos.estado,'SIN ASIGNAR');
  assert.equal('estado' in Asist.pedido({...AM,identifier:undefined,cod:'4400001-1'}).datos,false);
  const {firme}=require('../extension-pedidos/pedidos-comun.js');assert.equal(firme({prometida:'2026-12-28T15:00:00Z'},{prometida:'2026-12-28T15:01:00Z'}).prometida,'2026-12-28T15:00:00Z');
});
test('formato de peajes: igual que lo cargan hoy los operadores',()=>{
  const t={customer_roundtrip:['IDA y VUELTA a cargo del Cliente','Ida y Vuelta a cargo del cliente.','A cargo del socio'],provider_roundtrip:['Sin cargo.','Peajes a cargo de SOS.','Ida y vuelta a cargo de SOS.','no abona, son a cargo de sos (ida y vuelta)'],mixed_manual:['Ida a cargo del cliente / Vuelta sin cargo.','Ida cargo del cliente / vuelta a cargo de S.O.S.'],'':['','cargado socio','Abona solo peajes de ida.','Ida a cargo del cliente, vuelta sin cargo']};
  for(const [k,l] of Object.entries(t))for(const x of l)assert.equal(P.formatoPeajes(x),k,x);
});

/* SOS de mentira: la selección es una para toda la sesión, como en el portal. */
function sosFalso(elegido,x={}){
  const f={elegido,posts:[],pedidos:['20261228300001','20261228300002','20261228300003']};
  f.doc=()=>({grilla:true,elegido:f.elegido,querySelectorAll:q=>/hidden/.test(q)?[{name:'__VIEWSTATE',value:'v&='},{name:'__EVENTTARGET',value:''}]:f.pedidos.map((n,i)=>({value:n,getAttribute:()=>x.onclick||`javascript:__doPostBack('gv','Select$${i}')`}))});
  f.pedir=async(url,cuerpo)=>{if(x.cae&&f.posts.length>=x.cae)throw new Error('red');if(/Servicio/.test(url))return{hoja:f.elegido};if(cuerpo){f.posts.push(cuerpo);f.elegido=f.pedidos[Number(new URLSearchParams(cuerpo).get('__EVENTARGUMENT').split('$')[1])];}return f.doc();};
  f.P={leerGrilla:d=>d.grilla?[]:null,leerDetalle:d=>d.elegido?{numero:d.elegido,datos:{}}:null,leerCompleto:d=>d.hoja?{numero:d.hoja,datos:{completo:'si'}}:null};return f;
}
test('«Servicio Completo» solo: lee cada pedido y deja seleccionado el que estaba',async()=>{
  const f=sosFalso('20261228300002'),r=await SosC.traer(['20261228300001','20261228300003'],f);
  assert.deepEqual(r.leidos.filter(d=>d.datos.completo).map(d=>d.numero),['20261228300001','20261228300003']);assert.equal(r.restaurado,true);assert.equal(f.elegido,'20261228300002');
  assert.equal(new URLSearchParams(f.posts[0]).get('__VIEWSTATE'),'v&=');
  const mismo=sosFalso('20261228300002');await SosC.traer(['20261228300002'],mismo);assert.equal(mismo.posts.length,0,'el ya seleccionado no se toca');
  const cae=sosFalso('20261228300002',{cae:1}),c=await SosC.traer(['20261228300001'],cae);assert.equal(c.restaurado,false,'si no pudo volver, avisa para recargar');
  for(const onclick of ["__doPostBack('btnOpc1','')","asignar(1)"]){const o=sosFalso('',{onclick}),z=await SosC.traer(['20261228300001'],o);assert.equal(o.posts.length,0);assert.equal(z.leidos.length,0);}
});

const SETUP=`create role anon;create role authenticated;create schema auth;create schema app_private;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('t.uid',true),'')::uuid$$;
create function app_private.current_auxilios_role() returns text language sql as $$select current_setting('t.role',true)$$;
create table public.users(user_id uuid,full_name text);insert into public.users values('11111111-1111-1111-1111-111111111111','Ana Prueba');
create table public.companies(company_id uuid primary key default gen_random_uuid(),trade_name text,legal_name text,status text default 'active',is_test boolean default false,created_at timestamptz default now());
create table public.operator_services(service_id uuid default gen_random_uuid(),company_id uuid,service_order_number text,status text default 'pending',created_at timestamptz default now());
create table public.driver_service_intakes(intake_id uuid default gen_random_uuid(),linked_service_id uuid,created_at timestamptz default now());
insert into public.companies(trade_name,legal_name) values('SOS','Sos'),('Cardinal','Cardinal');`;
async function base(){const db=new PGlite();await db.exec(SETUP);for(const m of ['20261228170000_pedidos_entrantes_v1','20261228190000_pedidos_entrantes_v2','20261228200000_pedidos_entrantes_tomado_v1','20261228210000_pedidos_entrantes_portales_v3'])await db.exec(read(`migrations/${m}.sql`));
  const como=r=>db.query(`select set_config('t.role',$1,false),set_config('t.uid','11111111-1111-1111-1111-111111111111',false)`,[r]);await como('operador');
  return{db,como,guardar:(o,p=[])=>db.query('select public.save_inbound_orders_v1($1,$2) r',[JSON.stringify(o),JSON.stringify(p)]),listar:async()=>(await db.query('select public.list_inbound_orders_v1() r')).rows[0].r};}
test('SQL: un pedido de Cardinal se guarda con su empresa y sale al cargar el servicio',async()=>{
  const {db,guardar,listar}=await base();await guardar([Asist.pedido({...AM,...AMD})]);
  const o=(await listar()).orders[0];assert.equal(o.order_number,'4400001-1');assert.equal(o.data.tipo,'Vehículos / REMOLQUE');assert.ok(o.company_id);
  await db.query(`insert into public.operator_services(company_id,service_order_number) select company_id,'4400001-1' from public.companies where trade_name='Cardinal'`);assert.equal((await listar()).orders.length,0);
});
test('SQL: un portal con números en el nombre, con y sin la prestadora creada',async()=>{
  const {db,guardar,listar}=await base(),p={portal:'24SIETE',numero:'56700',datos:{estado:'Confirmada'}};await guardar([p]);
  let o=(await listar()).orders[0];assert.equal(o.portal,'24SIETE');assert.equal(o.company_id,null);assert.equal(o.loaded_in,null);
  await db.query(`insert into public.companies(company_id,trade_name) values('99999999-9999-9999-9999-999999999999','24 Siete')`);
  o=(await listar()).orders[0];assert.equal(o.company_id,'99999999-9999-9999-9999-999999999999');
  await db.query(`insert into public.operator_services(company_id,service_order_number) values('99999999-9999-9999-9999-999999999999','56700')`);assert.equal((await listar()).orders.length,0);
});
test('SQL: avisa si el número está cargado en otra prestadora y reconoce el -1 sin guion',async()=>{
  const {db,guardar,listar}=await base();await guardar([ped({estado:'ASIGNADO',kms:'12'}),Asist.pedido(AM)]);
  await db.query(`insert into public.operator_services(company_id,service_order_number) select company_id,x from public.companies,unnest(array[$1,'4400001']) x where trade_name='Cardinal'`,[N]);
  const o=(await listar()).orders;assert.deepEqual(o.map(x=>[x.order_number,x.loaded_in]),[[N,'Cardinal']]);assert.equal(o[0].data.kms,'12');assert.equal(P.estado(o[0]).label,'Ya cargado');
});
const N='20261228302141',ped=(datos={},numero=N)=>({portal:'SOS',numero,derivado:'2026-12-28T11:36:00-03:00',datos});

test('SQL: avisa quién lo está cargando, por ventana, y la marca vence sola',async()=>{
  const {db,como,guardar,listar}=await base();await guardar([ped()]);const id=(await listar()).orders[0].order_id;
  const toma=async(t,c=true,f=false)=>(await db.query('select public.claim_inbound_order_v1($1,$2,$3,$4) r',[id,t,c,f])).rows[0].r,ver=async t=>(await db.query('select public.list_inbound_claims_v1($1) r',[t])).rows[0].r;
  assert.equal((await toma('ventana-a')).ok,true);assert.deepEqual(await ver('ventana-a'),{});assert.deepEqual(await ver('ventana-b'),{[id]:'Ana Prueba'});
  assert.deepEqual(await toma('ventana-b'),{ok:false,por:'Ana Prueba'});await toma('ventana-b',false);assert.deepEqual(await ver('ventana-b'),{[id]:'Ana Prueba'},'nadie suelta lo ajeno');
  assert.equal((await toma('ventana-b',true,true)).ok,true);assert.equal((await toma('ventana-a')).ok,false);
  await db.exec("update public.inbound_service_orders set claimed_at=now()-interval '4 minutes'");assert.deepEqual(await ver('ventana-a'),{});assert.equal((await toma('ventana-a')).ok,true);
  await toma('ventana-a',false);assert.deepEqual(await ver('ventana-b'),{});
  await como('chofer');await assert.rejects(toma('ventana-a'));await assert.rejects(ver('ventana-a'));
});
test('un pedido tomado por otro se muestra en curso con su nombre',()=>{
  const p={order_id:'z',portal:'SOS',order_number:N,data:{},first_seen_at:new Date().toISOString()};P.E.tomados={z:'Ana <b>'};
  try{assert.deepEqual([P.estado(p).key,P.estado(p).nota],['tomado','Lo está cargando Ana <b>']);}finally{P.E.tomados={};}
});
test('SQL: guarda sin duplicar, no borra con vacíos y descarta claves desconocidas',async()=>{
  const {guardar,listar}=await base();
  await guardar([ped({patente:'EOB6XXX',clave:'x'})]);await guardar([ped({patente:' ',color:'AZUL'})]);
  const r=await listar();
  assert.equal(r.orders.length,1);assert.deepEqual(r.orders[0].data,{patente:'EOB6XXX',color:'AZUL'});assert.ok(r.orders[0].company_id);
});
test('SQL: sale de la bandeja al existir el servicio, aunque el número se haya pegado con basura',async()=>{
  const {db,guardar,listar}=await base();await guardar([ped(),ped({},'20261228302458')]);
  await db.query(`insert into public.operator_services(company_id,service_order_number) select company_id,': '||chr(9)||$1 from public.companies where trade_name='SOS'`,[N]);
  await db.query(`insert into public.operator_services(company_id,service_order_number) select company_id,'20261228302458' from public.companies where trade_name='Cardinal'`);
  assert.deepEqual((await listar()).orders.map(o=>o.order_number),['20261228302458']);
});
test('SQL: marca los que ya no figuran en el portal y registra la sesión cerrada',async()=>{
  const {db,guardar,listar}=await base(),t=Date.now();
  await guardar([ped(),ped({},'20261228302458')],[{portal:'SOS',sesion:true,leido:t-600000,numeros:[N,'20261228302458']}]);
  await guardar([],[{portal:'SOS',sesion:true,leido:t,numeros:['20261228302458']}]);
  let r=await listar();assert.deepEqual(Object.fromEntries(r.orders.map(o=>[o.order_number,o.gone])),{[N]:true,'20261228302458':false});
  await guardar([],[{portal:'SOS',sesion:false}]);r=await listar();assert.equal(r.portals[0].session_ok,true,'una lectura buena reciente de otra PC manda');
  await db.exec(`update public.inbound_order_portals set last_read_at=now()-interval '10 minutes'`);await guardar([],[{portal:'SOS',sesion:false}]);
  r=await listar();assert.equal(r.portals[0].session_ok,false);assert.ok(Date.now()-Date.parse(r.portals[0].last_read_at)>5e5,'la sesión cerrada no cuenta como lectura');
});
test('SQL: la vía de cada servicio sale del pedido o del ingreso del chofer',async()=>{
  const {db,guardar,listar}=await base();await guardar([ped()]);
  const crear=async(empresa,numero,desde='now()')=>(await db.query(`insert into public.operator_services(company_id,service_order_number,created_at) select company_id,$2,${desde} from public.companies where trade_name=$1 returning service_id`,[empresa,numero])).rows[0].service_id;
  const portal=await crear('SOS',N),mano=await crear('SOS','999'),otra=await crear('Cardinal',N),chofer=await crear('Cardinal','55'),asociado=await crear('Cardinal','56',"now()-interval '1 day'");
  await db.query(`insert into public.driver_service_intakes(linked_service_id,created_at) values($1,now()-interval '1 hour'),($2,now())`,[chofer,asociado]);
  assert.deepEqual((await listar()).sources,{[portal]:'SOS',[chofer]:'CHOFER'},`sin vía: ${mano} ${otra} ${asociado}`);
});
test('estado y espera del pedido dicen qué hacer',()=>{
  const ahora=Date.parse('2026-12-28T16:00:00Z'),a=min=>({portal:'SOS',derived_at:new Date(ahora-min*60000).toISOString(),data:{}});
  assert.equal(P.estado(a(1)).label,'Nuevo');
  assert.deepEqual([P.estado({...a(1),data:SOS}).label,P.estado({...a(1),data:SOS}).nota],['Listo para cargar','Falta destino: abrí «Servicio Completo» en SOS']);
  assert.equal(P.estado({...a(1),data:SOS,gone:true}).label,'Fuera de SOS');
  assert.deepEqual([0,14,15,30].map(m=>P.espera(a(m),ahora).nivel),['info','info','warn','danger']);
  assert.equal(P.espera(a(42),ahora).texto,'Espera 42 min');
});
test('SQL: permisos y descarte',async()=>{
  const {db,como,guardar,listar}=await base();await guardar([ped()]);const id=(await listar()).orders[0].order_id;
  await como('supervision');assert.equal((await listar()).orders.length,1);await assert.rejects(guardar([ped()]),/Sin permiso/);await assert.rejects(db.query('select public.discard_inbound_order_v1($1)',[id]),/Sin permiso/);
  await como('chofer');await assert.rejects(listar(),/Sin permiso/);
  await como('operador');await db.query('select public.discard_inbound_order_v1($1)',[id]);await guardar([ped({color:'ROJO'})]);assert.equal((await listar()).orders.length,0,'un descartado no vuelve');
  await assert.rejects(guardar([ped({},"1' or")]),/check/);
  const priv=(await db.query(`select has_table_privilege('authenticated','public.inbound_service_orders','select') t,has_function_privilege('anon','public.list_inbound_orders_v1()','execute') f`)).rows[0];assert.deepEqual(priv,{t:false,f:false});
});

test('la guía dice qué falta y en qué orden',()=>{
  const w=(x={},m='create')=>({mode:m,portalAuto:{donde:'SOS',movil:'Móvil 581'},items:[{concept_id:'l',name:'Liviano'},{concept_id:'u',name:'UML',single_address:true}],context:{bases:[{base_id:'b',name:'Base La Plata'}]},data:{origin:'Calle 1 20, La Plata',origin_lat:-34.9,destination:'Calle 2 30, La Plata',destination_lat:-34.8,primary_concept_id:'l',billing_base_id:'b',estimated_distance_km:23.4,vehicle_plate:'AB123CD',...x}}),P1={peajes:'mixed_manual'};
  const g=P.guia(w(),P1);
  assert.equal(g.titulo,'Sólo falta elegir el chofer y el móvil');assert.match(g.detalle,/SOS · En el portal: Móvil 581 · También podés crearlo sin asignar/);
  assert.deepEqual(g.pasos.filter(p=>p.estado==='ok').map(p=>p.texto),['Calle 1 20','Calle 2 30','Liviano','Base La Plata','23,4 km','Peajes: uno y uno']);
  assert.equal(P.guia(w({assigned_driver_id:1,assigned_truck_id:2}),P1).titulo,'Listo para crear');
  assert.equal(P.guia(w({origin_lat:'',billing_base_id:''}),{demora:true}).titulo,'Falta completar el origen, la demora, el formato de peajes, el chofer y el móvil');
  assert.equal(P.guia(w({vehicle_plate:'KKX3XXX'}),P1).pasos.find(p=>p.key==='patente').estado,'revisar');
  assert.equal(P.guia(w({primary_concept_id:'u',destination_lat:''}),P1).pasos.some(p=>p.key==='destino'),false);
  assert.equal(P.guia(w({logistics_type:'third_party'}),P1).listo,true);
  assert.equal(P.guia({...w(),portalAuto:null},P1),null,'una carga manual no cambia');assert.equal(P.guia(w({},'edit'),P1),null);
});
test('un pedido nuevo avisa una sola vez para que suene la Campana; los que ya estaban al entrar no',()=>{
  const antes={ord:P.E.pedidos,vistos:P.E.vistos,disp:globalThis.dispatchEvent,CE:globalThis.CustomEvent,OS:globalThis.OperatorServices},ev=[];globalThis.OperatorServices={role:()=>'operador'};
  globalThis.CustomEvent=class{constructor(type,o){this.type=type;this.detail=o.detail;}};globalThis.dispatchEvent=e=>ev.push(e);
  const p=(id,n)=>({order_id:id,portal:'SOS',order_number:n,data:{}});
  try{
    P.E.vistos=null;P.E.pedidos=[p('a','1')];P.avisarNuevos();assert.equal(ev.length,0);
    P.E.pedidos=[p('a','1'),p('c','3'),p('b','2')];P.avisarNuevos();P.avisarNuevos();
    assert.equal(ev.length,1);assert.equal(ev[0].type,'auxilios:pedidos-nuevos');assert.deepEqual({...ev[0].detail},{id:'b,c',texto:'2 pedidos nuevos'});
  }finally{P.E.pedidos=antes.ord;P.E.vistos=antes.vistos;globalThis.dispatchEvent=antes.disp;globalThis.CustomEvent=antes.CE;globalThis.OperatorServices=antes.OS;}
});
