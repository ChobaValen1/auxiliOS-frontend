'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const flujo=fs.readFileSync('remito-mobile-flow-v3.js','utf8');
test('el odómetro del remito usa la cámara de la app y llega al mismo campo de siempre',()=>{
  assert.match(flujo,/data-evidence="1">.*?Odómetro/);assert.match(flujo,/const ODOMETRO=1;/);
  assert.match(flujo,/index===ODOMETRO&&conCamara\(\)\)void fotoOdometro\(input\);else input\.click\(\)/);
  assert.match(flujo,/input\.files=archivos\.files;\s*input\.dispatchEvent\(new Event\('change'/);
  assert.match(flujo,/roles\?\.name==='chofer'/);
});
test('sin permiso de cámara quedan la del teléfono y la galería',()=>assert.match(flujo,/alTelefono:\(\)=>elegir\(true\),alGaleria:\(\)=>elegir\(false\)/));
