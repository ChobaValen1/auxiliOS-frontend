const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const A = require('../asistente-v1.js'), read = (f) => fs.readFileSync(f, 'utf8');
const buscador = () => import('../supabase/functions/asistente/buscar.mjs');
const fichas = () => import('../supabase/functions/asistente/fichas.mjs').then((m) => m.FICHAS);

// Preguntas como las escribe la gente, y la ficha que las contesta.
const PREGUNTAS = {
  chofer: { 'no me deja arrancar dice que el km es menor': 'ch-km-menor', 'cerre sin querer la jornada': 'ch-cerre-por-error', 'no me suena el telefono': 'ch-avisos', 'el cliente no estaba cuando llegué': 'ch-servicio-no-se-hizo', 'cargué dos veces el mismo servicio': 'ch-duplicado', 'como cargo nafta': 'ch-combustible', 'cuanto efectivo debo': 'ch-efectivo', 'me olvide la clave': 'no-puedo-entrar', 'no tengo señal y no se mandó el remito': 'ch-sin-senal', 'no me aparece el viaje': 'ch-servicio-no-aparece', 'la camara no abre': 'ch-camara', 'otro chofer dejo el camion con jornada abierta': 'ch-jornada-abierta', 'firmé mal el remito': 'ch-remito-mal', 'me falta un viaje en el sueldo': 'ch-sueldo', 'pinche una goma': 'ch-incidente', 'le cobro el peaje al socio?': 'ch-peajes' },
  operador: { 'no me deja asignar el movil': 'of-asignar', 'finalice un servicio por error': 'of-reabrir-servicio', 'hay dos servicios iguales': 'of-duplicado', 'como corrijo una jornada': 'op-pedir-admin', 'el chofer creo un servicio': 'of-ingreso-chofer', 'hay que rehacer el remito': 'of-remito-mal', 'cerrar servicio sin remito firmado': 'of-finalizar' },
  administracion: { 'quedo una jornada abierta': 'ad-cerrar-jornada', 'el camion tiene mas km que los reales': 'ad-odometro-alto', 'un chofer se olvido la contraseña': 'ad-acceso', 'crear un chofer nuevo': 'ad-usuarios', 'corregir litros de un ticket': 'ad-combustible', 'recalcular sueldos': 'ad-sueldos', 'abrio la jornada con otro camion': 'ad-jornada-equivocada' },
};

test('cada pregunta encuentra su ficha entre las tres primeras', async () => {
  const { buscar } = await buscador();
  for (const [rol, casos] of Object.entries(PREGUNTAS)) for (const [q, id] of Object.entries(casos)) {
    const tres = buscar(q, rol).slice(0, 3).map((x) => x.id);
    assert.ok(tres.includes(id), `${rol}: «${q}» esperaba ${id} y dio ${tres}`);
  }
});

test('las sugerencias de la pantalla tienen respuesta', async () => {
  const { buscar } = await buscador();
  for (const [rol, lista] of Object.entries(A.SUGERENCIAS)) for (const q of lista) assert.ok(buscar(q, rol)[0].puntaje > 3, `${rol}: ${q}`);
});

test('cada rol recibe sólo sus fichas, y un rol desconocido ninguna', async () => {
  const { buscar, rolDe } = await buscador();
  for (const rol of ['chofer', 'operador']) assert.ok(!buscar('sueldos usuarios corregir jornada', rol).some((x) => x.id.startsWith('ad-')));
  assert.ok(!buscar('peaje servicio', 'chofer').some((x) => /^(of|op)-/.test(x.id)));
  assert.equal(rolDe('invitado'), null);
  assert.equal(rolDe(undefined), null);
  assert.equal(buscar('jornada', null).length, 0);
});

test('las fichas están completas, sin id repetidos ni nombres de personas', async () => {
  const F = await fichas();
  assert.equal(new Set(F.map((x) => x.id)).size, F.length);
  for (const x of F) { assert.ok(x.titulo && x.claves && x.texto && x.roles.length, x.id); assert.ok(x.texto.length < 1500, x.id); assert.doesNotMatch(x.texto + x.claves, /valentin/i); }
});

test('la respuesta se separa en párrafos, pasos, viñetas y avisos', () => {
  assert.deepEqual(A.bloques('Hacé esto:\n1. Uno\n2. Dos\nOjo: no lo cierres.\n\n- a\n- b'), [
    { tipo: 'parrafo', texto: 'Hacé esto:' }, { tipo: 'pasos', desde: 1, items: ['Uno', 'Dos'] }, { tipo: 'aviso', texto: 'No lo cierres.' }, { tipo: 'puntos', desde: 1, items: ['a', 'b'] }]);
  assert.deepEqual(A.bloques(''), []);
});

test('la charla: pregunta, contesta con lo anterior, vota, avisa el error y deja reintentar', async () => {
  const pedidos = []; let falla = false;
  globalThis._db = { functions: { invoke: async (_, { body }) => { pedidos.push(body); return falla ? { error: {} } : { data: { id: 5, respuesta: 'Listo', encontro: true } }; } } };
  const espera = () => new Promise((r) => setTimeout(r, 5)), t = (i) => A.leer().charla[i];
  assert.equal(A.preguntar(' a '), false);
  assert.equal(A.preguntar('uno de prueba'), true);
  assert.equal(A.preguntar('otra mientras espera'), false);
  await espera(); assert.equal(t(0).respuesta, 'Listo'); assert.equal(A.leer().esperando, false);
  A.votar(t(0).k, true); assert.equal(t(0).sirvio, true); assert.deepEqual(pedidos.at(-1), { voto: 5, sirvio: true });
  falla = true; A.preguntar('dos de prueba'); await espera(); assert.match(t(1).error, /Probá de nuevo/); assert.equal(pedidos.at(-1).anteriores[0].pregunta, 'uno de prueba');
  falla = false; A.reintentar(t(1).k); await espera(); assert.equal(t(1).error, null); assert.equal(t(1).respuesta, 'Listo');
  A.nueva(); assert.equal(A.leer().charla.length, 0); delete globalThis._db;
});

test('los pasos tildados quedan en la charla y se pueden destildar', async () => {
  globalThis._db = { functions: { invoke: async () => ({ data: { id: 6, respuesta: '1. Uno\n2. Dos', encontro: true } }) } };
  A.preguntar('una con pasos'); await new Promise((r) => setTimeout(r, 5));
  const t = () => A.leer().charla[0], k = t().k;
  A.tildar(k, '0.0'); A.tildar(k, '0.1'); assert.deepEqual(t().hechos, ['0.0', '0.1']);
  A.tildar(k, '0.0'); assert.deepEqual(t().hechos, ['0.1']);
  A.nueva(); delete globalThis._db;
});

test('la presentación usa ejemplos que la ayuda sabe contestar, y se puede volver a ver', async () => {
  const { buscar } = await buscador(), ids = { chofer: 'ch-km-menor', operador: 'of-duplicado', administracion: 'ad-cerrar-jornada' };
  for (const [rol, id] of Object.entries(ids)) { assert.equal(A.EJEMPLOS[rol].pasos.length, 3); assert.equal(buscar(A.EJEMPLOS[rol].pregunta, rol)[0].id, id); }
  A.presentar(); assert.equal(A.leer().presentar, true);
  A.terminar(); assert.equal(A.leer().presentar, false);
});

test('cada tema que se ofrece para seguir encuentra su propia ficha', async () => {
  const { buscar } = await buscador();
  for (const x of await fichas()) for (const rol of x.roles) assert.ok(buscar(x.titulo, rol).slice(0, 3).some((y) => y.id === x.id), rol + ': ' + x.titulo);
});

test('la app carga la ayuda y la función controla usuario, rol y tope antes de llamar a la IA', () => {
  const index = read('Index.html'), sw = read('sw.js'), fn = read('supabase/functions/asistente/index.ts');
  for (const f of ['asistente-v1.js', 'asistente-v1.css']) { assert.ok(index.includes('/' + f + '?v=')); assert.ok(sw.includes("'/" + f + "'")); }
  assert.match(index, /id="ayu-bot" hidden/);
  for (const f of ['ui/motion/asistente-v1.js', 'assets/ayuda/bajar.svg']) { assert.ok(sw.includes("'/" + f + "'")); assert.ok(fs.existsSync(f)); }
  for (const n of ['cuerpo', 'ojos', 'brazo']) { const f = 'assets/ayuda/bot-' + n + '.webp'; assert.ok(sw.includes("'/" + f + "'")); assert.ok(fs.existsSync(f)); }
  const orden = ['auth.getUser', 'rolDe(', 'POR_DIA) return', 'await responder('].map((x) => fn.indexOf(x));
  assert.ok(orden.every((x, i) => x > 0 && (i === 0 || x > orden[i - 1])), String(orden));
});

test('la tabla de consultas sólo la lee Administración', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema app_private; grant usage on schema app_private to authenticated;
    create table public.users(user_id uuid primary key); insert into public.users values('00000000-0000-0000-0000-000000000001');
    create function app_private.current_auxilios_role() returns text language sql stable as $$ select current_setting('t.rol', true) $$;`);
  await db.exec(read('supabase/migrations/20261230190000_asistente_ayuda_v1.sql'));
  await db.exec(`set role service_role; insert into ayuda_consultas(user_id,rol,pregunta,respuesta,encontro) values('00000000-0000-0000-0000-000000000001','chofer','p','r',true); reset role;`);
  const ver = async (rol) => { await db.exec(`set t.rol='${rol}'; set role authenticated;`); const n = (await db.query('select * from ayuda_consultas')).rows.length; await db.exec('reset role'); return n; };
  assert.equal(await ver('administracion'), 1);
  assert.equal(await ver('chofer'), 0);
  assert.equal(await ver('operador'), 0);
  await db.exec('set role authenticated');
  await assert.rejects(db.exec(`insert into ayuda_consultas(user_id,rol,pregunta,respuesta,encontro) values('00000000-0000-0000-0000-000000000001','x','p','r',true)`), /permission denied/);
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select * from ayuda_consultas'), /permission denied/);
});
