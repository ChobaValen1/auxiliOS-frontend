const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const codigo = fs.readFileSync(path.join(__dirname, '..', 'finish-time-v1.js'), 'utf8');
const T = h => `2026-12-30T${h}:00-03:00`, ahora = Date.parse(T('18:00'));
const tramos = seg => [{ index: 0, durationSeconds: 600 }, { index: 1, durationSeconds: seg }, { index: 2, durationSeconds: 900 }];
function montar(servicios = [], rpc, clip) {
  const window = { OperatorServices: { S: { services: servicios }, service: id => servicios.find(x => x.service_id === id) }, AuxEngancheClip: clip };
  vm.runInNewContext(codigo, { window, _db: { rpc }, Date, setTimeout });
  return window.AuxiliosFinishTime;
}
const hora = x => x && x.fecha.toISOString().slice(11, 16), utc = h => new Date(T(h)).toISOString().slice(11, 16);

test('arribo + carga + viaje de origen a destino (no el viaje desde la base)', () => {
  const x = montar().estimar({ arrived_at: T('12:00'), route_legs: tramos(1800) }, null, ahora);
  assert.equal(hora(x), utc('12:45')); assert.equal(x.minutos, 45); assert.equal(x.tope, false);
});
test('sin traslado usa el tiempo de trabajo, tenga o no recorrido', () => {
  const a = montar();
  assert.equal(hora(a.estimar({ arrived_at: T('12:00'), single_address: true }, null, ahora)), utc('12:20'));
  assert.equal(hora(a.estimar({ arrived_at: T('12:00'), route_legs: tramos(0) }, null, ahora)), utc('12:20'));
});
test('el arribo al servicio siguiente es el tope', () => {
  const x = montar().estimar({ arrived_at: T('12:00'), route_legs: tramos(3600) }, T('12:50'), ahora);
  assert.equal(hora(x), utc('12:50')); assert.equal(x.tope, true);
});
test('sin arribo, sin recorrido, activado o con una hora que todavía no pasó: no estima', () => {
  const a = montar(), s = { arrived_at: T('12:00'), route_legs: tramos(1800) };
  assert.equal(a.estimar({ route_legs: tramos(1800) }, null, ahora), null);
  assert.equal(a.estimar({ arrived_at: T('12:00') }, null, ahora), null);
  assert.equal(a.estimar({ ...s, route_legs: tramos(1800).slice(0, 1) }, null, ahora), null);
  assert.equal(a.estimar({ ...s, driver_activated: true }, null, ahora), null);
  assert.equal(a.estimar(s, null, Date.parse(T('12:30'))), null);
});
test('sugerir pide los tramos, busca el arribo siguiente del mismo chofer e ignora los enganchados', async () => {
  const hace = m => new Date(Date.now() - m * 60000).toISOString(), servicios = [
    { service_id: 'a', responsible_driver_id: 'd', arrived_at: hace(300) }, { service_id: 'b', responsible_driver_id: 'd', arrived_at: hace(270) },
    { service_id: 'c', responsible_driver_id: 'otro', arrived_at: hace(290) }];
  const rpc = async (n, a) => (assert.equal(n, 'get_operator_service_handoff_context_v2'), assert.equal(a.p_service_id, 'a'), { data: { service: { route_legs: tramos(3600) } }, error: null });
  assert.equal((await montar(servicios, rpc).sugerir('a')).fecha.toISOString(), servicios[1].arrived_at);
  assert.equal((await montar(servicios, rpc, { isChained: () => true }).sugerir('a')).tope, false);
  assert.equal(await montar(servicios, async () => ({ data: null, error: { message: 'x' } })).sugerir('a'), null);
});
test('la hora de fin no puede ser futura ni anterior al arribo; el mismo minuto sirve', () => {
  const { problema } = montar(), en = h => Date.parse(T(h)), arribo = en('12:00') + 40000;
  assert.equal(problema(en('12:45'), arribo, ahora), ''); assert.equal(problema(en('12:00'), arribo, ahora), '');
  assert.match(problema(en('11:59'), arribo, ahora), /anterior al arribo/); assert.match(problema(en('18:30'), arribo, ahora), /Todavía no es/);
  assert.match(problema(NaN, arribo, ahora), /Escribí la hora/); assert.equal(problema(en('11:00'), NaN, ahora), '');
});
test('el campo muestra el arribo y lo que duró; pide el día sólo si el arribo no fue hoy', () => {
  const hace = m => new Date(Date.now() - m * 60000).toISOString(), a = montar([{ service_id: 'viejo', arrived_at: hace(60 * 26) }, { service_id: 'sin' }]);
  const viejo = a.field({ arribo: 'viejo' }), sin = a.field({ arribo: 'sin' });
  assert.match(viejo, /Arribo \d\d\/\d\d/); assert.match(viejo, /data-fin-dia/); assert.match(viejo, />26 h</);
  assert.doesNotMatch(sin, /Arribo|data-fin-dia/); assert.match(sin, /type="hidden" id="osl-finish-at"/);
});
