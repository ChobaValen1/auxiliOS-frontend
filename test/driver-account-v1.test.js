const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const C = require('../driver-account-v1.js'), read = f => fs.readFileSync(f, 'utf8'), hoy = new Date(2026, 11, 29, 23, 30);

test('credencial: DNI con puntos y vencimiento de la licencia con aviso desde 30 días antes', () => {
  assert.equal(C.dni('30123456'), '30.123.456'); assert.equal(C.dni('5123456'), '5.123.456'); assert.equal(C.dni(''), ''); assert.equal(C.dni('PAS-12'), 'PAS-12');
  assert.equal(C.licencia(null, hoy), null);
  assert.deepEqual(C.licencia('2028-08-14', hoy), { texto: '14 de agosto de 2028', aviso: '', vencida: false });
  assert.equal(C.licencia('2026-12-29T00:00:00Z', hoy).aviso, 'Tu licencia vence hoy');
  assert.equal(C.licencia('2026-12-30', hoy).aviso, 'Tu licencia vence mañana');
  assert.equal(C.licencia('2027-01-28', hoy).aviso, 'Tu licencia vence en 30 días');
  assert.equal(C.licencia('2027-01-29', hoy).aviso, '');
  assert.deepEqual([C.licencia('2026-12-28', hoy).aviso, C.licencia('2026-12-28', hoy).vencida], ['Tu licencia está vencida', true]);
});

test('contraseña: mínimo de 6, repetición y errores del servidor en palabras', () => {
  assert.match(C.errorClave('abc'), /al menos 6/); assert.equal(C.errorClave('abcdef'), '');
  assert.match(C.errorClave('abcdef', 'abcdeg'), /No coincide/); assert.equal(C.errorClave('abcdef', 'abcdef'), '');
  assert.match(C.errorServidor({ code: 'same_password', message: 'New password should be different from the old password.' }), /misma contraseña/);
  assert.match(C.errorServidor({ message: 'Failed to fetch' }), /No hay señal/);
  assert.match(C.errorServidor({ message: 'Auth session missing!' }), /sesión venció/);
  assert.match(C.errorServidor(null), /No se pudo/);
});

test('notificaciones: la fila dice primero lo que falta y las ondas siguen al volumen', () => {
  assert.deepEqual(C.resumenAvisos('prendido', true), { texto: 'Activadas, también con AuxiliOS cerrado' });
  assert.match(C.resumenAvisos('prendido', false).texto, /Campana apagada/);
  assert.equal(C.resumenAvisos('sin-servicio', true).texto, 'Sólo con AuxiliOS abierto');
  for (const e of ['apagado', 'bloqueado', 'instalar']) assert.ok(C.resumenAvisos(e, true).falta);
  assert.deepEqual([5, 20, 25, 70, 100].map(C.ondas), [1, 1, 2, 4, 5]);
});

test('al cerrar sesión el teléfono deja de recibir avisos, y un servicio nuevo hace sonar la campana', () => {
  assert.equal(read('supabase.js').match(/_salidaVoluntaria = true;\s+if \(window\.AuxAvisosPush\) await window\.AuxAvisosPush\.salir\(\)/g).length, 2);
  assert.match(read('operator-service-bridge.js'), /auxilios:servicio-asignado/);
  for (const e of ['push', 'notificationclick']) assert.ok(read('sw.js').includes("addEventListener('" + e + "'"));
});

test('el engranaje del chofer abre Mi cuenta y la app la carga y la guarda sin conexión', () => {
  assert.match(read('sigma.js'), /function _abrirPanelChofer\(\) \{ window\.AuxCuentaChofer\?\.abrir\(\); \}/);
  const index = read('Index.html'), sw = read('sw.js');
  for (const f of ['driver-account-v1.js', 'driver-account-v1.css', 'sonidos-v1.js', 'sonidos-v1.css', 'avisos-push-v1.js', 'avisos-push-v1.css']) { assert.ok(index.includes('/' + f + '?v=')); assert.ok(sw.includes("'/" + f + "'")); }
  assert.match(read('driver-account-v1.css'), /prefers-reduced-motion: no-preference/);
});
