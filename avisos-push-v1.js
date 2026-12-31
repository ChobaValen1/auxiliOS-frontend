/* AuxiliOS · Avisos con la app cerrada (Web Push): en el teléfono del chofer y en la computadora del operador.
   La base llama a la función «avisos-push» y la notificación la muestra sw.js.
   El tono lo pone el teléfono: ningún navegador deja elegirlo. En iPhone sólo funciona con AuxiliOS agregado a la pantalla de inicio.
   Al chofer le avisa el servicio asignado. Es obligatorio: hasta activarlo, ve un modal que no se cierra. El permiso sólo lo puede dar él, así que si el teléfono
   no puede recibir avisos o falla la red, el modal deja pasar y vuelve a aparecer la próxima vez.
   Al operador le avisa un servicio sin asignar o atrasado y un pedido nuevo. Es opcional: puede decir «Ahora no» y activarlo después
   desde la campanita de arriba. Administración lo activa desde ahí, sin modal. Se recuerda por usuario en cada navegador. */
(function (global) {
  'use strict';
  var S = { clave: null, estado: 'sin-servicio', ocupado: false }, modal = null, paso = '';
  // sin-servicio: el teléfono no puede o la función no contesta · instalar: iPhone sin agregar a inicio · bloqueado · apagado · prendido
  function perfil() { try { return typeof PERFIL_USUARIO !== 'undefined' ? PERFIL_USUARIO : null; } catch (e) { return null; } }
  function rol() { var p = perfil(); return String((p && p.roles && p.roles.name) || '').toLowerCase(); }
  function chofer() { return rol() === 'chofer'; }
  function gestion() { return /^(operador|administracion)$/.test(rol()); }
  function clavePref() { return 'auxilios.avisos.' + (perfil() || {}).user_id; }
  function dijoNo() { try { return global.localStorage.getItem(clavePref()) === 'no'; } catch (e) { return false; } }
  function recordar(si) { try { global.localStorage.setItem(clavePref(), si ? 'si' : 'no'); } catch (e) { /* sin almacenamiento se vuelve a preguntar */ } }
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
    var j = sub.toJSON(), r = await _db.rpc('save_push_subscription_v1', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, ...(gestion() ? { p_pedidos: !!global.AuxPedidosEntrantes } : {}) });
    if (r.error) throw r.error;
    return reg;
  }
  /* Deja de avisar en este teléfono: al cerrar sesión y si entra alguien que no recibe avisos. */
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
    if (gestion()) recordar(true);
    try {
      mostrar('esperando');
      // El permiso se pide directo desde el toque: iPhone no lo muestra si no.
      var permiso = await Notification.requestPermission();
      if (permiso !== 'granted') { S.estado = permiso === 'denied' ? 'bloqueado' : 'apagado'; mostrar(permiso === 'denied' ? 'bloqueado' : 'falta'); return; }
      var reg = await suscribir();
      S.estado = 'prendido'; mostrar('listo');
      reg.showNotification('Listo, te vamos a avisar', { body: chofer() ? 'Así te llega un servicio nuevo aunque AuxiliOS esté cerrado.' : 'Así te avisa AuxiliOS aunque esté cerrado.', icon: '/assets/icons/icon-192.png', tag: 'auxilios-prueba' }).catch(function () {});
      setTimeout(cerrar, 2400);
    } catch (e) { S.estado = 'apagado'; if (modal) mostrar('error'); else if (typeof toast === 'function') toast('No se pudieron activar los avisos. Probá de nuevo.', 'error'); } finally { S.ocupado = false; pintar(); }
  }

  async function revisar() {
    if (!perfil() || typeof _db === 'undefined') return;
    if (!chofer() && !gestion()) { cerrar(); return salir(); }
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
      if (S.estado === 'prendido' && gestion() && dijoNo()) S.estado = 'apagado';
      if (S.estado === 'prendido') await suscribir().catch(function () {});
    }
    if (S.estado === 'prendido' && modal && paso !== 'listo') { mostrar('listo'); setTimeout(cerrar, 2400); }
    else if (S.estado === 'sin-servicio') cerrar();
    else if (S.estado !== 'prendido' && (chofer() || modal || pideOperador())) abrir();
    pintar();
  }

  /* Al operador se le pregunta una vez, en la computadora y sólo si el navegador todavía deja preguntar. */
  function pideOperador() { return rol() === 'operador' && S.estado === 'apagado' && Notification.permission === 'default' && !dijoNo() && !!global.matchMedia && global.matchMedia('(min-width: 768px)').matches; }
  function ahoraNo() { recordar(false); S.estado = S.estado === 'bloqueado' ? 'bloqueado' : 'apagado'; cerrar(); pintar(); }
  async function apagar() { S.ocupado = true; recordar(false); S.estado = 'apagado'; pintar(); try { await salir(); } finally { S.ocupado = false; } }

  /* Desde el cartel: abre Servicios y, si se puede, ese servicio. Nunca pisa un formulario abierto. */
  function llevar(servicio, vueltas) {
    if (chofer()) { if (typeof goTo === 'function') goTo('remitos'); return; }
    if (!gestion()) return;
    var O = global.OperatorServices;
    if (typeof goTo !== 'function' || !O || typeof global.verServicioWorkspace !== 'function') { if ((vueltas || 0) < 40) setTimeout(function () { llevar(servicio, (vueltas || 0) + 1); }, 250); return; }
    if (O.S && O.S.wizard) { if (typeof toast === 'function') toast('Terminá o cerrá el servicio que tenés abierto para ver el del aviso.', 'info', 6000); return; }
    goTo('operaciones');
    if (/^[0-9a-f-]{36}$/i.test(servicio || '')) global.verServicioOperador(servicio);
  }
  function llegarDesdeAviso() {
    if (!perfil() || !/[?&]servicio=/.test((global.location || {}).search || '')) return;
    var u = new URL(global.location.href), id = u.searchParams.get('servicio');
    u.searchParams.delete('servicio'); global.history.replaceState(global.history.state, '', u.pathname + u.search + u.hash);
    llevar(id);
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
  var PASO_OPERADOR = {
    pedir: function () { return ['Enterate aunque AuxiliOS esté cerrado', '<p>Te avisamos en esta computadora cuando ' + (global.AuxPedidosEntrantes ? 'entra un pedido o ' : '') + 'un servicio queda sin asignar o se atrasa.</p>', 'prender', 'Activar avisos']; },
    esperando: function () { return ['Ahora tocá «Permitir»', '<p>El navegador te está preguntando, arriba, si AuxiliOS puede avisarte.</p>', '', 'Esperando tu permiso']; },
    falta: function () { return ['Falta el permiso', '<p>Tocá el botón y después elegí <b>Permitir</b> en la pregunta del navegador.</p>', 'prender', 'Activar avisos']; },
    error: function () { return ['No se pudieron activar', '<p>Puede ser la conexión. Probá de nuevo o activalos después desde la campanita de arriba.</p>', 'prender', 'Probar de nuevo']; },
    listo: function () { return ['Avisos activados', '<p>Dejá Chrome abierto, aunque sea minimizado.</p>', '', '']; }
  };
  function mostrar(p) {
    if (!modal) return;
    var op = !chofer(), d = (op && PASO_OPERADOR[p] || PASO[p])(), igual = paso === p, t = modal.querySelector('.axp-texto');
    paso = p; modal.dataset.paso = p;
    t.innerHTML = '<h2 id="axp-titulo" tabindex="-1">' + d[0] + '</h2>' + d[1] +
      (d[3] ? '<button type="button" class="ax-btn ax-btn-primary axp-btn"' + (d[2] ? ' data-push="' + d[2] + '"' : ' disabled') + '>' + d[3] + '</button>' : '') +
      (p === 'error' && !op ? '<button type="button" class="axp-salir" data-push="pasar">Entrar sin avisos por ahora</button>' : '') +
      (p === 'listo' || p === 'esperando' ? '' : op ? '<button type="button" class="axp-salir" data-push="ahora-no">Ahora no</button>' : '<button type="button" class="axp-salir" data-push="salir">Cerrar sesión</button>');
    if (igual) { t.classList.remove('axp-no'); void t.offsetWidth; t.classList.add('axp-no'); } // sigue igual: lo muestra
    t.querySelector('h2').focus({ preventScroll: true });
  }
  function abrir() {
    var p = { bloqueado: 'bloqueado', instalar: 'instalar' }[S.estado] || 'pedir';
    if (modal) { if (p !== paso && !(p === 'pedir' && /falta|error/.test(paso))) mostrar(p); return; }
    var a = new Date(), hora = a.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
    modal = document.createElement('div');
    modal.className = 'axp' + (chofer() ? '' : ' axp-operador'); modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'axp-titulo');
    modal.innerHTML = '<div class="axp-caja"><div class="axp-escena" aria-hidden="true"><i class="axp-baliza"></i><i class="axp-onda"></i><i class="axp-onda"></i>' +
      (chofer() ? '<div class="axp-tel"><div class="axp-pantalla"><time>' + hora + '</time><small>' + a.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</small>' +
      '<div class="axp-aviso"><img src="/assets/icons/icon-192.png" alt=""><span><b>Te asignaron un servicio</b>Tocá para verlo.</span></div></div></div>'
        : '<div class="axp-pc"><div class="axp-pantalla"><div class="axp-aviso"><img src="/assets/icons/icon-192.png" alt=""><span><b>Servicio sin asignar</b>Era para las ' + hora + ' y no tiene chofer.</span></div><div class="axp-barra"><i></i><i></i><i></i><time>' + hora + '</time></div></div></div>') +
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
  var TEXTO_OPERADOR = {
    prendido: ['Te llegan a esta computadora mientras Chrome esté abierto.', 'apagar'],
    apagado: ['Apagados en esta computadora.', 'prender'],
    bloqueado: ['El navegador los tiene bloqueados. Tocá el ícono a la izquierda de la dirección, permití las notificaciones y recargá la página.', '']
  };
  function panelInterior() {
    if (chofer()) return textoChofer();
    var t = gestion() && TEXTO_OPERADOR[S.estado];
    return t ? '<label class="ax-push-fila"><span><b>Avisos con AuxiliOS cerrado</b><small id="ax-push-detalle">' + t[0] + '</small></span>' +
      '<input type="checkbox" role="switch" aria-label="Avisos con AuxiliOS cerrado" aria-describedby="ax-push-detalle"' + (S.estado === 'prendido' ? ' checked' : '') + (t[1] ? ' data-push="' + t[1] + '"' : ' disabled') + '></label>' : '';
  }
  function textoChofer() { return TEXTO[S.estado] ? '<p>' + TEXTO[S.estado] + '</p>' : ''; }
  function panelHtml() { return '<div class="ax-push" data-push-panel>' + panelInterior() + '</div>'; }
  function pintar() { document.querySelectorAll('[data-push-panel]').forEach(function (p) {
    var foco = p.contains(document.activeElement); p.innerHTML = panelInterior();
    if (foco && p.querySelector('[data-push]')) p.querySelector('[data-push]').focus({ preventScroll: true });
  }); }

  function iniciar() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.axp [data-push], [data-push-panel] [data-push]'); if (!b) return;
      if (S.ocupado && b.getAttribute('role') === 'switch') { e.preventDefault(); return; } // todavía está guardando el cambio anterior
      if (b.dataset.push === 'prender') prender();
      if (b.dataset.push === 'pasar') cerrar();
      if (b.dataset.push === 'ahora-no') ahoraNo();
      if (b.dataset.push === 'apagar') apagar();
      if (b.dataset.push === 'salir' && typeof logoutUsuario === 'function') { b.disabled = true; logoutUsuario(); }
      if (b.dataset.push === 'revisar') { if (Notification.permission === 'default') prender(); else if (Notification.permission === 'denied') mostrar('bloqueado'); else revisar(); }
    });
    // Al chofer no se le cierra con Escape. A nadie se le va el foco a lo de atrás.
    document.addEventListener('keydown', function (e) {
      if (!modal) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (!chofer() && !S.ocupado) ahoraNo(); return; }
      if (e.key !== 'Tab') return;
      var f = [].slice.call(modal.querySelectorAll('button:not(:disabled)')), i = f.indexOf(document.activeElement);
      e.preventDefault(); if (f.length) f[i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }, true);
    document.addEventListener('focusin', function (e) {
      if (modal && !modal.contains(e.target)) modal.querySelector('h2').focus({ preventScroll: true });
    });
    // Al volver de los ajustes del teléfono se mira de nuevo el permiso.
    document.addEventListener('visibilitychange', function () { if (modal && document.visibilityState === 'visible') revisar().catch(function () {}); });
    document.addEventListener('auxilios:perfil', function () { revisar().catch(function () {}); llegarDesdeAviso(); });
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
      var d = e.data || {};
      if (d.tipo === 'abrir-servicios') llevar(d.servicio);
      if (d.tipo === 'ya-avisas' && e.ports && e.ports[0]) e.ports[0].postMessage(!!(gestion() && global.AuxSonidos && global.AuxSonidos.avisa()));
    });
    if (perfil()) { revisar().catch(function () {}); llegarDesdeAviso(); }
  }

  var api = { S: S, llevar: llevar, revisar: revisar, prender: prender, salir: salir, panelHtml: panelHtml, bytes: bytes };
  global.AuxAvisosPush = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
