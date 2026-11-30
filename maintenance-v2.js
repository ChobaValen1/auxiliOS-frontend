/* Mantenimiento v2: todos los arreglos de cada camión con la ficha estándar
   (FICHA-ESTANDAR.md, acordada con Valentin el 2026-11-30).
   - Administración y Supervisión: pantalla "Mantenimiento" (barra lateral).
   - Chofer: carga desde la tarjeta Mantenimiento del Camión y ve los arreglos
     del camión; los montos ajenos llegan vacíos desde el servidor.
   - Configuración > Mantenimiento: listas de talleres, sistemas y trabajos.
   Todo pasa por las RPC maint_* (migración 20261130150000). */
(function (global) {
  'use strict';

  var KINDS = [['service', 'Service'], ['reparacion', 'Reparación'], ['control', 'Control'], ['neumaticos', 'Neumáticos'], ['siniestro', 'Siniestro']];
  var STATUSES = [['reportado', 'Reportado'], ['en_taller', 'En taller'], ['resuelto', 'Resuelto'], ['cancelado', 'Cancelado']];
  var POSITIONS = [['', 'Sin posición'], ['delantero', 'Delantero'], ['trasero', 'Trasero'], ['del_izq', 'Delantero izq.'], ['del_der', 'Delantero der.'], ['tras_izq', 'Trasero izq.'], ['tras_der', 'Trasero der.'], ['todas', 'Todas']];
  var POSITION_SYSTEMS = ['frenos', 'neumaticos', 'suspension'];
  var BUCKET = 'maintenance-receipts', MAX_FILE = 10 * 1024 * 1024;
  var KM_SALTO = 2000;

  var S = {
    catalog: null, catalogAt: 0, repairs: [], alerts: [], loading: false, error: '',
    period: '', q: '', chip: 'todos', truck: '', selected: null,
    form: null, saving: false, kmOk: false, cfgSystem: ''
  };

  function db() { try { return _db; } catch (e) { return null; } }
  function role() {
    try { return String((PERFIL_USUARIO && ((PERFIL_USUARIO.roles && PERFIL_USUARIO.roles.name) || PERFIL_USUARIO.role)) || '').toLowerCase(); } catch (e) { return ''; }
  }
  function uid() { try { return (PERFIL_USUARIO && PERFIL_USUARIO.user_id) || null; } catch (e) { return null; } }
  function isAdmin() { return role() === 'administracion'; }
  function canRead() { return ['administracion', 'supervision', 'chofer'].indexOf(role()) >= 0; }
  function canWrite() { return ['administracion', 'chofer'].indexOf(role()) >= 0; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ico(n) { return '<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#' + n + '"/></svg>'; }
  function money(v) { return v == null || v === '' ? '—' : '$' + Math.round(Number(v)).toLocaleString('es-AR'); }
  function num(v) { return v == null || v === '' ? '—' : Number(v).toLocaleString('es-AR'); }
  function hoy() { return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }); }
  function fecha(d, largo) {
    if (!d) return '—';
    var p = String(d).slice(0, 10).split('-');
    return largo ? p[2] + '/' + p[1] + '/' + p[0] : p[2] + '/' + p[1];
  }
  function label(list, v) { var x = list.find(function (i) { return i[0] === v; }); return x ? x[1] : v || '—'; }
  function notify(msg, type) { if (typeof toast === 'function') toast(msg, type || 'success'); }
  function open(id) { if (typeof openModal === 'function') openModal(id); else document.getElementById(id) && document.getElementById(id).classList.add('open'); }
  function close(id) { if (typeof closeModal === 'function') closeModal(id); else document.getElementById(id) && document.getElementById(id).classList.remove('open'); }
  function errMsg(e) {
    var m = (e && (e.message || e.details)) || 'Error inesperado';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sin conexión. Probá de nuevo cuando tengas señal.';
    if (/maint_[a-z_]+_v1|could not find the function|PGRST202/i.test(m)) return 'Falta actualizar la base de datos para Mantenimiento.';
    return m;
  }
  async function rpc(name, args) {
    var q = db();
    if (!q) throw new Error('Sin conexión con la base');
    var r = await q.rpc(name, args || {});
    if (r.error) throw r.error;
    return r.data;
  }

  // ── Datos ──────────────────────────────────────────────────────────────
  async function loadCatalog(force) {
    if (!force && S.catalog && Date.now() - S.catalogAt < 5 * 60 * 1000) return S.catalog;
    S.catalog = await rpc('maint_catalog_v1');
    S.catalogAt = Date.now();
    return S.catalog;
  }
  function cat() { return S.catalog || { workshops: [], systems: [], jobs: [], trucks: [], plans: [] }; }
  function sysById(id) { return cat().systems.find(function (s) { return String(s.system_id) === String(id); }) || null; }
  function jobById(id) { return cat().jobs.find(function (j) { return String(j.job_id) === String(id); }) || null; }
  function truckById(id) { return cat().trucks.find(function (t) { return String(t.truck_id) === String(id); }) || null; }
  function truckLabel(t) { return t ? t.plate + (t.numero_interno ? ' · Int ' + t.numero_interno : '') : '—'; }

  function periodRange(p) {
    if (!p) return { from: null, to: null };
    var y = Number(p.slice(0, 4)), m = Number(p.slice(5, 7));
    var last = new Date(y, m, 0).getDate();
    return { from: p + '-01', to: p + '-' + String(last).padStart(2, '0') };
  }
  function periods() {
    var out = [], d = new Date(hoy() + 'T12:00:00');
    for (var i = 0; i < 12; i++) {
      var v = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      var txt = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
      out.push([v, txt.charAt(0).toUpperCase() + txt.slice(1)]);
      d.setMonth(d.getMonth() - 1);
    }
    return out;
  }

  // Texto corto de lo que se hizo: "Batería · Luces (delantero)".
  function jobText(j) {
    var base = j.job_name || (j.other_text ? 'Otro: ' + j.other_text : 'Trabajo');
    return base + (j.position ? ' (' + label(POSITIONS, j.position).toLowerCase() + ')' : '');
  }
  function jobsText(r) { return (r.jobs || []).map(jobText).join(' · ') || '—'; }
  function systemsOf(r) {
    var seen = {};
    return (r.jobs || []).filter(function (j) { if (seen[j.system_id]) return false; seen[j.system_id] = true; return true; })
      .map(function (j) { return j.system_name; });
  }
  function statusTone(s) { return { reportado: 'warn', en_taller: 'info', resuelto: 'ok', cancelado: 'muted' }[s] || 'muted'; }
  function statusPill(r) {
    return '<span class="ax-status ax-status-' + statusTone(r.status) + '">' + esc(label(STATUSES, r.status)) + '</span>' +
      (r.needs_review ? ' <span class="mtto-review" title="Tiene algo que no está en las listas o vino del cierre de jornada">Para revisar</span>' : '');
  }
  function sourceText(r) {
    var who = r.created_by_name || (r.source === 'service_anterior' ? 'Service anterior' : '—');
    var via = { whatsapp: 'WhatsApp', cierre_jornada: 'Cierre de jornada', service_anterior: 'Carga anterior', app: 'App' }[r.source] || 'App';
    return { who: who, via: via };
  }
  function costCell(r) {
    if (!r.can_see_cost) return '<span class="mtto-hidden" title="Sólo ve el monto quien lo cargó y Administración">' + ico('lock') + '</span>';
    return r.total_cost == null ? '<span class="mtto-dim">—</span>' : money(r.total_cost);
  }

  // ── Pantalla de Administración / Supervisión ───────────────────────────
  var NAV_ICON = '<svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12.6 3.2a4 4 0 0 0-4.9 5.2L3 13.1a1.6 1.6 0 1 0 2.3 2.3L10 10.7a4 4 0 0 0 5.2-4.9l-2.4 2.4-2-.6-.6-2 2.4-2.4Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  function inject() {
    if (document.getElementById('screen-mantenimiento')) return;
    var navHtml = '<div class="nav-item" id="nav-mantenimiento" onclick="goTo(\'mantenimiento\')" style="display:none"><span class="nav-icon">' + NAV_ICON + '</span><span class="nav-label">Mantenimiento</span></div>';
    var camion = document.getElementById('nav-camion');
    var bottom = document.querySelector('.sidenav .nav-bottom');
    // En la barra de Administración va después de Camión (configuration-center.js la ordena igual).
    if (camion && camion.classList.contains('aux-top-nav')) {
      camion.insertAdjacentHTML('afterend', navHtml);
      document.getElementById('nav-mantenimiento').classList.add('aux-top-nav');
    } else if (bottom) bottom.insertAdjacentHTML('beforebegin', navHtml);
    var content = document.querySelector('.content');
    if (content) content.insertAdjacentHTML('beforeend', '<div class="screen" id="screen-mantenimiento"><div class="mtto" id="mtto-root"></div></div>');
    document.body.insertAdjacentHTML('beforeend', formModalHtml());
  }

  function applyRole() {
    var nav = document.getElementById('nav-mantenimiento');
    if (nav) nav.style.display = (role() === 'administracion' || role() === 'supervision') ? '' : 'none';
  }

  async function loadScreen() {
    if (!S.period) S.period = hoy().slice(0, 7);
    S.loading = true; S.error = ''; renderScreen();
    try {
      await loadCatalog();
      var r = periodRange(S.period);
      var data = await Promise.all([
        rpc('maint_repairs_list_v1', { p_from: r.from, p_to: r.to, p_truck_id: S.truck ? Number(S.truck) : null, p_include_open: true, p_limit: 1000 }),
        typeof cargarMantenimientoFlota === 'function' ? cargarMantenimientoFlota().catch(function () { return []; }) : []
      ]);
      S.repairs = Array.isArray(data[0]) ? data[0] : [];
      S.alerts = Array.isArray(data[1]) ? data[1] : [];
      if (S.selected && !S.repairs.some(function (x) { return x.repair_id === S.selected; })) S.selected = null;
    } catch (e) {
      S.error = errMsg(e);
    } finally {
      S.loading = false;
      renderScreen();
    }
  }

  function inPeriod(r) {
    var p = periodRange(S.period);
    return (!p.from || r.performed_on >= p.from) && (!p.to || r.performed_on <= p.to);
  }
  function filtered() {
    var q = S.q.trim().toLowerCase();
    return S.repairs.filter(function (r) {
      var open = r.status === 'reportado' || r.status === 'en_taller';
      if (S.chip === 'pendientes' && !open) return false;
      if (S.chip !== 'pendientes' && !open && !inPeriod(r)) return false;
      if (S.chip === 'revisar' && !r.needs_review) return false;
      if (S.chip === 'services' && r.kind !== 'service') return false;
      if (S.chip === 'reparaciones' && r.kind === 'service') return false;
      if (S.chip === 'todos' && !inPeriod(r) && !open) return false;
      if (!q) return true;
      var hay = [r.plate, r.numero_interno, r.workshop_name, jobsText(r), r.notes, r.created_by_name, r.invoice_number].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function kpis() {
    var month = S.repairs.filter(function (r) { return inPeriod(r) && r.status === 'resuelto'; });
    var gasto = month.reduce(function (s, r) { return s + (Number(r.total_cost) || 0); }, 0);
    var porCamion = {};
    month.forEach(function (r) { porCamion[r.plate] = (porCamion[r.plate] || 0) + (Number(r.total_cost) || 0); });
    var top = Object.keys(porCamion).sort(function (a, b) { return porCamion[b] - porCamion[a]; })[0];
    var camiones = Object.keys(porCamion).length;
    return {
      gasto: gasto, arreglos: month.length, camiones: camiones,
      pendientes: S.repairs.filter(function (r) { return r.status === 'reportado' || r.status === 'en_taller'; }).length,
      enTaller: S.repairs.filter(function (r) { return r.status === 'en_taller'; }).length,
      revisar: S.repairs.filter(function (r) { return r.needs_review; }).length,
      top: top && porCamion[top] > 0 ? { plate: top, total: porCamion[top] } : null
    };
  }

  function alertsHtml() {
    var list = (S.alerts || []).slice().sort(function (a, b) { return (a.estado === 'vencido' ? 0 : 1) - (b.estado === 'vencido' ? 0 : 1); });
    if (!list.length) return '';
    var shown = list.slice(0, 6);
    return '<div class="mtto-alerts" aria-label="Services por plan">' + shown.map(function (x) {
      var porHoras = x.manda === 'horas';
      var rest = porHoras ? x.horas_restantes : x.km_restantes;
      var unidad = porHoras ? ' h' : ' km';
      var txt = rest == null ? '' : rest < 0 ? 'vencido hace ' + num(Math.abs(rest)) + unidad : 'en ' + num(rest) + unidad;
      return '<button type="button" class="mtto-alert mtto-alert-' + (x.estado === 'vencido' ? 'danger' : 'warn') + '" data-mtto="nuevo-plan" data-truck="' + esc(x.truck_id) + '" data-plan="' + esc(x.plan_id || '') + '" title="Cargar el service">' +
        ico(x.estado === 'vencido' ? 'triangle-alert' : 'clock') + '<b>' + esc(x.plate) + '</b><span>' + esc(x.plan_name) + ' ' + esc(txt) + '</span></button>';
    }).join('') + (list.length > shown.length ? '<span class="mtto-alert-more">+' + (list.length - shown.length) + ' más</span>' : '') + '</div>';
  }

  function renderScreen() {
    var root = document.getElementById('mtto-root');
    if (!root) return;
    var k = kpis();
    var chips = [['todos', 'Todos'], ['pendientes', 'Pendientes'], ['revisar', 'Para revisar'], ['services', 'Services'], ['reparaciones', 'Reparaciones']];
    var rows = filtered();
    var sel = S.repairs.find(function (r) { return r.repair_id === S.selected; }) || null;
    root.innerHTML =
      '<header class="mtto-head"><div><h2>Mantenimiento</h2><p>Todos los arreglos de la flota. Los services por plan se reinician solos cuando se carga el trabajo.</p></div>' +
        '<div class="mtto-head-actions">' + (isAdmin() ? '<button type="button" class="ax-btn ax-btn-primary" data-mtto="nuevo">' + ico('plus') + 'Cargar arreglo</button>' : '') + '</div></header>' +
      '<div class="mtto-kpis">' +
        kpi('Gasto del mes', money(k.gasto), k.arreglos + ' arreglo' + (k.arreglos === 1 ? '' : 's') + ' resuelto' + (k.arreglos === 1 ? '' : 's') + ' · ' + k.camiones + (k.camiones === 1 ? ' camión' : ' camiones')) +
        kpi('Pendientes', String(k.pendientes), k.enTaller ? k.enTaller + ' en taller ahora' : 'reportados y sin cerrar', k.pendientes ? 'warn' : '', 'pendientes') +
        kpi('Para revisar', String(k.revisar), 'cosas fuera de las listas', k.revisar ? 'info' : '', 'revisar') +
        kpi('Camión con más gasto', k.top ? esc(k.top.plate) : '—', k.top ? money(k.top.total) + ' en el mes' : 'sin gastos en el mes') +
      '</div>' +
      alertsHtml() +
      '<div class="mtto-tools">' +
        '<label class="mtto-search">' + ico('search') + '<input class="ax-input" id="mtto-q" type="search" placeholder="Buscar patente, taller o arreglo…" value="' + esc(S.q) + '"></label>' +
        '<select class="ax-select" id="mtto-period" aria-label="Mes">' + periods().map(function (p) { return '<option value="' + p[0] + '"' + (p[0] === S.period ? ' selected' : '') + '>' + esc(p[1]) + '</option>'; }).join('') + '</select>' +
        '<select class="ax-select" id="mtto-truck" aria-label="Camión"><option value="">Todos los camiones</option>' + cat().trucks.map(function (t) { return '<option value="' + t.truck_id + '"' + (String(t.truck_id) === String(S.truck) ? ' selected' : '') + '>' + esc(truckLabel(t)) + '</option>'; }).join('') + '</select>' +
        '<div class="mtto-chips" role="group" aria-label="Filtro">' + chips.map(function (c) { return '<button type="button" class="mtto-chip' + (S.chip === c[0] ? ' on' : '') + '" aria-pressed="' + (S.chip === c[0]) + '" data-mtto-chip="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      '</div>' +
      '<div class="mtto-layout' + (sel ? ' has-detail' : '') + '">' +
        '<div class="mtto-table-wrap">' + tableHtml(rows) + '</div>' +
        (sel ? '<aside class="mtto-detail" aria-label="Detalle del arreglo">' + detailHtml(sel) + '</aside>' : '') +
      '</div>';
  }

  function kpi(lbl, val, sub, tone, chip) {
    return '<div class="mtto-kpi' + (tone ? ' mtto-kpi-' + tone : '') + '"' + (chip ? ' role="button" tabindex="0" data-mtto-chip="' + chip + '" title="Ver solo estos"' : '') + '><small>' + esc(lbl) + '</small><b>' + val + '</b><em>' + esc(sub) + '</em></div>';
  }

  function tableHtml(rows) {
    if (S.loading && !S.repairs.length) return '<div class="mtto-empty">Cargando arreglos…</div>';
    if (S.error) return '<div class="mtto-empty mtto-error">' + esc(S.error) + '</div>';
    if (!rows.length) return '<div class="mtto-empty">No hay arreglos con este filtro.' + (isAdmin() ? ' Cargá uno con "Cargar arreglo".' : '') + '</div>';
    return '<table class="mtto-table"><thead><tr><th>Fecha</th><th>Camión</th><th>Arreglo</th><th class="mtto-hide-m">Taller</th><th class="mtto-r">Costo</th><th>Estado</th><th class="mtto-hide-m">Cargó</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var src = sourceText(r);
        return '<tr tabindex="0" data-mtto-row="' + r.repair_id + '"' + (r.repair_id === S.selected ? ' class="on" aria-current="true"' : '') + '>' +
          '<td class="mtto-mono">' + fecha(r.performed_on) + '</td>' +
          '<td><b>' + esc(r.plate) + '</b>' + (r.numero_interno ? '<small>Int ' + esc(r.numero_interno) + '</small>' : '') + '</td>' +
          '<td class="mtto-job"><span>' + esc(jobsText(r)) + '</span><div>' + systemsOf(r).map(function (s) { return '<i class="mtto-sys">' + esc(s) + '</i>'; }).join('') + '<i class="mtto-kind">' + esc(label(KINDS, r.kind)) + '</i></div></td>' +
          '<td class="mtto-hide-m">' + (r.workshop_name ? esc(r.workshop_name) : '<span class="mtto-dim">—</span>') + '</td>' +
          '<td class="mtto-r mtto-mono">' + costCell(r) + '</td>' +
          '<td>' + statusPill(r) + '</td>' +
          '<td class="mtto-hide-m mtto-src"><b>' + esc(src.via) + '</b>' + esc(src.who) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function detailHtml(r) {
    var src = sourceText(r);
    var kv = [
      ['Fecha', fecha(r.performed_on, true)], ['Tipo', label(KINDS, r.kind)], ['Estado', statusPill(r), true],
      ['Km', r.km != null ? num(r.km) + ' km' : '—'], r.hours != null ? ['Horas de motor', num(r.hours) + ' h'] : null,
      ['Taller', r.workshop_name || '—'], ['Costo final', r.can_see_cost ? money(r.total_cost) : 'Oculto'],
      r.invoice_number ? ['Factura', r.invoice_number] : null, ['Cargó', src.who + ' · ' + src.via]
    ].filter(Boolean);
    return '<div class="mtto-detail-head"><div><h3>' + esc((r.jobs[0] && (r.jobs[0].job_name || r.jobs[0].other_text)) || 'Arreglo') + '</h3>' +
        '<p>' + esc(r.plate) + (r.numero_interno ? ' · Int ' + esc(r.numero_interno) : '') + ' · arreglo #' + r.repair_id + '</p></div>' +
        '<button type="button" class="ax-btn ax-btn-ghost ax-btn-icon ax-btn-sm" data-mtto="cerrar-detalle" aria-label="Cerrar detalle">' + ico('x') + '</button></div>' +
      '<dl class="mtto-kv">' + kv.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + (x[2] ? x[1] : esc(x[1])) + '</dd>'; }).join('') + '</dl>' +
      '<h4>Trabajos</h4><ul class="mtto-jobs">' + r.jobs.map(function (j) {
        return '<li><span class="mtto-sys">' + esc(j.system_name) + '</span><b>' + esc(j.job_name || 'Otro: ' + (j.other_text || '')) + '</b>' +
          (j.position ? '<small>' + esc(label(POSITIONS, j.position)) + '</small>' : '') + (j.part ? '<small>' + esc(j.part) + '</small>' : '') +
          (j.plan_id ? '<small class="mtto-plan">Reinicia su plan de service</small>' : '') + '</li>';
      }).join('') + '</ul>' +
      (r.notes ? '<h4>Observaciones</h4><p class="mtto-notes">' + esc(r.notes) + '</p>' : '') +
      (r.receipt_path ? '<button type="button" class="ax-btn ax-btn-sm" data-mtto="comprobante" data-path="' + esc(r.receipt_path) + '">' + ico('paperclip') + 'Ver comprobante</button>' : '') +
      '<div class="mtto-detail-actions">' +
        (r.can_edit ? '<button type="button" class="ax-btn ax-btn-sm" data-mtto="editar" data-id="' + r.repair_id + '">' + ico('pencil') + 'Editar</button>' : '') +
        (isAdmin() && r.needs_review ? '<button type="button" class="ax-btn ax-btn-sm ax-btn-primary" data-mtto="editar" data-id="' + r.repair_id + '" data-review="1">' + ico('check') + 'Revisar y guardar</button>' : '') +
        '<button type="button" class="ax-btn ax-btn-sm ax-btn-ghost" data-mtto="ver-camion" data-truck="' + r.truck_id + '">' + ico('truck') + 'Ver camión</button>' +
        (isAdmin() ? '<button type="button" class="ax-btn ax-btn-sm ax-btn-ghost mtto-danger" data-mtto="borrar" data-id="' + r.repair_id + '">' + ico('circle-x') + 'Borrar</button>' : '') +
      '</div>';
  }

  // ── Lista por camión (chofer y ficha del camión) ───────────────────────
  var truckLists = {};
  async function renderTruckList(el, truckId, opts) {
    if (!el) return;
    opts = opts || {};
    var key = el.id || ('mtto-list-' + truckId);
    truckLists[key] = { el: el, truckId: truckId, opts: opts };
    el.innerHTML = '<div class="mtto-empty">Cargando arreglos…</div>';
    try {
      await loadCatalog();
      var rows = await rpc('maint_repairs_list_v1', { p_from: null, p_to: null, p_truck_id: Number(truckId), p_include_open: true, p_limit: opts.limit || 30 });
      rows = Array.isArray(rows) ? rows : [];
      if (!rows.length) { el.innerHTML = '<div class="mtto-empty">Todavía no hay arreglos cargados para este camión.</div>'; return; }
      el.innerHTML = '<ul class="mtto-cards">' + rows.map(function (r) {
        var src = sourceText(r);
        return '<li class="mtto-card mtto-card-' + statusTone(r.status) + '">' +
          '<div class="mtto-card-top"><span class="mtto-mono">' + fecha(r.performed_on, true) + '</span>' + statusPill(r) + '</div>' +
          '<b>' + esc(jobsText(r)) + '</b>' +
          '<div class="mtto-card-meta"><span>' + esc(label(KINDS, r.kind)) + '</span>' + (r.workshop_name ? '<span>' + esc(r.workshop_name) + '</span>' : '') +
            (r.km != null ? '<span>' + num(r.km) + ' km</span>' : '') + (r.can_see_cost && r.total_cost != null ? '<span class="mtto-mono">' + money(r.total_cost) + '</span>' : '') + '</div>' +
          '<div class="mtto-card-foot"><small>' + esc(r.mine ? 'Lo cargaste vos' : 'Cargó ' + src.who) + '</small>' +
            (r.can_edit ? '<button type="button" class="ax-btn ax-btn-sm" data-mtto="editar" data-id="' + r.repair_id + '" data-rows="' + esc(key) + '">' + ico('pencil') + 'Editar</button>' : '') + '</div></li>';
      }).join('') + '</ul>';
      truckLists[key].rows = rows;
    } catch (e) {
      el.innerHTML = '<div class="mtto-empty mtto-error">' + esc(errMsg(e)) + '</div>';
    }
  }
  function refreshTruckLists() {
    Object.keys(truckLists).forEach(function (k) {
      var x = truckLists[k];
      if (x.el && document.body.contains(x.el)) renderTruckList(x.el, x.truckId, x.opts); else delete truckLists[k];
    });
  }
  function findRepair(id) {
    var r = S.repairs.find(function (x) { return String(x.repair_id) === String(id); });
    if (r) return r;
    var keys = Object.keys(truckLists);
    for (var i = 0; i < keys.length; i++) {
      var rows = truckLists[keys[i]].rows || [];
      r = rows.find(function (x) { return String(x.repair_id) === String(id); });
      if (r) return r;
    }
    return null;
  }

  // ── Formulario (la ficha estándar) ─────────────────────────────────────
  function formModalHtml() {
    return '<div class="modal-backdrop" id="modal-mtto-arreglo"><div class="modal-box mtto-modal" role="dialog" aria-modal="true" aria-labelledby="mtto-form-title">' +
      '<div class="modal-head"><span class="modal-head-title" id="mtto-form-title">Cargar arreglo</span><button class="modal-close" type="button" data-mtto="cancelar" aria-label="Cerrar">×</button></div>' +
      '<div class="modal-body" id="mtto-form-body"></div>' +
      '<div class="modal-error" id="mtto-form-error" style="display:none"></div>' +
      '<div class="modal-footer"><button class="btn btn-ghost" type="button" data-mtto="cancelar">Cancelar</button><button class="btn btn-primary" type="button" id="mtto-save" data-mtto="guardar">Guardar</button></div>' +
      '</div></div>';
  }

  function emptyJob() { return { system_id: '', job_id: '', other_text: '', position: '', part: '' }; }

  async function nuevo(opts) {
    opts = opts || {};
    if (!canWrite()) return;
    try { await loadCatalog(); } catch (e) { notify(errMsg(e), 'error'); return; }
    var truck = truckById(opts.truck_id) || null;
    var jobs = [emptyJob()];
    if (opts.plan_id) {
      var pj = cat().jobs.find(function (j) { return String(j.plan_id) === String(opts.plan_id) && j.is_active; });
      if (pj) jobs = [{ system_id: pj.system_id, job_id: pj.job_id, other_text: '', position: '', part: '' }];
    }
    S.form = {
      repair_id: null, truck_id: truck ? truck.truck_id : '', performed_on: hoy(),
      km: truck && truck.current_km != null ? truck.current_km : '', hours: truck && truck.registra_horas && truck.current_hours ? truck.current_hours : '',
      kind: opts.kind || (opts.plan_id ? 'service' : ''), status: opts.status || '', workshop_id: '', total_cost: '', invoice_number: '',
      receipt_path: '', notes: '', jobs: jobs, file: null, lockTruck: !!opts.lockTruck, review: false
    };
    S.kmOk = false;
    openForm('Cargar arreglo');
  }

  async function editar(id, review) {
    var r = findRepair(id);
    if (!r || !r.can_edit) return;
    try { await loadCatalog(); } catch (e) { notify(errMsg(e), 'error'); return; }
    S.form = {
      repair_id: r.repair_id, truck_id: r.truck_id, performed_on: String(r.performed_on).slice(0, 10), km: r.km == null ? '' : r.km, hours: r.hours == null ? '' : r.hours,
      kind: r.kind, status: r.status, workshop_id: r.workshop_id || '', total_cost: r.total_cost == null ? '' : Math.round(r.total_cost), invoice_number: r.invoice_number || '',
      receipt_path: r.receipt_path || '', notes: r.notes || '', file: null, lockTruck: false, review: !!review,
      jobs: (r.jobs.length ? r.jobs : [emptyJob()]).map(function (j) { return { system_id: j.system_id, job_id: j.job_id || '', other_text: j.other_text || '', position: j.position || '', part: j.part || '' }; })
    };
    S.kmOk = true;
    openForm(review ? 'Revisar arreglo #' + r.repair_id : 'Editar arreglo #' + r.repair_id);
  }

  function openForm(title) {
    var t = document.getElementById('mtto-form-title');
    if (t) t.textContent = title;
    setError('');
    renderForm();
    open('modal-mtto-arreglo');
  }

  function seg(name, list, value) {
    return '<div class="ax-seg mtto-seg" role="group" data-mtto-seg="' + name + '">' + list.map(function (o) {
      return '<button type="button" aria-pressed="' + (String(value) === o[0]) + '" data-v="' + o[0] + '">' + esc(o[1]) + '</button>';
    }).join('') + '</div>';
  }

  function jobRowHtml(j, i) {
    var systems = cat().systems.filter(function (s) { return s.is_active || String(s.system_id) === String(j.system_id); });
    var sys = sysById(j.system_id);
    var jobs = cat().jobs.filter(function (x) { return String(x.system_id) === String(j.system_id) && (x.is_active || String(x.job_id) === String(j.job_id)); });
    var isOther = j.system_id && (j.job_id === 'otro' || (!j.job_id && j.other_text));
    var job = jobById(j.job_id);
    var showPos = (job && job.uses_position) || (isOther && sys && POSITION_SYSTEMS.indexOf(sys.code) >= 0) || !!j.position;
    return '<div class="mtto-jobrow" data-i="' + i + '">' +
      '<div class="mtto-jobrow-main">' +
        '<label class="ax-field"><span>Sistema</span><select class="ax-select" data-job="system_id"><option value="">Elegí…</option>' + systems.map(function (s) { return '<option value="' + s.system_id + '"' + (String(s.system_id) === String(j.system_id) ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></label>' +
        '<label class="ax-field"><span>Trabajo</span><select class="ax-select" data-job="job_id"' + (j.system_id ? '' : ' disabled') + '><option value="">Elegí…</option>' + jobs.map(function (x) { return '<option value="' + x.job_id + '"' + (String(x.job_id) === String(j.job_id) ? ' selected' : '') + '>' + esc(x.name) + (x.plan_id ? ' ↻' : '') + '</option>'; }).join('') + '<option value="otro"' + (isOther ? ' selected' : '') + '>Otro…</option></select></label>' +
        '<button type="button" class="ax-btn ax-btn-ghost ax-btn-icon ax-btn-sm mtto-jobrow-del" data-mtto="quitar-trabajo" data-i="' + i + '" aria-label="Quitar trabajo"' + (S.form.jobs.length < 2 ? ' hidden' : '') + '>' + ico('x') + '</button>' +
      '</div>' +
      (isOther ? '<label class="ax-field"><span>¿Qué se hizo?</span><input class="ax-input" data-job="other_text" maxlength="200" value="' + esc(j.other_text) + '" placeholder="Escribilo corto. Administración lo pasa a la lista."></label>' : '') +
      '<div class="mtto-jobrow-extra">' +
        (showPos ? '<label class="ax-field"><span>Posición</span><select class="ax-select" data-job="position">' + POSITIONS.map(function (p) { return '<option value="' + p[0] + '"' + (p[0] === (j.position || '') ? ' selected' : '') + '>' + esc(p[1]) + '</option>'; }).join('') + '</select></label>' : '') +
        '<label class="ax-field"><span>Repuesto / marca <i>opcional</i></span><input class="ax-input" data-job="part" maxlength="120" value="' + esc(j.part) + '" placeholder="Ej: Moura 12x180"></label>' +
      '</div>' +
      (job && job.plan_id ? '<p class="mtto-hint">' + ico('refresh-cw') + 'Este trabajo reinicia el plan "' + esc(job.plan_name || job.name) + '" cuando el arreglo queda Resuelto.</p>' : '') +
    '</div>';
  }

  function renderForm() {
    var body = document.getElementById('mtto-form-body');
    if (!body || !S.form) return;
    var f = S.form, t = truckById(f.truck_id);
    var resuelto = f.status === 'resuelto';
    var workshops = cat().workshops.filter(function (w) { return w.is_active || String(w.workshop_id) === String(f.workshop_id); });
    var statuses = STATUSES.filter(function (s) { return s[0] !== 'cancelado' || f.repair_id; });
    var kmWarn = kmWarning();
    body.innerHTML =
      '<section class="mtto-fsec"><h4>Camión y fecha</h4><div class="mtto-grid">' +
        '<label class="ax-field mtto-span2"><span>Camión *</span><select class="ax-select" data-f="truck_id"' + (f.lockTruck ? ' disabled' : '') + '><option value="">Elegí el camión…</option>' + cat().trucks.map(function (x) { return '<option value="' + x.truck_id + '"' + (String(x.truck_id) === String(f.truck_id) ? ' selected' : '') + '>' + esc(truckLabel(x)) + '</option>'; }).join('') + '</select></label>' +
        '<label class="ax-field"><span>Fecha *</span><input class="ax-input" type="date" data-f="performed_on" max="' + hoy() + '" value="' + esc(f.performed_on) + '"></label>' +
        '<label class="ax-field"><span>Km *</span><input class="ax-input mtto-mono" type="number" inputmode="numeric" min="0" step="1" data-f="km" value="' + esc(f.km) + '">' +
          (t && t.current_km != null ? '<small class="ax-field-help">Último registrado: ' + num(t.current_km) + ' km</small>' : '') + '</label>' +
        (t && t.registra_horas ? '<label class="ax-field"><span>Horas de motor</span><input class="ax-input mtto-mono" type="number" inputmode="numeric" min="0" step="1" data-f="hours" value="' + esc(f.hours) + '"></label>' : '') +
      '</div>' + (kmWarn ? '<p class="mtto-warn" id="mtto-km-warn">' + ico('triangle-alert') + esc(kmWarn) + (S.kmOk ? ' Confirmado.' : ' Revisalo; si está bien, tocá Guardar de nuevo.') + '</p>' : '') + '</section>' +
      '<section class="mtto-fsec"><h4>Tipo *</h4>' + seg('kind', KINDS, f.kind) + '<h4>Estado *</h4>' + seg('status', statuses, f.status) +
        '<p class="mtto-hint">' + esc(f.status === 'reportado' ? 'Una falla avisada: queda pendiente hasta que se arregle.' : f.status === 'en_taller' ? 'El camión está en el taller ahora: Control de flota lo muestra "En taller".' : f.status === 'resuelto' ? 'Ya está hecho: pide taller y costo final.' : f.status === 'cancelado' ? 'No se hizo: no cuenta en gastos ni reinicia planes.' : 'Elegí en qué estado está.') + '</p></section>' +
      '<section class="mtto-fsec"><h4>Trabajos *</h4><div id="mtto-jobs">' + f.jobs.map(jobRowHtml).join('') + '</div>' +
        '<button type="button" class="ax-btn ax-btn-sm" data-mtto="agregar-trabajo">' + ico('plus') + 'Agregar otro trabajo</button></section>' +
      '<section class="mtto-fsec"><h4>Taller y costo</h4><div class="mtto-grid">' +
        '<label class="ax-field mtto-span2"><span>Taller' + (resuelto ? ' *' : '') + '</span><select class="ax-select" data-f="workshop_id"><option value="">' + (resuelto ? 'Elegí el taller…' : 'Todavía no sé') + '</option>' + workshops.map(function (w) { return '<option value="' + w.workshop_id + '"' + (String(w.workshop_id) === String(f.workshop_id) ? ' selected' : '') + '>' + esc(w.name) + '</option>'; }).join('') + '</select>' +
          (isAdmin() ? '' : '<small class="ax-field-help">Si el taller no está, avisá a Administración para que lo agregue.</small>') + '</label>' +
        '<label class="ax-field"><span>Costo final' + (resuelto ? ' *' : '') + '</span><div class="mtto-money"><i>$</i><input class="ax-input mtto-mono" type="number" inputmode="numeric" min="0" step="1" data-f="total_cost" value="' + esc(f.total_cost) + '" placeholder="Con IVA"></div></label>' +
        '<label class="ax-field"><span>N° de factura <i>opcional</i></span><input class="ax-input" data-f="invoice_number" maxlength="40" value="' + esc(f.invoice_number) + '"></label>' +
        '<label class="ax-field mtto-span2"><span>Comprobante <i>opcional</i></span><div class="mtto-file"><input type="file" id="mtto-file" accept="image/*,application/pdf" capture="environment"><span id="mtto-file-name">' + esc(f.file ? f.file.name : f.receipt_path ? 'Ya tiene un comprobante adjunto' : 'Foto o PDF de la factura') + '</span></div></label>' +
      '</div></section>' +
      '<section class="mtto-fsec"><label class="ax-field"><span>Observaciones <i>opcional</i></span><textarea class="ax-textarea" data-f="notes" rows="2" maxlength="1000" placeholder="Lo que no entra en los campos de arriba">' + esc(f.notes) + '</textarea></label></section>';
    var btn = document.getElementById('mtto-save');
    if (btn) btn.textContent = S.saving ? 'Guardando…' : (f.review ? 'Guardar revisado' : f.repair_id ? 'Guardar cambios' : 'Guardar arreglo');
  }

  function kmWarning() {
    var f = S.form, t = f && truckById(f.truck_id);
    if (!t || t.current_km == null || f.km === '' || f.km == null) return '';
    var km = Number(f.km), last = Number(t.current_km);
    if (km < last && f.performed_on === hoy()) return 'El km es menor al último registrado (' + num(last) + ').';
    if (km > last + KM_SALTO) return 'El km supera en más de ' + num(KM_SALTO) + ' al último registrado (' + num(last) + ').';
    return '';
  }

  function setError(msg) {
    var el = document.getElementById('mtto-form-error');
    if (!el) return;
    el.textContent = msg || '';
    el.style.display = msg ? '' : 'none';
  }

  function validate() {
    var f = S.form;
    if (!f.truck_id) return 'Elegí el camión';
    if (!f.performed_on) return 'Ingresá la fecha';
    if (f.performed_on > hoy()) return 'La fecha no puede ser futura';
    if (f.km === '' || f.km == null || !(Number(f.km) >= 0)) return 'Ingresá el kilometraje';
    if (!f.kind) return 'Elegí el tipo de arreglo';
    if (!f.status) return 'Elegí el estado';
    for (var i = 0; i < f.jobs.length; i++) {
      var j = f.jobs[i];
      if (!j.system_id) return 'Elegí el sistema del trabajo ' + (i + 1);
      if (!j.job_id) return 'Elegí el trabajo ' + (i + 1);
      if (j.job_id === 'otro' && !String(j.other_text || '').trim()) return 'Escribí qué se hizo en el trabajo ' + (i + 1);
    }
    if (f.total_cost !== '' && (!(Number(f.total_cost) >= 0) || Math.round(Number(f.total_cost)) !== Number(f.total_cost))) return 'El costo va en pesos enteros, sin centavos';
    if (f.status === 'resuelto' && !f.workshop_id) return 'Elegí el taller para marcarlo resuelto';
    if (f.status === 'resuelto' && f.total_cost === '') return 'Ingresá el costo final para marcarlo resuelto';
    if (f.file && f.file.size > MAX_FILE) return 'El comprobante pesa más de 10 MB';
    return '';
  }

  async function uploadReceipt(file) {
    var me = uid();
    if (!me) throw new Error('No se pudo identificar tu usuario para subir el comprobante');
    var ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
    var path = me + '/' + Date.now() + '-' + Math.random().toString(16).slice(2, 8) + '.' + ext;
    var r = await db().storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if (r.error) throw r.error;
    return path;
  }

  async function guardar() {
    if (S.saving || !S.form) return;
    var msg = validate();
    if (msg) { setError(msg); return; }
    if (kmWarning() && !S.kmOk) { S.kmOk = true; renderForm(); setError(''); return; }
    setError('');
    S.saving = true; renderForm();
    var f = S.form;
    try {
      var receipt = f.receipt_path || null;
      if (f.file) receipt = await uploadReceipt(f.file);
      var payload = {
        repair_id: f.repair_id, truck_id: Number(f.truck_id), performed_on: f.performed_on, km: Number(f.km),
        hours: f.hours === '' ? null : Number(f.hours), kind: f.kind, status: f.status,
        workshop_id: f.workshop_id ? Number(f.workshop_id) : null, total_cost: f.total_cost === '' ? null : Number(f.total_cost),
        invoice_number: f.invoice_number || null, receipt_path: receipt, notes: f.notes || null,
        jobs: f.jobs.map(function (j) {
          return { system_id: Number(j.system_id), job_id: j.job_id && j.job_id !== 'otro' ? Number(j.job_id) : null,
            other_text: j.job_id === 'otro' ? String(j.other_text || '').trim() : null, position: j.position || null, part: j.part || null };
        })
      };
      var saved = await rpc('maint_repair_save_v1', { p: payload });
      S.saving = false;
      close('modal-mtto-arreglo');
      notify(f.repair_id ? 'Arreglo #' + saved.repair_id + ' actualizado' : 'Arreglo #' + saved.repair_id + ' guardado', 'success');
      S.form = null;
      afterChange(saved);
    } catch (e) {
      S.saving = false;
      renderForm();
      setError(errMsg(e));
    }
  }

  async function borrar(id, btn) {
    var r = findRepair(id);
    if (!r) return;
    if (btn && btn.dataset.confirm !== '1') {
      btn.dataset.confirm = '1';
      btn.innerHTML = ico('circle-x') + '¿Seguro? Tocá de nuevo';
      setTimeout(function () { if (btn && document.body.contains(btn)) { btn.dataset.confirm = ''; btn.innerHTML = ico('circle-x') + 'Borrar'; } }, 4000);
      return;
    }
    try {
      await rpc('maint_repair_delete_v1', { p_repair_id: Number(id) });
      notify('Arreglo #' + id + ' borrado', 'success');
      if (S.selected === Number(id)) S.selected = null;
      afterChange(null);
    } catch (e) { notify(errMsg(e), 'error'); }
  }

  function afterChange(saved) {
    if (document.getElementById('screen-mantenimiento') && document.getElementById('screen-mantenimiento').classList.contains('active')) {
      if (saved) S.selected = saved.repair_id;
      loadScreen();
    }
    refreshTruckLists();
    try { if (typeof _refrescarPlanesCamion === 'function') _refrescarPlanesCamion(); } catch (e) { /* sin camión activo */ }
  }

  async function verComprobante(path) {
    try {
      var r = await db().storage.from(BUCKET).createSignedUrl(path, 300);
      if (r.error) throw r.error;
      global.open(r.data.signedUrl, '_blank', 'noopener');
    } catch (e) { notify('No se pudo abrir el comprobante: ' + errMsg(e), 'error'); }
  }

  function verCamion(truckId) {
    try {
      if (typeof goTo === 'function') goTo('camion');
      setTimeout(function () { if (global.AuxiliosDetalleCamion && global.AuxiliosDetalleCamion.abrir) global.AuxiliosDetalleCamion.abrir(Number(truckId), { seccion: 'mantenimiento' }); }, 60);
    } catch (e) { /* nada */ }
  }

  // ── Configuración: listas ──────────────────────────────────────────────
  async function renderConfig(el) {
    el = el || document.getElementById('cfg-mant-body');
    if (!el) return;
    el.classList.add('mtto-cfg-host');
    el.innerHTML = '<div class="mtto-empty">Cargando listas…</div>';
    try { await loadCatalog(true); } catch (e) { el.innerHTML = '<div class="mtto-empty mtto-error">' + esc(errMsg(e)) + '</div>'; return; }
    paintConfig(el);
  }
  function paintConfig(el) {
    var c = cat(), admin = isAdmin();
    if (!S.cfgSystem && c.systems[0]) S.cfgSystem = String(c.systems[0].system_id);
    var jobs = c.jobs.filter(function (j) { return String(j.system_id) === S.cfgSystem; });
    function item(kind, id, name, active, extra) {
      return '<li class="' + (active ? '' : 'off') + '"><input class="ax-input" data-cfg-name="' + kind + ':' + id + '" value="' + esc(name) + '"' + (admin ? '' : ' disabled') + ' aria-label="Nombre">' + (extra || '') +
        '<label class="ax-switch" title="' + (active ? 'Activo: aparece para elegir' : 'Inactivo: queda en el historial pero no se elige') + '"><input type="checkbox" data-cfg-active="' + kind + ':' + id + '"' + (active ? ' checked' : '') + (admin ? '' : ' disabled') + '><span>' + (active ? 'Activo' : 'Inactivo') + '</span></label></li>';
    }
    function add(kind, ph) { return admin ? '<div class="mtto-cfg-add"><input class="ax-input" data-cfg-new="' + kind + '" placeholder="' + esc(ph) + '"><button type="button" class="ax-btn ax-btn-sm" data-cfg-add="' + kind + '">' + ico('plus') + 'Agregar</button></div>' : ''; }
    el.innerHTML = '<div class="mtto-cfg">' +
      '<p class="mtto-cfg-intro">Estas listas son las únicas opciones al cargar un arreglo (en la app y, más adelante, en el bot de WhatsApp). Un elemento que no se usa más se desactiva: no se borra para no perder el historial.</p>' +
      '<section><h4>Talleres</h4><ul>' + c.workshops.map(function (w) { return item('workshop', w.workshop_id, w.name, w.is_active); }).join('') + '</ul>' + add('workshop', 'Nuevo taller') + '</section>' +
      '<section><h4>Sistemas</h4><ul>' + c.systems.map(function (s) { return item('system', s.system_id, s.name, s.is_active); }).join('') + '</ul>' + add('system', 'Nuevo sistema') + '</section>' +
      '<section class="mtto-cfg-jobs"><h4>Trabajos de <select class="ax-select" id="mtto-cfg-system">' + c.systems.map(function (s) { return '<option value="' + s.system_id + '"' + (String(s.system_id) === S.cfgSystem ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></h4><ul>' +
        jobs.map(function (j) {
          var extra = '<select class="ax-select mtto-cfg-plan" data-cfg-plan="' + j.job_id + '"' + (admin ? '' : ' disabled') + ' title="Si lo elegís, cargar este trabajo reinicia ese plan de service"><option value="">Sin plan</option>' +
            c.plans.map(function (p) { return '<option value="' + p.id + '"' + (String(p.id) === String(j.plan_id) ? ' selected' : '') + '>↻ ' + esc(p.name) + '</option>'; }).join('') +
            (j.plan_id && !c.plans.some(function (p) { return String(p.id) === String(j.plan_id); }) ? '<option value="' + j.plan_id + '" selected>↻ ' + esc(j.plan_name || 'Plan') + '</option>' : '') + '</select>' +
            '<label class="mtto-cfg-pos" title="Pide delantero/trasero/izquierdo/derecho"><input type="checkbox" data-cfg-pos="' + j.job_id + '"' + (j.uses_position ? ' checked' : '') + (admin ? '' : ' disabled') + '>Posición</label>';
          return item('job', j.job_id, j.name, j.is_active, extra);
        }).join('') + (jobs.length ? '' : '<li class="mtto-dim">Sin trabajos en este sistema.</li>') + '</ul>' + add('job', 'Nuevo trabajo') + '</section>' +
    '</div>';
  }
  async function saveCatalog(payload, el) {
    try {
      await rpc('maint_catalog_save_v1', { p: payload });
      await loadCatalog(true);
      paintConfig(el);
      notify('Lista actualizada', 'success');
    } catch (e) { notify(errMsg(e), 'error'); paintConfig(el); }
  }
  function catalogItem(kind, id) {
    var c = cat();
    if (kind === 'workshop') return c.workshops.find(function (x) { return String(x.workshop_id) === String(id); });
    if (kind === 'system') return c.systems.find(function (x) { return String(x.system_id) === String(id); });
    return c.jobs.find(function (x) { return String(x.job_id) === String(id); });
  }

  // ── Eventos ────────────────────────────────────────────────────────────
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    var chip = t.closest && t.closest('[data-mtto-chip]');
    if (chip && chip.closest('#mtto-root')) { S.chip = S.chip === chip.dataset.mttoChip && chip.classList.contains('mtto-kpi') ? 'todos' : chip.dataset.mttoChip; renderScreen(); return; }
    var row = t.closest && t.closest('[data-mtto-row]');
    if (row && !t.closest('button')) { var id = Number(row.dataset.mttoRow); S.selected = S.selected === id ? null : id; renderScreen(); return; }
    var segBtn = t.closest && t.closest('[data-mtto-seg] button');
    if (segBtn && S.form) {
      var name = segBtn.parentElement.dataset.mttoSeg;
      S.form[name] = segBtn.dataset.v;
      renderForm(); return;
    }
    var addCfg = t.closest && t.closest('[data-cfg-add]');
    if (addCfg) {
      var host = addCfg.closest('.mtto-cfg-host');
      var kind = addCfg.dataset.cfgAdd, input = host.querySelector('[data-cfg-new="' + kind + '"]');
      var nm = input ? input.value.trim() : '';
      if (nm.length < 2) { notify('Escribí un nombre', 'error'); return; }
      saveCatalog({ kind: kind, name: nm, system_id: kind === 'job' ? Number(S.cfgSystem) : undefined }, host);
      return;
    }
    var b = t.closest && t.closest('[data-mtto]');
    if (!b) return;
    var a = b.dataset.mtto;
    if (a === 'nuevo') return nuevo({});
    if (a === 'nuevo-plan') return isAdmin() ? nuevo({ truck_id: b.dataset.truck, plan_id: b.dataset.plan, kind: 'service', status: 'resuelto' }) : null;
    if (a === 'editar') return editar(b.dataset.id, b.dataset.review === '1');
    if (a === 'borrar') return borrar(b.dataset.id, b);
    if (a === 'cerrar-detalle') { S.selected = null; renderScreen(); return; }
    if (a === 'comprobante') return verComprobante(b.dataset.path);
    if (a === 'ver-camion') return verCamion(b.dataset.truck);
    if (a === 'cancelar') { close('modal-mtto-arreglo'); S.form = null; return; }
    if (a === 'guardar') return guardar();
    if (a === 'agregar-trabajo' && S.form) { if (S.form.jobs.length < 30) S.form.jobs.push(emptyJob()); renderForm(); return; }
    if (a === 'quitar-trabajo' && S.form) { S.form.jobs.splice(Number(b.dataset.i), 1); if (!S.form.jobs.length) S.form.jobs.push(emptyJob()); renderForm(); }
  });

  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('[data-mtto-row], .mtto-kpi[data-mtto-chip]')) { ev.preventDefault(); ev.target.click(); }
  });

  function onField(ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    if (t.id === 'mtto-q') { S.q = t.value; var pos = t.selectionStart; renderScreen(); var q = document.getElementById('mtto-q'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (e) { /* */ } } return; }
    if (!S.form || !t.closest('#mtto-form-body')) return;
    var f = t.dataset.f, jf = t.dataset.job;
    if (f) {
      S.form[f] = t.value;
      if (f === 'truck_id' && ev.type === 'change') {
        var tr = truckById(t.value);
        if (tr && !S.form.repair_id) { S.form.km = tr.current_km != null ? tr.current_km : ''; S.form.hours = tr.registra_horas && tr.current_hours ? tr.current_hours : ''; }
        S.kmOk = false; renderForm();
      } else if ((f === 'km' || f === 'performed_on') && ev.type === 'change') { S.kmOk = false; renderForm(); }
      else if (f === 'workshop_id' && ev.type === 'change') renderForm();
      return;
    }
    if (jf) {
      var i = Number(t.closest('.mtto-jobrow').dataset.i), j = S.form.jobs[i];
      j[jf] = t.value;
      if (jf === 'system_id') { j.job_id = ''; j.other_text = ''; j.position = ''; }
      if (jf === 'job_id' && t.value !== 'otro') j.other_text = '';
      if ((jf === 'system_id' || jf === 'job_id') && ev.type === 'change') renderForm();
    }
  }
  document.addEventListener('input', function (ev) { if (ev.target && ev.target.type !== 'file' && ev.target.tagName !== 'SELECT') onField(ev); });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === 'mtto-file' && S.form) {
      S.form.file = t.files && t.files[0] || null;
      var n = document.getElementById('mtto-file-name');
      if (n) n.textContent = S.form.file ? S.form.file.name : 'Foto o PDF de la factura';
      return;
    }
    if (t.id === 'mtto-period') { S.period = t.value; loadScreen(); return; }
    if (t.id === 'mtto-truck') { S.truck = t.value; loadScreen(); return; }
    if (t.id === 'mtto-cfg-system') { S.cfgSystem = t.value; paintConfig(t.closest('.mtto-cfg-host')); return; }
    var host = t.closest && t.closest('.mtto-cfg-host');
    if (host && isAdmin()) {
      var key = t.dataset.cfgName || t.dataset.cfgActive, parts, item;
      if (key) {
        parts = key.split(':'); item = catalogItem(parts[0], parts[1]);
        if (!item) return;
        var nameInput = host.querySelector('[data-cfg-name="' + key + '"]'), activeInput = host.querySelector('[data-cfg-active="' + key + '"]');
        saveCatalog({ kind: parts[0], id: Number(parts[1]), name: nameInput ? nameInput.value : item.name, is_active: activeInput ? activeInput.checked : item.is_active }, host);
        return;
      }
      if (t.dataset.cfgPlan || t.dataset.cfgPos) {
        var jid = t.dataset.cfgPlan || t.dataset.cfgPos; item = catalogItem('job', jid);
        if (!item) return;
        var p = { kind: 'job', id: Number(jid), name: item.name, is_active: item.is_active };
        if (t.dataset.cfgPlan) p.plan_id = t.value ? Number(t.value) : null; else p.uses_position = t.checked;
        saveCatalog(p, host);
      }
      return;
    }
    onField(ev);
  });

  // ── Arranque ───────────────────────────────────────────────────────────
  function init() {
    inject();
    try {
      if (typeof SCREENS !== 'undefined') SCREENS.mantenimiento = { title: 'Mantenimiento', sub: 'Arreglos de la flota' };
    } catch (e) { /* sin SCREENS */ }
    if (typeof global.goTo === 'function' && !global.__mttoNav) {
      var previous = global.goTo;
      global.goTo = function (name) { previous(name); if (name === 'mantenimiento') loadScreen(); };
      global.__mttoNav = true;
    }
    var n = 0, timer = setInterval(function () { applyRole(); if (role() || ++n > 40) clearInterval(timer); }, 250);
  }

  global.AuxMantenimiento = {
    nuevo: nuevo, editar: editar, cargar: loadScreen, renderTruckList: renderTruckList, renderConfig: renderConfig,
    applyRole: applyRole, canWrite: canWrite, canRead: canRead,
    _test: { S: S, jobsText: jobsText, kmWarning: kmWarning, validate: validate, periodRange: periodRange, kpis: kpis, filtered: filtered }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window);
