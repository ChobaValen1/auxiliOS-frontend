/* AuxiliOS · Aviso en el teléfono del chofer con la app cerrada (Web Push).
   La base avisa a la función «avisos-push» cuando se asigna un servicio, y la notificación la muestra sw.js.
   El tono lo pone el teléfono: ningún navegador deja elegirlo. En iPhone sólo funciona con AuxiliOS agregado a la pantalla de inicio.
   Es obligatorio: hasta activarlo, el chofer ve un modal que no se cierra. El permiso sólo lo puede dar él, así que si el teléfono
   no puede recibir avisos o falla la red, el modal deja pasar y vuelve a aparecer la próxima vez. */
(function (global) {
  'use strict';
  var S = { clave: null, estado: 'sin-servicio', ocupado: false }, modal = null, paso = '';
  // sin-servicio: el teléfono no puede o la función no contesta · instalar: iPhone sin agregar a inicio · bloqueado · apagado · prendido
  function perfil() { try { return typeof PERFIL_USUARIO !== 'undefined' ? PERFIL_USUARIO : null; } catch (e) { return null; } }
  function chofer() { var p = perfil(); return String((p && p.roles && p.roles.name) || '').toLowerCase() === 'chofer'; }
  function soporta() { return 'serviceWorker' in navigator && 'PushManager' in global && 'Notification' in global; }
  function esIphone() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function instalada() { return navigator.standalone === true || (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches); }
  function bytes(b64) {
    var s = atob((b64 + '==='.slice((b64.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(s, function (c) { return c.charCodeAt(0); });
  }
  function iguales(buf, b) { if (!buf) return false; var a = new Uint8Array(buf); return a.length === b.length && a.every(function (x, i) { return x === b[i]; }); }

  async function suscribir() {
    var reg = await navigator.serviceWorker.ready, clave = bytes(S.clave), sub = await reg.pushManager.getSubscription();
    if (sub && !iguales(sub.options && sub.options.applicationServerKey, clave)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
    var j = sub.toJSON(), r = await _db.rpc('save_push_subscription_v1', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (r.error) throw r.error;
    return reg;
  }
  /* Deja de avisar en este teléfono: al cerrar sesión y si entra alguien que no es chofer. */
  async function baja() {
    if (!soporta()) return;
    var reg = await navigator.serviceWorker.getRegistration(), sub = reg && reg.pushManager && await reg.pushManager.getSubscription();
    if (!sub) return;
    // Aunque la base no conteste, sin suscripción el teléfono no recibe nada más.
    await Promise.all([Promise.resolve(_db.rpc('delete_push_subscription_v1', { p_endpoint: sub.endpoint })).catch(function () {}), sub.unsubscribe()]);
  }
  function salir() { return Promise.race([baja().catch(function () {}), new Promise(function (r) { setTimeout(r, 2000); })]); }

  async function prender() {
    if (S.ocupado) return; S.ocupado = true;
    try {
      mostrar('esperando');
      // El permiso se pide directo desde el toque: iPhone no lo muestra si no.
      var permiso = await Notification.requestPermission();
      if (permiso !== 'granted') { S.estado = permiso === 'denied' ? 'bloqueado' : 'apagado'; mostrar(permiso === 'denied' ? 'bloqueado' : 'falta'); return; }
      var reg = await suscribir();
      S.estado = 'prendido'; mostrar('listo');
      reg.showNotification('Listo, te vamos a avisar', { body: 'Así te llega un servicio nuevo aunque AuxiliOS esté cerrado.', icon: '/assets/icons/icon-192.png', tag: 'auxilios-prueba' }).catch(function () {});
      setTimeout(cerrar, 2400);
    } catch (e) { S.estado = 'apagado'; mostrar('error'); } finally { S.ocupado = false; pintar(); }
  }

  async function revisar() {
    if (!perfil() || typeof _db === 'undefined') return;
    if (!chofer()) { cerrar(); return salir(); }
    if (S.ocupado) return;
    if (!S.clave) try {
      var r = await _db.functions.invoke('avisos-push', { method: 'GET' });
      S.clave = !r.error && r.data && r.data.clave || null;
    } catch (e) { S.clave = null; }
    if (S.ocupado) return;
    if (!S.clave) S.estado = 'sin-servicio';
    else if (!soporta()) S.estado = esIphone() && !instalada() ? 'instalar' : 'sin-servicio';
    else {
      S.estado = { denied: 'bloqueado', granted: 'prendido' }[Notification.permission] || 'apagado';
      // Los teléfonos pierden la suscripción cada tanto: se renueva cada vez que se abre la app.
      if (S.estado === 'prendido') await suscribir().catch(function () {});
    }
    if (S.estado === 'prendido' && modal && paso !== 'listo') { mostrar('listo'); setTimeout(cerrar, 2400); }
    else if (S.estado === 'sin-servicio') cerrar();
    else if (S.estado !== 'prendido') abrir();
    pintar();
  }

  /* ── Modal de entrada ── */
  function ico(n) { return '<svg aria-hidden="true"><use href="/ui/icons.svg#' + n + '"></use></svg>'; }
  function pasos(l) { return '<ol class="axp-pasos">' + l.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>'; }
  function comoDesbloquear() {
    if (esIphone()) return pasos(['Abrí <b>Ajustes</b> del iPhone y entrá en <b>Notificaciones</b>.', 'Buscá <b>AuxiliOS</b> y prendé <b>Permitir notificaciones</b>.', 'Volvé a esta pantalla.']);
    if (instalada()) return pasos(['Mantené apretado el ícono de <b>AuxiliOS</b> y tocá <b>Información</b>.', 'Entrá en <b>Notificaciones</b> y prendelas.', 'Volvé a esta pantalla.']);
    return pasos(['Tocá el ícono que está a la izquierda de la dirección, arriba.', 'Entrá en <b>Permisos</b> y prendé <b>Notificaciones</b>.', 'Volvé a esta pantalla.']);
  }
  var PASO = {
    pedir: function () { return ['Que no se te pase ningún servicio', '<p>Cuando te asignen uno te suena el teléfono, aunque AuxiliOS esté cerrado. Para entrar, activá los avisos.</p>', 'prender', 'Activar avisos']; },
    esperando: function () { return ['Ahora tocá «Permitir»', '<p>Tu teléfono te está preguntando si AuxiliOS puede avisarte.</p>', '', 'Esperando tu permiso']; },
    falta: function () { return ['Falta el permiso', '<p>Sin los avisos no podés entrar. Tocá el botón y después elegí <b>Permitir</b>.</p>', 'prender', 'Activar avisos']; },
    bloqueado: function () { return ['Los avisos están bloqueados', comoDesbloquear(), 'revisar', 'Ya los permití']; },
    instalar: function () { return ['Agregá AuxiliOS a tu inicio', pasos(['Tocá <b>Compartir</b> en el navegador.', 'Elegí <b>Agregar a inicio</b>.', 'Abrí AuxiliOS desde el ícono nuevo.']) + '<p>El iPhone sólo deja avisarte desde ahí.</p>', '', '']; },
    error: function () { return ['No se pudieron activar', '<p>Puede ser la señal. Probá de nuevo. Si sigue igual, entrá y te lo volvemos a pedir la próxima vez.</p>', 'prender', 'Probar de nuevo']; },
    listo: function () { return ['Avisos activados', '<p>Te suena el teléfono con cada servicio nuevo.</p>', '', '']; }
  };
  function mostrar(p) {
    if (!modal) return;
    var d = PASO[p](), igual = paso === p, t = modal.querySelector('.axp-texto');
    paso = p; modal.dataset.paso = p;
    t.innerHTML = '<h2 id="axp-titulo" tabindex="-1">' + d[0] + '</h2>' + d[1] +
      (d[3] ? '<button type="button" class="ax-btn ax-btn-primary axp-btn"' + (d[2] ? ' data-push="' + d[2] + '"' : ' disabled') + '>' + d[3] + '</button>' : '') +
      (p === 'error' ? '<button type="button" class="axp-salir" data-push="pasar">Entrar sin avisos por ahora</button>' : '') +
      (p === 'listo' || p === 'esperando' ? '' : '<button type="button" class="axp-salir" data-push="salir">Cerrar sesión</button>');
    if (igual) { t.classList.remove('axp-no'); void t.offsetWidth; t.classList.add('axp-no'); } // sigue igual: lo muestra
    t.querySelector('h2').focus({ preventScroll: true });
  }
  function abrir() {
    var p = { bloqueado: 'bloqueado', instalar: 'instalar' }[S.estado] || 'pedir';
    if (modal) { if (p !== paso && !(p === 'pedir' && /falta|error/.test(paso))) mostrar(p); return; }
    var a = new Date();
    modal = document.createElement('div');
    modal.className = 'axp'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'axp-titulo');
    modal.innerHTML = '<div class="axp-caja"><div class="axp-escena" aria-hidden="true"><i class="axp-baliza"></i><i class="axp-onda"></i><i class="axp-onda"></i>' +
      '<div class="axp-tel"><div class="axp-pantalla"><time>' + a.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }) + '</time><small>' + a.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</small>' +
      '<div class="axp-aviso"><img src="/assets/icons/icon-192.png" alt=""><span><b>Te asignaron un servicio</b>Tocá para verlo.</span></div></div></div>' +
      '<div class="axp-ok">' + ico('check') + '</div></div><div class="axp-texto" aria-live="polite"></div></div>';
    document.body.appendChild(modal);
    document.documentElement.classList.add('axp-abierto');
    mostrar(p);
  }
  function cerrar() {
    if (!modal) return;
    var m = modal; modal = null; paso = '';
    document.documentElement.classList.remove('axp-abierto');
    m.classList.add('axp-fuera'); setTimeout(function () { m.remove(); }, 320);
  }

  /* ── Configuración: sólo informa, porque el aviso es obligatorio ── */
  var TEXTO = {
    prendido: 'Avisos con la app cerrada: activados. Suenan con el tono de notificaciones del teléfono.',
    apagado: 'Avisos con la app cerrada: sin activar.', bloqueado: 'Avisos con la app cerrada: bloqueados en el teléfono.',
    instalar: 'Avisos con la app cerrada: falta agregar AuxiliOS a la pantalla de inicio.'
  };
  function panelInterior() { return TEXTO[S.estado] ? '<p>' + TEXTO[S.estado] + '</p>' : ''; }
  function panelHtml() { return '<div class="ax-push" data-push-panel>' + panelInterior() + '</div>'; }
  function pintar() { document.querySelectorAll('[data-push-panel]').forEach(function (p) { p.innerHTML = panelInterior(); }); }

  function iniciar() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.axp [data-push]'); if (!b) return;
      if (b.dataset.push === 'prender') prender();
      if (b.dataset.push === 'pasar') cerrar();
      if (b.dataset.push === 'salir' && typeof logoutUsuario === 'function') { b.disabled = true; logoutUsuario(); }
      if (b.dataset.push === 'revisar') { if (Notification.permission === 'default') prender(); else if (Notification.permission === 'denied') mostrar('bloqueado'); else revisar(); }
    });
    // No se cierra con Escape ni deja pasar el foco a lo que queda detrás.
    document.addEventListener('keydown', function (e) {
      if (!modal) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (e.key !== 'Tab') return;
      var f = [].slice.call(modal.querySelectorAll('button:not(:disabled)')), i = f.indexOf(document.activeElement);
      e.preventDefault(); if (f.length) f[i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }, true);
    document.addEventListener('focusin', function (e) {
      if (modal && !modal.contains(e.target)) modal.querySelector('h2').focus({ preventScroll: true });
    });
    // Al volver de los ajustes del teléfono se mira de nuevo el permiso.
    document.addEventListener('visibilitychange', function () { if (modal && document.visibilityState === 'visible') revisar().catch(function () {}); });
    document.addEventListener('auxilios:perfil', function () { revisar().catch(function () {}); });
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.tipo === 'abrir-servicios' && chofer() && typeof goTo === 'function') goTo('remitos');
    });
    if (perfil()) revisar().catch(function () {});
  }

  var api = { S: S, revisar: revisar, prender: prender, salir: salir, panelHtml: panelHtml, bytes: bytes };
  global.AuxAvisosPush = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
