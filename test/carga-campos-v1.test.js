'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {faltantes,revisar}=require('../carga-campos-v1.js'),N=require('../fuel-numbers-v1.js');
const todo={'cb-fecha':'2026-12-28','cb-litros':'63,62','cb-precio':'2.569','cb-km':'212.800'};
test('después de leer el ticket se pregunta sólo lo que falta, en orden',()=>{
  assert.deepEqual(faltantes(todo,'efectivo',''),[]);
  assert.deepEqual(faltantes({...todo,'cb-precio':'','cb-km':''},'app','YPF Ruta'),['cb-precio','cb-km']);
  assert.deepEqual(faltantes(todo,'app',''),['cb-pay'],'falta elegir cuál app');
  assert.deepEqual(faltantes({},'',''),['cb-fecha','cb-litros','cb-precio','cb-km','cb-pay'],'sin lectura se piden todos');
});
test('cada paso revisa su dato antes de avanzar',()=>{
  const r=(id,v,km)=>revisar(id,v,N,km||212377,'2026-12-28');
  for(const id of Object.keys(todo)){assert.equal(r(id,todo[id]),null,id);assert.ok(r(id,'').msg,id+' vacío')}
  assert.match(r('cb-fecha','2026-12-29').msg,/posterior a hoy/);
  assert.match(r('cb-litros','6362').msg,/parecen incorrectos/);
  assert.ok(r('cb-precio','163.439,78').msg,'el total no es el precio');
  assert.match(r('cb-km','806.936',29856).msg,/mismo odómetro/);
  const menor=r('cb-km','29.000',29856);assert.equal(menor.confirmar,29000,'un km dudoso se puede confirmar');
});
test('los campos conservan sus ids, etiquetas y teclado numérico',()=>{
  const h=fs.readFileSync('Index.html','utf8');
  for(const id of ['litros','precio','km','estacion','fecha'])assert.match(h,new RegExp(`<label class="fuel-field[^"]*" for="cb-${id}">[\\s\\S]{0,260}<input class="form-input" id="cb-${id}"`));
  assert.match(h,/id="cb-precio"[^>]*inputmode="decimal"/);assert.match(h,/id="cb-km"[^>]*inputmode="numeric"/);
  assert.match(h,/id="cb-siguiente"/);assert.match(h,/id="cb-atras"[^>]*aria-label="Volver"/);
  assert.match(fs.readFileSync('sw.js','utf8'),/'\/carga-campos-v1\.js','\/carga-campos-v1\.css'/);
});

test('el calendario arranca en lunes y no deja elegir días futuros',()=>{
  const {diasDelMes}=require('../carga-campos-v1.js');
  const dic=diasDelMes(2026,11,'2026-12-28');
  assert.equal(dic[0],null);assert.deepEqual(dic[1],{iso:'2026-12-01',dia:1,futuro:false});assert.equal(dic.length,32);
  assert.equal(dic.find(d=>d&&d.dia===28).futuro,false);assert.equal(dic.find(d=>d&&d.dia===29).futuro,true);
  assert.equal(diasDelMes(2028,1,'2026-12-28').filter(Boolean).length,29);
});
