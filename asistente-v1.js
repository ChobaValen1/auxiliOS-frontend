/* AuxiliOS · Ayuda: se pregunta con palabras propias y contesta con las fichas del rol (función asistente).
   Se abre con el bot flotante, abajo a la derecha, para todos los roles. Sólo explica: no ve ni cambia datos. La charla se borra al cerrar sesión o recargar. */
(function (global) {
  'use strict';
  var SUGERENCIAS = {
    chofer: ['No me deja iniciar la jornada', 'No me aparece el servicio', 'Llegué y el servicio no se hizo', 'Cerré la jornada por error'],
    operador: ['Hay un servicio duplicado', 'No me deja asignar el móvil', 'Finalicé un servicio por error', 'El remito está mal'],
    administracion: ['Quedó una jornada abierta', 'El odómetro quedó más alto que el real', 'Un chofer no puede entrar', 'Hay un servicio duplicado']
  };
  /* Estado de la charla. Cada cambio arma un objeto nuevo: la vista (motion-ui/src/asistente.tsx, React) dibuja a partir de esto. */
  var estado = { abierta: false, esperando: false, charla: [], ideas: [] }, oyentes = [], deQuien = null, siguiente = 1, cargando = null;
  function poner(cambio) { estado = Object.assign({}, estado, cambio); oyentes.slice().forEach(function (f) { f(); }); marcar(); }
  function cambiar(k, cambio) { poner({ charla: estado.charla.map(function (t) { return t.k === k ? Object.assign({}, t, cambio) : t; }) }); }

  function perfil() { try { return typeof PERFIL_USUARIO !== 'undefined' ? PERFIL_USUARIO : null; } catch (e) { return null; } }
  function rol() { var p = perfil(), r = String((p && p.roles && p.roles.name) || '').toLowerCase(); return !r ? null : SUGERENCIAS[r] ? r : 'operador'; }
  function usa() { return !!rol() && global.AUXILIOS_EDITION !== 'monogruero'; }

  /* La respuesta llega como texto. Se separa en párrafos, pasos numerados, viñetas y avisos («Ojo: …»). */
  function bloques(texto) {
    var lista = [];
    String(texto || '').split(/\n+/).forEach(function (r) {
      r = r.trim();
      if (!r) return;
      var m = /^(?:(\d+)[.)]|[-•])\s+(.+)$/.exec(r), ojo = /^(?:ojo|importante|atención)\s*:\s*(.+)$/i.exec(r), ultimo = lista[lista.length - 1];
      if (!m) return lista.push(ojo ? { tipo: 'aviso', texto: ojo[1].charAt(0).toUpperCase() + ojo[1].slice(1) } : { tipo: 'parrafo', texto: r });
      var tipo = m[1] ? 'pasos' : 'puntos';
      if (ultimo && ultimo.tipo === tipo) ultimo.items.push(m[2]); else lista.push({ tipo: tipo, desde: m[1] ? +m[1] : 1, items: [m[2]] });
    });
    return lista;
  }

  async function llamar(cuerpo) {
    var r = await _db.functions.invoke('asistente', { body: cuerpo });
    if (!r.error) return r.data;
    var d = null;
    try { d = await r.error.context.json(); } catch (e) { /* sin red no hay cuerpo */ }
    throw new Error((d && d.error) || (global.navigator.onLine === false ? 'No hay señal. Probá cuando vuelva la conexión.' : 'No se pudo consultar. Probá de nuevo.'));
  }
  async function enviar(k) {
    var i = estado.charla.findIndex(function (t) { return t.k === k; }), t = estado.charla[i], quien = deQuien, sale;
    if (!t || estado.esperando) return;
    var antes = estado.charla.slice(0, i).filter(function (x) { return x.respuesta; }).slice(-3).map(function (x) { return { pregunta: x.pregunta, respuesta: x.respuesta }; });
    poner({ esperando: true }); cambiar(k, { error: null });
    try { sale = await llamar({ pregunta: t.pregunta, anteriores: antes }); } catch (e) { sale = { error: e.message }; }
    if (quien !== deQuien) return; // cambió la sesión mientras contestaba
    cambiar(k, sale); poner({ esperando: false });
  }
  function preguntar(texto) {
    texto = String(texto || '').trim().slice(0, 500);
    if (texto.length < 3 || estado.esperando) return false;
    var t = { k: siguiente++, pregunta: texto };
    poner({ charla: estado.charla.concat(t) }); enviar(t.k);
    return true;
  }
  function votar(k, si) {
    var t = estado.charla.find(function (x) { return x.k === k; });
    if (!t || !t.id) return;
    cambiar(k, { sirvio: si });
    llamar({ voto: t.id, sirvio: si }).catch(function () { /* el voto no es importante para quien pregunta */ });
  }
  function nueva() { if (!estado.esperando) poner({ charla: [] }); }

  /* React y Motion pesan: se bajan recién al acercarse al bot, y quedan guardados para usarlos sin señal. */
  function cargar() {
    if (global.AuxAyudaVista) return Promise.resolve();
    return cargando = cargando || new Promise(function (listo, falla) {
      var s = document.createElement('script');
      s.src = '/ui/motion/asistente-v1.js?v=' + encodeURIComponent(global.AUXILIOS_BUILD_ID || '');
      s.onload = listo;
      s.onerror = function () { s.remove(); cargando = null; falla(new Error('sin vista')); };
      document.head.appendChild(s);
    });
  }
  function marcar() {
    var b = global.document && document.getElementById('ayu-bot');
    if (!b) return;
    b.hidden = !usa();
    b.setAttribute('aria-expanded', String(estado.abierta));
    b.setAttribute('aria-label', estado.abierta ? 'Cerrar la ayuda' : 'Abrir la ayuda');
  }
  async function abrir() {
    if (!usa()) return;
    if (estado.abierta) return cerrar();
    var b = document.getElementById('ayu-bot');
    try {
      if (b) b.setAttribute('aria-busy', 'true');
      await cargar();
      if (!document.getElementById('ayu-raiz')) {
        var raiz = document.body.appendChild(document.createElement('div'));
        raiz.id = 'ayu-raiz'; global.AuxAyudaVista.montar(raiz, api);
      }
      poner({ abierta: true, ideas: SUGERENCIAS[rol()] });
    } catch (e) {
      if (global.toast) global.toast('No se pudo abrir la ayuda. Revisá la conexión y probá de nuevo.', 'error');
    } finally { if (b) b.removeAttribute('aria-busy'); }
  }
  function cerrar() { poner({ abierta: false }); }
  function revisar() {
    var p = perfil(), id = (p && p.user_id) || null;
    if (id !== deQuien) { deQuien = id; poner({ charla: [], abierta: false, esperando: false }); } else marcar();
  }

  var api = {
    abrir: abrir, cerrar: cerrar, preguntar: preguntar, reintentar: enviar, votar: votar, nueva: nueva, bloques: bloques, SUGERENCIAS: SUGERENCIAS,
    leer: function () { return estado; },
    oir: function (f) { oyentes.push(f); return function () { oyentes = oyentes.filter(function (x) { return x !== f; }); }; }
  };
  global.AuxAyuda = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    document.addEventListener('auxilios:perfil', revisar);
    document.addEventListener('pointerover', function (e) { if (!cargando && e.target.closest && e.target.closest('#ayu-bot')) cargar().catch(function () {}); }, { passive: true });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', revisar); else revisar();
  }
})(typeof window !== 'undefined' ? window : globalThis);
