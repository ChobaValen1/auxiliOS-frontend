'use strict';
// Mantenimiento > Configuración (maintenance-config-v1.js): validación previa al servidor y reglas de eliminación.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load(roleName) {
  const doc = { readyState: 'loading', addEventListener() {}, getElementById: () => null, querySelector: () => null, body: { insertAdjacentHTML() {}, contains: () => false } };
  const ctx = { document: doc, PERFIL_USUARIO: { user_id: 7, roles: { name: roleName } }, setInterval: () => 0, clearInterval() {}, setTimeout, console };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('maintenance-v2.js', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync('maintenance-config-v1.js', 'utf8'), ctx);
  return ctx;
}
const SEED = {
  workshops: [{ workshop_id: 1, name: 'Diaz Cars', is_active: true }], systems: [{ system_id: 1, code: 'frenos', name: 'Frenos', is_active: true }],
  jobs: [{ job_id: 1, system_id: 1, name: 'Pastillas', is_active: true }, { job_id: 2, system_id: 1, name: 'Discos', is_active: true }], trucks: [], plans: []
};
function setup(role) {
  const ctx = load(role), api = ctx.AuxMantenimiento._api;
  api.S.catalog = SEED;
  api.S.planCat = [{ id: 1, name: 'Service aceite', trigger_type: 'km', interval_km: 10000, activo: true }];
  return ctx.AuxMttoConfig._test;
}

test('el plan pide nombre, cadencia coherente y un aviso previo menor al intervalo', () => {
  const t = setup('administracion');
  const base = { name: 'Correa', trigger_type: 'km', interval_km: '50.000', interval_hours: '', alert_before_km: '500' };
  assert.equal(t.validar({ kind: 'plan', id: null, draft: base }), '');
  assert.match(t.validar({ kind: 'plan', draft: { ...base, name: 'ab' } }), /nombre del plan/);
  assert.match(t.validar({ kind: 'plan', draft: { ...base, interval_km: '' } }), /cuántos km/);
  assert.match(t.validar({ kind: 'plan', draft: { ...base, trigger_type: 'both', interval_hours: '' } }), /cuántas horas/);
  assert.match(t.validar({ kind: 'plan', draft: { ...base, alert_before_km: '50.000' } }), /aviso previo/);
  assert.match(t.validar({ kind: 'plan', draft: { ...base, name: ' service  ACEITE ' } }), /Ya existe/);
  assert.equal(t.validar({ kind: 'plan', id: 1, draft: { ...base, name: 'Service aceite' } }), '', 'editar un plan con su propio nombre no choca');
});

test('taller, sistema y trabajo: nombre único dentro de su lista', () => {
  const t = setup('administracion');
  assert.match(t.validar({ kind: 'workshop', draft: { name: 'diaz  cars' } }), /Ya existe/);
  assert.equal(t.validar({ kind: 'workshop', id: 1, draft: { name: 'Diaz Cars' } }), '');
  assert.match(t.validar({ kind: 'workshop', draft: { name: 'X' } }), /mínimo 2/);
  assert.match(t.validar({ kind: 'job', draft: { name: 'Discos', system_id: 1 } }), /Ya existe/);
  assert.equal(t.validar({ kind: 'job', draft: { name: 'Discos', system_id: 2 } }), '', 'el mismo trabajo en otro sistema es válido');
  assert.match(t.validar({ kind: 'job', draft: { name: 'Nuevo', system_id: '' } }), /sistema/);
});

test('los números se leen con puntos y espacios', () => {
  const t = setup('administracion');
  assert.equal(t.digits('10.000'), 10000);
  assert.equal(t.digits(' 250 '), 250);
  assert.equal(t.digits(''), null);
});
