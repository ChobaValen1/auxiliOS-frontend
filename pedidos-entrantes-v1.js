/* AuxiliOS · Pedidos entrantes (v1)
   La extensión lee los pedidos en el portal de la prestadora y se los pasa a esta página, que los guarda
   con la sesión del operador. La bandeja va arriba de Servicios › Activos: «Cargar» abre Nuevo servicio
   con los datos puestos. Nunca crea un servicio sola: el operador completa, elige base y guarda.
   Un pedido sale de la bandeja cuando ya existe el servicio con ese número. */
(function (global) {
  'use strict';

  const O = () => global.OperatorServices;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = n => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  const rol = () => (O() && O().role ? O().role() : '');
  const puedeCargar = () => ['administracion', 'operador'].includes(rol());
  const puedeVer = () => puedeCargar() || rol() === 'supervision';
  const avisar = (m, t) => typeof global.toast === 'function' ? global.toast(m, t || 'info') : undefined;
  const E = { pedidos: [], portales: [], ahora: 0, activo: true, cargando: false };
  const VIEJA = 5 * 60000;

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
      // Todavía sin la migración: la bandeja no aparece y no molesta.
      if (sinFuncion(error)) { E.activo = false; return; }
      if (error) return;
      E.pedidos = (data && data.orders) || []; E.portales = (data && data.portals) || [];
      E.ahora = Date.parse(data && data.now) || Date.now();
      render();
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

  function fila(p) {
    const d = p.data || {}, falta = faltantes(d), sinDetalle = falta.length === 1 && /^Abrí/.test(falta[0]);
    const desde = sitio(d.origen, d.origen_localidad), hasta = sitio(d.destino, d.destino_localidad);
    const vehiculo = [d.patente, d.vehiculo].filter(Boolean).join(' · ');
    const recorrido = desde.texto || hasta.texto ? `${esc(desde.texto || 'Sin origen')} <span class="pe-flecha" aria-label="a">→</span> ${esc(hasta.texto || 'Sin destino')}` : 'Sin detalle todavía';
    const nota = p.gone ? `<small class="pe-falta es-ido">Ya no figura en ${esc(p.portal)}: puede estar anulado o cerrado</small>`
      : falta.length ? `<small class="pe-falta">${sinDetalle ? esc(falta[0]) : 'Falta ' + esc(falta.join(', '))}</small>` : '';
    const acciones = puedeCargar() ? `<div class="pe-acciones"><button type="button" class="btn btn-primary" data-pe="cargar" data-id="${esc(p.order_id)}" aria-label="Cargar el pedido ${esc(p.order_number)}">${ico('plus')}Cargar</button><button type="button" class="pe-descartar" data-pe="descartar" data-id="${esc(p.order_id)}" aria-label="Descartar el pedido ${esc(p.order_number)}" data-ax-tip="Descartar">${ico('x')}</button></div>` : '';
    return `<li class="pe-fila" data-ido="${!!p.gone}"><div class="pe-celda"><b>${esc(p.portal)}</b><small>${esc(edad(p.derived_at || p.first_seen_at, E.ahora))}</small></div><div class="pe-celda pe-num"><b>${esc(p.order_number)}</b><small>${esc(d.diagnostico || '')}</small></div><div class="pe-celda pe-recorrido"><b>${recorrido}</b><small>${esc(vehiculo)}</small>${nota}</div>${acciones}</li>`;
  }

  function render() {
    const caja = document.getElementById('os-inbound-orders');
    if (!caja) return;
    const avisos = alertas(E.portales, E.ahora), S = O() && O().S;
    caja.hidden = !E.activo || !puedeVer() || (S && S.view !== 'active') || (!E.pedidos.length && !avisos.length);
    if (caja.hidden) return;
    const html = `${avisos.map(a => `<p class="pe-alerta" role="alert">${ico('wifi-off')}<span>${esc(a)}</span></p>`).join('')}${E.pedidos.length ? `<header class="pe-cab"><b>Pedidos entrantes</b><span class="pe-cant">${E.pedidos.length}</span><small>Llegaron del portal y todavía no están cargados.</small></header><ul class="pe-lista">${E.pedidos.map(fila).join('')}</ul>` : ''}`;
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
    if (!await pedir({ title: 'Descartar pedido', subtitle: `${p.portal} · ${p.order_number}`, message: 'Sale de la bandeja para todos. No cambia nada en el portal de la prestadora.', confirmLabel: 'Descartar', tone: 'danger' })) return;
    const { error } = await _db.rpc('discard_inbound_order_v1', { p_order_id: p.order_id, p_discard: true });
    if (error) return avisar('No se pudo descartar el pedido. Volvé a intentarlo.', 'error');
    await cargar();
  }

  function iniciar() {
    document.addEventListener('click', ev => {
      const b = ev.target.closest && ev.target.closest('#os-inbound-orders [data-pe]');
      if (b) (b.dataset.pe === 'cargar' ? abrir : descartar)(b.dataset.id).catch(e => avisar(e.message || 'No se pudo abrir el pedido.', 'error'));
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

  const api = { render, cargar, abrir, campos, faltantes, observaciones, alertas, edad, patenteTapada };
  global.AuxPedidosEntrantes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
