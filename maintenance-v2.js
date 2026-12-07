/* Mantenimiento v2: todos los arreglos de cada camión con la ficha estándar
   (FICHA-ESTANDAR.md, acordada con Valentin el 2026-11-30; pantallas según las
   maquetas aprobadas el 2026-12-02).
   - Administración y Supervisión: pantalla "Mantenimiento" con tres pestañas:
     Por camión (planes, alertas y sugerencias de cada camión), Arreglos (todos,
     con filtros) y Planes y talleres (planes de service + listas).
   - Chofer: carga desde el Camión y ve los arreglos del camión; los montos
     ajenos llegan vacíos desde el servidor.
   - La ficha es paso a paso (React + htm, en /vendor): Camión → Qué se hizo →
     Estado y costo → Revisar. En el celular ocupa toda la pantalla.
   Todo pasa por las RPC maint_* (migración 20261130150000); los planes usan las
   funciones de siempre de supabase.js / sigma.js. */
(function (global) {
  'use strict';

  var KINDS = [['service', 'Service', 'Por plan'], ['reparacion', 'Reparación', 'Algo se rompió'], ['control', 'Control', 'Revisión'], ['neumaticos', 'Neumáticos'], ['siniestro', 'Siniestro']];
  var STATUSES = [['reportado', 'Reportado', 'Se avisó la falla, todavía no se arregló'], ['en_taller', 'En taller', 'El camión está en el taller ahora'], ['resuelto', 'Resuelto', 'Ya está hecho: pide taller y costo'], ['cancelado', 'Cancelado', 'No se hizo: no cuenta en gastos']];
  var POSITIONS = [['', 'Sin posición'], ['delantero', 'Delantero'], ['trasero', 'Trasero'], ['del_izq', 'Delantero izq.'], ['del_der', 'Delantero der.'], ['tras_izq', 'Trasero izq.'], ['tras_der', 'Trasero der.'], ['todas', 'Todas']];
  var POSITION_SYSTEMS = ['frenos', 'neumaticos', 'suspension'];
  var BUCKET = 'maintenance-receipts', MAX_FILE = 10 * 1024 * 1024;
  var KM_SALTO = 2000;
  var STEPS = [
    ['camion', 'Camión', 'Cuál, cuándo y km', '¿Qué camión y cuándo?'],
    ['trabajos', 'Qué se hizo', 'Tipo y trabajos', '¿Qué se hizo?'],
    ['cierre', 'Estado y costo', 'Taller y precio final', 'Estado y costo'],
    ['revisar', 'Revisar', 'Confirmá y guardá', 'Revisá antes de guardar']
  ];

  function savedLayout() { try { return global.localStorage.getItem('auxMttoLayout') === 'list' ? 'list' : 'grid'; } catch (e) { return 'grid'; } }
  function saveLayout(v) { try { global.localStorage.setItem('auxMttoLayout', v); } catch (e) { /* sin almacenamiento */ } }

  var S = {
    catalog: null, catalogAt: 0, repairs: [], plans: {}, planCat: [], loading: false, error: '',
    view: 'camiones', period: '', q: '', chip: 'todos', truck: '', selected: null,
    f: { system: '', workshop: '', kind: '', status: '' },
    fq: '', fchip: 'todos', selTruck: null, quitar: null, layout: savedLayout(), dtab: 'resumen', drFresh: false,
    form: null, kmOk: false, cfgSystem: '',
    km: null, kmError: '', res: { gasto: 'mes', tab: 'cam', sort: { k: 'gasto', d: -1 } }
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
  function diasEntre(a, b) { if (!a || !b) return null; return Math.round((new Date(String(b).slice(0, 10) + 'T12:00:00') - new Date(String(a).slice(0, 10) + 'T12:00:00')) / 86400000); }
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
  function activeTrucks() { return cat().trucks.filter(function (t) { return !t.status || t.status === 'active'; }); }

  function periodRange(p) {
    if (!p) return { from: null, to: null };
    if (p === 'todo') return { from: null, to: null };
    if (p === '30d' || p === '90d') { var x = new Date(hoy() + 'T12:00:00'); x.setDate(x.getDate() - (p === '30d' ? 29 : 89)); return { from: x.toLocaleDateString('sv-SE'), to: hoy() }; }
    if (p === '12m') { var d = new Date(hoy() + 'T12:00:00'); d.setMonth(d.getMonth() - 11); return { from: d.toLocaleDateString('sv-SE').slice(0, 7) + '-01', to: hoy() }; }
    var y = Number(p.slice(0, 4)), m = Number(p.slice(5, 7));
    var last = new Date(y, m, 0).getDate();
    return { from: p + '-01', to: p + '-' + String(last).padStart(2, '0') };
  }
  function periods() {
    var out = [['12m', 'Últimos 12 meses']], d = new Date(hoy() + 'T12:00:00');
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
  function isOpen(r) { return r.status === 'reportado' || r.status === 'en_taller'; }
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

  // ── Planes de un camión ────────────────────────────────────────────────
  function planCadencia(p) {
    var partes = [];
    if (p.interval_km && (p.trigger_type || 'km') !== 'hours') partes.push('cada ' + num(p.interval_km) + ' km');
    if (p.interval_hours && (p.trigger_type || 'km') !== 'km') partes.push('cada ' + num(p.interval_hours) + ' h de motor');
    return partes.join(' o ') || '—';
  }
  function planRest(p) {
    var porHoras = p.manda === 'horas' || (p.km_restantes == null && p.horas_restantes != null);
    return { v: porHoras ? p.horas_restantes : p.km_restantes, u: porHoras ? ' h' : ' km', horas: porHoras };
  }
  function planTone(p) { return p.plan_estado === 'vencido' ? 'danger' : p.plan_estado === 'proximo' ? 'warn' : p.plan_estado === 'al_dia' ? 'ok' : 'muted'; }
  function planTxt(p) {
    var r = planRest(p);
    if (p.plan_estado === 'vencido') return 'Vencido hace ' + num(Math.abs(r.v)) + r.u;
    if (p.plan_estado === 'proximo' || p.plan_estado === 'al_dia') return 'Faltan ' + num(r.v) + r.u;
    if (p.plan_estado === 'sin_odometro') return 'Sin km registrados';
    if (p.plan_estado === 'sin_horas') return 'Sin horas de motor';
    return 'Sin service anterior';
  }
  function planPct(p) {
    var r = planRest(p), iv = r.horas ? Number(p.interval_hours) : Number(p.interval_km);
    if (!iv || r.v == null) return 0;
    return Math.min(100, Math.max(0, Math.round((iv - r.v) / iv * 100)));
  }
  function urgency(p) {
    if (p.urgencia != null) return p.urgencia;
    var r = planRest(p), iv = r.horas ? Number(p.interval_hours) : Number(p.interval_km);
    return r.v != null && iv ? r.v / iv : Infinity;
  }
  function planList(id) { var x = S.plans[id]; return Array.isArray(x) ? x.filter(function (p) { return p && p.plan_estado !== '_error'; }) : x; }

  /* Lo que se ve de un camión en "Por camión": su service más cercano, lo
     pendiente, el gasto y las sugerencias. Sin DOM: se prueba en test/. */
  function truckSummary(t, plans, repairs, today) {
    today = today || hoy();
    var mine = (repairs || []).filter(function (r) { return String(r.truck_id) === String(t.truck_id); })
      .sort(function (a, b) { return String(b.performed_on).localeCompare(String(a.performed_on)) || (b.repair_id - a.repair_id); });
    var ps = Array.isArray(plans) ? plans.slice().sort(function (a, b) { return urgency(a) - urgency(b); }) : null;
    var open = mine.filter(isOpen), enTaller = mine.filter(function (r) { return r.status === 'en_taller'; });
    var month = today.slice(0, 7), y = new Date(today + 'T12:00:00'); y.setFullYear(y.getFullYear() - 1);
    var since = y.toLocaleDateString('sv-SE');
    var paid = mine.filter(function (r) { return r.status === 'resuelto' && r.can_see_cost !== false; });
    var s = {
      truck: t, plans: ps, repairs: mine, open: open, enTaller: enTaller,
      review: mine.filter(function (r) { return r.needs_review; }),
      due: ps ? ps.filter(function (p) { return p.plan_estado === 'vencido'; }).length : 0,
      soon: ps ? ps.filter(function (p) { return p.plan_estado === 'proximo'; }).length : 0,
      next: ps && ps.length ? ps[0] : null,
      last: mine.find(function (r) { return r.status !== 'cancelado'; }) || null,
      cost12: paid.filter(function (r) { return String(r.performed_on) >= since; }).reduce(function (a, r) { return a + (Number(r.total_cost) || 0); }, 0),
      costMonth: paid.filter(function (r) { return String(r.performed_on).slice(0, 7) === month; }).reduce(function (a, r) { return a + (Number(r.total_cost) || 0); }, 0),
      suggestions: []
    };
    s.suggestions = suggestions(s, today);
    s.alerts = s.suggestions.filter(function (x) { return x.tone !== 'info'; }).length;
    return s;
  }

  function suggestions(s, today) {
    var out = [];
    (s.plans || []).forEach(function (p) {
      var r = planRest(p);
      if (p.plan_estado === 'vencido') out.push({ tone: 'danger', icon: 'triangle-alert', text: p.name + ' vencido hace ' + num(Math.abs(r.v)) + r.u, sub: p.ultima_fecha ? 'Último: ' + fecha(p.ultima_fecha) + (p.ultimo_km != null ? ' a los ' + num(p.ultimo_km) + ' km' : '') : 'Sin service anterior cargado', act: 'nuevo-plan', label: 'Cargar service', plan: p.plan_id });
      else if (p.plan_estado === 'proximo') out.push({ tone: 'warn', icon: 'clock', text: p.name + ': faltan ' + num(r.v) + r.u, sub: 'Conviene programarlo', act: 'nuevo-plan', label: 'Cargar service', plan: p.plan_id });
      else if (p.plan_estado === 'sin_registro') out.push({ tone: 'info', icon: 'info', text: p.name + ' no tiene un service anterior', sub: 'Cargá el último para que empiece a contar', act: 'nuevo-plan', label: 'Cargar', plan: p.plan_id });
      else if (p.plan_estado === 'sin_odometro') out.push({ tone: 'info', icon: 'gauge', text: 'Sin km registrados', sub: 'El plan ' + p.name + ' no se puede calcular hasta que haya una jornada con km' });
    });
    if (Array.isArray(s.plans) && !s.plans.length) out.push({ tone: 'warn', icon: 'calendar-clock', text: 'No tiene planes de service', sub: 'Sin plan no hay avisos de service', act: 'asignar', label: 'Asignar plan' });
    s.open.forEach(function (r) {
      var d = diasEntre(r.performed_on, today);
      if (r.status === 'en_taller' && d >= 3) out.push({ tone: 'warn', icon: 'clock', text: 'Lleva ' + d + ' días en el taller', sub: jobsText(r) + (r.workshop_name ? ' · ' + r.workshop_name : ''), act: 'editar', label: 'Actualizar', id: r.repair_id });
      else if (r.status === 'reportado' && d >= 3) out.push({ tone: 'warn', icon: 'triangle-alert', text: 'Falla reportada hace ' + d + ' días', sub: jobsText(r) + ' · todavía no pasó al taller', act: 'editar', label: 'Actualizar', id: r.repair_id });
    });
    var bySys = {};
    s.repairs.forEach(function (r) {
      var d = diasEntre(r.performed_on, today);
      if (r.kind === 'service' || r.status === 'cancelado' || d == null || d > 90) return;
      systemsOf(r).forEach(function (n) { if (n) bySys[n] = (bySys[n] || 0) + 1; });
    });
    Object.keys(bySys).forEach(function (n) {
      if (bySys[n] >= 3) out.push({ tone: 'info', icon: 'repeat', text: n + ': ' + bySys[n] + ' arreglos en 90 días', sub: 'Conviene revisar la causa, no solo cambiar piezas', act: 'ver-arreglos', label: 'Ver', system: n });
    });
    if (s.review.length) out.push({ tone: 'info', icon: 'info', text: s.review.length + (s.review.length === 1 ? ' arreglo para revisar' : ' arreglos para revisar'), sub: 'Tienen algo fuera de las listas', act: 'revisar', label: 'Revisar', id: s.review[0].repair_id, admin: true });
    var W = { danger: 0, warn: 1, info: 2 };
    return out.sort(function (a, b) { return W[a.tone] - W[b.tone]; });
  }

  function fleetChip(s, chip) {
    if (chip === 'alertas') return s.rank != null ? s.rank < 2 : s.alerts > 0;
    if (chip === 'vencidos') return s.due > 0;
    if (chip === 'taller') return s.enTaller.length > 0;
    if (chip === 'pendientes') return s.open.length > 0;
    if (chip === 'sinplan') return Array.isArray(s.plans) && !s.plans.length;
    return true;
  }
  function fleet() {
    var today = hoy();
    return activeTrucks().map(function (t) { return truckSummary(t, planList(t.truck_id), S.repairs, today); });
  }
  function fleetFiltered(list) {
    var q = S.fq.trim().toLowerCase();
    return (list || fleet()).filter(function (s) {
      if (!fleetChip(s, S.fchip)) return false;
      return !q || (s.truck.plate + ' ' + (s.truck.numero_interno || '') + ' ' + (s.truck.brand || '') + ' ' + (s.truck.model || '')).toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) {
      return ((a.rank == null ? 2 : a.rank) - (b.rank == null ? 2 : b.rank)) || (b.alerts - a.alerts) || ((a.next ? urgency(a.next) : 9) - (b.next ? urgency(b.next) : 9)) || String(a.truck.numero_interno || a.truck.plate).localeCompare(String(b.truck.numero_interno || b.truck.plate), 'es', { numeric: true });
    });
  }

  /* Panorama de toda la flota (pestaña Resumen). Sin DOM: se prueba en test/. */
  var MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function monthKeys(today, n) {
    var y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), out = [];
    for (var i = n - 1; i >= 0; i--) { var mm = m - i, yy = y; while (mm < 1) { mm += 12; yy--; } out.push(yy + '-' + String(mm).padStart(2, '0')); }
    return out;
  }
  function monthLabel(k) { return MONTHS[Number(k.slice(5, 7)) - 1] + (k.slice(5, 7) === '01' ? ' ' + k.slice(2, 4) : ''); }
  function moneyK(v) {
    v = Number(v) || 0;
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1).replace('.', ',') + ' M';
    if (v >= 1e3) return '$' + Math.round(v / 1e3) + ' mil';
    return '$' + Math.round(v);
  }
  function fleetStats(list, repairs, today) {
    today = today || hoy();
    var months = monthKeys(today, 12), idx = {}, bySys = {};
    months.forEach(function (k, i) { idx[k] = i; });
    var cost = months.map(function (k) { return { ym: k, total: 0, count: 0 }; });
    (repairs || []).forEach(function (r) {
      var k = String(r.performed_on).slice(0, 7);
      if (r.status === 'cancelado' || !(k in idx)) return;
      systemsOf(r).forEach(function (n) { if (n) bySys[n] = (bySys[n] || 0) + 1; });
      if (r.status === 'resuelto' && r.can_see_cost !== false) { cost[idx[k]].total += Number(r.total_cost) || 0; cost[idx[k]].count++; }
    });
    var plans = [].concat.apply([], list.map(function (s) { return s.plans || []; }));
    var att = [];
    list.forEach(function (s) { s.suggestions.forEach(function (x) { if (x.tone !== 'info') att.push({ s: s, x: x }); }); });
    var W = { danger: 0, warn: 1 };
    att.sort(function (a, b) { return (W[a.x.tone] - W[b.x.tone]) || String(a.s.truck.numero_interno || a.s.truck.plate).localeCompare(String(b.s.truck.numero_interno || b.s.truck.plate), 'es', { numeric: true }); });
    return {
      total: list.length, alertTrucks: list.filter(function (s) { return s.alerts > 0; }).length,
      planTotal: plans.length, planOk: plans.filter(function (p) { return p.plan_estado === 'al_dia'; }).length,
      due: plans.filter(function (p) { return p.plan_estado === 'vencido'; }).length, soon: plans.filter(function (p) { return p.plan_estado === 'proximo'; }).length,
      plansReady: list.length > 0 && list.every(function (s) { return s.plans != null; }),
      taller: list.filter(function (s) { return s.enTaller.length; }),
      costMonths: cost, costMonth: cost[cost.length - 1].total, costPrev: cost[cost.length - 2].total,
      cost12: cost.reduce(function (a, c) { return a + c.total; }, 0),
      bySystem: Object.keys(bySys).map(function (n) { return { name: n, count: bySys[n] }; }).sort(function (a, b) { return (b.count - a.count) || a.name.localeCompare(b.name, 'es'); }),
      topCost: list.filter(function (s) { return s.cost12 > 0; }).map(function (s) { return { truck: s.truck, total: s.cost12 }; }).sort(function (a, b) { return b.total - a.total; }),
      attention: att
    };
  }
  /* Columnas de la lista: cada plan que tiene algún camión; los más vencidos primero. */
  function planColumns(list) {
    var map = {};
    list.forEach(function (s) {
      (s.plans || []).forEach(function (p) {
        var id = String(p.plan_id), c = map[id] || (map[id] = { id: id, name: p.name, n: 0, due: 0, soon: 0 });
        c.n++;
        if (p.plan_estado === 'vencido') c.due++; else if (p.plan_estado === 'proximo') c.soon++;
      });
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return (b.due - a.due) || (b.soon - a.soon) || (b.n - a.n) || a.name.localeCompare(b.name, 'es'); });
  }
  function planOf(s, id) { return (s.plans || []).find(function (p) { return String(p.plan_id) === String(id); }) || null; }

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

  async function loadPlanCatalog() {
    var q = db();
    if (!q || !q.from) return;
    try {
      var r = await q.from('master_service_plans').select('id, name, trigger_type, interval_km, interval_hours, alert_before_km, activo').order('name');
      if (!r.error) S.planCat = r.data || [];
    } catch (e) { /* sin planes */ }
  }

  var planTimer = null;
  function paintSoon() { if (!planTimer) planTimer = setTimeout(function () { planTimer = null; renderScreen(); }, 120); }
  async function loadTruckPlans(id, force) {
    if (typeof cargarPlanesDetalleOptimizados !== 'function') { S.plans[id] = []; return; }
    if (!force && Array.isArray(S.plans[id])) return;
    var t = truckById(id);
    try {
      var r = await cargarPlanesDetalleOptimizados(Number(id), t && t.current_km != null ? t.current_km : null, t && t.current_hours != null ? t.current_hours : 0);
      S.plans[id] = Array.isArray(r) ? r : [];
    } catch (e) { S.plans[id] = []; }
  }
  async function loadFleetPlans(force) {
    var ids = activeTrucks().map(function (t) { return t.truck_id; });
    var i = 0;
    async function worker() { while (i < ids.length) { var id = ids[i++]; await loadTruckPlans(id, force); paintSoon(); } }
    await Promise.all([worker(), worker(), worker(), worker(), worker()]);
  }

  async function loadScreen() {
    if (!S.period) S.period = '90d';
    S.allLoaded = false;
    S.loading = true; S.error = ''; renderScreen();
    try {
      await loadCatalog();
      var r = periodRange('12m');
      var data = await rpc('maint_repairs_list_v1', { p_from: r.from, p_to: r.to, p_truck_id: null, p_include_open: true, p_limit: 3000 });
      S.repairs = Array.isArray(data) ? data : [];
      loadKm();
      if (S.selected && !S.repairs.some(function (x) { return x.repair_id === S.selected; })) S.selected = null;
    } catch (e) {
      S.error = errMsg(e);
    } finally {
      S.loading = false;
      renderScreen();
    }
    if (!S.error) { loadPlanCatalog().then(paintSoon); loadFleetPlans(true); if (S.period === 'todo') ensureAll(); }
  }

  /* Km por camión y mes (jornadas cerradas) para el Resumen. Si la migración
     20261206230000 todavía no está aplicada, el Resumen lo avisa y sigue sin km. */
  /* Litros cargados por camión en 12 meses, para el tile de rendimiento (l/100 km). */
  async function loadFuel(from) {
    try {
      var q = await db().from('fuel_records').select('truck_id,fuel_date,liters').eq('status', 'active').gte('fuel_date', from).limit(20000);
      S.fuel = (q && !q.error && q.data) || [];
    } catch (e) { S.fuel = []; }
    if (S.view === 'camiones' && S.selTruck != null) renderScreen();
  }
  function fuelStats(res) {
    if (!S.fuel || !res) return null;
    var idx = {}, by = {};
    res.months.forEach(function (k, i) { idx[k] = i; });
    S.fuel.forEach(function (f) {
      var k = String(f.fuel_date).slice(0, 7);
      if (!(k in idx)) return;
      (by[f.truck_id] = by[f.truck_id] || res.months.map(function () { return 0; }))[idx[k]] += Number(f.liters) || 0;
    });
    var lt = 0, km = 0;
    res.rows.forEach(function (r) { var l = by[r.id]; if (l && r.km > 0) { lt += sumOf(l); km += r.km; } });
    return { by: by, fleet: km > 0 ? lt / km * 100 : null };
  }
  async function loadKm() {
    if (!global.AuxMttoResumen) return;
    if (['administracion', 'supervision'].indexOf(role()) < 0) {
      // Sin km: sólo el tipo y la foto de cada móvil, para las imágenes de las tarjetas.
      try { var q = await db().from('trucks').select('truck_id,tipo_equipo,foto_url'); S.km = { trucks: (q && q.data) || [], km: [] }; }
      catch (e) { S.km = { trucks: [], km: [] }; }
      if (S.view === 'camiones') renderScreen();
      return;
    }
    var t = hoy(), from = global.AuxMttoResumen.monthKeys(t, 12)[0] + '-01';
    loadFuel(from);
    try { S.km = await rpc('maint_fleet_km_v1', { p_from: from, p_to: t }); S.kmError = ''; }
    catch (e) { S.km = { trucks: [], km: [] }; S.kmError = errMsg(e); }
    if (S.view === 'resumen' || S.view === 'camiones') renderScreen();
  }

  function inPeriod(r) {
    var p = periodRange(S.period);
    return (!p.from || r.performed_on >= p.from) && (!p.to || r.performed_on <= p.to);
  }
  function filtered() {
    var q = S.q.trim().toLowerCase(), f = S.f || {};
    return S.repairs.filter(function (r) {
      var open = isOpen(r);
      if (S.chip === 'pendientes' && !open) return false;
      if (S.chip !== 'pendientes' && !open && !inPeriod(r)) return false;
      if (S.chip === 'revisar' && !r.needs_review) return false;
      if (S.chip === 'services' && r.kind !== 'service') return false;
      if (S.chip === 'reparaciones' && r.kind === 'service') return false;
      if (S.truck && String(r.truck_id) !== String(S.truck)) return false;
      if (f.kind && r.kind !== f.kind) return false;
      if (f.status && r.status !== f.status) return false;
      if (f.workshop && String(r.workshop_id) !== String(f.workshop)) return false;
      if (f.system && !(r.jobs || []).some(function (j) { return String(j.system_id) === String(f.system) || j.system_name === f.system; })) return false;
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
      pendientes: S.repairs.filter(isOpen).length,
      enTaller: S.repairs.filter(function (r) { return r.status === 'en_taller'; }).length,
      revisar: S.repairs.filter(function (r) { return r.needs_review; }).length,
      top: top && porCamion[top] > 0 ? { plate: top, total: porCamion[top] } : null
    };
  }

  function kpi(lbl, val, sub, tone, chip, attr) {
    return '<div class="mtto-kpi' + (tone ? ' mtto-kpi-' + tone : '') + '"' + (chip ? ' role="button" tabindex="0" ' + (attr || 'data-mtto-chip') + '="' + chip + '" title="Ver solo estos"' : '') + '><small>' + esc(lbl) + '</small><b>' + val + '</b><em>' + esc(sub) + '</em></div>';
  }

  function renderScreen() {
    var root = document.getElementById('mtto-root');
    if (!root) return;
    var list = annotate(fleet(), null);
    S._fres = flotaRes(list); annotate(list, S._fres); S._flist = list;
    var conAlertas = list.filter(function (s) { return s.rank < 2; }).length;
    var tabs = [['camiones', 'Por camión', conAlertas], ['resumen', 'Resumen', 0], ['arreglos', 'Arreglos', 0], ['planes', 'Planes y talleres', 0]];
    if (tabs.every(function (x) { return x[0] !== S.view; })) S.view = 'camiones';
    /* Una sola cabecera: el título ya está arriba (barra de la app); acá sólo pestañas y el botón. */
    root.innerHTML =
      '<div class="mtto-top"><div class="mtto-tabs" role="tablist" aria-label="Secciones de Mantenimiento">' + tabs.map(function (x) {
        return '<button type="button" role="tab" class="mtto-tab' + (S.view === x[0] ? ' on' : '') + '" aria-selected="' + (S.view === x[0]) + '" data-mtto-view="' + x[0] + '">' + x[1] + (x[2] ? '<i aria-label="' + x[2] + ' con alertas">' + x[2] + '</i>' : '') + '</button>';
      }).join('') + '</div>' +
      (isAdmin() ? '<button type="button" class="ax-btn ax-btn-primary mtto-new" data-mtto="nuevo">' + ico('plus') + 'Cargar arreglo</button>' : '') + '</div>' +
      '<div role="tabpanel">' + (S.view === 'arreglos' ? repairsView() : S.view === 'planes' ? plansView() : S.view === 'resumen' ? summaryView(list) : fleetView(list)) + '</div>';
    if (S.view === 'planes') { var host = document.getElementById('mtto-cfg-inline'); if (host) { host.classList.add('mtto-cfg-host'); if (S.catalog) paintConfig(host); } }
    if (S.view === 'resumen' && global.AuxMttoResumen && S._res) global.AuxMttoResumen.bind(root, S._res, S.res, renderScreen);
    if (S.view === 'camiones' && S.selTruck != null) {
      bindCar(root);
      if (S.drFresh) { S.drFresh = false; var h3 = root.querySelector('#mfl-title'); if (h3) h3.focus({ preventScroll: true }); }
    }
    renderDrawer(list);
  }

  function badge(tone, txt) { return '<span class="mtto-badge mtto-badge-' + tone + '">' + txt + '</span>'; }
  function tile(icon, lbl, val, sub, tone, attrs) {
    return '<' + (attrs ? 'button type="button"' : 'div') + ' class="mtto-k mtto-k-' + (tone || 'muted') + '"' + (attrs || '') + '><i class="mtto-k-ico">' + ico(icon) + '</i><span class="mtto-k-txt"><small>' + esc(lbl) + '</small><b>' + val + '</b><em>' + sub + '</em></span></' + (attrs ? 'button' : 'div') + '>';
  }

  // ── Por camión (maqueta v13): vista global y vista ampliada ─────────────
  /* Regla de color: rojo = crítico (service vencido o en taller), ámbar =
     atención (por vencer, sin plan, falla reportada o gasto del mes +25% sobre
     la flota). Lo demás va neutro. */
  var EASE = 'cubic-bezier(.2,.8,.2,1)';
  var UP = '<svg class="mfl-tr" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 11l4-4 3 3 5-5M10 5h4v4"/></svg>';
  var DN = '<svg class="mfl-tr" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5l4 4 3-3 5 5M10 11h4V7"/></svg>';
  function reduced() { try { return global.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return true; } }
  function sumOf(a) { return a.reduce(function (x, y) { return x + (Number(y) || 0); }, 0); }
  function pct1(v) { return (Math.round(v * 10) / 10).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }

  function flotaRes(list) {
    var R = global.AuxMttoResumen;
    if (!R) return null;
    return R.compute(list.map(function (s) { return s.truck; }), S.repairs, S.km || { trucks: [], km: [] }, hoy());
  }
  function annotate(list, res) {
    var by = {};
    (res ? res.rows : []).forEach(function (r) { by[r.id] = r; });
    var conMes = res ? res.rows.filter(function (r) { return r.mes[11] > 0; }) : [];
    var avgMes = conMes.length ? sumOf(conMes.map(function (r) { return r.mes[11]; })) / conMes.length : 0;
    list.forEach(function (s) {
      s.row = by[s.truck.truck_id] || null;
      s.gastoMes = s.row ? s.row.mes[11] : s.costMonth;
      s.gastoAlto = conMes.length > 1 && s.gastoMes > avgMes * 1.25;
      s.sinPlan = Array.isArray(s.plans) && !s.plans.length;
      s.reportados = s.open.filter(function (r) { return r.status === 'reportado'; }).length;
      s.rank = (s.due || s.enTaller.length) ? 0 : (s.soon || s.sinPlan || s.reportados || s.gastoAlto) ? 1 : 2;
    });
    return list;
  }
  function estado(s) {
    var t = s.enTaller[0], rep = s.reportados || 0;
    var taller = t ? 'En taller' + (t.workshop_name ? ' en ' + t.workshop_name : '') : '';
    var fallas = rep ? rep + (rep === 1 ? ' falla reportada' : ' fallas reportadas') : '';
    if (s.due) return { tone: 'crit', main: s.due + (s.due === 1 ? ' service vencido' : ' services vencidos'), sec: taller || (s.soon ? s.soon + (s.soon === 1 ? ' próximo' : ' próximos') : fallas) };
    if (t) { var d = diasEntre(t.taller_in || t.performed_on, hoy()); return { tone: 'crit', main: taller, sec: d > 0 ? 'hace ' + d + (d === 1 ? ' día' : ' días') : 'desde hoy' }; }
    if (s.soon) return { tone: 'warn', main: s.soon + (s.soon === 1 ? ' service próximo' : ' services próximos'), sec: fallas };
    if (s.sinPlan) return { tone: 'warn', main: 'Sin plan de service', sec: fallas };
    if (rep) return { tone: 'warn', main: fallas, sec: '' };
    if (s.plans == null) return { tone: '', main: 'Calculando planes…', sec: '' };
    return { tone: s.gastoAlto ? 'warn' : '', main: 'Al día', sec: s.gastoAlto ? 'gasto del mes alto' : '' };
  }
  function estadoHtml(s) {
    var e = estado(s);
    return '<span class="mfl-st' + (e.tone ? ' ' + e.tone : '') + '"><i aria-hidden="true"></i><span><b>' + esc(e.main) + '</b>' + (e.sec ? ' · <em>' + esc(e.sec) + '</em>' : '') + '</span></span>';
  }
  function imgOf(s) {
    if (s.row && s.row.img) return s.row.img;
    return global.AuxTiposMovil ? global.AuxTiposMovil.imagen(null, null) : '';
  }
  function tipoTxt(s) {
    var l = s.row && s.row.tipo ? s.row.tipoLabel : '';
    return l || [s.truck.brand, s.truck.model].filter(Boolean).join(' ');
  }
  function planesPct(s) {
    if (!Array.isArray(s.plans) || !s.plans.length) return null;
    return Math.round(s.plans.filter(function (p) { return p.plan_estado === 'al_dia'; }).length / s.plans.length * 100);
  }

  function fleetView(list) {
    if (S.error) return '<div class="mtto-empty mtto-error">' + esc(S.error) + '</div>';
    if (S.loading && !S.catalog) return '<div class="mtto-empty">Cargando camiones…</div>';
    var res = S._fres;
    var count = function (c) { return list.filter(function (s) { return fleetChip(s, c); }).length; };
    var chips = [['todos', 'Todos'], ['alertas', 'Con alertas'], ['vencidos', 'Vencidos'], ['taller', 'En taller'], ['sinplan', 'Sin plan']];
    var rows = fleetFiltered(list);
    var fa = function (c) { return ' data-mtto-fchip="' + c + '" aria-pressed="' + (S.fchip === c) + '"'; };
    var tools = '<div class="mfl-tools">' +
      '<label class="mtto-search">' + ico('search') + '<input class="ax-input" id="mtto-fq" type="search" autocomplete="off" placeholder="Buscar patente o interno…" aria-label="Buscar camión" value="' + esc(S.fq) + '"></label>' +
      '<div class="ax-seg mtto-fseg" role="group" aria-label="Filtrar camiones">' + chips.map(function (c) {
        var n = c[0] === 'todos' ? list.length : count(c[0]);
        return '<button type="button"' + fa(c[0]) + '>' + c[1] + '<em' + (c[0] === 'alertas' && n ? ' class="u"' : '') + '>' + n + '</em></button>';
      }).join('') + '</div>' +
      '<div class="ax-seg mtto-vseg mfl-vseg" role="group" aria-label="Forma de ver los camiones">' +
        '<button type="button" data-mtto-layout="grid" aria-pressed="' + (S.layout === 'grid') + '" title="Tarjetas" aria-label="Tarjetas">' + ico('layout-dashboard') + '</button>' +
        '<button type="button" data-mtto-layout="list" aria-pressed="' + (S.layout === 'list') + '" title="Tabla con todos los planes" aria-label="Lista">' + ico('list-checks') + '</button></div></div>' +
      '<p class="mfl-leg"><span class="c"><i aria-hidden="true"></i>Crítico: service vencido o en taller</span><span class="w"><i aria-hidden="true"></i>Atención: por vencer, sin plan, falla reportada o gasto del mes +25% sobre la flota</span></p>';
    var sel = S.selTruck != null ? list.find(function (s) { return String(s.truck.truck_id) === String(S.selTruck); }) : null;
    if (sel) return tools + ampliadaView(rows.indexOf(sel) >= 0 ? rows : list, sel, res);
    var body;
    if (!rows.length) body = '<div class="mtto-empty">' + (list.length ? 'Ningún camión con este filtro.' : 'No hay camiones activos.') + '</div>';
    else if (S.layout === 'list') body = fleetMatrix(rows, planColumns(list));
    else body = '<div class="mfl-grid" aria-live="polite">' + rows.map(gridCard).join('') + '</div>';
    return tools + kpiStrip(list, res) + body;
  }

  function kp(lbl, big, small, sub, viz, attrs, thumb) {
    var tag = attrs ? 'button type="button"' : 'div';
    return '<' + tag + ' class="mfl-k"' + (attrs || '') + '><span class="mfl-k-top"><small>' + esc(lbl) + '</small>' + (thumb ? '<img src="' + esc(thumb) + '" alt="" draggable="false">' : '') + '</span>' +
      '<span class="mfl-big"><b>' + big + '</b>' + (small ? '<small>' + small + '</small>' : '') + '</span><span class="mfl-sub">' + sub + '</span>' + (viz || '') + '</' + (attrs ? 'button' : 'div') + '>';
  }
  function pbar(p, u) { return '<span class="mfl-pbar' + (u ? ' u' : '') + '"><span><i style="width:' + Math.max(0, Math.min(100, p)) + '%"></i></span><em>' + (Math.round(p * 10) / 10).toLocaleString('es-AR') + '%</em></span>'; }
  function spark(a) {
    var w = 120, h = 30, m = Math.max.apply(null, a.concat([1]));
    var pts = a.map(function (v, i) { return [(i * w / Math.max(1, a.length - 1)).toFixed(1), (h - 3 - v / m * (h - 8)).toFixed(1)]; });
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0] + ' ' + p[1]; }).join(' ');
    return '<svg class="mfl-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="' + d + ' L' + w + ' ' + h + ' L0 ' + h + 'Z"/><path class="l" d="' + d + '"/></svg>';
  }
  function kpiStrip(list, res) {
    var crit = list.filter(function (s) { return s.rank === 0; }).length, warn = list.filter(function (s) { return s.rank === 1; }).length;
    var plans = [].concat.apply([], list.map(function (s) { return s.plans || []; }));
    var ok = plans.filter(function (p) { return p.plan_estado === 'al_dia'; }).length;
    var venc = plans.filter(function (p) { return p.plan_estado === 'vencido'; }).length, prox = plans.filter(function (p) { return p.plan_estado === 'proximo'; }).length;
    var pp = plans.length ? ok / plans.length * 100 : null;
    var taller = list.filter(function (s) { return s.enTaller.length; });
    var gm = res ? res.gastoMes : sumOf(list.map(function (s) { return s.costMonth; }));
    var gp = res ? res.gastoPrev : 0, dl = gp > 0 && gm > 0 ? Math.round((gm / gp - 1) * 100) : null;
    var seg = '<span class="mfl-seg" aria-hidden="true">' + list.slice().sort(function (a, b) { return a.rank - b.rank; }).map(function (s) { return '<i class="' + (s.rank === 0 ? 'c' : s.rank === 1 ? 'w' : '') + '"></i>'; }).join('') + '</span>';
    var t0 = taller[0], tsub = 'ningún camión';
    if (t0) {
      var r0 = t0.enTaller[0], d0 = diasEntre(r0.taller_in || r0.performed_on, hoy());
      tsub = [t0.truck.plate, r0.workshop_name, d0 > 0 ? 'hace ' + d0 + (d0 === 1 ? ' día' : ' días') : 'desde hoy'].filter(Boolean).map(esc).join(' · ') + (taller.length > 1 ? ' · +' + (taller.length - 1) : '');
    }
    var disp = res && res.hasDias ? res.disp : null;
    var fa = function (c) { return ' data-mtto-fchip="' + c + '" aria-pressed="' + (S.fchip === c) + '"'; };
    return '<div class="mfl-kp">' +
      kp('Camiones con alertas', String(crit + warn), 'de ' + list.length, (crit ? '<span class="c">' + crit + (crit === 1 ? ' crítico' : ' críticos') + '</span>' : '<span>ninguno crítico</span>') + ' · ' + (warn ? '<span class="w">' + warn + ' en atención</span>' : '<span>ninguno en atención</span>'), seg, fa('alertas')) +
      kp('Planes al día', pp == null ? '—' : Math.round(pp) + '%', '', plans.length ? (venc ? '<span class="c">' + venc + (venc === 1 ? ' vencido' : ' vencidos') + '</span>' : '<span>ninguno vencido</span>') + ' · ' + (prox ? '<span class="w">' + prox + ' por vencer</span>' : '<span>ninguno por vencer</span>') : 'sin planes asignados', pp == null ? '' : pbar(pp, pp < 60), fa('vencidos')) +
      kp('En taller ahora', String(taller.length), '', t0 ? '<span class="c">' + tsub + '</span>' : tsub, '', fa('taller'), t0 ? imgOf(t0) : '') +
      kp('Gasto del mes', money(gm), '', dl == null ? (gm ? 'sin gasto el mes anterior' : 'todavía sin gasto este mes' + (gp ? ' · ' + money(gp) + ' el anterior' : '')) : '<span class="' + (dl > 25 ? 'w' : '') + '">' + (dl > 0 ? UP : DN) + (dl > 0 ? '+' : '') + dl + '% vs mes anterior</span>', res ? spark(res.mes) : '', ' data-mtto-view="resumen"') +
      kp('Disponibilidad de flota', disp == null ? '—' : pct1(disp) + '%', '', disp == null ? 'cargá ingreso y salida del taller en los arreglos' : res.dias + (res.dias === 1 ? ' día parado' : ' días parados') + ' en 12 meses', disp == null ? '' : pbar(disp, false)) +
      '</div>';
  }
  function gridCard(s) {
    var t = s.truck, pp = planesPct(s);
    return '<button type="button" class="mfl-gc' + (s.rank === 0 ? ' cr' : s.rank === 1 ? ' al' : '') + '" data-mtto-truck="' + t.truck_id + '">' +
      '<span class="mfl-im"><img src="' + esc(imgOf(s)) + '" alt="" loading="lazy" draggable="false"></span>' +
      '<span class="mfl-hd"><b>' + esc(t.plate) + '</b><small>' + esc(tipoTxt(s)) + '</small></span>' + estadoHtml(s) +
      '<span class="mfl-ms"><span>Planes al día<b>' + (pp == null ? '—' : pp + '%') + '</b></span>' +
        '<span' + (s.gastoAlto ? ' class="u"' : '') + '>Gasto del mes<b>' + (s.gastoMes ? money(s.gastoMes) : '—') + '</b></span>' +
        '<span>Último arreglo<b>' + (s.last ? fecha(s.last.performed_on) : '—') + '</b></span></span></button>';
  }

  /* Vista ampliada: carrusel a la izquierda y tiles del camión a la derecha. */
  function carDist(k, i, n) { var d = ((k - i) % n + n) % n; if (d > n / 2) d -= n; return d; }
  function carStyle(d) {
    var a = Math.abs(d);
    return 'transform:translateX(' + (d * 68) + '%) translateZ(' + (-a * 190) + 'px) rotateY(' + (-d * 12) + 'deg) scale(' + Math.max(0.6, 1 - a * 0.1) + ');' +
      'opacity:' + (a > 2 ? 0 : a === 0 ? 1 : 0.55 - (a - 1) * 0.3) + ';filter:' + (a === 0 ? 'none' : 'blur(' + (a * 1.5) + 'px) brightness(.8)') + ';z-index:' + (100 - a * 10) + ';pointer-events:' + (a > 2 ? 'none' : 'auto');
  }
  function carCard(s, k, i, n) {
    var t = s.truck, l = s.last, on = k === i;
    var sub = [t.numero_interno ? 'Int ' + t.numero_interno : '', [t.brand, t.model].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    return '<div class="mfl-cc' + (on ? ' on' : '') + (s.rank === 0 ? ' cr' : s.rank === 1 ? ' al' : '') + '" data-mfl-go="' + t.truck_id + '" aria-hidden="' + !on + '" style="' + carStyle(carDist(k, i, n)) + '">' +
      '<span class="mfl-im"><img src="' + esc(imgOf(s)) + '" alt="" draggable="false"></span>' +
      '<span class="mfl-cc-id"><b>' + esc(t.plate) + '</b><small>' + esc(sub || tipoTxt(s)) + '</small>' + estadoHtml(s) + '</span>' +
      '<span class="mfl-cc-mini"><span>Odómetro<b>' + (t.current_km != null ? num(t.current_km) + ' km' : '—') + '</b></span><span>Último arreglo<b>' + (l ? fecha(l.performed_on) + ' · ' + esc((l.jobs[0] && l.jobs[0].system_name) || label(KINDS, l.kind)) : '—') + '</b></span></span></div>';
  }
  function ampliadaView(rows, sel, res) {
    var i = rows.indexOf(sel), n = rows.length;
    S._carIds = rows.map(function (s) { return String(s.truck.truck_id); });
    var dots = n > 1 ? '<span class="mfl-dots" aria-hidden="true">' + rows.map(function (s, k) { return '<i' + (k === i ? ' class="on"' : '') + '></i>'; }).join('') + '</span>' : '';
    return '<div class="mfl-back"><button type="button" class="ax-btn ax-btn-ghost ax-btn-sm" data-mtto="cerrar-camion">' + ico('chevron-left') + 'Volver a Flota</button>' +
        '<h3 id="mfl-title" tabindex="-1">Vista ampliada · <b>' + esc(sel.truck.plate) + '</b></h3></div>' +
      '<div class="mfl-main"><div class="mfl-car" tabindex="0" role="group" aria-roledescription="carrusel" aria-label="Camiones. Usá las flechas para pasar de uno a otro.">' +
        rows.map(function (s, k) { return carCard(s, k, i, n); }).join('') +
        (n > 1 ? '<div class="mfl-nav"><button type="button" class="mfl-arr" data-mtto="car-ir" data-d="-1" aria-label="Camión anterior">' + ico('chevron-left') + '</button>' + dots +
          '<button type="button" class="mfl-arr" data-mtto="car-ir" data-d="1" aria-label="Camión siguiente">' + ico('chevron-right') + '</button></div>' : '') +
      '</div><div class="mfl-pan' + (S.drFresh ? ' enter' : '') + '" id="mfl-pan" aria-live="polite">' + panelHtml(sel, res) + '</div></div>';
  }

  function cmp(u, txt, p) { return '<span class="mfl-cmp' + (u ? ' u' : '') + '">' + (p ? (p > 0 ? UP : DN) : '') + '<span>' + txt + '</span></span>'; }
  function sg(v) { return (v > 0 ? '+' : '') + v + '%'; }
  function ring(p) {
    var c = 2 * Math.PI * 34;
    return '<span class="mfl-ring" role="img" aria-label="Disponibilidad ' + Math.round(p) + '%"><svg viewBox="0 0 84 84" aria-hidden="true"><circle class="bg" cx="42" cy="42" r="34"/><circle class="fg" cx="42" cy="42" r="34" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - p / 100)).toFixed(1) + '"/></svg><b>' + Math.round(p) + '%</b></span>';
  }
  function panelHtml(s, res) {
    var t = s.truck, r = s.row, admin = isAdmin(), months = res ? res.months : [];
    var M = 'EFMAMJJASOND';
    // Gasto promedio por mes
    var fm = res && res.rows.length ? res.gasto12 / res.rows.length / 12 : 0;
    var avg = r ? r.gasto / 12 : 0, pf = fm && avg ? Math.round((avg / fm - 1) * 100) : null;
    var pm = r && r.mes[10] && r.mes[11] ? Math.round((r.mes[11] / r.mes[10] - 1) * 100) : null;
    var gmax = r ? Math.max.apply(null, r.mes.concat([fm * 1.15, 1])) : 1;
    var gviz = r && r.gasto ? '<span class="mfl-gc2"><span class="mfl-bars">' + r.mes.map(function (v, k) {
      return '<i class="' + (fm && v > fm * 1.25 ? 'u' : '') + (k === 11 ? ' now' : '') + '" style="height:' + Math.max(v ? 6 : 3, v / gmax * 100) + '%" title="' + esc(months[k] + ': ' + money(v)) + '"></i>';
    }).join('') + '</span>' + (fm ? '<span class="mfl-avg" style="bottom:' + (fm / gmax * 100).toFixed(1) + '%" title="Promedio de la flota: ' + esc(money(fm)) + ' por mes"></span>' : '') + '</span>' : '';
    var tGasto = '<div class="mfl-t"><h4>Gasto promedio por mes</h4><div><span class="mfl-big"><b>' + (avg ? money(avg) : '—') + '</b></span>' +
      (avg ? '<span class="mfl-ins">' + (pf != null ? cmp(pf > 25, '<b>' + sg(pf) + '</b> vs flota', pf) : '') + (pm != null ? cmp(pm > 25, '<b>' + sg(pm) + '</b> vs mes anterior', pm) : '') + '</span>' : '<span class="mfl-cmp">' + (r && r.sinCosto ? r.sinCosto + (r.sinCosto === 1 ? ' arreglo sin costo cargado' : ' arreglos sin costo cargado') : 'sin gasto en 12 meses') + '</span>') + '</div>' + gviz + '</div>';
    // Costo por km
    var ck = r && r.costKm, pk = ck && res.costKm ? Math.round((ck / res.costKm - 1) * 100) : null;
    var cser = r ? r.mes.map(function (v, k) { return r.kmMes[k] > 0 ? v / r.kmMes[k] : 0; }) : [];
    var cmax = Math.max.apply(null, cser.concat([1]));
    var tCosto = '<div class="mfl-t"><h4>Costo por km</h4><div><span class="mfl-big"><b>' + (ck ? '$' + Math.round(ck).toLocaleString('es-AR') : '—') + '</b>' + (ck ? '<small>/km</small>' : '') + '</span>' +
      (ck ? cmp(pk > 25, sg(pk) + ' vs flota', pk) : '<span class="mfl-cmp">' + (r && r.km ? 'sin gasto cargado' : 'sin km de jornadas') + '</span>') + '</div>' +
      (ck ? '<span class="mfl-bars sm">' + cser.map(function (v, k) { return '<i style="height:' + Math.max(v ? 6 : 3, v / cmax * 100) + '%" title="' + esc(months[k] + ': $' + Math.round(v).toLocaleString('es-AR') + '/km') + '"></i>'; }).join('') + '</span>' : '') + '</div>';
    // Días en el taller
    var u4 = r && res && r.dias > 0 && res.avgDias > 0 && r.dias > res.avgDias * 1.5;
    var tDias = '<div class="mfl-t"><h4>Días en taller · 12 meses</h4>' + (res && res.hasDias && r ?
      '<div><span class="mfl-big"><b>' + r.dias + '</b><small>' + (r.dias === 1 ? 'día' : 'días') + '</small></span>' + cmp(u4, pct1(r.disp) + '% disponible' + (u4 ? ' · flota ' + Math.round(res.avgDias) + ' d' : '')) + '</div>' + ring(r.disp) :
      '<div><span class="mfl-big"><b>—</b></span><span class="mfl-cmp">Cargá el ingreso y la salida del taller en los arreglos</span></div>') + '</div>';
    // Rendimiento de combustible (litros cada 100 km, 12 meses)
    var fs = fuelStats(res), lts = fs && r ? fs.by[r.id] : null;
    var lser = lts ? lts.map(function (l, k) { return r.kmMes[k] > 0 ? l / r.kmMes[k] * 100 : 0; }) : [];
    var rend = lts && r.km > 0 ? sumOf(lts) / r.km * 100 : null;
    var pc = rend != null && fs.fleet ? Math.round((rend / fs.fleet - 1) * 100) : null, u3 = pc != null && pc > 25;
    var lmax = Math.max.apply(null, lser.concat([1]));
    var tFuel = '<div class="mfl-t"><h4>Rendimiento de combustible</h4><div><span class="mfl-big"><b>' + (rend != null ? pct1(rend) : '—') + '</b>' + (rend != null ? '<small>l/100 km</small>' : '') + '</span>' +
      (rend != null ? (pc != null ? cmp(u3, sg(pc) + ' vs flota', pc) : '') : '<span class="mfl-cmp">' + (!S.fuel ? (['administracion', 'supervision'].indexOf(role()) >= 0 ? 'Cargando cargas de combustible…' : 'Lo ven Administración y Supervisión') : !r || !r.km ? 'sin km de jornadas' : 'sin cargas de combustible en 12 meses') + '</span>') + '</div>' +
      (rend != null ? '<span class="mfl-bars sm">' + lser.map(function (v, k) { return '<i class="' + (fs.fleet && v > fs.fleet * 1.25 ? 'u' : '') + '" style="height:' + Math.max(v ? 6 : 3, v / lmax * 100) + '%" title="' + esc(months[k] + ': ' + (v ? pct1(v) + ' l/100 km' : 'sin datos')) + '"></i>'; }).join('') + '</span>' : '') + '</div>';
    // Km por mes y arreglos
    var reps = months.map(function () { return 0; }), idx = {};
    months.forEach(function (k, j) { idx[k] = j; });
    s.repairs.forEach(function (x) { var k = String(x.performed_on).slice(0, 7); if (x.status !== 'cancelado' && k in idx) reps[idx[k]]++; });
    var km = r ? r.km : 0, nrep = sumOf(reps), kmax = r ? Math.max.apply(null, r.kmMes.concat([1])) : 1;
    var tKm = '<div class="mfl-t mfl-t-km"><h4>Km recorridos y arreglos por mes</h4>' + (km ? '<span class="mfl-big"><b>' + Math.round(km / 12).toLocaleString('es-AR') + ' km/mes</b><small>' + (nrep ? 'un arreglo cada ' + Math.round(km / nrep).toLocaleString('es-AR') + ' km' : 'sin arreglos en 12 meses') + '</small></span>' +
      '<span class="mfl-kc">' + r.kmMes.map(function (v, k) {
        var n = reps[k];
        return '<span class="mfl-kcol" title="' + esc(months[k] + ': ' + num(Math.round(v)) + ' km' + (n ? ' · ' + n + (n === 1 ? ' arreglo' : ' arreglos') : '')) + '"><span class="mfl-kd">' + (n ? '<i class="mk">' + (n > 1 ? n : '') + '</i>' : '') + '</span><span class="mfl-kb"><i style="height:' + (v / kmax * 100) + '%"></i></span><span class="mfl-kl">' + M[Number(months[k].slice(5, 7)) - 1] + '</span></span>';
      }).join('') + '</span>' : '<p class="mfl-empty">' + (S.km ? 'Todavía no hay jornadas cerradas con km para este camión.' : 'Los km de las jornadas los ven Administración y Supervisión.') + '</p>') + '</div>';
    // Planes
    var tPlanes = '<div class="mfl-t mfl-t-pl"><h4>Planes de service</h4><div class="mfl-scroll">' + planRows(s) + '</div></div>';
    // Arreglos recientes
    var rec = s.repairs.slice(0, 5);
    var tRec = '<div class="mfl-t mfl-t-ar"><div class="mfl-th"><h4>Arreglos recientes</h4>' + (canWrite() ? '<button type="button" class="mfl-qa" data-mtto="nuevo-camion" data-truck="' + t.truck_id + '">' + ico('plus') + 'Cargar arreglo</button>' : '') + '</div>' +
      (rec.length ? '<ul class="mfl-ev">' + rec.map(function (x) {
        return '<li><button type="button" data-mtto="ver-arreglo" data-id="' + x.repair_id + '"><small>' + fecha(x.performed_on) + '</small><b>' + esc(jobsText(x)) + '</b><span>' + (isOpen(x) || x.status === 'cancelado' ? statusPill(x) : costCell(x)) + '</span></button></li>';
      }).join('') + '</ul>' : '<p class="mfl-empty">Todavía no hay arreglos cargados.</p>') +
      (s.repairs.length ? '<button type="button" class="mfl-more" data-mtto="sug" data-act="ver-arreglos" data-truck="' + t.truck_id + '">Ver todos los arreglos de ' + esc(t.plate) + ' (' + s.repairs.length + ')' + ico('chevron-right') + '</button>' : '') + '</div>';
    return tGasto + tCosto + tPlanes + tFuel + tDias + tKm + tRec;
  }

  /* Planes del camión en filas compactas: nombre, cuánto falta y barra de uso. */
  function planRows(s) {
    var admin = isAdmin(), t = s.truck;
    if (s.plans == null) return '<p class="mfl-empty">Calculando planes…</p>';
    var assigned = s.plans.map(function (p) { return String(p.plan_id); });
    var libres = (S.planCat || []).filter(function (p) { return p.activo && assigned.indexOf(String(p.id)) < 0; });
    var rows = s.plans.length ? '<ul class="mfl-pl">' + s.plans.map(function (p) {
      var tone = planTone(p), cls = tone === 'danger' ? 'c' : tone === 'warn' ? 'w' : '', pc = planPct(p);
      var quitando = S.quitar === t.truck_id + ':' + p.plan_id;
      return '<li class="' + cls + '"><span class="n"><b>' + esc(p.name) + '</b><small>' + esc(planCadencia(p)) + (p.ultima_fecha ? ' · último ' + fecha(p.ultima_fecha, true) : '') + '</small></span><span class="v">' + esc(planTxt(p)) + '</span>' +
        '<span class="pb"><span><i style="width:' + pc + '%"></i></span><em>' + pc + '%</em></span>' +
        (admin ? '<span class="acc"><button type="button" class="mfl-qa" data-mtto="nuevo-plan" data-truck="' + t.truck_id + '" data-plan="' + esc(p.plan_id) + '">' + ico('wrench') + 'Cargar service</button>' +
          '<button type="button" class="mfl-lk' + (quitando ? ' c' : '') + '" data-mtto="quitar-plan" data-truck="' + t.truck_id + '" data-plan="' + esc(p.plan_id) + '">' + (quitando ? '¿Seguro? Tocá de nuevo' : 'Quitar') + '</button></span>' : '') + '</li>';
    }).join('') + '</ul>' : '<p class="mfl-empty">Sin planes asignados. Sin plan no hay avisos de service.</p>';
    return rows + (admin ? '<div class="mtto-assign mfl-assign" id="mtto-assign"><select class="ax-select" id="mtto-assign-plan" aria-label="Plan para asignar"><option value="">' + (libres.length ? 'Agregar plan de service…' : 'No hay más planes para asignar') + '</option>' + libres.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="ax-btn ax-btn-sm" data-mtto="asignar-plan" data-truck="' + t.truck_id + '"' + (libres.length ? '' : ' disabled') + '>' + ico('plus') + 'Asignar</button></div>' : '');
  }

  /* Pasar de un camión a otro sin redibujar: las tarjetas se mueven con la transición. */
  function carGo(id) {
    var root = document.getElementById('mtto-root'), car = root && root.querySelector('.mfl-car');
    var list = S._flist || [], s = list.find(function (x) { return String(x.truck.truck_id) === String(id); });
    if (!car || !s) { openTruck(id, false); return; }
    S.selTruck = Number(id); S.quitar = null;
    var cards = [].slice.call(car.querySelectorAll('[data-mfl-go]')), n = cards.length;
    var i = cards.findIndex(function (c) { return c.dataset.mflGo === String(id); });
    if (i < 0) { renderScreen(); return; }
    cards.forEach(function (c, k) { c.style.cssText = carStyle(carDist(k, i, n)); c.classList.toggle('on', k === i); c.setAttribute('aria-hidden', String(k !== i)); });
    [].forEach.call(car.querySelectorAll('.mfl-dots i'), function (d, k) { d.className = k === i ? 'on' : ''; });
    var h = root.querySelector('#mfl-title b'); if (h) h.textContent = s.truck.plate;
    var pan = root.querySelector('#mfl-pan');
    if (pan) { pan.innerHTML = panelHtml(s, S._fres); pan.classList.remove('enter', 'swap'); void pan.offsetWidth; pan.classList.add('swap'); }
  }
  function carStep(d) {
    var ids = S._carIds || [], i = ids.indexOf(String(S.selTruck));
    if (ids.length < 2 || i < 0) return;
    carGo(ids[(i + d + ids.length) % ids.length]);
  }
  function bindCar(root) {
    var car = root.querySelector('.mfl-car');
    if (!car) return;
    var x0 = null;
    car.addEventListener('pointerdown', function (e) { if (!e.target.closest('button')) x0 = e.clientX; });
    car.addEventListener('pointerup', function (e) { if (x0 != null && Math.abs(e.clientX - x0) > 40) { car.dataset.swiped = '1'; carStep(e.clientX < x0 ? 1 : -1); } x0 = null; });
    car.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); carStep(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); carStep(1); }
    });
  }

  /* Transición tipo FLIP: la tarjeta de la grilla vuela a su lugar en el carrusel (y al revés). */
  function flyGhost(src, r1, r2, ms) {
    if (!src || !r1 || !r2 || !r1.width || !r2.width || !src.animate) return;
    var g = src.cloneNode(true);
    g.removeAttribute('data-mtto-truck'); g.removeAttribute('data-mfl-go'); g.setAttribute('aria-hidden', 'true');
    g.classList.add('mfl-ghost');
    g.style.cssText = 'position:fixed;left:' + r1.left + 'px;top:' + r1.top + 'px;width:' + r1.width + 'px;height:' + r1.height + 'px;margin:0;z-index:9999;pointer-events:none;transform-origin:0 0;transition:none;filter:none;opacity:1';
    document.body.appendChild(g);
    var an = g.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: 'translate(' + (r2.left - r1.left) + 'px,' + (r2.top - r1.top) + 'px) scale(' + (r2.width / r1.width) + ',' + (r2.height / r1.height) + ')', opacity: 0 }], { duration: ms, easing: EASE, fill: 'forwards' });
    an.onfinish = an.oncancel = function () { g.remove(); };
  }
  function openTruckFlip(el, id) {
    var r1 = el && el.classList.contains('mfl-gc') && !reduced() ? el.getBoundingClientRect() : null;
    openTruck(id, true);
    var root = document.getElementById('mtto-root');
    if (root && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
    if (!r1) return;
    var target = root && root.querySelector('.mfl-cc.on');
    if (!target) return;
    flyGhost(el, r1, target.getBoundingClientRect(), 620);
    target.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 300, fill: 'backwards' });
    [].forEach.call(root.querySelectorAll('.mfl-cc:not(.on), .mfl-nav'), function (c) { c.animate([{ opacity: 0 }, { opacity: getComputedStyle(c).opacity }], { duration: 500, delay: 300, fill: 'backwards' }); });
  }

  /* Estado de un camión de un vistazo: el color del borde y las etiquetas. */
  function truckTone(s) { return s.due ? 'danger' : (s.soon || s.alerts) ? 'warn' : s.enTaller.length ? 'info' : s.plans && s.plans.length ? 'ok' : 'muted'; }
  function stateBadges(s) {
    var out = '';
    if (s.enTaller.length) out += badge('info', 'En taller' + (s.enTaller[0].workshop_name ? ' · ' + esc(s.enTaller[0].workshop_name) : ''));
    else if (s.open.length) out += badge('warn', s.open.length + (s.open.length === 1 ? ' reportado' : ' reportados'));
    if (s.alerts) out += badge(s.due ? 'danger' : 'warn', s.alerts + (s.alerts === 1 ? ' alerta' : ' alertas'));
    else if (s.plans && s.plans.length && !out) out += badge('ok', 'Todo en orden');
    else if (s.plans && !s.plans.length && !out) out += badge('muted', 'Sin plan');
    return out;
  }
  function lastText(s) { return s.last ? fecha(s.last.performed_on) + ' · ' + esc((s.last.jobs[0] && s.last.jobs[0].system_name) || label(KINDS, s.last.kind)) : 'Sin arreglos'; }

  /* Lista: una fila por camión y una columna por plan, para ver toda la flota de un vistazo. */
  function planCellHtml(p) {
    if (!p) return '<span class="mtto-pc mtto-pc-none" title="Este camión no tiene este plan">—</span>';
    var tone = planTone(p), r = planRest(p);
    var txt = p.plan_estado === 'vencido' ? '−' + num(Math.abs(r.v)) + r.u : (p.plan_estado === 'proximo' || p.plan_estado === 'al_dia') ? num(r.v) + r.u : 'Sin dato';
    var est = { danger: 'Vencido', warn: 'Próximo', ok: 'Al día', muted: 'Sin dato' }[tone];
    return '<span class="mtto-pc mtto-pc-' + tone + '" title="' + esc(p.name + ': ' + planTxt(p)) + '"><b>' + esc(txt) + '</b><span class="mtto-bar mtto-bar-' + tone + '"><span style="width:' + planPct(p) + '%"></span></span><i class="mtto-sr">' + est + '</i></span>';
  }
  function fleetMatrix(rows, cols) {
    var head = '<div class="mtto-mrow mtto-mrow-head" aria-hidden="true"><span>Camión</span><span>Estado</span>' + cols.map(function (c) {
      return '<span class="mtto-mplan" title="' + esc(c.name + ' · ' + c.n + (c.n === 1 ? ' camión' : ' camiones')) + '">' + '<b>' + esc(c.name) + '</b>' + (c.due ? '<em class="mtto-mdue">' + c.due + ' vencido' + (c.due === 1 ? '' : 's') + '</em>' : '') + '</span>';
    }).join('') + '<span>Último arreglo</span><span class="mtto-r">Gasto 12 m</span></div>';
    var body = rows.map(function (s) {
      var t = s.truck, on = String(S.selTruck) === String(t.truck_id);
      var cells = s.plans == null ? cols.map(function () { return '<span class="mtto-pc"><span class="mtto-skel"></span></span>'; }).join('') : cols.map(function (c) { return planCellHtml(planOf(s, c.id)); }).join('');
      var pend = s.enTaller.length ? badge('info', 'En taller') : s.open.length ? badge('warn', s.open.length + (s.open.length === 1 ? ' reportado' : ' reportados')) : '';
      var al = s.alerts ? badge(s.due ? 'danger' : 'warn', s.alerts + (s.alerts === 1 ? ' alerta' : ' alertas')) : '';
      return '<button type="button" class="mtto-mrow mtto-mrow-' + truckTone(s) + (on ? ' on' : '') + '" data-mtto-truck="' + t.truck_id + '" aria-pressed="' + on + '">' +
        '<span class="mtto-mid"><b>' + esc(t.plate) + '</b><small>' + esc(t.numero_interno ? 'Int ' + t.numero_interno : [t.brand, t.model].filter(Boolean).join(' ')) + '</small></span><span class="mtto-mst">' + (s.alerts ? al : '') + pend + (!s.alerts && !s.enTaller.length && !s.open.length ? '<span class="mtto-dim">Sin novedades</span>' : '') + '</span>' + cells +
        '<span class="mtto-mlast">' + lastText(s) + '</span><span class="mtto-mono mtto-r">' + (s.cost12 ? money(s.cost12) : '<span class="mtto-dim">—</span>') + '</span></button>';
    }).join('');
    return '<div class="mtto-matrix" style="--n:' + cols.length + '"><div class="mtto-mscroll"><div class="mtto-mbody">' + head + body + '</div></div></div>' +
      (cols.length ? '<p class="mtto-mnote">Cada columna es un plan de service y cada celda lo que falta para el próximo. Las columnas con más vencidos van primero.</p>' : '');
  }

  // ── Resumen de la flota ────────────────────────────────────────────────
  function summaryView(list) {
    if (S.error) return '<div class="mtto-empty mtto-error">' + esc(S.error) + '</div>';
    if (S.loading && !S.catalog) return '<div class="mtto-empty">Cargando camiones…</div>';
    if (global.AuxMttoResumen) {
      if (!S.km) return '<div class="mtto-empty">Cargando km de la flota…</div>';
      S._res = global.AuxMttoResumen.compute(activeTrucks(), S.repairs, S.km, hoy());
      return (S.kmError ? '<p class="mres-aviso">No se pudieron leer los km de las jornadas: ' + esc(S.kmError) + '</p>' : '') + global.AuxMttoResumen.render(S._res, S.res);
    }
    var st = fleetStats(list, S.repairs, hoy());
    var cm = st.costMonths, delta = st.costPrev > 0 ? Math.round((st.costMonth - st.costPrev) / st.costPrev * 100) : null;
    var pct = st.planTotal ? Math.round(st.planOk / st.planTotal * 100) : null;
    var go = function (chip) { return ' data-mtto="ir-flota" data-chip="' + chip + '"'; };
    var tiles = '<div class="mtto-kstrip mtto-kstrip-lg">' +
      tile('triangle-alert', 'Camiones con alertas', String(st.alertTrucks), 'de ' + st.total + ' activos', st.alertTrucks ? 'warn' : 'ok', go('alertas')) +
      tile('circle-check', 'Planes al día', pct == null ? '—' : pct + '%', st.planTotal ? st.planOk + ' de ' + st.planTotal + ' planes · ' + st.due + (st.due === 1 ? ' vencido' : ' vencidos') : (st.plansReady ? 'sin planes asignados' : 'calculando…'), st.due ? 'danger' : st.soon ? 'warn' : 'ok', go('vencidos')) +
      tile('wrench', 'En taller ahora', String(st.taller.length), st.taller.length ? st.taller.slice(0, 2).map(function (s) { return esc(s.truck.plate) + (s.enTaller[0].workshop_name ? ' en ' + esc(s.enTaller[0].workshop_name) : ''); }).join(' · ') : 'ningún camión', st.taller.length ? 'info' : 'muted', go('taller')) +
      tile('wallet', 'Gasto del mes', money(st.costMonth), delta == null ? 'sin gasto el mes anterior' : (delta > 0 ? '+' : '') + delta + '% frente al mes anterior', 'muted') +
      '</div>';

    // Gasto por mes: una sola serie, así que no lleva leyenda; el título la nombra.
    var max = Math.max.apply(null, cm.map(function (c) { return c.total; }).concat([1]));
    var bars = '<div class="mtto-chart" role="group" aria-label="Gasto por mes de los últimos 12 meses">' + cm.map(function (c, i) {
      var h = c.total ? Math.max(3, Math.round(c.total / max * 100)) : 0, last = i === cm.length - 1;
      var tip = monthLabel(c.ym).toUpperCase() + ' · ' + (c.total ? money(c.total) : 'sin gasto') + (c.count ? ' · ' + c.count + (c.count === 1 ? ' arreglo' : ' arreglos') : '');
      return '<div class="mtto-col" tabindex="0" aria-label="' + esc(tip) + '"><span class="mtto-col-v">' + (c.total && (last || c.total === max) ? moneyK(c.total) : '') + '</span><span class="mtto-col-bar"><i style="height:' + h + '%"></i></span><span class="mtto-col-l' + (last ? ' now' : '') + '">' + esc(monthLabel(c.ym)) + '</span><span class="mtto-tip" role="tooltip">' + esc(tip) + '</span></div>';
    }).join('') + '</div>';
    var table = '<table class="mtto-sr"><caption>Gasto por mes</caption><thead><tr><th>Mes</th><th>Gasto</th><th>Arreglos</th></tr></thead><tbody>' + cm.map(function (c) { return '<tr><td>' + esc(c.ym) + '</td><td>' + c.total + '</td><td>' + c.count + '</td></tr>'; }).join('') + '</tbody></table>';

    function hbars(items, fmt, empty) {
      if (!items.length) return '<p class="mtto-dim">' + empty + '</p>';
      var m = Math.max.apply(null, items.map(function (x) { return x.v; }).concat([1]));
      return '<ul class="mtto-hb">' + items.map(function (x) {
        return '<li title="' + esc(x.l + ' · ' + fmt(x.v)) + '"><span class="mtto-hb-l">' + esc(x.l) + '</span><span class="mtto-hb-t"><i style="width:' + Math.max(2, Math.round(x.v / m * 100)) + '%"></i></span><b class="mtto-mono">' + fmt(x.v) + '</b></li>';
      }).join('') + '</ul>';
    }
    var topCost = st.topCost.slice(0, 5).map(function (x) { return { l: x.truck.plate + (x.truck.numero_interno ? ' · Int ' + x.truck.numero_interno : ''), v: x.total }; });
    var bySys = st.bySystem.slice(0, 6).map(function (x) { return { l: x.name, v: x.count }; });
    var att = st.attention.slice(0, 8).map(function (a) {
      return '<li class="mtto-sug-' + a.x.tone + '">' + ico(a.x.icon) + '<div><b>' + esc(a.s.truck.plate) + ' · ' + esc(a.x.text) + '</b><small>' + esc(a.x.sub || '') + '</small></div><button type="button" class="ax-btn ax-btn-sm ax-btn-ghost" data-mtto="abrir-camion" data-truck="' + a.s.truck.truck_id + '">Abrir</button></li>';
    }).join('');
    return tiles + '<div class="mtto-sum">' +
      '<section class="mtto-card2 mtto-sum-wide"><header><h3>Gasto por mes</h3><span>Últimos 12 meses · ' + money(st.cost12) + ' en total</span></header>' + bars + table + '</section>' +
      '<section class="mtto-card2"><header><h3>Para atender ahora</h3><span>' + (st.attention.length ? st.attention.length + (st.attention.length === 1 ? ' aviso' : ' avisos') : 'nada pendiente') + '</span></header>' +
        (att ? '<ul class="mtto-sug">' + att + '</ul>' : '<p class="mtto-ok">' + ico('circle-check') + (st.plansReady ? 'Todo en orden: ningún camión tiene avisos.' : 'Calculando los planes de cada camión…') + '</p>') +
        (st.attention.length > 8 ? '<small class="mtto-dim">Hay ' + (st.attention.length - 8) + ' más en Por camión.</small>' : '') + '</section>' +
      '<section class="mtto-card2"><header><h3>Camiones con más gasto</h3><span>Últimos 12 meses</span></header>' + hbars(topCost, money, 'Todavía no hay arreglos con costo.') + '</section>' +
      '<section class="mtto-card2"><header><h3>Arreglos por sistema</h3><span>Últimos 12 meses</span></header>' + hbars(bySys, function (v) { return String(v); }, 'Todavía no hay arreglos cargados.') + '</section>' +
      '</div>';
  }

  // ── Panel del camión (45 % de la pantalla) ─────────────────────────────
  /* El panel lateral quedó reemplazado por la vista ampliada; sólo se limpia si quedó abierto. */
  function renderDrawer() {
    var host = document.getElementById('mtto-drawer-host');
    if (host && host.firstChild) host.innerHTML = '';
    document.documentElement.classList.remove('mtto-dr-open');
  }
  function openTruck(id, fresh) {
    S.selTruck = Number(id); S.quitar = null;
    if (fresh) { S.dtab = 'resumen'; S.drFresh = true; }
    renderScreen();
  }
  function closeTruck() {
    var id = S.selTruck, root = document.getElementById('mtto-root');
    var src = root && !reduced() ? root.querySelector('.mfl-cc.on') : null, r2 = src ? src.getBoundingClientRect() : null;
    S.selTruck = null; S.quitar = null; renderScreen();
    var back = id != null ? document.querySelector('#mtto-root [data-mtto-truck="' + id + '"]') : null;
    if (!back) return;
    back.scrollIntoView({ block: 'nearest' });
    back.focus({ preventScroll: true });
    if (src && back.classList.contains('mfl-gc')) {
      flyGhost(src, r2, back.getBoundingClientRect(), 560);
      back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 300, fill: 'backwards' });
    }
  }

  // Arreglos (maqueta v13): agrupado por mes, "Ver más", 90 días por defecto y Excel.
  var PAGE = 60;
  var PERIODOS = [['30d', '30 días'], ['90d', '90 días'], ['12m', '12 meses'], ['todo', 'Todo']];
  function periodTxt(p) {
    var x = PERIODOS.find(function (y) { return y[0] === p; });
    if (x) return p === 'todo' ? 'todo el historial' : 'los últimos ' + x[1];
    var m = periods().find(function (y) { return y[0] === p; });
    return m ? m[1].toLowerCase() : 'el período';
  }
  function mesTitulo(ym) {
    var d = new Date(ym + '-15T12:00:00'), t = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function truckImg(id) {
    var s = (S._flist || []).find(function (x) { return String(x.truck.truck_id) === String(id); });
    return s ? imgOf(s) : (global.AuxTiposMovil ? global.AuxTiposMovil.imagen(null, null) : '');
  }
  function sortRepairs(rows) {
    return rows.slice().sort(function (a, b) { return String(b.performed_on).localeCompare(String(a.performed_on)) || (b.repair_id - a.repair_id); });
  }
  function chipCount(c) { var keep = S.chip; S.chip = c; var n = filtered().length; S.chip = keep; return n; }

  function repairsView() {
    var k = kpis(), c = cat();
    var chips = [['todos', 'Todos'], ['pendientes', 'Pendientes'], ['revisar', 'Para revisar'], ['services', 'Services'], ['reparaciones', 'Reparaciones']];
    var rows = sortRepairs(filtered());
    var sel = S.repairs.find(function (r) { return r.repair_id === S.selected; }) || null;
    var opt = function (v, cur, txt) { return '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(txt) + '</option>'; };
    var hayFiltro = S.truck || S.f.system || S.f.workshop || S.f.kind || S.f.status || S.q || S.chip !== 'todos';
    // Gasto por mes del período, para la línea del KPI.
    var porMes = {};
    S.repairs.forEach(function (r) { if (inPeriod(r) && r.status === 'resuelto' && r.can_see_cost !== false) { var m = String(r.performed_on).slice(0, 7); porMes[m] = (porMes[m] || 0) + (Number(r.total_cost) || 0); } });
    var serie = Object.keys(porMes).sort().map(function (m) { return porMes[m]; });
    var topShare = k.top && k.gasto ? k.top.total / k.gasto * 100 : null;
    var topTruck = k.top ? (S.repairs.find(function (r) { return r.plate === k.top.plate; }) || {}).truck_id : null;
    var enTallerPl = S.repairs.filter(function (r) { return r.status === 'en_taller'; }).map(function (r) { return r.plate; });
    var kpisHtml = '<div class="mfl-kp mfl-kp4">' +
      kp('Gasto del período', money(k.gasto), '', k.arreglos + (k.arreglos === 1 ? ' arreglo' : ' arreglos') + ' · ' + k.camiones + (k.camiones === 1 ? ' camión' : ' camiones'), serie.length > 1 ? spark(serie) : '') +
      kp('Pendientes', String(k.pendientes), '', k.pendientes ? '<span class="w">' + (k.enTaller ? k.enTaller + ' en taller ahora · ' + esc(enTallerPl.slice(0, 2).join(' · ')) : 'reportados y sin cerrar') + '</span>' : 'nada sin cerrar', '', ' data-mtto-chip="pendientes" aria-pressed="' + (S.chip === 'pendientes') + '"') +
      kp('Para revisar', String(k.revisar), '', k.revisar ? '<span class="w">cosas fuera de las listas</span>' : 'todo dentro de las listas', '', ' data-mtto-chip="revisar" aria-pressed="' + (S.chip === 'revisar') + '"') +
      kp('Camión con más gasto', k.top ? esc(k.top.plate) : '—', '', k.top ? money(k.top.total) + ' en el período' : 'sin gastos en el período', topShare != null ? pbar(Math.round(topShare), false) : '', '', topTruck != null ? truckImg(topTruck) : '') +
      '</div>';
    var tools = '<div class="mfl-tools mfl-atools">' +
        '<label class="mtto-search">' + ico('search') + '<input class="ax-input" id="mtto-q" type="search" autocomplete="off" aria-label="Buscar arreglos" placeholder="Buscar patente, taller o arreglo…" value="' + esc(S.q) + '"></label>' +
        '<div class="ax-seg mtto-fseg" role="group" aria-label="Período">' + PERIODOS.map(function (p) { return '<button type="button" data-mtto-period="' + p[0] + '" aria-pressed="' + (S.period === p[0]) + '">' + p[1] + '</button>'; }).join('') + '</div>' +
        '<select class="ax-select" id="mtto-truck" aria-label="Camión">' + opt('', S.truck, 'Todos los camiones') + c.trucks.map(function (t) { return opt(t.truck_id, S.truck, truckLabel(t)); }).join('') + '</select>' +
        '<select class="ax-select" data-mtto-f="system" aria-label="Sistema">' + opt('', S.f.system, 'Todos los sistemas') + c.systems.map(function (s) { return opt(s.system_id, S.f.system, s.name); }).join('') + '</select>' +
        '<select class="ax-select" data-mtto-f="workshop" aria-label="Taller">' + opt('', S.f.workshop, 'Todos los talleres') + c.workshops.map(function (w) { return opt(w.workshop_id, S.f.workshop, w.name); }).join('') + '</select>' +
      '</div>' +
      '<div class="mfl-tools">' +
        '<div class="ax-seg mtto-fseg" role="group" aria-label="Filtro rápido">' + chips.map(function (x) { return '<button type="button" data-mtto-chip="' + x[0] + '" aria-pressed="' + (S.chip === x[0]) + '">' + x[1] + '<em>' + chipCount(x[0]) + '</em></button>'; }).join('') + '</div>' +
        (hayFiltro ? '<button type="button" class="ax-btn ax-btn-sm ax-btn-ghost" data-mtto="limpiar">' + ico('x') + 'Limpiar filtros</button>' : '') +
        '<span class="mfl-hint">Agrupado por mes · tocá un mes para plegarlo</span>' +
        '<button type="button" class="ax-btn ax-btn-sm" data-mtto="excel"' + (rows.length ? '' : ' disabled') + '>' + ico('download') + 'Exportar a Excel</button>' +
      '</div>';
    return kpisHtml + tools +
      '<div class="mtto-layout' + (sel ? ' has-detail' : '') + '">' +
        '<div class="mtto-table-wrap mfl-tb">' + tableHtml(rows) + '</div>' +
        (sel ? '<aside class="mtto-detail" aria-label="Detalle del arreglo">' + detailHtml(sel) + '</aside>' : '') +
      '</div>';
  }

  function tableHtml(rows) {
    if (S.loading && !S.repairs.length) return '<div class="mtto-empty">Cargando arreglos…</div>';
    if (S.error) return '<div class="mtto-empty mtto-error">' + esc(S.error) + '</div>';
    if (S.period === 'todo' && S.allLoading) return '<div class="mtto-empty">Cargando todo el historial…</div>';
    if (!rows.length) return '<div class="mtto-empty">No hay arreglos con este filtro.' + (isAdmin() ? ' Cargá uno con "Cargar arreglo".' : '') + '</div>';
    var limit = S.limit || PAGE, si = rows.findIndex(function (r) { return r.repair_id === S.selected; });
    if (si >= limit) limit = si + 1;
    var shown = rows.slice(0, limit), months = {}, order = [];
    rows.forEach(function (r) {
      var m = String(r.performed_on).slice(0, 7);
      if (!months[m]) { months[m] = { n: 0, total: 0 }; order.push(m); }
      months[m].n++;
      if (r.status === 'resuelto' && r.can_see_cost !== false) months[m].total += Number(r.total_cost) || 0;
    });
    var col = S.collapsed || {}, cur = null, body = '';
    shown.forEach(function (r) {
      var m = String(r.performed_on).slice(0, 7);
      if (m !== cur) {
        cur = m;
        body += '<tr class="mfl-mh' + (col[m] ? ' col' : '') + '"><th colspan="7" scope="rowgroup"><button type="button" data-mtto-mes="' + m + '" aria-expanded="' + !col[m] + '">' + ico('chevron-down') + '<b>' + esc(mesTitulo(m)) + '</b><span>' + months[m].n + (months[m].n === 1 ? ' arreglo' : ' arreglos') + (months[m].total ? ' · ' + money(months[m].total) : '') + '</span></button></th></tr>';
      }
      if (col[m]) return;
      var src = sourceText(r);
      body += '<tr tabindex="0" data-mtto-row="' + r.repair_id + '"' + (r.repair_id === S.selected ? ' class="on" aria-current="true"' : '') + '>' +
        '<td class="mtto-mono">' + fecha(r.performed_on) + '</td>' +
        '<td><span class="mfl-tcam"><img src="' + esc(truckImg(r.truck_id)) + '" alt="" loading="lazy"><span><b>' + esc(r.plate) + '</b>' + (r.numero_interno ? '<small>Int ' + esc(r.numero_interno) + '</small>' : '') + '</span></span></td>' +
        '<td class="mtto-job"><span>' + esc(jobsText(r)) + '</span><div>' + systemsOf(r).map(function (s) { return '<i class="mtto-sys">' + esc(s) + '</i>'; }).join('') + '<i class="mtto-kind">' + esc(label(KINDS, r.kind)) + '</i></div></td>' +
        '<td class="mtto-hide-m">' + (r.workshop_name ? esc(r.workshop_name) : '<span class="mtto-dim">—</span>') + '</td>' +
        '<td class="mtto-r mtto-mono">' + costCell(r) + '</td>' +
        '<td>' + statusPill(r) + '</td>' +
        '<td class="mtto-hide-m mtto-src"><b>' + esc(src.via) + '</b>' + esc(src.who) + '</td></tr>';
    });
    var rest = rows.length - shown.length;
    return '<table class="mtto-table"><thead><tr><th>Fecha</th><th>Camión</th><th>Arreglo</th><th class="mtto-hide-m">Taller</th><th class="mtto-r">Costo</th><th>Estado</th><th class="mtto-hide-m">Cargó</th></tr></thead><tbody>' + body + '</tbody></table>' +
      '<div class="mfl-more2" aria-live="polite"><span>Mostrando ' + esc(S.chip === 'pendientes' ? 'todos los pendientes' : periodTxt(S.period)) + ' · ' + shown.length + ' de ' + rows.length + (rows.length === 1 ? ' arreglo' : ' arreglos') + '</span>' +
      (rest > 0 ? '<button type="button" class="mfl-qa" data-mtto="ver-mas">Ver ' + Math.min(rest, PAGE) + ' más</button>' : (S.period !== 'todo' && S.chip !== 'pendientes' ? '<button type="button" class="mfl-lk" data-mtto-period="todo">Ver todo el historial</button>' : '')) + '</div>';
  }

  /* Todo el historial: se pide sólo cuando alguien elige "Todo". */
  async function ensureAll() {
    if (S.allLoaded || S.allLoading) return;
    S.allLoading = true; renderScreen();
    try {
      var data = await rpc('maint_repairs_list_v1', { p_from: null, p_to: hoy(), p_truck_id: null, p_include_open: true, p_limit: 20000 });
      if (Array.isArray(data)) { S.repairs = data; S.allLoaded = true; }
    } catch (e) { notify('No se pudo traer todo el historial: ' + errMsg(e), 'error'); }
    S.allLoading = false; renderScreen();
  }

  function exportExcel() {
    if (typeof XLSX === 'undefined') { notify('La planilla no cargó. Recargá la página.', 'error'); return; }
    var rows = sortRepairs(filtered());
    var head = ['Fecha', 'Patente', 'Interno', 'Tipo', 'Sistemas', 'Trabajos', 'Taller', 'Km', 'Ingreso al taller', 'Salida del taller', 'Costo final', 'Factura', 'Estado', 'Cargó', 'Notas'];
    var aoa = [head].concat(rows.map(function (r) {
      var src = sourceText(r);
      return [fecha(r.performed_on, true), r.plate || '', r.numero_interno || '', label(KINDS, r.kind), systemsOf(r).filter(Boolean).join(', '), jobsText(r), r.workshop_name || '',
        r.km != null ? Number(r.km) : '', r.taller_in ? fecha(r.taller_in, true) : '', r.taller_out ? fecha(r.taller_out, true) : '',
        r.can_see_cost !== false && r.total_cost != null ? Number(r.total_cost) : '', r.can_see_cost !== false ? (r.invoice_number || '') : '',
        label(STATUSES, r.status), src.via + ' · ' + src.who, r.notes || ''];
    }));
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [11, 10, 8, 12, 22, 40, 16, 9, 12, 12, 12, 12, 11, 22, 30].map(function (w) { return { wch: w }; });
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Arreglos');
    var name = 'arreglos_' + hoy() + '.xlsx';
    XLSX.writeFile(wb, name);
    notify(rows.length + (rows.length === 1 ? ' arreglo exportado' : ' arreglos exportados'));
  }

  function detailHtml(r) {
    var src = sourceText(r);
    var kv = [
      ['Fecha', fecha(r.performed_on, true)], ['Tipo', label(KINDS, r.kind)], ['Estado', statusPill(r), true],
      ['Km', r.km != null ? num(r.km) + ' km' : '—'], r.hours != null ? ['Horas de motor', num(r.hours) + ' h'] : null,
      ['Taller', r.workshop_name || '—'], r.taller_in ? ['Días en el taller', fecha(r.taller_in) + ' → ' + (r.taller_out ? fecha(r.taller_out) : 'sigue adentro')] : null, ['Costo final', r.can_see_cost ? money(r.total_cost) : 'Oculto'],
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

  // Planes y talleres
  function plansView() {
    var admin = isAdmin();
    var uso = {};
    Object.keys(S.plans).forEach(function (id) { (planList(id) || []).forEach(function (p) { uso[p.plan_id] = (uso[p.plan_id] || 0) + 1; }); });
    var list = (S.planCat || []).slice().sort(function (a, b) { return (a.activo ? 0 : 1) - (b.activo ? 0 : 1) || String(a.name).localeCompare(String(b.name), 'es'); });
    return '<section class="mtto-sec"><div class="mtto-sec-h"><div><h3>Planes de service</h3><p>Cuándo toca cada service. Cargar el trabajo del plan lo reinicia solo.</p></div>' +
        (admin ? '<div class="mtto-sec-acc"><button type="button" class="ax-btn" data-fcv="planes-base">' + ico('truck') + 'Planes por tipo de camión</button><button type="button" class="ax-btn ax-btn-primary" data-mtto="plan-nuevo">' + ico('plus') + 'Nuevo plan</button></div>' : '') + '</div>' +
      (list.length ? '<ul class="mtto-planlist">' + list.map(function (p) {
        var cad = planCadencia(p) + (p.alert_before_km && (p.trigger_type || 'km') !== 'hours' ? ' · avisa ' + num(p.alert_before_km) + ' km antes' : '');
        var n = uso[p.id] || 0;
        return '<li class="' + (p.activo ? '' : 'off') + '"><div><b>' + esc(p.name) + '</b><small>' + esc(cad.charAt(0).toUpperCase() + cad.slice(1)) + '</small></div>' +
          '<div><small>Lo tienen</small><b>' + n + (n === 1 ? ' camión' : ' camiones') + '</b></div>' +
          '<div>' + (p.activo ? badge('ok', 'Activo') : badge('muted', 'Inactivo')) + '</div>' +
          (admin ? '<div class="mtto-planlist-acc"><button type="button" class="ax-btn ax-btn-sm ax-btn-ghost" data-mtto="plan-editar" data-id="' + p.id + '">Editar</button><button type="button" class="ax-btn ax-btn-sm ax-btn-ghost" data-mtto="plan-estado" data-id="' + p.id + '" data-activo="' + !!p.activo + '">' + (p.activo ? 'Dar de baja' : 'Reactivar') + '</button></div>' : '<div></div>') + '</li>';
      }).join('') + '</ul>' : '<div class="mtto-empty">' + (S.loading ? 'Cargando planes…' : 'Todavía no hay planes de service.') + '</div>') + '</section>' +
      '<section class="mtto-sec"><div class="mtto-sec-h"><div><h3>Talleres y listas de trabajos</h3><p>Las únicas opciones al cargar un arreglo, en la app y después en el bot de WhatsApp.</p></div></div>' +
      '<div id="mtto-cfg-inline"><div class="mtto-empty">Cargando listas…</div></div></section>';
  }
  function recargarPlanes() {
    return loadPlanCatalog().then(function () {
      if (S.selTruck != null) return loadTruckPlans(S.selTruck, true);
    }).then(renderScreen);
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

  // ── Ficha paso a paso ──────────────────────────────────────────────────
  /* El estado vive acá (S.form + W) y React sólo lo dibuja: así las reglas se
     prueban sin navegador y la ficha se puede abrir desde cualquier pantalla. */
  var W = { step: 0, max: 0, error: '', field: '', tick: 0, saving: false, title: 'Cargar arreglo' };
  var ver = 0, subs = [];
  function emit() { ver++; subs.slice().forEach(function (f) { f(); }); }
  function subscribe(f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; }
  function setForm(p) { S.form = Object.assign({}, S.form, p); emit(); }
  function setJob(i, p) { var jobs = S.form.jobs.slice(); jobs[i] = Object.assign({}, jobs[i], p); setForm({ jobs: jobs }); }
  function setW(p) { Object.assign(W, p); emit(); }

  function formModalHtml() {
    return '<div class="modal-backdrop mtto-wiz-backdrop" id="modal-mtto-arreglo"><div class="modal-box mtto-modal" role="dialog" aria-modal="true" aria-labelledby="mtto-form-title"><div id="mtto-wizard"></div></div></div>';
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
      kind: opts.kind || (opts.plan_id ? 'service' : ''), status: opts.status || '', workshop_id: '', total_cost: '', invoice_number: '', taller_in: '', taller_out: '',
      receipt_path: '', notes: '', jobs: jobs, file: null, lockTruck: !!(opts.lockTruck && truck), review: false
    };
    S.kmOk = false;
    // Con el camión ya elegido (desde su ficha o un aviso) arranca en "Qué se hizo".
    openForm('Cargar arreglo', truck ? 1 : 0, truck ? 1 : 0);
  }

  async function editar(id, review) {
    var r = findRepair(id);
    if (!r || !r.can_edit) return;
    try { await loadCatalog(); } catch (e) { notify(errMsg(e), 'error'); return; }
    S.form = {
      repair_id: r.repair_id, truck_id: r.truck_id, performed_on: String(r.performed_on).slice(0, 10), km: r.km == null ? '' : r.km, hours: r.hours == null ? '' : r.hours,
      kind: r.kind, status: r.status, workshop_id: r.workshop_id || '', total_cost: r.total_cost == null ? '' : Math.round(r.total_cost), invoice_number: r.invoice_number || '',
      taller_in: r.taller_in ? String(r.taller_in).slice(0, 10) : '', taller_out: r.taller_out ? String(r.taller_out).slice(0, 10) : '',
      receipt_path: r.receipt_path || '', notes: r.notes || '', file: null, lockTruck: false, review: !!review,
      jobs: (r.jobs.length ? r.jobs : [emptyJob()]).map(function (j) { return { system_id: j.system_id, job_id: j.job_id || (j.other_text ? 'otro' : ''), other_text: j.other_text || '', position: j.position || '', part: j.part || '' }; })
    };
    S.kmOk = true;
    // Revisar arranca en los trabajos (lo que suele haber que pasar a la lista); editar, en el resumen.
    openForm(review ? 'Revisar arreglo #' + r.repair_id : 'Editar arreglo #' + r.repair_id, review ? 1 : 3, 3);
  }

  function openForm(title, step, max) {
    Object.assign(W, { step: step || 0, max: Math.max(max || 0, step || 0), error: '', field: '', saving: false, title: title });
    open('modal-mtto-arreglo');
    emit();
    mountWizard();
  }
  function closeForm() { close('modal-mtto-arreglo'); S.form = null; W.saving = false; emit(); }

  function kmWarning() {
    var f = S.form, t = f && truckById(f.truck_id);
    if (!t || t.current_km == null || f.km === '' || f.km == null) return '';
    var km = Number(f.km), last = Number(t.current_km);
    if (km < last && f.performed_on === hoy()) return 'El km es menor al último registrado (' + num(last) + ').';
    if (km > last + KM_SALTO) return 'El km supera en más de ' + num(KM_SALTO) + ' al último registrado (' + num(last) + ').';
    return '';
  }

  /* Primer error de un paso: [mensaje, campo]. El campo se enfoca. */
  function stepError(i) {
    var f = S.form;
    if (i === 0) {
      if (!f.truck_id) return ['Elegí el camión', 'truck_id'];
      if (!f.performed_on) return ['Ingresá la fecha', 'performed_on'];
      if (f.performed_on > hoy()) return ['La fecha no puede ser futura', 'performed_on'];
      if (f.km === '' || f.km == null || !(Number(f.km) >= 0)) return ['Ingresá el kilometraje', 'km'];
      if (kmWarning() && !S.kmOk && !f.repair_id) return ['Revisá el km y confirmalo si está bien', 'km_ok'];
      return null;
    }
    if (i === 1) {
      if (!f.kind) return ['Elegí el tipo de arreglo', 'kind'];
      for (var k = 0; k < f.jobs.length; k++) {
        var j = f.jobs[k];
        if (!j.system_id) return ['Elegí el sistema del trabajo ' + (k + 1), 'job-' + k + '-system'];
        if (!j.job_id) return ['Elegí el trabajo ' + (k + 1), 'job-' + k + '-job'];
        if (j.job_id === 'otro' && !String(j.other_text || '').trim()) return ['Escribí qué se hizo en el trabajo ' + (k + 1), 'job-' + k + '-other'];
      }
      return null;
    }
    if (i === 2) {
      if (!f.status) return ['Elegí el estado', 'status'];
      if (f.total_cost !== '' && f.total_cost != null && (!(Number(f.total_cost) >= 0) || Math.round(Number(f.total_cost)) !== Number(f.total_cost))) return ['El costo va en pesos enteros, sin centavos', 'total_cost'];
      if (f.taller_out && !f.taller_in) return ['Ingresá también el día que entró al taller', 'taller_in'];
      if (f.taller_in && f.taller_out && f.taller_out < f.taller_in) return ['La salida no puede ser antes del ingreso', 'taller_out'];
      if ((f.taller_in && f.taller_in > hoy()) || (f.taller_out && f.taller_out > hoy())) return ['Las fechas del taller no pueden ser futuras', f.taller_in > hoy() ? 'taller_in' : 'taller_out'];
      if (f.status === 'resuelto' && !f.workshop_id) return ['Elegí el taller para marcarlo resuelto', 'workshop_id'];
      if (f.status === 'resuelto' && (f.total_cost === '' || f.total_cost == null)) return ['Ingresá el costo final para marcarlo resuelto', 'total_cost'];
      if (f.file && f.file.size > MAX_FILE) return ['El comprobante pesa más de 10 MB', 'file'];
      return null;
    }
    return null;
  }
  function validate() { for (var i = 0; i < 3; i++) { var e = stepError(i); if (e) return e[0]; } return ''; }

  function fail(i, e) { setW({ step: i, max: Math.max(W.max, i), error: e[0], field: e[1], tick: W.tick + 1 }); }
  function next() {
    var e = stepError(W.step);
    if (e) return fail(W.step, e);
    setW({ step: W.step + 1, max: Math.max(W.max, W.step + 1), error: '', field: '' });
  }
  function back() { if (W.step > 0) setW({ step: W.step - 1, error: '', field: '' }); else closeForm(); }
  function goStep(i) {
    if (i > W.max) return;
    for (var k = 0; k < i; k++) { var e = stepError(k); if (e) return fail(k, e); }
    setW({ step: i, error: '', field: '' });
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
    if (W.saving || !S.form) return;
    for (var i = 0; i < 3; i++) { var e = stepError(i); if (e) return fail(i, e); }
    setW({ saving: true, error: '' });
    var f = S.form;
    try {
      var receipt = f.receipt_path || null;
      if (f.file) receipt = await uploadReceipt(f.file);
      var payload = {
        repair_id: f.repair_id, truck_id: Number(f.truck_id), performed_on: f.performed_on, km: Number(f.km),
        hours: f.hours === '' || f.hours == null ? null : Number(f.hours), kind: f.kind, status: f.status,
        workshop_id: f.workshop_id ? Number(f.workshop_id) : null, total_cost: f.total_cost === '' || f.total_cost == null ? null : Number(f.total_cost),
        invoice_number: f.invoice_number || null, receipt_path: receipt, notes: f.notes || null,
        taller_in: f.taller_in || null, taller_out: f.taller_out || null,
        jobs: f.jobs.map(function (j) {
          return { system_id: Number(j.system_id), job_id: j.job_id && j.job_id !== 'otro' ? Number(j.job_id) : null,
            other_text: j.job_id === 'otro' ? String(j.other_text || '').trim() : null, position: j.position || null, part: j.part || null };
        })
      };
      var saved = await rpc('maint_repair_save_v1', { p: payload });
      notify(f.repair_id ? 'Arreglo #' + saved.repair_id + ' actualizado' : 'Arreglo #' + saved.repair_id + ' guardado', 'success');
      closeForm();
      afterChange(saved, payload.truck_id);
    } catch (err) {
      setW({ saving: false, error: errMsg(err), field: '' });
    }
  }

  var Wizard = null, wizRoot = null;
  function mountWizard() {
    var el = document.getElementById('mtto-wizard');
    if (!el) return;
    if (!global.AuxiliosReact || !global.AuxiliosReact.load) { el.innerHTML = '<p class="mtto-empty mtto-error" role="alert">No se pudo abrir la ficha. Recargá la página.</p>'; return; }
    if (wizRoot) return;
    el.innerHTML = '<p class="mtto-empty">Abriendo la ficha…</p>';
    global.AuxiliosReact.load().then(function (lib) {
      if (!Wizard) Wizard = buildWizard(lib);
      if (!wizRoot) { el.innerHTML = ''; wizRoot = lib.ReactDOM.createRoot(el); wizRoot.render(lib.React.createElement(Wizard)); }
    }).catch(function () { el.innerHTML = '<p class="mtto-empty mtto-error" role="alert">No se pudo abrir la ficha. Recargá la página.</p>'; });
  }

  function buildWizard(lib) {
    var React = lib.React, html = lib.html;
    var useEffect = React.useEffect, useRef = React.useRef, useState = React.useState;
    function useStore() { React.useSyncExternalStore(subscribe, function () { return ver; }); return { f: S.form, w: W }; }
    function Icon(p) { return html`<svg className="ax-icon" aria-hidden="true"><use href=${'/ui/icons.svg#' + p.n}/></svg>`; }

    /* Botones de opción (role=radio) con flechas del teclado: reemplazan a los
       desplegables para que todo se elija con un toque. */
    function Choices(p) {
      var refs = useRef([]);
      var idx = Math.max(0, p.options.findIndex(function (o) { return String(o[0]) === String(p.value); }));
      function key(e, i) {
        var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        var n = (i + d + p.options.length) % p.options.length;
        if (refs.current[n]) refs.current[n].focus();
        p.onPick(p.options[n][0]);
      }
      return html`<div className=${'mtto-choices' + (p.list ? ' mtto-choices-list' : '') + (p.invalid ? ' is-invalid' : '')} role="radiogroup" aria-label=${p.label} data-field=${p.field}>
        ${p.options.map(function (o, i) {
          var on = String(o[0]) === String(p.value);
          return html`<button key=${String(o[0])} type="button" role="radio" aria-checked=${on} tabIndex=${i === idx ? 0 : -1} ref=${function (el) { refs.current[i] = el; }} className=${'mtto-choice' + (on ? ' on' : '')} onClick=${function () { p.onPick(o[0]); }} onKeyDown=${function (e) { key(e, i); }}>
            ${p.list ? html`<span className="mtto-radio" aria-hidden="true"></span>` : null}<span><b>${o[1]}</b>${o[2] ? html`<small>${o[2]}</small>` : null}</span>${o[3] ? html`<${Icon} n=${o[3]}/>` : null}
          </button>`;
        })}
      </div>`;
    }
    function Field(p) {
      return html`<div className=${'mtto-wf' + (p.className ? ' ' + p.className : '')}><span className="mtto-wl" id=${p.id}>${p.label}${p.opt ? html` <i>opcional</i>` : null}</span>${p.children}${p.help ? html`<small className="mtto-wh">${p.help}</small>` : null}</div>`;
    }
    function bad(field) { return W.field === field; }

    function TruckStep() {
      var f = S.form, t = truckById(f.truck_id);
      var st = useState(''), q = st[0], setQ = st[1];
      var list = (f.repair_id ? cat().trucks : activeTrucks()).filter(function (x) { return !q || (x.plate + ' ' + (x.numero_interno || '')).toLowerCase().indexOf(q.toLowerCase()) >= 0; });
      function pick(id) {
        var tr = truckById(id), p = { truck_id: tr.truck_id };
        if (!f.repair_id) { p.km = tr.current_km != null ? tr.current_km : ''; p.hours = tr.registra_horas && tr.current_hours ? tr.current_hours : ''; }
        S.kmOk = false; setForm(p);
        if (W.field === 'truck_id') setW({ error: '', field: '' });
      }
      var warn = kmWarning();
      return html`<div className="mtto-wsteps">
        ${f.lockTruck ? html`<${Field} label="Camión"><div className="mtto-locked"><${Icon} n="truck"/><b>${truckLabel(t)}</b><small>${t && t.current_km != null ? num(t.current_km) + ' km' : ''}</small></div><//>` : html`<${Field} label="Camión *">
          ${cat().trucks.length > 6 ? html`<label className="mtto-search mtto-wsearch"><${Icon} n="search"/><input className="ax-input" type="search" autoComplete="off" placeholder="Buscar patente o número interno…" aria-label="Buscar camión" value=${q} onChange=${function (e) { setQ(e.target.value); }}/></label>` : null}
          <${Choices} list label="Camión" field="truck_id" invalid=${bad('truck_id')} value=${f.truck_id} onPick=${pick}
            options=${list.slice(0, 40).map(function (x) { return [x.truck_id, truckLabel(x), x.current_km != null ? num(x.current_km) + ' km' : '']; })}/>
          ${!list.length ? html`<p className="mtto-dim">Ningún camión con esa búsqueda.</p>` : null}
        <//>`}
        <div className="mtto-wgrid">
          <${Field} label="Fecha *"><input className=${'ax-input' + (bad('performed_on') ? ' is-invalid' : '')} type="date" data-field="performed_on" max=${hoy()} value=${f.performed_on} onChange=${function (e) { S.kmOk = false; setForm({ performed_on: e.target.value }); }}/><//>
          <${Field} label="Km *" help=${t && t.current_km != null ? 'Último registrado: ' + num(t.current_km) + ' km' : ''}><input className=${'ax-input mtto-mono' + (bad('km') ? ' is-invalid' : '')} type="number" inputMode="numeric" min="0" step="1" data-field="km" value=${f.km} onChange=${function (e) { S.kmOk = false; setForm({ km: e.target.value }); }}/><//>
          ${t && t.registra_horas ? html`<${Field} label="Horas de motor" opt><input className="ax-input mtto-mono" type="number" inputMode="numeric" min="0" step="1" value=${f.hours} onChange=${function (e) { setForm({ hours: e.target.value }); }}/><//>` : null}
        </div>
        ${warn ? html`<div className="mtto-warn" role="status"><${Icon} n="triangle-alert"/><div>${warn}<label className="mtto-check"><input type="checkbox" data-field="km_ok" checked=${!!S.kmOk} onChange=${function (e) { S.kmOk = e.target.checked; setW({ error: '', field: '' }); }}/> Sí, el km está bien</label></div></div>` : null}
      </div>`;
    }

    function JobCard(p) {
      var j = p.job, i = p.i;
      var systems = cat().systems.filter(function (s) { return s.is_active || String(s.system_id) === String(j.system_id); });
      var jobs = cat().jobs.filter(function (x) { return String(x.system_id) === String(j.system_id) && (x.is_active || String(x.job_id) === String(j.job_id)); });
      var sys = sysById(j.system_id), job = jobById(j.job_id), other = j.job_id === 'otro';
      var showPos = (job && job.uses_position) || (other && sys && POSITION_SYSTEMS.indexOf(sys.code) >= 0) || !!j.position;
      function clear() { if (W.field && W.field.indexOf('job-' + i) === 0) setW({ error: '', field: '' }); }
      return html`<div className="mtto-wjob">
        <div className="mtto-wjob-h"><b>Trabajo ${i + 1}</b>${p.count > 1 ? html`<button type="button" className="ax-btn ax-btn-sm ax-btn-ghost" onClick=${function () { var js = S.form.jobs.slice(); js.splice(i, 1); setForm({ jobs: js }); }}>Quitar</button>` : null}</div>
        <${Field} label="Sistema"><${Choices} label=${'Sistema del trabajo ' + (i + 1)} field=${'job-' + i + '-system'} invalid=${bad('job-' + i + '-system')} value=${j.system_id}
          options=${systems.map(function (s) { return [s.system_id, s.name]; })} onPick=${function (v) { clear(); setJob(i, { system_id: v, job_id: '', other_text: '', position: '' }); }}/><//>
        ${j.system_id ? html`<${Field} label="Trabajo"><${Choices} label=${'Trabajo ' + (i + 1)} field=${'job-' + i + '-job'} invalid=${bad('job-' + i + '-job')} value=${j.job_id}
          options=${jobs.map(function (x) { return [x.job_id, x.name + (x.plan_id ? ' ↻' : '')]; }).concat([['otro', 'Otro…']])} onPick=${function (v) { clear(); setJob(i, { job_id: v, other_text: v === 'otro' ? j.other_text : '' }); }}/><//>` : null}
        ${other ? html`<${Field} label="¿Qué se hizo?" help=${isAdmin() ? '' : 'Escribilo corto. Administración lo pasa a la lista.'}><input className=${'ax-input' + (bad('job-' + i + '-other') ? ' is-invalid' : '')} data-field=${'job-' + i + '-other'} maxLength="200" value=${j.other_text} placeholder="Ej: Cambio de espejo derecho…" onChange=${function (e) { clear(); setJob(i, { other_text: e.target.value }); }}/><//>` : null}
        ${j.system_id ? html`<div className="mtto-wgrid">
          ${showPos ? html`<${Field} label="Posición"><${Choices} label="Posición" value=${j.position || ''} options=${POSITIONS.filter(function (x) { return x[0]; }).map(function (x) { return [x[0], x[1]]; })} onPick=${function (v) { setJob(i, { position: j.position === v ? '' : v }); }}/><//>` : null}
          <${Field} label="Repuesto / marca" opt><input className="ax-input" maxLength="120" value=${j.part} placeholder="Ej: Moura 12x180…" onChange=${function (e) { setJob(i, { part: e.target.value }); }}/><//>
        </div>` : null}
        ${job && job.plan_id ? html`<p className="mtto-hint"><${Icon} n="refresh-cw"/>Este trabajo reinicia el plan «${job.plan_name || job.name}» cuando el arreglo queda Resuelto.</p>` : null}
      </div>`;
    }
    function JobsStep() {
      var f = S.form;
      return html`<div className="mtto-wsteps">
        <${Field} label="Tipo de arreglo *"><${Choices} label="Tipo de arreglo" field="kind" invalid=${bad('kind')} value=${f.kind} options=${KINDS} onPick=${function (v) { if (W.field === 'kind') setW({ error: '', field: '' }); setForm({ kind: v }); }}/><//>
        ${f.jobs.map(function (j, i) { return html`<${JobCard} key=${i} job=${j} i=${i} count=${f.jobs.length}/>`; })}
        ${f.jobs.length < 30 ? html`<button type="button" className="ax-btn ax-btn-sm mtto-wadd" onClick=${function () { setForm({ jobs: S.form.jobs.concat([emptyJob()]) }); }}><${Icon} n="plus"/>Agregar otro trabajo</button>` : null}
      </div>`;
    }

    function CloseStep() {
      var f = S.form, resuelto = f.status === 'resuelto';
      var statuses = STATUSES.filter(function (s) { return s[0] !== 'cancelado' || f.repair_id; });
      var workshops = cat().workshops.filter(function (w) { return w.is_active || String(w.workshop_id) === String(f.workshop_id); }).map(function (w) { return [w.workshop_id, w.name]; });
      if (!resuelto) workshops = workshops.concat([['', 'Todavía no sé']]);
      function clear(k) { if (W.field === k) setW({ error: '', field: '' }); }
      return html`<div className="mtto-wsteps">
        <${Field} label="¿En qué está? *"><${Choices} list label="Estado" field="status" invalid=${bad('status')} value=${f.status} options=${statuses} onPick=${function (v) { clear('status'); setForm(v === 'en_taller' && !f.taller_in ? { status: v, taller_in: f.performed_on } : { status: v }); }}/><//>
        <${Field} label=${'Taller' + (resuelto ? ' *' : '')} help=${isAdmin() ? '' : 'Si el taller no está, avisá a Administración para que lo agregue.'}><${Choices} label="Taller" field="workshop_id" invalid=${bad('workshop_id')} value=${f.workshop_id} options=${workshops} onPick=${function (v) { clear('workshop_id'); setForm({ workshop_id: v }); }}/><//>
        ${f.status === 'en_taller' || f.status === 'resuelto' ? html`<div className="mtto-wgrid">
          <${Field} label="Entró al taller" opt help="Para medir los días parado"><input className=${'ax-input' + (bad('taller_in') ? ' is-invalid' : '')} type="date" data-field="taller_in" max=${hoy()} value=${f.taller_in} onChange=${function (e) { clear('taller_in'); setForm({ taller_in: e.target.value }); }}/><//>
          <${Field} label="Salió del taller" opt help=${f.status === 'en_taller' ? 'Vacío si sigue adentro' : ''}><input className=${'ax-input' + (bad('taller_out') ? ' is-invalid' : '')} type="date" data-field="taller_out" min=${f.taller_in || ''} max=${hoy()} value=${f.taller_out} onChange=${function (e) { clear('taller_out'); setForm({ taller_out: e.target.value }); }}/><//>
        </div>` : null}
        <div className="mtto-wgrid">
          <${Field} label=${'Costo final' + (resuelto ? ' *' : '')} opt=${!resuelto}><div className="mtto-money"><i>$</i><input className=${'ax-input mtto-mono' + (bad('total_cost') ? ' is-invalid' : '')} data-field="total_cost" type="number" inputMode="numeric" min="0" step="1" value=${f.total_cost} placeholder="Con IVA" onChange=${function (e) { clear('total_cost'); setForm({ total_cost: e.target.value }); }}/></div><//>
          <${Field} label="N° de factura" opt><input className="ax-input" maxLength="40" value=${f.invoice_number} onChange=${function (e) { setForm({ invoice_number: e.target.value }); }}/><//>
        </div>
        <${Field} label="Foto de la factura" opt><label className="mtto-wfile" data-field="file"><${Icon} n="camera"/><span>${f.file ? f.file.name : f.receipt_path ? 'Ya tiene un comprobante (tocá para cambiarlo)' : 'Sacar foto o elegir archivo'}</span>
          <input type="file" accept="image/*,application/pdf" onChange=${function (e) { clear('file'); setForm({ file: (e.target.files && e.target.files[0]) || null }); }}/></label><//>
        <${Field} label="Observaciones" opt><textarea className="ax-textarea" rows="2" maxLength="1000" value=${f.notes} placeholder="Lo que no entra en los campos de arriba…" onChange=${function (e) { setForm({ notes: e.target.value }); }}></textarea><//>
      </div>`;
    }

    function ReviewStep() {
      var f = S.form, t = truckById(f.truck_id), w = cat().workshops.find(function (x) { return String(x.workshop_id) === String(f.workshop_id); });
      function Block(p) { return html`<section className="mtto-wrev"><div className="mtto-wrev-h"><h4>${p.title}</h4><button type="button" className="ax-btn ax-btn-sm ax-btn-ghost" onClick=${function () { goStep(p.step); }}>Cambiar</button></div>${p.children}</section>`; }
      return html`<div className="mtto-wsteps">
        <${Block} title="Camión" step=${0}><p><b>${truckLabel(t)}</b> · ${fecha(f.performed_on, true)} · ${num(f.km)} km${f.hours ? ' · ' + num(f.hours) + ' h' : ''}</p><//>
        <${Block} title=${label(KINDS, f.kind)} step=${1}><ul className="mtto-wrev-jobs">${f.jobs.map(function (j, i) {
          var s = sysById(j.system_id), jb = jobById(j.job_id);
          return html`<li key=${i}><span className="mtto-sys">${s ? s.name : ''}</span> ${j.job_id === 'otro' ? 'Otro: ' + j.other_text : jb ? jb.name : ''}${j.position ? ' (' + label(POSITIONS, j.position).toLowerCase() + ')' : ''}${j.part ? ' · ' + j.part : ''}</li>`;
        })}</ul><//>
        <${Block} title="Estado y costo" step=${2}><p><b>${label(STATUSES, f.status)}</b>${w ? ' · ' + w.name : ''}${f.total_cost !== '' && f.total_cost != null ? ' · ' + money(f.total_cost) : ''}${f.invoice_number ? ' · Factura ' + f.invoice_number : ''}</p>
          ${f.taller_in ? html`<p className="mtto-dim">En el taller desde ${fecha(f.taller_in, true)}${f.taller_out ? ' hasta ' + fecha(f.taller_out, true) : ' (sigue adentro)'}</p>` : null}
          ${f.file || f.receipt_path ? html`<p className="mtto-dim">Con comprobante adjunto</p>` : null}${f.notes ? html`<p className="mtto-notes">${f.notes}</p>` : null}<//>
        ${f.status === 'resuelto' && f.jobs.some(function (j) { var jb = jobById(j.job_id); return jb && jb.plan_id; }) ? html`<p className="mtto-hint"><${Icon} n="refresh-cw"/>Al guardar se reinicia el plan de service de este camión.</p>` : null}
      </div>`;
    }

    function WizardView() {
      var st = useStore(), f = st.f, w = st.w;
      var head = useRef(null), body = useRef(null);
      useEffect(function () { if (head.current) head.current.focus({ preventScroll: true }); if (body.current) body.current.scrollTop = 0; }, [w.step, !!f]);
      useEffect(function () {
        if (!w.field) return;
        var el = document.querySelector('#mtto-wizard [data-field="' + w.field + '"]');
        if (!el) return;
        var target = el.matches('input,select,textarea,button') ? el : el.querySelector('[aria-checked="true"],button,input');
        if (target) { target.focus({ preventScroll: true }); if (target.scrollIntoView) target.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      }, [w.tick]);
      if (!f) return null;
      var t = truckById(f.truck_id), s = STEPS[w.step], last = w.step === STEPS.length - 1;
      var ctx = [t ? truckLabel(t) : '', f.performed_on ? fecha(f.performed_on) : '', f.km !== '' ? num(f.km) + ' km' : ''].filter(Boolean).join(' · ');
      return html`<div className="mtto-wiz" onKeyDown=${function (e) { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); if (last) guardar(); else next(); } }}>
        <nav className="mtto-wrail" aria-label="Pasos">
          <h2 id="mtto-form-title">${w.title}</h2><p>${ctx || 'Completá los 4 pasos'}</p>
          <ol>${STEPS.map(function (x, i) {
            var cls = i < w.step ? 'done' : i === w.step ? 'cur' : 'up';
            return html`<li key=${x[0]} className=${cls}><button type="button" disabled=${i > w.max} aria-current=${i === w.step ? 'step' : undefined} onClick=${function () { goStep(i); }}>
              <span className="mtto-wn" aria-hidden="true">${i < w.step ? html`<${Icon} n="check"/>` : i + 1}</span><span><b>${x[1]}</b><small>${x[2]}</small></span></button></li>`;
          })}</ol>
        </nav>
        <div className="mtto-wbody">
          <header className="mtto-whead">
            <div className="mtto-wprog" aria-hidden="true">${STEPS.map(function (x, i) { return html`<span key=${x[0]} className=${i <= w.step ? 'on' : ''}></span>`; })}</div>
            <div><small>Paso ${w.step + 1} de ${STEPS.length}</small><h3 tabIndex="-1" ref=${head}>${s[3]}</h3></div>
            <button type="button" className="modal-close" aria-label="Cerrar" onClick=${closeForm}>×</button>
          </header>
          <div className="mtto-wmain" ref=${body}>
            ${w.step === 0 ? html`<${TruckStep}/>` : w.step === 1 ? html`<${JobsStep}/>` : w.step === 2 ? html`<${CloseStep}/>` : html`<${ReviewStep}/>`}
          </div>
          <div className="mtto-werr" role="alert" aria-live="assertive">${w.error ? html`<${Icon} n="circle-alert"/>${w.error}` : null}</div>
          <footer className="mtto-wfoot">
            <button type="button" className="ax-btn ax-btn-ghost" onClick=${back}>${w.step ? html`<${Icon} n="chevron-left"/>Atrás` : 'Cancelar'}</button>
            ${last
              ? html`<button type="button" className="ax-btn ax-btn-primary" disabled=${w.saving} onClick=${guardar}>${w.saving ? 'Guardando…' : f.review ? 'Guardar revisado' : f.repair_id ? 'Guardar cambios' : 'Guardar arreglo'}</button>`
              : html`<button type="button" className="ax-btn ax-btn-primary" onClick=${next}><span className="mtto-hide-m">Siguiente: ${STEPS[w.step + 1][1]}</span><span className="mtto-show-m">Siguiente</span><${Icon} n="chevron-right"/></button>`}
          </footer>
        </div>
      </div>`;
    }
    return WizardView;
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
      afterChange(null, r.truck_id);
    } catch (e) { notify(errMsg(e), 'error'); }
  }

  function afterChange(saved, truckId) {
    if (truckId != null) delete S.plans[truckId];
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

  /* Abre Mantenimiento en una pestaña; con camión, en su ficha. */
  function ver(view, truckId) {
    if (view) S.view = view;
    if (truckId != null) { S.view = 'camiones'; S.selTruck = Number(truckId); S.fchip = 'todos'; S.fq = ''; S.dtab = 'resumen'; S.drFresh = true; }
    var screen = document.getElementById('screen-mantenimiento');
    try { if (typeof closeModal === 'function') closeModal('modal-settings'); } catch (e) { /* */ }
    if (typeof global.goTo === 'function' && screen && (role() === 'administracion' || role() === 'supervision')) {
      if (screen.classList.contains('active')) renderScreen(); else global.goTo('mantenimiento');
      return true;
    }
    return false;
  }
  function verCamion(truckId) {
    if (ver('camiones', truckId)) return;
    try {
      if (typeof goTo === 'function') goTo('camion');
      setTimeout(function () { if (global.AuxiliosDetalleCamion && global.AuxiliosDetalleCamion.abrir) global.AuxiliosDetalleCamion.abrir(Number(truckId)); }, 60);
    } catch (e) { /* nada */ }
  }

  async function assignPlan(truckId) {
    var sel = document.getElementById('mtto-assign-plan'), planId = sel && sel.value;
    if (!planId) { notify('Elegí el plan para asignar', 'error'); if (sel) sel.focus(); return; }
    if (typeof suscribirCamionAPlan !== 'function') return;
    var r = await suscribirCamionAPlan(Number(truckId), Number(planId));
    if (!r || !r.ok) { notify((r && r.errorMsg) || 'No se pudo asignar el plan', 'error'); return; }
    notify('Plan asignado', 'success');
    await loadTruckPlans(truckId, true); renderScreen();
  }
  async function removePlan(truckId, planId) {
    var k = truckId + ':' + planId;
    if (S.quitar !== k) { S.quitar = k; renderScreen(); setTimeout(function () { if (S.quitar === k) { S.quitar = null; renderScreen(); } }, 4000); return; }
    S.quitar = null;
    if (typeof desactivarSuscripcionPlan !== 'function') return;
    var r = await desactivarSuscripcionPlan(Number(truckId), Number(planId));
    if (!r || !r.ok) { notify((r && r.errorMsg) || 'No se pudo quitar el plan', 'error'); renderScreen(); return; }
    notify('Plan quitado de este camión', 'success');
    await loadTruckPlans(truckId, true); renderScreen();
  }

  // ── Listas: talleres, sistemas y trabajos ──────────────────────────────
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
    function add(kind, ph) { return admin ? '<div class="mtto-cfg-add"><input class="ax-input" data-cfg-new="' + kind + '" placeholder="' + esc(ph) + '…" aria-label="' + esc(ph) + '"><button type="button" class="ax-btn ax-btn-sm" data-cfg-add="' + kind + '">' + ico('plus') + 'Agregar</button></div>' : ''; }
    el.innerHTML = '<div class="mtto-cfg">' +
      '<p class="mtto-cfg-intro">Un elemento que no se usa más se desactiva: no se borra para no perder el historial.</p>' +
      '<div class="mtto-cfg-cols">' +
      '<section><h4>Talleres</h4><ul>' + c.workshops.map(function (w) { return item('workshop', w.workshop_id, w.name, w.is_active); }).join('') + '</ul>' + add('workshop', 'Nuevo taller') + '</section>' +
      '<section><h4>Sistemas</h4><ul>' + c.systems.map(function (s) { return item('system', s.system_id, s.name, s.is_active); }).join('') + '</ul>' + add('system', 'Nuevo sistema') + '</section>' +
      '<section class="mtto-cfg-jobs"><h4>Trabajos de <select class="ax-select" id="mtto-cfg-system" aria-label="Sistema">' + c.systems.map(function (s) { return '<option value="' + s.system_id + '"' + (String(s.system_id) === S.cfgSystem ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></h4><ul>' +
        jobs.map(function (j) {
          var extra = '<select class="ax-select mtto-cfg-plan" data-cfg-plan="' + j.job_id + '"' + (admin ? '' : ' disabled') + ' title="Si lo elegís, cargar este trabajo reinicia ese plan de service"><option value="">Sin plan</option>' +
            c.plans.map(function (p) { return '<option value="' + p.id + '"' + (String(p.id) === String(j.plan_id) ? ' selected' : '') + '>↻ ' + esc(p.name) + '</option>'; }).join('') +
            (j.plan_id && !c.plans.some(function (p) { return String(p.id) === String(j.plan_id); }) ? '<option value="' + j.plan_id + '" selected>↻ ' + esc(j.plan_name || 'Plan') + '</option>' : '') + '</select>' +
            '<label class="mtto-cfg-pos" title="Pide delantero/trasero/izquierdo/derecho"><input type="checkbox" data-cfg-pos="' + j.job_id + '"' + (j.uses_position ? ' checked' : '') + (admin ? '' : ' disabled') + '>Posición</label>';
          return item('job', j.job_id, j.name, j.is_active, extra);
        }).join('') + (jobs.length ? '' : '<li class="mtto-dim">Sin trabajos en este sistema.</li>') + '</ul>' + add('job', 'Nuevo trabajo') + '</section>' +
    '</div></div>';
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

  // ── Eventos de la pantalla ─────────────────────────────────────────────
  function sugAction(b) {
    var a = b.dataset.act, truck = b.dataset.truck;
    if (a === 'nuevo-plan') return nuevo({ truck_id: truck, plan_id: b.dataset.plan, kind: 'service', status: 'resuelto', lockTruck: true });
    if (a === 'editar' || a === 'revisar') return editar(b.dataset.id, a === 'revisar');
    if (a === 'asignar') { S.dtab = 'planes'; renderScreen(); var s = document.getElementById('mtto-assign-plan'); if (s) { s.focus(); s.scrollIntoView({ block: 'center', behavior: 'smooth' }); } return; }
    if (a === 'ver-arreglos') {
      var sys = b.dataset.system ? cat().systems.find(function (x) { return x.name === b.dataset.system; }) : null;
      Object.assign(S, { view: 'arreglos', truck: String(truck), period: '12m', chip: 'todos', q: '', selected: null, selTruck: null });
      S.f = { system: sys ? String(sys.system_id) : '', workshop: '', kind: '', status: '' };
      renderScreen();
    }
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t.closest) return;
    var tab = t.closest('[data-mtto-view]');
    if (tab) { S.view = tab.dataset.mttoView; renderScreen(); return; }
    var fchip = t.closest('[data-mtto-fchip]');
    if (fchip && fchip.closest('#mtto-root')) { var c = fchip.dataset.mttoFchip; S.fchip = S.fchip === c && fchip.matches('.mtto-k, .mfl-k') ? 'todos' : c; renderScreen(); return; }
    var lay = t.closest('[data-mtto-layout]');
    if (lay) { S.layout = lay.dataset.mttoLayout === 'list' ? 'list' : 'grid'; saveLayout(S.layout); renderScreen(); return; }
    var dtab = t.closest('[data-mtto-dtab]');
    if (dtab) { S.dtab = dtab.dataset.mttoDtab; S.quitar = null; renderScreen(); return; }
    var trow = t.closest('[data-mtto-truck]');
    if (trow && trow.closest('#mtto-root')) { openTruckFlip(trow, Number(trow.dataset.mttoTruck)); return; }
    var cgo = t.closest('[data-mfl-go]');
    if (cgo && !t.closest('button')) { var car0 = cgo.closest('.mfl-car'); if (car0 && car0.dataset.swiped) { delete car0.dataset.swiped; return; } if (!cgo.classList.contains('on')) carGo(cgo.dataset.mflGo); return; }
    var chip = t.closest('[data-mtto-chip]');
    if (chip && chip.closest('#mtto-root')) { S.chip = S.chip === chip.dataset.mttoChip && chip.matches('.mtto-kpi, .mfl-k') ? 'todos' : chip.dataset.mttoChip; S.limit = PAGE; renderScreen(); return; }
    var per = t.closest('[data-mtto-period]');
    if (per && per.closest('#mtto-root')) { S.period = per.dataset.mttoPeriod; S.limit = PAGE; if (S.period === 'todo') ensureAll(); renderScreen(); return; }
    var mes = t.closest('[data-mtto-mes]');
    if (mes) { S.collapsed = S.collapsed || {}; S.collapsed[mes.dataset.mttoMes] = !S.collapsed[mes.dataset.mttoMes]; renderScreen(); return; }
    var row = t.closest('[data-mtto-row]');
    if (row && !t.closest('button')) { var id = Number(row.dataset.mttoRow); S.selected = S.selected === id ? null : id; renderScreen(); return; }
    var addCfg = t.closest('[data-cfg-add]');
    if (addCfg) {
      var host = addCfg.closest('.mtto-cfg-host');
      var kind = addCfg.dataset.cfgAdd, input = host.querySelector('[data-cfg-new="' + kind + '"]');
      var nm = input ? input.value.trim() : '';
      if (nm.length < 2) { notify('Escribí un nombre', 'error'); return; }
      saveCatalog({ kind: kind, name: nm, system_id: kind === 'job' ? Number(S.cfgSystem) : undefined }, host);
      return;
    }
    var b = t.closest('[data-mtto]');
    if (!b) return;
    var a = b.dataset.mtto;
    if (a === 'nuevo') return nuevo({});
    if (a === 'nuevo-camion') return nuevo({ truck_id: b.dataset.truck, lockTruck: true });
    if (a === 'nuevo-plan') return isAdmin() ? nuevo({ truck_id: b.dataset.truck, plan_id: b.dataset.plan, kind: 'service', status: 'resuelto', lockTruck: true }) : null;
    if (a === 'sug') return sugAction(b);
    if (a === 'editar') return editar(b.dataset.id, b.dataset.review === '1');
    if (a === 'borrar') return borrar(b.dataset.id, b);
    if (a === 'cerrar-detalle') { S.selected = null; renderScreen(); return; }
    if (a === 'cerrar-camion') return closeTruck();
    if (a === 'dr-ir') { if (b.dataset.truck) carGo(b.dataset.truck); return; }
    if (a === 'car-ir') { carStep(Number(b.dataset.d) || 1); return; }
    if (a === 'abrir-camion') { Object.assign(S, { view: 'camiones', fchip: 'todos', fq: '' }); openTruck(b.dataset.truck, true); return; }
    if (a === 'ir-flota') { Object.assign(S, { view: 'camiones', fchip: b.dataset.chip || 'todos', selTruck: null }); renderScreen(); return; }
    if (a === 'ver-arreglo') { Object.assign(S, { view: 'arreglos', selected: Number(b.dataset.id), period: '12m', chip: 'todos', selTruck: null }); renderScreen(); return; }
    if (a === 'ver-mas') { S.limit = (S.limit || PAGE) + PAGE; renderScreen(); return; }
    if (a === 'excel') return exportExcel();
    if (a === 'limpiar') { Object.assign(S, { truck: '', q: '', chip: 'todos', f: { system: '', workshop: '', kind: '', status: '' } }); renderScreen(); return; }
    if (a === 'comprobante') return verComprobante(b.dataset.path);
    if (a === 'ver-camion') return verCamion(b.dataset.truck);
    if (a === 'asignar-plan') return assignPlan(b.dataset.truck);
    if (a === 'quitar-plan') return removePlan(b.dataset.truck, b.dataset.plan);
    if (a === 'plan-nuevo' && typeof global.openAdminPlanModal === 'function') return global.openAdminPlanModal();
    if (a === 'plan-editar' && typeof global.abrirEditarPlan === 'function') return global.abrirEditarPlan(b.dataset.id);
    if (a === 'plan-estado' && typeof global.toggleEstadoPlan === 'function') return global.toggleEstadoPlan(b.dataset.id, b.dataset.activo === 'true');
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && S.selTruck != null && S.view === 'camiones' && !document.querySelector('.modal-backdrop.open')) { closeTruck(); return; }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('[data-mtto-row], .mtto-kpi[data-mtto-chip], .mtto-kpi[data-mtto-fchip]')) { ev.preventDefault(); ev.target.click(); }
  });

  function keepFocus(id, pos) { var q = document.getElementById(id); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (e) { /* */ } } }
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === 'mtto-q') { S.q = t.value; var p = t.selectionStart; renderScreen(); keepFocus('mtto-q', p); }
    if (t.id === 'mtto-fq') { S.fq = t.value; var p2 = t.selectionStart; renderScreen(); keepFocus('mtto-fq', p2); }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === 'mtto-period') { S.period = t.value; renderScreen(); return; }
    if (t.id === 'mtto-truck') { S.truck = t.value; renderScreen(); return; }
    if (t.dataset && t.dataset.mttoF) { S.f = Object.assign({}, S.f); S.f[t.dataset.mttoF] = t.value; renderScreen(); return; }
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
    }
  });

  // ── Arranque ───────────────────────────────────────────────────────────
  function init() {
    inject();
    try {
      if (typeof SCREENS !== 'undefined') SCREENS.mantenimiento = { title: 'Mantenimiento', sub: 'Planes, arreglos y talleres de la flota' };
    } catch (e) { /* sin SCREENS */ }
    if (typeof global.goTo === 'function' && !global.__mttoNav) {
      var previous = global.goTo;
      global.goTo = function (name) { previous(name); if (name === 'mantenimiento') loadScreen(); else if (S.selTruck != null) { S.selTruck = null; renderDrawer(null); } };
      global.__mttoNav = true;
    }
    var n = 0, timer = setInterval(function () { applyRole(); if (role() || ++n > 40) clearInterval(timer); }, 250);
  }

  global.AuxMantenimiento = {
    nuevo: nuevo, editar: editar, cargar: loadScreen, renderTruckList: renderTruckList, renderConfig: renderConfig,
    ver: ver, verCamion: verCamion, recargarPlanes: recargarPlanes,
    applyRole: applyRole, canWrite: canWrite, canRead: canRead,
    _test: { S: S, W: W, jobsText: jobsText, kmWarning: kmWarning, validate: validate, stepError: stepError, periodRange: periodRange, kpis: kpis, filtered: filtered,
      truckSummary: truckSummary, fleetFiltered: fleetFiltered, fleetStats: fleetStats, planColumns: planColumns, monthKeys: monthKeys, moneyK: moneyK, planTxt: planTxt, planPct: planPct, next: next, goStep: goStep }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window);
