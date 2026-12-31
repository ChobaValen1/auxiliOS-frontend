/* AuxiliOS · Carga automática de los pedidos de los portales (v1)
   Cuando está prendida, cada pedido nuevo se guarda solo como servicio «Sin asignar», sin abrir el formulario: valida
   las direcciones, elige base y tipo y calcula los km con las mismas reglas que «Cargar» (pedidos-entrantes-v1.js).
   Lo que no se pudo validar se guarda igual, con lo que dice el portal, y queda marcado para completar.
   Nunca asigna chofer ni móvil y nunca toca el portal. La base decide si está prendida y evita los repetidos. */
(function (global) {
  'use strict';
  const O = () => global.OperatorServices;
  const P = () => global.AuxPedidosEntrantes;
  const D = () => global.AuxDirecciones;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const A = { activo: true, prendida: false, desde: 0, servicios: {}, fallos: {}, ahora: '', corriendo: false };
  const MIN = 60000, ESPERA_DATOS = 10 * MIN, INTENTOS = 3;
  const SIN_DATO = 'Sin informar';
  const NOMBRES = { origen: 'el origen', destino: 'el destino', km: 'los km', recorrido: 'el recorrido', tipo: 'el tipo', base: 'la base', demora: 'la demora', peajes: 'los peajes', vehiculo: 'el vehículo' };
  const enumerar = l => (l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0] || '');
  const sinFuncion = e => e && (e.code === 'PGRST202' || /schema cache|does not exist/i.test(e.message || ''));

  /* ── Armar el servicio ── */

  async function mapa(body) {
    const { data, error } = await _db.functions.invoke('maps-proxy', { body });
    if (error || (data && data.error)) throw Object.assign(new Error('No se pudo consultar el mapa'), { mapa: true });
    return data || {};
  }
  const token = () => (global.crypto && global.crypto.randomUUID ? global.crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
  const ZONA = { latitude: -34.6037, longitude: -58.3816, radius: 150000 };
  const buscar = (input, sessionToken) => mapa({ action: 'autocomplete', input, sessionToken, regionCode: 'AR', locationBias: ZONA }).then(d => (Array.isArray(d.suggestions) ? d.suggestions.slice(0, 6) : []));
  async function punto(sugerencia, sessionToken) {
    const d = await mapa({ action: 'place', placeId: sugerencia.placeId, sessionToken }), l = d.location || {};
    if (!Number.isFinite(l.latitude) || !Number.isFinite(l.longitude)) return null;
    return { texto: d.formattedAddress || sugerencia.text || sugerencia.mainText, id: d.placeId || sugerencia.placeId, lat: l.latitude, lng: l.longitude };
  }
  // Las búsquedas y el punto que se elige van en una misma sesión de Google, que se cobra una sola vez.
  const nuevoMapa = () => { let sesion = ''; return { buscar: t => buscar(t, sesion = sesion || token()), punto: s => { const t = sesion || token(); sesion = ''; return punto(s, t); } }; };
  /* Sin origen validado, la base se elige desde la localidad y queda para revisar. */
  async function baseAproximada(bases, sit, provincia) {
    if (sit.localidad) {
      const t = token(), s = await buscar([D().nombreLocalidad(sit.localidad), provincia, 'Argentina'].filter(Boolean).join(', '), t), l = D().localidadDe(sit.localidad, s), p = l && await punto(l, t), b = p && P().baseCercana(bases, p.lat, p.lng);
      if (b) return b.id;
    }
    return bases[0].base_id;
  }

  /* { payload, falta, notas }: el mismo contenido que guarda el formulario. Tira error si la prestadora no está lista para cargar. */
  async function armar(p, sinMapa) {
    // Después de varios cortes del mapa se sigue sin él: esa parte queda para completar.
    const conMapa = f => (sinMapa ? f().catch(() => null) : f());
    const A2 = P(), d = p.data || {}, falta = [], notas = [], derivado = Date.parse(p.derived_at);
    const cuando = new Date(derivado && (derivado <= Date.now() || p.portal === '24SIETE') ? derivado : Date.now()).toISOString();
    const { data: ctx, error } = await _db.rpc('get_operator_service_form_context_v2', { p_company_id: p.company_id, p_scheduled_for: cuando });
    if (error || !ctx) throw new Error('No se pudo leer la configuración de la prestadora');
    if ((ctx.blocking_issues || []).length) throw new Error(ctx.blocking_issues[0].message);
    const bases = ctx.bases || [], items = (ctx.services || []).map(s => ({ ...s, can_be_primary: ['primary', 'mixed'].includes(s.category) }));
    if (!bases.length) throw new Error('La prestadora no tiene bases habilitadas');

    const sugerido = A2.tipoSugerido(d, items);
    const tipo = sugerido ? items.find(x => x.concept_id === sugerido.id) : items.find(x => x.can_be_primary && x.available && x.has_price && /^liviano\b/i.test(x.name));
    if (!tipo) throw new Error('La prestadora no tiene un tipo de servicio con precio');
    if (!sugerido) falta.push('tipo');

    const uno = !!tipo.single_address, desde = A2.lugarDe(d, 'origen'), hasta = A2.lugarDe(d, 'destino');
    const origen = await conMapa(() => D().reconocer(desde, d.origen_provincia, A2.referenciaDe(d, 'origen'), d.origen_geo, nuevoMapa()));
    const destino = uno ? origen : await conMapa(() => D().reconocer(hasta, d.destino_provincia, A2.referenciaDe(d, 'destino'), d.destino_geo, nuevoMapa()));

    const cerca = origen && A2.baseCercana(bases, origen.lat, origen.lng);
    const dicha = A2.basePortal(bases, d.zona), base = dicha ? dicha.id : cerca ? cerca.id : bases.length === 1 ? bases[0].base_id : await conMapa(() => baseAproximada(bases, desde, d.origen_provincia)) || bases[0].base_id;
    if (!dicha && !cerca && bases.length > 1) falta.push('base');

    let ruta = null;
    const modo = (ctx.billing && ctx.billing.route_mode) || 'base_origin_destination_base', b = bases.find(x => x.base_id === base);
    if (modo !== 'manual' && origen && destino && b.latitude != null && b.longitude != null) {
      const geo = x => ({ latitude: x.lat, longitude: x.lng });
      ruta = await conMapa(() => mapa({ action: 'route', routeMode: modo, base: { latitude: b.latitude, longitude: b.longitude }, origin: geo(origen), destination: geo(destino), departureTime: new Date(Math.max(Date.now(), Date.parse(cuando))).toISOString() }));
    }
    const km = ruta ? Math.round((Number(ruta.distanceMeters) || 0) / 100) / 10 : 0;
    if (!(km > 0)) falta.push('km');
    // Los km del traslado que informa SOS prueban las dos puntas a la vez: si dan, lo probable queda confirmado.
    const tramo = ruta && (ruta.legs || [])[/^base_/.test(modo) ? 1 : 0], dan = tramo && !uno ? D().kmCoinciden(d.kms, tramo.distanceMeters / 1000) : null;
    if (dan === false) { falta.push('recorrido'); notas.push(`${A2.nombrePortal(p.portal)} informa ${d.kms} km de traslado y el recorrido da ${Math.round(tramo.distanceMeters / 1000)}: revisá las direcciones`); }
    for (const [k, x] of [['origen', origen], ['destino', destino]]) {
      if (uno && k === 'destino') continue;
      if (!x || (x.nivel !== 'segura' && !dan)) falta.push(k);
      if (x && x.nivel !== 'segura' && !dan) notas.push(`${k === 'origen' ? 'Origen' : 'Destino'}: ${x.porque}`);
    }

    const demora = A2.demoraPrometida(p), peajes = A2.formatoPeajes(d.peaje), c = A2.campos(p), modelo = [c.vehicle_make, c.vehicle_model].filter(Boolean).join(' ');
    if (!demora) falta.push('demora');
    if (!peajes) falta.push('peajes');
    if (!c.vehicle_plate || !modelo) falta.push('vehiculo');

    const direccion = (k, x, sit) => ({ [k]: x ? x.texto : sit.texto || SIN_DATO, [k + '_formatted_address']: x ? x.texto : '', [k + '_place_id']: x ? x.id : '', [k + '_lat']: x ? x.lat : '', [k + '_lng']: x ? x.lng : '' });
    const payload = {
      company_id: p.company_id, billing_base_id: base, primary_concept_id: tipo.concept_id, category_id: tipo.concept_id, service_order_number: p.order_number, scheduled_for: cuando,
      priority: 'normal', logistics_type: 'own', is_holiday: false, items: [], item_codes: {}, granted_delay_minutes: demora || 0,
      customer_name: c.customer_name || '', customer_phone: String(c.customer_phone || '').slice(0, 15), customer_document: '', vehicle_plate: c.vehicle_plate || '', vehicle_make_model: modelo, operator_notes: c.operator_notes || '',
      ...direccion('origin', origen, desde), ...direccion('destination', destino, uno ? desde : hasta),
      estimated_distance_km: km, estimated_asphalt_km: km, estimated_gravel_km: 0, toll_estimate: 0,
      commercial_addons: { toll_coverage_mode: peajes || null, tolls: [], excess_charges: [], customer_payment: { primary: null, secondary: null, secondary_amount: null } }
    };
    if (km > 0) Object.assign(payload, { route_distance_meters: Math.round(ruta.distanceMeters), route_duration_seconds: Math.round(Number(ruta.durationSeconds) || 0), route_toll_estimate: Number(ruta.toll && ruta.toll.amount) || 0, route_toll_currency: (ruta.toll && ruta.toll.currencyCode) || '', route_provider: ruta.provider || 'google_routes', route_calculated_at: new Date().toISOString(), route_legs: ruta.legs || [] });
    return { payload, falta, notas };
  }

  /* ── Qué pedidos entran ── */

  /* Todos los nuevos que ya son un servicio nuestro. Al que le falta su hoja se lo espera: la extensión la trae sola. */
  function apto(p, ahora) {
    const d = p.data || {}, visto = Date.parse(p.first_seen_at), fallo = A.fallos[p.order_id];
    if (!A.prendida || !(visto >= A.desde) || p.gone || !p.company_id || p.loaded_in || P().oferta(p) || P().E.tomados[p.order_id] || P().E.abierto === p.order_id) return false;
    if (fallo && ahora < fallo.hasta) return false;
    if (!d.completo && /^(SOS|CARDINAL|IKE)$/.test(p.portal) && ahora - visto < ESPERA_DATOS) return false;
    return !!(d.origen || d.origen_localidad); // sólo con el número no hay servicio para armar
  }

  /* Un corte se reintenta al minuto; si sigue, cada vez más espaciado hasta una hora. El pedido queda en Entrantes con el motivo. */
  function anotar(p, motivo, mapa) {
    const antes = A.fallos[p.order_id] || { n: 0, mapa: 0 }, n = antes.n + 1;
    A.fallos[p.order_id] = { n, mapa: antes.mapa + (mapa ? 1 : 0), motivo, hasta: Date.now() + (n < INTENTOS ? 1 : Math.min(60, 10 * 2 ** (n - INTENTOS))) * MIN };
  }
  async function cargarUno(p) {
    const toma = await P().tomar(p.order_id, true);
    if (!toma.ok) return false;
    A.ahora = p.order_id;
    if (O().renderServices) O().renderServices();
    try {
      const { payload, falta, notas } = await armar(p, ((A.fallos[p.order_id] || {}).mapa || 0) >= INTENTOS - 1);
      const { data, error } = await _db.rpc('create_service_from_inbound_v1', { p_order_id: p.order_id, p_token: P().VENTANA, p_payload: payload, p_pending: falta, p_notes: notas });
      if (error && !/PRESTACION_DUPLICADA/.test(error.message || '')) throw new Error(error.message || 'No se pudo guardar');
      if (data && data.motivo === 'apagada') A.prendida = false;
      if (data && data.ok) { delete A.fallos[p.order_id]; return true; }
      anotar(p, ''); // ya estaba cargado, descartado o lo tomó otra computadora: no hay nada que explicar
      return false;
    } catch (e) {
      anotar(p, String(e.message || 'No se pudo guardar').replace(/\.$/, ''), e.mapa);
      return false;
    } finally {
      A.ahora = '';
      await P().tomar(p.order_id, false);
    }
  }
  async function procesar() {
    if (A.corriendo || !A.activo || !A.prendida || !O() || !O().canManage()) return 0;
    A.corriendo = true;
    let hechos = [];
    try {
      for (const p of P().lista().filter(x => apto(x, Date.now()))) if (A.prendida && await cargarUno(p)) hechos.push(p);
    } finally { A.corriendo = false; }
    if (hechos.length) {
      O().notify(hechos.length === 1 ? `Se cargó solo el servicio ${hechos[0].order_number} de ${P().nombrePortal(hechos[0].portal)}` : `Se cargaron solos ${hechos.length} servicios`, 'success');
      if (document.getElementById('os-table-body') && global.cargarServiciosOperador) await global.cargarServiciosOperador();
      await P().cargar();
    } else if (O().renderServices) O().renderServices();
    return hechos.length;
  }

  async function leer() {
    if (!A.activo) return;
    const { data, error } = await _db.rpc('list_auto_loaded_services_v1');
    if (sinFuncion(error)) { A.activo = false; return; } // todavía sin la migración: no aparece nada
    if (error || !data) return;
    A.prendida = !!data.enabled; A.desde = Date.parse(data.enabled_at) || Infinity; A.servicios = data.services || {};
  }

  /* ── Lo que se muestra ── */

  const de = id => A.servicios[String(id)] || null;
  const falta = id => (de(id) || {}).pending || [];
  const notasDe = id => (de(id) || {}).notes || [];
  const textoFalta = id => enumerar(falta(id).map(k => NOMBRES[k] || k));
  /* Entra solo: es nuevo, está completo de nuestro lado y no tropezó. Mientras tanto la mesa muestra «Cargando». */
  function entraSolo(p) {
    const f = A.fallos[p.order_id];
    return A.activo && A.prendida && Date.parse(p.first_seen_at) >= A.desde && !p.gone && !!p.company_id && !p.loaded_in && !P().oferta(p) && !(f && f.motivo);
  }
  /* Qué decir en la fila de un pedido que todavía no entró. */
  function estado(p) {
    if (A.ahora === p.order_id) return { key: 'tomado', label: 'Cargando solo', nota: 'Validando direcciones y km' };
    const f = A.fallos[p.order_id];
    return f && f.motivo && A.prendida ? { key: 'listo', label: 'Listo para cargar', nota: `No se cargó solo: ${f.motivo}` } : null;
  }
  /* El ajuste vive en Configuración · Servicios. Sólo Administración lo cambia; se guarda al confirmar. */
  const fecha = ms => new Date(ms).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' });
  function ajuste() {
    if (!A.activo) return '';
    const admin = !!O() && O().role() === 'administracion', desde = A.prendida && Number.isFinite(A.desde) ? ` desde el ${fecha(A.desde)}` : '';
    return `<div class="smc-row"><span><b>${A.prendida ? 'Prendida' : 'Apagada'}${desde}</b><small>${A.prendida ? 'Los pedidos nuevos entran solos como «Sin asignar».' : 'Cada pedido espera en Entrantes como «Sin cargar» a que alguien lo toque.'}</small></span><button type="button" class="sv-auto-boton" role="switch" aria-checked="${A.prendida}" aria-label="Carga automática" data-sv-auto ${admin ? '' : 'disabled'}><i aria-hidden="true"></i></button></div>`;
  }
  const pintarAjuste = () => { const c = global.AuxiliosServiceModuleConfiguration; if (c && c.state.tab === 'auto') c.render(); };
  async function cambiar() {
    const pedir = global.OperatorServiceLifecycleV2 && global.OperatorServiceLifecycleV2.confirmAction, prender = !A.prendida;
    if (!pedir) return O().notify('No se pudo abrir la confirmación.', 'error');
    const si = await pedir(prender
      ? { title: 'Prender la carga automática', subtitle: 'Pedidos de los portales', message: 'Desde ahora, cada pedido nuevo se guarda solo como servicio «Sin asignar». Los que tengan datos sin validar entran igual, marcados para completar. Los que ya están en la lista se siguen cargando a mano.', confirmLabel: 'Prender' }
      : { title: 'Apagar la carga automática', subtitle: 'Pedidos de los portales', message: 'Los pedidos nuevos vuelven a esperar en Entrantes. Los servicios ya cargados no cambian.', confirmLabel: 'Apagar' });
    if (!si) return;
    const { error } = await _db.rpc('set_inbound_auto_load_v1', { p_enabled: prender });
    if (error) return O().notify(error.message || 'No se pudo cambiar', 'error');
    await leer(); pintarAjuste();
    if (O().renderServices) O().renderServices();
    O().notify(prender ? 'Carga automática prendida' : 'Carga automática apagada', 'success');
  }
  /* todo: la persona dice que está bien como está. Si no, sólo guardó el formulario. */
  async function revisado(id, todo) {
    if (!de(id)) return;
    const { error } = await _db.rpc('review_auto_loaded_service_v1', { p_service_id: id, p_all: !!todo });
    if (error) return todo ? O().notify('No se pudo guardar la revisión.', 'error') : undefined;
    await leer();
    if (O().renderServices) O().renderServices();
  }
  function iniciar() {
    document.addEventListener('click', ev => { if (ev.target.closest && ev.target.closest('[data-sv-auto]')) cambiar(); });
  }

  const api = { A, nuevoMapa, armar, apto, procesar, leer, de, falta, notasDe, textoFalta, entraSolo, estado, ajuste, pintarAjuste, cambiar, revisado, SIN_DATO };
  global.AuxCargaAutomatica = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
