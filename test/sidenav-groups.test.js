const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const js = read('ui/sidenav-groups-v1.js');
const css = read('ui/sidenav-groups-v1.css');
const html = read('Index.html');

test('Index.html carga el menú con grupos después de la estructura de la app', () => {
  assert.ok(html.indexOf('/ui/sidenav-groups-v1.css') > html.indexOf('/shell-ax-v1.css'));
  assert.ok(html.indexOf('/ui/sidenav-groups-v1.js') > html.indexOf('/ui/app-v1.js'));
});

test('los grupos son los que pidió Valentin, en su orden', () => {
  const groups = [...js.matchAll(/\{ id: '([a-z]+)', label: '([^']+)'(?:, foot: true)?, items: \[([^\]]+)\]/g)]
    .map(m => [m[1], m[2], m[3].replace(/'/g, '').split(', ')]);
  assert.deepEqual(groups, [
    ['facturacion', 'Facturación', ['nav-facturacion', 'nav-facturas']],
    ['servicios', 'Servicios', ['nav-operaciones', 'nav-remitos']],
    ['mantenimiento', 'Mantenimiento', ['nav-mantenimiento', 'nav-camion', 'nav-documentos']],
    ['personal', 'Personal', ['nav-jornadas-admin', 'nav-sueldos', 'nav-grilla']],
    ['mas', 'Más', ['nav-historial-sistema', 'nav-configuracion']],
  ]);
});

test('solo agrupa el menú de oficina: el del chofer queda como está', () => {
  assert.match(js, /classList\.contains\('aux-backoffice-nav'\)/);
  assert.match(js, /if \(!grouped\(\)\) \{ unwrap\(nav\); return; \}/);
});

test('un grupo sin ítems visibles se oculta y uno con un solo ítem se ve suelto', () => {
  assert.match(js, /el\.hidden = shown\.length === 0;/);
  assert.match(js, /el\.classList\.toggle\('is-flat', shown\.length === 1\);/);
});

test('Documentación y Grilla siguen ocultas para quien no las tenía en el menú', () => {
  assert.match(js, /NEEDS_TOP = \{ 'nav-documentos': true, 'nav-grilla': true \}/);
  assert.match(css, /#nav-documentos:not\(\.aux-top-nav\)/);
  assert.match(css, /#nav-grilla:not\(\.aux-top-nav\)/);
});

test('solo está abierto el grupo de la pantalla actual y el encabezado lleva a su primera pantalla', () => {
  assert.match(js, /setOpen\(el, active\);/);
  assert.match(js, /\.nav-item\.ax-nav-first'\);\s*if \(first\) first\.click\(\);/);
  assert.doesNotMatch(js, /localStorage/);
});

test('si la primera pantalla se llama como el grupo, el encabezado ocupa su lugar', () => {
  assert.match(js, /headIsItem = !!label && label\.textContent\.trim\(\) === g\.label/);
  assert.match(css, /> \.ax-nav-head-item \{ display: none; \}/);
});
