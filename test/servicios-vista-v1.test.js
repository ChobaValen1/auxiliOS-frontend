/* Mesa de Servicios: cinco pestañas, orden por prioridad, tabla de once columnas y paneles laterales.
   Corre el código real en un documento mínimo; los datos son inventados. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = f => fs.readFileSync(f, 'utf8');

function mesa(rol = 'operador') {
  const nada = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : nada()), apply: () => nada(), set: () => true });
  const w = { console, Intl, Date, setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {}, addEventListener() {}, postMessage() {}, navigator: {}, location: { href: 'http://x/', search: '', origin: 'http://x' },
    localStorage: { getItem: () => null, setItem() {} }, sessionStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }), MutationObserver: class { observe() {} }, PERFIL_USUARIO: { roles: { name: rol } }, asignarServicioRapido() {}, telefonoWhatsApp: t => '549' + String(t).replace(/\D/g, ''),
    document: { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], body: null, head: null, readyState: 'loading', createElement: nada, documentElement: nada() } };
  w.window = w; vm.createContext(w);
  for (const f of ['servicios-texto-v1.js', 'ui/table-sort-v1.js', 'operator-intake-match-v1.js', 'operator-services.js', 'direcciones-v1.js', 'pedidos-entrantes-v1.js', 'servicios-columnas-v1.js', 'servicios-vista-v1.js', 'servicios-detalle-v1.js', 'servicios-remitos-v1.js']) vm.runInContext(read(f), w, { filename: f });
  w.asignarServicioRapido = () => {};
  w.OperatorServices.S.drivers = [{ user_id: 'd', full_name: 'JOSÉ prueba' }]; w.OperatorServices.S.trucks = [{ truck_id: 't', numero_interno: '12' }];
  return { w, O: w.OperatorServices, V: w.AuxServiciosVista, P: w.AuxPedidosEntrantes, K: w.AuxServiciosColumnas, D: w.AuxServiciosDetalle, R: w.AuxRemitosSinServicio, T: w.AuxTexto.toTitleCase };
}
const hace = min => new Date(Date.now() - min * 60000).toISOString();
const con = { assigned_driver_id: 'd', assigned_truck_id: 't' };
const S = (id, o) => ({ service_id: id, service_order_number: id, status: 'pending', scheduled_for: hace(5), document_status: 'not_started', ...o });
const remito = { status: 'at_origin', remito_id: 'r', remito_status: 'firmado', document_status: 'submitted', ...con };
const pedido = (id, min, o = {}) => ({ order_id: id, order_number: id, portal: 'SOS', company_id: 'c', first_seen_at: hace(min), derived_at: hace(min), data: { patente: 'AB123CD', vehiculo: 'RENAULT KANGOO', origen: 'CALLE 8 776', origen_localidad: 'LA PLATA', destino: 'CALLE 9 1', destino_localidad: 'TOLOSA', ...o } });
const texto = h => h.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('toTitleCase empareja marcas, personas y direcciones', () => {
  const { T } = mesa();
  for (const [a, b] of [['ecosport', 'Ecosport'], ['RENAULT KANGOO', 'Renault Kangoo'], ['peugeot PARTNER', 'Peugeot Partner'], ['CHEVROLET S10 4X4', 'Chevrolet S10 4x4'], ['HONDA HR-V', 'Honda HR-V'], ['calle 13 e/ 45 y 46', 'Calle 13 e/ 45 y 46'], ['AV. DE LA PLATA 1200, CABA', 'Av. de la Plata 1200, CABA'], ['maría de los angeles', 'María de los Angeles'], ['', ''], [null, '']]) assert.equal(T(a), b);
});

test('cada servicio activo cae en su pestaña de trabajo', () => {
  const { V } = mesa();
  const casos = { demorados: [S('c', { status: 'assigned', ...con, scheduled_for: hace(70), granted_delay_minutes: 60 }), S('c2', { status: 'assigned', ...con, scheduled_for: hace(50), granted_delay_minutes: 60 })], en_curso: [S('d', { status: 'assigned', ...con, estimated_arrival_at: hace(-30) }), S('e', { status: 'at_origin', ...con, arrived_at: hace(90), scheduled_for: hace(200), granted_delay_minutes: 60 })], por_revisar: [S('f', remito), S('g', { ...remito, document_status: 'observed' }), S('h', { status: 'assigned', driver_activated: true, ...con })], todos: [S('a')] };
  for (const [tab, lista] of Object.entries(casos)) for (const s of lista) {
    // En curso son todos los asignados y arribados: uno demorado figura ahí y también en Demorados.
    assert.deepEqual(['demorados', 'en_curso', 'por_revisar'].filter(k => V.enPestana(s, k)), tab === 'demorados' ? ['demorados', 'en_curso'] : tab === 'todos' ? [] : [tab], s.service_id);
    assert.equal(V.enPestana(s, 'all'), true);
  }
  assert.equal(V.PESTANAS.map(p => p[1]).join('|'), 'Todos|Demorados|En curso|Entrantes|Por revisar');
});

test('demora: amarillo cerca del vencimiento, carmesí vencido y rojo oscuro si pasó más de la mitad de lo otorgado', () => {
  const { V, P } = mesa(); P.E.ahora = Date.now(); const n = (faltan, total) => V.restante(Date.now() + faltan * 60000 + 500, total).nivel;
  assert.deepEqual([[16, 60], [15, 60], [0, 60], [-4, 60], [-7, 60], [-30, 60], [-32, 60], [-32, NaN], [-4, 6]].map(x => n(...x)), ['info', 'warn', 'warn', 'warn', 'danger', 'danger', 'grave', 'danger', 'warn']);
  const f = V.filaServicio(S('1', { status: 'assigned', ...con, scheduled_for: hace(100), granted_delay_minutes: 60 })); assert.match(f, /<tr [^>]*is-grave/); assert.match(f, /sv-vence is-grave/);
  // En los pedidos la demora otorgada va de la derivación a la hora prometida.
  const p = min => pedido('9', 90, { estado: 'ASIGNADO', prometida: hace(min) });
  assert.match(V.filaPedido(p(50)), /<tr [^>]*is-grave/); assert.match(V.filaPedido(p(10)), /<tr [^>]*is-danger/);
  assert.equal(V.pedidosDe([p(50), p(10), p(-40), pedido('8', 90, { estado: 'LLEGADA', prometida: hace(50) })], 'demorados').length, 2);
});

test('al entrar se ve Todos', () => { assert.match(read('operator-services.js'), /status:'all'/); assert.doesNotMatch(read('operator-services.js'), /pestanaInicial|tabTouched/); });

test('con la carga automática el pedido dice Cargando; si tropieza, vuelve a Sin cargar', () => {
  const { V, P, w } = mesa(); P.E.ahora = Date.now(); vm.runInContext(read('carga-automatica-v1.js'), w); const A = w.AuxCargaAutomatica.A, p = pedido('9', 5);
  assert.match(V.filaPedido(p), /data-pe="cargar"[^>]*>Sin cargar</);
  Object.assign(A, { prendida: true, desde: Date.now() - 36e5 }); const h = V.filaPedido(p); assert.match(texto(h), /Cargando/); assert.doesNotMatch(h, /data-pe="cargar"|is-cargar/);
  A.fallos[9] = { motivo: 'La prestadora no tiene bases habilitadas', n: 1 }; assert.match(V.filaPedido(p), /data-pe="cargar"/);
  A.fallos = {}; A.desde = Date.now(); assert.match(V.filaPedido(p), /data-pe="cargar"/, 'los que ya estaban se cargan a mano');
});

test('orden por defecto: entrante vencido, sin asignar, atrasado, resto', () => {
  const { V, P } = mesa(); P.E.ahora = Date.now();
  const lista = V.mezclar([S('programado', { scheduled_for: hace(-1200) }), S('revisar', remito), S('asignado', { status: 'assigned', ...con, scheduled_for: hace(1) }), S('arribado', { status: 'at_origin', ...con, arrived_at: hace(3) }), S('tarde', { status: 'assigned', ...con, estimated_arrival_at: hace(9) }), S('sin-nuevo', { scheduled_for: hace(2) }), S('sin-viejo', { scheduled_for: hace(50) })], [pedido('nuevo', 2), pedido('vencido', 60)], true);
  assert.equal(lista.map(x => (x.servicio ? x.servicio.service_id : x.pedido.order_id)).join(), 'vencido,sin-viejo,sin-nuevo,tarde,nuevo,arribado,asignado,revisar,programado');
});

test('la fila tiene once celdas y no muestra teléfono, documento, diagnóstico ni importes en cero', () => {
  const { V, O } = mesa(); O.role = () => 'administracion';
  const h = V.filaServicio(S('4463673-1', { vehicle_plate: 'ab123cd', vehicle_make_model: 'peugeot PARTNER', customer_name: 'ANA prueba', company_name: 'SOS', customer_phone: '1155550100', customer_document: '20111111113', diagnosis: 'No arranca', customer_amount_due: 0, planned_total: 0 })), t = texto(h);
  assert.equal((h.match(/<td /g) || []).length, 11); assert.match(t, /4463673-1 \d\d\/\d\d \d\d:\d\d Ana Prueba AB123CD Peugeot Partner Sin tipo /); assert.doesNotMatch(t, /1155550100|20111111113|No arranca|\$|Planificado/);
  assert.match(h, /class="sv-asignar" data-sv="asignar"/); assert.match(t, /Sin asignar/); assert.equal((h.match(/os-more/g) || []).length, 1); assert.doesNotMatch(h, /sv-accion/);
  const r = V.filaServicio(S('5', { ...remito, customer_amount_due: 18500, remito_toll_count: 2 }));
  assert.match(V.primeroDelMenu(S('5', remito)), /data-sv-menu="remito"/); assert.equal(V.primeroDelMenu(S('4')), ''); assert.match(r, /<button[^>]*data-sv="remito"[^>]*>.*Remito firmado/); assert.doesNotMatch(r + h, /os-remito-ico/); assert.match(texto(r), /\$ ?18\.500 2 peajes/); assert.match(texto(r), /José Prueba Móvil 12/); assert.doesNotMatch(r, /sv-asignar/);
  assert.match(texto(V.filaServicio(S('6', { status: 'assigned', ...con, estimated_arrival_at: hace(35) }))), / -35 min/);
});

test('para el operador «Remito firmado» es sólo un aviso; Administración lo abre', () => {
  const { V, O } = mesa(), s = S('5', remito);
  O.role = () => 'operador';
  const h = V.filaServicio(s); assert.match(h, /<small class="os-alert-time is-warn"[^>]*Finalizar[^>]*>.*Remito firmado/); assert.doesNotMatch(h, /data-sv="remito"/); assert.equal(V.primeroDelMenu(s), '');
  O.role = () => 'administracion';
  assert.match(V.filaServicio(s), /<button[^>]*data-sv="remito"/); assert.match(V.primeroDelMenu(s), /Ver remito/);
});

test('cada dato en su columna: código solo, fecha y hora, prestadora y base, chofer y móvil, demora', () => {
  const { V, P, O } = mesa(); P.E.ahora = Date.now(); P.E.leido = true; P.E.vias = { 1: 'SOS' };
  const base = { company_name: 'SOS', billing_base_name: 'LA PLATA', scheduled_for: hace(0) };
  const portal = texto(V.filaServicio(S('1', base))), manual = texto(V.filaServicio(S('2', { ...base, status: 'assigned', ...con, estimated_arrival_at: hace(-1) })));
  assert.match(portal, /^ 1 \d\d\/\d\d \d\d:\d\d Sin nombre Sin patente Sin informar Sin tipo /); assert.match(portal, / SOS La Plata Asignar /); assert.match(V.filaServicio(S('1', base)), /title="1 · Portal SOS"/);
  const km = V.filaServicio(S('5', { ...base, estimated_distance_km: 23.4 })); assert.match(km, /class="sv-km">23,4 km</); assert.match(km, /class="col-more"[^>]*><button[^>]*os-more/);
  assert.match(manual, /José Prueba Móvil 12 [01] min/); assert.match(manual, /[01] min Vence \d\d:\d\d/); assert.doesNotMatch(manual, /Llega /);
  const ayer = hace(60 * 30); assert.ok(texto(V.filaServicio(S('3', { ...base, scheduled_for: ayer }))).includes(O.fmtDay(ayer).slice(0, 5)), 'lleva la fecha');
  assert.doesNotMatch(V.filaServicio(S('4', base)), /sv-chip/);
});

test('quien sólo mira no ve botones para asignar ni cargar', () => {
  const { V, P } = mesa('supervision'); P.E.ahora = Date.now();
  assert.doesNotMatch(V.filaServicio(S('1')), /data-sv="asignar"/); assert.doesNotMatch(V.filaPedido(pedido('1', 5)), /data-pe="cargar"|data-pe-menu/);
});

test('el pedido del portal usa la misma fila y no deja pasar HTML', () => {
  const { V, P, D } = mesa(); P.E.ahora = Date.now();
  const p = pedido('9', 5, { origen: '<img src=x onerror=1>', patente: '<b>x', vehiculo: '<i>y', diagnostico: '<script>', telefono: '1155550101"><img src=x>' }), h = V.filaPedido(p);
  assert.equal((h.match(/<td /g) || []).length, 11); assert.match(h, /data-inbound-id="9"/); assert.doesNotMatch(h, /data-service-id|<img|<script|<b>x/i); assert.match(h, /data-pe="cargar"/);
  P.E.pedidos = [p]; const det = JSON.stringify(D.modelo('pedido:9')); assert.match(det, /Diagnóstico/); assert.doesNotMatch(det, /<img|<script/i);
  P.E.tomados = { 9: 'Ana <b>' }; const t = V.filaPedido(p); assert.match(t, /Lo está cargando Ana &lt;b&gt;/); assert.doesNotMatch(t, /class="pe-pedido is-/);
});

test('el detalle trae cliente, diagnóstico, peajes y línea de tiempo', () => {
  const { P, D } = mesa(); P.E.ahora = Date.now();
  P.E.pedidos = [pedido('9', 5, { cliente: 'ANA prueba', telefono: '1155550101', diagnostico: 'NO ARRANCA', movil: 'PLANCHA', peaje: 'Ida y vuelta sin cargo.' })]; const m = JSON.stringify(D.modelo('pedido:9'));
  for (const x of [/Ana Prueba/, /WhatsApp/, /No Arranca/, /Pide/, /Plancha/, /Peajes/, /Línea de tiempo/, /Derivado por SOS/]) assert.match(m, x);
});

test('remitos sin servicio: tarjeta con lo necesario para crear o asociar', () => {
  const { R } = mesa(), i = { intake_id: 'i1', service_code: '701', document_status: 'submitted', vehicle_plate: 'ah2201', vehicle_make_model: 'FIAT cronos', customer_name: '<b>Ana', driver_name: 'JOSÉ prueba', truck_label: '12', origin: 'La Plata', destination: 'Berisso', km_traveled: 14, created_at: hace(26 * 60) };
  const h = R.tarjeta(i, Date.now());
  assert.match(h, /data-tarde="true"/); assert.match(h, /data-sr="crear"/); assert.match(h, /data-sr="anular"/); assert.match(texto(h), /AH2201 Fiat Cronos/); assert.doesNotMatch(h, /<b>Ana/);
  const sin = R.tarjeta({ ...i, document_status: 'draft' }, Date.now()); assert.match(sin, /todavía no firmó/); assert.doesNotMatch(sin, /data-sr="crear"/);
});

test('la tabla entra sin desplazarse y la mesa se carga con sus módulos', () => {
  const css = read('servicios-vista-v1.css'), cfg = read('config.js'), sw = read('sw.js');
  assert.match(css, /#screen-operaciones \.sv-table \{ table-layout: fixed; \}/);
  const anchos = [...css.matchAll(/\.sv-table th\.col-\w+ \{ width: ([\d.]+)%; \}/g)].map(m => Number(m[1])); assert.equal(anchos.length, 11); assert.equal(anchos.reduce((a, b) => a + b), 100);
  assert.deepEqual([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/#[0-9a-f]{3,8}\b(?![\w-])/gi)].map(m => m[0]), [], 'sólo tokens de color');
  for (const f of ['servicios-texto-v1.js', 'servicios-columnas-v1.js', 'servicios-vista-v1.js', 'servicios-movimiento-v1.js', 'servicios-detalle-v1.js', 'servicios-remitos-v1.js', 'servicios-vista-v1.css']) { assert.ok(cfg.includes('/' + f), f); assert.ok(sw.includes('/' + f), f); }
  assert.doesNotMatch(read('operator-services.js'), /os-driver-intakes|Servicios creados por el chofer/);
  const sprite = new Set([...read('ui/icons.svg').matchAll(/<symbol id="([a-z0-9-]+)"/g)].map(m => m[1]));
  for (const f of ['servicios-vista-v1.js', 'servicios-detalle-v1.js', 'servicios-remitos-v1.js']) for (const m of read(f).matchAll(/\bico\('([a-z0-9-]+)'/g)) assert.ok(sprite.has(m[1]), `${f}: ${m[1]}`);
});

test('el móvil del portal se reconoce sólo donde usa nuestra numeración', () => {
  const { P } = mesa(), m = [{ truck_id: 1, numero_interno: 'MOVIL 116' }, { truck_id: 2, numero_interno: 'Movil 120' }, { truck_id: 3, numero_interno: 'VITO' }], id = (portal, v) => (P.movilNuestro(portal, v, m) || {}).truck_id;
  assert.deepEqual(['M116', 'Movil 120', 'Móvil 120', 'Operaciones', 'M999', ''].map(v => id('CARDINAL', v)), [1, 2, 2, undefined, undefined, undefined]);
  assert.equal(id('SOS', '116'), undefined, 'SOS usa códigos propios');
});
test('pedido: tipo deducido, sin traslado y sin mostrar el usuario del portal como si fuera un móvil', () => {
  const { V, P, O } = mesa(); P.E.ahora = Date.now(); O.S.trucks = [{ truck_id: 't', numero_interno: 'Movil 12', active_driver_id: 'd' }];
  const de = (id, d) => texto(V.filaPedido({ ...pedido(id, 5, d), portal: 'CARDINAL' }));
  const local = de('1', { estado: 'ASIGNADO', tipo: 'Vehículos / MECANICA LIGERA', movil_asignado: 'Operaciones', origen: 'Mitre 100', vehiculo: 'FIAT UNO' });
  assert.match(local, / UML /); assert.match(local, /Sin traslado/); assert.match(local, /Sin asignar/); assert.doesNotMatch(local, /Operaciones|En el lugar|Según el portal/i);
  assert.equal(P.movilTexto('Operaciones'), '');
  const con = de('2', { estado: 'ASIGNADO', movil_asignado: 'Movil 12', origen: 'Mitre 100', destino: 'Frias 200', vehiculo: 'FIAT UNO' });
  assert.match(con, /Liviano/); assert.match(con, /José Prueba Móvil 12, según/);
  assert.match(texto(V.filaPedido(pedido('3', 5, { estado: 'ASIGNADO', movil_asignado: '9999' }))), /Sin asignar/);
});
test('vence: cuenta desde la asignación más la demora, avisa cerca del límite y se detiene al llegar', () => {
  const { V, P } = mesa(); P.E.ahora = Date.now();
  const fila = (o, id = '1') => V.filaServicio(S(id, { status: 'assigned', ...con, ...o }));
  const verde = fila({ scheduled_for: hace(10), granted_delay_minutes: 100 }); assert.match(texto(verde), /1 h (29|30) min/); assert.doesNotMatch(texto(verde), /Vence/, 'la hora va sólo en amarillo'); assert.match(verde, /title="Vence /);
  assert.match(fila({ scheduled_for: hace(50), granted_delay_minutes: 60 }), /sv-vence is-warn/); assert.match(texto(fila({ scheduled_for: hace(50), granted_delay_minutes: 60 })), / min Vence \d\d:\d\d/);
  const tarde = fila({ scheduled_for: hace(72), granted_delay_minutes: 60 }); assert.match(tarde, /sv-vence is-danger/); assert.match(tarde, /<tr [^>]*is-danger/); assert.match(texto(tarde), / -12 min/); assert.doesNotMatch(texto(tarde), /Venció/); assert.equal((texto(tarde).match(/-12 min/g) || []).length, 1, 'no se repite en Estado');
  assert.match(texto(fila({ scheduled_for: hace(5) })), /Sin definir/);
  const llego = fila({ status: 'at_origin', scheduled_for: hace(90), arrived_at: hace(40), granted_delay_minutes: 60 }); assert.match(texto(llego), /Llegó \d\d:\d\d Vencía \d\d:\d\d/); assert.doesNotMatch(texto(llego), /-\d+ (min|h)/);
  const p = V.filaPedido({ ...pedido('2', 5, { estado: 'ASIGNADO', prometida: hace(-46), completo: 'si' }), portal: 'CARDINAL' }); assert.match(texto(p), /4[56] min /); assert.match(texto(p), /Asignado en Cardinal/);
  assert.match(texto(V.filaPedido(pedido('3', 5, { estado: 'LLEGADA', llegada: '10:20', prometida: hace(-46) }))), /Llegó 10:20 (?!Vencía)/, 'en SOS la hora prometida no vale después de llegar');
});
test('la demora de un servicio cargado a mano corre con la hora prometida del portal', () => {
  const { V, P } = mesa(), s = S('9', { status: 'assigned', ...con, scheduled_for: hace(5), granted_delay_minutes: 30 });
  assert.match(V.filaServicio(s), /sv-vence is-info/);
  P.E.vencen = { 9: { portal: 'SOS', desde: hace(120), vence: hace(59.5) } };
  const f = V.filaServicio(s); assert.match(f, /sv-vence is-grave/); assert.match(f, /Venció [^"]*según SOS\. Por lo cargado en AuxiliOS sería /); assert.match(f, /-59 min/);
  P.E.vencen[9].vence = hace(-40); assert.match(V.filaServicio(s), /sv-vence is-info/);
});
test('ancho de columnas: el borde sigue al cursor, la compacta entra siempre y la amplia crece', () => {
  const A = require('../servicios-anchos-v1.js'), K = require('../servicios-columnas-v1.js');
  const cols = [['code', 150], ['client', 150], ['route', 200], ['crew', 150], ['more', 50]].map(([id, w]) => ({ id, w })), t = c => Math.round(c.reduce((s, x) => s + x.w, 0));
  let r = A.calcular(cols, 1, 60, 700, false); assert.equal(r[0].w, 150); assert.equal(r[1].w, 210); assert.equal(t(r), 700); assert.ok(r[2].w < 200 && r[3].w < 150);
  r = A.calcular(cols, 1, 2000, 700, false); assert.equal(t(r), 700); assert.equal(r[2].w, 64); assert.equal(r[4].w, 48);
  r = A.calcular(cols, 1, -500, 700, false); assert.equal(r[1].w, 64); assert.equal(t(r), 700);
  r = A.calcular(cols, 1, 90, 700, true); assert.equal(r[1].w, 240); assert.equal(r[2].w, 200); assert.equal(t(r), 790);
  const g = A.aGuardar(cols, false); assert.equal(Math.round(Object.values(g).reduce((a, b) => a + b, 0)), 100);
  assert.match(A.reglas({ client: 21.4 }, false), /:not\(\.is-amplia\) th\.col-client\{width:21\.4%\}/); assert.match(A.reglas({ client: 200 }, true), /\.is-amplia th\.de-client\{width:200px\}/);
  const n = K.normalizar({ ...K.deFabrica(), widths: { compact: { client: 20, otra: 9, code: '12;}' }, wide: { origin: 300, km: 9999 } } }).widths;
  assert.deepEqual(n, { compact: { client: 20 }, wide: { origin: 300 } }); assert.deepEqual(K.normalizar({ column_order: [] }).widths, { compact: {}, wide: {} });
});
test('dentro de cada grupo va primero lo que vence antes', () => {
  const { V } = mesa(), s = (o) => V.prioridad(S('1', { status: 'pending', ...o }));
  assert.ok(s({ scheduled_for: hace(10), granted_delay_minutes: 30 }) < s({ scheduled_for: hace(40), granted_delay_minutes: 120 }));
  const l = V.mezclar([S('b', { scheduled_for: hace(0), granted_delay_minutes: 60 }), S('sin')], [pedido('c', 5, { prometida: hace(-90) }), pedido('a', 5, { prometida: hace(-20) })], false, 'asc').map(x => (x.pedido || x.servicio)[x.pedido ? 'order_id' : 'service_id']);
  assert.deepEqual(JSON.parse(JSON.stringify(l)), ['a', 'b', 'c', 'sin']);
});

test('personalizar: orden, datos ocultos, detalle de dirección y vista amplia mandan sobre la tabla', () => {
  const { V, K, P } = mesa(); P.E.ahora = Date.now();
  const usar = (o = {}) => { const d = K.deFabrica(); K.usar({ ...d, ...o, column_visibility: { ...d.column_visibility, ...o.ve }, location_detail: { ...d.location_detail, ...o.dir } }); };
  const s = S('77', { status: 'assigned', ...con, company_name: 'SOS', billing_base_name: 'LA PLATA', customer_name: 'ANA prueba', vehicle_plate: 'AB123CD', vehicle_make_model: 'FIAT UNO', concept_name: 'Liviano', origin: 'x', origin_address: 'Calle 1 20', origin_city: 'Gonnet', origin_province: 'Buenos Aires', destination: 'y', destination_address: 'Calle 2 30', destination_city: 'Berisso', estimated_distance_km: 12, granted_delay_minutes: 60 });
  const titulos = () => texto(V.encabezado(null)).trim(), celdas = h => (h.match(/<td /g) || []).length;
  assert.equal(titulos(), 'Código Fecha Cliente Vehículo Recorrido Prestadora Chofer y móvil Demora restante Estado Por cobrar Acciones'); assert.equal(V.claseTabla(), 'sv-table');
  usar({ column_order: ['status', 'code'], ve: { km: false, base: false, driver: false, amount_due: false, type: false } });
  assert.match(titulos(), /^Estado Código Fecha/); assert.match(titulos(), / Móvil /); assert.doesNotMatch(titulos(), /Por cobrar|Chofer/);
  for (const h of [V.filaServicio(s), V.filaPedido(pedido('9', 5, { cliente: 'EVA prueba' }))]) assert.equal(celdas(h), 10);
  const t = texto(V.filaServicio(s)); assert.match(t, /Móvil 12/); assert.doesNotMatch(t, /12 km|La Plata|José|Liviano/);
  usar({ dir: { address: false, province: true } }); assert.match(texto(V.filaServicio(s)), /Gonnet, Buenos Aires/); assert.doesNotMatch(texto(V.filaServicio(s)), /Calle 1 20/);
  usar({ density: 'wide' }); assert.equal(V.claseTabla(), 'sv-table is-amplia'); assert.equal(celdas(V.filaServicio(s)), 16); assert.equal(celdas(V.filaPedido(pedido('9', 5))), 16);
  assert.match(titulos(), /Vehículo Tipo de servicio Origen Destino Km Prestadora Base Chofer Móvil Demora restante/); assert.match(texto(V.filaServicio(s)), /Calle 1 20 Gonnet Calle 2 30 Berisso 12 km SOS La Plata José Prueba Móvil 12/);
  usar({ ve: Object.fromEntries(Object.keys(K.DATOS).map(k => [k, false])) }); assert.equal(titulos(), 'Código', 'nunca queda vacía');
  // Lo guardado por otra versión no rompe: lo desconocido se descarta y lo nuevo aparece.
  const n = K.normalizar({ column_order: ['km', 'viejo', 'km'], column_visibility: { km: 'x' } }); assert.equal(n.column_order[0], 'km'); assert.equal(n.column_order.length, 16); assert.equal(n.column_visibility.km, true); assert.equal(K.normalizar({}), null);
  const css = read('servicios-vista-v1.css'); for (const m of css.matchAll(/\.de-([a-z_]+)/g)) assert.ok(m[1] in K.DATOS, m[1]);
});

test('la vista activa y la del Historial se guardan por separado', () => {
  assert.match(read('servicios-columnas-v1.js'), /CLAVE = 'operator_services_mesa_v1'/);
  // La vista y los anchos se manejan sólo desde «Personalizar columnas».
  assert.doesNotMatch(read('operator-services.js'), /os-densidad|os-anchos/); assert.match(read('servicios-columnas-v1.js'), /Restablecer anchos/);
  for (const f of [/openPersonalizer\(\)\{if\(view\(\)&&mesaColumnas\(\)\)/, /savePersonal\(\)\{if\(mesaColumnas\(\)\?\.abierta/, /AuxServiciosColumnas\?\.cargar\(\)/, /custom\.hidden=false/]) assert.match(read('operator-services.js'), f);
});

test('buscador: en reposo es la lupa, se abre con el foco y no corre la barra mientras se aprieta otro control', () => {
  const css = read('servicios-vista-v1.css'), js = read('servicios-buscador-v1.js');
  assert.match(css, /\.auxf-search \{ --sv-lupa: var\(--ax-h\)[^}]*transition: width/); assert.match(css, /:is\(\.is-abierta, :has\(input:not\(:placeholder-shown\)\)\) \{ width: 340px/);
  assert.match(js, /if \(apretado\) cerrar = q/); assert.match(read('config.js'), /servicios-buscador-v1\.js/); assert.match(read('sw.js'), /servicios-buscador-v1\.js/);
});

test('movimiento: sólo se anima lo que cambió', () => {
  const { plan } = require('../servicios-movimiento-v1.js'), f = (id, estado = 'Asignado', nivel = '') => ({ id, estado, nivel }), d = (filas, contexto = 'a', vista = 'v') => ({ filas, contexto, vista });
  const a = d([f('1'), f('2'), f('3')]), que = (x, y) => plan(x, y).map(p => p.que + (p.id || '') + (p.salto || '')).join();
  assert.equal(que(a, d([f('1'), f('2'), f('3')])), ''); assert.equal(que(null, a), 'aparecer'); assert.equal(que(a, { ...a, contexto: 'b' }), 'aparecer'); assert.equal(que(a, { ...a, vista: 'w' }), 'columnas');
  assert.equal(que(a, d([f('4'), f('1'), f('2'), f('3')])), 'entra4,mueve1-1,mueve2-1,mueve3-1'); assert.equal(que(a, d([f('1', 'Arribado'), f('2', 'Asignado', 'danger'), f('3')])), 'estado1,demora2');
  assert.equal(que(a, d([f('2'), f('3')])), 'mueve21,mueve31'); assert.equal(que(a, d([])), '');
  assert.match(read('servicios-movimiento-v1.js'), /prefers-reduced-motion/); assert.doesNotMatch(read('servicios-movimiento-v1.js'), /getBoundingClientRect|offset(Top|Height|Width)|clientHeight/);
});
