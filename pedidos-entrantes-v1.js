/* AuxiliOS · Pedidos entrantes (v1)
   La extensión lee los pedidos en el portal de la prestadora y se los pasa a esta página, que los guarda
   con la sesión del operador. Se ven en la misma tabla de Servicios, primeros, como un paso previo a «Sin asignar»:
   Nuevo → Listo para cargar → (servicio) Sin asignar → Asignado → Arribado → Finalizado.
   «Cargar» abre Nuevo servicio con los datos puestos. Nunca crea un servicio sola: el operador completa, elige
   base y guarda; por eso un pedido no es un servicio todavía y no cuenta en Facturación ni en el mapa.
   La fila del pedido se va cuando ya existe el servicio con ese número, que conserva la vía por la que entró. */
(function (global) {
  'use strict';

  const O = () => global.OperatorServices;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = n => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  const rol = () => (O() && O().role ? O().role() : '');
  const puedeCargar = () => ['administracion', 'operador'].includes(rol());
  const puedeVer = () => puedeCargar() || rol() === 'supervision';
  const avisar = (m, t) => typeof global.toast === 'function' ? global.toast(m, t || 'info') : undefined;
  const E = { pedidos: [], portales: [], vias: {}, ahora: 0, activo: true, leido: false, cargando: false, vistos: null };
  const VIEJA = 5 * 60000;
  /* Espera desde que la prestadora lo derivó: ámbar a los 15 min, rojo a los 30. */
  const ESPERA_AVISO = 15, ESPERA_ROJO = 30;
  const TZ = 'America/Argentina/Buenos_Aires';

  /* ── Reglas (sin pantalla, con pruebas) ─────────────────────────────── */

  const patenteTapada = p => /X{3}|\*{2}/i.test(String(p || ''));
  function sitio(calle, localidad) {
    // «LA PLATA · PC1»: la zona es un código interno de la prestadora, no va en la dirección.
    const loc = String(localidad || '').split(' · ')[0].trim();
    return { calle: String(calle || '').trim(), localidad: loc, texto: [String(calle || '').trim(), loc].filter(Boolean).join(', ') };
  }
  /* Lo que hay que completar a mano, dicho antes de abrir el formulario. */
  function faltantes(d) {
    const f = [];
    if (!d.patente && !d.vehiculo && !d.origen) return ['Abrí el servicio en el portal para traer el detalle'];
    if (!d.patente) f.push('patente'); else if (patenteTapada(d.patente)) f.push('patente completa');
    if (!d.origen) f.push('dirección de origen');
    if (!d.destino) f.push('dirección de destino');
    return f;
  }
  function observaciones(d) {
    const destino = sitio(d.destino, d.destino_localidad);
    return [
      d.diagnostico && 'Diagnóstico: ' + d.diagnostico, d.movil && 'Móvil necesario: ' + d.movil, d.color && 'Color: ' + d.color,
      !destino.calle && destino.localidad && 'Destino informado: ' + destino.localidad,
      d.peaje && 'Peaje: ' + d.peaje, d.importe && 'Importe a cobrar: ' + d.importe, d.programado && 'Programado: ' + d.programado, d.observaciones
    ].filter(Boolean).join('\n');
  }
  /* Campos del formulario. Lo que el portal no trae no se pone: nada se completa por suposición. */
  function campos(pedido) {
    const d = pedido.data || {}, v = String(d.vehiculo || '').trim().split(/\s+/).filter(Boolean), c = {};
    const poner = (k, x) => { if (x) c[k] = x; };
    poner('service_order_number', pedido.order_number);
    poner('vehicle_make', v.shift()); poner('vehicle_model', v.join(' '));
    poner('vehicle_plate', String(d.patente || '').replace(/[^0-9A-Za-z*]/g, '').toUpperCase());
    poner('customer_phone', String(d.telefono || '').replace(/\D/g, ''));
    poner('customer_name', d.cliente);
    poner('operator_notes', observaciones(d));
    return c;
  }
  /* Estado del pedido. La prestadora tiene los suyos; acá sólo importa qué tiene que hacer el operador. */
  function estado(p) {
    if (p.gone) return { key: 'fuera', label: `Fuera de ${p.portal}`, nota: 'Puede estar anulado o cerrado' };
    const falta = faltantes(p.data || {});
    if (/^Abrí/.test(falta[0] || '')) return { key: 'nuevo', label: 'Nuevo', nota: `Abrilo en ${p.portal} para traer los datos` };
    return { key: 'listo', label: 'Listo para cargar', nota: falta.length ? 'Falta ' + falta.join(', ') : '' };
  }
  function espera(p, ahora) {
    const min = Math.floor((ahora - Date.parse(p.derived_at || p.first_seen_at)) / 60000);
    if (!Number.isFinite(min) || min < 1) return { nivel: 'info', texto: 'Recién llegado' };
    return { nivel: min >= ESPERA_ROJO ? 'danger' : min >= ESPERA_AVISO ? 'warn' : 'info', texto: 'Espera ' + edad(p.derived_at || p.first_seen_at, ahora).replace('hace ', '') };
  }
  const VIAS = { MANUAL: 'Carga manual', CHOFER: 'Chofer' };
  const viaTexto = v => VIAS[v] || 'Portal ' + v;
  function edad(iso, ahora) {
    const min = Math.floor((ahora - Date.parse(iso)) / 60000);
    if (!Number.isFinite(min) || min < 1) return 'recién';
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    return h < 24 ? `hace ${h} h${min % 60 ? ' ' + (min % 60) + ' min' : ''}` : `hace ${Math.floor(h / 24)} d`;
  }
  /* Bandeja vacía ≠ no hay pedidos: si el portal dejó de leerse, se dice fuerte. */
  function alertas(portales, ahora) {
    return (portales || []).map(p => {
      if (!p.session_ok) return `Se cerró la sesión de ${p.portal}. No están entrando pedidos: volvé a iniciar sesión en su portal.`;
      if (!p.last_read_at || ahora - Date.parse(p.last_read_at) > VIEJA) return `No se está leyendo ${p.portal}${p.last_read_at ? ' (última lectura ' + edad(p.last_read_at, ahora) + ')' : ''}. Abrí su portal en Chrome para recibir los pedidos.`;
      return '';
    }).filter(Boolean);
  }

  /* ── Datos ──────────────────────────────────────────────────────────── */

  const sinFuncion = e => e && (e.code === 'PGRST202' || /schema cache|does not exist/i.test(e.message || ''));
  async function cargar() {
    if (!E.activo || E.cargando || typeof _db === 'undefined' || !puedeVer()) return;
    E.cargando = true;
    try {
      const { data, error } = await _db.rpc('list_inbound_orders_v1');
      // Todavía sin la migración: no aparece nada nuevo y no molesta.
      if (sinFuncion(error)) { E.activo = false; return; }
      if (error) return;
      E.pedidos = (data && data.orders) || []; E.portales = (data && data.portals) || []; E.vias = (data && data.sources) || {};
      E.ahora = Date.parse(data && data.now) || Date.now(); E.leido = true;
      avisarNuevos();
      if (document.getElementById('os-table-body') && O() && O().renderServices) O().renderServices(); else render();
    } finally { E.cargando = false; }
  }

  async function recibir(msg) {
    if (!E.activo || !puedeCargar() || typeof _db === 'undefined') return;
    const pedidos = Array.isArray(msg.pedidos) ? msg.pedidos.slice(0, 50) : [], portales = Array.isArray(msg.portales) ? msg.portales.slice(0, 10) : [];
    const { error } = await _db.rpc('save_inbound_orders_v1', {
      p_orders: pedidos.map(p => ({ portal: p.portal, numero: p.numero, derivado: p.derivado || null, datos: p.datos || {} })),
      p_portals: portales.map(p => ({ portal: p.portal, sesion: !!p.sesion, leido: p.leido || null, numeros: p.numeros || [] }))
    });
    if (sinFuncion(error)) { E.activo = false; return; }
    if (error) return; // sin confirmar: la extensión lo vuelve a mandar
    if (pedidos.length) global.postMessage({ canal: 'auxilios-pedidos', tipo: 'guardados', guardados: pedidos.map(p => ({ clave: p.clave, firma: p.firma })) }, location.origin);
    await cargar();
  }

  /* ── Pantalla ───────────────────────────────────────────────────────── */

  const fecha = (iso, op) => new Date(iso).toLocaleString('es-AR', Object.assign({ timeZone: TZ }, op));
  const dia = iso => fecha(iso, { day: '2-digit', month: '2-digit', year: '2-digit' });
  const hora = iso => fecha(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const llegada = p => p.derived_at || p.first_seen_at;

  function viaHtml(v) {
    const icono = v === 'MANUAL' ? 'pencil' : v === 'CHOFER' ? 'user' : 'download';
    return `<small class="pe-via" data-via="${v === 'MANUAL' || v === 'CHOFER' ? v.toLowerCase() : 'portal'}">${ico(icono)}<span><span class="pe-sr">Vía: </span>${esc(viaTexto(v))}</span></small>`;
  }
  /* Vía de un servicio ya creado. Mientras no se haya leído la base no se afirma nada. */
  const viaDe = s => (E.leido ? E.vias[String(s.service_id)] || 'MANUAL' : '');

  const lugar = (sit, tipo) => `<div class="os-route-line"><span class="os-hist-place ${tipo === 'Origen' ? 'from' : 'to'}"><i aria-hidden="true"></i><span class="os-route-text">${esc(sit.calle && sit.localidad ? sit.calle + ' · ' + sit.localidad : sit.texto || tipo + ' sin informar')}</span></span></div>`;
  const nada = '<b class="os-muted-value">—</b>';

  /* Una celda por columna de la tabla de Servicios, en vista compacta o amplia. */
  function celda(k, p) {
    const d = p.data || {}, desde = sitio(d.origen, d.origen_localidad), hasta = sitio(d.destino, d.destino_localidad), iso = llegada(p);
    if (k === 'when' || k === 'datetime') return `<b>${esc(dia(iso))}</b><small class="os-scheduled-time">${esc(hora(iso))}</small>`;
    if (k === 'company' || k === 'provider') return `<b>${esc(p.portal)}</b>`;
    if (k === 'type') return d.diagnostico ? `<small class="pe-diag"><span class="pe-sr">Diagnóstico: </span>${esc(d.diagnostico)}</small>` : nada;
    if (k === 'code') return `<b class="os-service-code">${esc(p.order_number)}</b>${viaHtml(p.portal)}`;
    if (k === 'route') return desde.texto || hasta.texto ? `<div class="os-hist-route">${lugar(desde, 'Origen')}${lugar(hasta, 'Destino')}</div>` : '<span class="os-muted-value">Sin datos todavía</span>';
    if (k === 'origin' || k === 'destination') { const s = k === 'origin' ? desde : hasta; return s.texto ? `<b>${esc(s.calle || s.localidad)}</b>${s.calle && s.localidad ? `<small class="os-location-locality">${esc(s.localidad)}</small>` : ''}` : nada; }
    if (k === 'client') return d.patente || d.vehiculo ? `<b>${esc(d.patente || 'Sin patente')}</b><small>${esc(d.vehiculo || 'Sin marca / modelo')}</small>` : nada;
    if (k === 'status') {
      const e = estado(p), t = espera(p, E.ahora);
      return `<span class="os-status pe-estado is-${e.key}">${esc(e.label)}</span>${p.gone ? '' : `<small class="os-alert-time is-${t.nivel}" data-alert="inbound">${ico('clock')}<span>${esc(t.texto)}</span></small>`}${e.nota ? `<small class="pe-nota">${esc(e.nota)}</small>` : ''}`;
    }
    if ((k === 'crew' || k === 'driver') && puedeCargar()) return `<button type="button" class="btn pe-cargar" data-pe="cargar" data-id="${esc(p.order_id)}" aria-label="Cargar el pedido ${esc(p.order_number)}">${ico('plus')}Cargar</button>`;
    if (k === 'actions') return puedeCargar() ? `<button type="button" class="pe-descartar" data-pe="descartar" data-id="${esc(p.order_id)}" aria-label="Descartar el pedido ${esc(p.order_number)}" data-ax-tip="Descartar">${ico('x')}</button>` : '';
    return nada;
  }
  /* data-inbound-id y no data-service-id: los menús de estado, el mapa y el resto sólo actúan sobre servicios. */
  function fila(p, columnas, titulo) {
    const cols = columnas.slice();
    // Si ocultaron Chofer, «Cargar» va debajo del estado: el pedido siempre se puede cargar.
    const sinLugar = !cols.includes('crew') && !cols.includes('driver');
    return `<tr class="pe-pedido is-${estado(p).key}${p.gone ? '' : espera(p, E.ahora).nivel === 'danger' ? ' os-alert-danger' : ' os-alert-warn'}" data-inbound-id="${esc(p.order_id)}">${cols.map(k => `<td class="col-${k}${k === 'actions' ? ' actions' : ''}" data-label="${esc(k === 'type' ? 'Diagnóstico' : titulo(k))}">${celda(k, p)}${k === 'status' && sinLugar && puedeCargar() ? celda('crew', p) : ''}</td>`).join('')}</tr>`;
  }
  const textoBusqueda = p => { const d = p.data || {}; return [p.order_number, p.portal, d.patente, d.vehiculo, d.cliente, d.origen, d.origen_localidad, d.destino, d.destino_localidad, d.diagnostico].filter(Boolean).join(' '); };
  const lista = () => (E.activo && puedeVer() ? E.pedidos : []);
  /* Opciones del filtro Vía: sólo las que hay. */
  function viasDisponibles(servicios) {
    if (!E.leido) return [];
    const n = {};
    lista().forEach(p => { n[p.portal] = (n[p.portal] || 0) + 1; });
    (servicios || []).forEach(s => { const v = viaDe(s); n[v] = (n[v] || 0) + 1; });
    return Object.keys(n).sort((a, b) => viaTexto(a).localeCompare(viaTexto(b))).map(v => ({ value: v, label: viaTexto(v), hint: String(n[v]) }));
  }

  /* Un pedido que entra con la app abierta se avisa una vez; los que ya estaban al abrir, no. */
  function avisarNuevos() {
    const ids = E.pedidos.filter(p => !p.gone).map(p => p.order_id), nuevos = E.vistos ? E.pedidos.filter(p => !p.gone && !E.vistos.has(p.order_id)) : [];
    E.vistos = new Set([...(E.vistos || []), ...ids]);
    if (nuevos.length) avisar(nuevos.length === 1 ? `Nuevo pedido de ${nuevos[0].portal}: ${nuevos[0].order_number}` : `${nuevos.length} pedidos nuevos`, 'info');
  }

  /* Arriba de la tabla queda sólo la alerta de que el portal dejó de leerse. */
  function render() {
    const caja = document.getElementById('os-inbound-orders');
    if (!caja) return;
    const avisos = alertas(E.portales, E.ahora), S = O() && O().S;
    caja.hidden = !E.activo || !puedeVer() || (S && S.view !== 'active') || !avisos.length;
    if (caja.hidden) return;
    const html = avisos.map(a => `<p class="pe-alerta" role="alert">${ico('wifi-off')}<span>${esc(a)}</span></p>`).join('');
    if (caja.__html !== html) { caja.innerHTML = html; caja.__html = html; }
  }

  async function abrir(id) {
    const p = E.pedidos.find(x => String(x.order_id) === String(id)), o = O();
    if (!p || !o) return;
    await o.openWizard();
    const w = o.S.wizard;
    if (!w || w.mode !== 'create' || w.error) return;
    if (p.company_id) await global.seleccionarEmpresaServicio(p.company_id);
    if (o.S.wizard !== w) return; // lo cerraron mientras cargaba
    for (const [k, v] of Object.entries(campos(p))) global.osSetServicio(k, v);
    const d = p.data || {}, desde = sitio(d.origen, d.origen_localidad), hasta = sitio(d.destino, d.destino_localidad);
    if (desde.calle) global.osSetServicio('origin', desde.texto);
    if (hasta.calle) global.osSetServicio('destination', hasta.texto);
    global.OperatorServiceWorkspaceV2?.hydrate?.();
    global.validarCodigoPrestadoraServicio?.();
    // Deja abiertas las sugerencias de Google del origen: la dirección la elige el operador, porque define los km y el precio.
    const campo = document.getElementById('osv4-origin');
    if (desde.calle && campo) { campo.focus(); campo.dispatchEvent(new Event('input', { bubbles: true })); }
  }

  async function descartar(id) {
    const p = E.pedidos.find(x => String(x.order_id) === String(id));
    if (!p) return;
    const pedir = global.OperatorServiceLifecycleV2 && global.OperatorServiceLifecycleV2.confirmAction;
    if (!pedir) return avisar('No se pudo abrir la confirmación.', 'error');
    if (!await pedir({ title: 'Descartar pedido', subtitle: `${p.portal} · ${p.order_number}`, message: 'Sale de la lista para todos. No cambia nada en el portal de la prestadora.', confirmLabel: 'Descartar', tone: 'danger' })) return;
    const { error } = await _db.rpc('discard_inbound_order_v1', { p_order_id: p.order_id, p_discard: true });
    if (error) return avisar('No se pudo descartar el pedido. Volvé a intentarlo.', 'error');
    await cargar();
  }

  function iniciar() {
    document.addEventListener('click', ev => {
      const tr = ev.target.closest && ev.target.closest('#os-table-body tr[data-inbound-id]');
      if (!tr || !puedeCargar()) return;
      const b = ev.target.closest('[data-pe]');
      (b && b.dataset.pe === 'descartar' ? descartar : abrir)(tr.dataset.inboundId).catch(e => avisar(e.message || 'No se pudo abrir el pedido.', 'error'));
    });
    const saludar = () => { if (puedeCargar() && E.activo) global.postMessage({ canal: 'auxilios-pedidos', tipo: 'listo' }, location.origin); };
    global.addEventListener('message', ev => {
      if (ev.source !== global || ev.origin !== location.origin || !ev.data || ev.data.canal !== 'auxilios-pedidos') return;
      if (ev.data.tipo === 'hola') saludar();
      if (ev.data.tipo === 'pedidos') recibir(ev.data).catch(() => {});
    });
    const vuelta = () => { if (document.visibilityState !== 'hidden') cargar().catch(() => {}); saludar(); };
    vuelta();
    setInterval(vuelta, 60000);
  }

  const api = { render, cargar, abrir, campos, faltantes, observaciones, alertas, edad, patenteTapada, estado, espera, lista, fila, textoBusqueda, viaDe, viaHtml, viaTexto, viasDisponibles };
  global.AuxPedidosEntrantes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
