// Combustible de toda la flota (fuel-fleet-v1.js): avisos «Para revisar», totales y menú.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
global.AuxiliosFuelEfficiency = require('../fuel-efficiency-v1.js');
require('../fuel-fleet-v1.js');
const T = globalThis.AuxCombustibleFlota._test;

function carga(o) { return Object.assign({ fuel_id: 1, truck_id: 1, fuel_date: '2026-12-01', liters: 50, price_per_liter: 2600, total_cost: 130000, km_at_load: 1000, ticket_path: 'x.jpg', voided_at: null }, o); }
function preparar(rows) { T.st.all = rows; T.st.rinde = {}; T.st.prom = {}; T.resetMediana(); }

test('litros y precio invertidos quedan marcados y fuera de los totales', () => {
  const buena = [1, 2, 3, 4].map(i => carga({ fuel_id: i }));
  const invertida = carga({ fuel_id: 525, liters: 2505, price_per_liter: 52.12, total_cost: 130560.6 });
  preparar([...buena, invertida]);
  assert.equal(T.dudosa(invertida), true);
  assert.equal(T.dudosa(buena[0]), false);
  assert.deepEqual(T.motivos(invertida), ['dudosa']);
  const t = T.totales(T.st.all);
  assert.equal(t.cargas, 5);
  assert.equal(t.fuera, 1);
  assert.equal(t.litros, 200, 'los 2.505 L no suman');
});

test('un precio por litro muy bajo también es dudoso, aunque los litros sean normales', () => {
  const rows = [1, 2, 3].map(i => carga({ fuel_id: i }));
  const rara = carga({ fuel_id: 9, liters: 27, price_per_liter: 49.8, total_cost: 1344 });
  preparar([...rows, rara]);
  assert.equal(T.dudosa(rara), true);
});

test('sin ticket y sin km son avisos; las anuladas no avisan ni suman', () => {
  const sinTicket = carga({ fuel_id: 2, ticket_path: null });
  const sinKm = carga({ fuel_id: 3, km_at_load: null });
  const anulada = carga({ fuel_id: 4, ticket_path: null, voided_at: '2026-12-02T10:00:00Z' });
  preparar([carga({}), sinTicket, sinKm, anulada]);
  assert.deepEqual(T.motivos(sinTicket), ['sin_ticket']);
  assert.deepEqual(T.motivos(sinKm), ['sin_km']);
  assert.deepEqual(T.motivos(anulada), []);
  const t = T.totales(T.st.all);
  assert.equal(t.cargas, 3);
  assert.equal(t.sinTicket, 1);
});

test('el rinde de la flota suma km y litros (no promedia promedios)', () => {
  preparar([carga({ fuel_id: 1 }), carga({ fuel_id: 2 })]);
  T.st.rinde = { 1: { kml: 10, km: 500, litros: 50 }, 2: { kml: 5, km: 100, litros: 20 } };
  const t = T.totales(T.st.all);
  assert.equal(t.km, 600);
  assert.equal(t.litrosKm, 70);
});

test('consumo alto y odómetro que no cierra salen del rinde del camión', () => {
  const r = [carga({ fuel_id: 1 }), carga({ fuel_id: 2 })];
  preparar(r);
  T.st.rinde = { 1: { kml: 4, km: 200, litros: 50 }, 2: { razon: 'inconsistente' } };
  T.st.prom = { 1: 8 };
  assert.ok(T.motivos(r[0]).includes('consumo'));
  assert.ok(T.motivos(r[1]).includes('odometro'));
});

test('el mes anterior va del día 1 al último día', () => {
  T.st.periodo = 'mes-ant';
  const r = T.rango();
  assert.match(r.desde, /^\d{4}-\d{2}-01$/);
  assert.equal(r.desde.slice(0, 7), r.hasta.slice(0, 7));
  T.st.periodo = '30';
});

test('Combustible entra en el menú después de Mantenimiento, sólo para Administración y Supervisión', () => {
  const cc = fs.readFileSync('configuration-center.js', 'utf8'), js = fs.readFileSync('fuel-fleet-v1.js', 'utf8'), cfg = fs.readFileSync('config.js', 'utf8'), sw = fs.readFileSync('sw.js', 'utf8');
  assert.match(cc, /camion, mantenimiento, combustible, remitos/);
  assert.match(cc, /'nav-mantenimiento', 'nav-combustible', 'nav-remitos'/);
  assert.match(js, /rol\(\) === 'administracion' \|\| rol\(\) === 'supervision'/);
  assert.match(cfg, /\/fuel-fleet-v1\.js/);
  assert.match(sw, /'\/fuel-fleet-v1\.css','\/fuel-fleet-v1\.js'/);
});

test('Registrar carga usa la carga de Administración dentro de una jornada, no la del chofer', () => {
  const js = fs.readFileSync('fuel-fleet-v1.js', 'utf8');
  assert.match(js, /AuxFuelTickets\.openNew\(Number\(j\.getAttribute\('data-cbf-log'\)\)/);
  assert.doesNotMatch(js, /openFuelModal/);
});

test('editar o adjuntar un ticket avisa a la pantalla de Combustible', () => {
  assert.match(fs.readFileSync('fuel-tickets-v1.js', 'utf8'), /auxilios:fuel-changed/);
  assert.match(fs.readFileSync('fuel-admin-editor.js', 'utf8'), /auxilios:fuel-changed/);
});

test('avisa del móvil que trabaja y no carga combustible', () => {
  const trucks = { 5: { truck_id: 5, plate: 'PHG898', status: 'active' }, 2: { truck_id: 2, plate: 'HSF392', status: 'active' }, 9: { truck_id: 9, plate: 'OFF', status: 'inactive' } };
  const cargas = [];
  // PHG898 cargaba cada 2 días y dejó de cargar el 23/11; HSF392 cargó hace 5 días (normal para él: cada 2).
  ['2026-11-15', '2026-11-17', '2026-11-19', '2026-11-21', '2026-11-23'].forEach(d => cargas.push({ truck_id: 5, fuel_date: d }));
  ['2026-11-27', '2026-11-29', '2026-12-01', '2026-12-03'].forEach(d => cargas.push({ truck_id: 2, fuel_date: d }));
  cargas.push({ truck_id: 5, fuel_date: '2026-12-06', voided_at: '2026-12-06T10:00:00Z' }); // anulada: no cuenta
  const jornadas = [];
  ['2026-11-25', '2026-11-28', '2026-12-02', '2026-12-05', '2026-12-08'].forEach(d => jornadas.push({ truck_id: 5, log_date: d, km_recorridos: 200 }));
  ['2026-12-05', '2026-12-08'].forEach(d => jornadas.push({ truck_id: 2, log_date: d, km_recorridos: 300 }));
  ['2026-12-05', '2026-12-08'].forEach(d => jornadas.push({ truck_id: 9, log_date: d, km_recorridos: 300 }));
  const r = T.sinCargar(trucks, cargas, jornadas, '2026-12-08');
  assert.equal(r.length, 1);
  assert.equal(r[0].truck_id, '5');
  assert.equal(r[0].dias, 15);
  assert.equal(r[0].jornadas, 5);
  assert.equal(r[0].km, 1000);
});

test('un móvil parado no avisa aunque haga días que no carga', () => {
  const trucks = { 1: { truck_id: 1, status: 'active' } };
  const r = T.sinCargar(trucks, [{ truck_id: 1, fuel_date: '2026-11-01' }], [{ truck_id: 1, log_date: '2026-11-20', km_recorridos: 4 }], '2026-12-08');
  assert.equal(r.length, 0, 'una sola jornada desde la última carga no alcanza');
});
