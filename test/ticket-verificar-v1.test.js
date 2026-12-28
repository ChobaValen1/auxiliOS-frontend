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
  assert.equal(r.litros,'63.620');assert.equal(r.fecha,'2026-12-19');assert.equal(r.km,'2525');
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

test('el km sale sólo del renglón de km del vehículo',async()=>{
  const {verificarTicket:v}=await cargar(),km=(valor,renglon)=>v({...base,tipo:'edenred_shell',km:d(valor,renglon)}).km;
  assert.equal(km('204.901','KILOMETRAJE actual: 204.901'),'204.901');
  assert.equal(km('6,8','Rendimiento: 6,8 KM /LTS'),null);
  assert.equal(km('204.394','KILOMETRAJE anterior: 204.394'),null);
  assert.equal(km('65500','RUTA NACIONAL 205 KM 65500 (ASCENDENTE)'),null);
  assert.equal(km('2739','Precio: $ 2.739,0000'),null);
  assert.equal(km('10407','Patente: AH232YY Km.: 210407'),null,'mal copiado: no está así en el renglón');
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
  assert.deepEqual([r.litros,r.precio_por_litro,r.total,r.estacion,r.fecha,r.app_pago,r.metodo_pago],['59,180','2.719,0000','160.910,42','SHELL 1818','2026-12-12','Shell Flota',null]);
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
