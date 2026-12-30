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

test('el formato arma las listas y no deja pasar HTML', () => {
  assert.equal(A.formato('Hacé esto:\n1. Uno\n2. Dos\nListo'), '<p>Hacé esto:</p><ol><li>Uno</li><li>Dos</li></ol><p>Listo</p>');
  assert.equal(A.formato('- a\n- b'), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(A.formato('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
});

test('la app carga la ayuda y la función controla usuario, rol y tope antes de llamar a la IA', () => {
  const index = read('Index.html'), sw = read('sw.js'), fn = read('supabase/functions/asistente/index.ts');
  for (const f of ['asistente-v1.js', 'asistente-v1.css']) { assert.ok(index.includes('/' + f + '?v=')); assert.ok(sw.includes("'/" + f + "'")); }
  assert.match(index, /id="ayu-bot" hidden/);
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
