/* AuxiliOS · Historial de cargas de combustible del chofer: el mes en grande, la lista por día y, al tocar
   una carga, su detalle con la foto del ticket. Muestra todas las cargas propias (lo limita la base), no
   sólo las de la jornada abierta. No muestra importes: el chofer tampoco los veía antes. */
(function (root) {
  'use strict';
  var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  var DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  var SUB = 'camion-sub-combustible';

  /* ── Datos (sin pantalla) ── */
  function fecha(iso) { var p = String(iso).slice(0, 10).split('-'); return new Date(+p[0], p[1] - 1, +p[2], 12); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function litros(n, dec) { return Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: dec == null ? 2 : dec }); }
  function mesDe(f) { return String(f.fuel_date).slice(0, 7); }
  function nombreMes(mes, hoy) { return MESES[+mes.slice(5, 7) - 1] + (mes.slice(0, 4) === String(hoy).slice(0, 4) ? '' : ' ' + mes.slice(0, 4)); }
  function nombreDia(f, hoy) {
    var d = fecha(f), ayer = fecha(hoy); ayer.setDate(ayer.getDate() - 1);
    if (iso(d) === hoy) return 'Hoy';
    if (iso(d) === iso(ayer)) return 'Ayer';
    return DIAS[d.getDay()] + ' ' + d.getDate();
  }
  /* La estación se escribe de muchas formas («shell km 63», «YPF S.A.»): para la lista alcanza con la marca. */
  function marca(r) {
    var t = (r.gas_station || '') + ' ' + (r.payment_app || '');
    var m = /ypf|opessa/i.test(t) ? 'YPF' : /shell/i.test(t) ? 'Shell' : /axion/i.test(t) ? 'Axion' : /puma/i.test(t) ? 'Puma' : '';
    return { nombre: m || String(r.gas_station || '').trim() || 'Combustible', clase: m.toLowerCase() };
  }
  function pago(r) {
    if (r.payment_method === 'app') return r.payment_app && r.payment_app !== 'Otra' ? r.payment_app : 'App';
    return { efectivo: 'Efectivo', transferencia: 'Transferencia', tarjeta: 'Tarjeta' }[r.payment_method] || '';
  }
  /* Las que esperan en el teléfono van en la lista, para que nadie las cargue dos veces. */
  function conPendientes(filas, ops) {
    var ya = {};
    filas.forEach(function (f) { if (f.created_at_device) ya[+new Date(f.created_at_device)] = true; });
    var espera = (ops || []).filter(function (o) { return o.tipo === 'fuel' && !ya[+new Date(o.payload.created_at_device)]; })
      .map(function (o) { return Object.assign({ fuel_id: 'p' + o.id, pendiente: o.estado === 'error' ? 'error' : 'espera' }, o.payload); });
    return espera.concat(filas);
  }
  function agrupar(filas, hoy) {
    var porMes = {}, actual = String(hoy).slice(0, 7);
    porMes[actual] = [];
    filas.filter(function (f) { return f && f.fuel_date && f.status !== 'voided'; }).forEach(function (f) { (porMes[mesDe(f)] = porMes[mesDe(f)] || []).push(f); });
    return Object.keys(porMes).sort().reverse().map(function (m) {
      var cargas = porMes[m].sort(function (a, b) {
        return a.fuel_date < b.fuel_date ? 1 : a.fuel_date > b.fuel_date ? -1 : new Date(b.created_at_device || 0) - new Date(a.created_at_device || 0);
      });
      return { mes: m, nombre: nombreMes(m, hoy), cargas: cargas, litros: cargas.reduce(function (s, f) { return s + Number(f.liters || 0); }, 0) };
    });
  }
  var datos = { agrupar: agrupar, marca: marca, pago: pago, nombreDia: nombreDia, conPendientes: conPendientes, litros: litros };
  if (typeof module !== 'undefined' && module.exports) { module.exports = datos; return; }

  /* ── Pantalla ── */
  var doc = root.document, st = { meses: null, mes: '', cache: null, sucio: false, turno: 0 }, SALIDA = 'cubic-bezier(.16,1,.3,1)';
  var trazo = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; };
  var ATRAS = trazo('<path d="M15 5l-7 7 7 7"/>'), CERRAR = trazo('<path d="M6 6l12 12M18 6L6 18"/>'), MAS = trazo('<path d="M12 5v14M5 12h14"/>');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function quieto() { return !root.matchMedia || root.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function hoy() { return typeof _fuelHoy === 'function' ? _fuelHoy() : iso(new Date()); }
  function caja() { return doc.getElementById('historial-cargas'); }
  function visible() { var s = doc.getElementById(SUB); return !!(caja() && s && s.offsetParent); }
  function conCamion() { return typeof _truckActual !== 'undefined' && !!(_truckActual && _truckActual.truck_id); }

  async function leer() {
    var id = typeof USUARIO_ACTUAL !== 'undefined' && USUARIO_ACTUAL ? USUARIO_ACTUAL.id : 'yo';
    var desde = fecha(hoy()); desde.setDate(1); desde.setMonth(desde.getMonth() - 12);
    var r = await obLecturaConCache('historial_cargas_' + id, async function () {
      var q = await _db.from('fuel_records')
        .select('fuel_id,fuel_date,liters,km_at_load,payment_method,payment_app,gas_station,ticket_path,ticket_mime,created_at_device,status')
        .eq('status', 'active').gte('fuel_date', iso(desde))
        .order('fuel_date', { ascending: false }).order('fuel_id', { ascending: false }).limit(1000);
      if (q.error) throw q.error;
      return q.data || [];
    });
    var ops = [];
    try { ops = await obPendientes(); } catch (e) { /* sin cola: se muestra lo registrado */ }
    if (!r.data && !ops.length) return null;
    st.cache = r.deCache ? r.guardadoAt || true : null;
    return conPendientes(r.data || [], ops);
  }

  function mesActual() { return st.meses.filter(function (m) { return m.mes === st.mes; })[0] || st.meses[0]; }
  function fila(f) {
    var m = marca(f), nota = f.pendiente ? (f.pendiente === 'error' ? 'No se pudo enviar' : 'Se envía con señal') : Number(f.km_at_load) > 0 ? litros(f.km_at_load, 0) + ' km' : '';
    return '<button type="button" class="hc-carga' + (f.pendiente ? ' es-' + f.pendiente : '') + '" data-carga="' + esc(f.fuel_id) + '"><span class="hc-marca ' + m.clase + '" aria-hidden="true">' + (m.clase ? m.nombre : esc(m.nombre.charAt(0).toUpperCase())) + '</span>'
      + '<span class="hc-donde"><b>' + esc(m.nombre) + '</b>' + (nota ? '<small>' + nota + '</small>' : '') + '</span><strong>' + litros(f.liters) + '<i> L</i></strong></button>';
  }
  function lista(m) {
    var h = '', dia = '';
    m.cargas.forEach(function (f) { if (f.fuel_date !== dia) { h += (dia ? '</section>' : '') + '<section><h3>' + nombreDia(f.fuel_date, hoy()) + '</h3>'; dia = f.fuel_date; } h += fila(f); });
    return h ? h + '</section>' : '<p class="hc-vacio">Todavía no cargaste combustible este mes.</p>';
  }
  function pintarMes(sentido) {
    var c = caja(), m = mesActual(), n = m.cargas.length;
    c.querySelectorAll('[data-mes]').forEach(function (b) {
      var si = b.getAttribute('data-mes') === m.mes; b.setAttribute('aria-pressed', si);
      if (si) { var t = b.parentNode; t.scrollTo({ left: b.offsetLeft - t.offsetLeft - 24, behavior: sentido && !quieto() ? 'smooth' : 'auto' }); }
    });
    c.querySelector('.hc-litros').textContent = litros(m.litros, 0);
    c.querySelector('.hc-cuantas').textContent = (n === 1 ? '1 carga' : n + ' cargas') + ' en ' + m.nombre.toLowerCase();
    c.querySelector('.hc-lista').innerHTML = lista(m);
    if (quieto()) return;
    contar(c.querySelector('.hc-litros'), m.litros);
    Array.prototype.slice.call(c.querySelectorAll('.hc-lista h3, .hc-carga'), 0, 14).forEach(function (el, i) {
      el.animate([{ opacity: 0, transform: sentido ? 'translateX(' + 36 * sentido + 'px)' : 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 28 * i, easing: SALIDA, fill: 'backwards' });
    });
  }
  function contar(el, hasta) {
    var turno = ++st.turno, t0 = 0;
    requestAnimationFrame(function paso(t) {
      if (turno !== st.turno || !el.isConnected) return;
      t0 = t0 || t; var p = Math.min(1, (t - t0) / 650);
      el.textContent = litros(p < 1 ? hasta * (1 - Math.pow(1 - p, 4)) : hasta, 0);
      if (p < 1) requestAnimationFrame(paso);
    });
  }
  function irA(mes) {
    if (mes === st.mes) return;
    var sentido = mes < st.mes ? 1 : -1; st.mes = mes; pintarMes(sentido);
  }
  function mover(paso) { var i = st.meses.indexOf(mesActual()) + paso; if (st.meses[i]) irA(st.meses[i].mes); }

  function pintar() {
    var c = caja(); if (!c) return;
    if (!st.meses.some(function (m) { return m.mes === st.mes; })) st.mes = st.meses[0].mes;
    c.querySelector('.hc-cuerpo').innerHTML = (st.cache ? '<p class="hc-aviso">Sin conexión. Es lo último guardado en el teléfono.</p>' : '')
      + '<div class="hc-meses" role="group" aria-label="Mes">' + st.meses.map(function (m) { return '<button type="button" data-mes="' + m.mes + '">' + m.nombre + '</button>'; }).join('') + '</div>'
      + '<div class="hc-total"><p><span class="hc-litros"></span><i> litros</i></p><small class="hc-cuantas"></small></div><div class="hc-lista"></div>';
    pintarMes(0);
  }
  async function recargar() {
    st.sucio = true;
    var filas = null;
    try { filas = await leer(); } catch (e) { console.error('[Historial de cargas]', e); }
    var c = caja(); if (!c) return;
    if (!filas) {
      if (!st.meses) c.querySelector('.hc-cuerpo').innerHTML = '<div class="hc-vacio" role="alert"><p>No se pudieron traer tus cargas. Revisá la señal.</p><button type="button" data-reintentar>Reintentar</button></div>';
      return;
    }
    st.meses = agrupar(filas, hoy()); pintar();
  }
  function render(body) {
    st.meses = null; st.mes = ''; st.sucio = false;
    doc.getElementById(SUB).classList.add('con-historial');
    body.innerHTML = '<div class="hc" id="historial-cargas"><header><button type="button" class="hc-redondo" data-volver aria-label="Volver">' + ATRAS + '</button><h2>Mis cargas</h2></header>'
      + '<div class="hc-cuerpo" aria-live="polite"><div class="hc-espera" role="status" aria-label="Buscando tus cargas"><i></i><i></i><i></i><i></i></div></div>'
      + (conCamion() ? '<div class="hc-pie"><button type="button" class="hc-cargar" data-cargar>' + MAS + 'Cargar combustible</button></div>' : '') + '</div>';
    var marco = doc.querySelector('.main .content'); if (marco) marco.scrollTop = 0;
    recargar().then(function () { st.sucio = false; });
  }
  function volver() {
    _volverCamionMain();
    if (st.sucio && typeof cargarScreenCamion === 'function') cargarScreenCamion(); // la tarjeta del camión también cambió
    st.sucio = false;
  }

  /* ── Detalle: los litros viajan de la lista al encabezado y la foto del ticket sube atrás. ── */
  function abrir(boton) {
    var id = boton.getAttribute('data-carga'), f = mesActual().cargas.filter(function (x) { return String(x.fuel_id) === id; })[0];
    if (!f) return;
    var d = doc.createElement('dialog'), dd = fecha(f.fuel_date), dia = nombreDia(f.fuel_date, hoy());
    var corto = dd.getDate() + ' de ' + MESES[dd.getMonth()].toLowerCase(), titulo = /Hoy|Ayer/.test(dia) ? dia + ', ' + corto : dia.split(' ')[0] + ' ' + corto;
    var dato = function (k, v) { return v ? '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>' : ''; };
    d.className = 'hc-detalle'; d.setAttribute('aria-label', 'Carga de combustible');
    d.innerHTML = '<div class="hc-hoja"><header><button type="button" class="hc-redondo" data-cerrar aria-label="Cerrar">' + CERRAR + '</button><h2>' + titulo + '</h2></header>'
      + '<p class="hc-grande"><span>' + litros(f.liters) + '<i> L</i></span></p><div class="hc-ticket">' + (f.ticket_path ? '<span class="hc-brillo" role="status" aria-label="Cargando la foto"></span>' : '<p>' + (f.pendiente ? (f.pendiente === 'error' ? 'Esta carga no se pudo enviar. Avisá a Administración.' : 'Se envía sola cuando haya señal. No la cargues de nuevo.') : 'Esta carga no tiene foto del ticket.') + '</p>') + '</div>'
      + '<dl>' + dato('Estación', String(f.gas_station || '').trim() || marca(f).nombre) + dato('Km del tablero', Number(f.km_at_load) > 0 ? litros(f.km_at_load, 0) : '') + dato('Pagaste con', pago(f)) + '</dl></div>';
    d.addEventListener('click', function (e) {
      var foto = d.querySelector('.hc-foto');
      if (e.target === d || e.target.closest('[data-cerrar]')) { if (d.classList.contains('viendo') && e.target !== d) { d.classList.remove('viendo', 'cerca'); foto.scrollTo(0, 0); } else cerrar(d, boton); }
      else if (e.target.closest('.hc-foto')) { if (!d.classList.contains('viendo')) d.classList.add('viendo'); else d.classList.toggle('cerca'); }
    });
    d.addEventListener('cancel', function (e) { e.preventDefault(); if (d.classList.contains('viendo')) d.classList.remove('viendo', 'cerca'); else cerrar(d, boton); });
    doc.body.appendChild(d);
    var desde = boton.querySelector('strong').getBoundingClientRect();
    d.showModal();
    if (!quieto()) {
      var n = d.querySelector('.hc-grande span'), a = n.getBoundingClientRect(), k = desde.height / a.height;
      n.animate([{ transform: 'translate(' + (desde.left - a.left) + 'px,' + (desde.top - a.top) + 'px) scale(' + k + ')' }, { transform: 'none' }], { duration: 520, easing: SALIDA });
      d.querySelector('.hc-hoja').animate([{ backgroundColor: 'transparent' }, {}], { duration: 260 });
      d.querySelectorAll('header, .hc-ticket, dl > div').forEach(function (el, i) { el.animate([{ opacity: 0, transform: 'translateY(34px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 70 + 45 * i, easing: SALIDA, fill: 'backwards' }); });
    }
    if (f.ticket_path) foto(d, f);
  }
  async function foto(d, f) {
    var marco = d.querySelector('.hc-ticket');
    var mal = function () { marco.innerHTML = '<p>No se pudo abrir la foto del ticket.</p>'; };
    try {
      var r = await _db.storage.from('fuel-tickets').createSignedUrl(f.ticket_path, 300);
      if (r.error || !r.data) throw r.error || new Error('sin enlace');
      if (/pdf/.test(f.ticket_mime || '')) { marco.innerHTML = '<a target="_blank" rel="noopener" href="' + esc(r.data.signedUrl) + '">Abrir el ticket</a>'; return; }
      var img = new Image(); img.alt = 'Foto del ticket'; img.onerror = mal;
      img.onload = function () {
        marco.innerHTML = '<button type="button" class="hc-foto" aria-label="Ampliar la foto del ticket"></button>'; marco.firstChild.appendChild(img);
        if (!quieto()) img.animate([{ opacity: 0, transform: 'scale(1.06)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: SALIDA });
      };
      img.src = r.data.signedUrl;
    } catch (e) { console.error('[Historial de cargas] ticket', e); mal(); }
  }
  function cerrar(d, boton) {
    var fin = function () { d.close(); d.remove(); if (boton.isConnected) boton.focus({ preventScroll: true }); };
    if (quieto() || d.dataset.cerrando) return fin();
    d.dataset.cerrando = '1';
    d.querySelector('.hc-hoja').animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(40px)', opacity: 0 }], { duration: 180, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).onfinish = fin;
  }

  doc.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('#historial-cargas button'); if (!t) return;
    if (t.hasAttribute('data-volver')) volver();
    else if (t.hasAttribute('data-cargar')) openFuelModal();
    else if (t.hasAttribute('data-reintentar')) recargar();
    else if (t.hasAttribute('data-mes')) irA(t.getAttribute('data-mes'));
    else if (t.hasAttribute('data-carga')) abrir(t);
  });
  /* Deslizar la lista hacia los costados cambia de mes. */
  var toque = null;
  doc.addEventListener('touchstart', function (e) { var c = e.target.closest && e.target.closest('.hc-total, .hc-lista'); toque = c && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  doc.addEventListener('touchend', function (e) {
    if (!toque || !st.meses || !visible()) return;
    var dx = e.changedTouches[0].clientX - toque.x, dy = e.changedTouches[0].clientY - toque.y; toque = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) mover(dx < 0 ? 1 : -1);
  }, { passive: true });
  root.addEventListener('outbox-changed', function () { if (visible() && st.meses) recargar(); });

  root.AuxHistorialCargas = Object.assign({ render: render, recargar: recargar, visible: visible }, datos);
})(typeof window !== 'undefined' ? window : globalThis);
