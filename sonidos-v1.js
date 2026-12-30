/* AuxiliOS · Sonidos de aviso (estilo «Campana»).
   Operador y Administración: pedido nuevo de un portal, y servicio sin asignar con la hora pasada o atrasado.
   Chofer: servicio asignado. Cada uno lo prende, lo apaga y elige el volumen; se guarda por usuario en este navegador.
   Los sonidos se generan acá, no hay archivos. El navegador no deja sonar nada hasta el primer toque en la página.
   Con la app cerrada avisa el teléfono o la computadora: avisos-push-v1.js. */
(function (global) {
  'use strict';
  var KEY = 'auxilios.sonidos', VUELTA = 60000, REPETIDO = 10 * 60000;
  // Cada nota: [frecuencia, inicio, duración]
  var NOTAS = {
    pedido: [[659, 0, .5], [880, .14, .9]],
    urgente: [[880, 0, .35], [698, .18, .35], [880, .45, .35], [698, .63, .7]],
    asignado: [[523, 0, .4], [659, .13, .4], [784, .26, 1]]
  };
  var PARCIALES = [[1, 1], [2, .35], [3.01, .12]];
  var ROLES = { operador: 1, administracion: 1, chofer: 1 };

  function perfil() { try { return typeof PERFIL_USUARIO !== 'undefined' ? PERFIL_USUARIO : null; } catch (e) { return null; } }
  function rol() { var p = perfil(); return String((p && p.roles && p.roles.name) || '').toLowerCase(); }
  function usa() { return !!ROLES[rol()]; }
  function clave() { var p = perfil(); return KEY + (p && p.user_id ? '.' + p.user_id : ''); }

  /* ── Preferencia ── */
  function leer() {
    try {
      var v = JSON.parse(global.localStorage.getItem(clave()) || '{}') || {}, n = Number(v.volumen);
      return { activo: v.activo !== false, volumen: n >= 5 && n <= 100 ? n : 70 };
    } catch (e) { return { activo: true, volumen: 70 }; }
  }
  function guardar(cambio) {
    var v = Object.assign(leer(), cambio);
    try { global.localStorage.setItem(clave(), JSON.stringify(v)); } catch (e) { /* sin almacenamiento: queda lo de siempre */ }
    pintar();
    return v;
  }

  /* ── Sonido ── */
  var ctx = null;
  function despertar() {
    var C = global.AudioContext || global.webkitAudioContext;
    if (!C || !usa()) return;
    try { ctx = ctx || new C(); if (ctx.state !== 'running') Promise.resolve(ctx.resume()).catch(function () {}); } catch (e) { ctx = null; }
  }
  function tocar(evento, volumen) {
    if (!ctx || ctx.state !== 'running' || !NOTAS[evento]) return false;
    var base = ctx.currentTime + .03;
    NOTAS[evento].forEach(function (nota) {
      PARCIALES.forEach(function (p) {
        var o = ctx.createOscillator(), g = ctx.createGain(), t = base + nota[1], fin = t + nota[2];
        o.frequency.value = nota[0] * p[0];
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(.3 * p[1] * volumen / 100, t + .008);
        g.gain.exponentialRampToValueAtTime(.0001, fin);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(fin + .02);
      });
    });
    return true;
  }
  /* Con AuxiliOS abierto en varias pestañas suena una sola: la primera que anota el aviso. */
  function primera(id) {
    if (!id) return Promise.resolve(true);
    var anotar = function () {
      try {
        var k = KEY + '.sonados', ahora = Date.now(), v = JSON.parse(global.localStorage.getItem(k) || '{}') || {};
        Object.keys(v).forEach(function (x) { if (!(ahora - v[x] < REPETIDO)) delete v[x]; });
        if (v[id]) return false;
        v[id] = ahora; global.localStorage.setItem(k, JSON.stringify(v));
      } catch (e) { /* sin almacenamiento suena igual */ }
      return true;
    };
    var locks = global.navigator && global.navigator.locks;
    return locks && locks.request ? locks.request(KEY, anotar).catch(anotar) : Promise.resolve(anotar());
  }
  /* El texto se muestra al volver a la pestaña: así se sabe por qué sonó. */
  var pendientes = [];
  function mostrar(texto) { if (texto && typeof toast === 'function') toast(texto, 'info', 6000); }
  function sonar(evento, id, texto) {
    var v = leer();
    if (!usa() || !v.activo) return Promise.resolve(false);
    if (texto && document.visibilityState === 'hidden') pendientes = pendientes.concat(texto).slice(-3);
    return primera(id).then(function (si) { return si ? tocar(evento, v.volumen) : false; });
  }

  /* ── Operador: servicios que necesitan atención ── */
  var vistas = null, mirando = false;
  function alertas(lista, alerta) {
    return (Array.isArray(lista) ? lista : []).map(function (s) {
      var a = alerta(s, true);
      return a && (a.kind === 'unassigned' || a.kind === 'late') ? { id: [a.kind, a.level, s.service_id].join(':'), n: s.service_order_number || s.service_number || '', kind: a.kind, text: a.text } : null;
    }).filter(Boolean);
  }
  function describir(a) { return 'Servicio ' + a.n + (a.kind === 'unassigned' ? ' sin asignar: ' : ': ') + a.text.charAt(0).toLowerCase() + a.text.slice(1); }
  async function mirar() {
    if (mirando || !leer().activo || !/^(operador|administracion)$/.test(rol()) || typeof _db === 'undefined') return;
    var O = global.OperatorServices, alerta = O && O.serviceAlert;
    mirando = true;
    try {
      // Con la pestaña atrás los pedidos no se buscan solos: el operador suele estar en el portal.
      if (document.visibilityState === 'hidden' && global.AuxPedidosEntrantes) await Promise.resolve(global.AuxPedidosEntrantes.cargar()).catch(function () {});
      if (!alerta) return;
      var r = await _db.rpc('list_operator_active_services_v1', { p_limit: 500 });
      if (r.error) return;
      var todas = alertas(r.data, alerta), antes = vistas, nuevas = antes ? todas.filter(function (a) { return !antes.has(a.id); }) : [];
      vistas = new Set(todas.map(function (a) { return a.id; }));
      if (!nuevas.length) return;
      var texto = nuevas.length === 1 ? describir(nuevas[0]) : nuevas.length + ' servicios necesitan atención';
      if (document.visibilityState !== 'hidden') mostrar(texto);
      await sonar('urgente', nuevas[0].id, texto);
    } catch (e) { /* sin red: se vuelve a mirar en un minuto */ } finally { mirando = false; }
  }

  /* ── Control: botón de la barra (computadora) y Configuración (teléfono) ── */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function panelHtml() {
    if (!usa()) return '';
    var v = leer(), P = global.AuxAvisosPush;
    return '<div class="ax-snd" data-snd-panel>' +
      '<label class="ax-snd-fila"><span>Sonidos de aviso</span><input type="checkbox" role="switch" data-snd="activo"' + (v.activo ? ' checked' : '') + '></label>' +
      '<label class="ax-snd-fila"><span>Volumen</span><input type="range" min="5" max="100" step="5" value="' + v.volumen + '" data-snd="volumen"' + (v.activo ? '' : ' disabled') + '></label>' +
      '<button type="button" class="ax-snd-probar" data-snd="probar"' + (v.activo ? '' : ' disabled') + '>Escuchar</button>' +
      '<p>' + esc(rol() === 'chofer' ? 'Suena cuando te asignan un servicio.' : (global.AuxPedidosEntrantes ? 'Suena cuando entra un pedido y cuando un servicio queda sin asignar o atrasado.' : 'Suena cuando un servicio queda sin asignar o atrasado.')) + '</p>' +
      (P ? P.panelHtml() : '') + '</div>';
  }
  function pintar() {
    var btn = document.getElementById('tb-sonido'), v = leer();
    if (btn) {
      btn.hidden = !usa();
      var use = btn.querySelector('use'); if (use) use.setAttribute('href', '/ui/icons.svg#' + (v.activo ? 'volume-2' : 'volume-x'));
      btn.setAttribute('title', v.activo ? 'Sonidos de aviso: prendidos' : 'Sonidos de aviso: apagados');
    }
    document.querySelectorAll('[data-snd-panel]').forEach(function (p) {
      p.querySelector('[data-snd="activo"]').checked = v.activo;
      p.querySelectorAll('[data-snd="volumen"],[data-snd="probar"]').forEach(function (x) { x.disabled = !v.activo; });
    });
  }
  var menu = null;
  function cerrar(foco) {
    if (!menu) return;
    menu.remove(); menu = null;
    var b = document.getElementById('tb-sonido'); if (b) { b.setAttribute('aria-expanded', 'false'); if (foco) b.focus(); }
  }
  function alternar(btn) {
    if (menu) return cerrar();
    var r = btn.getBoundingClientRect();
    menu = document.createElement('div');
    menu.className = 'ax-theme-menu ax-snd-menu'; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Sonidos de aviso');
    menu.innerHTML = panelHtml();
    menu.style.top = Math.round(r.bottom + 8) + 'px'; menu.style.right = Math.max(8, Math.round(global.innerWidth - r.right)) + 'px';
    document.body.appendChild(menu); btn.setAttribute('aria-expanded', 'true');
    var i = menu.querySelector('input'); if (i) i.focus();
  }

  function iniciar() {
    ['pointerdown', 'keydown', 'touchend'].forEach(function (t) { document.addEventListener(t, despertar, { capture: true, passive: true }); });
    document.addEventListener('pointerdown', function (e) { if (menu && !menu.contains(e.target) && !e.target.closest('#tb-sonido')) cerrar(); }, true);
    document.addEventListener('keydown', function (e) { if (menu && e.key === 'Escape') { e.preventDefault(); cerrar(true); } }, true);
    document.addEventListener('change', function (e) {
      var q = e.target.dataset && e.target.dataset.snd;
      if (q === 'activo') { guardar({ activo: e.target.checked }); vistas = null; if (e.target.checked) probar(); }
      if (q === 'volumen') { guardar({ volumen: Number(e.target.value) }); probar(); }
    });
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-snd="probar"]')) probar(); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState !== 'visible') return; pendientes.splice(0).forEach(mostrar); });
    global.addEventListener('auxilios:pedidos-nuevos', function (e) { var d = e.detail || {}; sonar('pedido', 'pedido:' + d.id, d.texto); });
    global.addEventListener('auxilios:servicio-asignado', function (e) { sonar('asignado', 'asignado:' + (e.detail || {}).id); });
    document.addEventListener('auxilios:perfil', function () { vistas = null; pintar(); setTimeout(mirar, 5000); });
    setInterval(mirar, VUELTA);
    pintar();
  }
  function probar() { despertar(); var v = leer(); setTimeout(function () { tocar(rol() === 'chofer' ? 'asignado' : 'pedido', v.volumen); }, 60); }

  /* Si esta pestaña ya se hace oír, o el usuario apagó los sonidos, el aviso de afuera va mudo. */
  function avisa() { return usa() && (!leer().activo || !!(ctx && ctx.state === 'running')); }

  var api = { avisa: avisa, leer: leer, guardar: guardar, sonar: sonar, mirar: mirar, alertas: alertas, describir: describir, panelHtml: panelHtml, alternar: alternar, NOTAS: NOTAS };
  global.AuxSonidos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
