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
  assert.ok(delay >= 500 && delay <= 900, 'espera razonable');
  assert.match(billing, /event\.target\.id === 'ob-search' && event\.key === 'Enter'/);
  assert.match(billing, /event\.isComposing\) return/);
});
