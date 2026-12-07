const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const js = fs.readFileSync('dashboard-resumen-v1.js', 'utf8');
const index = fs.readFileSync('Index.html', 'utf8');
const sql = fs.readFileSync('migrations/20261207130000_dashboard_facturacion_camiones_v1.sql', 'utf8');

function cargar() {
  const nodos = { 'dashx-fact-camiones': { innerHTML: '' } };
  const win = { AuxDash: { registrarSeccion() {}, setFiltro() {} }, AuxDashCharts: { PALETA: [] } };
  const ctx = { window: win, document: { getElementById: id => nodos[id] || null, addEventListener() {} }, console };
  vm.runInNewContext(js, ctx);
  return { api: win.AuxDashResumen, nodos };
}

const RAW = {
  servicios: 5, monto: 1000,
  por_camion: [
    { truck_id: null, tipo_fila: 'sin_camion', monto: 50, km: 5, servicios: 1, relevos: 0, prestadoras: [] },
    { truck_id: 2, tipo_fila: 'camion', interno: 'MOVIL 116', patente: 'AA593QS', tipo_equipo: 'grua', monto: 300, km: 30, servicios: 2, relevos: 1,
      prestadoras: [{ nombre: 'IKE', monto: 300, km: 30, servicios: 2 }] },
    { truck_id: 1, tipo_fila: 'camion', interno: 'Movil 201', patente: 'NQZ933', tipo_equipo: 'pickup', monto: 550, km: 50, servicios: 2, relevos: 1, prestadoras: [] },
    { truck_id: null, tipo_fila: 'tercerizado', monto: 100, km: 10, servicios: 1, relevos: 0, prestadoras: [] }
  ]
};

test('ordena los móviles por facturado y deja sin camión y tercerizado al final', () => {
  const { api } = cargar();
  const c = api.normalizarCamiones(RAW);
  assert.deepEqual(Array.from(c.filas, f => f.nombre), ['Móvil 201', 'Móvil 116', 'Sin camión registrado', 'Tercerizado']);
  assert.equal(c.camiones, 2);
  assert.equal(c.relevos, 1, 'un relevo aparece en los dos camiones pero es un solo servicio');
  assert.equal(c.filas[1].equipo, 'Grúa');
});

test('pinta la tabla con $/km y la nota del relevo', () => {
  const { api, nodos } = cargar();
  api.pintarCamiones({ camionesData: api.normalizarCamiones(RAW) });
  const html = nodos['dashx-fact-camiones'].innerHTML;
  assert.match(html, /<th class="rsm-num">\$\/km<\/th>/);
  assert.match(html, /\$ 11<\/td>/, '550 / 50 km');
  assert.match(html, /se reparten por los km de cada tramo/);
  assert.match(html, /Tercerizado/);
});

test('sin la función en la base muestra un aviso en vez de romper el Resumen', () => {
  const { api, nodos } = cargar();
  api.pintarCamiones(null, 'La facturación por camión todavía no está disponible en la base.');
  assert.match(nodos['dashx-fact-camiones'].innerHTML, /todavía no está disponible/);
  assert.match(js, /rpc\(RPC_CAM,[^\n]*\.catch\(/);
});

test('el detalle por camión vive en la misma tarjeta que el de prestadoras, con un selector', () => {
  const card = index.slice(index.indexOf('id="rsm-provider-detail"'), index.indexOf('</section>', index.indexOf('id="rsm-provider-detail"')));
  assert.match(card, /id="dashx-fact-empresas"/);
  assert.match(card, /id="dashx-fact-camiones" hidden/);
  assert.match(card, /data-detalle-vista="prestadora" aria-pressed="true">Prestadora</);
  assert.match(card, /data-detalle-vista="camion" aria-pressed="false">Camión</);
  assert.doesNotMatch(index, /rsm-truck-detail/);
});

test('la función reparte el relevo por km y toma el camión del historial de asignaciones', () => {
  assert.match(sql, /create or replace function public\.dashboard_facturacion_camiones_v1/);
  assert.match(sql, /operator_service_assignments/);
  assert.match(sql, /order by \(a\.status = 'completed'\) desc/);
  assert.match(sql, /rel\.d1 \/ \(rel\.d1 \+ rel\.d2\)/);
  assert.match(sql, /handed_over_at is not null/);
  assert.match(sql, /'administracion', 'facturacion', 'supervision'/);
  assert.match(sql, /grant execute on function public\.dashboard_facturacion_camiones_v1/);
});
