const test = require('node:test'), assert = require('node:assert/strict');
const D = require('../direcciones-v1.js');
// Todas las direcciones y los puntos son inventados.
const s = (mainText, secondaryText, placeId) => ({ mainText, secondaryText, placeId: placeId || mainText, text: `${mainText}, ${secondaryText}` });
const mapa = (respuestas, puntos) => ({
  pedidas: [],
  async buscar(q) { this.pedidas.push(q); const k = Object.keys(respuestas).find(x => q.startsWith(x)); return k ? respuestas[k] : []; },
  async punto(x) { const p = puntos[x.placeId]; return p ? { id: x.placeId, texto: p[2] || x.text, lat: p[0], lng: p[1] } : null; },
});
const PB = 'BUENOS AIRES', sit = (calle, localidad) => ({ calle, localidad, texto: [calle, localidad].filter(Boolean).join(', ') });

test('coordenadas: sólo acepta puntos dentro de la Argentina', () => {
  assert.deepEqual(D.coordenadas('-34.900000,-57.900000'), { lat: -34.9, lng: -57.9 });
  for (const v of ['', ',,,', '0,0', '40.1,-3.2', '[object Object]', undefined]) assert.equal(D.coordenadas(v), null);
});
test('Py y Margall es una calle con altura, y las esquinas siguen siendo esquinas', () => {
  assert.equal(D.esquina('PY Y MARGALL 100'), null);
  assert.ok(D.esquina('Calle 7 y Calle 50'));
  assert.ok(D.esquina('Mitre y Frias'));
  assert.ok(D.esquina('Calle Mitre & Frias'));
});
test('entre varias, gana la única que es exactamente esa calle en esa localidad', () => {
  const l = [s('C M Rivadavia 100', 'Valeria del Mar, Provincia de Buenos Aires'), s('Rivadavia 100', 'Pinamar, Provincia de Buenos Aires')];
  assert.equal(D.direccionSegura(sit('Rivadavia 100', 'Pinamar'), l), 1);
});
test('la misma calle y altura dos veces en la misma localidad no se adivina', async () => {
  const l = [s('Mitre 100', 'Pinamar, Provincia de Buenos Aires', 'a'), s('Mitre 100', 'Pinamar, Provincia de Buenos Aires', 'b')];
  assert.equal(D.direccionSegura(sit('Mitre 100', 'Pinamar'), l), -1);
});
test('sin dirección que cierre, usa las coordenadas del portal y conserva el texto del pedido', async () => {
  const m = mapa({ '-37.1': [s('Ruta sin nombre', 'Pinamar', 'xy')] }, { xy: [-37.1, -56.9] });
  const r = await D.reconocer(sit('Ruta 99 y Autovia', 'Pinamar'), PB, '', '-37.100000,-56.900000', m);
  assert.equal(r.nivel, 'segura'); assert.deepEqual([r.lat, r.lng], [-37.1, -56.9]);
  assert.equal(r.texto, 'Ruta 99 y Autovia, Pinamar, BUENOS AIRES');
});
test('si el mapa no contesta por las coordenadas, el punto sigue siendo el del portal', async () => {
  const r = await D.reconocer(sit('Ruta 99', 'Pinamar'), PB, '', '-37.100000,-56.900000', mapa({}, {}));
  assert.deepEqual([r.lat, r.lng, r.nivel], [-37.1, -56.9, 'segura']);
});
test('si el portal y Google quedan lejos, avisa y no lo da por seguro', async () => {
  const m = mapa({ 'Mitre 100': [s('Mitre 100', 'Pinamar, Provincia de Buenos Aires', 'a')] }, { a: [-37.1, -56.9] });
  const r = await D.reconocer(sit('Mitre 100', 'Pinamar'), PB, '', '-37.200000,-56.900000', m);
  assert.equal(r.nivel, 'probable'); assert.match(r.porque, /11,1 km/);
});
test('una letra o un nombre de más queda como probable, nunca segura', async () => {
  const m = mapa({ 'Juan P Recando 100': [s('Recando 100', 'Pinamar, Provincia de Buenos Aires', 'a')] }, { a: [-37.1, -56.9] });
  const r = await D.reconocer(sit('Juan P Recando 100', 'Pinamar'), PB, '', '', m);
  assert.equal(r && r.nivel, 'probable');
});
test('la referencia confirma o contradice la altura', async () => {
  const con = lat => mapa({ 'Mitre 100': [s('Mitre 100', 'Pinamar, Provincia de Buenos Aires', 'a')], 'Mitre &': [s('Mitre & Frias', 'Pinamar, Provincia de Buenos Aires', 'e')] }, { a: [-37.1, -56.9], e: [lat, -56.9] });
  const cerca = await D.reconocer(sit('Mitre 100', 'Pinamar'), PB, 'ESQ FRIAS', '', con(-37.101));
  assert.equal(cerca.nivel, 'segura'); assert.match(cerca.porque, /referencia/);
  const lejos = await D.reconocer(sit('Mitre 100', 'Pinamar'), PB, 'ESQ FRIAS', '', con(-37.12));
  assert.equal(lejos.nivel, 'probable');
});
test('el comercio que nombra la referencia ubica el pedido, y queda para confirmar', async () => {
  const m = mapa({ 'YPF PUENTE 99': [s('YPF Puente 99', 'Autopista, Pinamar, Provincia de Buenos Aires', 'y')] }, { y: [-37.1, -56.9] });
  const r = await D.reconocer(sit('Mitre & Lejana', 'Pinamar'), PB, 'YPF PUENTE 99', '', m);
  assert.equal(r.nivel, 'probable'); assert.match(r.texto, /YPF Puente 99/);
  assert.equal(await D.reconocer(sit('Mitre & Lejana', 'Pinamar'), PB, '', '', m), null);
});
test('los km de SOS confirman o contradicen el recorrido', () => {
  assert.equal(D.kmCoinciden('116', 115.8), true);
  assert.equal(D.kmCoinciden('30', 24.7), false);
  assert.equal(D.kmCoinciden('0', 10), null);
  assert.equal(D.kmCoinciden('', 10), null);
});
test('una calle sin altura se ubica en la esquina que nombra la referencia, y queda para confirmar', async () => {
  const m = mapa({ 'CALLE 99 & frias': [s('Calle 99 & Frias', 'Pinamar, Provincia de Buenos Aires', 'e')] }, { e: [-37.1, -56.9] });
  const r = await D.reconocer(sit('CALLE 99', 'PINAMAR'), PB, 'entre mitre y frias', '', m);
  assert.equal(r && r.nivel, 'probable'); assert.equal(r.lat, -37.1);
  assert.equal(await D.reconocer(sit('CALLE 99', 'PINAMAR'), PB, 'porton verde', '', m), null);
  assert.deepEqual(D.crucesDe('e/ 12 Y 13'), ['Calle 12', 'Calle 13']);
});
test('la localidad no se confunde con una calle que se llama igual', () => {
  const l = [s('General Madariaga', 'Lanús, Provincia de Buenos Aires', 'x'), s('General Juan Madariaga', 'Provincia de Buenos Aires, Argentina', 'ok')];
  assert.equal(D.localidadDe('GENERAL MADARIAGA', l).placeId, 'ok');
  assert.equal(D.localidadDe('Pinamar', []), null);
});
