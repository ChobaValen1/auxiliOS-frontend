/* AuxiliOS · Mantenimiento > Configuración (v1)
   Una sola pantalla dentro de Mantenimiento (no es una pestaña) para administrar planes de service,
   talleres, sistemas y trabajos, y los planes base por tipo de móvil.
   Reglas CRUD: nombres únicos y validados; dar de baja y reactivar con confirmación; eliminar SÓLO lo que
   nunca se usó (si tiene uso, se da de baja); sólo Administración escribe, Supervisión lee.
   Todos los formularios son modales compactos que entran sin scroll. */
(function (global) {
  'use strict';

  var C = { uso: null, sys: null, modal: null, busy: false, err: '', open: 'planes' };

  function A() { return global.AuxMantenimiento && global.AuxMantenimiento._api; }
  function esc(v) { return A().esc(v); }
  function ico(n) { return A().ico(n); }
  function admin() { return A().isAdmin(); }

  var KIND = {
    plan: { uno: 'plan', art: 'el', titulo: 'plan de service' },
    workshop: { uno: 'taller', art: 'el', titulo: 'taller' },
    system: { uno: 'sistema', art: 'el', titulo: 'sistema' },
    job: { uno: 'trabajo', art: 'el', titulo: 'trabajo' }
  };

  async function load(force) {
    var a = A();
    await Promise.all([a.loadCatalog(force), a.loadPlanCatalog()]);
    try { C.uso = await a.rpc('maint_catalog_usage_v1'); } catch (e) { C.uso = C.uso || null; }
  }
  function plans() { return (A().S.planCat || []).slice().sort(function (x, y) { return (x.activo ? 0 : 1) - (y.activo ? 0 : 1) || String(x.name).localeCompare(String(y.name), 'es'); }); }
  function useOf(kind, id) {
    var u = C.uso && C.uso[kind]; if (!u) return null;
    var v = u[String(id)];
    return v == null ? 0 : v;
  }
  // Cuántas veces se usó (para decidir si se puede eliminar).
  function total(kind, id) {
    var v = useOf(kind, id);
    if (v == null) return null;
    if (kind === 'plan') return Number(v.camiones || 0) + Number(v.tipos || 0) + Number(v.services || 0) + Number(v.trabajos || 0);
    return Number(v);
  }
  function plural(n, s, p) { return n + ' ' + (n === 1 ? s : p); }
  function usoTexto(kind, id) {
    var v = useOf(kind, id);
    if (v == null) return '';
    if (kind === 'plan') {
      var out = [];
      if (v.camiones) out.push(plural(Number(v.camiones), 'camión', 'camiones'));
      if (v.tipos) out.push(plural(Number(v.tipos), 'tipo de móvil', 'tipos de móvil'));
      return out.join(' · ') || 'Sin camiones';
    }
    var n = Number(v);
    if (kind === 'system') { var js = A().cat().jobs.filter(function (j) { return String(j.system_id) === String(id); }).length; return plural(js, 'trabajo', 'trabajos') + (n ? ' · ' + plural(n - js, 'uso', 'usos') : ''); }
    return n ? plural(n, 'arreglo', 'arreglos') : 'Sin arreglos';
  }

  // ── Pantalla ────────────────────────────────────────────────────────────
  function acts(kind, id, active) {
    var d = ' data-kind="' + kind + '" data-id="' + id + '"';
    if (!admin()) return '<button type="button" class="mcf-btn" data-mcf="editar"' + d + '>Ver</button>';
    var used = total(kind, id) > 0;
    return '<span class="mcf-acts"><button type="button" class="mcf-ib" data-mcf="editar"' + d + ' aria-label="Editar" title="Editar">' + ico('pencil') + '</button>' +
      '<button type="button" class="mcf-ib" data-mcf="baja-fila"' + d + ' aria-label="' + (active ? 'Desactivar' : 'Reactivar') + '" title="' + (active ? 'Desactivar: deja de aparecer para elegir' : 'Reactivar') + '">' + ico(active ? 'eye-off' : 'rotate-ccw') + '</button>' +
      '<span class="mcf-sep" aria-hidden="true"></span>' +
      '<button type="button" class="mcf-ib mcf-ib-del' + (used ? ' used' : '') + '" data-mcf="eliminar-fila"' + d + ' aria-label="Eliminar" title="' + (used ? 'Ya se usó: no se puede eliminar, solo desactivar' : 'Eliminar') + '">' + ico('trash-2') + '</button></span>';
  }
  function row(kind, id, name, meta, active) {
    return '<li class="' + (active ? '' : 'off') + '" style="--i:' + (C.i = (C.i || 0) + 1) + '"><div class="mcf-n"><b>' + esc(name) + '</b><small>' + esc(meta) + '</small></div>' +
      (active ? '' : '<span class="mcf-off">Inactivo</span>') +
      acts(kind, id, active) + '</li>';
  }
  var DESC = {
    planes: 'Cada cuántos km u horas toca un service y con cuánta anticipación avisa.',
    talleres: 'Dónde se hacen los arreglos. Aparecen en la lista al cargar uno.',
    sistemas: 'Los sistemas del camión y los trabajos que se pueden elegir en cada uno.',
    tipos: 'Cada tipo de móvil lleva su lista de planes base.'
  };
  var ICON = { planes: 'wrench', talleres: 'building-2', sistemas: 'list-checks', tipos: 'truck' };
  /* Una sección por vez, como en una pantalla de ajustes: menú a la izquierda, contenido a la derecha. */
  function pane(key, title, count, acc, body, search) {
    var on = C.open === key;
    return '<section class="mcf-pane' + (on ? ' on' : '') + '" id="mcf-p-' + key + '" role="tabpanel" aria-labelledby="mcf-t-' + key + '"' + (on ? '' : ' hidden') + '>' +
      '<header class="mcf-ph"><div><h3>' + title + '</h3><p>' + DESC[key] + '</p></div><div class="mcf-pa">' + (acc || '') + '</div></header>' +
      (search ? '<div class="mcf-q"><svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#search"/></svg><input type="search" data-mcf-q="' + key + '" placeholder="Buscar…" aria-label="Buscar en ' + esc(title.toLowerCase()) + '" autocomplete="off"></div>' : '') +
      '<div class="mcf-pb">' + body + '</div></section>';
  }
  function navItem(key, title, count) {
    var on = C.open === key;
    return '<button type="button" role="tab" id="mcf-t-' + key + '" class="mcf-nv' + (on ? ' on' : '') + '" data-mcf="abrir" data-key="' + key + '" aria-selected="' + on + '" aria-controls="mcf-p-' + key + '">' +
      '<span class="mcf-nvi">' + ico(ICON[key]) + '</span><span class="mcf-nvt">' + title + '</span>' + (count != null ? '<em>' + count + '</em>' : '') + '</button>';
  }
  function addBtn(kind, txt) { return admin() ? '<button type="button" class="mcf-add" data-mcf="nuevo" data-kind="' + kind + '">' + ico('plus') + txt + '</button>' : ''; }

  function tiposCard() {
    var T = global.AuxTiposMovil, list = T && T.LISTA ? T.LISTA : [];
    var body = '<div class="mcf-tipos">' + list.map(function (t) {
      return '<div class="mcf-tipo"><img src="' + esc(T.imagen(t.code)) + '" alt=""><b>' + esc(t.short || t.label) + '</b><small>' + esc(t.hint || '') + '</small></div>';
    }).join('') + '</div>' +
      '<p class="mcf-help">Cada tipo de móvil lleva su lista de planes base. Un móvil nuevo recibe los de su tipo.</p>';
    return pane('tipos', 'Tipos de móvil', null, admin() ? '<button type="button" class="mcf-add" data-fcv="planes-base">' + ico('truck') + 'Editar planes base</button>' : '', body);
  }

  function html() {
    C.i = 0;
    var a = A(), c = a.cat();
    var pl = plans(), ws = c.workshops, ss = c.systems;
    if (!C.sys && ss[0]) C.sys = String(ss[0].system_id);
    var sysSel = ss.find(function (s) { return String(s.system_id) === C.sys; });
    var jobs = c.jobs.filter(function (j) { return String(j.system_id) === C.sys; });
    var planesBody = pl.length ? '<ul class="mcf-list">' + pl.map(function (p) {
      var cad = a.planCadencia(p) + (p.alert_before_km && (p.trigger_type || 'km') !== 'hours' ? ' · avisa ' + a.num(p.alert_before_km) + ' km antes' : '');
      return row('plan', p.id, p.name, cad.charAt(0).toUpperCase() + cad.slice(1) + (usoTexto('plan', p.id) ? ' · ' + usoTexto('plan', p.id) : ''), p.activo);
    }).join('') + '</ul>' : '<div class="mcf-empty">Todavía no hay planes de service.</div>';
    var talleresBody = ws.length ? '<ul class="mcf-list">' + ws.map(function (w) { return row('workshop', w.workshop_id, w.name, usoTexto('workshop', w.workshop_id), w.is_active); }).join('') + '</ul>' : '<div class="mcf-empty">Todavía no hay talleres.</div>';
    var sisBody = '<div class="mcf-sys"><div class="mcf-chips" role="tablist" aria-label="Sistema">' + ss.map(function (s) {
      return '<button type="button" role="tab" class="mcf-chip' + (String(s.system_id) === C.sys ? ' on' : '') + (s.is_active ? '' : ' off') + '" aria-selected="' + (String(s.system_id) === C.sys) + '" data-mcf="sistema" data-id="' + s.system_id + '">' + esc(s.name) + '</button>';
    }).join('') + '</div>' +
      (sysSel ? '<div class="mcf-sysh"><b>' + esc(sysSel.name) + '</b><small>' + esc(usoTexto('system', sysSel.system_id)) + '</small><span class="grow"></span>' +
        acts('system', sysSel.system_id, sysSel.is_active) + addBtn('job', 'Nuevo trabajo') + '</div>' : '') +
      (jobs.length ? '<ul class="mcf-list mcf-jobs">' + jobs.map(function (j) {
        var meta = [j.plan_name ? '↻ reinicia ' + j.plan_name : '', j.uses_position ? 'pide posición' : '', usoTexto('job', j.job_id)].filter(Boolean).join(' · ');
        return row('job', j.job_id, j.name, meta, j.is_active);
      }).join('') + '</ul>' : '<div class="mcf-empty">Este sistema no tiene trabajos.</div>') + '</div>';
    return '<div class="mcf"><header class="mcf-head"><button type="button" class="mcf-back" data-mcf="volver">' + ico('arrow-left') + 'Mantenimiento</button>' +
      '<div><h2>Configuración</h2><p>Planes, talleres y listas que aparecen al cargar un arreglo, en la app y después en el bot.</p></div>' +
      (admin() ? '' : '<span class="mcf-ro">Sólo lectura · edita Administración</span>') + '</header>' +
      '<div class="mcf-lay"><nav class="mcf-nav" role="tablist" aria-label="Secciones de Configuración" aria-orientation="vertical"><i class="mcf-ind" aria-hidden="true"></i>' +
        navItem('planes', 'Planes de service', pl.length) + navItem('talleres', 'Talleres', ws.length) + navItem('sistemas', 'Sistemas y trabajos', ss.length) + navItem('tipos', 'Tipos de móvil', null) +
      '</nav><div class="mcf-panes">' +
        pane('planes', 'Planes de service', pl.length, addBtn('plan', 'Nuevo plan'), planesBody, pl.length > 6) +
        pane('talleres', 'Talleres', ws.length, addBtn('workshop', 'Nuevo taller'), talleresBody, ws.length > 6) +
        pane('sistemas', 'Sistemas y trabajos', ss.length, addBtn('system', 'Nuevo sistema'), sisBody, false) +
        tiposCard() +
      '</div></div></div>';
  }

  function paint(host) {
    host = host || document.getElementById('mcf-host') || document.getElementById('cfg-mant-body');
    if (!host) return;
    host.innerHTML = html();
    place(host, false);
  }
  /* El indicador activo se desliza hasta el ítem elegido. */
  function place(host, anim) {
    var nav = host.querySelector('.mcf-nav'), on = nav && nav.querySelector('.mcf-nv.on'), ind = nav && nav.querySelector('.mcf-ind');
    if (!on || !ind) return;
    if (!anim) ind.style.transition = 'none';
    ind.style.setProperty('--x', on.offsetLeft + 'px'); ind.style.setProperty('--y', on.offsetTop + 'px');
    ind.style.setProperty('--w', on.offsetWidth + 'px'); ind.style.setProperty('--h', on.offsetHeight + 'px');
    if (!anim) { void ind.offsetWidth; ind.style.transition = ''; }
  }
  async function show(host, standalone) {
    C.standalone = !!standalone;
    if (C.uso && A().S.catalog) paint(host); // se ve al instante y se actualiza abajo
    else host.innerHTML = '<div class="mcf"><div class="mcf-empty">Cargando configuración…</div></div>';
    try { await load(true); } catch (e) { host.innerHTML = '<div class="mcf"><div class="mcf-empty mcf-bad">' + esc(A().errMsg(e)) + '</div></div>'; return; }
    paint(host);
  }
  async function refresh() { await load(true); paint(); }

  // ── Modales ─────────────────────────────────────────────────────────────
  var lastFocus = null;
  function overlay() {
    var o = document.getElementById('mcf-ov');
    if (!o) { document.body.insertAdjacentHTML('beforeend', '<div class="mcf-ov" id="mcf-ov" hidden></div>'); o = document.getElementById('mcf-ov'); }
    return o;
  }
  function closeModal() {
    var o = document.getElementById('mcf-ov'); if (o) { o.hidden = true; o.innerHTML = ''; }
    C.modal = null; C.err = ''; C.busy = false;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { /* */ } }
  }
  function fld(id, lbl, inner, hint) { return '<div class="mcf-f"><label for="' + id + '">' + lbl + '</label>' + inner + (hint ? '<small>' + hint + '</small>' : '') + '</div>'; }
  function opt(v, t, sel) { return '<option value="' + esc(v) + '"' + (String(sel) === String(v) ? ' selected' : '') + '>' + esc(t) + '</option>'; }

  function itemOf(kind, id) {
    var c = A().cat();
    if (kind === 'plan') return plans().find(function (p) { return String(p.id) === String(id); }) || null;
    if (kind === 'workshop') return c.workshops.find(function (x) { return String(x.workshop_id) === String(id); }) || null;
    if (kind === 'system') return c.systems.find(function (x) { return String(x.system_id) === String(id); }) || null;
    return c.jobs.find(function (x) { return String(x.job_id) === String(id); }) || null;
  }
  function isActive(kind, it) { return kind === 'plan' ? !!it.activo : !!it.is_active; }

  function formBody(m) {
    var it = m.item || {}, c = A().cat(), ro = !admin();
    var dis = ro ? ' disabled' : '';
    if (m.kind === 'plan') {
      var tr = m.draft.trigger_type || 'km';
      return fld('mcf-name', 'Nombre del plan', '<input class="ax-input" id="mcf-name" maxlength="80" value="' + esc(m.draft.name || '') + '" placeholder="Ej.: Service aceite y filtros"' + dis + '>') +
        fld('mcf-tr', 'Se mide por', '<div class="mcf-seg" role="radiogroup" aria-label="Se mide por">' + [['km', 'Kilómetros'], ['hours', 'Horas de motor'], ['both', 'Ambos']].map(function (x) {
          return '<button type="button" role="radio" aria-checked="' + (tr === x[0]) + '" class="' + (tr === x[0] ? 'on' : '') + '" data-mcf-tr="' + x[0] + '"' + dis + '>' + x[1] + '</button>';
        }).join('') + '</div>') +
        '<div class="mcf-row3">' +
        fld('mcf-km', 'Cada (km)', '<input class="ax-input" id="mcf-km" inputmode="numeric" value="' + esc(m.draft.interval_km || '') + '"' + (tr === 'hours' || ro ? ' disabled' : '') + ' placeholder="10.000">') +
        fld('mcf-hs', 'Cada (horas)', '<input class="ax-input" id="mcf-hs" inputmode="numeric" value="' + esc(m.draft.interval_hours || '') + '"' + (tr === 'km' || ro ? ' disabled' : '') + ' placeholder="250">') +
        fld('mcf-al', 'Avisar antes (km)', '<input class="ax-input" id="mcf-al" inputmode="numeric" value="' + esc(m.draft.alert_before_km == null ? 500 : m.draft.alert_before_km) + '"' + (tr === 'hours' || ro ? ' disabled' : '') + '>') +
        '</div>';
    }
    if (m.kind === 'workshop') return fld('mcf-name', 'Nombre del taller', '<input class="ax-input" id="mcf-name" maxlength="80" value="' + esc(m.draft.name || '') + '" placeholder="Ej.: Diaz Cars"' + dis + '>', 'Aparece en la ficha del arreglo y en los filtros.');
    if (m.kind === 'system') return fld('mcf-name', 'Nombre del sistema', '<input class="ax-input" id="mcf-name" maxlength="60" value="' + esc(m.draft.name || '') + '" placeholder="Ej.: Frenos"' + dis + '>', 'Las listas de WhatsApp admiten hasta 10 sistemas.');
    // job
    return fld('mcf-name', 'Nombre del trabajo', '<input class="ax-input" id="mcf-name" maxlength="80" value="' + esc(m.draft.name || '') + '" placeholder="Ej.: Cambio de pastillas"' + dis + '>') +
      '<div class="mcf-row2">' +
      fld('mcf-sys', 'Sistema', '<select class="ax-select" id="mcf-sys"' + dis + '>' + c.systems.map(function (s) { return opt(s.system_id, s.name, m.draft.system_id); }).join('') + '</select>') +
      fld('mcf-plan', 'Reinicia el plan', '<select class="ax-select" id="mcf-plan"' + dis + '><option value="">Ninguno</option>' + plans().filter(function (p) { return p.activo || String(p.id) === String(m.draft.plan_id); }).map(function (p) { return opt(p.id, p.name, m.draft.plan_id); }).join('') + '</select>', 'Al cargarlo, el service se da por hecho.') +
      '</div>' +
      '<label class="mcf-chk"><input type="checkbox" id="mcf-pos"' + (m.draft.uses_position ? ' checked' : '') + dis + '><span>Pide posición <small>(delantero, trasero, izquierdo, derecho)</small></span></label>';
  }

  function footer(m) {
    var ro = !admin(), nuevo = !m.item, n = m.item ? total(m.kind === 'plan' ? 'plan' : m.kind, m.id) : 0;
    var left = '';
    return '<footer><div class="mcf-fl">' + left + '</div><div class="mcf-fr"><button type="button" class="mcf-ghost" data-mcf="cerrar">' + (ro ? 'Cerrar' : 'Cancelar') + '</button>' +
      (ro ? '' : '<button type="button" class="mcf-pri" data-mcf="guardar"' + (C.busy ? ' disabled' : '') + '>' + (C.busy ? 'Guardando…' : nuevo ? 'Crear' : 'Guardar') + '</button>') + '</div></footer>';
  }
  function usoLinea(m) {
    if (!m.item) return '';
    var t = usoTexto(m.kind, m.id);
    var n = total(m.kind, m.id);
    return '<p class="mcf-uso">' + (n === 0 ? 'Nunca se usó: se puede eliminar.' : 'En uso: ' + esc(t || 'tiene historial') + '. Para dejar de usarlo, dalo de baja.') + '</p>';
  }
  function modalHtml() {
    var m = C.modal, k = KIND[m.kind];
    if (m.confirm) return confirmHtml(m);
    var titulo = (m.item ? (admin() ? 'Editar ' : 'Ver ') : 'Nuevo ') + k.uno;
    return '<div class="mcf-dlg" role="dialog" aria-modal="true" aria-labelledby="mcf-t"><header><h3 id="mcf-t">' + titulo + '</h3><button type="button" class="mcf-x" data-mcf="cerrar" aria-label="Cerrar">' + ico('x') + '</button></header>' +
      '<form class="mcf-body" novalidate>' + formBody(m) + usoLinea(m) + '<p class="mcf-err" id="mcf-err" role="alert">' + esc(C.err) + '</p></form>' + footer(m) + '</div>';
  }
  function confirmHtml(m) {
    var k = KIND[m.kind], nombre = m.item ? (m.item.name || '') : '';
    var cf = m.confirm, tit, msg, btn, danger = true;
    if (cf === 'eliminar') { tit = 'Eliminar ' + k.uno; msg = 'Se elimina «' + esc(nombre) + '» para siempre. No se puede deshacer.'; btn = 'Eliminar'; }
    else if (cf === 'noelim') { tit = 'No se puede eliminar'; msg = '«' + esc(nombre) + '» ya se usó (' + esc(usoTexto(m.kind, m.id) || 'tiene historial') + '). Para no perder el historial no se elimina: se puede desactivar.'; btn = isActive(m.kind, m.item) ? 'Desactivar' : 'Entendido'; danger = false; }
    else if (cf === 'baja') { tit = 'Desactivar ' + k.art + ' ' + k.uno; msg = '«' + esc(nombre) + '» deja de aparecer para elegir, pero queda en el historial. Se puede reactivar.'; btn = 'Desactivar'; danger = false; }
    else { tit = 'Reactivar ' + k.art + ' ' + k.uno; msg = '«' + esc(nombre) + '» vuelve a aparecer para elegir.'; btn = 'Reactivar'; danger = false; }
    return '<div class="mcf-dlg mcf-dlg-s" role="alertdialog" aria-modal="true" aria-labelledby="mcf-t" aria-describedby="mcf-d"><header><h3 id="mcf-t">' + tit + '</h3></header>' +
      '<div class="mcf-body"><p id="mcf-d">' + msg + '</p><p class="mcf-err" id="mcf-err" role="alert">' + esc(C.err) + '</p></div>' +
      '<footer><div class="mcf-fl"></div><div class="mcf-fr"><button type="button" class="mcf-ghost" data-mcf="atras">Cancelar</button><button type="button" class="' + (danger ? 'mcf-pri mcf-pri-danger' : 'mcf-pri') + '" data-mcf="confirmar"' + (C.busy ? ' disabled' : '') + '>' + btn + '</button></div></footer></div>';
  }
  function draw(focusSel) {
    var o = overlay(); o.hidden = false; o.innerHTML = modalHtml();
    var f = o.querySelector(focusSel || '#mcf-name') || o.querySelector('button.mcf-pri') || o.querySelector('button');
    if (f) f.focus();
  }
  function openForm(kind, id) {
    var it = id != null ? itemOf(kind, id) : null;
    if (id != null && !it) { A().notify('No se encontró el elemento', 'error'); return; }
    lastFocus = document.activeElement;
    var d;
    if (kind === 'plan') d = it ? { name: it.name, trigger_type: it.trigger_type || 'km', interval_km: it.interval_km, interval_hours: it.interval_hours, alert_before_km: it.alert_before_km } : { name: '', trigger_type: 'km', interval_km: '', interval_hours: '', alert_before_km: 500 };
    else if (kind === 'job') d = it ? { name: it.name, system_id: it.system_id, plan_id: it.plan_id, uses_position: it.uses_position } : { name: '', system_id: C.sys, plan_id: '', uses_position: false };
    else d = { name: it ? it.name : '' };
    C.modal = { kind: kind, id: id, item: it, draft: d }; C.err = ''; C.busy = false;
    draw();
  }
  function openConfirm(kind, id, cf) {
    var it = itemOf(kind, id); if (!it) return;
    lastFocus = document.activeElement;
    if (cf === 'eliminar' && total(kind, id) > 0) cf = 'noelim';
    if (cf === 'baja' && !isActive(kind, it)) cf = 'reactivar';
    C.modal = { kind: kind, id: id, item: it, draft: {}, confirm: cf, direct: true }; C.err = ''; C.busy = false;
    draw('button.mcf-pri');
  }
  function readDraft() {
    var m = C.modal, o = document.getElementById('mcf-ov'), g = function (s) { return o.querySelector(s); };
    if (!g('#mcf-name')) return;
    m.draft.name = g('#mcf-name').value;
    if (m.kind === 'plan') { m.draft.interval_km = g('#mcf-km').value; m.draft.interval_hours = g('#mcf-hs').value; m.draft.alert_before_km = g('#mcf-al').value; }
    if (m.kind === 'job') { m.draft.system_id = g('#mcf-sys').value; m.draft.plan_id = g('#mcf-plan').value; m.draft.uses_position = g('#mcf-pos').checked; }
  }
  function digits(v) { var s = String(v == null ? '' : v).replace(/[.\s]/g, ''); return s === '' ? null : Number(s); }

  // Misma validación que el servidor, para avisar antes de enviar.
  function validar(m) {
    var d = m.draft, name = String(d.name || '').replace(/\s+/g, ' ').trim();
    if (m.kind === 'plan') {
      if (name.length < 3) return 'Escribí el nombre del plan (mínimo 3 letras).';
      var km = digits(d.interval_km), hs = digits(d.interval_hours), al = digits(d.alert_before_km), tr = d.trigger_type;
      if ((tr === 'km' || tr === 'both') && !(km > 0)) return 'Cargá cada cuántos km se repite.';
      if ((tr === 'hours' || tr === 'both') && !(hs > 0)) return 'Cargá cada cuántas horas se repite.';
      if (al != null && (isNaN(al) || al < 0 || (km && al >= km))) return 'El aviso previo tiene que ser menor que el intervalo.';
      var dup = plans().some(function (p) { return p.name.trim().toLowerCase() === name.toLowerCase() && String(p.id) !== String(m.id); });
      if (dup) return 'Ya existe un plan con ese nombre.';
      return '';
    }
    if (name.length < 2) return 'Escribí un nombre (mínimo 2 letras).';
    var c = A().cat();
    var lista = m.kind === 'workshop' ? c.workshops.map(function (x) { return [x.workshop_id, x.name]; }) :
      m.kind === 'system' ? c.systems.map(function (x) { return [x.system_id, x.name]; }) :
      c.jobs.filter(function (j) { return String(j.system_id) === String(d.system_id); }).map(function (x) { return [x.job_id, x.name]; });
    if (lista.some(function (x) { return String(x[1]).trim().toLowerCase() === name.toLowerCase() && String(x[0]) !== String(m.id); })) return 'Ya existe «' + name + '» en la lista.';
    if (m.kind === 'job' && !d.system_id) return 'Elegí el sistema.';
    return '';
  }
  function setErr(msg) { C.err = msg; var e = document.getElementById('mcf-err'); if (e) e.textContent = msg; }

  async function run(fn, okMsg) {
    C.busy = true; C.err = ''; draw(C.modal && C.modal.confirm ? 'button.mcf-pri' : null);
    try {
      await fn();
      var a = A(); await refresh(); a.afterConfigChange && a.afterConfigChange();
      closeModal(); a.notify(okMsg, 'success');
    } catch (e) { C.busy = false; C.err = A().errMsg(e); draw(C.modal.confirm ? 'button.mcf-pri' : null); }
  }
  function save() {
    var m = C.modal; readDraft();
    var bad = validar(m); if (bad) { setErr(bad); var n = document.getElementById('mcf-name'); if (n) n.focus(); return; }
    var d = m.draft, a = A();
    if (m.kind === 'plan') {
      var p = { id: m.id || null, name: d.name, trigger_type: d.trigger_type, interval_km: d.trigger_type === 'hours' ? null : digits(d.interval_km), interval_hours: d.trigger_type === 'km' ? null : digits(d.interval_hours), alert_before_km: digits(d.alert_before_km) };
      return run(function () { return a.rpc('maint_plan_save_v1', { p: p }); }, m.id ? 'Plan actualizado' : 'Plan creado');
    }
    var q = { kind: m.kind, id: m.id || null, name: d.name };
    if (m.kind === 'job') { q.system_id = Number(d.system_id); q.plan_id = d.plan_id ? Number(d.plan_id) : null; q.uses_position = !!d.uses_position; }
    if (m.id) q.is_active = isActive(m.kind, m.item);
    return run(function () { return a.rpc('maint_catalog_save_v1', { p: q }); }, m.id ? 'Lista actualizada' : 'Agregado a la lista');
  }
  function confirmar() {
    var m = C.modal, a = A(), cf = m.confirm;
    if (cf === 'eliminar') return run(function () { return a.rpc('maint_catalog_delete_v1', { p: { kind: m.kind, id: m.id } }); }, 'Eliminado');
    if (cf === 'noelim' && !isActive(m.kind, m.item)) return closeModal();
    var nuevoEstado = cf === 'reactivar';
    if (m.kind === 'plan') {
      var it = m.item;
      return run(function () { return a.rpc('maint_plan_save_v1', { p: { id: it.id, name: it.name, trigger_type: it.trigger_type || 'km', interval_km: it.interval_km, interval_hours: it.interval_hours, alert_before_km: it.alert_before_km, activo: nuevoEstado } }); }, nuevoEstado ? 'Plan reactivado' : 'Plan desactivado');
    }
    var q = { kind: m.kind, id: m.id, name: m.item.name, is_active: nuevoEstado };
    return run(function () { return a.rpc('maint_catalog_save_v1', { p: q }); }, nuevoEstado ? 'Reactivado' : 'Desactivado');
  }

  // ── Eventos ─────────────────────────────────────────────────────────────
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t.closest) return;
    if (t.id === 'mcf-ov') { if (C.modal && !C.busy) closeModal(); return; }
    var tr = t.closest('[data-mcf-tr]');
    if (tr && C.modal) { readDraft(); C.modal.draft.trigger_type = tr.dataset.mcfTr; draw('[data-mcf-tr="' + tr.dataset.mcfTr + '"]'); return; }
    var b = t.closest('[data-mcf]'); if (!b) return;
    var a = b.dataset.mcf;
    if (a === 'volver') return A().goView('camiones');
    if (a === 'abrir') {
      var k = b.dataset.key; if (C.open === k) return;
      C.open = k;
      var host = document.getElementById('mcf-host') || document.getElementById('cfg-mant-body');
      if (!host) return;
      host.querySelectorAll('.mcf-nv').forEach(function (n) { var on = n.dataset.key === k; n.classList.toggle('on', on); n.setAttribute('aria-selected', on); });
      host.querySelectorAll('.mcf-pane').forEach(function (p) {
        var on = p.id === 'mcf-p-' + k; p.classList.toggle('on', on);
        if (on) { p.hidden = false; p.classList.remove('in'); void p.offsetWidth; p.classList.add('in'); } else { p.hidden = true; p.classList.remove('in'); }
      });
      place(host, true);
      return;
    }
    if (a === 'sistema') { C.sys = b.dataset.id; return paint(); }
    if (a === 'nuevo') return openForm(b.dataset.kind, null);
    if (a === 'editar') return openForm(b.dataset.kind, b.dataset.id);
    if (a === 'cerrar') return closeModal();
    if (a === 'guardar') return save();
    if (a === 'baja-fila') return openConfirm(b.dataset.kind, b.dataset.id, 'baja');
    if (a === 'eliminar-fila') return openConfirm(b.dataset.kind, b.dataset.id, 'eliminar');
    if (a === 'baja') { readDraft(); C.modal.confirm = isActive(C.modal.kind, C.modal.item) ? 'baja' : 'reactivar'; C.err = ''; return draw('button.mcf-pri'); }
    if (a === 'eliminar') { if (b.disabled) return; readDraft(); C.modal.confirm = 'eliminar'; C.err = ''; return draw('button.mcf-pri'); }
    if (a === 'atras') { if (C.modal.direct) return closeModal(); C.modal.confirm = null; C.err = ''; return draw(); }
    if (a === 'confirmar') return confirmar();
  });
  document.addEventListener('input', function (ev) {
    var q = ev.target && ev.target.matches && ev.target.matches('[data-mcf-q]') ? ev.target : null; if (!q) return;
    var pn = q.closest('.mcf-pane'), v = q.value.trim().toLowerCase(), n = 0;
    pn.querySelectorAll('.mcf-list li').forEach(function (li) { var ok = !v || li.textContent.toLowerCase().indexOf(v) >= 0; li.hidden = !ok; if (ok) n++; });
    var e = pn.querySelector('.mcf-noq'); if (!e) { e = document.createElement('div'); e.className = 'mcf-empty mcf-noq'; e.textContent = 'Nada coincide con la búsqueda.'; pn.querySelector('.mcf-pb').appendChild(e); }
    e.hidden = n > 0;
  });
  if (global.addEventListener) global.addEventListener('resize', function () { var h = document.getElementById('mcf-host') || document.getElementById('cfg-mant-body'); if (h) place(h, false); });
  document.addEventListener('submit', function (ev) { if (ev.target.closest && ev.target.closest('#mcf-ov')) { ev.preventDefault(); if (C.modal && !C.modal.confirm) save(); } });
  document.addEventListener('keydown', function (ev) {
    if (!C.modal) return;
    if (ev.key === 'Escape') { ev.stopPropagation(); if (C.modal.confirm && !C.modal.direct) { C.modal.confirm = null; draw(); } else if (!C.busy) closeModal(); return; }
    if (ev.key === 'Enter' && !C.modal.confirm && ev.target.matches && ev.target.matches('#mcf-ov input.ax-input')) { ev.preventDefault(); save(); return; }
    if (ev.key === 'Tab') { // el foco no sale del modal
      var f = Array.prototype.slice.call(document.querySelectorAll('#mcf-ov button:not([disabled]), #mcf-ov input:not([disabled]), #mcf-ov select:not([disabled])'));
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  }, true);

  global.AuxMttoConfig = {
    show: show,
    planModal: function (id) { lastFocus = document.activeElement; var go = function () { openForm('plan', id == null || id === '' ? null : id); }; if (A().S.planCat && A().S.planCat.length) go(); else load(false).then(go); },
    _test: { validar: validar, digits: digits, total: total, usoTexto: usoTexto }
  };
})(window);
