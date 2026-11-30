'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const sigma = read('sigma.js');
const migration = read('supabase/migrations/20261129130000_grilla_mensual_v2.sql');

// Extrae una función top-level de sigma.js por nombre (hasta la llave de cierre en columna 0).
function fn(name) {
  const start = sigma.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `falta ${name}`);
  const end = sigma.indexOf('\n}\n', start);
  return sigma.slice(start, end + 2);
}

test('la migración es aditiva: el segundo chofer no agrega otra FK a users', () => {
  assert.match(migration, /add column if not exists driver2_id\s+uuid,/);
  assert.doesNotMatch(migration, /driver2_id[^\n]*references/i, 'una segunda FK vuelve ambiguo users(full_name) en PostgREST');
  assert.match(migration, /chk_grilla_driver2 check \(\s*driver2_id is null or \(estado = 'asignado' and driver2_id is distinct from driver_id\)/);
  assert.match(migration, /char_length\(nota\) <= 500/);
});

test('operadores leen la grilla y el chofer ve los días en que es segundo chofer', () => {
  assert.match(migration, /grid_read_management[\s\S]*?in \('administracion', 'supervision', 'operador'\)/);
  assert.match(migration, /grid_read_driver_own[\s\S]*?driver_id = auth\.uid\(\) or driver2_id = auth\.uid\(\)/);
  assert.doesNotMatch(migration, /grid_admin_all/, 'editar sigue siendo solo de administración');
  assert.match(migration, /function public\.grilla_rango_v1\(p_desde date, p_hasta date\)[\s\S]*?security definer set search_path = ''/);
  assert.match(migration, /revoke all on function public\.grilla_rango_v1\(date, date\) from public, anon;/);
  assert.match(migration, /grant execute on function public\.grilla_rango_v1\(date, date\) to authenticated;/);
});

test('el cambio del día solo se marca al cambiar quién maneja un día que ya llegó', () => {
  assert.match(migration, /\(old\.estado, old\.driver_id, old\.driver2_id\) is distinct from \(new\.estado, new\.driver_id, new\.driver2_id\)/);
  assert.match(migration, /if new\.fecha <= v_hoy then/);
  assert.match(migration, /completar una celda vacía no es un cambio/);
});

test('administración, supervisión y operadores cargan la grilla por RPC; el chofer, directo', () => {
  const cargar = fn('cargarGrilla');
  assert.match(cargar, /if \(_grillaEsChofer\(\)\) \{/);
  assert.match(cargar, /_db\.rpc\('grilla_rango_v1', \{ p_desde: desde, p_hasta: hasta \}\)/);
  assert.match(cargar, /_grillaDobles = \{\}/);
});

test('copiar y la carga rápida no dejan un segundo chofer viejo ni rompen el check de franco', () => {
  assert.match(fn('_grillaCopiaExtra'), /driver2_id:\s+asig \? \(a\.driver2_id \|\| null\) : null/);
  assert.match(fn('_grillaCopiaExtra'), /nota: null/);
  const filas = fn('_cargaRapidaFilas');
  assert.match(filas, /driver2_id: esFranco \? null : \(v\.driver2_id \|\| null\)/, 'el pincel no trae 2.º chofer: limpia el viejo');
  assert.match(filas, /hora_desde: esFranco \? null : \(v\.hora_desde \|\| null\)/);
  const guardar = fn('guardarGrillaCelda');
  assert.match(guardar, /driver2_id: null, hora_desde: null, hora_hasta: null/);
});

test('vaciar filas en bloque borra por móviles y rango, solo para administración', () => {
  const vaciar = fn('vaciarFilasGrilla');
  assert.match(vaciar, /if \(!_grillaEsAdmin\(\) \|\| !_grillaSelFilas\.size\) return;/);
  assert.match(vaciar, /\.delete\(\)\.in\('truck_id', ids\)\.gte\('fecha', desde\)\.lte\('fecha', hasta\)/);
  assert.match(vaciar, /confirm\(/);
});

test('horarios y texto del cambio del día', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext([fn('_grillaHora'), fn('_grillaRango'), fn('_grillaPila'), fn('_grillaCambioTxt')].join('\n'), ctx);
  assert.equal(ctx._grillaRango('07:00:00', '15:00:00'), '07–15');
  assert.equal(ctx._grillaRango('07:30', '15:00'), '07:30–15');
  assert.equal(ctx._grillaRango(null, null), '');
  assert.equal(ctx._grillaRango('22:00', null), '22–…');
  assert.match(ctx._grillaCambioTxt({ cambio_previo: { estado: 'asignado', nombre: 'Sergio Díaz', nombre2: 'Iván Paz' } }), /antes estaba Sergio \+ Iván$/);
  assert.match(ctx._grillaCambioTxt({ cambio_previo: { estado: 'franco' } }), /antes estaba franco$/);
  assert.equal(ctx._grillaCambioTxt({}), '');
});

test('el operador tiene la grilla en su menú y la pantalla trae los controles nuevos', () => {
  const html = read('Index.html');
  assert.match(html, /id="grilla-selbar"/);
  assert.match(html, /id="gc-chofer2"/);
  assert.match(html, /id="gc-nota"[^>]*maxlength="500"/);
  assert.match(html, /id="cr-hora-desde"/);
  assert.match(html, /grilla-v2\.css\?v=/);
  assert.match(read('sw.js'), /'\/grilla-v2\.css'/);
});

test('carga rápida a pantalla completa: pinta semana o mes y guarda upserts y borrados', () => {
  const dias = fn('_crDias');
  assert.match(dias, /_cr\.vista === 'mes'/);
  assert.match(dias, /iso\.slice\(0, 7\) === _grillaMesKey/);
  const guardar = fn('guardarCargaRapida');
  assert.match(guardar, /\.upsert\(filas, \{ onConflict: 'fecha,truck_id' \}\)/);
  assert.match(guardar, /\.delete\(\)\.eq\('truck_id', parseInt\(truckId\)\)\.in\('fecha', fechas\)/);
  assert.match(fn('_crFila'), /dias\.forEach\(iso => _crAplicar\(iso, truckId\)\)/);
  assert.match(fn('cerrarCargaRapida'), /confirm\(/);
  const html = read('Index.html');
  assert.match(html, /id="cr-v-semana"/);
  assert.match(html, /id="cr-v-mes"/);
  assert.match(html, /id="cr-pinceles"/);
  assert.match(html, /id="cr-grid"/);
  assert.match(read('grilla-v2.css'), /\.modal-box\.g2-cr-box,[^{]*\{ height: 100dvh !important/);
});

test('celda: el horario habitual del móvil va en la fila y en la celda solo el distinto', () => {
  assert.match(fn('_grillaChipHtml'), /h !== _grillaHabitual\[t\.truck_id\]/);
  assert.match(fn('_grillaCalcHabitual'), /top\[1\] >= 2/);
  assert.match(fn('_grillaChipHtml'), /_grillaAvatar\(c\.id, c\.nombre/, 'cada chofer con su color');
});

test('barra: un solo botón «Cargar grilla» con las tres acciones y «Ver notas» con panel lateral', () => {
  const html = read('Index.html');
  assert.match(html, /id="grilla-btn-cargar"[^>]*aria-haspopup="menu"/);
  for (const id of ['grilla-btn-carga-rapida', 'grilla-btn-copiar', 'grilla-btn-copiar-mes']) assert.match(html, new RegExp(`role="menuitem" id="${id}"`));
  assert.match(html, /id="grilla-btn-notas"/);
  assert.match(html, /<aside class="g2-drawer" id="grilla-notas-drawer"/);
  assert.doesNotMatch(html, /id="grilla-notas"[ >]/, 'las notas ya no van debajo de la grilla');
  assert.match(fn('_grillaRenderPanelNotas'), /_grillaEsc\(a\.nota\)/);
  assert.match(fn('_grillaRenderPanelNotas'), /Móvil \$\{_grillaEsc\(t\.numero_interno/);
});

test('avatar: color por chofer de una sola paleta fría, sin rojos ni ámbar', () => {
  const ctx = vm.createContext({ _grillaChoferes: [{ user_id: 'a' }, { user_id: 'b' }, { user_id: 'c' }] });
  const tonos = sigma.match(/const _GRILLA_TONOS = \[[^\]]+\];/)[0];
  vm.runInContext(tonos + '\n' + fn('_grillaHue') + '\nthis.T = _GRILLA_TONOS; this.h = _grillaHue;', ctx);
  assert.ok(ctx.T.every(h => h >= 130 && h <= 300), 'solo verdes agua, azules, índigos y violetas');
  assert.notEqual(ctx.h('a'), ctx.h('b'), 'dos choferes seguidos no repiten tono');
  assert.ok(ctx.T.includes(ctx.h('desconocido')));
  assert.match(read('grilla-v2.css'), /hsl\(var\(--gc-h, 215\) 45% 52% \/ \.26\)/);
});

test('filtros con el mismo aspecto que Servicios (filtros compartidos) y buscador', () => {
  const html = read('Index.html');
  assert.match(html, /class="grilla-filtros auxf-bar" id="grilla-filtros"/);
  assert.doesNotMatch(html, /id="grilla-f-chofer"/, 'sin los <select> sueltos');
  const poblar = fn('_grillaPoblarFiltros');
  assert.match(poblar, /F\.search\(\{ id: 'grilla-q'/);
  assert.match(poblar, /F\.select\(\{ id: 'chofer'/);
  assert.match(poblar, /F\.select\(\{ id: 'movil'/);
  assert.match(poblar, /F\.bind\(host,/);
  assert.match(fn('_grillaTrucksVisibles'), /_grillaNorm\(_grillaBusca\)/);
});

test('celdas vacías: muestra la jornada hecha y la sugiere al editar o en «Completar con jornadas»', () => {
  assert.match(sigma, /_grillaJornadas\[k\] = _grillaJornadas\[k\] \|\| \[\]\)\.push\(l\)/);
  assert.match(fn('_grillaChipHtml'), /'g2-jornada'/);
  assert.match(fn('abrirGrillaCelda'), /_grillaSugerencia\(fecha, truckId\)/);
  assert.match(read('Index.html'), /id="grilla-vacia"/);
  assert.match(read('Index.html'), /id="cr-btn-jornadas"/);
  const comp = fn('_crCompletarJornadas');
  assert.match(comp, /if \(_grillaAsig\[k\] \|\| _cr\.pend\.has\(k\)\) return;/, 'solo toca lo vacío');
  assert.match(comp, /top\[1\] >= 2/, 'patrón con al menos 2 veces');
  assert.match(comp, /_cr\.hist\.push\(trazo\)/, 'se puede deshacer');
  assert.match(fn('_cargaRapidaFilas'), /driver2_id: esFranco \? null : \(v\.driver2_id \|\| null\)/);

  // Sugerencia: pasado → jornada; futuro → mismo día de la semana pasada.
  const ctx = vm.createContext({ _grillaChoferes: [], _grillaAsig: {}, _grillaJornadas: {} });
  const line = n => sigma.split('\n').find(l => l.startsWith(`function ${n}(`));
  vm.runInContext([line('_gDate'), line('_gIso'), line('_gSumarDias'), line('_grillaHora'), line('_grillaPila'), fn('_grillaChoferesJornada'), fn('_grillaSugerencia'),
    "function _gHoyIso() { return '2026-11-27'; }"].join('\n'), ctx);
  ctx._grillaJornadas['2026-11-26|3'] = [{ driver_id: 'u2', hora_inicio: '09:10:00', users: { full_name: 'Iván Paz' } }, { driver_id: 'u1', hora_inicio: '07:05:00', users: { full_name: 'Héctor Ruiz' } }];
  const s = vm.runInContext("_grillaSugerencia('2026-11-26', 3)", ctx);
  assert.equal(s.driver_id, 'u1', 'el que arrancó primero va primero');
  assert.equal(s.driver2_id, 'u2');
  assert.equal(s.origen, 'jornada');
  ctx._grillaAsig['2026-11-25|4'] = { estado: 'franco', driver_id: null };
  assert.equal(vm.runInContext("_grillaSugerencia('2026-12-02', 4)", ctx).estado, 'franco');
  assert.equal(vm.runInContext("_grillaSugerencia('2026-12-30', 9)", ctx), null);
});
