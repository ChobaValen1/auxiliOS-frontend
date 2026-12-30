const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const SRC = fs.readFileSync('supabase.js', 'utf8').replace(/\r\n/g, '\n');
const INDEX = fs.readFileSync('Index.html', 'utf8').replace(/\r\n/g, '\n');
const SIGMA = fs.readFileSync('sigma.js', 'utf8').replace(/\r\n/g, '\n');

function liberar(claves) {
  const ls = {};
  Object.defineProperty(ls, 'removeItem', { value: k => { delete ls[k]; } });
  claves.forEach(k => { ls[k] = 'x'; });
  const bloque = INDEX.match(/ {2}function liberarFirmasLocales[\s\S]*?\n {2}liberarFirmasLocales\(\);/)[0];
  vm.runInNewContext(bloque, { localStorage: ls, Object });
  return Object.keys(ls);
}

test('al abrir quedan las 20 firmas más nuevas y no se toca nada más', () => {
  const firmas = Array.from({ length: 542 }, (_, i) =>
    `sig_REM-${20260801 + Math.floor(i / 20)}-${1000 + i}`);
  const quedan = liberar([...firmas, 'sb-proyecto-auth-token', 'sigma_jornada_activa']);
  assert.deepEqual(quedan.filter(k => k.startsWith('sig_')).sort(), firmas.slice().sort().slice(-20));
  assert.ok(quedan.includes('sb-proyecto-auth-token'));
  assert.ok(quedan.includes('sigma_jornada_activa'));
});

test('con pocas firmas no se borra ninguna', () => {
  assert.equal(liberar(['sig_REM-20261230-1', 'sig_REM-20261230-2']).length, 2);
});

test('el lugar se libera antes de cargar la librería de Supabase, que prueba una sola vez si puede escribir', () => {
  assert.ok(INDEX.indexOf('\n  liberarFirmasLocales();') > 0 && INDEX.indexOf('\n  liberarFirmasLocales();') < INDEX.indexOf('@supabase/supabase-js'));
  assert.match(SIGMA, /function _saveSig[\s\S]{0,200}liberarFirmasLocales\(\)/);
});

test('salir cierra sólo este equipo; la cuenta suspendida se cierra en todos', () => {
  const cuerpo = n => SRC.slice(SRC.indexOf(`async function ${n}(`)).split('\n}\n')[0];
  assert.match(cuerpo('cerrarSesion'), /signOut\(\{ scope: 'local' \}\)/);
  assert.match(cuerpo('logoutUsuario'), /signOut\(\{ scope: 'local' \}\)/);
  assert.match(cuerpo('_cerrarCuentaSuspendida'), /signOut\(\)/);
});
