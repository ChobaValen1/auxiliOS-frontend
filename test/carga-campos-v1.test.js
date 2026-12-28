'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {estado}=require('../carga-campos-v1.js');
test('cada campo dice si salió del ticket o si falta',()=>{
  const leidos={'cb-litros':'63,62'};
  assert.equal(estado('cb-litros','63,62',leidos,true),'ticket');
  assert.equal(estado('cb-litros','60',leidos,true),'','lo corrigió el chofer');
  assert.equal(estado('cb-precio','',leidos,true),'falta');
  assert.equal(estado('cb-precio','',leidos,false),'','sin ticket todavía no se reclama');
  assert.equal(estado('cb-estacion','',leidos,true),'','la estación es opcional');
});
test('los campos conservan sus ids, etiquetas y teclado numérico',()=>{
  const h=fs.readFileSync('Index.html','utf8');
  for(const id of ['litros','precio','km','estacion'])assert.match(h,new RegExp(`<label class="fuel-field[^"]*" for="cb-${id}">[\\s\\S]{0,260}<input class="form-input" id="cb-${id}"`));
  assert.match(h,/id="cb-precio"[^>]*inputmode="decimal"/);assert.match(h,/id="cb-km"[^>]*inputmode="numeric"/);
  assert.match(fs.readFileSync('sw.js','utf8'),/'\/carga-campos-v1\.js','\/carga-campos-v1\.css'/);
});
