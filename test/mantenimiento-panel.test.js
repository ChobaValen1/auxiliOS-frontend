'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const index = fs.readFileSync(__dirname + '/../Index.html', 'utf8');
const sigma = fs.readFileSync(__dirname + '/../sigma.js', 'utf8');
const mtto = fs.readFileSync(__dirname + '/../maintenance-v2.js', 'utf8');

test('el Panel tiene la pestaña Mantenimiento con su cuerpo y su título', () => {
  assert.match(index, /data-sec="mantenimiento"[^>]*>Mantenimiento<\/button>/);
  assert.match(index, /id="dashx-sec-mantenimiento"/);
  assert.match(index, /id="dashx-mtto-host"/);
  assert.match(sigma, /mantenimiento: \['Mantenimiento',/);
});

test('Mantenimiento ya no tiene la pestaña Resumen y apunta al Panel', () => {
  assert.doesNotMatch(mtto, /\['resumen', 'Resumen', 0\]/);
  assert.match(mtto, /data-mtto="panel"/);
  assert.match(mtto, /registrarSeccion\(\{ id: 'mantenimiento'/);
  assert.match(mtto, /periodo: false/);
});
