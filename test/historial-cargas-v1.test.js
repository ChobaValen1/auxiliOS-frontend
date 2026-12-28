'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const H=require('../historial-cargas-v1.js'),js=fs.readFileSync('historial-cargas-v1.js','utf8'),sigma=fs.readFileSync('sigma.js','utf8'),index=fs.readFileSync('Index.html','utf8');
const HOY='2026-12-28';
test('agrupa por mes, suma litros y no cuenta las anuladas',()=>{
  const m=H.agrupar([{fuel_id:1,fuel_date:'2026-11-30',liters:'10.5'},{fuel_id:2,fuel_date:'2026-12-01',liters:'39.00'},{fuel_id:3,fuel_date:'2026-12-28',liters:36.68},{fuel_id:4,fuel_date:'2026-12-02',liters:900,status:'voided'}],HOY);
  assert.deepEqual(m.map(x=>[x.nombre,x.cargas.map(c=>c.fuel_id)]),[['Diciembre',[3,2]],['Noviembre',[1]]]);
  assert.equal(H.litros(m[0].litros),'75,68');
});
test('el mes en curso está aunque no tenga cargas y otro año lleva el año',()=>{
  assert.deepEqual(H.agrupar([{fuel_id:1,fuel_date:'2025-12-31',liters:1}],HOY).map(x=>[x.nombre,x.cargas.length]),[['Diciembre',0],['Diciembre 2025',1]]);
});
test('los días se leen como se dicen',()=>{
  assert.deepEqual(['2026-12-28','2026-12-27','2026-12-23'].map(f=>H.nombreDia(f,HOY)),['Hoy','Ayer','Miércoles 23']);
  assert.equal(H.nombreDia('2026-12-31','2027-01-01'),'Ayer');
});
test('la marca sale de la estación o de la app, y lo desconocido queda como está escrito',()=>{
  const n=(g,a)=>H.marca({gas_station:g,payment_app:a}).nombre;
  assert.deepEqual([n('shell km 63'),n('YPF S.A.'),n('OPESSA AUTOPISTA SUR'),n(null,'Shell Flota'),n('MAUSER SRL'),n(null,null)],['Shell','YPF','YPF','Shell','MAUSER SRL','Combustible']);
});
test('lo que espera en el teléfono aparece una sola vez',()=>{
  const ops=[{id:7,tipo:'fuel',estado:'pendiente',payload:{fuel_date:HOY,liters:20,created_at_device:'2026-12-28T10:00:00.000Z'}},{id:8,tipo:'fuel',estado:'pendiente',payload:{fuel_date:HOY,liters:39,created_at_device:'2026-12-28T12:00:00.000Z'}},{id:9,tipo:'remito',payload:{}}];
  const f=H.conPendientes([{fuel_id:719,fuel_date:HOY,liters:39,created_at_device:'2026-12-28T12:00:00+00:00'}],ops);
  assert.deepEqual(f.map(x=>x.fuel_id),['p7',719]);assert.equal(f[0].pendiente,'espera');
});
test('sólo para el chofer, sin importes y sin depender de la jornada',()=>{
  assert.match(sigma,/roles\?\.name === 'chofer' && window\.AuxHistorialCargas\) return window\.AuxHistorialCargas\.render\(body\)/);
  assert.doesNotMatch(js,/total_cost|price_per_liter|log_id/);
  assert.match(js,/\.eq\('status', 'active'\)/);
});
test('se carga y queda en el caché',()=>{
  assert.match(index,/historial-cargas-v1\.js/);assert.match(index,/historial-cargas-v1\.css/);
  assert.match(fs.readFileSync('sw.js','utf8'),/'\/historial-cargas-v1\.js','\/historial-cargas-v1\.css'/);
});
