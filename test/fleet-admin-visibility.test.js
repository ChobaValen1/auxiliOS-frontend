const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const navigation = fs.readFileSync('configuration-center.js', 'utf8');

test('Camiones ya no está en el menú de gestión; el alta sigue en Configuración', () => {
  assert.match(navigation, /MANAGEMENT_ROLES = new Set\(\['administracion', 'supervision'\]\)/);
  assert.doesNotMatch(navigation, /ensureNavNode\('nav-camion'/);
  assert.match(navigation, /if \(camion\) \{ camion\.style\.display = 'none'; camion\.classList\.remove\('aux-top-nav'\); \}/);
  assert.match(navigation, /orderTop\(\[dashboard, canUseManagementTools\(\) \? operations : null, jornadas, mantenimiento, combustible, remitos, payroll, configuration, history\]\)/);
  assert.match(navigation, /addAction\(management, '🚛', 'Camiones', 'Alta y administración de vehículos'/);
  // El chofer conserva su pantalla Camión.
  assert.match(navigation, /ensureDriverNode\('nav-camion', 'camion', '[^']*', 'Camión'\)/);
});

test('un enlace viejo a Camiones lleva a Administración y Supervisión a Mantenimiento', () => {
  const sigma = fs.readFileSync('sigma.js', 'utf8');
  assert.match(sigma, /if \(name === 'camion' && \['administracion','supervision'\]\.includes\([^\n]*\) return window\.goTo\('mantenimiento'\);/);
  const jat = fs.readFileSync('jornadas-admin-tools-v1.js', 'utf8');
  assert.match(jat, /AuxCombustibleFlota\.abrirCarga\(recordId,fecha\)/);
  assert.doesNotMatch(jat, /goTo\('camion'\)/);
  const mtto = fs.readFileSync('maintenance-v2.js', 'utf8');
  assert.doesNotMatch(mtto, /goTo\('camion'\)/);
});

test('Control del camión no renombra la pantalla canónica Camión', () => {
  const control = fs.readFileSync('fleet-control-v1.js', 'utf8');
  assert.doesNotMatch(control, /title: 'FLOTA'/);
  assert.doesNotMatch(control, /SCREENS\.camion\s*=/);
  assert.doesNotMatch(control, /sidenav|nav-dashboard|nav-jornadas-admin|MutationObserver/);
});
