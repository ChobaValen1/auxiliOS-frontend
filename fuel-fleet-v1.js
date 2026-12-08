/* AuxiliOS · Combustible de toda la flota v1

   Pantalla propia para Administración y Supervisión con todas las cargas de combustible de la flota
   (hasta ahora sólo se veían dentro de la ficha de cada camión, pestaña Combustible).
   - Arriba, «Para revisar»: cargas sin ticket, sin km, con litros o precio por litro que no cierran,
     odómetro que no cierra o consumo alto. Cada aviso filtra la tabla.
   - Totales del filtro: litros, importe, precio promedio, rinde de la flota y cargas sin ticket.
     Las cargas con litros o precio dudosos quedan fuera de los totales hasta que se corrijan.
   - Tabla con filtros por camión, chofer, fechas, pago y estado. Editar, anular, restaurar y adjuntar
     ticket usan las mismas ventanas que la ficha del camión (fuel-admin-editor.js, fuel-tickets-v1.js).
   El rinde se calcula con fuel-efficiency-v1.js sobre el historial de cada camión (también la carga
   anterior al período, para que la primera del período tenga con qué compararse). */
(function (global) {
  'use strict';

  var PAGE = 25, PREVIO_DIAS = 90, LITROS_MAX = 600;
  var PAGO = { efectivo: 'Efectivo', transferencia: 'Transferencia', app: 'App', tarjeta: 'Tarjeta' };
  var PERIODOS = [['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['mes', 'Este mes'], ['mes-ant', 'Mes anterior'], ['90', 'Últimos 90 días'], ['otro', 'Elegir fechas']];
  var REVISAR = {
    dudosa: { t: 'Litros o precio que no cierran', d: 'Quedan fuera de los totales hasta corregirlas', tono: 'danger' },
    sin_ticket: { t: 'Cargas sin ticket', d: 'Falta la foto del ticket', tono: 'warn' },
    sin_km: { t: 'Cargas sin km', d: 'Sin odómetro no se puede calcular el rinde', tono: 'warn' },
    odometro: { t: 'Odómetro que no cierra', d: 'El km baja o salta más de 3.000 km', tono: 'warn' },
    consumo: { t: 'Consumo alto', d: 'Rinde menos del 75 % de lo normal del camión', tono: 'warn' }
  };
  var ORDEN_REVISAR = ['dudosa', 'sin_ticket', 'sin_km', 'odometro', 'consumo'];

  var st = {
    cargando: false, error: '', all: [], trucks: {}, drivers: {}, rinde: {}, prom: {},
    periodo: '30', desde: '', hasta: '', camion: '', chofer: '', pago: '', query: '', vista: 'active', revisar: '', page: 1, pedido: 0
  };

  /* ── Utilidades ─────────────────────────────────────────────────── */
  function db() { return typeof _db !== 'undefined' ? _db : null; }
  function rol() { try { return PERFIL_USUARIO && PERFIL_USUARIO.roles && PERFIL_USUARIO.roles.name; } catch (e) { return null; } }
  function admin() { return rol() === 'administracion'; }
  function puedeVer() { return rol() === 'administracion' || rol() === 'supervision'; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function ico(n) { return '<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#' + n + '"/></svg>'; }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function hoy() { return iso(new Date()); }
  function sumarDias(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); }
  function fecha(s) { var p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0].slice(2) : '—'; }
  function n0(v) { return Math.round(num(v)).toLocaleString('es-AR'); }
  function n2(v) { return num(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function money(v) { return '$ ' + n0(v); }
  function moneyCorto(v) { v = num(v); return Math.abs(v) >= 1e6 ? '$ ' + (v / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' M' : money(v); }
  function anulada(f) { return !!f.voided_at || f.status === 'voided' || f.status === 'anulado'; }
  function normalize(v) { return String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function notify(m, t) { if (typeof global.toast === 'function') global.toast(m, t || 'info'); }

  function rango() {
    var h = hoy();
    if (st.periodo === 'otro') return { desde: st.desde || sumarDias(h, -29), hasta: st.hasta || h };
    if (st.periodo === 'mes') return { desde: h.slice(0, 8) + '01', hasta: h };
    if (st.periodo === 'mes-ant') {
      var d = new Date(h.slice(0, 8) + '01T12:00:00'); d.setDate(0);
      var fin = iso(d); return { desde: fin.slice(0, 8) + '01', hasta: fin };
    }
    return { desde: sumarDias(h, -(Number(st.periodo) || 30) + 1), hasta: h };
  }

  /* ── Datos ──────────────────────────────────────────────────────── */
  async function traerCargas(desde, hasta) {
    var out = [], lote = 1000;
    for (var off = 0; ; off += lote) {
      var r = await db().from('fuel_records').select('*').gte('fuel_date', desde).lte('fuel_date', hasta)
        .order('fuel_date', { ascending: false }).order('fuel_id', { ascending: false }).range(off, off + lote - 1);
      if (r.error) throw r.error;
      out.push.apply(out, r.data || []);
      if ((r.data || []).length < lote) return out;
    }
  }
  async function enLotes(ids, fn) {
    var out = [];
    for (var i = 0; i < ids.length; i += 200) { var r = await fn(ids.slice(i, i + 200)); if (r.error) throw r.error; out.push.apply(out, r.data || []); }
    return out;
  }

  async function cargar() {
    if (!db() || !puedeVer()) return;
    var pedido = ++st.pedido, r = rango();
    st.cargando = true; st.error = ''; pintar();
    try {
      // Se trae también la historia anterior al período para que el rinde de la primera carga tenga con qué compararse.
      var cargas = await traerCargas(sumarDias(r.desde, -PREVIO_DIAS), r.hasta);
      var tr = await db().from('trucks').select('truck_id, plate, numero_interno, current_km').order('plate');
      if (tr.error) throw tr.error;
      var logIds = Array.from(new Set(cargas.map(function (f) { return f.log_id; }).filter(Boolean)));
      var logs = await enLotes(logIds, function (ids) { return db().from('daily_logs').select('log_id, driver_id').in('log_id', ids); });
      var porLog = {}; logs.forEach(function (l) { porLog[l.log_id] = l.driver_id; });
      cargas.forEach(function (f) { f._driver = porLog[f.log_id] || f.created_by || null; });
      var userIds = Array.from(new Set(cargas.map(function (f) { return f._driver; }).filter(Boolean)));
      var users = [];
      try { users = await enLotes(userIds, function (ids) { return db().from('users').select('user_id, full_name').in('user_id', ids); }); } catch (e) { console.warn('[combustible] choferes', e); }
      if (pedido !== st.pedido) return;
      st.trucks = {}; (tr.data || []).forEach(function (t) { st.trucks[t.truck_id] = t; });
      st.drivers = {}; users.forEach(function (u) { st.drivers[u.user_id] = u.full_name || ''; });
      st.all = cargas.filter(function (f) { var d = String(f.fuel_date || '').slice(0, 10); return d >= r.desde && d <= r.hasta; });
      _mediana = null;
      calcularRinde(cargas);
    } catch (e) {
      if (pedido !== st.pedido) return;
      st.error = e.message || 'No se pudieron cargar las cargas de combustible.';
      st.all = [];
    }
    st.cargando = false; pintar();
  }

  function calcularRinde(cargas) {
    var E = global.AuxiliosFuelEfficiency, porCamion = {};
    st.rinde = {}; st.prom = {};
    if (!E) return;
    cargas.forEach(function (f) { if (!anulada(f) && !dudosa(f)) (porCamion[f.truck_id] = porCamion[f.truck_id] || []).push(f); });
    Object.keys(porCamion).forEach(function (id) {
      var m = E.porCarga(porCamion[id]);
      Object.keys(m).forEach(function (k) { st.rinde[k] = m[k]; });
      st.prom[id] = E.promedio(m);
    });
  }

  /* ── Reglas de «Para revisar» ───────────────────────────────────── */
  var _mediana = null;
  function mediana() {
    if (_mediana != null) return _mediana;
    var v = st.all.filter(function (f) { return !anulada(f) && num(f.price_per_liter) > 0; }).map(function (f) { return num(f.price_per_liter); }).sort(function (a, b) { return a - b; });
    _mediana = v.length ? v[Math.floor(v.length / 2)] : 0;
    return _mediana;
  }
  /* Litros o precio por litro que no pueden ser: más de 600 L en una carga, o un precio por litro
     menor a la mitad o mayor al doble del habitual del período (p. ej. litros y precio invertidos). */
  function dudosa(f) {
    var l = num(f.liters), p = num(f.price_per_liter), m = mediana();
    if (l > LITROS_MAX) return true;
    return m > 0 && p > 0 && (p < m * 0.5 || p > m * 2);
  }
  function motivos(f) {
    if (anulada(f)) return [];
    var out = [], r = st.rinde[f.fuel_id] || {}, prom = st.prom[f.truck_id];
    if (dudosa(f)) out.push('dudosa');
    if (!f.ticket_path) out.push('sin_ticket');
    if (f.km_at_load == null || f.km_at_load === '') out.push('sin_km');
    if (r.razon === 'inconsistente') out.push('odometro');
    if (r.kml != null && prom && r.kml < prom * (global.AuxiliosFuelEfficiency ? global.AuxiliosFuelEfficiency.UMBRAL_BAJO : 0.75)) out.push('consumo');
    return out;
  }

  /* ── Filtros ────────────────────────────────────────────────────── */
  function chofer(f) { return st.drivers[f._driver] || ''; }
  function patente(f) { var t = st.trucks[f.truck_id]; return t ? t.plate + (t.numero_interno ? ' #' + t.numero_interno : '') : 'Móvil ' + f.truck_id; }
  function base() {
    var q = normalize(st.query);
    return st.all.filter(function (f) {
      return (!st.camion || String(f.truck_id) === st.camion) && (!st.chofer || String(f._driver) === st.chofer) &&
        (!st.pago || f.payment_method === st.pago) &&
        (!q || normalize([f.fuel_id, f.gas_station, f.payment_app, patente(f), chofer(f)].join(' ')).indexOf(q) >= 0);
    });
  }
  function filas(lista) {
    return lista.filter(function (f) { return anulada(f) === (st.vista === 'voided') && (!st.revisar || motivos(f).indexOf(st.revisar) >= 0); });
  }
  function totales(lista) {
    var t = { cargas: 0, litros: 0, importe: 0, km: 0, litrosKm: 0, sinTicket: 0, fuera: 0 };
    lista.forEach(function (f) {
      if (anulada(f)) return;
      t.cargas++;
      if (!f.ticket_path) t.sinTicket++;
      if (dudosa(f)) { t.fuera++; return; }
      t.litros += num(f.liters); t.importe += num(f.total_cost);
      var r = st.rinde[f.fuel_id];
      if (r && r.kml != null) { t.km += r.km; t.litrosKm += r.litros; }
    });
    return t;
  }

  /* ── Pintado ────────────────────────────────────────────────────── */
  function screen() { return document.getElementById('screen-combustible'); }
  function opciones(lista, valor, todos) {
    return '<option value="">' + todos + '</option>' + lista.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(valor) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
  }

  function pintar() {
    var el = screen();
    if (!el) return;
    _mediana = null;
    var lista = base(), t = totales(lista), r = rango();
    var cuenta = {}; ORDEN_REVISAR.forEach(function (k) { cuenta[k] = []; });
    lista.forEach(function (f) { motivos(f).forEach(function (k) { cuenta[k].push(f); }); });
    var rows = filas(lista).sort(function (a, b) { return String(b.fuel_date).localeCompare(String(a.fuel_date)) || num(b.fuel_id) - num(a.fuel_id); });
    var paginas = Math.max(1, Math.ceil(rows.length / PAGE));
    st.page = Math.min(Math.max(1, st.page), paginas);
    var pag = rows.slice((st.page - 1) * PAGE, st.page * PAGE);
    var activas = lista.filter(function (f) { return !anulada(f); }).length;

    var camiones = Object.keys(st.trucks).map(function (id) { var x = st.trucks[id]; return [id, x.plate + (x.numero_interno ? ' #' + x.numero_interno : '')]; })
      .sort(function (a, b) { return a[1].localeCompare(b[1], 'es'); });
    var choferes = Object.keys(st.drivers).filter(function (id) { return st.drivers[id]; }).map(function (id) { return [id, st.drivers[id]]; })
      .sort(function (a, b) { return a[1].localeCompare(b[1], 'es'); });

    var avisos = ORDEN_REVISAR.filter(function (k) { return cuenta[k].length; });
    var revisar = '<section class="cbf-revisar" aria-labelledby="cbf-revisar-t"><div class="cbf-revisar-head"><h2 id="cbf-revisar-t">Para revisar</h2>' +
      (st.revisar ? '<button type="button" class="ax-btn ax-btn-ghost ax-btn-sm" data-cbf="revisar-todo">Ver todas las cargas</button>' : '') + '</div>' +
      (avisos.length ? '<div class="cbf-avisos">' + avisos.map(function (k) {
        var a = REVISAR[k], lst = cuenta[k], porCamion = {};
        lst.forEach(function (f) { var p = (st.trucks[f.truck_id] || {}).plate || f.truck_id; porCamion[p] = (porCamion[p] || 0) + 1; });
        var detalle = Object.keys(porCamion).sort(function (x, y) { return porCamion[y] - porCamion[x]; }).slice(0, 4).map(function (p) { return p + ' ' + porCamion[p]; }).join(' · ');
        return '<button type="button" class="cbf-aviso cbf-' + a.tono + '" data-cbf="revisar" data-k="' + k + '" aria-pressed="' + (st.revisar === k) + '">' +
          '<b class="cbf-aviso-n">' + lst.length + '</b><span class="cbf-aviso-txt"><strong>' + a.t + '</strong><small>' + esc(detalle || a.d) + '</small></span>' + ico('chevron-right') + '</button>';
      }).join('') + '</div>' : '<p class="cbf-ok">' + ico('circle-check') + ' Nada para revisar en este período.</p>') + '</section>';

    var rinde = t.litrosKm > 0 ? (t.km / t.litrosKm).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km/l' : '—';
    var kpis = '<section class="cbf-kpis" aria-label="Totales del filtro">' +
      kpi('Litros', n0(t.litros) + ' L', t.cargas + ' cargas' + (t.fuera ? ' · ' + t.fuera + ' dudosa' + (t.fuera === 1 ? '' : 's') + ' aparte' : '')) +
      kpi('Importe', moneyCorto(t.importe), fecha(r.desde) + ' al ' + fecha(r.hasta)) +
      kpi('Precio promedio', t.litros ? money(t.importe / t.litros) + ' / L' : '—', 'importe ÷ litros') +
      kpi('Rinde de la flota', rinde, 'con cargas que tienen km') +
      kpi('Sin ticket', String(t.sinTicket), t.cargas ? 'de ' + t.cargas + ' cargas' : '') + '</section>';

    var filtros = '<form class="cbf-filtros" data-cbf-form aria-label="Filtros">' +
      campo('Camión', '<select class="ax-input" name="camion">' + opciones(camiones, st.camion, 'Todos') + '</select>') +
      campo('Chofer', '<select class="ax-input" name="chofer">' + opciones(choferes, st.chofer, 'Todos') + '</select>') +
      campo('Período', '<select class="ax-input" name="periodo">' + PERIODOS.map(function (p) { return '<option value="' + p[0] + '"' + (st.periodo === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select>') +
      (st.periodo === 'otro' ? campo('Desde', '<input class="ax-input" type="date" name="desde" value="' + esc(r.desde) + '">') + campo('Hasta', '<input class="ax-input" type="date" name="hasta" value="' + esc(r.hasta) + '">') : '') +
      campo('Pago', '<select class="ax-input" name="pago">' + opciones(Object.keys(PAGO).map(function (k) { return [k, PAGO[k]]; }), st.pago, 'Todos') + '</select>') +
      campo('Buscar', '<input class="ax-input" type="search" name="query" placeholder="Estación, patente o número de carga" value="' + esc(st.query) + '">', 'cbf-buscar') +
      '<div class="cbf-estado" role="group" aria-label="Estado de las cargas">' +
        '<button type="button" class="cbf-seg" data-cbf="vista" data-v="active" aria-pressed="' + (st.vista === 'active') + '">Activas ' + activas + '</button>' +
        '<button type="button" class="cbf-seg" data-cbf="vista" data-v="voided" aria-pressed="' + (st.vista === 'voided') + '">Anuladas ' + (lista.length - activas) + '</button></div>' +
      '</form>';

    var cuerpo;
    if (st.error) cuerpo = '<div class="ax-alert ax-alert-danger" role="alert">' + ico('circle-alert') + '<span>' + esc(st.error) + ' <button type="button" class="ax-btn ax-btn-ghost ax-btn-sm" data-cbf="reintentar">Reintentar</button></span></div>';
    else if (st.cargando && !st.all.length) cuerpo = '<div class="cbf-vacio" role="status">' + ico('loader-circle') + ' Cargando cargas de combustible…</div>';
    else if (!rows.length) cuerpo = '<div class="cbf-vacio">' + (st.revisar ? 'No hay cargas con ese aviso en este filtro.' : 'No hay cargas ' + (st.vista === 'voided' ? 'anuladas' : '') + ' con estos filtros.') + '</div>';
    else cuerpo = tabla(pag) +
      '<nav class="cbf-paginas" aria-label="Páginas de combustible"><button class="ax-btn ax-btn-ghost ax-btn-sm" type="button" data-cbf="prev"' + (st.page <= 1 ? ' disabled' : '') + '>Anterior</button>' +
      '<span>Página ' + st.page + ' de ' + paginas + ' · ' + rows.length + ' cargas</span>' +
      '<button class="ax-btn ax-btn-ghost ax-btn-sm" type="button" data-cbf="next"' + (st.page >= paginas ? ' disabled' : '') + '>Siguiente</button></nav>';

    el.innerHTML = '<div class="cbf">' +
      '<header class="cbf-head"><p class="cbf-sub">Todas las cargas de la flota, con su ticket' + (st.cargando && st.all.length ? ' · actualizando…' : '') + '</p>' +
      '<div class="cbf-acciones"><button type="button" class="ax-btn" data-cbf="excel"' + (!rows.length ? ' disabled' : '') + '>' + ico('download') + ' Exportar Excel</button>' +
      (admin() ? '<button type="button" class="ax-btn ax-btn-primary" data-cbf="nueva">' + ico('plus') + ' Registrar carga</button>' : '') + '</div></header>' +
      revisar + kpis + filtros + cuerpo +
      '<p class="cbf-nota">El rinde usa la carga anterior del mismo camión, aunque sea de antes del período. Las cargas con litros o precio que no cierran no suman en los totales hasta corregirlas. Las anuladas nunca suman.</p>' +
      '</div>';
  }

  function kpi(label, valor, sub) { return '<div class="ax-kpi cbf-kpi"><small>' + label + '</small><b>' + esc(valor) + '</b><small>' + esc(sub) + '</small></div>'; }
  function campo(label, control, cls) { return '<label class="cbf-campo' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span>' + control + '</label>'; }

  function tabla(lista) {
    var E = global.AuxiliosFuelEfficiency;
    return '<div class="ax-table-wrap"><table class="ax-table ax-table-stack cbf-tabla"><thead><tr>' +
      '<th>Fecha · estación</th><th>Camión</th><th>Chofer</th><th class="ax-r">Litros</th><th class="ax-r">Importe</th><th class="ax-r">Km</th><th class="ax-r">Rinde</th><th>Acciones</th>' +
      '</tr></thead><tbody>' + lista.map(function (f) {
        var r = st.rinde[f.fuel_id] || {}, mot = motivos(f), duda = mot.indexOf('dudosa') >= 0;
        var rinde = r.kml != null ? r.kml.toLocaleString('es-AR') + ' km/l' : '<span class="cbf-muted" title="' + esc(E && E.MENSAJES[r.razon] || '') + '">—</span>';
        var acciones = (anulada(f) ? '' : (global.AuxFuelTickets ? global.AuxFuelTickets.buttonHtml(f, { truckId: f.truck_id }) : '')) +
          (admin() ? (anulada(f) ? btn('restaurar', 'Restaurar', f) : btn('editar', 'Editar', f) + btn('anular', 'Anular', f)) : '');
        return '<tr class="' + (duda ? 'cbf-fila-duda' : '') + '" data-fuel="' + esc(f.fuel_id) + '">' +
          '<td data-label="Fecha">' + fecha(f.fuel_date) + ' <span class="cbf-muted">#' + esc(f.fuel_id) + '</span><small class="cbf-estacion" title="' + esc(f.gas_station || '') + '">' + esc(f.gas_station || 'Sin estación') + '</small></td>' +
          '<td data-label="Camión"><b>' + esc((st.trucks[f.truck_id] || {}).plate || 'Móvil ' + f.truck_id) + '</b>' + ((st.trucks[f.truck_id] || {}).numero_interno ? '<small>' + esc(st.trucks[f.truck_id].numero_interno) + '</small>' : '') + '</td>' +
          '<td data-label="Chofer">' + esc(chofer(f) || '—') + '</td>' +
          '<td data-label="Litros" class="ax-r ax-num">' + n2(f.liters) + ' L<small' + (duda ? ' class="cbf-duda"' : '') + '>' + money(f.price_per_liter) + ' / L' + (duda ? ' · revisar' : '') + '</small></td>' +
          '<td data-label="Importe" class="ax-r ax-num">' + money(f.total_cost) + '<small>' + esc([PAGO[f.payment_method] || f.payment_method, f.payment_app].filter(Boolean).join(' · ') || '—') + '</small></td>' +
          '<td data-label="Km" class="ax-r ax-num">' + (f.km_at_load != null ? n0(f.km_at_load) : '<span class="cbf-falta">Falta</span>') + '</td>' +
          '<td data-label="Rinde" class="ax-r ax-num">' + rinde + (mot.indexOf('consumo') >= 0 ? '<small class="cbf-duda">Consumo alto</small>' : '') + '</td>' +
          '<td data-label="Acciones"><div class="cbf-btns">' + acciones + (anulada(f) && f.void_reason ? '<small>' + esc(f.void_reason) + '</small>' : '') + '</div></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function btn(a, txt, f) { return '<button type="button" class="ax-btn ax-btn-ghost ax-btn-sm" data-cbf="' + a + '" data-id="' + esc(f.fuel_id) + '" data-truck="' + esc(f.truck_id) + '">' + txt + '</button>'; }

  /* ── Acciones ───────────────────────────────────────────────────── */
  function exportar() {
    var rows = filas(base()), ex = global.AuxiliosExcelExport;
    if (!rows.length) return;
    try {
      if (!ex) throw Error('El exportador todavía no está disponible. Intentá nuevamente.');
      var r = rango();
      ex.download({
        filename: 'AuxiliOS_Combustible_flota_' + r.desde + '_' + r.hasta,
        detalle: rows.length + ' cargas · todas las páginas del resultado',
        sheets: [{ name: 'Combustible', rows: rows, columns: [
          { header: 'Carga', key: 'fuel_id', type: 'number' }, { header: 'Fecha', key: 'fuel_date' },
          { header: 'Móvil', value: patente }, { header: 'Chofer', value: chofer, width: 24 },
          { header: 'Estación', key: 'gas_station', width: 30 }, { header: 'Jornada', key: 'log_id', type: 'number' },
          { header: 'Litros', key: 'liters', type: 'number' }, { header: 'Precio por litro', key: 'price_per_liter', type: 'number', width: 20 },
          { header: 'Importe', key: 'total_cost', type: 'number', width: 20 }, { header: 'Kilometraje', key: 'km_at_load', type: 'number' },
          { header: 'Rinde (km/l)', value: function (f) { var x = st.rinde[f.fuel_id]; return x && x.kml != null ? x.kml : ''; }, type: 'number' },
          { header: 'Medio de pago', value: function (f) { return PAGO[f.payment_method] || f.payment_method || ''; }, width: 20 },
          { header: 'App', key: 'payment_app' }, { header: 'Ticket', value: function (f) { return f.ticket_path ? 'Sí' : 'No'; } },
          { header: 'Para revisar', value: function (f) { return motivos(f).map(function (k) { return REVISAR[k].t; }).join(' · '); }, width: 40 },
          { header: 'Estado', value: function (f) { return anulada(f) ? 'Anulada' : 'Activa'; } }, { header: 'Motivo de anulación', key: 'void_reason', width: 40 }
        ] }]
      });
    } catch (e) { notify(e.message || 'No se pudo exportar combustible', 'error'); }
  }

  /* Registrar carga: Administración carga combustible dentro de una jornada (admin_create_fuel_record_v1,
     la misma ventana que el detalle de la jornada). Se elige el camión y después la jornada. */
  function caja() {
    var box = document.getElementById('cbf-elegir');
    if (!box) { box = document.createElement('div'); box.id = 'cbf-elegir'; box.className = 'modal-backdrop'; document.body.appendChild(box); }
    box.classList.add('open');
    return box;
  }
  function cajaHtml(titulo, cuerpo, volver) {
    return '<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="cbf-elegir-t"><div class="modal-head"><span class="modal-head-title" id="cbf-elegir-t">' + titulo + '</span><button type="button" class="modal-close" data-cbf-cerrar aria-label="Cerrar">×</button></div>' +
      '<div class="modal-body">' + cuerpo + '</div>' + (volver ? '<div class="modal-footer"><button type="button" class="btn btn-ghost" data-cbf-volver>Elegir otro camión</button></div>' : '') + '</div>';
  }
  function nueva() {
    if (!global.AuxFuelTickets || typeof global.AuxFuelTickets.openNew !== 'function') return notify('La carga de combustible todavía no está disponible. Intentá nuevamente.', 'error');
    var box = caja();
    box.onclick = function (e) {
      var t = e.target.closest('[data-cbf-truck]');
      if (t) return jornadas(box, t.getAttribute('data-cbf-truck'));
      var j = e.target.closest('[data-cbf-log]');
      if (j) { box.classList.remove('open'); return global.AuxFuelTickets.openNew(Number(j.getAttribute('data-cbf-log')), { label: j.getAttribute('data-label'), date: j.getAttribute('data-date') }); }
      if (e.target.closest('[data-cbf-volver]')) return camiones(box);
      if (e.target === box || e.target.closest('[data-cbf-cerrar]')) box.classList.remove('open');
    };
    if (st.camion) return jornadas(box, st.camion);
    camiones(box);
  }
  function camiones(box) {
    var ids = Object.keys(st.trucks).sort(function (a, b) { return String(st.trucks[a].plate).localeCompare(String(st.trucks[b].plate), 'es'); });
    box.innerHTML = cajaHtml('¿De qué camión es la carga?', '<div class="cbf-elegir">' + ids.map(function (id) {
      var t = st.trucks[id]; return '<button type="button" class="ax-btn" data-cbf-truck="' + esc(id) + '">' + ico('truck') + ' ' + esc(t.plate + (t.numero_interno ? ' #' + t.numero_interno : '')) + '</button>';
    }).join('') + '</div>');
  }
  async function jornadas(box, truckId) {
    var t = st.trucks[truckId] || {}, placa = (t.plate || 'Móvil ' + truckId) + (t.numero_interno ? ' #' + t.numero_interno : '');
    box.innerHTML = cajaHtml('Carga de ' + esc(placa), '<p class="cbf-muted">Buscando jornadas…</p>', true);
    try {
      var r = await db().from('daily_logs').select('log_id, log_date, driver_id, status').eq('truck_id', Number(truckId)).neq('status', 'voided')
        .order('log_date', { ascending: false }).order('log_id', { ascending: false }).limit(14);
      if (r.error) throw r.error;
      var logs = r.data || [], faltan = logs.map(function (l) { return l.driver_id; }).filter(function (id) { return id && !st.drivers[id]; });
      if (faltan.length) {
        var u = await db().from('users').select('user_id, full_name').in('user_id', Array.from(new Set(faltan)));
        (u.data || []).forEach(function (x) { st.drivers[x.user_id] = x.full_name || ''; });
      }
      box.innerHTML = cajaHtml('Carga de ' + esc(placa), logs.length
        ? '<p class="cbf-muted">La carga va dentro de una jornada, para que sume en la rendición del chofer. Elegí cuál:</p><div class="cbf-elegir cbf-elegir-jornadas">' + logs.map(function (l) {
          var nombre = st.drivers[l.driver_id] || 'Sin chofer', label = [nombre, fecha(l.log_date), placa].join(' · ');
          return '<button type="button" class="ax-btn" data-cbf-log="' + esc(l.log_id) + '" data-date="' + esc(l.log_date) + '" data-label="' + esc(label) + '">' + ico('calendar') + ' ' + fecha(l.log_date) + ' · ' + esc(nombre) + (l.status === 'open' ? ' <span class="cbf-abierta">abierta</span>' : '') + '</button>';
        }).join('') + '</div>'
        : '<p>Este camión no tiene jornadas. La carga de combustible se registra dentro de una jornada.</p>', true);
    } catch (e) {
      box.innerHTML = cajaHtml('Carga de ' + esc(placa), '<div role="alert">' + esc(e.message || 'No se pudieron buscar las jornadas.') + '</div>', true);
    }
  }

  function activa() { var s = screen(); return !!(s && s.classList.contains('active')); }

  function onClick(e) {
    var b = e.target.closest('[data-cbf]');
    if (!b || b.disabled) return;
    var a = b.getAttribute('data-cbf');
    if (a === 'revisar') { var k = b.getAttribute('data-k'); st.revisar = st.revisar === k ? '' : k; st.vista = 'active'; st.page = 1; return pintar(); }
    if (a === 'revisar-todo') { st.revisar = ''; st.page = 1; return pintar(); }
    if (a === 'vista') { st.vista = b.getAttribute('data-v'); st.page = 1; return pintar(); }
    if (a === 'prev' || a === 'next') { st.page += a === 'prev' ? -1 : 1; pintar(); var s = screen(); if (s) s.scrollIntoView({ block: 'start' }); return; }
    if (a === 'excel') return exportar();
    if (a === 'reintentar') return cargar();
    if (!admin()) return;
    if (a === 'nueva') return nueva();
    var id = Number(b.getAttribute('data-id')), truck = Number(b.getAttribute('data-truck'));
    if (a === 'editar' && typeof global.editarCargaCombustibleAdmin === 'function') return global.editarCargaCombustibleAdmin(id);
    if ((a === 'anular' || a === 'restaurar') && typeof global.cambiarEstadoCargaCombustibleAdmin === 'function') return global.cambiarEstadoCargaCombustibleAdmin(id, a === 'restaurar', truck);
  }
  var _tq = null;
  function onInput(e) {
    var f = e.target;
    if (!f.closest('[data-cbf-form]') || f.name !== 'query') return;
    clearTimeout(_tq);
    _tq = setTimeout(function () {
      st.query = f.value; st.page = 1; var pos = f.selectionStart; pintar();
      var n = screen() && screen().querySelector('input[name=query]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { /* sin cursor */ } }
    }, 200);
  }
  function onChange(e) {
    var f = e.target;
    if (!f.closest('[data-cbf-form]') || f.name === 'query') return;
    st.page = 1;
    if (f.name === 'periodo') { var r = rango(); st.periodo = f.value; if (f.value === 'otro') { st.desde = r.desde; st.hasta = r.hasta; } return cargar(); }
    if (f.name === 'desde' || f.name === 'hasta') { st[f.name] = f.value; if (st.desde && st.hasta && st.desde <= st.hasta) return cargar(); return; }
    st[f.name] = f.value;
    pintar();
  }

  /* ── Montaje ────────────────────────────────────────────────────── */
  var NAV_ICON = '<svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M3.5 17.5V4.2c0-.9.7-1.7 1.7-1.7h5c.9 0 1.7.8 1.7 1.7v13.3" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M2.5 17.5h10.4M5.6 6.4h4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M11.9 8.5h1.6c.8 0 1.4.6 1.4 1.4v4.4a1.2 1.2 0 0 0 2.4 0V7.6l-2.3-2.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function inject() {
    if (document.getElementById('screen-combustible')) return;
    var html = '<div class="nav-item" id="nav-combustible" onclick="goTo(\'combustible\')" style="display:none"><span class="nav-icon">' + NAV_ICON + '</span><span class="nav-label">Combustible</span></div>';
    // En la barra de Administración va en el bloque de la flota: después de Mantenimiento, o de Camión.
    var ancla = document.getElementById('nav-mantenimiento') || document.getElementById('nav-camion');
    var bottom = document.querySelector('.sidenav .nav-bottom');
    if (ancla && ancla.classList.contains('aux-top-nav')) {
      ancla.insertAdjacentHTML('afterend', html);
      document.getElementById('nav-combustible').classList.add('aux-top-nav');
    } else if (bottom) bottom.insertAdjacentHTML('beforebegin', html);
    var content = document.querySelector('.content');
    if (content) content.insertAdjacentHTML('beforeend', '<div class="screen" id="screen-combustible"></div>');
    var s = screen();
    if (s) { s.addEventListener('click', onClick); s.addEventListener('input', onInput); s.addEventListener('change', onChange); }
  }
  function applyRole() {
    var nav = document.getElementById('nav-combustible');
    if (nav) nav.style.display = puedeVer() ? '' : 'none';
  }

  function init() {
    inject();
    try { if (typeof SCREENS !== 'undefined') SCREENS.combustible = { title: 'Combustible', sub: 'Cargas de toda la flota' }; } catch (e) { /* sin SCREENS */ }
    if (typeof global.goTo === 'function' && !global.__cbfNav) {
      var previous = global.goTo;
      global.goTo = function (name) { previous(name); if (name === 'combustible') { applyRole(); cargar(); } };
      global.__cbfNav = true;
    }
    // Ediciones hechas desde otra pantalla (ficha, jornada) también actualizan esta, si está abierta.
    global.addEventListener('auxilios:fuel-changed', function () { if (activa()) cargar(); });
    var n = 0, timer = setInterval(function () { applyRole(); if (rol() || ++n > 40) clearInterval(timer); }, 250);
  }

  global.AuxCombustibleFlota = {
    abrir: function () { if (typeof global.goTo === 'function') global.goTo('combustible'); },
    recargar: cargar,
    _test: { dudosa: dudosa, motivos: motivos, totales: totales, rango: rango, st: st, resetMediana: function () { _mediana = null; } }
  };
  if (typeof document !== 'undefined') {
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init, { once: true }) : init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
