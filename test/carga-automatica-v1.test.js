/* Carga automática de pedidos: qué guarda, qué marca y que la base no deje entrar repetidos. Datos inventados. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

/* ── El módulo, con el mapa y la base de mentira ── */

const BASES = [{ base_id: 'lejos', name: 'Lejos', latitude: -34.6, longitude: -58.4 }, { base_id: 'cerca', name: 'Cerca', latitude: -34.92, longitude: -57.95 }];
const TIPOS = [{ concept_id: 'liv', name: 'Liviano', category: 'primary', has_price: true, available: true }, { concept_id: 'uml', name: 'UML', category: 'primary', has_price: true, available: true, single_address: true }];
const LUGARES = { 'CALLE 8 776': { placeId: 'o', mainText: 'Calle 8 776', secondaryText: 'La Plata, Provincia de Buenos Aires', at: [-34.91, -57.95] }, 'CALLE 9 100': { placeId: 'd', mainText: 'Calle 9 100', secondaryText: 'Tolosa, Provincia de Buenos Aires', at: [-34.89, -57.97] }, 'LA PLATA': { placeId: 'l', mainText: 'La Plata', secondaryText: 'Provincia de Buenos Aires', at: [-34.92, -57.95] } };
const hace = min => new Date(Date.now() - min * 60000).toISOString();
const DATOS = { patente: 'AB123CD', vehiculo: 'VOLKSWAGEN GOL', origen: 'CALLE 8 776', origen_localidad: 'LA PLATA', destino: 'CALLE 9 100', destino_localidad: 'TOLOSA', diagnostico: 'GRUA', peaje: 'Sin cargo.', prometida: hace(-58), cliente: 'JUAN PRUEBA', telefono: '1155550100', completo: 'si' };
const pedido = (o = {}, d = {}) => ({ order_id: 'p1', portal: 'SOS', company_id: 'c', order_number: '20261228300001', derived_at: hace(2), first_seen_at: hace(1), data: { ...DATOS, ...d }, ...o });

function mundo({ mapa = true, contexto = {}, crear } = {}) {
  for (const k of ['../direcciones-v1.js', '../carga-automatica-v1.js', '../pedidos-entrantes-v1.js']) delete require.cache[require.resolve(k)];
  require('../direcciones-v1.js');
  const P = require('../pedidos-entrantes-v1.js'), C = require('../carga-automatica-v1.js'), m = { llamadas: [], maps: 0, avisos: [], mapa };
  global.document = { getElementById: () => null, visibilityState: 'hidden' };
  global.OperatorServices = { S: {}, canManage: () => true, role: () => 'operador', notify: t => m.avisos.push(t), renderServices() {} };
  global._db = {
    functions: { invoke: async (_, { body }) => {
      m.maps++;
      if (!m.mapa) return { error: { message: 'red' } };
      if (body.action === 'route') return { data: { distanceMeters: 21340, durationSeconds: 1800, provider: 'google_routes', legs: m.legs || [], toll: { amount: 0, currencyCode: 'ARS' } } };
      if (body.action === 'place') { const l = Object.values(LUGARES).find(x => x.placeId === body.placeId); return { data: { formattedAddress: `${l.mainText}, ${l.secondaryText}`, placeId: l.placeId, location: { latitude: l.at[0], longitude: l.at[1] } } }; }
      const k = Object.keys(LUGARES).find(x => body.input.toUpperCase().startsWith(x)); return { data: { suggestions: k ? [{ ...LUGARES[k], text: `${LUGARES[k].mainText}, ${LUGARES[k].secondaryText}` }] : [] } };
    } },
    rpc: async (n, a) => {
      m.llamadas.push([n, a]);
      if (n === 'get_operator_service_form_context_v2') return { data: { bases: BASES, services: TIPOS, billing: {}, blocking_issues: [], ...contexto } };
      if (n === 'claim_inbound_order_v1') return { data: { ok: true } };
      if (n === 'create_service_from_inbound_v1') return crear ? crear(a) : { data: { ok: true, service_id: 's1' } };
      return { data: null, error: { message: 'corte' } };
    }
  };
  C.A.prendida = true; C.A.desde = Date.now() - 36e5; P.E.leido = true; P.E.ahora = Date.now();
  return { P, C, m, creados: () => m.llamadas.filter(x => x[0] === 'create_service_from_inbound_v1').map(x => x[1]) };
}

test('pedido completo: direcciones, base más cercana, km y peajes, sin nada para revisar', async () => {
  const { C } = mundo(), { payload: s, falta } = await C.armar(pedido());
  assert.deepEqual(falta, []);
  assert.equal(s.billing_base_id, 'cerca'); assert.equal(s.primary_concept_id, 'liv'); assert.equal(s.estimated_distance_km, 21.3);
  assert.equal(s.origin_lat, -34.91); assert.equal(s.destination_place_id, 'd'); assert.equal(s.commercial_addons.toll_coverage_mode, 'provider_roundtrip');
  assert.equal(s.vehicle_plate, 'AB123CD'); assert.ok(s.granted_delay_minutes > 0);
  assert.equal('assigned_driver_id' in s || 'assigned_truck_id' in s, false, 'chofer y móvil los elige el operador');
});
test('los km que informa SOS se cruzan con el recorrido', async () => {
  const x = mundo(); x.m.legs = [{ distanceMeters: 5000 }, { distanceMeters: 12000 }, { distanceMeters: 4000 }];
  assert.deepEqual((await x.C.armar(pedido({}, { kms: '12' }))).falta, []);
  const mal = await x.C.armar(pedido({}, { kms: '30' })); assert.deepEqual(mal.falta, ['recorrido']); assert.match(mal.notas[0], /30 km de traslado y el recorrido da 12/);
  assert.deepEqual((await x.C.armar(pedido({}, { kms: '0' }))).falta, []);
});
test('con las coordenadas del portal se completan punto, km y base aunque Google no conozca la dirección', async () => {
  const { C } = mundo(), { payload: s, falta } = await C.armar(pedido({}, { destino: 'RUTA 2 KM 40', destino_localidad: 'ETCHEVERRY', destino_geo: '-35.010000,-58.050000' }));
  assert.deepEqual(falta, []); assert.equal(s.destination_lat, -35.01); assert.match(s.destination, /RUTA 2 KM 40/i); assert.equal(s.estimated_distance_km, 21.3);
});
test('lo que no se pudo validar entra con el texto del portal y queda marcado', async () => {
  const { C } = mundo(), { payload: s, falta } = await C.armar(pedido({}, { destino: 'RUTA 2 KM 40', destino_localidad: 'ETCHEVERRY', peaje: '', prometida: '' }));
  assert.ok(['destino', 'km', 'peajes', 'demora'].every(x => falta.includes(x)), falta.join()); assert.ok(!falta.includes('origen'));
  assert.match(s.destination, /RUTA 2 KM 40/i); assert.equal(s.destination_lat, ''); assert.equal(s.estimated_distance_km, 0); assert.equal(s.commercial_addons.toll_coverage_mode, null);
  const sin = await C.armar(pedido({}, { origen: 'ZONA RURAL', destino: '', destino_localidad: '' }));
  assert.equal(sin.payload.destination, C.SIN_DATO); assert.equal(sin.payload.billing_base_id, 'cerca', 'la localidad alcanza para sugerir la base'); assert.ok(sin.falta.includes('base') && sin.falta.includes('origen'));
});
test('entran sólo los nuevos nuestros, y al que le falta la hoja se lo espera 10 minutos', () => {
  const { C, P } = mundo(), si = (o, d) => C.apto(pedido(o, d), Date.now());
  assert.equal(si(), true);
  for (const o of [{ first_seen_at: hace(90) }, { gone: true }, { company_id: null }, { loaded_in: 'Cardinal' }]) assert.equal(si(o), false, JSON.stringify(o));
  assert.equal(si({}, { completo: '' }), false); assert.equal(si({ first_seen_at: hace(11) }, { completo: '' }), true);
  assert.equal(si({ first_seen_at: hace(11) }, { completo: '', origen: '', origen_localidad: '' }), false, 'sólo con el número no hay servicio');
  P.E.tomados = { p1: 'Ana Prueba' }; assert.equal(si(), false); P.E.tomados = {}; P.E.abierto = 'p1'; assert.equal(si(), false, 'lo tiene abierto esta ventana'); P.E.abierto = '';
  C.A.prendida = false; assert.equal(si(), false);
});
test('apagada no hace nada; prendida guarda una sola vez y suelta el pedido', async () => {
  const x = mundo(); x.P.E.pedidos = [pedido()];
  x.C.A.prendida = false; assert.equal(await x.C.procesar(), 0); assert.equal(x.m.llamadas.length, 0);
  x.C.A.prendida = true; const [a, b] = await Promise.all([x.C.procesar(), x.C.procesar()]);
  assert.deepEqual([a, b], [1, 0]); assert.equal(x.creados().length, 1); assert.equal(x.creados()[0].p_token, x.P.VENTANA);
  assert.equal(x.m.llamadas.filter(l => l[0] === 'claim_inbound_order_v1').at(-1)[1].p_claim, false); assert.match(x.m.avisos[0], /Se cargó solo el servicio 20261228300001 de SOS/);
});
test('si se corta el mapa reintenta, y a la tercera guarda igual con la marca', async () => {
  const x = mundo({ mapa: false }), p = pedido(); x.P.E.pedidos = [p];
  for (let i = 0; i < 2; i++) { assert.equal(await x.C.procesar(), 0); assert.equal(x.creados().length, 0); assert.match(x.C.estado(p).nota, /No se cargó solo: No se pudo consultar el mapa/); assert.equal(x.C.apto(p, Date.now()), false, 'espera antes de reintentar'); x.C.A.fallos.p1.hasta = 0; }
  assert.equal(await x.C.procesar(), 1); assert.ok(['origen', 'destino', 'km', 'base'].every(k => x.creados()[0].p_pending.includes(k)));
});
test('sin precio o sin base no inventa: queda en Entrantes con el motivo', async () => {
  const x = mundo({ contexto: { blocking_issues: [{ message: 'La prestadora no tiene tarifario vigente.' }] } }), p = pedido(); x.P.E.pedidos = [p];
  assert.equal(await x.C.procesar(), 0); assert.equal(x.m.maps, 0, 'no gasta consultas al mapa'); assert.match(x.P.estado(p).nota, /tarifario vigente$/);
  const y = mundo({ crear: () => ({ data: { ok: false, motivo: 'ya_cargado' } }) }); y.P.E.pedidos = [p]; assert.equal(await y.C.procesar(), 0); assert.equal(y.C.estado(p), null, 'ya estaba: nada que explicar'); assert.equal(y.C.apto(p, Date.now()), false);
});

/* ── La base ── */

const SETUP = `create role anon;create role authenticated;create schema auth;create schema app_private;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('t.uid',true),'')::uuid$$;
create function app_private.current_auxilios_role() returns text language sql as $$select current_setting('t.role',true)$$;
create table public.users(user_id uuid,full_name text);insert into public.users values('11111111-1111-1111-1111-111111111111','Ana Prueba');
create table public.companies(company_id uuid primary key default gen_random_uuid(),trade_name text,legal_name text,status text default 'active',is_test boolean default false,created_at timestamptz default now());
create table public.operator_services(service_id uuid primary key default gen_random_uuid(),company_id uuid,service_order_number text,status text default 'pending',created_at timestamptz default now(),origin_lat numeric,destination_lat numeric,estimated_distance_km numeric,toll_coverage_mode text,primary_concept_id uuid,billing_base_id uuid,granted_delay_minutes int,vehicle_plate text,vehicle_make_model text,extra jsonb);
create table public.driver_service_intakes(intake_id uuid default gen_random_uuid(),linked_service_id uuid,created_at timestamptz default now());
insert into public.companies(trade_name,legal_name) values('SOS','Sos'),('Cardinal','Cardinal');
create function public.create_operator_service_v4_km_v1(p_payload jsonb) returns jsonb language plpgsql as $$declare v uuid;begin
 insert into public.operator_services(company_id,service_order_number,origin_lat,destination_lat,estimated_distance_km,toll_coverage_mode,primary_concept_id,billing_base_id,granted_delay_minutes,vehicle_plate,vehicle_make_model,extra)
 values((p_payload->>'company_id')::uuid,p_payload->>'service_order_number',nullif(p_payload->>'origin_lat','')::numeric,nullif(p_payload->>'destination_lat','')::numeric,(p_payload->>'estimated_distance_km')::numeric,p_payload#>>'{commercial_addons,toll_coverage_mode}',(p_payload->>'primary_concept_id')::uuid,(p_payload->>'billing_base_id')::uuid,(p_payload->>'granted_delay_minutes')::int,p_payload->>'vehicle_plate',p_payload->>'vehicle_make_model',p_payload) returning service_id into v;
 return jsonb_build_object('service_id',v);end$$;`;
const U = n => String(n).repeat(8) + '-1111-1111-1111-111111111111';
const PAGO = { company_id: U(9), service_order_number: 'otro', origin: 'A', destination: 'B', origin_lat: '', destination_lat: '-34', estimated_distance_km: 0, primary_concept_id: U(2), billing_base_id: U(3), granted_delay_minutes: 30, vehicle_plate: 'AB123CD', vehicle_make_model: 'GOL', assigned_driver_id: U(4), commercial_addons: { toll_coverage_mode: 'mixed_manual' } };
async function base(portal = 'SOS', numero = '20261228300001') {
  const db = new PGlite(); await db.exec(SETUP);
  for (const m of ['20261228170000_pedidos_entrantes_v1', '20261228190000_pedidos_entrantes_v2', '20261228200000_pedidos_entrantes_tomado_v1', '20261228230000_pedidos_entrantes_carga_automatica_v1']) await db.exec(read(`migrations/${m}.sql`));
  const como = r => db.query(`select set_config('t.role',$1,false),set_config('t.uid','11111111-1111-1111-1111-111111111111',false)`, [r]), una = async (q, a = []) => (await db.query(q, a)).rows[0].r;
  const prender = async (si = true) => { await como('administracion'); const r = await una('select public.set_inbound_auto_load_v1($1) r', [si]); await como('operador'); return r; };
  const llega = async (n = numero) => { await db.query('select public.save_inbound_orders_v1($1,$2)', [JSON.stringify([{ portal, numero: n, datos: {} }]), '[]']); return una('select order_id r from public.inbound_service_orders where order_number=$1', [n]); };
  await como('operador');
  return { db, como, una, prender, llega, crear: (id, t = 'a', p = PAGO, f = ['tipo', 'base']) => una('select public.create_service_from_inbound_v1($1,$2,$3,$4) r', [id, t, JSON.stringify(p), f]), ver: () => una('select public.list_auto_loaded_services_v1() r'), cuantos: () => una('select count(*)::int r from public.operator_services') };
}
test('SQL: apagada de entrada, sólo Administración la prende y no trae lo anterior', async () => {
  const b = await base(), viejo = await b.llega();
  assert.equal((await b.ver()).enabled, false); assert.equal((await b.crear(viejo)).motivo, 'apagada');
  await assert.rejects(b.una('select public.set_inbound_auto_load_v1(true) r'), /Sólo Administración/);
  await b.prender(); assert.equal((await b.crear(viejo)).motivo, 'anterior'); assert.equal(await b.cuantos(), 0);
  await b.prender(false); assert.equal((await b.ver()).enabled, false); await b.como('chofer'); await assert.rejects(b.crear(viejo), /Sin permiso/);
});
test('SQL: prestadora y número salen del pedido, nunca asigna, y no se crea dos veces', async () => {
  const b = await base(); await b.prender(); const id = await b.llega(), r = await b.crear(id); assert.equal(r.ok, true);
  const s = (await b.db.query('select o.*,k.trade_name from public.operator_services o join public.companies k using(company_id)')).rows[0];
  assert.deepEqual([s.trade_name, s.service_order_number, 'assigned_driver_id' in s.extra], ['SOS', '20261228300001', false]);
  assert.equal((await b.crear(id, 'b')).motivo, 'ya_cargado'); assert.equal(await b.cuantos(), 1);
});
test('SQL: no entra si ya está cargado a mano, con o sin -1, en esta prestadora o en otra', async () => {
  for (const [numero, prestadora] of [['4400001', 'Cardinal'], ['4400001-1', 'Cardinal'], ['4400001-1', 'SOS']]) {
    const b = await base('CARDINAL', '4400001-1'); await b.prender(); const id = await b.llega();
    await b.db.query('insert into public.operator_services(company_id,service_order_number) select company_id,$1 from public.companies where trade_name=$2', [numero, prestadora]);
    assert.equal((await b.crear(id)).motivo, 'ya_cargado', numero + prestadora); assert.equal(await b.cuantos(), 1);
  }
});
test('SQL: respeta al que lo está cargando y al descartado', async () => {
  const b = await base(); await b.prender(); const id = await b.llega();
  await b.una('select public.claim_inbound_order_v1($1,$2,true,false) r', [id, 'ventana-a']); assert.equal((await b.crear(id, 'ventana-b')).motivo, 'tomado'); 
  await b.db.query('update public.inbound_service_orders set discarded_at=now()'); assert.equal((await b.crear(id, 'ventana-a')).motivo, 'descartado'); assert.equal(await b.cuantos(), 0);
});
test('SQL: las marcas se van al completar el dato, al guardar o al darlo por bueno', async () => {
  const b = await base(); await b.prender(); const sid = (await b.crear(await b.llega())).service_id, falta = async () => (await b.ver()).services[sid].pending;
  assert.deepEqual(await falta(), ['origen', 'km', 'tipo', 'base']);
  await b.db.query('update public.operator_services set origin_lat=-34,billing_base_id=$1', [U(5)]); assert.deepEqual(await falta(), ['km', 'tipo']);
  await b.db.query('select public.review_auto_loaded_service_v1($1,false)', [sid]); assert.deepEqual(await falta(), ['km'], 'guardar no inventa los km');
  await b.db.query('select public.review_auto_loaded_service_v1($1,true)', [sid]); assert.deepEqual(await falta(), []);
});
test('SQL: una dirección probable queda marcada con su motivo hasta que la revisan', async () => {
  const b = await base(); await b.prender(); const id = await b.llega();
  const sid = (await b.una('select public.create_service_from_inbound_v1($1,$2,$3,$4,$5) r', [id, 'a', JSON.stringify({ ...PAGO, origin_lat: '-34', estimated_distance_km: 10 }), ['destino', 'recorrido'], ['Destino: es lo más parecido']])).service_id;
  const v = async () => { const x = (await b.ver()).services[sid]; return [x.pending, x.notes]; };
  assert.deepEqual(await v(), [['destino', 'recorrido'], ['Destino: es lo más parecido']]);
  await b.db.query('select public.review_auto_loaded_service_v1($1,false)', [sid]); assert.deepEqual(await v(), [[], []]);
});
test('SQL: las coordenadas del portal se guardan con el pedido', async () => {
  const b = await base('CARDINAL', '4400001-1'); await b.db.query('select public.save_inbound_orders_v1($1,$2)', [JSON.stringify([{ portal: 'CARDINAL', numero: '4400001-1', datos: { origen_geo: '-34.900000,-57.900000', otra: 'x' } }]), '[]']);
  assert.deepEqual(await b.una('select data r from public.inbound_service_orders'), { origen_geo: '-34.900000,-57.900000' });
});

/* ── Las conexiones ── */
test('con la función apagada o sin la migración, no aparece nada', async () => {
  const { C } = mundo(); global._db.rpc = async () => ({ error: { code: 'PGRST202' } }); await C.leer(); assert.equal(C.A.activo, false); assert.deepEqual(C.falta('x'), []);
  assert.match(read('operator-service-wizard.js'), /if\(wasEdit\)void window\.AuxCargaAutomatica\?\.revisado\?\.\(w\.serviceId\)/);
  assert.ok(read('config.js').indexOf('/carga-automatica-v1.js') < read('config.js').indexOf("'/pedidos-entrantes-v1.js'")); assert.ok(read('sw.js').includes("'/carga-automatica-v1.js'"));
});
test('el interruptor está en Configuración y no en Entrantes, y sólo Administración puede moverlo', () => {
  const { C } = mundo(), ver = (rol, prendida) => { global.OperatorServices.role = () => rol; C.A.prendida = prendida; C.A.desde = Date.parse('2026-12-31T13:50:00Z'); return C.ajuste(); };
  assert.match(ver('administracion', false), /Apagada<.*aria-checked="false"/); assert.match(ver('administracion', true), /Prendida desde el 31\/12, 10:50.*aria-checked="true"/); assert.doesNotMatch(ver('administracion', true), /disabled/);
  assert.match(ver('supervision', true), /data-sv-auto disabled/);
  C.A.activo = false; assert.equal(ver('administracion', true), '');
  assert.doesNotMatch(read('operator-services.js'), /sv-auto|AuxCargaAutomatica/);
  const cfg = read('service-module-configuration.js'); assert.match(cfg, /\['auto','Carga automática','download'\]/); assert.match(cfg, /AuxCargaAutomatica\?\.ajuste\(\)/);
});
