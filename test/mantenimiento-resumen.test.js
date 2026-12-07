// Resumen de Mantenimiento (maqueta v13): números que ve la gerencia, sin DOM.
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../ui/truck-types-v1.js'); // deja globalThis.AuxTiposMovil
const R = require('../maintenance-resumen-v3.js');

const trucks = [{ truck_id: 1, plate: 'AAA111', current_km: 100000 }, { truck_id: 2, plate: 'BBB222' }, { truck_id: 3, plate: 'CCC333' }];
const km = { trucks: [{ truck_id: 1, tipo_equipo: 'grua' }], km: [
  { truck_id: 1, ym: '2026-11', km: 10000 }, { truck_id: 2, ym: '2026-11', km: 10000 }, { truck_id: 2, ym: '2025-01', km: 99999 }] };
const rep = (o) => Object.assign({ status: 'resuelto', can_see_cost: true, jobs: [{ system_name: 'Frenos' }], workshop_name: 'Diaz Cars' }, o);
const repairs = [
  rep({ truck_id: 1, performed_on: '2026-11-10', total_cost: 300000, taller_in: '2026-11-08', taller_out: '2026-11-12' }),
  rep({ truck_id: 2, performed_on: '2026-11-11', total_cost: 100000, workshop_name: 'Pinacars', jobs: [{ system_name: 'Motor' }] }),
  rep({ truck_id: 2, performed_on: '2026-11-20', total_cost: null }),
  rep({ truck_id: 1, performed_on: '2026-12-01', status: 'en_taller', total_cost: null, taller_in: '2026-12-04' }),
  rep({ truck_id: 3, performed_on: '2026-11-01', status: 'cancelado', total_cost: 999999 }),
];

test('costo por km de la flota, límite +25 % y meses fuera de la ventana', () => {
  const st = R.compute(trucks, repairs, km, '2026-12-06');
  assert.equal(st.months.length, 12);
  assert.equal(st.gasto12, 400000);
  assert.equal(st.km12, 20000, 'el km de enero 2025 queda afuera');
  assert.equal(st.costKm, 20);
  assert.equal(st.limite, 25);
  const a = st.rows.find((r) => r.id === 1), b = st.rows.find((r) => r.id === 2);
  assert.equal(a.costKm, 30);
  assert.equal(b.costKm, 10);
  assert.equal(b.n, 2, 'cuenta el resuelto sin costo como arreglo');
  assert.equal(st.sinCosto, 1);
  assert.equal(st.rows.find((r) => r.id === 3).n, 0, 'el cancelado no cuenta');
  assert.equal(a.tipo, 'grua');
});

test('días en el taller: salida - ingreso, y hoy si sigue adentro', () => {
  const st = R.compute(trucks, repairs, km, '2026-12-06');
  const a = st.rows.find((r) => r.id === 1);
  assert.equal(a.dias, 4 + 2);
  assert.equal(a.ingresos, 2);
  assert.equal(st.tiempoMedio, 3);
  assert.ok(st.hasDias);
  assert.ok(st.disp > 98 && st.disp < 100);
});

test('sobrecosto: gasto real menos el gasto al costo por km de la flota', () => {
  const st = R.compute(trucks, repairs, km, '2026-12-06');
  const s = R.sobrecosto(st);
  assert.deepEqual(s.map((x) => [x.row.id, x.v]), [[1, 100000], [2, -100000]]);
});

test('sin costos cargados: no inventa costo por km ni matriz', () => {
  const st = R.compute(trucks, repairs.map((r) => Object.assign({}, r, { total_cost: null })), km, '2026-12-06');
  assert.equal(st.costKm, null);
  assert.equal(st.hasCost, false);
  const html = R.render(st, { gasto: 'mes', tab: 'cam', sort: { k: 'gasto', d: -1 } });
  assert.match(html, /Cargá el costo de los arreglos para ver la matriz/);
  assert.match(html, /tiene costo cargado/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test('el render con datos no deja NaN y marca en ámbar al que pasa el límite', () => {
  const st = R.compute(trucks, repairs, km, '2026-12-06');
  for (const tab of ['cam', 'sis', 'tal', 'tip']) {
    const html = R.render(st, { gasto: '12', tab, sort: { k: 'costKm', d: -1 } });
    assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  }
  const html = R.render(st, { gasto: 'mes', tab: 'cam', sort: { k: 'gasto', d: -1 } });
  assert.match(html, /class="pt u[^"]*"[^>]*data-id="1"/);
  assert.match(html, /Límite \$25/);
});
