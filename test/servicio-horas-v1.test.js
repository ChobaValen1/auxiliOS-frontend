const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { horas } = require('../servicio-horas-v1.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), T = h => `2026-12-30T${h}:00-03:00`;
const base = { status: 'assigned', scheduled_for: T('11:10'), granted_delay_minutes: 30 };

test('Arribo y Fin muestran la hora real y no la estimada vacía', () => {
  const x = horas({ ...base, status: 'completed', arrived_at: T('11:52'), completed_at: T('13:05') });
  assert.deepEqual([x.arribo.hora, x.fin.hora, x.arribo.real, x.fin.real], ['11:52', '13:05', true, true]);
});
test('sin arribar: vacío, con la hora prometida; sin finalizar: dice cuándo se completa', () => {
  const x = horas(base);
  assert.deepEqual([x.arribo.hora, x.arribo.nota, x.fin.hora, x.fin.nota], ['', 'Prometido 11:40', '', 'Al finalizar']);
  assert.equal(horas({ ...base, granted_delay_minutes: 0 }).arribo.nota, 'Al marcar Arribado');
});
test('otro día se aclara, y un cerrado sin arribo lo dice', () => {
  const x = horas({ ...base, status: 'completed', completed_at: '2026-12-31T09:30:00-03:00' });
  assert.equal(x.fin.nota, 'El 31/12'); assert.equal(x.arribo.nota, 'Sin registro');
});
test('la demora que no da la hora prometida por el portal se avisa, y deja de avisarse al arribar', () => {
  const p = { portal: 'SOS', vence: Date.parse(T('12:08')) }, x = horas(base, p);
  assert.equal(x.aviso.minutos, 58); assert.equal(x.aviso.texto, 'SOS prometió 12:08'); assert.equal(x.arribo.nota, 'Prometido 12:08');
  assert.equal(horas({ ...base, granted_delay_minutes: 60 }, p).aviso, null);
  assert.equal(horas({ ...base, status: 'at_origin', arrived_at: T('12:00') }, p).aviso, null);
});
test('la ficha lo usa después de los bloqueos y se carga con la app', () => {
  assert.match(read('operator-service-workspace-reactive-v1.js'), /syncLocks\(\);window\.AuxServicioHoras\?\.sync/);
  assert.match(read('config.js'), /servicio-horas-v1\.js/); assert.match(read('sw.js'), /servicio-horas-v1\.js/);
});
