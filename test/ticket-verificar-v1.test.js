'use strict';
// Casos tomados de tickets reales (diciembre 2026): qué dato se acepta y cuál queda vacío.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const cargar=()=>import('../edge-functions/procesar-ticket/verificar.mjs');
const d=(valor,renglon=valor)=>({valor,renglon}),nada=d(null);
const base={tipo:'otro',cliente:'PEREZ JUANA MARIA',vencimiento:null,litros:nada,precio_por_litro:nada,total:nada,km:nada,estacion:nada,fecha:nada,patente:nada,metodo_pago:nada,confianza:90};
const ypf={...base,tipo:'ypf_ruta',vencimiento:'23/12/2026',litros:d('63.620','405200 INFINIA DIESEL 63.620'),km:d('2525','Patente: AH232YY Km.: 2525'),
  estacion:d('APASCO SA'),fecha:d('2026-12-19','19/12/2026 19:18:21 REMITO6759-00030390'),patente:d('AH232YY','Patente: AH232YY Km.: 2525')};

test('YPF en Ruta: nunca devuelve precio ni total, aunque la IA los ponga',async()=>{
  const {verificarTicket:v}=await cargar();
  const r=v({...ypf,precio_por_litro:d('2.569,00','Precio 2.569,00'),total:d('163.465,47','Total 163.465,47')});
  assert.equal(r.precio_por_litro,null);assert.equal(r.total,null);assert.deepEqual(r.descartados,['precio_por_litro','total']);
  assert.equal(r.litros,'63,620');assert.equal(r.fecha,'2026-12-19');assert.equal(r.km,null,'el km del ticket no se usa');
  assert.equal(r.estacion,'YPF · APASCO SA');assert.equal(r.app_pago,'YPF Ruta');assert.equal(r.metodo_pago,null);
});

test('la fecha no es la del vencimiento del CAI ni la de inicio de actividades',async()=>{
  const {verificarTicket:v}=await cargar();
  for(const renglon of ['CAI: 52269219231484 F.vto.: 23/12/2026','23/12/2026','F.ini.act: 31/01/2005','Inicio actividades: 29/12/1995','Fecha Vto: 26/12/2026'])
    assert.equal(v({...ypf,fecha:d('2026-12-23',renglon)}).fecha,null,renglon);
  // Una carga hecha el mismo día del vencimiento vale: el renglón trae la hora.
  assert.equal(v({...ypf,fecha:d('x','23/12/2026 08:42:54 REMITO6321')}).fecha,'2026-12-23');
  // Manda el renglón impreso, no la conversión de la IA.
  assert.equal(v({...ypf,fecha:d('2026-12-27','Fecha-Hora: 12/12/26 12:57:05')}).fecha,'2026-12-12');
  assert.equal(v({...ypf,fecha:d('2026-02-31','31/02/2026 10:00')}).fecha,null);
});

test('el km del ticket nunca sale de la función: vale el de la jornada',async()=>{
  const {verificarTicket:v,ESQUEMA}=await cargar();
  for(const tipo of ['ypf_ruta','edenred_shell','factura','otro'])assert.equal(v({...base,tipo,km:d('808.124','KILOMETRAJE actual: 808.124')}).km,null,tipo);
  assert.ok(!ESQUEMA.schema.required.includes('km'));
});

test('YPF en Ruta: los litros quedan vacíos si el número es de otro dato o no se lee bien',async()=>{
  const {verificarTicket:v}=await cargar(),l=(valor,renglon,confianza=85)=>v({...ypf,confianza,litros:d(valor,renglon)}).litros;
  assert.equal(l('63.620','405200 INFINIA DIESEL 63.620'),'63,620');assert.equal(l('57,33','CANT. 57,33'),'57,330');
  assert.equal(l('2525','Patente: AH232YY Km.: 2525'),null,'el km que tipea el playero');
  assert.equal(l('405200','405200 INFINIA DIESEL 63.620'),null,'el código del producto');
  assert.equal(l('6759','REMITO6759-00030390'),null);
  assert.equal(l('63620','405200 INFINIA DIESEL 63620'),null,'sin coma no se adivina dónde va');
  assert.equal(l('149.02','Precio 149.02'),null);
  assert.equal(l('63.620','405200 INFINIA DIESEL 63.620',45),null,'foto poco legible');
});

test('YPF con el encabezado cortado se reconoce por el número de remito',async()=>{
  const {verificarTicket:v}=await cargar();
  const r=v({...ypf,tipo:'otro',precio_por_litro:d('2.589,00'),total:d('170.019,63')});
  assert.deepEqual([r.tipo,r.litros,r.precio_por_litro,r.total,r.app_pago],['ypf_ruta','63,620',null,null,'YPF Ruta']);
  assert.equal(v({...base,fecha:d('x','26/12/2026 16:48:23')}).tipo,'otro');
});

test('sin renglón que lo respalde no hay dato',async()=>{
  const {verificarTicket:v,vacio}=await cargar();
  const r=v({...base,litros:{valor:'45,320',renglon:null},precio_por_litro:d('1.249,90','Cantidad 45,320'),total:d('77.718,78',''),patente:d('AB123CD','otra cosa')});
  assert.deepEqual([r.litros,r.precio_por_litro,r.total,r.patente],[null,null,null,null]);assert.ok(vacio(r));
  assert.ok(vacio(v(null)));
});

test('Shell Flota: se acepta todo lo impreso',async()=>{
  const {verificarTicket:v}=await cargar();
  const r=v({...base,tipo:'edenred_shell',litros:d('59,180','Cantidad: LTS 59,180'),precio_por_litro:d('2.719,0000','Precio: $ 2.719,0000'),total:d('160.910,42','Total: $ 160.910,42'),
    estacion:d('SHELL 1818'),fecha:d('','Fecha-Hora: 12/12/26 12:57:05'),metodo_pago:d('tarjeta','Tarj: 308')});
  assert.deepEqual([r.litros,r.precio_por_litro,r.total,r.estacion,r.fecha,r.app_pago,r.metodo_pago],['59,180','2.719,00','160.910,42','SHELL 1818','2026-12-12','Shell Flota',null]);
});

test('litros, precio y total: la cuenta decide qué separador es de decimales',async()=>{
  const {verificarTicket:v}=await cargar();
  const plata=(tipo,l,p,t)=>{const r=v({...base,tipo,litros:d(l),precio_por_litro:d(p),total:d(t)});return [r.litros,r.precio_por_litro,r.total]};
  const bien=['53,320','2.749,00','146.576,68'];
  for(const [l,p,t] of [['53,320','2.749,0000','146.576,68'],['53.320','2.749000','146.576.68'],['53320','27490000','14657668'],['53,320','2,749.0000','146,576.68']])
    assert.deepEqual(plata('edenred_shell',l,p,t),bien,[l,p,t].join(' '));
  // La IA cruzó litros con precio (carga 699).
  assert.deepEqual(plata('edenred_shell','2.739000','53,305','146,002.40'),['53,305','2.739,00','146.002,40']);
});

test('si litros × precio no da el total, los tres quedan vacíos',async()=>{
  const {verificarTicket:v}=await cargar(),nada3=[null,null,null];
  const plata=(tipo,l,p,t)=>{const r=v({...base,tipo,litros:d(l),precio_por_litro:d(p),total:d(t)});assert.equal(r.cierra,false);return [r.litros,r.precio_por_litro,r.total]};
  // Lecturas reales del 28/12: tomó el rendimiento, el saldo o el renglón de al lado.
  for(const x of [['15,1','46,951','1.158.879,64'],['40.370','109.766','4.440.00'],['21.00','2.749000','146.576.68'],['15.00','233.367','3500.00']])
    assert.deepEqual(plata('edenred_shell',...x),nada3,x.join(' '));
  assert.deepEqual(plata('edenred_shell','46,951',null,null),nada3,'Shell siempre trae los tres: uno solo no se puede confirmar');
});

test('factura A: vale aunque el precio impreso sea sin impuestos',async()=>{
  const {verificarTicket:v}=await cargar(),f=(l,p,t)=>v({...base,tipo:'factura',litros:d(l),precio_por_litro:d(p),total:d(t)});
  const r=f('49,650','1.850,20','131.522,85');assert.deepEqual([r.litros,r.total,r.cierra],['49,650','131.522,85',true]);
  assert.equal(f('49,650','2.900,00','131.522,85').litros,null,'más barato que lo impreso: algo está mal leído');
});

test('la estación no es el posnet, el medio de pago ni el cliente',async()=>{
  const {verificarTicket:v}=await cargar();
  for(const x of ['PosNet','Mercado PA','S A PERES JUANA MIRA'])assert.equal(v({...base,tipo:'factura',estacion:d(x)}).estacion,null,x);
  for(const x of ['YPF S.A.','VPF S.A.','PosNet'])assert.equal(v({...ypf,estacion:d(x)}).estacion,'YPF',x);
  assert.equal(v({...base,tipo:'factura',estacion:d('MAUSER SRL')}).estacion,'MAUSER SRL');
});

test('la función exige formato fijo y usa la verificación',()=>{
  const s=fs.readFileSync('edge-functions/procesar-ticket/index.ts','utf8');
  assert.match(s,/response_format: \{ type: "json_schema", json_schema: ESQUEMA \}/);assert.match(s,/\.\.\.ticket/);
  assert.doesNotMatch(s,/1\.249,90",|77\.718,78/,'sin números de ejemplo que la IA pueda copiar');
});
test('lecturas reales de gpt-6.1-terra (28/12/2026): los tickets que traen los tres importes cierran',async()=>{
  const {verificarTicket}=await import('../edge-functions/procesar-ticket/verificar.mjs');
  const d=(valor,renglon)=>({valor,renglon}),nada=d(null,null);
  const shell=(l,p,t,k,f)=>verificarTicket({tipo:'edenred_shell',litros:d(l,'Cantidad: LTS '+l),precio_por_litro:d(p,'Precio: $ '+p),total:d(t,'Total: $ '+t),km:d(k,'KILOMETRAJE actual: '+k),fecha:d(f,'Fecha-Hora: '+f)});
  for(const [l,p,t,k,f,litros,precio,total,fecha] of [
    ['54,644','2.709,0000','148.030,60','226.211','17/12/26 17:20:56','54,644','2.709,00','148.030,60','2026-12-17'],
    ['63,367','2.759,0000','174.829,55','755.881','18/12/26 19:42:45','63,367','2.759,00','174.829,55','2026-12-18'],
    ['45.083','2.679.0000','120.777.36','226.775','22/12/26 14:41:06','45,083','2.679,00','120.777,36','2026-12-22'],
    ['53,305','2.739,0000','146.002,40','804.280','13/12/26 23:43:09','53,305','2.739,00','146.002,40','2026-12-13'],
    ['36.761','2.679.0000','98.482.72','756.340','26 12 26 10:46:22','36,761','2.679,00','98.482,72','2026-12-26'],
    ['40,370','2.719,0000','109.766,03',null,null,'40,370','2.719,00','109.766,03',null]]){
    const v=shell(l,p,t,k,f);
    assert.deepEqual([v.cierra,v.litros,v.precio_por_litro,v.total,v.fecha],[true,litros,precio,total,fecha],l);
  }
  const r='61.5324 x $2519.0000 $155000.12',f=verificarTicket({tipo:'factura',litros:d('61.5324',r),precio_por_litro:d('$2519.0000',r),total:d('$155000.12','TOTAL $155000.12'),km:nada,fecha:d('26/12/2026','FECHA: 26/12/2026 HORA: 16:48:23')});
  assert.deepEqual([f.cierra,f.litros,f.precio_por_litro,f.total,f.fecha],[true,'61,532','2.519,00','155.000,12','2026-12-26']);
  const y=verificarTicket({tipo:'ypf_ruta',confianza:85,litros:d('57.330','405200 INFINIA DIESEL 57.330'),precio_por_litro:nada,total:nada,km:nada,fecha:nada});
  assert.deepEqual([y.cierra,y.litros,y.precio_por_litro,y.total],[true,'57,330',null,null]);
  // gpt-6-luna inventó esta lectura en un ticket borroso: la cuenta no da y queda vacía.
  const x=shell('45.551','2852.0000','125.013,05',null,null);
  assert.deepEqual([x.cierra,x.litros,x.precio_por_litro,x.total],[false,null,null,null]);
});
