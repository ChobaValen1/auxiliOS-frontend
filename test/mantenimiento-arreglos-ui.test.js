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
