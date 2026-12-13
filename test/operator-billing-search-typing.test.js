const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const billing = fs.readFileSync(require('node:path').join(__dirname, '..', 'operator-billing.js'), 'utf8');

test('el buscador de Facturación conserva foco y cursor al redibujar', () => {
  assert.match(billing, /active\.id === 'ob-search'/);
  assert.match(billing, /setSelectionRange\(/);
});

test('si se sigue tipeando durante una carga, se vuelve a buscar con lo último', () => {
  assert.match(billing, /if \(S\.loading\) \{ S\.reloadQueued = true; return; \}/);
  assert.match(billing, /if \(S\.reloadQueued\) \{ S\.reloadQueued = false; load\(\); \}/);
});

test('la búsqueda espera a que dejes de tipear y Enter busca enseguida', () => {
  const delay = Number(billing.match(/SEARCH_DELAY_MS = (\d+)/)?.[1]);
  assert.ok(delay >= 900 && delay <= 1500, 'espera un segundo aprox.');
  assert.match(billing, /event\.target\.id === 'ob-search' && !event\.isComposing/);
  assert.match(billing, /event\.key === 'Enter'/);
  assert.match(billing, /event\.key === 'Escape' && event\.target\.value/);
  assert.match(billing, /event\.isComposing\) return/);
});

test('la búsqueda filtra lo cargado, sin volver a la base', () => {
  assert.doesNotMatch(billing, /p_search: S\.search/);
  assert.match(billing, /matchesSearch\(row\)/);
  const start = billing.indexOf('function runSearch');
  const body = billing.slice(start, billing.indexOf('\n  }', start));
  assert.doesNotMatch(body, /load\(/);
});

test('Facturación no dibuja miles de filas y recuerda lo cargado un rato',()=>{
  assert.match(billing,/const PAGE_ROWS = 100/);
  assert.match(billing,/slice\(0, S\.limit\)/);
  assert.match(billing,/data-ob="more"/);
  assert.match(billing,/const CACHE_MS/);
  assert.match(billing,/async function load\(opts\)/);
  assert.match(billing,/load\(\{ force: true \}\)/);
});
