const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('Documentación ya no tiene la pestaña de Emergencias', () => {
  const html = read('Index.html'), sigma = read('sigma.js');
  assert.doesNotMatch(html, /doc-tab-emergencias|doc-panel-emergencias|modal-emergencia-item/);
  assert.doesNotMatch(sigma, /renderEmergencias|cargarEmergencias|EmergenciaItem/);
  assert.match(sigma, /\['camion','chofer'\]\.forEach/);
});

test('el chofer ya no tiene SOS ni el acceso rápido a Emergencias', () => {
  const html = read('Index.html'), sigma = read('sigma.js'), resumen = read('driver-summary-v1.js');
  assert.doesNotMatch(html, /dash-emergencias-quick|abrirEmergenciasDirecto/);
  assert.doesNotMatch(sigma, /abrirEmergenciasDirecto|dash-emergencias-quick/);
  assert.doesNotMatch(resumen, /drs-sos|abrirEmergenciasDirecto/);
});

test('Configuración ya no ofrece la herramienta SOS del chofer', () => {
  const html = read('Index.html'), center = read('configuration-center.js'), sigma = read('sigma.js');
  assert.doesNotMatch(html, /tab-emergencias/);
  assert.doesNotMatch(center, /tab-emergencias|SOS del chofer/);
  assert.doesNotMatch(sigma, /tab-emergencias/);
});
