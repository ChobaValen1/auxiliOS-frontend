/* AuxiliOS · Combustible de toda la flota v1

   Pantalla propia para Administración y Supervisión con todas las cargas de combustible de la flota
   (hasta ahora sólo se veían dentro de la ficha de cada camión, pestaña Combustible).
   - Arriba: gasto del período comparado con el período anterior, litros, precio promedio, rinde y
     cargas con ticket; al lado, el gasto de cada día con una frase de lo más importante.
   - Una tarjeta por camión (gasto, rinde, curva y avisos); tocarla filtra la tabla.
   - Tabla «Cargas» con pestañas (Todas, Para revisar, Sin ticket, Sin km, Litros o precio raros, Anuladas),
     búsqueda y «Ver más». Las cargas con litros o precio dudosos quedan fuera de los totales.
     Editar, anular, restaurar y adjuntar ticket usan las mismas ventanas que la ficha del camión
     (fuel-admin-editor.js, fuel-tickets-v1.js).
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
    periodo: '30', desde: '', hasta: '', camion: '', chofer: '', pago: '', query: '', tab: 'todas', page: 1, pedido: 0, prev: null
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
  function dias(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5) + 1; }
  function hoy() { return iso(new Date()); }
  function sumarDias(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); }
  function fecha(s) { var p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0].slice(2) : '—'; }
  function n0(v) { return Math.round(num(v)).toLocaleString('es-AR'); }
  /* Litros de una carga: dos decimales, o tres si el ticket los trae. */
  function lts(v) { return num(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }); }
  function n2(v) { return num(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function money(v) { return '$ ' + n0(v); }
  function precio(v) { return num(v) > 0 && num(v) < 100 ? '$ ' + n2(v) : money(v); }
  function moneyCorto(v) { v = num(v); return Math.abs(v) >= 1e6 ? '$ ' + (v / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' M' : money(v); }
  function moneyGrande(v) {
    var t = moneyCorto(v), m = t.match(/^(-?)\$\s?([\d.]+)(,\d+)?(\s?M)?$/);
    if (!m) return esc(t);
    return '<span class="cbf-cur">' + m[1] + '$</span>' + m[2] + (m[3] ? '<span class="cbf-dec">' + m[3] + '</span>' : '') + (m[4] ? '<span class="cbf-dec">' + m[4] + '</span>' : '');
  }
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
  /* ── Móviles que trabajan y no cargan combustible ─────────────────
     Avisa cuando un móvil activo trabajó (al menos 1 jornada) desde su última carga y pasaron 3 días o más.
     Mira siempre los últimos 60 días, sea cual sea el período. */
  var SIN_CARGAR_VENTANA = 60;
  /* Valentin (2026-12-08): avisar a los 3 días sin cargar, si el móvil trabajó desde la última carga. */
  var SIN_CARGAR_DIAS = 3;
  function sinCargar(trucks, cargas, jornadas, hoyIso) {
    var fechas = {}, out = [];
    (cargas || []).forEach(function (f) { if (anulada(f)) return; var d = String(f.fuel_date || '').slice(0, 10); if (d) (fechas[f.truck_id] = fechas[f.truck_id] || {})[d] = 1; });
    Object.keys(trucks || {}).forEach(function (id) {
      var t = trucks[id]; if (t.status && t.status !== 'active') return;
      var fs = Object.keys(fechas[id] || {}).sort(), ultima = fs[fs.length - 1] || null, gaps = [];
      for (var i = 1; i < fs.length; i++) gaps.push(dias(fs[i - 1], fs[i]) - 1);
      gaps.sort(function (a, b) { return a - b; });
      var intervalo = gaps.length >= 2 ? Math.max(1, gaps[Math.floor(gaps.length / 2)]) : 2;
      var umbral = SIN_CARGAR_DIAS;
      var dj = {}, km = 0;
      (jornadas || []).forEach(function (j) {
        if (String(j.truck_id) !== String(id) || j.voided_at) return;
        var d = String(j.log_date || '').slice(0, 10);
        if (!d || (ultima && d <= ultima)) return;
        dj[d] = 1; km += Math.max(0, num(j.km_recorridos));
      });
      var nJ = Object.keys(dj).length, hace = ultima ? dias(ultima, hoyIso) - 1 : null;
      if (nJ >= 1 && (hace == null || hace >= umbral)) out.push({ truck_id: id, ultima: ultima, dias: hace, jornadas: nJ, km: km, intervalo: intervalo });
    });
    return out.sort(function (a, b) { return (b.dias == null ? 1e9 : b.dias) - (a.dias == null ? 1e9 : a.dias); });
  }
  async function traerTodo(tabla, campos, col, desde) {
    var out = [], lote = 1000;
    for (var off = 0; ; off += lote) {
      var r = await db().from(tabla).select(campos).gte(col, desde).order(col, { ascending: false }).range(off, off + lote - 1);
      if (r.error) throw r.error;
      out.push.apply(out, r.data || []);
      if ((r.data || []).length < lote) return out;
    }
  }
  async function cargarSinCargar() {
    try {
      var desde = sumarDias(hoy(), -SIN_CARGAR_VENTANA);
      var res = await Promise.all([
        traerTodo('fuel_records', 'truck_id, fuel_date, voided_at, status', 'fuel_date', desde),
        traerTodo('daily_logs', 'truck_id, log_date, km_recorridos, voided_at', 'log_date', desde)
      ]);
      st.sinCargar = sinCargar(st.trucks, res[0], res[1], hoy());
    } catch (e) { console.warn('[combustible] sin cargar', e); st.sinCargar = []; }
  }
  function sinCargarDe(id) { return (st.sinCargar || []).filter(function (x) { return String(x.truck_id) === String(id); })[0] || null; }
  function haceTxt(x) { return x.dias == null ? 'hace más de ' + SIN_CARGAR_VENTANA + ' días' : 'hace ' + x.dias + (x.dias === 1 ? ' día' : ' días'); }
  function alertaSinCargar() {
    var l = st.sinCargar || [];
    if (!l.length) return '';
    var det = l.map(function (x) { return placa(x.truck_id) + ' ' + haceTxt(x) + ' (' + x.jornadas + (x.jornadas === 1 ? ' jornada' : ' jornadas') + (x.km ? ', ' + n0(x.km) + ' km' : '') + ')'; }).join(' · ');
    return '<section class="cbf-alerta is-sin" aria-label="Móviles sin cargar combustible">' + ico('fuel') +
      '<p><b>' + l.length + (l.length === 1 ? ' móvil trabaja sin cargar combustible' : ' móviles trabajan sin cargar combustible') + '</b><span> · ' + esc(det) + '</span></p>' +
      (l.length === 1 ? '<button type="button" class="cbf-link" data-cbf="camion" data-id="' + esc(l[0].truck_id) + '">Ver sus cargas <span aria-hidden="true">→</span></button>' : '') + '</section>';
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
      var tr = await db().from('trucks').select('truck_id, plate, numero_interno, current_km, status').order('plate');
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
      await cargarSinCargar();
      traerVista();
      if (pedido !== st.pedido) return;
      st.all = cargas.filter(function (f) { var d = String(f.fuel_date || '').slice(0, 10); return d >= r.desde && d <= r.hasta; });
      // Período anterior del mismo largo (para comparar el gasto y el rinde), si entra en la historia traída.
      var largo = dias(r.desde, r.hasta), pd = sumarDias(r.desde, -largo), ph = sumarDias(r.desde, -1);
      st.prev = largo <= PREVIO_DIAS ? cargas.filter(function (f) { var d = String(f.fuel_date || '').slice(0, 10); return d >= pd && d <= ph; }) : null;
      _mediana = null;
      calcularRinde(cargas);
    } catch (e) {
      if (pedido !== st.pedido) return;
      st.error = e.message || 'No se pudieron cargar las cargas de combustible.';
      st.all = [];
    }
    st.cargando = false; pintar();
    abrirPendiente();
  }

  /* Desde otra pantalla (detalle de una jornada) se pide abrir una carga puntual. */
  var _pendiente = null;
  function abrirPendiente() {
    if (_pendiente == null || st.cargando) return;
    var id = _pendiente; _pendiente = null;
    var fila = screen() && screen().querySelector('[data-cbf-fila="' + id + '"]');
    if (porId(id)) detalle(id, fila);
  }
  function abrirCarga(fuelId, fecha) {
    if (fuelId == null) return;
    var r = rango(), d = String(fecha || '').slice(0, 10);
    // Si la carga es anterior al período elegido, se amplía desde esa fecha hasta hoy.
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < r.desde) { st.periodo = 'otro'; st.desde = d; st.hasta = hoy(); }
    st.camion = ''; st.chofer = ''; st.pago = ''; st.query = ''; st.tab = 'todas'; st.page = 1;
    _pendiente = String(fuelId);
    if (typeof global.goTo === 'function') global.goTo('combustible');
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
  var TABS = [['todas', 'Todas'], ['revisar', 'Para revisar'], ['dudosa', 'Litros/precio'], ['odometro', 'Km no cierra'], ['sin_km', 'Sin km'], ['sin_ticket', 'Sin ticket'], ['consumo', 'Consumo alto'], ['anuladas', 'Anuladas']];
  var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var TONOS = ['#f5a623', '#4f8cff', '#2bb673', '#a46bff', '#ef6b5b', '#21b8c8', '#e9c46a', '#ff7eb6'];

  function chofer(f) { return st.drivers[f._driver] || ''; }
  function placa(id) { var t = st.trucks[id]; return t ? t.plate : 'Móvil ' + id; }
  function interno(id) { var t = st.trucks[id], v = t && t.numero_interno ? String(t.numero_interno).trim() : ''; var m = v.match(/^m[oó]vil\s*(.*)$/i); return m ? 'Móvil ' + m[1] : v; }
  function titulo(v) { v = String(v || '').trim(); if (!v || /[a-z]/.test(v)) return v; return v.toLowerCase().replace(/(^|[\s\-\/(])([a-zñáéíóú])/g, function (_, a, b) { return a + b.toUpperCase(); }).replace(/\b(Ypf|Gnc|Sa|S\.a\.)\b/g, function (w) { return w.toUpperCase(); }).replace(/\bS\.a\.?(?=\s|$)/g, 'S.A.'); }
  function badge(id) { var m = interno(id).match(/\d+/); return m ? '<span class="cbf-avatar is-num" aria-hidden="true">' + esc(m[0]) + '</span>' : '<span class="cbf-avatar" aria-hidden="true">' + ico('truck') + '</span>'; }
  function patente(f) { var i = interno(f.truck_id); return placa(f.truck_id) + (i ? ' #' + i : ''); }
  function tono(id) { var ids = Object.keys(st.trucks).sort(function (a, b) { return Number(a) - Number(b); }); var i = ids.indexOf(String(id)); return TONOS[(i < 0 ? Number(id) : i) % TONOS.length]; }
  function diaCorto(s) { var p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? Number(p[2]) + ' ' + MESES[Number(p[1]) - 1] : '—'; }

  /* Lo que filtran el camión, el chofer, el pago y la búsqueda (no la pestaña). */
  function base() {
    var q = normalize(st.query);
    return st.all.filter(function (f) {
      return (!st.camion || String(f.truck_id) === st.camion) && (!st.chofer || String(f._driver) === st.chofer) &&
        (!st.pago || f.payment_method === st.pago) &&
        (!q || normalize([f.fuel_id, f.gas_station, f.payment_app, patente(f), chofer(f)].join(' ')).indexOf(q) >= 0);
    });
  }
  function enTab(f, tab) {
    if (tab === 'anuladas') return anulada(f);
    if (anulada(f)) return false;
    if (tab === 'todas') return true;
    var m = motivos(f);
    return tab === 'revisar' ? corregir(f).length > 0 : m.indexOf(tab) >= 0;
  }
  function filas(lista) { return lista.filter(function (f) { return enTab(f, st.tab); }); }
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
  function kml(t) { return t.litrosKm > 0 ? t.km / t.litrosKm : null; }
  function f1(v) { return v.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }

  /* ── Pintado ────────────────────────────────────────────────────── */
  function screen() { return document.getElementById('screen-combustible'); }
  function opciones(lista, valor, todos) {
    return '<option value="">' + todos + '</option>' + lista.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(valor) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
  }
  function select(name, label, html) { return '<label class="cbf-pill-select"><span class="cbf-sr">' + label + '</span><select name="' + name + '" aria-label="' + label + '">' + html + '</select></label>'; }
  function delta(actual, anterior, menosEsMejor) {
    if (anterior == null || !anterior) return '';
    var d = (actual - anterior) / anterior * 100;
    if (!isFinite(d) || Math.abs(d) < 0.5) return '<span class="cbf-delta" title="Igual que el período anterior">= igual</span>';
    var sube = d > 0, bueno = menosEsMejor ? !sube : sube;
    return '<span class="cbf-delta ' + (bueno ? 'is-good' : 'is-bad') + '">' + (sube ? '▲ ' : '▼ ') + Math.round(Math.abs(d)) + '%</span>';
  }

  function deltaTxt(actual, anterior, menosEsMejor) {
    var d = (actual - anterior) / anterior * 100;
    if (!isFinite(d) || Math.abs(d) < 0.5) return ' · <span class="cbf-dt">= igual</span>';
    var sube = d > 0, bueno = menosEsMejor ? !sube : sube;
    return ' · <span class="cbf-dt ' + (bueno ? 'is-good' : 'is-warn') + '">' + (sube ? '▲ ' : '▼ ') + Math.round(Math.abs(d)) + '%</span>';
  }
  function pintar() {
    var el = screen();
    if (!el) return;
    _mediana = null;
    var r = rango(), todo = base(), t = totales(todo), tp = st.prev ? totales(st.prev.filter(function (f) { return (!st.camion || String(f.truck_id) === st.camion) && (!st.chofer || String(f._driver) === st.chofer) && (!st.pago || f.payment_method === st.pago); })) : null;
    var cuenta = {}; TABS.forEach(function (x) { cuenta[x[0]] = todo.filter(function (f) { return enTab(f, x[0]); }).length; });
    var rows = filas(todo).sort(function (a, b) { return String(b.fuel_date).localeCompare(String(a.fuel_date)) || num(b.fuel_id) - num(a.fuel_id); });
    var O = orden(); if (O) rows = O.apply(rows);
    var visibles = rows;

    var camiones = Object.keys(st.trucks).map(function (id) { return [id, placa(id) + (interno(id) ? ' · ' + interno(id) : '')]; }).sort(function (a, b) { return a[1].localeCompare(b[1], 'es'); });
    var choferes = Object.keys(st.drivers).filter(function (id) { return st.drivers[id]; }).map(function (id) { return [id, st.drivers[id]]; }).sort(function (a, b) { return a[1].localeCompare(b[1], 'es'); });
    var filtrado = st.camion || st.chofer || st.pago || st.query || st.tab !== 'todas';

    var toolbar = '<form class="cbf-toolbar" data-cbf-form aria-label="Filtros">' +
      '<span class="cbf-pgroup">' + select('periodo', 'Período', PERIODOS.map(function (p) { return '<option value="' + p[0] + '"' + (st.periodo === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('')) +
      (st.periodo === 'otro' ? '<input class="cbf-pill-date" type="date" name="desde" aria-label="Desde" value="' + esc(r.desde) + '"><input class="cbf-pill-date" type="date" name="hasta" aria-label="Hasta" value="' + esc(r.hasta) + '">' : '<span class="cbf-rango">' + ico('calendar') + diaCorto(r.desde) + ' – ' + diaCorto(r.hasta) + '</span>') + '</span>' +
      select('camion', 'Camión', opciones(camiones, st.camion, 'Todos los camiones')) +
      select('chofer', 'Chofer', opciones(choferes, st.chofer, 'Todos los choferes')) +
      select('pago', 'Medio de pago', opciones(Object.keys(PAGO).map(function (k) { return [k, PAGO[k]]; }), st.pago, 'Todos los medios')) +
      (filtrado ? '<button type="button" class="cbf-link" data-cbf="limpiar">Limpiar</button>' : '') +
      '<span class="cbf-grow"></span>' +
      '<button type="button" class="ax-btn" data-cbf="excel"' + (!rows.length ? ' disabled' : '') + '>' + ico('download') + ' Exportar Excel</button>' +
      (admin() ? '<button type="button" class="ax-btn ax-btn-primary" data-cbf="nueva">' + ico('plus') + ' Registrar carga</button>' : '') +
      '</form>';

    var flota = totales(st.all.filter(function (f) { return (!st.chofer || String(f._driver) === st.chofer) && (!st.pago || f.payment_method === st.pago); }));
    st._flota = kml(flota);
    var cuerpo;
    if (st.error) cuerpo = '<div class="ax-alert ax-alert-danger" role="alert">' + ico('circle-alert') + '<span>' + esc(st.error) + ' <button type="button" class="ax-btn ax-btn-ghost ax-btn-sm" data-cbf="reintentar">Reintentar</button></span></div>';
    else if (st.cargando && !st.all.length) cuerpo = esqueleto();
    else cuerpo = alerta(todo) + alertaSinCargar() + hero(t, tp, r, todo) + porCamion() + tablaCard(rows, visibles, cuenta);

    var valores = { gasto: t.importe, litros: t.litros, precio: t.litros ? t.importe / t.litros : 0, rinde: kml(t) || 0 };
    el.innerHTML = '<div class="cbf' + (st.cargando ? ' is-cargando' : '') + '"' + (st.cargando ? ' aria-busy="true"' : '') + '>' + toolbar + cuerpo + '</div>';
    despues(el, valores);
  }

  /* Mientras carga por primera vez: la forma de la pantalla con un brillo que pasa. */
  function esqueleto() {
    var b = function (w, h) { return '<i class="cbf-sk" style="width:' + w + ';height:' + h + 'px"></i>'; };
    var fila = '<div class="cbf-sk-fila">' + b('36px', 36) + '<span>' + b('90px', 12) + b('130px', 10) + '</span>' + b('70px', 12) + b('80px', 12) + b('90px', 12) + b('80px', 22) + '</div>';
    return '<div class="cbf-esqueleto" role="status" aria-label="Cargando cargas de combustible">' + b('100%', 38) +
      '<div class="cbf-hero"><div class="cbf-card">' + b('160px', 12) + b('220px', 32) + b('100%', 60) + '</div><div class="cbf-card">' + b('140px', 12) + b('100%', 120) + '</div></div>' +
      '<div class="cbf-card cbf-sk-tabla">' + b('320px', 30) + fila + fila + fila + fila + '</div></div>';
  }

  /* Después de pintar: números que cuentan desde el valor anterior, indicador de pestaña que se desliza,
     tira de camiones con desvanecido en el borde. */
  var FMT = {
    gasto: function (v) { return moneyGrande(v); }, litros: function (v) { return n0(v) + ' L'; },
    precio: function (v) { return v ? money(v) : '—'; }, rinde: function (v) { return v ? f1(v) + ' km/l' : '—'; }
  };
  var _vals = {}, _pill = null;
  function despues(el, valores) {
    var mov = !quieto();
    el.querySelectorAll('[data-tick]').forEach(function (n) {
      var k = n.getAttribute('data-tick'), a = _vals[k], b = valores[k];
      if (mov && a != null && b && Math.abs(a - b) > 1e-6) contar(n, a, b, FMT[k]);
    });
    if (!st.cargando) _vals = valores;
    var tabs = el.querySelector('.cbf-tabs'), on = tabs && tabs.querySelector('.cbf-tab.is-on'), pill = tabs && tabs.querySelector('.cbf-tab-pill');
    if (pill && on) {
      var dest = { x: on.offsetLeft, w: on.offsetWidth };
      if (mov && _pill) { pill.style.transition = 'none'; pill.style.transform = 'translateX(' + _pill.x + 'px)'; pill.style.width = _pill.w + 'px'; pill.getBoundingClientRect(); pill.style.transition = ''; }
      pill.style.transform = 'translateX(' + dest.x + 'px)'; pill.style.width = dest.w + 'px';
      _pill = dest;
    }
    var tira = el.querySelector('.cbf-tira');
    if (tira) { var bordes = function () { tira.classList.toggle('is-ini', tira.scrollLeft > 4); tira.classList.toggle('is-fin', tira.scrollLeft + tira.clientWidth >= tira.scrollWidth - 4); }; tira.addEventListener('scroll', bordes, { passive: true }); bordes(); }
  }
  function contar(n, a, b, fmt) {
    var t0 = performance.now(), dur = 420;
    (function paso(t) {
      var x = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(2, -10 * x);
      n.innerHTML = fmt(a + (b - a) * (x >= 1 ? 1 : e));
      if (x < 1 && n.isConnected) requestAnimationFrame(paso);
    })(t0);
  }

  /* Línea guía del gráfico: sigue al mouse y muestra los dos acumulados y la diferencia. */
  function guia(e) {
    var plot = e.target.closest && e.target.closest('.cbf-plot');
    if (!plot || !st._serie) return;
    var c = plot.querySelector('.cbf-cross'), svg = plot.querySelector('.cbf-svg');
    var S = st._serie, rb = svg.getBoundingClientRect(), pr = plot.getBoundingClientRect();
    var i = Math.round((e.clientX - rb.left) / rb.width * (S.n - 1));
    if (i < 0 || i >= S.act.length) { c.hidden = true; return; }
    var px = rb.left - pr.left + (S.n > 1 ? i / (S.n - 1) : 0) * rb.width;
    var py = function (v) { return rb.top - pr.top + (1 - v / S.max) * rb.height; };
    var va = S.act[i], vp = S.ant ? S.ant[i] || 0 : null;
    c.hidden = false;
    c.querySelector('.cbf-cross-l').style.transform = 'translateX(' + px + 'px)';
    var d1 = c.querySelector('.cbf-cross-d.is-act'), d2 = c.querySelector('.cbf-cross-d.is-ant');
    d1.style.transform = 'translate(' + px + 'px,' + py(va) + 'px)';
    if (vp != null) { d2.hidden = false; d2.style.transform = 'translate(' + px + 'px,' + py(vp) + 'px)'; } else d2.hidden = true;
    var dif = vp != null ? va - vp : null;
    var tip = c.querySelector('.cbf-tip');
    tip.innerHTML = '<b>' + esc(diaCorto(sumarDias(S.desde, i))) + '</b><span><i class="is-act"></i>Este período <em>' + esc(moneyCorto(va)) + '</em></span>' +
      (vp != null ? '<span><i class="is-ant"></i>Período anterior <em>' + esc(moneyCorto(vp)) + '</em></span><span class="cbf-tip-dif ' + (dif > 0 ? 'is-bad' : 'is-ok') + '">Diferencia <em>' + (dif > 0 ? '+' : dif < 0 ? '−' : '') + esc(moneyCorto(Math.abs(dif))) + '</em></span>' : '');
    var izq = px > pr.width * 0.6;
    tip.style.transform = 'translate(' + (izq ? px - tip.offsetWidth - 12 : px + 12) + 'px,' + Math.max(0, py(va) - 40) + 'px)';
  }
  function sinGuia(e) { var p = e.target.closest && e.target.closest('.cbf-plot'); if (p && (!e.relatedTarget || !p.contains(e.relatedTarget))) { var c = p.querySelector('.cbf-cross'); if (c) c.hidden = true; } }


  /* Lo que hay que revisar de cada carga, del más grave al menos grave. */
  var PROBLEMA = {
    dudosa: ['Revisar litros/precio', 'is-bad', 'triangle-alert', 'Litros o precio por litro que no pueden ser (quedan fuera de los totales)'],
    odometro: ['Km no cierra', 'is-warn', 'gauge', 'El km del odómetro baja o salta más de 3.000 km respecto de la carga anterior'],
    sin_km: ['Sin km', 'is-warn', 'gauge', 'Falta el km del odómetro: no se puede calcular el rinde'],
    sin_ticket: ['Sin ticket', 'is-warn', 'receipt', 'Falta la foto del ticket'],
    consumo: ['Consumo alto', 'is-warn', 'fuel', 'Rinde menos del 75 % de lo normal de este camión']
  };
  var ORDEN_PROBLEMA = ['dudosa', 'odometro', 'sin_km', 'sin_ticket', 'consumo'];
  function problemas(f) { var m = motivos(f); return ORDEN_PROBLEMA.filter(function (k) { return m.indexOf(k) >= 0; }); }
  function corregir(f) { return problemas(f).filter(function (k) { return k !== 'consumo'; }); }
  var CORTO = { dudosa: 'litros/precio', odometro: 'km no cierra', sin_km: 'sin km', sin_ticket: 'sin ticket' };

  /* Arriba de todo: cuántas cargas hay que corregir y por qué (cada motivo abre su pestaña). */
  function alerta(todo) {
    var c = {}, total = 0;
    todo.forEach(function (f) { var p = corregir(f); if (p.length) total++; p.forEach(function (k) { c[k] = (c[k] || 0) + 1; }); });
    if (!total) return '<section class="cbf-alerta is-ok" aria-label="Para revisar">' + ico('check') + '<p><b>Todas las cargas del período están completas</b></p></section>';
    var detalle = ORDEN_PROBLEMA.filter(function (k) { return c[k]; }).map(function (k) { return c[k] + ' ' + CORTO[k]; }).join(' · ');
    return '<section class="cbf-alerta" aria-label="Para revisar">' + ico('triangle-alert') +
      '<p><b>' + total + (total === 1 ? ' carga para corregir' : ' cargas para corregir') + '</b><span> · ' + esc(detalle) + '</span></p>' +
      '<button type="button" class="cbf-link" data-cbf="tab" data-k="revisar" data-scroll>Revisar ahora <span aria-hidden="true">→</span></button></section>';
  }

  /* Gasto del período y gasto acumulado contra el período anterior. */
  function hero(t, tp, r, todo) {
    var rinde = kml(t), rindePrev = tp ? kml(tp) : null, pct = t.cargas ? Math.round((t.cargas - t.sinTicket) / t.cargas * 100) : 0;
    var gasto = '<section class="cbf-card cbf-gasto" aria-label="Gasto del período">' +
      '<div class="cbf-gasto-top"><div><small>Gasto en combustible</small>' +
      '<div class="cbf-big-row"><span class="cbf-big" data-tick="gasto" aria-label="' + esc(moneyCorto(t.importe)) + '">' + moneyGrande(t.importe) + '</span>' + (tp ? '<span class="cbf-big-cmp">' + delta(t.importe, tp.importe, true) + '<span>vs. ' + esc(moneyCorto(tp.importe)) + ' el período anterior</span></span>' : '') + '</div>' +
      '</div></div>' +
      '<div class="cbf-stats">' +
        stat('Litros', n0(t.litros) + ' L', t.cargas + ' cargas' + (tp && tp.litros ? deltaTxt(t.litros, tp.litros, true) : ''), true, '', 'litros') +
        stat('Precio por litro', t.litros ? money(t.importe / t.litros) : '—', 'promedio' + (tp && tp.litros ? deltaTxt(t.importe / t.litros, tp.importe / tp.litros, true) : ''), true, '', 'precio') +
        stat('Rinde de la flota', rinde ? f1(rinde) + ' km/l' : '—', 'promedio' + (rindePrev ? deltaTxt(rinde, rindePrev, false) : ''), true, '', 'rinde') +
      '</div>' +
      '<div class="cbf-meta"><div class="cbf-meta-head"><span>Cargas con ticket</span><b>' + (t.cargas - t.sinTicket) + ' / ' + t.cargas + '</b></div>' +
      '<div class="cbf-bar" role="img" aria-label="' + pct + ' % de las cargas tienen ticket"><i style="width:' + pct + '%"></i></div></div>' +
      '</section>';
    return '<div class="cbf-hero">' + gasto + acumulado(r, todo) + '</div>';
  }
  function stat(label, valor, sub, html, extra, tick) { return '<div class="cbf-stat"><small>' + label + '</small><div class="cbf-stat-v"><b' + (tick ? ' data-tick="' + tick + '"' : '') + '>' + esc(valor) + '</b>' + (extra || '') + '</div><span>' + (html ? sub : esc(sub)) + '</span></div>'; }

  function acumulado(r, todo) {
    var n = Math.min(dias(r.desde, r.hasta), 92), largo = dias(r.desde, r.hasta), pd = sumarDias(r.desde, -largo);
    function serie(lista, desde) {
      var porDia = {};
      lista.forEach(function (f) { if (anulada(f) || dudosa(f)) return; var d = String(f.fuel_date).slice(0, 10); porDia[d] = (porDia[d] || 0) + num(f.total_cost); });
      var out = [], s = 0; for (var i = 0; i < n; i++) { s += porDia[sumarDias(desde, i)] || 0; out.push(s); } return out;
    }
    var hasta = hoy() < r.hasta ? dias(r.desde, hoy()) : n;
    var act = serie(todo, r.desde).slice(0, Math.max(1, hasta));
    var prevLista = st.prev ? st.prev.filter(function (f) { return (!st.camion || String(f.truck_id) === st.camion) && (!st.chofer || String(f._driver) === st.chofer) && (!st.pago || f.payment_method === st.pago); }) : null;
    var ant = prevLista ? serie(prevLista, pd) : null;
    var top = Math.max(act[act.length - 1] || 0, ant ? ant[ant.length - 1] || 0 : 0, 1);
    var maxY = Math.ceil(top / escala(top)) * escala(top), paso = maxY / 2, W = 600, H = 120;
    function x(i) { return n > 1 ? i / (n - 1) * W : 0; }
    function y(v) { return H - v / maxY * H; }
    function linea(v) { return v.map(function (val, i) { return x(i).toFixed(1) + ',' + y(val).toFixed(1); }).join(' '); }
    // Curva monótona (no inventa subidas ni bajadas entre días): Fritsch–Carlson.
    function curva(v) {
      var P = v.map(function (val, i) { return [x(i), y(val)]; }), k = P.length;
      if (k < 3) return 'M' + P.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join('L');
      var dx = [], m = [], t = [];
      for (var i = 0; i < k - 1; i++) { dx[i] = P[i + 1][0] - P[i][0]; m[i] = (P[i + 1][1] - P[i][1]) / dx[i]; }
      t[0] = m[0]; t[k - 1] = m[k - 2];
      for (i = 1; i < k - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (dx[i - 1] + dx[i]) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
      var d = 'M' + P[0][0].toFixed(1) + ',' + P[0][1].toFixed(1);
      for (i = 0; i < k - 1; i++) { var h = dx[i] / 3; d += 'C' + (P[i][0] + h).toFixed(1) + ',' + (P[i][1] + t[i] * h).toFixed(1) + ' ' + (P[i + 1][0] - h).toFixed(1) + ',' + (P[i + 1][1] - t[i + 1] * h).toFixed(1) + ' ' + P[i + 1][0].toFixed(1) + ',' + P[i + 1][1].toFixed(1); }
      return d;
    }
    var grid = '', ejes = '';
    for (var g = 0; g <= maxY + 1; g += paso) { grid += '<line x1="0" x2="' + W + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '"/>'; ejes = '<span style="top:' + (y(g) / H * 100).toFixed(2) + '%">' + esc(moneyCorto(g).replace('$ ', '$')) + '</span>' + ejes; }
    var area = act.length > 1 ? '<defs><linearGradient id="cbf-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path class="cbf-area" fill="url(#cbf-grad)" d="' + curva(act) + 'L' + x(act.length - 1).toFixed(1) + ',' + H + 'L0,' + H + 'Z"/>' : '';
    st._serie = { act: act, ant: ant, n: n, max: maxY, desde: r.desde };
    var fin = act[act.length - 1] || 0, finAnt = ant ? ant[Math.min(act.length, ant.length) - 1] || 0 : null;
    var dif = finAnt ? (fin - finAnt) / finAnt * 100 : null;
    var leyenda = '<div class="cbf-leyenda"><span class="is-act">Este período</span>' + (ant ? '<span class="is-ant">Período anterior</span>' : '') + '</div>';
    var resumen = dif == null ? '' : '<p class="cbf-chart-nota">A esta altura del período anterior se llevaban <b>' + esc(moneyCorto(finAnt)) + '</b>: ' + (Math.abs(dif) < 0.5 ? 'igual que ahora.' : (dif > 0 ? 'ahora se gasta <b class="cbf-txt-bad">' + Math.round(dif) + ' % más</b>.' : 'ahora se gasta <b class="cbf-txt-ok">' + Math.round(-dif) + ' % menos</b>.')) + '</p>';
    return '<section class="cbf-card cbf-chart" aria-label="Gasto acumulado">' +
      '<div class="cbf-chart-head"><div><small>Gasto acumulado</small></div>' + leyenda + '</div>' +
      '<div class="cbf-plot" title="' + esc(resumen.replace(/<[^>]+>/g, '')) + '"><div class="cbf-svgbox">' +
      '<svg class="cbf-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Gasto acumulado por día, este período y el anterior"><g class="cbf-grid">' + grid + '</g>' + area +
      (ant ? '<path class="cbf-line-ant" d="' + curva(ant) + '"/>' : '') + '<path class="cbf-line" d="' + curva(act) + '"/></svg>' +
      (act.length ? '<i class="cbf-fin" aria-hidden="true" style="--fx:' + (x(act.length - 1) / W).toFixed(4) + ';--fy:' + (y(fin) / H).toFixed(4) + '"></i>' : '') + '</div>' +
      '<div class="cbf-yaxis" aria-hidden="true">' + ejes + '</div>' +
      '<div class="cbf-cross" hidden aria-hidden="true"><i class="cbf-cross-l"></i><i class="cbf-cross-d is-act"></i><i class="cbf-cross-d is-ant"></i><div class="cbf-tip"></div></div></div>' +
      '<div class="cbf-axis"><span>' + diaCorto(r.desde) + '</span><span>' + diaCorto(sumarDias(r.desde, Math.floor((n - 1) / 2))) + '</span><span>' + diaCorto(sumarDias(r.desde, n - 1)) + '</span></div>' +
      '</section>';
  }
  function escala(v) { var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 2 ? 0.5 : m <= 5 ? 1 : 2) * p; }

  /* Una tarjeta por camión (tocarla filtra): gasto, rinde contra el promedio de la flota y cargas para corregir. */
  function porCamion() {
    var grupos = {}, flota = { km: 0, litrosKm: 0 };
    st.all.forEach(function (f) {
      if ((st.chofer && String(f._driver) !== st.chofer) || (st.pago && f.payment_method !== st.pago)) return;
      (grupos[f.truck_id] = grupos[f.truck_id] || []).push(f);
    });
    // Sin los camiones que no gastaron nada (salvo el elegido), del que más gastó al que menos.
    var ids = Object.keys(grupos).filter(function (id) { return totales(grupos[id]).importe > 0 || st.camion === String(id); })
      .sort(function (a, b) { return (sinCargarDe(b) ? 1 : 0) - (sinCargarDe(a) ? 1 : 0) || totales(grupos[b]).importe - totales(grupos[a]).importe; });
    if (!ids.length) return '';
    ids.forEach(function (id) { var t = totales(grupos[id]); flota.km += t.km; flota.litrosKm += t.litrosKm; });
    var prom = kml(flota);
    return '<section class="cbf-trucks" aria-label="Gasto por camión"><div class="cbf-section-head"><div><h2>Por camión</h2><span>' + 'Tocá un camión para filtrar' + (prom ? ' · promedio flota ' + f1(prom) + ' km/l' : '') + '</span></div>' +
      '<span class="cbf-grow"></span><button type="button" class="cbf-flecha" data-cbf="tira" data-dir="-1" aria-label="Ver camiones anteriores">' + ico('chevron-left') + '</button><button type="button" class="cbf-flecha" data-cbf="tira" data-dir="1" aria-label="Ver más camiones">' + ico('chevron-right') + '</button></div>' +
      '<div class="cbf-tira' + (st.camion ? ' has-on' : '') + '">' + ids.map(function (id) {
      var t = totales(grupos[id]), rinde = kml(t), avisos = grupos[id].filter(function (f) { return corregir(f).length; }).length, on = st.camion === String(id);
      var bajo = rinde && prom && rinde < prom * 0.9, bueno = rinde && prom && rinde >= prom;
      return '<button type="button" class="cbf-truck' + (on ? ' is-on' : '') + '" data-cbf="camion" data-id="' + esc(id) + '" aria-pressed="' + on + '" title="' + esc(n0(t.litros) + ' L · ' + t.cargas + (t.cargas === 1 ? ' carga' : ' cargas') + (on ? ' · tocá de nuevo para ver todos' : ' · tocá para ver sólo sus cargas')) + '">' +
        '<span class="cbf-truck-l1"><b>' + esc(placa(id)) + '</b>' + (interno(id) ? '<small> · ' + esc(interno(id)) + '</small>' : '') + '</span>' +
        '<span class="cbf-truck-l2"><span class="cbf-truck-money">' + esc(moneyCorto(t.importe)) + '</span><span class="cbf-truck-kml' + (bajo ? ' is-bajo' : bueno ? ' is-bueno' : '') + (rinde ? '' : ' is-nada') + '">' + (rinde ? f1(rinde) + ' km/l' : 'sin rinde') + '</span>' +
        '<span class="cbf-truck-alert' + (avisos ? '' : ' is-ok') + '" title="' + (avisos ? avisos + (avisos === 1 ? ' carga para corregir' : ' cargas para corregir') : 'Todo en orden') + '">' + (avisos || '') + '</span></span>' +
        (sinCargarDe(id) ? '<span class="cbf-truck-sin" title="' + esc('Tuvo ' + sinCargarDe(id).jornadas + (sinCargarDe(id).jornadas === 1 ? ' jornada' : ' jornadas') + ' desde la última carga') + '">' + ico('fuel') + ' Sin cargar ' + esc(haceTxt(sinCargarDe(id))) + '</span>' : '') +
        '' +
        '</button>';
    }).join('') + '</div></section>';
  }

  /* ── Columnas de la tabla (como en Servicios): orden tocando el título, ocultar/mover columnas por usuario ── */
  var COLS = [
    ['camion', 'Camión y chofer', 'cbf-c-who'], ['fecha', 'Fecha y estación', 'cbf-c-fecha'], ['litros', 'Litros', 'cbf-c-litros'],
    ['importe', 'Importe', 'cbf-c-importe'], ['odometro', 'Odómetro', 'cbf-c-km'], ['rinde', 'Rinde', 'cbf-c-rinde'], ['estado', 'Estado', 'cbf-c-estado']
  ];
  var COL_KEYS = COLS.map(function (c) { return c[0]; }), COL_LABEL = {}; COLS.forEach(function (c) { COL_LABEL[c[0]] = c[1]; });
  var VISTA_KEY = 'combustible_cargas', VISTA_LOCAL = 'auxilios.combustible.columnas.v1';
  function vistaNormal(v) {
    if (!v || !Array.isArray(v.order)) return null;
    var order = v.order.filter(function (k) { return COL_KEYS.indexOf(k) >= 0; });
    COL_KEYS.forEach(function (k) { if (order.indexOf(k) < 0) order.push(k); });
    var hidden = {}; COL_KEYS.forEach(function (k) { if (v.hidden && v.hidden[k] === true) hidden[k] = true; });
    return { order: order, hidden: hidden };
  }
  function vista() {
    if (!st._vista) { try { st._vista = vistaNormal(JSON.parse(localStorage.getItem(VISTA_LOCAL) || 'null')); } catch (e) { st._vista = null; } }
    return st._vista || { order: COL_KEYS.slice(), hidden: {} };
  }
  function uid() { return (typeof PERFIL_USUARIO !== 'undefined' && PERFIL_USUARIO && PERFIL_USUARIO.user_id) || (typeof USUARIO_ACTUAL !== 'undefined' && USUARIO_ACTUAL && USUARIO_ACTUAL.id) || null; }
  async function traerVista() {
    if (st._vistaRemota || !db() || !uid()) return;
    st._vistaRemota = true;
    try {
      var r = await db().from('user_view_preferences').select('preferences').eq('user_id', uid()).eq('view_key', VISTA_KEY).maybeSingle();
      var v = r && !r.error ? vistaNormal(r.data && r.data.preferences) : null;
      if (v) { st._vista = v; try { localStorage.setItem(VISTA_LOCAL, JSON.stringify(v)); } catch (e) {} pintar(); }
    } catch (e) { console.warn('[combustible] vista', e); }
  }
  async function guardarVista(v) {
    st._vista = v; try { localStorage.setItem(VISTA_LOCAL, JSON.stringify(v)); } catch (e) {}
    pintar();
    if (!db() || !uid()) return;
    try { await db().from('user_view_preferences').upsert({ user_id: uid(), view_key: VISTA_KEY, preferences: v, updated_at: new Date().toISOString() }, { onConflict: 'user_id,view_key' }); }
    catch (e) { console.warn('[combustible] guardar vista', e); }
  }
  function columnas() { var v = vista(); return v.order.filter(function (k) { return !v.hidden[k]; }); }
  function estadoTxt(f) { if (anulada(f)) return 'Anulada'; var p = problemas(f); return p.length ? PROBLEMA[p[0]][0] : 'Completa'; }
  function orden() {
    var T = global.AuxiliosTableSort;
    if (!T) return null;
    if (!st._orden) st._orden = T.create({
      id: 'combustible-cargas', defaultKey: 'fecha', defaultDir: 'desc', onChange: function () { pintar(); },
      fields: {
        camion: { label: 'Camión', type: 'text', get: function (f) { return placa(f.truck_id); } },
        fecha: { label: 'Fecha', type: 'date', get: function (f) { return String(f.fuel_date || '').slice(0, 10) + 'T12:00:00'; } },
        litros: { label: 'Litros', type: 'number', get: function (f) { return num(f.liters); } },
        importe: { label: 'Importe', type: 'number', get: function (f) { return num(f.total_cost); } },
        odometro: { label: 'Odómetro', type: 'number', get: function (f) { return f.km_at_load == null ? null : num(f.km_at_load); } },
        rinde: { label: 'Rinde', type: 'number', get: function (f) { var r = st.rinde[f.fuel_id]; return r && r.kml != null ? r.kml : null; } },
        estado: { label: 'Estado', type: 'text', get: estadoTxt }
      }
    });
    return st._orden;
  }
  function abrirVista() {
    var v = vista(); st._borrador = { order: v.order.slice(), hidden: Object.assign({}, v.hidden) };
    var back = document.getElementById('cbf-vista');
    if (!back) { document.body.insertAdjacentHTML('beforeend', '<div class="cbf-vista-back" id="cbf-vista" hidden><div class="cbf-vista" role="dialog" aria-modal="true" aria-labelledby="cbf-vista-t"><header><div><b id="cbf-vista-t">Personalizar columnas</b><small>Elegí qué columnas ver y en qué orden. Se guarda sólo para vos.</small></div><button type="button" class="cbf-icon" data-cbfv="cerrar" aria-label="Cerrar">' + ico('x') + '</button></header><div class="cbf-vista-body"></div><footer><button type="button" class="ax-btn" data-cbfv="todas">Mostrar todas</button><button type="button" class="ax-btn ax-btn-primary" data-cbfv="guardar">Guardar para mí</button></footer></div></div>'); back = document.getElementById('cbf-vista'); back.addEventListener('click', onVista); back.addEventListener('change', onVista); back.addEventListener('keydown', function (e) { if (e.key === 'Escape') cerrarVista(); }); }
    pintarVista(); back.hidden = false; var b = back.querySelector('[data-cbfv="guardar"]'); if (b) b.focus();
  }
  function pintarVista() {
    var d = st._borrador, body = document.querySelector('#cbf-vista .cbf-vista-body'); if (!d || !body) return;
    body.innerHTML = d.order.map(function (k, i) {
      return '<div class="cbf-vista-row" data-drag-key="' + k + '">' + (global.AxDragSort ? global.AxDragSort.grip : '') + '<div><b>' + esc(COL_LABEL[k]) + '</b><small>' + (d.hidden[k] ? 'Oculta' : 'Visible') + '</small></div>' +
        '<label class="ax-switch" aria-label="Mostrar ' + esc(COL_LABEL[k]) + '"><input type="checkbox" data-cbfv="ver" data-k="' + k + '"' + (d.hidden[k] ? '' : ' checked') + '></label>' +
        '<span class="cbf-vista-mover"><button type="button" class="cbf-icon" data-cbfv="subir" data-k="' + k + '" aria-label="Subir ' + esc(COL_LABEL[k]) + '"' + (i === 0 ? ' disabled' : '') + '>' + ico('chevron-down') + '</button><button type="button" class="cbf-icon" data-cbfv="bajar" data-k="' + k + '" aria-label="Bajar ' + esc(COL_LABEL[k]) + '"' + (i === d.order.length - 1 ? ' disabled' : '') + '>' + ico('chevron-down') + '</button></span></div>';
    }).join('');
    if (global.AxDragSort) global.AxDragSort.attach(body, { onMove: function (key, to) { global.AxDragSort.reorder(st._borrador.order, key, to); pintarVista(); } });
  }
  function cerrarVista() { var b = document.getElementById('cbf-vista'); if (b) b.hidden = true; st._borrador = null; var o = screen() && screen().querySelector('[data-cbf="columnas"]'); if (o) o.focus({ preventScroll: true }); }
  function onVista(e) {
    var b = e.target.closest('[data-cbfv]'); if (!b) { if (e.type === 'click' && e.target.id === 'cbf-vista') cerrarVista(); return; }
    var a = b.getAttribute('data-cbfv'), k = b.getAttribute('data-k'), d = st._borrador; if (!d) return;
    if (e.type === 'change' && a === 'ver') { d.hidden[k] = !b.checked; if (COL_KEYS.every(function (x) { return d.hidden[x]; })) d.hidden[k] = false; return pintarVista(); }
    if (e.type !== 'click') return;
    if (a === 'cerrar') return cerrarVista();
    if (a === 'subir' || a === 'bajar') { var i = d.order.indexOf(k), j = i + (a === 'subir' ? -1 : 1); if (j < 0 || j >= d.order.length) return; d.order.splice(i, 1); d.order.splice(j, 0, k); pintarVista(); var n = document.querySelector('#cbf-vista [data-cbfv="' + a + '"][data-k="' + k + '"]'); if (n && !n.disabled) n.focus(); return; }
    if (a === 'todas') { d.order = COL_KEYS.slice(); d.hidden = {}; return pintarVista(); }
    if (a === 'guardar') { var v = { order: d.order.slice(), hidden: Object.assign({}, d.hidden) }; cerrarVista(); guardarVista(v); notify('Columnas guardadas', 'success'); }
  }

  /* La tabla: pestañas como filtro rápido, búsqueda, orden por columna y scroll propio con el título fijo. */
  function tablaCard(rows, visibles, cuenta) {
    var tabs = '<div class="cbf-tabs" role="tablist" aria-label="Qué cargas ver"><span class="cbf-tab-pill" aria-hidden="true"></span>' + TABS.map(function (x) {
      if (!cuenta[x[0]] && x[0] !== 'todas' && x[0] !== st.tab) return '';
      var on = st.tab === x[0], warn = x[0] === 'revisar';
      return '<button type="button" role="tab" class="cbf-tab' + (on ? ' is-on' : '') + (warn ? ' is-warn' : '') + '" aria-selected="' + on + '" data-cbf="tab" data-k="' + x[0] + '">' + x[1] + ' <span>' + cuenta[x[0]] + '</span></button>';
    }).join('') + '</div>';
    var buscar = '<form class="cbf-search" data-cbf-form role="search">' + ico('search') + '<input type="search" name="query" aria-label="Buscar carga" placeholder="Buscar patente, chofer o estación" value="' + esc(st.query) + '"></form>';
    var O = orden(), cols = columnas();
    var head = cols.map(function (k) { var c = COLS[COL_KEYS.indexOf(k)]; return O ? O.th(k, c[1], { className: c[2] }) : '<th class="' + c[2] + '">' + esc(c[1]) + '</th>'; }).join('') + '<th class="ax-r cbf-c-acc">Acciones</th>';
    var lista = visibles.length ? '<div class="cbf-table-wrap"><table class="cbf-table" data-cols="' + cols.length + '"><thead><tr>' + head +
      '</tr></thead><tbody>' + visibles.map(function (f) { return fila(f, cols); }).join('') + '</tbody></table></div>' +
      '<div class="cbf-more"><span>' + rows.length + (rows.length === 1 ? ' carga' : ' cargas') + (O && !O.state.isDefault ? ' · ordenadas por ' + esc(O.describe()) : '') + '</span></div>'
      : '<div class="cbf-vacio">' + (st.tab === 'todas' ? 'No hay cargas con estos filtros.' : 'No hay cargas en «' + esc((TABS.filter(function (x) { return x[0] === st.tab; })[0] || [])[1]) + '». ') + '</div>';
    var chip = st.camion ? '<button type="button" class="cbf-filtro" data-cbf="camion" data-id="' + esc(st.camion) + '" aria-label="' + esc('Quitar el filtro ' + placa(st.camion)) + '">Filtrando: <b>' + esc(placa(st.camion)) + '</b>' + ico('x') + '</button>' : '';
    var personalizar = '<button type="button" class="cbf-icon cbf-cols" data-cbf="columnas" title="Personalizar columnas" aria-label="Personalizar columnas">' + ico('sliders-horizontal') + '</button>';
    return '<section class="cbf-list" aria-label="Cargas"><h2 class="cbf-list-t">Cargas</h2><div class="cbf-list-head">' + chip + tabs + buscar + personalizar + '</div>' + (O ? O.mobile({ className: 'cbf-sort-mobile' }) : '') + '<div class="cbf-tablebox">' + lista + '</div></section>';
  }

  function fila(f, cols) {
    cols = cols || COL_KEYS;
    var E = global.AuxiliosFuelEfficiency, r = st.rinde[f.fuel_id] || {}, m = motivos(f), p = problemas(f), prom = st.prom[f.truck_id], nombre = chofer(f);
    var rinde, alto = m.indexOf('consumo') >= 0;
    var fl = st._flota, tonoK = r.kml == null || !fl ? '' : r.kml >= fl ? ' is-bueno' : r.kml < fl * 0.9 ? ' is-bajo' : '';
    if (r.kml != null) rinde = '<b class="cbf-kml' + tonoK + '" title="' + esc((alto ? 'Consumo alto. ' : '') + (prom ? 'Lo normal de este camión: ' + f1(prom) + ' km/l. ' : '') + (fl ? 'Promedio de la flota: ' + f1(fl) + ' km/l' : '')) + '">' + f1(r.kml) + '</b>';
    else rinde = '<span class="cbf-muted" title="' + esc(E && E.MENSAJES[r.razon] || '') + '">—</span>';
    var estado;
    if (anulada(f)) estado = '<span class="cbf-pill is-muted">' + ico('ban') + ' Anulada</span>' + (f.void_reason ? '<small class="cbf-clip" title="' + esc(f.void_reason) + '">' + esc(f.void_reason) + '</small>' : '');
    else if (p.length) {
      var k = PROBLEMA[p[0]];
      estado = '<span class="cbf-pill ' + k[1] + '" title="' + esc(p.map(function (x) { return PROBLEMA[x][0]; }).join(' · ')) + '">' + ico(k[1] === 'is-bad' ? 'circle-alert' : 'triangle-alert') + ' ' + k[0] + (p.length > 1 ? ' <i class="cbf-mas">+' + (p.length - 1) + '</i>' : '') + '</span>';
    } else estado = '<span class="cbf-pill is-ok">' + ico('check') + ' Completa</span>';
    var acciones = '';
    if (!anulada(f) && f.ticket_path) acciones += '<button type="button" class="cbf-icon" title="Ver ticket" aria-label="Ver ticket" data-fuelt-view="' + esc(f.ticket_path) + '" data-fuelt-mime="' + esc(f.ticket_mime || '') + '" data-fuel-id="' + esc(f.fuel_id) + '" data-log-id="' + esc(f.log_id || '') + '" data-truck-id="' + esc(f.truck_id) + '">' + ico('receipt') + '</button>';
    else if (!anulada(f) && admin()) acciones += '<button type="button" class="cbf-icon is-warn" title="Adjuntar ticket" aria-label="Adjuntar ticket" data-fuelt-pick data-fuel-id="' + esc(f.fuel_id) + '" data-log-id="' + esc(f.log_id || '') + '" data-truck-id="' + esc(f.truck_id) + '">' + ico('upload') + '</button>';
    if (admin()) acciones += anulada(f) ? icono('restaurar', 'Restaurar carga', 'rotate-ccw', f) : icono('editar', 'Editar carga', 'pencil', f) + icono('anular', 'Anular carga', 'circle-x', f);
    var grave = p.length && PROBLEMA[p[0]][1] === 'is-bad';
    var celdas = {
      camion: '<td data-label="Camión" class="cbf-c-who"><div class="cbf-who"><span class="cbf-l"><b>' + esc(placa(f.truck_id)) + '</b><small>' + esc(nombre || 'Sin chofer') + '</small></span></div></td>',
      fecha: '<td data-label="Fecha" class="cbf-c-fecha"><span class="cbf-l" title="' + esc(f.gas_station || '') + '"><b class="cbf-fecha">' + diaCorto(f.fuel_date) + '</b><small>' + esc(titulo(f.gas_station) || 'Sin estación') + '</small></span></td>',
      litros: '<td data-label="Litros" class="ax-num cbf-c-litros"><span class="cbf-l"><b>' + lts(f.liters) + ' L</b><small' + (m.indexOf('dudosa') >= 0 ? ' class="cbf-bad"' : '') + '>' + precio(f.price_per_liter) + '/L</small></span></td>',
      importe: '<td data-label="Importe" class="ax-num cbf-c-importe"><span class="cbf-l"><b>' + money(f.total_cost) + '</b><small>' + esc([PAGO[f.payment_method] || f.payment_method, f.payment_app].filter(Boolean).join(' ') || '—') + '</small></span></td>',
      odometro: '<td data-label="Odómetro" class="ax-num cbf-c-km"><span class="cbf-l">' + (f.km_at_load != null ? '<b>' + n0(f.km_at_load) + ' km</b>' : '<span class="cbf-muted">—</span>') + '<small>' + (r.km ? '+' + n0(r.km) + ' km' : '—') + '</small></span></td>',
      rinde: '<td data-label="Rinde" class="ax-num cbf-c-rinde">' + rinde + '</td>',
      estado: '<td data-label="Estado" class="cbf-c-estado">' + estado + '</td>'
    };
    return '<tr class="cbf-fila' + (grave ? ' is-bad' : '') + (anulada(f) ? ' is-void' : '') + '" data-cbf-fila="' + esc(f.fuel_id) + '" tabindex="0" aria-label="' + esc('Ver detalle de la carga de ' + placa(f.truck_id) + ' del ' + diaCorto(f.fuel_date)) + '">' +
      cols.map(function (k) { return celdas[k] || ''; }).join('') +
      '<td data-label="Acciones" class="cbf-c-acc"><div class="cbf-actions">' + acciones + '</div></td></tr>';
  }
  function icono(a, label, ic, f) { return '<button type="button" class="cbf-icon" title="' + label + '" aria-label="' + label + '" data-cbf="' + a + '" data-id="' + esc(f.fuel_id) + '" data-truck="' + esc(f.truck_id) + '">' + ico(ic) + '</button>'; }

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

  /* Detalle de una carga: el panel sale de la fila y se expande (en el celular sube desde abajo),
     como un «morphing dialog». Con «reducir movimiento» se abre sin animación. */
  var _det = null;
  function porId(id) { for (var i = 0; i < st.all.length; i++) if (String(st.all[i].fuel_id) === String(id)) return st.all[i]; return null; }
  function dato(label, valor, sub) { return '<div class="cbf-dato"><small>' + label + '</small><b>' + valor + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>'; }
  function detalleHtml(f) {
    var r = st.rinde[f.fuel_id] || {}, p = problemas(f), prom = st.prom[f.truck_id], E = global.AuxiliosFuelEfficiency;
    var estado = anulada(f) ? '<span class="cbf-pill is-muted">' + ico('ban') + ' Anulada' + (f.void_reason ? ': ' + esc(f.void_reason) : '') + '</span>'
      : p.length ? p.map(function (k) { return '<span class="cbf-pill ' + PROBLEMA[k][1] + '" title="' + esc(PROBLEMA[k][3]) + '">' + ico(PROBLEMA[k][2]) + ' ' + PROBLEMA[k][0] + '</span>'; }).join('')
      : '<span class="cbf-pill is-ok">' + ico('check') + ' Completa</span>';
    var explica = p.map(function (k) { return '<li>' + esc(PROBLEMA[k][3]) + '</li>'; }).join('');
    var acciones = '';
    if (!anulada(f) && f.ticket_path) acciones += '<button type="button" class="ax-btn" data-fuelt-view="' + esc(f.ticket_path) + '" data-fuelt-mime="' + esc(f.ticket_mime || '') + '" data-fuel-id="' + esc(f.fuel_id) + '" data-log-id="' + esc(f.log_id || '') + '" data-truck-id="' + esc(f.truck_id) + '">' + ico('receipt') + ' Ver ticket</button>';
    else if (!anulada(f) && admin()) acciones += '<button type="button" class="ax-btn ax-btn-primary" data-fuelt-pick data-fuel-id="' + esc(f.fuel_id) + '" data-log-id="' + esc(f.log_id || '') + '" data-truck-id="' + esc(f.truck_id) + '">' + ico('upload') + ' Adjuntar ticket</button>';
    if (admin()) acciones += anulada(f) ? '<button type="button" class="ax-btn" data-cbf="restaurar" data-id="' + esc(f.fuel_id) + '" data-truck="' + esc(f.truck_id) + '">' + ico('rotate-ccw') + ' Restaurar</button>'
      : '<button type="button" class="ax-btn" data-cbf="editar" data-id="' + esc(f.fuel_id) + '" data-truck="' + esc(f.truck_id) + '">' + ico('pencil') + ' Corregir datos</button><button type="button" class="ax-btn ax-btn-ghost cbf-peligro" data-cbf="anular" data-id="' + esc(f.fuel_id) + '" data-truck="' + esc(f.truck_id) + '">' + ico('ban') + ' Anular</button>';
    return '<div class="cbf-det-head">' + badge(f.truck_id) + '<div><h3 id="cbf-det-t">' + esc(placa(f.truck_id)) + (interno(f.truck_id) ? ' <small>' + esc(interno(f.truck_id)) + '</small>' : '') + '</h3>' +
      '<p>' + esc(chofer(f) || 'Sin chofer') + ' · ' + esc(diaCorto(f.fuel_date)) + ' · ' + esc(f.gas_station || 'Sin estación') + '</p></div>' +
      '<button type="button" class="cbf-icon cbf-det-x" data-cbf-cerrar-det aria-label="Cerrar">' + ico('x') + '</button></div>' +
      '<div class="cbf-det-body"><div class="cbf-det-estado">' + estado + '</div>' + (explica ? '<ul class="cbf-det-explica">' + explica + '</ul>' : '') +
      '<div class="cbf-det-importe"><small>Importe</small><b>' + money(f.total_cost) + '</b><span>' + esc([PAGO[f.payment_method] || f.payment_method, f.payment_app].filter(Boolean).join(' · ') || 'Sin medio de pago') + '</span></div>' +
      '<div class="cbf-det-grid">' +
        dato('Litros', lts(f.liters) + ' L') +
        dato('Precio por litro', precio(f.price_per_liter), p.indexOf('dudosa') >= 0 && mediana() ? 'Lo habitual: ' + money(mediana()) : '') +
        dato('Odómetro', f.km_at_load != null ? n0(f.km_at_load) + ' km' : '—', r.km ? '+' + n0(r.km) + ' km desde la carga anterior' : '') +
        dato('Rinde', r.kml != null ? f1(r.kml) + ' km/l' : '—', r.kml != null ? (prom ? 'Lo normal de este camión: ' + f1(prom) + ' km/l' : '') : esc(E && E.MENSAJES[r.razon] || '')) +
      '</div><p class="cbf-det-id">Carga #' + esc(f.fuel_id) + (f.log_id ? ' · jornada #' + esc(f.log_id) : '') + '<span class="cbf-det-teclas"><kbd>↑</kbd><kbd>↓</kbd> otra carga · <kbd>Esc</kbd> cerrar</span></p></div>' +
      (acciones ? '<div class="cbf-det-foot">' + acciones + '</div>' : '');
  }
  function quieto() { return global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function detalle(id, fila) {
    var f = porId(id);
    if (!f) return;
    cerrarDetalle(true);
    var back = document.createElement('div'); back.className = 'cbf-det-back';
    var panel = document.createElement('div'); panel.className = 'cbf-det'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'cbf-det-t');
    panel.innerHTML = detalleHtml(f);
    back.appendChild(panel); document.body.appendChild(back);
    _det = { back: back, panel: panel, fila: fila, id: id };
    back.addEventListener('click', function (e) {
      if (e.target === back || e.target.closest('[data-cbf-cerrar-det]')) return cerrarDetalle();
      var b = e.target.closest('[data-cbf]');
      if (b) { cerrarDetalle(true); onClick({ target: b }); }
      else if (e.target.closest('[data-fuelt-view],[data-fuelt-pick]')) setTimeout(function () { cerrarDetalle(true); }, 0);
    });
    document.addEventListener('keydown', teclaDetalle);
    var x = panel.querySelector('[data-cbf-cerrar-det]'); if (x) x.focus({ preventScroll: true });
    if (quieto() || !fila || !panel.animate) return;
    var a = fila.getBoundingClientRect(), b = panel.getBoundingClientRect();
    var desde = 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + (a.width / b.width) + ',' + (a.height / b.height) + ')';
    panel.style.transformOrigin = '0 0';
    // Resorte aproximado (stiffness 200, damping 24): sale de la fila y se asienta con un leve rebote.
    panel.animate([{ transform: desde, opacity: 0.4, borderRadius: '10px' }, { transform: 'none', opacity: 1 }], { duration: 460, easing: 'cubic-bezier(.22,1.18,.36,1)' });
    Array.prototype.forEach.call(panel.children, function (c, i) { c.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 120 + i * 50, easing: 'ease-out', fill: 'backwards' }); });
    back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  }
  function teclaDetalle(e) {
    if (!_det) return;
    if (e.key === 'Escape') { e.preventDefault(); return cerrarDetalle(); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) { e.preventDefault(); return pasar(e.key === 'ArrowDown' ? 1 : -1); }
    if (e.key === 'Tab') {
      var foco = _det.panel.querySelectorAll('button, [href], input, [tabindex]:not([tabindex="-1"])');
      if (!foco.length) return;
      var primero = foco[0], ultimo = foco[foco.length - 1];
      if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    }
  }
  /* ↑ ↓ dentro del detalle: la carga anterior o siguiente de la lista que se está viendo. */
  function pasar(dir) {
    var filas = screen() ? Array.prototype.slice.call(screen().querySelectorAll('[data-cbf-fila]')) : [];
    var i = filas.findIndex(function (x) { return x.getAttribute('data-cbf-fila') === String(_det.id); }), sig = filas[i + dir];
    if (!sig) return;
    var f = porId(sig.getAttribute('data-cbf-fila'));
    if (!f) return;
    _det.id = sig.getAttribute('data-cbf-fila'); _det.fila = sig;
    _det.panel.innerHTML = detalleHtml(f);
    sig.scrollIntoView({ block: 'nearest' });
    var x = _det.panel.querySelector('[data-cbf-cerrar-det]'); if (x) x.focus({ preventScroll: true });
    if (!quieto() && _det.panel.animate) Array.prototype.forEach.call(_det.panel.children, function (c) { c.animate([{ opacity: 0, transform: 'translateY(' + (dir * 10) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.16,1,.3,1)' }); });
  }
  function cerrarDetalle(ya) {
    if (!_det) return;
    var d = _det; _det = null;
    document.removeEventListener('keydown', teclaDetalle);
    var fila = screen() && screen().querySelector('[data-cbf-fila="' + d.id + '"]');
    function fin() { d.back.remove(); if (!ya && fila) fila.focus({ preventScroll: true }); }
    if (ya || quieto() || !fila || !d.panel.animate) return fin();
    var a = fila.getBoundingClientRect(), b = d.panel.getBoundingClientRect();
    var hacia = 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + (a.width / b.width) + ',' + (a.height / b.height) + ')';
    d.panel.animate([{ transform: 'none', opacity: 1 }, { transform: hacia, opacity: 0 }], { duration: 240, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
    d.back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }).onfinish = fin;
  }

  function activa() { var s = screen(); return !!(s && s.classList.contains('active')); }

  function onClick(e) {
    var b = e.target.closest('[data-cbf]');
    if (!b) {
      var tr = e.target.closest('[data-cbf-fila]');
      if (tr && !e.target.closest('button, a, input, select, [data-fuelt-view], [data-fuelt-pick]')) detalle(tr.getAttribute('data-cbf-fila'), tr);
      return;
    }
    if (b.disabled) return;
    var a = b.getAttribute('data-cbf');
    if (a === 'tab') { var bajar = b.hasAttribute('data-scroll'); st.tab = b.getAttribute('data-k'); st.page = 1; pintar(); var l = bajar && screen() && screen().querySelector('.cbf-list'); if (l) l.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (a === 'camion') { var c = b.getAttribute('data-id'); st.camion = st.camion === c ? '' : c; st.page = 1; return pintar(); }
    if (a === 'mas') { st.page++; return pintar(); }
    if (a === 'columnas') return abrirVista();
    if (a === 'tira') { var t = screen() && screen().querySelector('.cbf-tira'); if (t) t.scrollBy({ left: Number(b.getAttribute('data-dir')) * t.clientWidth * 0.8, behavior: quieto() ? 'auto' : 'smooth' }); return; }
    if (a === 'limpiar') { st.camion = st.chofer = st.pago = st.query = ''; st.tab = 'todas'; st.page = 1; return pintar(); }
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
    // En la barra de Administración va en el bloque de la flota, después de Mantenimiento.
    var ancla = document.getElementById('nav-mantenimiento');
    var bottom = document.querySelector('.sidenav .nav-bottom');
    if (ancla && ancla.classList.contains('aux-top-nav')) {
      ancla.insertAdjacentHTML('afterend', html);
      document.getElementById('nav-combustible').classList.add('aux-top-nav');
    } else if (bottom) bottom.insertAdjacentHTML('beforebegin', html);
    var content = document.querySelector('.content');
    if (content) content.insertAdjacentHTML('beforeend', '<div class="screen" id="screen-combustible"></div>');
    var s = screen();
    if (s) { s.addEventListener('pointermove', guia); s.addEventListener('pointerout', sinGuia); s.addEventListener('keydown', function (e) { var tr = e.target.closest && e.target.closest('[data-cbf-fila]'); if (tr && e.target === tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); detalle(tr.getAttribute('data-cbf-fila'), tr); } }); s.addEventListener('click', onClick); s.addEventListener('input', onInput); s.addEventListener('change', onChange); s.addEventListener('scroll', function (e) { var w = e.target; if (w && w.classList && w.classList.contains('cbf-table-wrap')) { w.classList.toggle('is-scrolled-y', w.scrollTop > 0); w.classList.toggle('is-scrolled', w.scrollLeft > 0); } }, { capture: true, passive: true }); }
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
    global.addEventListener('auxilios:fuel-changed', function () { cerrarDetalle(true); if (activa()) cargar(); });
    var n = 0, timer = setInterval(function () { applyRole(); if (rol() || ++n > 40) clearInterval(timer); }, 250);
  }

  global.AuxCombustibleFlota = {
    abrir: function () { if (typeof global.goTo === 'function') global.goTo('combustible'); },
    abrirCarga: abrirCarga,
    recargar: cargar,
    _test: { sinCargar: sinCargar, dudosa: dudosa, motivos: motivos, totales: totales, rango: rango, st: st, resetMediana: function () { _mediana = null; } }
  };
  if (typeof document !== 'undefined') {
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init, { once: true }) : init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
