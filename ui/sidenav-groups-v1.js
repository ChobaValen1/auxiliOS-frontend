/* AuxiliOS · Menú lateral con grupos desplegables (v1)

   Agrupa los ítems del menú de Administración, Supervisión, Facturación y Operador en
   grupos que se abren y se cierran con una flecha (variante A elegida el 2026-12-07):

     Resumen
     Facturación   → Facturación, Facturas
     Servicios     → Servicios, Remitos
     Camiones      → Camiones, Mantenimiento, Combustible, Documentación
     Personal      → Jornadas, Sueldos, Grilla
     (abajo)       → Historial, Configuración

   No crea ítems nuevos: mueve los nodos .nav-item que ya arman los otros módulos
   (configuration-center.js, operator-billing.js, operator-invoices.js…), así que sus ids,
   onclick y la lógica de permisos por rol siguen intactos. Un ítem oculto para el rol
   (style.display = 'none') no cuenta: un grupo sin ítems visibles no se muestra y uno con
   un solo ítem visible se ve como ítem suelto.

   Tocar el nombre de un grupo lo abre o lo cierra (no lleva a ninguna pantalla); cada
   grupo recuerda si quedó abierto. Al entrar a una pantalla de un grupo cerrado, ese grupo
   se abre solo. El menú del chofer no se agrupa.

   En el celular cada grupo es un botón de la barra inferior que abre una hoja con sus
   pantallas; Historial y Configuración van juntos en «Más». */
(function (global) {
  'use strict';
  var doc = global.document;
  if (!doc) return;

  var MOBILE = '(max-width: 767px)';
  var svg = function (d) {
    return '<svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + d + '</svg>';
  };
  var GROUPS = [
    { id: 'facturacion', label: 'Facturación', items: ['nav-facturacion', 'nav-facturas'],
      icon: svg('<path d="M10 2v16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M14 5H8.2a2.8 2.8 0 0 0 0 5.6h3.6a2.8 2.8 0 0 1 0 5.6H5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>') },
    { id: 'servicios', label: 'Servicios', items: ['nav-operaciones', 'nav-remitos'],
      icon: svg('<circle cx="6.2" cy="13.8" r="1.6" fill="currentColor"/><path d="M6.2 10.4a3.4 3.4 0 0 1 3.4 3.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M6.2 7a6.8 6.8 0 0 1 6.8 6.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M6.2 3.6a10.2 10.2 0 0 1 10.2 10.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>') },
    { id: 'camiones', label: 'Camiones', items: ['nav-camion', 'nav-mantenimiento', 'nav-combustible', 'nav-documentos'],
      icon: svg('<path d="M2.5 5.5h9v8h-9z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M11.5 8h3.2l2.8 3v2.5h-6" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="6" cy="14.5" r="1.6" fill="var(--ax-surface, #111)" stroke="currentColor" stroke-width="1.5"/><circle cx="14.2" cy="14.5" r="1.6" fill="var(--ax-surface, #111)" stroke="currentColor" stroke-width="1.5"/>') },
    { id: 'personal', label: 'Personal', items: ['nav-jornadas-admin', 'nav-sueldos', 'nav-grilla'],
      icon: svg('<circle cx="7.6" cy="6.4" r="3" stroke="currentColor" stroke-width="1.6"/><path d="M2.4 16.8v-.6a5.2 5.2 0 0 1 10.4 0v.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M13.2 3.6a3 3 0 0 1 0 5.6M17.6 16.8v-.6a4.6 4.6 0 0 0-2.8-4.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>') },
    { id: 'mas', label: 'Más', foot: true, items: ['nav-historial-sistema', 'nav-configuracion'],
      icon: svg('<circle cx="4.5" cy="10" r="1.4" fill="currentColor"/><circle cx="10" cy="10" r="1.4" fill="currentColor"/><circle cx="15.5" cy="10" r="1.4" fill="currentColor"/>') }
  ];
  // Rótulos para Administración: el nodo llega con el del chofer («Docs», «Camión»).
  var LABELS = { 'nav-documentos': 'Documentación', 'nav-camion': 'Camiones' };
  var STORE = 'auxilios.sidenav.grupos.v2';
  var observer = null, scheduled = false, sheetOpen = null, backdrop = null, lastKey = '';
  var openState = load(), lastActive = {};

  function load() {
    try { return JSON.parse(global.localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }
  function save() {
    try { global.localStorage.setItem(STORE, JSON.stringify(openState)); } catch (e) { /* sin almacenamiento */ }
  }

  function isMobile() { return !!(global.matchMedia && global.matchMedia(MOBILE).matches); }
  // configuration-center.css oculta Documentación y Grilla del menú salvo que el rol las
  // tenga como ítem propio (.aux-top-nav); adentro de un grupo esa regla ya no alcanza.
  var NEEDS_TOP = { 'nav-documentos': true, 'nav-grilla': true };
  function visible(node) {
    if (!node || node.hidden || node.style.display === 'none') return false;
    return !NEEDS_TOP[node.id] || node.classList.contains('aux-top-nav');
  }
  function grouped() { return doc.body.classList.contains('aux-backoffice-nav'); }

  function wrapper(nav, g) {
    var el = doc.getElementById('ax-nav-group-' + g.id);
    if (el) return el;
    el = doc.createElement('div');
    el.className = 'ax-nav-group' + (g.foot ? ' ax-nav-group--foot' : '');
    el.id = 'ax-nav-group-' + g.id;
    el.dataset.group = g.id;
    el.innerHTML = '<button type="button" class="ax-nav-group-head" aria-expanded="false" aria-controls="ax-nav-group-items-' + g.id + '" title="' + g.label + '">'
      + '<span class="nav-icon">' + g.icon + '</span><span class="nav-label">' + g.label + '</span>'
      + '<svg class="ax-nav-group-chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6l-3 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'
      + '<div class="ax-nav-group-items" id="ax-nav-group-items-' + g.id + '" role="group" aria-label="' + g.label + '"></div>';
    el.querySelector('.ax-nav-group-head').addEventListener('click', function (e) {
      e.stopPropagation();
      if (isMobile()) { setSheet(sheetOpen === g.id ? null : g.id); return; }
      // El nombre del grupo solo lo abre o lo cierra.
      var open = !el.classList.contains('is-open');
      openState[g.id] = open;
      save();
      setOpen(el, open);
    });
    return el;
  }

  function setOpen(el, open) {
    el.classList.toggle('is-open', open);
    var head = el.querySelector('.ax-nav-group-head');
    if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function ensureBackdrop() {
    if (backdrop) return backdrop;
    backdrop = doc.createElement('div');
    backdrop.className = 'ax-nav-sheet-backdrop';
    backdrop.hidden = true;
    backdrop.addEventListener('click', function () { setSheet(null); });
    doc.body.appendChild(backdrop);
    return backdrop;
  }

  function setSheet(id) {
    sheetOpen = id;
    Array.prototype.forEach.call(doc.querySelectorAll('.ax-nav-group'), function (el) {
      var on = el.dataset.group === id;
      el.classList.toggle('is-sheet', on);
      var head = el.querySelector('.ax-nav-group-head');
      if (head && isMobile()) head.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    ensureBackdrop().hidden = !id;
  }

  // Devuelve los ítems del menú a su lugar de siempre (el chofer no usa grupos).
  function unwrap(nav) {
    var bottom = nav.querySelector('.nav-bottom');
    Array.prototype.forEach.call(nav.querySelectorAll('.ax-nav-group'), function (el) {
      Array.prototype.forEach.call(el.querySelectorAll('.ax-nav-group-items > .nav-item'), function (it) { nav.insertBefore(it, bottom); });
      el.remove();
    });
    doc.body.classList.remove('ax-nav-grouped');
    setSheet(null);
  }

  // Documentación y Grilla vivían adentro del panel de Configuración: ahora tienen su
  // lugar en el menú. Solo se sacan si el rol las ve (el panel las oculta si no).
  function rescue(id) {
    var node = doc.getElementById(id);
    if (node && node.closest('#aux-config-flyout') && !node.hidden && node.style.display !== 'none') {
      node.classList.remove('aux-config-nav-link');
      node.classList.add('aux-top-nav');
    }
    return node;
  }

  function apply() {
    scheduled = false;
    var nav = doc.querySelector('.sidenav');
    if (!nav || !doc.body) return;
    var key = signature(nav);
    if (key === lastKey) return;
    pause();
    try {
      if (!grouped()) { unwrap(nav); return; }
      doc.body.classList.add('ax-nav-grouped');
      var bottom = nav.querySelector('.nav-bottom');
      var anchor = doc.getElementById('nav-dashboard');
      var after = anchor && anchor.parentElement === nav ? anchor : null;
      GROUPS.forEach(function (g) {
        var el = wrapper(nav, g), box = el.querySelector('.ax-nav-group-items');
        var nodes = g.items.map(rescue).filter(Boolean);
        nodes.forEach(function (n) {
          var l = LABELS[n.id] && n.querySelector('.nav-label');
          if (l && l.textContent !== LABELS[n.id]) { l.textContent = LABELS[n.id]; n.title = LABELS[n.id]; }
        });
        nodes.forEach(function (n, i) { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
        var shown = nodes.filter(visible);
        var active = shown.some(function (n) { return n.classList.contains('active'); });
        el.hidden = shown.length === 0;
        el.classList.toggle('is-flat', shown.length === 1);
        el.classList.toggle('has-active', active);
        el.dataset.count = String(shown.length);
        el.style.setProperty('--ax-nav-n', String(shown.length));
        // Entrar a una pantalla del grupo lo abre; después manda lo que elija la persona.
        if (active && !lastActive[g.id]) { openState[g.id] = true; save(); }
        lastActive[g.id] = active;
        setOpen(el, !!openState[g.id]);
        var target = g.foot ? bottom : (after ? after.nextSibling : bottom);
        if (g.foot) { if (el.nextElementSibling !== bottom || el.parentElement !== nav) nav.insertBefore(el, bottom); }
        else if (el.parentElement !== nav || el.previousElementSibling !== after) nav.insertBefore(el, target);
        if (!g.foot) after = el;
      });
      if (sheetOpen && !isMobile()) setSheet(null);
    } finally { lastKey = signature(nav); resume(); }
  }

  // Resumen barato del estado: si no cambió nada que importe, apply() no toca el DOM.
  function signature(nav) {
    var parts = [grouped() ? 'g' : 'c', isMobile() ? 'm' : 'd'];
    GROUPS.forEach(function (g) {
      g.items.forEach(function (id) {
        var n = doc.getElementById(id);
        if (!n) { parts.push('-'); return; }
        var p = n.parentElement;
        var l = LABELS[id] && n.querySelector('.nav-label');
        parts.push(id + (l ? l.textContent : '') + (visible(n) ? '1' : '0') + (n.classList.contains('active') ? 'a' : '') + (p && p.id || (p === nav ? 'nav' : '?')));
      });
    });
    return parts.join('|');
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    (global.requestAnimationFrame || global.setTimeout)(apply);
  }
  function pause() { if (observer) observer.disconnect(); }
  function resume() {
    if (!observer) return;
    var nav = doc.querySelector('.sidenav'), fly = doc.getElementById('aux-config-flyout');
    var opts = { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] };
    if (nav) observer.observe(nav, opts);
    if (fly) observer.observe(fly, { childList: true, subtree: true });
    observer.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  }

  function init() {
    if (!global.MutationObserver) return;
    observer = new global.MutationObserver(schedule);
    // Tocar una pantalla de la hoja del celular la cierra.
    doc.addEventListener('click', function (e) {
      if (sheetOpen && e.target.closest && e.target.closest('.ax-nav-group-items .nav-item')) setSheet(null);
    });
    // La píldora del ítem activo (ui/motion) se mide con el menú ya acomodado: al terminar de
    // abrir o cerrar un grupo se le avisa para que vuelva a medir.
    doc.addEventListener('transitionend', function (e) {
      if (e.propertyName === 'max-height' && e.target.classList && e.target.classList.contains('ax-nav-group-items')) {
        global.dispatchEvent(new global.Event('resize'));
      }
    });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheetOpen) setSheet(null); });
    if (global.matchMedia) {
      var mq = global.matchMedia(MOBILE);
      var onChange = function () { setSheet(null); lastKey = ''; schedule(); };
      if (mq.addEventListener) mq.addEventListener('change', onChange); else if (mq.addListener) mq.addListener(onChange);
    }
    apply();
  }

  global.AuxiliosSidenavGroups = { GROUPS: GROUPS, apply: apply, setSheet: setSheet };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(window);
