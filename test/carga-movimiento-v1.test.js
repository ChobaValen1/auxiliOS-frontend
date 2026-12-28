'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const js=fs.readFileSync('carga-movimiento-v1.js','utf8'),css=fs.readFileSync('carga-movimiento-v1.css','utf8'),sigma=fs.readFileSync('sigma.js','utf8'),index=fs.readFileSync('Index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
test('el movimiento se carga antes que los pasos y queda en el caché',()=>{
  assert.ok(index.indexOf('/carga-movimiento-v1.js')<index.indexOf('/carga-campos-v1.js'));
  assert.match(sw,/'\/carga-movimiento-v1\.js','\/carga-movimiento-v1\.css'/);
});
test('con movimiento reducido no se anima nada',()=>{
  assert.match(js,/prefers-reduced-motion: reduce/);
  const fuera=css.slice(0,css.indexOf('@media (prefers-reduced-motion: no-preference)'));
  assert.doesNotMatch(fuera,/animation:|transition:/,'todo lo que se mueve va dentro de no-preference');
  for(const f of ['foto','paso','cifras','error'])assert.match(js.slice(js.indexOf(`function ${f}(`)).slice(0,260),/quieto\(\)/,f);
});
test('si el movimiento no está cargado, la carga guardada se avisa igual',()=>{
  assert.match(sigma,/AuxCargaMovimiento\?\.exito \|\| operationFeedback/);
  assert.equal(sigma.match(/avisarGuardada\('Carga/g).length,3);
});
