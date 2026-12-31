/* Servicios activos · qué se ve en la mesa del operador: cinco pestañas por intención, orden por prioridad
   operativa y una tabla que entra sin desplazarse de costado desde 1280 px. Qué columnas van, en qué orden y si es
   compacta o amplia lo elige cada usuario (servicios-columnas-v1.js).
   Servicios y pedidos de los portales comparten tabla. Los datos y las reglas de negocio vienen de
   operator-services.js y pedidos-entrantes-v1.js; acá sólo se decide qué mostrar y en qué orden. */
(function (global) {
  'use strict';
  const O = () => global.OperatorServices;
  const P = () => global.AuxPedidosEntrantes;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = n => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  const titulo = v => global.AuxTexto.toTitleCase(v);
  /* Lo que quedó sin validar en un servicio que se cargó solo (carga-automatica-v1.js). */
  const C = () => global.AuxCargaAutomatica;
  const falta = s => (C() ? C().falta(s.service_id) : []);
  const clave = s => O().normalizedStatus(s.status);
  const tercerizado = s => s.logistics_type === 'third_party';

  /* ── Pestañas ── */

  const PESTANAS = [['all', 'Todos'], ['demorados', 'Demorados'], ['en_curso', 'En curso'], ['inbound', 'Entrantes'], ['por_revisar', 'Por revisar']];
  const NOMBRES = Object.fromEntries(PESTANAS);
  const esPestana = k => k in NOMBRES;

  /* Lo que espera una decisión de cierre: remito firmado, activado sin decidir, documento observado. */
  function porRevisar(s) {
    return O().isDriverActivated(s) || O().pendingRemitoReview(s)
      || ['observed', 'exception_requested', 'exception_rejected'].includes(s.document_status)
      || ['correction_required', 'rejected'].includes(s.administrative_review_status);
  }
  /* Le falta quién lo haga: chofer, móvil o, si se terceriza, el tercerizado. */
  function sinEquipo(s) {
    if (tercerizado(s)) return !s.outsourced_provider_id && !s.outsourced_provider_name && !s._outsourcedNameUnavailable && clave(s) === 'pending';
    return !O().serviceDriverId(s) || !O().serviceTruckId(s);
  }
  const atrasado = s => (O().serviceAlert(s) || {}).kind === 'late';
  function enPestana(s, k) {
    if (k === 'all') return true;
    if (k === 'por_revisar') return porRevisar(s);
    if (porRevisar(s)) return false;
    if (k === 'demorados') return demorado(relojDe(s), totalDe(s));
    return k === 'en_curso' && (clave(s) !== 'pending' || !sinEquipo(s));
  }
  /* Pedido del portal que ya no puede esperar: demora vencida, o el móvil llegó y sigue sin cargar. */
  const enMarcha = p => !p.gone && !P().oferta(p) && !P().E.tomados[p.order_id];
  const pedidoUrgente = p => enMarcha(p) && P().reloj(p, P().E.ahora).nivel === 'danger';
  const pedidosDe = (pedidos, k) => (k === 'all' || k === 'inbound' ? pedidos : k === 'demorados' ? pedidos.filter(p => demorado(relojPedido(p), totalPedido(p))) : []);

  function contar(servicios, pedidos) {
    return PESTANAS.map(([key, label]) => ({ key, label, n: servicios.filter(s => key !== 'inbound' && enPestana(s, key)).length + pedidosDe(pedidos, key).length }));
  }
  function pestanas(servicios, pedidos, activa) {
    return contar(servicios, pedidos).map(({ key, label, n }) => `<button type="button" data-os-tab="${key}" class="${activa === key ? 'active' : ''}${n && key === 'demorados' ? ' warning' : ''}"${activa === key ? ' aria-current="true"' : ''} onclick="filtrarEstadoServicios('${key}')"><span>${label}</span><b>${n}</b></button>`).join('');
  }

  /* ── Vencimiento ── */

  const MIN = 60000, POR_VENCER = 15, RECIEN = 5; // minutos antes y después del vencimiento que van en amarillo
  /* Hasta cuándo hay para llegar, en milisegundos. NaN = no se sabe. Manda la hora prometida que informa el portal, también si el servicio
     se cargó a mano con otra hora u otra demora. Si el portal no la dio: la hora en que lo asignaron más la demora otorgada. */
  const promesa = s => (P() && P().promesaDe ? P().promesaDe(s) : null);
  const venceEn = s => (promesa(s) || {}).vence || venceCargado(s);
  function venceCargado(s) {
    const demora = O().num(s.granted_delay_minutes);
    return Date.parse(s.estimated_arrival_at) || (demora > 0 ? Date.parse(s.scheduled_for) + demora * MIN : NaN);
  }
  /* Sólo mientras el reloj corre: sin arribar y sin nada para revisar. */
  const relojDe = s => (['pending', 'assigned'].includes(clave(s)) && !porRevisar(s) ? venceEn(s) : NaN);
  const vencePedido = p => Date.parse((p.data || {}).prometida);
  const relojPedido = p => (enMarcha(p) && P().enPortal(p.data || {}, p.portal) !== 'llegada' ? vencePedido(p) : NaN);
  /* Demora otorgada, en minutos: contra ella se mide cuánto se pasó. NaN = no se sabe. */
  const totalDe = s => { const p = promesa(s); return p && p.vence > p.desde ? (p.vence - p.desde) / MIN : totalCargado(s); };
  const totalCargado = s => O().num(s.granted_delay_minutes) || (Date.parse(s.estimated_arrival_at) - Date.parse(s.scheduled_for)) / MIN;
  const totalPedido = p => (vencePedido(p) - Date.parse(p.derived_at || p.first_seen_at)) / MIN;
  const tramo = m => (m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h${m % 60 && m < 600 ? ` ${m % 60} min` : ''}` : `${Math.floor(m / 1440)} días`);
  /* Lo que falta, o cuánto se pasó. Se cuenta en minutos enteros: «0 min» es el último minuto.
     info = con tiempo; warn = por vencer o recién vencido; danger = vencido; grave = se pasó más de la mitad de la demora otorgada. */
  function restante(t, total) {
    const m = Math.floor((t - Date.now()) / MIN), pasado = Math.max(1, Math.floor((Date.now() - t) / MIN));
    if (m >= 0) return { nivel: m <= POR_VENCER ? 'warn' : 'info', texto: tramo(m), pie: 'Vence ' };
    return { nivel: pasado <= RECIEN ? 'warn' : total > 0 && pasado > total / 2 ? 'grave' : 'danger', texto: `-${tramo(pasado)}`, pie: 'Venció ' };
  }
  const demorado = (t, total) => Number.isFinite(t) && restante(t, total).nivel !== 'info';

  /* ── Orden por prioridad ── */

  const PASO = 1e13; // más grande que cualquier fecha en milisegundos: primero manda el grupo, después la antigüedad
  const cuando = v => { const t = Date.parse(v); return Number.isFinite(t) ? t : PASO - 1; };
  function prioridad(s) {
    const g = porRevisar(s) ? 6 : O().isProgrammedService(s) ? 7 : sinEquipo(s) ? 1 : atrasado(s) || falta(s).length ? 2 : clave(s) === 'at_origin' ? 4 : 5;
    return g * PASO + (g === 4 ? cuando(s.arrived_at || s.scheduled_for) : venceEn(s) || cuando(s.scheduled_for));
  }
  function prioridadPedido(p) {
    return (P().enSubasta(p) && !p.gone ? 0 : !enMarcha(p) ? 8 : pedidoUrgente(p) ? 0 : 3) * PASO + (vencePedido(p) || cuando(p.derived_at || p.first_seen_at));
  }
  /* Por defecto se mezclan por prioridad; si se ordena por una columna, los pedidos van primero. */
  function mezclar(servicios, pedidos, porPrioridad, porVence) {
    const s = servicios.map(x => ({ servicio: x })), p = pedidos.map(x => ({ pedido: x, orden: prioridadPedido(x) })).sort((a, b) => a.orden - b.orden);
    // Por vencimiento también se mezclan: el que vence antes va primero, sea pedido o servicio. Los que no tienen reloj, al final.
    if (porVence) { const signo = porVence === 'desc' ? -1 : 1, t = x => (x.pedido ? relojPedido(x.pedido) : relojDe(x.servicio)); return [...p, ...s].map((x, i) => ({ x, i, t: t(x) })).sort((a, b) => (Number.isFinite(b.t) - Number.isFinite(a.t)) || (Number.isFinite(a.t) ? signo * (a.t - b.t) : 0) || a.i - b.i).map(e => e.x); }
    if (!porPrioridad) return [...p, ...s];
    return [...p, ...s.map(x => ({ ...x, orden: prioridad(x.servicio) }))].sort((a, b) => a.orden - b.orden);
  }

  /* ── Tabla ── */

  /* Columnas elegidas por el usuario. En el celular cada fila es una tarjeta: siempre compacta. */
  const K = () => global.AuxServiciosColumnas;
  const celular = global.matchMedia ? global.matchMedia('(max-width: 720px)') : { matches: false };
  let memo = {};
  function columnas() {
    const cfg = K().config(), amplia = cfg.density === 'wide' && !celular.matches;
    if (memo.cfg !== cfg || memo.amplia !== amplia) memo = { cfg, amplia, lista: K().columnas(cfg, amplia).map(c => ({ ...c, clase: `col-${c.k}${amplia ? ` de-${c.id}` : ''}` })) };
    return memo.lista;
  }
  const claseTabla = () => { columnas(); return memo.amplia ? 'sv-table is-amplia' : 'sv-table'; };
  const conTirador = (th, c, ultima) => (global.AuxServiciosAnchos ? global.AuxServiciosAnchos.conTirador(th, c, ultima) : th);
  const encabezado = orden => columnas().map((c, i, l) => conTirador(c.campo && orden ? orden.th(c.campo, c.label, { className: c.clase }) : `<th class="${c.clase}">${c.label}</th>`, c, i === l.length - 1)).join('');
  const camposOrden = () => ['priority', ...new Set(columnas().map(c => c.campo).filter(Boolean))];

  const NADA = '<div class="sv-celda"><span class="sv-nada">—</span></div>';
  const linea = (texto, clase, extra) => (texto ? `<span class="sv-l ${clase || ''}" title="${esc(extra || texto)}">${esc(texto)}</span>` : '');
  const junto = (...v) => v.filter(Boolean).join(' · ');

  function lugar(tipo, { calle, localidad, provincia, completa }, revisar, sola) {
    const elige = K().config().location_detail, si = (k, v) => (elige[k] ? titulo(v) : ''), todo = junto(titulo(calle), titulo(localidad)), nombre = tipo === 'origen' ? 'Origen' : 'Destino';
    let c = si('address', calle), l = [si('locality', localidad), si('province', provincia)].filter(Boolean).join(', ');
    if (!c && !l) { c = todo; } // lo elegido no está cargado: se ve lo que haya
    const texto = junto(c, l) || `${nombre} sin informar`, title = esc(`${revisar ? 'Sin validar en el mapa. ' : ''}${nombre}: ${titulo(completa) || todo || 'sin informar'}`);
    if (sola) return `<div class="sv-celda${revisar ? ' is-revisar-dato' : ''}" title="${title}"><b class="sv-l${c || l ? '' : ' sv-nada'}">${esc(c || l || 'Sin informar')}</b>${c && l ? `<span class="sv-l is-2">${esc(l)}</span>` : ''}</div>`;
    return `<span class="sv-lugar is-${tipo}${revisar ? ' is-revisar-dato' : ''}" title="${title}"><i aria-hidden="true"></i>${c && l ? `<span class="sv-calle">${esc(c)}</span><span class="sv-localidad">${esc(l)}</span>` : `<span class="sv-calle${c || l ? '' : ' sv-nada'}">${esc(texto)}</span>`}</span>`;
  }
  /* Origen arriba, destino abajo y los km en el tercer renglón. En ámbar si falta validarlos. */
  const kmTexto = (km, duda) => (km > 0 || duda ? `<span class="sv-km${duda ? ' is-revisar-dato' : ''}"${duda ? ' title="Falta validar los km"' : ''}>${km > 0 ? km.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' km' : 'Sin km'}</span>` : '');
  function recorrido({ ve, sola }, desde, hasta, km) {
    if (sola) return ve.km ? (km ? `<div class="sv-celda">${km}</div>` : NADA) : ve.origin ? desde : hasta;
    return `<div class="sv-celda sv-ruta">${ve.origin ? desde : ''}${ve.destination ? hasta : ''}${ve.km ? km : ''}</div>`;
  }
  /* UML y mecánica ligera: se repara donde está, no hay a dónde llevarlo. */
  const sinTraslado = sola => { const h = '<span class="sv-l is-2" title="Se repara donde está el vehículo: no hay traslado">Sin traslado</span>'; return sola ? `<div class="sv-celda">${h}</div>` : h; };
  /* La prestadora y, debajo, la base. En ámbar si la base falta validar. */
  function celdaPrestadora({ ve }, empresa, base, duda) {
    return `<div class="sv-celda">${ve.provider ? `<b class="sv-l${empresa ? '' : ' sv-nada'}" title="${esc(empresa || 'Sin prestadora')}">${esc(empresa || 'Sin prestadora')}</b>` : ''}${ve.base && !ve.provider && !base && !duda ? '<span class="sv-nada">—</span>' : ''}${ve.base && (base || duda) ? `<span class="sv-l is-2${duda ? ' is-revisar-dato' : ''}" title="${esc(duda ? (base ? `Base ${base}, sugerida: confirmala` : 'Falta la base') : 'Base ' + base)}">${esc(base || 'Sin base')}</span>` : ''}</div>`;
  }
  const momento = v => (O().fmtDay(v) === O().fmtDay(new Date().toISOString()) ? O().fmtTime(v) : `${O().fmtDay(v).slice(0, 5)} ${O().fmtTime(v)}`);
  /* La fecha arriba y la hora abajo. */
  function celdaFecha(v) {
    if (!Number.isFinite(Date.parse(v))) return NADA;
    const dia = O().fmtDay(v), hora = O().fmtTime(v);
    return `<div class="sv-celda sv-fecha" title="${esc(`${dia} ${hora}`)}"><b class="sv-l">${esc(dia.slice(0, 5))}</b><span class="sv-l is-2">${esc(hora)}</span></div>`;
  }
  // Cerca de ahora alcanza con la hora, aunque haya pasado la medianoche.
  const deHoy = t => { const iso = new Date(t).toISOString(); return Math.abs(t - Date.now()) < 12 * 60 * MIN ? O().fmtTime(iso) : momento(iso); };
  /* Cuenta regresiva; la hora exacta va debajo sólo en amarillo y, en el resto, al pasar el mouse. Cuando el móvil llegó, el reloj se detiene y queda a qué hora llegó. */
  function celdaVence(t, llego, total, segun = '') {
    if (llego) return `<div class="sv-celda sv-vence"><span class="sv-l is-2">${esc('Llegó ' + llego)}</span>${t ? `<span class="sv-l is-3">${esc('Vencía ' + deHoy(t))}</span>` : ''}</div>`;
    if (!Number.isFinite(t)) return '<div class="sv-celda"><span class="sv-nada" title="No tiene demora cargada: no se sabe cuándo vence">Sin definir</span></div>';
    const x = restante(t, total), dia = deHoy(t), hora = (dia.includes(' ') ? '' : x.pie) + dia; // con la fecha delante ya se entiende
    return `<div class="sv-celda sv-vence is-${x.nivel}" title="${esc(hora + segun)}"><b class="sv-l">${esc(x.texto)}</b>${x.nivel === 'warn' ? `<span class="sv-l is-2">${esc(hora)}</span>` : ''}</div>`;
  }
  /* Marca y modelo arriba, tipo de servicio abajo. El tipo va en ámbar si falta confirmarlo. */
  function vehiculo({ ve }, v, tipo, { duda = false, porque = '', pide = '' } = {}) {
    const auto = titulo(v), abajo = [tipo || 'Sin tipo', pide && 'pide ' + pide].filter(Boolean).join(', ');
    return `<div class="sv-celda">${ve.vehicle ? `<b class="sv-l${auto ? '' : ' sv-nada'}" title="${esc(auto || 'Sin marca ni modelo')}">${esc(auto || 'Sin informar')}</b>` : ''}${ve.type ? `<span class="sv-l is-2${duda ? ' is-revisar-dato' : ''}" title="${esc(porque || (duda ? `${abajo}, sugerido: confirmalo` : abajo))}">${esc(abajo)}</span>` : ''}</div>`;
  }
  /* Quién es: el nombre y, debajo, la patente. */
  function cliente(nombre, patente) {
    const p = String(patente || '').trim().toUpperCase(), n = titulo(nombre);
    return `<div class="sv-celda"><b class="sv-l${n ? '' : ' sv-nada'}" title="${esc(n || 'El nombre no está cargado')}">${esc(n || 'Sin nombre')}</b>${linea(p && p !== 'SIN PATENTE' ? p : 'Sin patente', 'is-2')}</div>`;
  }
  const tiempo = (nivel, icono, texto, title) => (texto ? `<small class="os-alert-time is-${nivel}" title="${esc(title || texto)}">${ico(icono)}<span>${esc(texto)}</span></small>` : '');
  const fila = (atributo, clases, celdas) => `<tr ${atributo} class="${clases.filter(Boolean).join(' ')}" tabindex="0">${columnas().map(c => `<td class="${c.clase}" data-label="${c.label}">${celdas[c.k](c)}</td>`).join('')}</tr>`;

  /* El remito completo (cliente, encuesta, fotos y firma) no lo abre el operador desde la tabla: finaliza desde Estado. */
  const abreRemito = () => O().role?.() !== 'operador';
  function estadoDe(s) {
    const o = O(), activado = o.isDriverActivated(s) && !['completed', 'cancelled'].includes(s.status);
    if (activado) return { tono: 'amber', texto: 'Activado', pie: tiempo('warn', 'triangle-alert', 'Falta decidir el cierre', s.cancellation_reason_detail || s.cancellation_reason || '') };
    const solo = C() && C().de(s.service_id);
    // No se anula solo: el portal también saca de la lista lo que ya cerró.
    if (solo && solo.gone) return { tono: 'amber', texto: 'Sin asignar', pie: tiempo('warn', 'triangle-alert', `Ya no está en ${P().nombrePortal(solo.portal)}`, `Ya no figura en ${P().nombrePortal(solo.portal)}: puede estar anulado. Verificalo antes de mandar un móvil.`) };
    if (o.isProgrammedService(s)) return { tono: 'programmed', texto: 'Programado', pie: tiempo('info', 'calendar-clock', o.programmedWhen(s)) };
    const meta = o.statusMeta[clave(s)] || o.statusMeta.pending;
    if (porRevisar(s)) {
      const texto = o.pendingRemitoReview(s) && s.document_status !== 'observed' ? 'Remito firmado' : 'Documento observado', ayuda = texto === 'Remito firmado' ? 'El chofer ya hizo firmar el remito. Tocá para verlo y controlar los cargos antes de finalizar' : 'Documento observado: abrir el remito firmado';
      // Para Administración el aviso es el botón que abre el remito; para el operador es sólo texto.
      return { tono: meta.tone, texto: meta.label, pie: o.hasSignedRemito(s) && !abreRemito() ? tiempo('warn', 'file-check', texto, texto === 'Remito firmado' ? 'El chofer ya hizo firmar el remito. Para cerrarlo, tocá Estado y elegí Finalizar' : 'El remito tiene una observación') : o.hasSignedRemito(s) ? `<button type="button" class="os-alert-time is-warn sv-ver-remito" data-sv="remito" title="${esc(ayuda)}">${ico('file-check')}<span>${esc(texto)}</span></button>` : tiempo('warn', 'file-check', texto === 'Remito firmado' ? 'Remito para revisar' : texto) };
    }
    const a = o.serviceAlert(s), cola = o.queueInfo(s);
    // Lo que ya dice «Vence» no se repite en Estado.
    if (a && a.text !== 'Arribado' && !(a.kind !== 'arrived' && Number.isFinite(venceEn(s)))) return { tono: meta.tone, texto: meta.label, pie: tiempo(a.level, a.kind === 'arrived' ? 'clock' : 'triangle-alert', a.kind === 'late' ? a.text.replace(/^Atrasado (.*)$/, '-$1') : a.text.replace(/^Arribó hace/, 'Hace'), a.title || a.text) };
    if (cola && !cola.started) return { tono: meta.tone, texto: meta.label, pie: tiempo('info', 'list-checks', `En cola, ${cola.pos}.º${cola.next ? ' y sigue' : ''}`) };
    return { tono: meta.tone, texto: meta.label, pie: '' };
  }
  // En la vista amplia, lo que ya dice la columna Chofer no se repite en Móvil.
  const yaEnChofer = ve => !ve.driver && K().config().column_visibility.driver;
  function asignacion({ ve }, s) {
    const o = O();
    if (tercerizado(s)) return `<div class="sv-celda">${!ve.driver ? '' : s.outsourced_provider_name ? `<b class="sv-l" title="${esc(s.outsourced_provider_name)}">${esc(titulo(s.outsourced_provider_name))}</b>` : `<b class="sv-nada">${s._outsourcedNameUnavailable ? 'Nombre no disponible' : 'Sin elegir'}</b>`}${ve.mobile ? '<span class="sv-l is-2">Tercerizado</span>' : ''}</div>`;
    const d = o.crewValue(s, 'driver'), m = o.crewValue(s, 'mobile'), movil = m.missing || /^m[oó]vil\b/i.test(m.label) ? m.label : 'Móvil ' + m.label;
    if (d.missing && m.missing) return `<div class="sv-celda">${puedeAsignar(s) && !yaEnChofer(ve) ? `<button type="button" class="sv-asignar" data-sv="asignar" aria-label="Asignar chofer y móvil al servicio ${esc(numero(s))}">${ico('plus')}Asignar</button>` : '<span class="sv-l sv-nada">Sin asignar</span>'}</div>`;
    return `<div class="sv-celda">${ve.driver ? `<b class="sv-l${d.missing ? ' sv-nada' : ''}" title="${esc(d.label)}">${esc(d.missing ? d.label : titulo(d.label))}</b>` : ''}${ve.mobile ? `<span class="sv-l is-2" title="${esc(movil)}"><span${m.missing ? ' class="is-falta"' : ''}>${esc(movil)}</span></span>` : ''}</div>`;
  }
  const numero = s => String(s.service_order_number || s.service_number || '—');
  const puedeAsignar = s => O().canTransitionState() && clave(s) === 'pending' && !O().isDriverActivated(s) && !!global.asignarServicioRapido;

  /* Por cobrar: el importe y, debajo, lo que informó el chofer. Sin nada para mirar, una raya. */
  function cobro(s) {
    const n = O().num, peajes = n(s.remito_toll_count), extras = n(s.remito_excess_count), monto = n(s.customer_amount_due), importe = monto > 0 ? O().fmtMoney(monto).replace(/,00$/, '') : '';
    const pe = peajes > 0 ? `${peajes} peaje${peajes === 1 ? '' : 's'}` : '', ex = extras > 0 ? `${extras} excedente${extras === 1 ? '' : 's'}` : '', informo = [pe, ex].filter(Boolean).join(', '), aviso = 'Informado por el chofer: ' + informo;
    if (!importe && !informo) return NADA;
    const abajo = pe && ex ? `${pe}, ${extras} exc.` : pe || ex;
    return `<div class="sv-celda sv-cobro">${importe ? `<b class="sv-l" title="${esc('A cobrar al cliente: ' + importe)}">${esc(importe)}</b>${linea(abajo, 'is-2', aviso)}` : linea(pe || ex, 'is-2', aviso) + (pe ? linea(ex, 'is-2', aviso) : '')}</div>`;
  }
  /* La pastilla sólo cambia el estado; el resto está en Acciones (los tres puntos), con lo que espera al operador primero. */
  const pendiente = s => falta(s).length > 0 && O().canManage() && !['completed', 'cancelled'].includes(s.status);
  function primeroDelMenu(s) {
    const id = esc(s.service_id), uno = (que, icono, texto, detalle) => `<button type="button" role="menuitem" class="sv-primero" data-sv-menu="${que}" data-id="${id}">${ico(icono)}<span>${texto}${detalle ? `<small>${esc(detalle)}</small>` : ''}</span></button>`;
    const h = (pendiente(s) ? uno('completar', 'pencil', 'Completar', 'Falta validar ' + C().textoFalta(s.service_id)) : '') + (O().hasSignedRemito(s) && abreRemito() ? uno('remito', 'file-check', 'Ver remito', '') : '');
    return h && h + '<hr>';
  }
  function celdaEstado(s, e) {
    const pie = e.pie || (pendiente(s) ? tiempo('warn', 'pencil', falta(s).length > 1 ? `Faltan ${falta(s).length} datos` : 'Falta ' + C().textoFalta(s.service_id), 'Falta validar ' + C().textoFalta(s.service_id)) : '');
    return `<span class="os-status-line"><span class="os-status ${e.tono}">${esc(e.texto)}</span></span>${pie ? `<div class="sv-pie">${pie}</div>` : ''}`;
  }
  /* De dónde sale la hora, y qué se cargó si no coincide. */
  function segunPortal(s) {
    const p = promesa(s), c = p ? venceCargado(s) : NaN;
    return p ? ` según ${P().nombrePortal(p.portal)}${Math.abs(c - p.vence) > 5 * MIN ? `. Por lo cargado en AuxiliOS sería ${deHoy(c)}` : ''}` : '';
  }
  function filaServicio(s) {
    const o = O(), vence = venceEn(s), llego = clave(s) === 'at_origin' && s.arrived_at, e = estadoDe(s), desde = o.locationParts(s, 'origin'), hasta = o.locationParts(s, 'destination'), limpio = v => (v === '—' || /^sin informar$/i.test(v) ? '' : v), dudas = falta(s);
    const sitio = p => ({ calle: limpio(p.address), localidad: limpio(p.locality), provincia: limpio(p.province || ''), completa: limpio(p.raw) });
    const corre = Number.isFinite(relojDe(s)), nivel = corre && restante(vence, totalDe(s)).nivel; // la barra de la fila sólo habla de la demora
    const km = o.serviceKm(s), tipo = s.concept_name || (o.concept(s.primary_concept_id) || {}).name || '', via = P() && P().viaDe && P().viaDe(s);
    const empresa = s.company_name || (o.company(s.company_id) || {}).trade_name || '';
    return fila(`data-service-id="${esc(s.service_id)}"`, [porRevisar(s) && 'is-revisar', nivel && `is-${nivel}`], {
      code: c => `<div class="sv-celda"><b class="os-service-code" title="${esc(junto(numero(s), via && P().viaTexto(via)))}">${esc(numero(s))}</b></div>`,
      when: c => celdaFecha(s.scheduled_for),
      due: c => corre || llego ? celdaVence(vence, llego && deHoy(Date.parse(llego)), totalDe(s), segunPortal(s)) : porRevisar(s) || !['pending', 'assigned'].includes(clave(s)) ? NADA : celdaVence(NaN),
      company: c => celdaPrestadora(c, empresa, titulo(s.billing_base_name), dudas.includes('base')),
      route: c => recorrido(c, lugar('origen', sitio(desde), dudas.includes('origen'), c.sola), (!limpio(hasta.raw) || hasta.raw === desde.raw) && /^uml\b/i.test(tipo) ? sinTraslado(c.sola) : lugar('destino', sitio(hasta), dudas.includes('destino'), c.sola), kmTexto(km, dudas.includes('km') || dudas.includes('recorrido'))),
      client: c => cliente(o.svcFirst(s.customer_name, s.remito_customer_name), o.svcFirst(s.vehicle_plate, s.remito_vehicle_plate)),
      vehicle: c => vehiculo(c, o.svcFirst(s.vehicle_make_model, s.remito_vehicle_make_model), tipo, { duda: dudas.includes('tipo') }),
      crew: c => asignacion(c, s),
      status: c => celdaEstado(s, e),
      pay: c => cobro(s),
      more: c => o.serviceActionsCell(s)
    });
  }

  /* En la tabla el portal ya figura en Cliente: el renglón va sin repetirlo. El texto completo queda en el título. */
  const corto = t => String(t || '').replace(/^Demora vencida hace (.+)$/, '-$1').replace(/^Arribado en \S+( \d[\d:]*)?, sin cargar$/, 'Arribó$1').replace(/^No se cargó solo: .+$/, 'No se cargó solo').replace(/^Trayendo (.+) de \S+$/, 'Trayendo $1');

  /* Quién lo tiene según el portal, con nuestros nombres. Si el portal no usa nuestra numeración (SOS) o pone un usuario suyo
     («Operaciones» en Cardinal), no se muestra eso: para AuxiliOS sigue sin asignar. */
  function equipoPedido({ ve }, p, dicho) {
    const A = P(), o = O(), d = p.data || {}, donde = A.nombrePortal(p.portal), ocupado = !!d.movil_asignado && A.enPortal(d, p.portal) !== 'libre';
    const t = ocupado && A.movilNuestro(p.portal, d.movil_asignado, o.S.trucks), chofer = t && t.active_driver_id && o.driver(t.active_driver_id);
    if (!t) return `<div class="sv-celda"><span class="sv-l sv-nada">Sin asignar</span>${ocupado && !dicho && !yaEnChofer(ve) ? linea(`Asignado en ${donde}`, 'is-2', `En ${donde} ya figura asignado. Falta elegir chofer y móvil en AuxiliOS.`) : ''}</div>`;
    const movil = 'Móvil ' + A.cifras(t.numero_interno), nota = `${movil} según ${donde}. Se confirma al cargar el pedido.`;
    if (!ve.driver || !ve.mobile) { const uno = ve.driver ? chofer && titulo(chofer.full_name) : movil; return `<div class="sv-celda">${uno ? `<b class="sv-l" title="${esc(nota)}">${esc(uno)}</b>${linea(`Según ${donde}`, 'is-2', nota)}` : '<span class="sv-l sv-nada">Sin chofer</span>'}</div>`; }
    return `<div class="sv-celda">${chofer ? `<b class="sv-l" title="${esc(nota)}">${esc(titulo(chofer.full_name))}</b>${linea(`${movil}, según ${donde}`, 'is-2', nota)}` : `<b class="sv-l" title="${esc(nota)}">${esc(movil)}</b>${linea(`Según ${donde}`, 'is-2', nota)}`}</div>`;
  }
  /* Pedido del portal: misma fila, con lo que el portal dice. */
  function filaPedido(p) {
    const A = P(), o = O(), d = p.data || {}, e = A.estado(p), fase = A.enPortal(d, p.portal), vence = vencePedido(p), corre = Number.isFinite(vence) && fase !== 'llegada', r0 = A.reloj(p, A.E.ahora), t = corre && fase === 'asignado' ? { nivel: 'info', texto: `Asignado en ${A.nombrePortal(p.portal)}` } : r0, urgente = pedidoUrgente(p), llego = p.derived_at || p.first_seen_at;
    const desde = A.sitio(d.origen, d.origen_localidad), hasta = A.sitio(d.destino, d.destino_localidad), tipo = A.tipoSegunPortal(d);
    const enLugar = tipo.nombre === 'UML', pide = d.movil ? titulo(d.movil) : '';
    const sitio = x => ({ calle: x.calle, localidad: x.localidad, completa: x.texto });
    // Un solo renglón debajo del estado: lo urgente gana; si no, lo que hay que hacer. Todo junto está en el detalle.
    const pie = e.nota && (t.nivel === 'info' || !enMarcha(p)) ? tiempo('info', 'info', corto(e.nota), junto(e.nota, enMarcha(p) && t.texto)) : tiempo(t.nivel, 'clock', corto(t.texto), junto(t.texto, e.nota));
    const cargable = o.canManage() && !A.oferta(p) && !A.E.tomados[p.order_id], solo = cargable && !!C() && C().entraSolo(p), paraCargar = cargable && enMarcha(p) && !solo;
    return fila(`data-inbound-id="${esc(p.order_id)}"`, ['pe-pedido', (paraCargar || (A.enSubasta(p) && !p.gone)) && 'is-cargar', enMarcha(p) && (corre ? 'is-' + restante(vence, totalPedido(p)).nivel : urgente && 'is-danger')], {
      code: c => `<div class="sv-celda"><b class="os-service-code" title="${esc(junto(p.order_number, A.viaTexto(p.portal)))}">${esc(p.order_number)}</b></div>`,
      when: c => celdaFecha(llego),
      // En SOS la hora prometida se corre después de llegar: ahí sólo vale la llegada.
      due: c => !enMarcha(p) ? NADA : fase === 'llegada' ? celdaVence(p.portal === 'SOS' ? 0 : vence || 0, d.llegada || 'al origen') : celdaVence(vence, '', totalPedido(p)),
      company: c => celdaPrestadora(c, A.nombrePortal(p.portal), ''),
      route: c => (desde.texto || hasta.texto ? recorrido(c, lugar('origen', sitio(desde), false, c.sola), enLugar ? sinTraslado(c.sola) : lugar('destino', sitio(hasta), false, c.sola), '') : '<span class="sv-nada">Sin datos todavía</span>'),
      client: c => cliente(d.cliente, d.patente),
      vehicle: c => vehiculo(c, d.vehiculo, tipo.nombre, { porque: tipo.porque, pide }),
      crew: c => equipoPedido(c, p, /Asignado en /.test(pie.replace(/title="[^"]*"/, ''))), // sin repetir lo que ya dice Estado
      status: c => `<span class="os-status-line">${solo ? '<span class="os-status pe-estado is-tomado" title="Se guarda solo como servicio apenas estén los datos">Cargando</span>' : cargable ? `<button type="button" class="os-status amber sv-sin-cargar" data-pe="cargar" title="Tocá para cargarlo" aria-label="Sin cargar: cargar el pedido ${esc(p.order_number)}">Sin cargar</button>` : `<span class="os-status pe-estado is-${e.key}">${esc(e.label)}</span>`}</span>${pie ? `<div class="sv-pie">${pie}</div>` : ''}`,
      pay: c => NADA,
      more: c => `${o.canManage() ? `<button type="button" class="os-more" data-pe-menu="${esc(p.order_id)}" aria-label="Más opciones, pedido ${esc(p.order_number)}" aria-haspopup="menu" aria-expanded="false">${ico('ellipsis')}</button>` : ''}`
    });
  }
  const filas = lista => lista.map(x => (x.pedido ? filaPedido(x.pedido) : filaServicio(x.servicio))).join('');

  /* Pestaña vacía: qué significa y adónde seguir. */
  function vacio(pestana, enTodos, buscando) {
    if (buscando && enTodos) return { titulo: `No está en ${NOMBRES[pestana]}`, texto: `Hay ${enTodos} ${enTodos === 1 ? 'resultado' : 'resultados'} en las otras pestañas.`, boton: 'Buscar en Todos' };
    return { demorados: { titulo: 'Nada demorado', texto: 'Ningún servicio venció ni está por vencer.' }, en_curso: { titulo: 'No hay servicios en curso', texto: 'Los asignados y arribados aparecen acá.' }, inbound: { titulo: 'No hay pedidos para cargar', texto: 'Los que lleguen de los portales aparecen acá solos.' }, por_revisar: { titulo: 'No hay remitos para revisar', texto: 'Cuando un chofer firme un remito, aparece acá.' } }[pestana] || null;
  }

  /* ── Clics de la tabla: el botón hace lo suyo, el resto de la fila abre el detalle ── */

  /* Una fila abre la ficha completa. Un pedido todavía no es un servicio: se carga, o se ve su detalle si no se puede cargar. */
  function abrirFila(tr) {
    const pedido = tr.dataset.inboundId;
    if (!pedido) return global.verServicioOperador(tr.dataset.serviceId);
    return O().canManage() ? P().abrir(pedido) : global.AuxServiciosDetalle.abrir('pedido:' + pedido);
  }
  function alTocar(ev) {
    const m = ev.target.closest('[data-sv-menu]');
    if (m) { global.cerrarMenuServicio(); return m.dataset.svMenu === 'remito' ? global.abrirRemitoFirmadoOperador(m.dataset.id) : global.editarServicioOperador(m.dataset.id); }
    const tr = ev.target.closest('#os-table-body tr[data-service-id], #os-table-body tr[data-inbound-id]');
    if (!tr || !tr.closest('.sv-table')) return;
    const id = tr.dataset.serviceId, pedido = tr.dataset.inboundId, menu = ev.target.closest('.os-more'), que = (ev.target.closest('[data-sv]') || {}).dataset;
    if (menu && pedido) { ev.stopPropagation(); return menuPedido(menu, pedido); }
    if (que && que.sv === 'asignar') return global.asignarServicioRapido(id);
    if (que && que.sv === 'remito') return global.abrirRemitoFirmadoOperador(id);
    if (ev.target.closest('button, a, [role="button"]')) return; // «Cargar» y el menú de estado los atienden sus módulos
    if (String(global.getSelection && global.getSelection() || '')) return; // está copiando un dato
    abrirFila(tr);
  }
  function menuPedido(boton, id) {
    O().showRowMenu(boton, `<button type="button" role="menuitem" data-pe-accion="ver">${ico('eye')}Ver detalle</button><hr><button type="button" role="menuitem" class="danger" data-pe-accion="descartar">${ico('trash-2')}Descartar pedido</button>`);
    document.getElementById('os-row-menu').onclick = ev => {
      const a = (ev.target.closest('[data-pe-accion]') || {}).dataset;
      if (!a) return;
      global.cerrarMenuServicio();
      if (a.peAccion === 'ver') global.AuxServiciosDetalle.abrir('pedido:' + id); else P().descartar(id);
    };
  }
  /* La cuenta regresiva avanza sola aunque no llegue nada nuevo. Sólo se redibujan las filas que cambiaron. */
  function avanzar() {
    if (document.visibilityState !== 'hidden' && document.querySelector('.sv-table .sv-vence') && O() && O().S.view === 'active') O().renderServices();
  }
  function iniciar() {
    setInterval(avanzar, 30000);
    if (celular.addEventListener) celular.addEventListener('change', () => { if (O() && O().S.view === 'active' && O().S.servicesLoaded) O().renderServices(); });
    document.addEventListener('click', alTocar);
    document.addEventListener('keydown', ev => {
      const tr = ev.key === 'Enter' && ev.target.matches && ev.target.matches('.sv-table tbody tr') && ev.target;
      if (tr) { ev.preventDefault(); abrirFila(tr); }
    });
  }

  const api = { PESTANAS, NOMBRES, esPestana, enPestana, porRevisar, sinEquipo, pedidosDe, pedidoUrgente, contar, pestanas, venceEn, relojDe, restante, prioridad, prioridadPedido, mezclar, columnas, claseTabla, encabezado, camposOrden, filas, filaServicio, filaPedido, primeroDelMenu, estadoDe, vacio };
  global.AuxServiciosVista = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
