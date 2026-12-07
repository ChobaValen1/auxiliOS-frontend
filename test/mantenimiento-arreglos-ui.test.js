'use strict';
// Mantenimiento v2 (maintenance-v2.js): reglas de la ficha que se validan antes de llamar a la base.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load(roleName) {
  const doc = {
    readyState: 'loading',
    addEventListener() {}, getElementById: () => null, querySelector: () => null,
    body: { insertAdjacentHTML() {}, contains: () => false }
  };
  const ctx = { document: doc, PERFIL_USUARIO: { user_id: 7, roles: { name: roleName } }, setInterval: () => 0, clearInterval() {}, setTimeout, console };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('maintenance-v2.js', 'utf8'), ctx);
  return ctx.AuxMantenimiento;
}

function hoy() { return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }); }

test('solo Administración y el chofer cargan arreglos; Supervisión mira', () => {
  assert.equal(load('administracion').canWrite(), true);
  assert.equal(load('chofer').canWrite(), true);
  assert.equal(load('supervision').canWrite(), false);
  assert.equal(load('supervision').canRead(), true);
  assert.equal(load('operador').canRead(), false);
});

test('la ficha pide camión, km, tipo, estado y trabajos; Resuelto pide taller y costo', () => {
  const m = load('chofer'), S = m._test.S;
  S.catalog = { trucks: [{ truck_id: 1, plate: 'AB123CD', current_km: 100000 }], workshops: [], systems: [], jobs: [], plans: [] };
  S.form = { truck_id: '', performed_on: hoy(), km: '', kind: '', status: '', jobs: [{ system_id: '', job_id: '' }], total_cost: '', workshop_id: '' };
  assert.equal(m._test.validate(), 'Elegí el camión');
  Object.assign(S.form, { truck_id: 1, km: 100100, kind: 'reparacion', status: 'resuelto' });
  assert.equal(m._test.validate(), 'Elegí el sistema del trabajo 1');
  S.form.jobs = [{ system_id: 3, job_id: 'otro', other_text: '  ' }];
  assert.equal(m._test.validate(), 'Escribí qué se hizo en el trabajo 1');
  S.form.jobs[0].other_text = 'Cambio de espejo';
  assert.equal(m._test.validate(), 'Elegí el taller para marcarlo resuelto');
  S.form.workshop_id = 2;
  assert.equal(m._test.validate(), 'Ingresá el costo final para marcarlo resuelto');
  S.form.total_cost = '1500.5';
  assert.equal(m._test.validate(), 'El costo va en pesos enteros, sin centavos');
  S.form.total_cost = '150000';
  assert.equal(m._test.validate(), '');
  S.form.status = 'reportado'; S.form.workshop_id = ''; S.form.total_cost = '';
  assert.equal(m._test.validate(), '', 'una falla reportada no necesita taller ni costo');
});

test('avisa un km raro antes de guardar', () => {
  const m = load('administracion'), S = m._test.S;
  S.catalog = { trucks: [{ truck_id: 1, plate: 'AB123CD', current_km: 100000 }], workshops: [], systems: [], jobs: [], plans: [] };
  S.form = { truck_id: 1, performed_on: hoy(), km: 99000 };
  assert.match(m._test.kmWarning(), /menor al último/);
  S.form.km = 103000;
  assert.match(m._test.kmWarning(), /supera en más de 2\.000/);
  S.form.km = 100500;
  assert.equal(m._test.kmWarning(), '');
});

test('los pendientes se ven aunque sean de otro mes; los KPI cuentan solo lo resuelto del mes', () => {
  const m = load('administracion'), S = m._test.S;
  S.period = '2026-11'; S.chip = 'todos'; S.q = '';
  S.repairs = [
    { repair_id: 1, plate: 'AA', performed_on: '2026-11-10', status: 'resuelto', kind: 'service', total_cost: 100000, jobs: [] },
    { repair_id: 2, plate: 'BB', performed_on: '2026-10-02', status: 'en_taller', kind: 'reparacion', total_cost: null, jobs: [], needs_review: true },
    { repair_id: 3, plate: 'CC', performed_on: '2026-10-05', status: 'resuelto', kind: 'reparacion', total_cost: 50000, jobs: [] }
  ];
  assert.deepEqual(m._test.filtered().map(r => r.repair_id), [1, 2]);
  const k = m._test.kpis();
  assert.equal(k.gasto, 100000);
  assert.equal(k.pendientes, 1);
  assert.equal(k.enTaller, 1);
  assert.equal(k.revisar, 1);
  S.chip = 'revisar';
  assert.deepEqual(m._test.filtered().map(r => r.repair_id), [2]);
});

test('el texto de trabajos junta lo hecho con su posición', () => {
  const m = load('chofer');
  assert.equal(m._test.jobsText({ jobs: [{ job_name: 'Pastillas', position: 'del_izq' }, { other_text: 'Espejo' }] }), 'Pastillas (delantero izq.) · Otro: Espejo');
});

test('por camión: service vencido, días en taller y fallas repetidas salen como alertas y sugerencias', () => {
  const m = load('administracion');
  const t = { truck_id: 1, plate: 'AB123CD', current_km: 200000 };
  const plans = [
    { plan_id: 10, name: 'Service 20.000', plan_estado: 'al_dia', km_restantes: 9000, interval_km: 20000 },
    { plan_id: 11, name: 'Aceite caja', plan_estado: 'vencido', km_restantes: -1200, interval_km: 40000, ultima_fecha: '2026-06-01', ultimo_km: 160000 }
  ];
  const repairs = [
    { repair_id: 1, truck_id: 1, performed_on: '2026-11-25', status: 'en_taller', kind: 'reparacion', workshop_name: 'DiazCars', jobs: [{ system_name: 'Frenos' }] },
    { repair_id: 2, truck_id: 1, performed_on: '2026-10-20', status: 'resuelto', kind: 'reparacion', total_cost: 50000, jobs: [{ system_name: 'Frenos' }] },
    { repair_id: 3, truck_id: 1, performed_on: '2026-09-15', status: 'resuelto', kind: 'reparacion', total_cost: 30000, jobs: [{ system_name: 'Frenos' }] },
    { repair_id: 4, truck_id: 2, performed_on: '2026-11-20', status: 'resuelto', kind: 'service', total_cost: 99999, jobs: [] }
  ];
  const s = m._test.truckSummary(t, plans, repairs, '2026-12-02');
  assert.equal(s.next.plan_id, 11, 'el service más cercano es el vencido');
  assert.equal(s.due, 1);
  assert.equal(s.enTaller.length, 1);
  assert.equal(s.cost12, 80000, 'solo suma lo resuelto de este camión');
  assert.equal(s.costMonth, 0);
  const tonos = s.suggestions.map((x) => x.tone);
  assert.equal(tonos[0], 'danger', 'lo vencido va primero');
  assert.match(s.suggestions[0].text, /Aceite caja vencido hace 1\.200/);
  assert.ok(s.suggestions.some((x) => /7 días en el taller/.test(x.text)));
  assert.ok(s.suggestions.some((x) => x.tone === 'info' && /Frenos: 3 arreglos en 90 días/.test(x.text)));
  assert.equal(s.alerts, 2, 'las sugerencias informativas no cuentan como alerta');

  const sinPlan = m._test.truckSummary({ truck_id: 3, plate: 'ZZ' }, [], [], '2026-12-02');
  assert.ok(sinPlan.suggestions.some((x) => x.act === 'asignar'));
  const calculando = m._test.truckSummary({ truck_id: 3, plate: 'ZZ' }, undefined, [], '2026-12-02');
  assert.equal(calculando.suggestions.length, 0, 'mientras carga los planes no inventa alertas');
});

test('por camión: los filtros y la búsqueda ordenan primero a los que tienen alertas', () => {
  const m = load('administracion'), S = m._test.S;
  const a = m._test.truckSummary({ truck_id: 1, plate: 'AA111AA', numero_interno: '1' }, [{ plan_id: 1, name: 'S', plan_estado: 'al_dia', km_restantes: 5000, interval_km: 10000 }], [], '2026-12-02');
  const b = m._test.truckSummary({ truck_id: 2, plate: 'BB222BB', numero_interno: '2' }, [{ plan_id: 1, name: 'S', plan_estado: 'vencido', km_restantes: -10, interval_km: 10000 }], [], '2026-12-02');
  const c = m._test.truckSummary({ truck_id: 3, plate: 'CC333CC', numero_interno: '3' }, [], [], '2026-12-02');
  S.fq = ''; S.fchip = 'todos';
  assert.deepEqual(m._test.fleetFiltered([a, b, c]).map((s) => s.truck.truck_id), [2, 3, 1]);
  S.fchip = 'vencidos';
  assert.deepEqual(m._test.fleetFiltered([a, b, c]).map((s) => s.truck.truck_id), [2]);
  S.fchip = 'sinplan';
  assert.deepEqual(m._test.fleetFiltered([a, b, c]).map((s) => s.truck.truck_id), [3]);
  S.fchip = 'todos'; S.fq = 'aa111';
  assert.deepEqual(m._test.fleetFiltered([a, b, c]).map((s) => s.truck.truck_id), [1]);
});

test('la ficha paso a paso marca el campo que falta en cada paso', () => {
  const m = load('chofer'), S = m._test.S;
  S.catalog = { trucks: [{ truck_id: 1, plate: 'AB123CD', current_km: 100000 }], workshops: [], systems: [], jobs: [], plans: [] };
  S.form = { truck_id: 1, performed_on: hoy(), km: 99000, kind: '', status: '', jobs: [{ system_id: '', job_id: '' }], total_cost: '', workshop_id: '' };
  S.kmOk = false;
  assert.deepEqual(Array.from(m._test.stepError(0)), ['Revisá el km y confirmalo si está bien', 'km_ok']);
  S.kmOk = true;
  assert.equal(m._test.stepError(0), null);
  assert.deepEqual(Array.from(m._test.stepError(1)), ['Elegí el tipo de arreglo', 'kind']);
  S.form.kind = 'reparacion';
  assert.deepEqual(Array.from(m._test.stepError(1)), ['Elegí el sistema del trabajo 1', 'job-0-system']);
  S.form.jobs = [{ system_id: 2, job_id: 5 }, { system_id: 3, job_id: '' }];
  assert.deepEqual(Array.from(m._test.stepError(1)), ['Elegí el trabajo 2', 'job-1-job']);
  assert.deepEqual(Array.from(m._test.stepError(2)), ['Elegí el estado', 'status']);
  S.form.status = 'resuelto';
  assert.deepEqual(Array.from(m._test.stepError(2)), ['Elegí el taller para marcarlo resuelto', 'workshop_id']);
});

test('fleetStats, planColumns y monthKeys del Resumen de Mantenimiento', () => {
  const { fleetStats, planColumns, monthKeys, moneyK } = load('chofer')._test;
  const ks = monthKeys('2026-12-03', 12);
  assert.equal(ks.length, 12);
  assert.equal(ks[11], '2026-12');
  assert.equal(ks[0], '2026-01');
  assert.equal(moneyK(1500000), '$1,5 M');
  const st = fleetStats([], [], '2026-12-03');
  assert.equal(st.total, 0);
  assert.equal(st.costMonths.length, 12);
  assert.equal(planColumns([]).length, 0);
});
