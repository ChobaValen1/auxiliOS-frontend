/* Detalle lateral de la mesa de Servicios: al tocar una fila se ve todo lo que la tabla no muestra (datos del cliente
   con copiar y WhatsApp, diagnóstico y notas completas, línea de tiempo y remito). Sirve para un servicio activo y para
   un pedido de portal todavía sin cargar. El panel en sí es el del Historial (ui/history-detail-panel-v1.js). */
(function (global) {
  'use strict';
  const O = () => global.OperatorServices;
  const P = () => global.AuxPedidosEntrantes;
  const V = () => global.AuxServiciosVista;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = n => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  const titulo = v => global.AuxTexto.toTitleCase(v);
  const PEDIDO = 'pedido:';
  const esPedido = id => String(id).startsWith(PEDIDO);
  const pedido = id => P().lista().find(p => PEDIDO + p.order_id === String(id));

  const copiar = (que, valor) => (valor ? `<button type="button" class="sv-mini" data-hd="copiar" data-valor="${esc(valor)}" aria-label="Copiar ${esc(que)}">${ico('copy')}Copiar</button>` : '');
  const renglon = (label, valor, extra) => (valor ? `<div class="hd-row"><dt>${esc(label)}</dt><dd>${esc(valor)}${extra ? `<span class="sv-minis">${extra}</span>` : ''}</dd></div>` : '');
  const datos = (...r) => { const h = r.filter(Boolean).join(''); return h && `<dl class="hd-kvs">${h}</dl>`; };
  const seccion = (label, html) => (html ? `<section class="hd-sec"><h3>${esc(label)}</h3>${html}</section>` : '');
  const nota = (label, texto) => (texto && String(texto).trim() ? `<div class="hd-note"><b>${esc(label)}</b><p>${esc(String(texto).trim())}</p></div>` : '');
  const tiempos = lista => (lista.length ? `<ol class="hd-tl">${lista.map(e => `<li class="${e.tone ? 'hd-tl-' + esc(e.tone) : ''}"><time>${esc(e.time)}</time><span>${esc(e.label)}${e.note ? `<em>${esc(e.note)}</em>` : ''}</span></li>`).join('')}</ol>` : '');

  /* Un teléfono puede venir con más de un número: el botón de WhatsApp sólo aparece si se puede armar uno válido. */
  function telefono(v) {
    const crudo = String(v || '').trim();
    if (!crudo) return '';
    const wa = typeof global.telefonoWhatsApp === 'function' ? global.telefonoWhatsApp(crudo) : '', digitos = crudo.replace(/[^\d+]/g, '');
    return renglon('Teléfono', crudo, copiar('el teléfono', crudo) + (wa ? `<a class="sv-mini" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener noreferrer">${ico('message-circle')}WhatsApp</a>` : '') + (digitos ? `<a class="sv-mini" href="tel:${esc(digitos)}">${ico('phone')}Llamar</a>` : ''));
  }
  const cliente = c => datos(renglon('Nombre', titulo(c.nombre)), telefono(c.telefono), renglon('DNI / CUIT', c.documento, copiar('el documento', c.documento)));
  const auto = (patente, modelo, ...mas) => datos(renglon('Patente', String(patente || '').toUpperCase(), copiar('la patente', patente)), renglon('Vehículo', titulo(modelo)), ...mas);

  /* ── Servicio activo ── */

  /* El servicio entró solo desde un portal: qué quedó sin validar, o que ya está completo. */
  function cargadoSolo(s, gestiona) {
    const C = global.AuxCargaAutomatica, x = C && C.de(s.service_id);
    if (!x) return '';
    const falta = C.textoFalta(s.service_id), portal = P().nombrePortal(x.portal), tapada = P().patenteTapada(s.vehicle_plate);
    const texto = [`Entró desde ${portal} a las ${O().fmtTime(x.created_at)}.`, x.gone && `Ya no figura en ${portal}: verificá si lo anularon.`, falta ? `Falta validar ${falta}.` : 'No queda nada sin validar.', ...C.notasDe(s.service_id).map(n => n + '.'), tapada && `${portal} manda la patente tapada.`].filter(Boolean).join(' ');
    return seccion('Cargado solo', `<div class="hd-note"><p>${esc(texto)}</p></div>${falta && gestiona ? `<button type="button" class="hd-pill" data-hd="revisado" title="Quita la marca y deja los datos como están">${ico('check')}Está bien así</button>` : ''}`);
  }

  function deServicio(id, base) {
    const o = O(), s = o.service(id), e = V().estadoDe(s), firmado = o.hasSignedRemito(s), gestiona = o.canManage(), n = o.num;
    const plata = (label, cantidad, total) => (n(cantidad) > 0 || n(total) > 0 ? renglon(label, `${n(cantidad) || ''} ${n(total) > 0 ? '· ' + o.fmtMoney(total) : ''}`.trim().replace(/^· /, '')) : '');
    const km = o.serviceKm(s), remito = base.docs.length ? datos(...base.docs.map(([l, v]) => renglon(l, v))) : '<p class="hd-muted">Todavía no hay remito.</p>';
    const cuerpo = cargadoSolo(s, gestiona) + seccion('Cliente', cliente({ nombre: base.customer.name, telefono: base.customer.phone, documento: base.customer.document }) || '<p class="hd-muted">Sin datos del cliente.</p>')
      + seccion('Vehículo', auto(base.vehicle.plate, base.vehicle.model))
      + seccion('Diagnóstico y notas', base.notes.map(x => nota(x.label, x.text)).join('') || '<p class="hd-muted">Sin notas.</p>')
      + seccion('Recorrido', datos(renglon('Base', titulo(base.base)), renglon('Origen', titulo(base.route.origin)), renglon('Destino', titulo(base.route.destination)), renglon('Distancia', km > 0 ? `${km.toLocaleString('es-AR', { maximumFractionDigits: 1 })} km` : ''))
        + (base.coords.origin && base.coords.destination ? `<button type="button" class="hd-pill" data-hd="expand">${ico('map')}Ver recorrido</button>` : ''))
      + seccion('Asignación', datos(renglon('Chofer', titulo(base.crew.driver)), renglon('Móvil', base.crew.truck), renglon('Logística', base.crew.logistics)))
      + seccion('Línea de tiempo', tiempos(base.timeline))
      + seccion('Remito', remito + (firmado ? `<button type="button" class="hd-pill" data-hd="remito">${ico('file-text')}Abrir el remito</button>` : ''))
      + seccion('Cobros', datos(...base.payment.map(([l, v]) => renglon(l, v)), plata('Peajes', s.remito_toll_count, s.remito_toll_total), plata('Excedentes', s.remito_excess_count, s.remito_excess_total)));
    const asignar = o.canTransitionState() && o.normalizedStatus(s.status) === 'pending' && !o.isDriverActivated(s);
    return Object.assign(base, {
      number: String(s.service_order_number || s.service_number || '—'), statusLabel: e.texto, statusTone: e.tono,
      cuerpo, acciones: [{ key: 'copy', label: 'Copiar resumen' }, { key: 'full', label: gestiona ? 'Abrir y editar' : 'Abrir completo', principal: !asignar && !firmado }, asignar && { key: 'asignar', label: 'Asignar', principal: true }, firmado && { key: 'remito', label: 'Ver remito', principal: true }].filter(Boolean)
    });
  }

  /* ── Pedido de un portal ── */

  function dePedido(id) {
    const p = pedido(id);
    if (!p) return null;
    const A = P(), o = O(), d = p.data || {}, e = A.estado(p), t = A.reloj(p, A.E.ahora), f = v => (v && Number.isFinite(Date.parse(v)) ? `${o.fmtDay(v)} ${o.fmtTime(v)}` : ''), llego = p.derived_at || p.first_seen_at;
    const desde = A.sitio(d.origen, d.origen_localidad), hasta = A.sitio(d.destino, d.destino_localidad), peajes = A.textoPeajes(d.peaje);
    const linea = [{ time: f(llego), label: p.derived_at ? `Derivado por ${A.nombrePortal(p.portal)}` : `Visto en ${A.nombrePortal(p.portal)}` }];
    if (f(d.prometida)) linea.push({ time: f(d.prometida), label: 'Hora prometida al cliente', tone: Date.parse(d.prometida) < A.E.ahora ? 'warn' : '' });
    if (d.llegada) linea.push({ time: String(d.llegada), label: 'Arribo según el portal' });
    const libre = A.observaciones(Object.assign({}, d, { diagnostico: '', movil: '', peaje: '', color: '', anio: '' }));
    const cuerpo = seccion(e.nota ? 'Qué falta' : 'Tiempo', `<div class="hd-note"><p>${esc([t.texto, e.nota].filter(Boolean).join('. '))}.</p></div>`)
      + seccion('Cliente', cliente({ nombre: d.cliente, telefono: d.telefono, documento: d.documento }) || '<p class="hd-muted">El portal todavía no informó los datos del cliente.</p>')
      + seccion('Vehículo', auto(d.patente, d.vehiculo, renglon('Color', titulo(d.color)), renglon('Modelo', d.anio)))
      + seccion('Diagnóstico y notas', nota('Diagnóstico', titulo(d.diagnostico)) + nota('Pide', titulo(d.movil)) + nota('Peajes', peajes ? peajes + (d.peaje ? ` («${d.peaje}»)` : '') : d.peaje) + nota('Indicaciones', libre))
      + seccion('Recorrido', datos(renglon('Origen', titulo(desde.texto)), renglon('Destino', titulo(hasta.texto) || (A.enElLugar(d) ? 'Sin traslado: se repara donde está' : ''))))
      + seccion('En el portal', datos(renglon('Estado', titulo(d.estado)), renglon('Móvil', d.movil_asignado ? A.movilTexto(d.movil_asignado) : '')))
      + seccion('Línea de tiempo', tiempos(linea));
    const gestiona = o.canManage();
    return {
      id, provider: A.viaTexto(p.portal), type: '', number: String(p.order_number), statusLabel: e.label, statusTone: 'amber', chips: [], position: posicion(id), sinCambios: true, coords: {},
      cuerpo, acciones: [gestiona && { key: 'descartar', label: 'Descartar' }, gestiona && !A.oferta(p) && { key: 'cargar', label: 'Cargar', principal: true }].filter(Boolean)
    };
  }
  function posicion(id) {
    const ids = O().S.detailIds || [], i = ids.indexOf(String(id));
    return i < 0 ? null : { index: i + 1, total: ids.length };
  }
  function modelo(id, base) {
    if (esPedido(id)) return dePedido(id);
    const m = base(id);
    return m && O().service(id) ? Object.assign(deServicio(id, m), { position: posicion(id) }) : null;
  }

  /* Acciones propias del panel de activos. Devuelve true si ya la atendió. */
  function accion(que, id, boton) {
    const cerrar = () => global.AuxiliosHistoryDetail.close();
    if (que === 'copiar') {
      const listo = () => O().notify('Copiado', 'success');
      (global.navigator.clipboard ? global.navigator.clipboard.writeText(boton.dataset.valor) : Promise.reject()).then(listo, () => O().notify('No se pudo copiar', 'error'));
    } else if (que === 'remito') { cerrar(); global.abrirRemitoFirmadoOperador(id); }
    else if (que === 'asignar') { cerrar(); global.asignarServicioRapido(id); }
    else if (que === 'revisado') global.AuxCargaAutomatica.revisado(id, true);
    else if (que === 'cargar') { cerrar(); P().abrir(String(id).slice(PEDIDO.length)); }
    else if (que === 'descartar') P().descartar(String(id).slice(PEDIDO.length));
    else return false;
    return true;
  }

  const api = { cargadoSolo, abrir: id => global.abrirDetalleHistorial(id), modelo, dePedido, accion, esPedido, telefono };
  global.AuxServiciosDetalle = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
