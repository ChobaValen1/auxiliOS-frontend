const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function load(reduced) {
  const listeners = {};
  const win = {
    matchMedia: () => ({ matches: reduced }),
    CSS: { supports: () => true },
    innerWidth: 1366, innerHeight: 820,
    document: { addEventListener: (t, fn) => { listeners[t] = fn; }, documentElement: { clientWidth: 1366, clientHeight: 820 } }
  };
  win.window = win;
  vm.runInNewContext(read('ui/ax-open-v1.js'), { window: win, document: win.document, CSS: win.CSS, Date, Math, Promise, WeakMap, getComputedStyle: () => ({ borderTopLeftRadius: '14px', backgroundColor: 'rgba(0,0,0,.7)' }) });
  return { A: win.AxOpen, listeners };
}

test('AxOpen: una sola curva para toda la app', () => {
  const { A } = load(false);
  assert.equal(A.OPEN, 500);
  assert.equal(A.CLOSE, 240);
  assert.equal(A.FADE, 200);
  assert.equal(A.STEP, 40);
  const pts = A.SPRING.replace(/^linear\(|\)$/g, '').split(',').map(Number);
  assert.equal(pts[0], 0);
  assert.equal(pts[pts.length - 1], 1);
  assert.ok(Math.max(...pts) < 1.02, 'rebote 0,12: casi sin pasarse');
});

test('AxOpen: con «reducir movimiento» no anima nada', async () => {
  const { A } = load(true);
  let animated = false;
  const el = { isConnected: true, animate: () => { animated = true; }, setAttribute() {}, getBoundingClientRect: () => ({ width: 100, height: 100 }) };
  await A.expand(el, null, {});
  await A.collapse(el, null, {});
  assert.equal(animated, false);
});

test('AxOpen: recuerda lo último que se tocó para abrir desde ahí', () => {
  const { A, listeners } = load(false);
  const row = { isConnected: true };
  const cell = { nodeType: 1, isConnected: true, closest: () => row };
  listeners.pointerdown({ target: cell });
  assert.equal(A.origin(), row);
});

test('Servicios abre el espacio de trabajo desde la fila y cierra hacia ella', () => {
  const html = read('Index.html'), wizard = read('operator-service-wizard.js');
  assert.match(html, /<script src="\/ui\/ax-open-v1\.js\?v=[^"]+" defer><\/script>/);
  assert.match(wizard, /A\.expand\(shell,from,\{backdrop:modal\}\)/);
  assert.match(wizard, /A\.ghost\(shell,back,modal\)/);
  assert.match(wizard, /#os-table-body tr\[data-service-id=/);
  // El cierre real sigue siendo inmediato: la animación la hace una copia.
  assert.match(wizard, /modal\.hidden=true;modal\.style\.display='none';if\(A&&shell\)A\.reset\(shell,modal\);\}/);
});

test('la animación genérica de ui/motion no pisa la de AxOpen', () => {
  assert.match(read('ui/motion/motion-v1.js'), /!m\.hasAttribute\("data-ax-open"\)/);
  assert.match(read('motion-ui/src/index.ts'), /!el\.hasAttribute\('data-ax-open'\)/);
});

test('Mantenimiento y Combustible usan la misma pieza', () => {
  const m = read('maintenance-v2.js'), f = read('fuel-fleet-v1.js');
  assert.match(m, /A\.expand\(p\.box, formFrom, \{ backdrop: p\.modal \}\)/);
  assert.match(m, /A\.ghost\(p\.box, formFrom, p\.modal\)/);
  assert.match(m, /global\.AxOpen && global\.AxOpen\.SPRING/);
  assert.match(f, /easing: A\.SPRING \|\|/);
  assert.match(f, /easing: A\.EASE_CLOSE \|\|/);
  assert.match(read('sw.js'), /'\/ui\/ax-open-v1\.js'/);
});
