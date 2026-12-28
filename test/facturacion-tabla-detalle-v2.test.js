const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const billing = fs.readFileSync('operator-billing.js', 'utf8');
const address = fs.readFileSync('address-parts-v1.js', 'utf8');
const breakdown = fs.readFileSync('billing-breakdown-v1.js', 'utf8');
const css = fs.readFileSync('facturacion-ax-v1.css', 'utf8');

function load() {
  const window = { matchMedia: () => ({ matches: true }) };
  const ctx = { window, document: { readyState: 'loading', addEventListener() {} }, console, CSS: { escape: s => s } };
  vm.runInNewContext(address, ctx);
  window.AuxiliosAddress = ctx.AuxiliosAddress || window.AuxiliosAddress;
  vm.runInNewContext(billing, ctx);
  return window.OperatorBilling;
}

test('el recorrido muestra la localidad arriba y la calle abajo, con la dirección completa en el título', () => {
  const { placeParts, placeCell } = load()._test;
  const full = 'Nicolás Avellaneda 1450, B1846AQE Adrogué, Provincia de Buenos Aires';
  assert.deepEqual({ ...placeParts(full) }, { raw: full, top: 'Adrogué', sub: 'Nicolás Avellaneda 1450' });
  assert.equal(placeParts('San José 1283, C1151 Cdad. Autónoma de Buenos Aires').top, 'CABA');
  const html = placeCell(full);
  assert.match(html, new RegExp(`title="${full}"`));
  assert.match(html, /<b>Adrogué<\/b><small>Nicolás Avellaneda 1450<\/small>/);
  // Sin localidad reconocible se muestra lo que haya, sin inventar.
  assert.equal(placeParts('-36.98, -56.89').top, '-36.98, -56.89');
  assert.match(placeCell(''), /—/);
});

test('sólo las filas con algo para revisar llevan alerta; ya no se repite «Pendiente»', () => {
  const { rowFlag, COLUMN_DEFS } = load()._test;
  assert.equal(rowFlag({ billing_delta: 0 }), '');
  assert.match(rowFlag({ pricing_error: 'Sin tarifa' }), /is-error[\s\S]*Error tarifario/);
  assert.match(rowFlag({ billing_delta: 12500, stored_company_amount: 1000, currency: 'ARS' }), /is-changed[\s\S]*Tarifa \+/);
  assert.match(rowFlag({ billing_delta: -300, currency: 'ARS' }), /Tarifa −/);
  const type = COLUMN_DEFS.services.find(c => c.key === 'type');
  assert.doesNotMatch(type.td({ service_name: 'Liviano', vehicle_plate: 'AB123CD' }), /Pendiente/);
});

test('N° de orden visible por defecto; Base pasa debajo de la prestadora', () => {
  const { COLUMN_DEFS } = load()._test;
  const col = key => COLUMN_DEFS.services.find(c => c.key === key);
  assert.equal(COLUMN_DEFS.services[0].key, 'order');
  assert.ok(!col('order').optional);
  assert.ok(col('base').optional);
  assert.match(col('company').td({ company_name: 'SOS', billing_base_name: 'Base Pinamar' }), /<b>SOS<\/b><small>Base Pinamar<\/small>/);
});

test('el pie de la tabla suma los servicios y cuenta las alertas', () => {
  const B = load();
  const html = B._test.servicesFootMarkup([
    { current_company_amount: 100, currency: 'ARS' },
    { current_company_amount: 50.5, currency: 'ARS', billing_delta: 10 },
    { current_company_amount: 0, currency: 'ARS', pricing_error: 'x' }
  ]);
  assert.match(html, /<tfoot>/);
  assert.match(html, /3 servicios/);
  assert.match(html, /data-ob-tween="150.5"/);
  assert.match(html, /1 con error tarifario/);
  assert.match(html, /1 con tarifa cambiada/);
  assert.match(B._test.servicesFootMarkup([{ current_company_amount: 1, currency: 'ARS' }, { current_company_amount: 1, currency: 'USD' }]), /Varias monedas/);
});

test('la fila abre el detalle con click o Enter, y el detalle se recorre con ‹ › y las flechas', () => {
  assert.match(billing, /data-ob-open="\$\{esc\(id\)\}" tabindex="0"/);
  assert.match(billing, /event\.target\.closest\('input, button, a, label, select, textarea'\)/);
  assert.match(billing, /event\.key === 'ArrowLeft'\) \{ event\.preventDefault\(\); return stepDetail\(-1\)/);
  assert.match(billing, /event\.key === 'ArrowRight'\) \{ event\.preventDefault\(\); return stepDetail\(1\)/);
  assert.match(billing, /event\.key === 'Escape'\) \{ event\.preventDefault\(\); return closeDetail\(\)/);
  assert.match(billing, /data-ob="detail-prev"/);
  assert.match(billing, /data-ob="detail-next"/);
  // Una respuesta vieja no pisa al servicio que se está mirando.
  assert.match(billing, /if \(S\.detailToken !== token\) return;/);
});

test('detailNav recorre los servicios en el orden de la tabla', () => {
  const B = load();
  B.S.rows = [{ service_id: 'a' }, { service_id: 'b' }, { service_id: 'c' }];
  B.S.detailId = 'b';
  const nav = B._test.detailNav();
  assert.equal(nav.index, 1);
  assert.equal(nav.prev.service_id, 'a');
  assert.equal(nav.next.service_id, 'c');
  B.S.detailId = 'c';
  assert.equal(B._test.detailNav().next, null);
});

test('desde el detalle se suma o se quita el servicio de la factura, sin acciones administrativas', () => {
  const detail = billing.split('function detailMarkup()')[1].split('function render()')[0];
  assert.match(detail, /data-ob="detail-toggle-select"/);
  assert.match(detail, /Sumar a la factura/);
  assert.match(detail, /canInvoice\(\) && row\.service_id && !pricingError/);
  assert.match(billing, /action === 'detail-toggle-select'\) \{ if \(S\.detailId\) toggleSelection\(S\.detailId, !S\.selected\.has\(String\(S\.detailId\)\)\)/);
  assert.doesNotMatch(detail, /data-ob-row-action|Anular|Revertir/);
});

test('el desglose dice de dónde sale el precio en palabras', () => {
  const ctx = { globalThis: {} };
  ctx.window = ctx.globalThis;
  vm.runInNewContext(breakdown, ctx);
  const bd = ctx.window.AuxiliosBillingBreakdown;
  const { filas } = bd.filas({ currency: 'ARS', current_company_amount: 100, components: [{ service_name: 'Liviano', pricing_unit: 'service', price_source: 'general', quantity: 1, unit_price: 100, subtotal: 100 }] });
  assert.equal(filas[0].detalle, 'Fijo por servicio · Tarifa general');
});

test('celular: tarjeta compacta sin etiquetas en los datos principales y total pegado abajo', () => {
  assert.match(css, /\.ob-services-table td\[data-label\]:not\(\[data-col="datetime"\]\)::before \{ display: none; \}/);
  assert.match(css, /\.ob-services-table tfoot \{ position: sticky; bottom: 8px;/);
  assert.match(css, /\.ob-table-card:has\(\.ob-services-table\) \{ overflow: visible; \}/);
});

test('el detalle se ordena en cinco áreas y esconde lo que el servicio no tiene', () => {
  const B = load();
  B.S.rows = [{ service_id: 's1' }];
  B.S.detailId = 's1';
  B.S.detail = {
    service: { service_id: 's1', service_order_number: '4419319-1', company_name: 'SOS', billing_base_name: 'Base Pinamar', service_name: 'Liviano', customer_name: 'Pérez', origin: 'Del Cangrejo 1869, B7167 Pinamar, Provincia de Buenos Aires', destination: 'San José 1283, C1151 Cdad. Autónoma de Buenos Aires' },
    current_quote: { currency: 'ARS', current_company_amount: 1000, stored_company_amount: 900, billing_delta: 100 },
    revisions: []
  };
  const html = B._test.detailMarkup();
  const order = ['Info de Facturación', 'Cliente y Vehículo', 'Desglose de costos', 'Recorrido', 'Historial de Facturación'].map(t => html.indexOf(t));
  assert.ok(order.every(i => i > 0), 'faltan áreas: ' + order);
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(html, /La tarifa cambió/);
  assert.doesNotMatch(html, /ob-detail-summary/);
  assert.match(html, /#car"[\s\S]*#coins"[\s\S]*#map-pin"[\s\S]*#route"/);
  assert.doesNotMatch(html, /data-variant|Pendiente/);
  assert.match(html, /class="ob-cols"/);
  assert.match(html, /no tiene remito/);
  assert.match(html, /data-ob-map="s1"/);
  // Sin patente, ni DNI, ni notas: no aparecen rótulos vacíos.
  assert.doesNotMatch(html, /Patente|DNI \/ CUIT|Notas del operador|Ripio/);
  assert.doesNotMatch(html, /confirmActionMarkup|Anular servicio/);
});

test('en celular las áreas son acordeones', () => {
  assert.match(css, /\.ob-area > summary \{[^}]*min-height: 44px/);
  assert.match(css, /\.ob-detail-areas \.ob-detail-body \{ display: grid; grid-auto-rows: max-content;/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*#screen-facturacion \.ob-detail\.is-entering/);
});

test('el detalle pide la v5 (con recorrido) y cae a la v4 si la base no la tiene; el mapa reutiliza una sola instancia', () => {
  assert.match(billing, /get_operator_billing_service_detail_v5_km_v1/);
  assert.match(billing, /get_operator_billing_service_detail_v4_km_v1/);
  assert.equal((billing.match(/new maps\.Map\(/g) || []).length, 1);
  assert.match(billing, /MAP\.el/);
  const sql = fs.readFileSync('migrations/20261119150000_facturacion_detalle_v5_recorrido.sql', 'utf8');
  assert.match(sql, /get_operator_billing_service_detail_v4\(p_service_id\)/);
  assert.match(sql, /'administracion','facturacion','supervision'/);
  assert.doesNotMatch(sql, /drop function|alter table/i);
});

function loadWithMap() {
  const window = { matchMedia: () => ({ matches: false, addEventListener() {} }) };
  const ctx = { window, document: { readyState: 'loading', addEventListener() {}, documentElement: { dataset: {} } }, console, Intl, URL, CSS: { escape: s => s } };
  for (const file of ['service-route-map.js', 'operator-billing.js']) vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx);
  return { B: window.OperatorBilling, SRM: window.ServiceRouteMap };
}
const at = (lat, lng) => ({ lat, lng });

test('el trazado guardado se corta en base → origen → destino → base aunque pase dos veces por el origen', () => {
  const { B, SRM } = loadWithMap();
  const base = at(-37, -57), origin = at(-37.1, -57), destination = at(-37.12, -57);
  const path = [base, at(-37.05, -57), origin, at(-37.11, -57), destination, at(-37.11, -57), origin, at(-37.05, -57), base];
  const m = (a, b) => ({ distanceMeters: SRM.distance(a, b) });
  const cut = B._test.cutRoute(path, { origin, destination }, [m(base, origin), m(origin, destination), m(destination, base)], SRM);
  assert.deepEqual([...cut].map(p => p.length), [3, 3, 5]);
  assert.equal(cut[1][0].lat, origin.lat);
  assert.equal(cut[1].at(-1).lat, destination.lat);
  // Si no vuelve a la base (enganchado, activado) no se inventan tramos.
  assert.equal(B._test.cutRoute(path.slice(0, 5), { origin, destination }, [], SRM), null);
});

test('cambiar base sólo se ofrece cuando los km salen de la vuelta completa', () => {
  const { B } = loadWithMap();
  const service = { origin_lat: -37, origin_lng: -57, destination_lat: -37.1, destination_lng: -57 };
  const mode = 'base_origin_destination_base', blocker = B._test.baseBlocker;
  assert.equal(blocker({ service, mode }), '');
  assert.match(blocker({ service, mode: 'manual' }), /no se calculan/);
  assert.match(blocker({ service: { ...service, driver_activated: true }, mode }), /activado/);
  assert.match(blocker({ service, mode, chain: { next: {} } }), /enganchado/);
  assert.match(blocker({ service, mode, relay: {} }), /relevo/);
  assert.match(blocker({ service: { ...service, origin_lat: null }, mode }), /coordenadas/);
});

test('la base se guarda recién al confirmar, con la corrección administrativa auditada', () => {
  const pick = billing.split('async function pickBase(')[1].split('async function saveBase(')[0];
  assert.doesNotMatch(pick, /update_operator|set_operator/);
  const save = billing.split('async function saveBase(')[1].split('/* Cada render')[0];
  assert.match(save, /update_operator_billing_service_v2_km_v1/);
  assert.match(save, /p_reason: `Cambio de base desde Facturación/);
  assert.match(save, /!canCorrect\(\)/);
  assert.match(billing, /canCorrect\(\) \? `<button class="ob-pill" type="button" data-ob="base-edit"/);
});

test('los accesos rápidos del detalle respetan los permisos y piden confirmación para revertir y anular', () => {
  const quick = billing.split('function quickActionsMarkup(')[1].split('function detailSummaryText(')[0];
  assert.match(quick, /canCorrect\(\) \? item\('quick-edit'/);
  assert.match(quick, /canRevert\(\) \? item\('quick-revert'/);
  assert.match(quick, /canCorrect\(\) \? item\('quick-annul'/);
  // Revertir y Anular no tienen tecla: pasan por el mismo cuadro de confirmación que la fila.
  assert.match(billing, /const quick = \{ e: 'edit', v: 'view', c: 'copy' \}/);
  assert.match(billing, /if \(type === 'revert' \|\| type === 'annul'\) return openRowAction\(id, type\);/);
  assert.match(billing, /typing \|\| !detailOnTop\(\)\) return;/);
});

test('en escritorio el detalle entra en la pantalla: sólo se desplaza la lista de conceptos', () => {
  assert.match(css, /\.ob-detail\.ob-detail-areas \{ container: ob-detail \/ size; \}/);
  assert.match(css, /\.ob-cols \{ flex: 1 1 0; grid-template-rows: minmax\(0, 1fr\)/);
  assert.match(css, /\[data-ob-area="desglose"\] \.bd-wrap \{ flex: 0 1 auto; min-height: 0; overflow-y: auto;/);
  assert.match(css, /@container ob-detail \(max-height: 780px\)/);
});
