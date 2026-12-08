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
    ['camiones', 'Camiones', ['nav-camion', 'nav-mantenimiento', 'nav-combustible', 'nav-documentos']],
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

test('tocar el nombre del grupo lo abre o lo cierra, sin entrar a ninguna pantalla', () => {
  assert.match(js, /var open = !el\.classList\.contains\('is-open'\);\s*openState\[g\.id\] = open;\s*save\(\);\s*setOpen\(el, open\);/);
  assert.doesNotMatch(js, /first\.click\(\)/);
  assert.doesNotMatch(js, /ax-nav-head-item/);
  assert.doesNotMatch(css, /ax-nav-head-item/);
});

test('el grupo de la pantalla actual se abre solo y cada grupo recuerda si quedó abierto', () => {
  assert.match(js, /if \(active && !lastActive\[g\.id\]\) \{ openState\[g\.id\] = true; save\(\); \}/);
  assert.match(js, /setOpen\(el, !!openState\[g\.id\]\);/);
  assert.match(js, /'auxilios\.sidenav\.grupos\.v2'/);
});

test('si nada cambió, el menú no se vuelve a armar', () => {
  assert.match(js, /if \(key === lastKey\) return;/);
  assert.match(css, /max-height: calc\(var\(--ax-nav-n, 3\) \* 34px\)/);
});

test('menú contraído: un ícono por grupo; al pasar el mouse se ve igual que abierto', () => {
  assert.match(css, /body\.nav-collapsed \.sidenav:not\(\.ax-nav-peek\) \.ax-nav-group:not\(\.is-flat\):not\(\.ax-nav-group--foot\) > \.ax-nav-group-items \{ display: none; \}/);
  assert.doesNotMatch(css, /body\.nav-collapsed \.ax-nav-group > \.ax-nav-group-head \{ display: none; \}/);
});

test('al terminar de abrir o cerrar un grupo se avisa a la píldora del ítem activo', () => {
  assert.match(js, /e\.propertyName === 'max-height'[\s\S]*?dispatchEvent\(new global\.Event\('resize'\)\)/);
});
