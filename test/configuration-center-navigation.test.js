'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('configuration center remains the single backoffice navigation owner', () => {
  const center = read('configuration-center.js');
  const config = read('config.js');

  assert.match(center, /BACKOFFICE_ROLES = new Set\(\['administracion', 'supervision', 'facturacion'\]\)/);
  assert.match(center, /function configureBackofficeNavigation/);
  assert.match(center, /orderTop\(\[dashboard, canUseManagementTools\(\) \? operations : null, jornadas, mantenimiento, combustible, remitos, payroll, configuration, history\]\)/);
  assert.match(center, /document\.getElementById\('nav-registro'\)/);
  assert.match(center, /registro\.remove\(\)/);
  assert.doesNotMatch(config, /frequent-navigation/);
});

test('daily administration modules stay in the main sidenav', () => {
  const center = read('configuration-center.js');
  const css = read('configuration-center.css');

  // El ícono ya no es un emoji literal (ahora es un SVG monocromático),
  // así que solo se verifica que el id/ruta/label sigan conectados igual.
  assert.match(center, /ensureNavNode\('nav-jornadas-admin', 'jornadas-admin', '[^']*', 'Jornadas', false\)/);
  // Camiones salió del menú de gestión (la flota está en Mantenimiento y Combustible).
  assert.doesNotMatch(center, /ensureNavNode\('nav-camion'/);
  assert.match(center, /ensureNavNode\('nav-remitos', 'remitos', '[^']*', 'Remitos', false\)/);
  assert.doesNotMatch(center, /moveTo\([^\n]*document\.getElementById\('nav-camion'\)/);
  assert.doesNotMatch(center, /moveTo\([^\n]*document\.getElementById\('nav-jornadas-admin'\)/);
  assert.doesNotMatch(center, /moveTo\([^\n]*document\.getElementById\('nav-remitos'\)/);
  assert.doesNotMatch(css, /sidenav > #nav-camion,/);
  assert.doesNotMatch(css, /sidenav > #nav-jornadas-admin,/);
  assert.doesNotMatch(css, /sidenav > #nav-remitos,/);
  assert.match(center, /\['nav-jornadas-admin', 'nav-camion', 'nav-mantenimiento', 'nav-combustible', 'nav-remitos'\]\.forEach/);
});

test('configuration restores existing personnel vehicle and maintenance tools without duplicating their CRUD', () => {
  const center = read('configuration-center.js');
  const sigma = read('sigma.js');

  for (const tab of ['tab-usuarios', 'tab-flota', 'tab-mi-cuenta']) {
    assert.ok(center.includes(tab), `${tab} must remain reachable from Configuration`);
  }
  assert.match(center, /openSettingsHub/);
  assert.match(center, /switchConfigTab/);
  assert.match(center, /Personal \/ Choferes/);
  assert.match(center, /Camiones/);
  // Mantenimiento, Documentación y Grilla ya están en el menú lateral: Configuración no los repite.
  assert.doesNotMatch(center, /tab-mantenimiento|Planes y talleres|irModuloConfiguracion\('(documentos|grilla)'\)/);
  assert.doesNotMatch(center, /tab-planes/);   // el catálogo de planes se maneja desde Camión › Planes
  assert.match(center, /moveTo\(administration, document\.getElementById\('nav-documentos'\)\)/);
  assert.match(center, /moveTo\(administration, document\.getElementById\('nav-grilla'\)\)/);
  assert.doesNotMatch(center, /moveTo\(administration, document\.getElementById\('nav-sueldos'\)\)/);
  assert.doesNotMatch(center, /function openNuevoUsuarioModal/);
  assert.doesNotMatch(center, /function openNuevoVehiculoModal/);
  assert.doesNotMatch(center, /function openAdminPlanModal/);
  assert.match(sigma, /'tab-usuarios':\s*\{[^\n]*action: 'openNuevoUsuarioModal\(\)'/);
  assert.match(sigma, /btnNew\.setAttribute\('onclick', meta\.action\)/);
  assert.doesNotMatch(sigma, /btnNew\.onclick = window\[meta\.action\]/);
});

test('Peajes belongs to Configuration and toll module has no navigation ownership', () => {
  const center = read('configuration-center.js');
  const tolls = read('toll-management.js');
  const config = read('config.js');

  assert.match(center, /CONFIG_CHILD_ROUTES = new Set\([^\n]*'peajes'/);
  assert.match(center, /ensureNavNode\('nav-peajes', 'peajes', '🛣', 'Peajes y Adicionales'\)/);
  assert.match(center, /moveTo\(catalogs, document\.getElementById\('nav-peajes'\)\)/);
  assert.match(center, /route\('Peajes',.*'peajes'\)/);
  assert.match(config, /loadAuxiliosModule\('auxilios-toll-management', '\/toll-management\.js'\)/);
  assert.doesNotMatch(tolls, /nav-peajes/);
  assert.doesNotMatch(tolls, /querySelector\('\.sidenav/);
  assert.doesNotMatch(tolls, /insertAdjacentHTML\('beforebegin'/);
  assert.match(tolls, /if\(name==='peajes'\)load\(\)/);
});

test('driver navigation remains explicit and isolated from backoffice navigation', () => {
  const center = read('configuration-center.js');

  assert.match(center, /function configureDriverNavigation/);
  assert.match(center, /ensureDriverNode\('nav-dashboard', 'dashboard', '[^']*', 'Panel'\)/);
  assert.match(center, /ensureDriverNode\('nav-registro', 'registro', '[^']*', 'Km'\)/);
  assert.match(center, /ensureDriverNode\('nav-camion', 'camion', '[^']*', 'Camión'\)/);
  assert.match(center, /ensureDriverNode\('nav-remitos', 'remitos', '[^']*', 'Remitos'\)/);
  assert.doesNotMatch(center, /BACKOFFICE_ROLES[^\n]*chofer/);
});

test('history exposes the four business questions and extracts only safe audit fields', () => {
  const center = read('configuration-center.js');

  assert.match(center, /before_status:before_data->>status/);
  assert.match(center, /after_status:after_data->>status/);
  assert.match(center, /before_voided_at:before_data->>voided_at/);
  assert.match(center, /after_voided_at:after_data->>voided_at/);
  assert.match(center, /before_is_active:before_data->>is_active/);
  assert.match(center, /after_is_active:after_data->>is_active/);
  assert.doesNotMatch(center, /event_id,occurred_at,actor_id,operation,entity_table,entity_id,before_data,after_data/);
  assert.match(center, /Qué hizo/);
  assert.match(center, /Sobre qué lo hizo/);
  assert.match(center, /Quién lo hizo/);
  assert.match(center, /Cuándo lo hizo/);
  assert.match(center, /CREACIÓN/);
  assert.match(center, /MODIFICACIÓN/);
  assert.match(center, /ANULACIÓN/);
  assert.match(center, /ELIMINACIÓN/);
  assert.match(center, /loadLookupMap\('users', 'user_id', \['full_name', 'email'\]/);
  assert.match(center, /loadLookupMap\('service_concepts', 'concept_id', \['name'\]/);
  assert.match(center, /loadLookupMap\('companies', 'company_id', \['trade_name', 'legal_name'\]/);
  assert.match(center, /before_is_active\)\.toLowerCase\(\) === 'true'/);
  assert.doesNotMatch(center, /<td>\$\{esc\(row\.actor_id\)/);
});

test('canonical navigation assets are loaded checked and precached', () => {
  const config = read('config.js');
  const serviceWorker = read('sw.js');
  const pkg = read('package.json');
  const cacheVersion = Number(serviceWorker.match(/auxilios(?:-billing-phase2)?-v(\d+)/)?.[1] || 0);

  assert.match(config, /auxilios-configuration-center/);
  assert.match(config, /auxilios-toll-management/);
  assert.match(config, /auxilios-fleet-control-v1/);
  assert.match(serviceWorker, /'\/configuration-center\.js'/);
  assert.match(serviceWorker, /'\/toll-management\.js'/);
  assert.match(serviceWorker, /'\/fleet-control-v1\.js'/);
  assert.match(pkg, /node --check configuration-center\.js/);
  assert.match(pkg, /node --check toll-management\.js/);
  assert.match(pkg, /node --check fleet-control-v1\.js/);
  assert.doesNotMatch(config, /frequent-navigation/);
  assert.doesNotMatch(serviceWorker, /frequent-navigation/);
  assert.doesNotMatch(pkg, /frequent-navigation/);
  assert.ok(cacheVersion >= 163, `Expected cache version 163 or newer, received ${cacheVersion}`);
});

test('the desktop sidenav expands to labels and can collapse to emoji-only mode', () => {
  const index = read('Index.html');
  const css = read('sigma.css');
  const sigma = read('sigma.js');

  assert.match(index, /class="nav-collapse"/);
  assert.doesNotMatch(index, /nav-collapse-label/);
  assert.match(index, /onclick="toggleSidenav\(\)"/);
  assert.match(css, /--nav-w:\s+188px/);
  assert.match(css, /body\.nav-collapsed\s*\{\s*--nav-w:\s*72px/);
  assert.match(css, /body\.nav-collapsed \.nav-item \.nav-label/);
  assert.match(css, /body\.nav-collapsed \.nav-item \.nav-label\s*\{\s*display:\s*block\s*!important;/);
  assert.match(sigma, /const SIDENAV_COLLAPSED_KEY/);
  assert.match(sigma, /function toggleSidenav\(\)/);
  assert.match(sigma, /aria-expanded/);
});

test("payroll is not hidden by the former configuration CSS rule",()=>{assert.doesNotMatch(read("configuration-center.css"),/sidenav > #nav-sueldos/);assert.match(read("configuration-center.js"),/ensureNavNode\('nav-sueldos', 'sueldos'/);});

test('el operador entra a su Inicio sin importes', () => {
  const center = read('configuration-center.js');
  const fn = center.slice(center.indexOf('function configureOperatorNavigation'), center.indexOf('function managementToolsMarkup'));

  assert.doesNotMatch(fn, /dashboard\.style\.display = 'none'/);
  assert.match(fn, /label\.textContent = 'Inicio'/);
  assert.match(fn, /orderTop\(\[dashboard, operations, grilla, history\]\)/);
  assert.match(fn, /ensureNavNode\('nav-grilla', 'grilla', GRILLA_ICON, 'Grilla', false\)/);
  assert.doesNotMatch(fn, /goTo\('operaciones'\)/);
  assert.doesNotMatch(center, /name === 'dashboard' && role\(\) === 'operador'/);
});
