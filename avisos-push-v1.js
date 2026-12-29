/* AuxiliOS · Aviso en el teléfono del chofer con la app cerrada (Web Push).
   La base avisa a la función «avisos-push» cuando se asigna un servicio, y la notificación la muestra sw.js.
   El tono lo pone el teléfono: ningún navegador deja elegirlo. En iPhone sólo funciona con AuxiliOS agregado a la pantalla de inicio. */
(function (global) {
  'use strict';
  var KEY = 'auxilios.avisos-push', S = { clave: null, estado: 'sin-servicio', ocupado: false };
  // sin-servicio: la función todavía no está · instalar: iPhone sin agregar a inicio · bloqueado · apagado · prendido
  function perfil() { try { return typeof PERFIL_USUARIO !== 'undefined' ? PERFIL_USUARIO : null; } catch (e) { return null; } }
  function chofer() { var p = perfil(); return String((p && p.roles && p.roles.name) || '').toLowerCase() === 'chofer'; }
  function llave(x) { var p = perfil(); return KEY + '.' + x + '.' + ((p && p.user_id) || ''); }
  function leer(x) { try { return global.localStorage.getItem(llave(x)); } catch (e) { return null; } }
  function anotar(x, v) { try { global.localStorage.setItem(llave(x), v); } catch (e) { /* sin almacenamiento */ } }
  function avisar(m, t) { if (typeof toast === 'function') toast(m, t || 'success', 5000); }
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
  /* Deja de avisar en este teléfono: al apagarlo, al cerrar sesión y si entra alguien que no es chofer. */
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
      // El permiso se pide directo desde el toque: iPhone no lo muestra si no.
      var permiso = await Notification.requestPermission();
      if (permiso !== 'granted') { S.estado = permiso === 'denied' ? 'bloqueado' : 'apagado'; if (permiso === 'denied') avisar('Las notificaciones de AuxiliOS están bloqueadas en este teléfono.', 'error'); return; }
      var reg = await suscribir();
      anotar('activo', '1'); S.estado = 'prendido';
      await reg.showNotification('Listo, te vamos a avisar', { body: 'Así te llega un servicio nuevo aunque AuxiliOS esté cerrado.', icon: '/assets/icons/icon-192.png', tag: 'auxilios-prueba' });
    } catch (e) { avisar('No se pudo activar el aviso. Volvé a intentarlo.', 'error'); } finally { S.ocupado = false; pintar(); }
  }
  async function apagar() {
    if (S.ocupado) return; S.ocupado = true;
    try { await baja(); anotar('activo', '0'); S.estado = 'apagado'; } catch (e) { avisar('No se pudo apagar el aviso. Volvé a intentarlo.', 'error'); } finally { S.ocupado = false; pintar(); }
  }

  async function revisar() {
    if (!perfil() || typeof _db === 'undefined') return;
    if (!chofer()) return salir();
    if (!soporta()) S.estado = esIphone() && !instalada() ? 'instalar' : 'sin-servicio';
    try {
      var r = await _db.functions.invoke('avisos-push', { method: 'GET' });
      S.clave = !r.error && r.data && r.data.clave || null;
    } catch (e) { S.clave = null; }
    if (!S.clave) S.estado = 'sin-servicio';
    else if (soporta()) {
      S.estado = Notification.permission === 'denied' ? 'bloqueado' : Notification.permission === 'granted' && leer('activo') === '1' ? 'prendido' : 'apagado';
      // Los teléfonos pierden la suscripción cada tanto: se renueva cada vez que se abre la app.
      if (S.estado === 'prendido') await suscribir().catch(function () {});
    }
    pintar();
  }

  /* ── Pantalla ── */
  var TEXTO = {
    instalar: 'En iPhone: tocá Compartir, «Agregar a inicio», y abrí AuxiliOS desde ese ícono para que te avise con la app cerrada.',
    bloqueado: 'Las notificaciones están bloqueadas. Permitilas para AuxiliOS en los ajustes del teléfono y volvé a abrir la app.'
  };
  function panelInterior() {
    if (S.estado === 'sin-servicio') return '';
    if (TEXTO[S.estado]) return '<p>' + TEXTO[S.estado] + '</p>';
    return '<label class="ax-snd-fila"><span>Avisarme con la app cerrada</span><input type="checkbox" role="switch" data-push="cambiar"' + (S.estado === 'prendido' ? ' checked' : '') + '></label><p>Suena con el tono de notificaciones del teléfono.</p>';
  }
  function panelHtml() { return '<div class="ax-push" data-push-panel>' + panelInterior() + '</div>'; }
  function pintar() {
    document.querySelectorAll('[data-push-panel]').forEach(function (p) { p.innerHTML = panelInterior(); });
    var lista = document.getElementById('phase3-driver-services-list'), franja = document.getElementById('ax-push-franja');
    var va = !!lista && chofer() && (S.estado === 'apagado' || S.estado === 'instalar') && !leer('visto');
    if (!va) { if (franja) franja.remove(); return; }
    if (franja) return;
    lista.insertAdjacentHTML('beforebegin', '<div class="ax-push-franja" id="ax-push-franja"><p>' + (S.estado === 'instalar' ? TEXTO.instalar : '<b>¿Te avisamos con la app cerrada?</b> Te suena el teléfono cuando te asignan un servicio.') + '</p><div>' +
      (S.estado === 'instalar' ? '' : '<button type="button" class="ax-btn ax-btn-primary" data-push="prender">Avisarme</button>') + '<button type="button" class="ax-btn" data-push="visto">' + (S.estado === 'instalar' ? 'Entendido' : 'Ahora no') + '</button></div></div>');
  }

  function iniciar() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button[data-push]'); if (!b) return;
      if (b.dataset.push === 'prender') prender();
      if (b.dataset.push === 'visto') { anotar('visto', '1'); pintar(); }
    });
    document.addEventListener('change', function (e) { if (e.target.dataset && e.target.dataset.push === 'cambiar') (e.target.checked ? prender : apagar)(); });
    document.addEventListener('auxilios:perfil', function () { revisar().catch(function () {}); });
    global.addEventListener('auxilios:driver-queue-updated', pintar);
    if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.tipo === 'abrir-servicios' && chofer() && typeof goTo === 'function') goTo('remitos');
    });
    if (perfil()) revisar().catch(function () {});
  }

  var api = { S: S, revisar: revisar, prender: prender, apagar: apagar, salir: salir, panelHtml: panelHtml, bytes: bytes };
  global.AuxAvisosPush = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
