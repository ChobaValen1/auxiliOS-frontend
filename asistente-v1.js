/* AuxiliOS · Ayuda: se pregunta con palabras propias y contesta con las fichas del rol (función asistente).
   Se abre con el bot flotante, abajo a la derecha, para todos los roles. Sólo explica: no ve ni cambia datos. La charla se borra al cerrar sesión o recargar. */
(function (global) {
  'use strict';
  var SUGERENCIAS = {
    chofer: ['No me deja iniciar la jornada', 'No me aparece el servicio', 'Llegué y el servicio no se hizo', 'Cerré la jornada por error'],
    operador: ['Hay un servicio duplicado', 'No me deja asignar el móvil', 'Finalicé un servicio por error', 'El remito está mal'],
    administracion: ['Quedó una jornada abierta', 'El odómetro quedó más alto que el real', 'Un chofer no puede entrar', 'Hay un servicio duplicado']
  };
  /* Ejemplo de la presentación: sale de la ficha del mismo tema. */
  var EJEMPLOS = {
    chofer: { pregunta: 'no me deja arrancar, dice que el km es menor', pasos: ['Mirá el tablero de nuevo y revisá el número.', 'Si está bien, mandale la foto a Administración.', 'Cuando te avisen, recargá la app y probá.'] },
    operador: { pregunta: 'me quedó un servicio dos veces', pasos: ['Compará los dos y fijate cuál tiene el remito.', 'En el que no tiene remito, tocá el estado y elegí «Anular».', 'Escribí el motivo y confirmá.'] },
    administracion: { pregunta: 'un chofer se olvidó de cerrar la jornada', pasos: ['Pedile la hora, el kilometraje y la foto del tablero.', 'En «Jornadas», abrí la suya y tocá «Cerrar jornada».', 'Completá los datos, elegí el motivo y confirmá.'] }
  };

  /* Estado de la charla. Cada cambio arma un objeto nuevo: la vista (motion-ui/src/asistente.tsx, React) dibuja a partir de esto. */
  var estado = { abierta: false, esperando: false, charla: [], ideas: [], presentar: false, ejemplo: null, nombre: '' }, oyentes = [], deQuien = null, siguiente = 1, cargando = null;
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
  // Sólo el nombre de la pantalla, para entender «¿cómo filtro acá?». Nada de lo que se ve en ella.
  function pantalla() { var s = global.document && global.document.querySelector('.screen.active'); return s ? s.id.replace('screen-', '') : null; }
  async function enviar(k) {
    var i = estado.charla.findIndex(function (t) { return t.k === k; }), t = estado.charla[i], quien = deQuien, sale;
    if (!t || estado.esperando) return;
    var antes = estado.charla.slice(0, i).filter(function (x) { return x.id; }).slice(-3).map(function (x) { return x.id; });
    poner({ esperando: true }); cambiar(k, { error: null });
    try { sale = await llamar({ pregunta: t.pregunta, anteriores: antes, pantalla: pantalla() }); } catch (e) { sale = { error: e.message }; }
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
  function tildar(k, paso) {
    var t = estado.charla.find(function (x) { return x.k === k; }), h = (t && t.hechos) || [];
    cambiar(k, { hechos: h.indexOf(paso) >= 0 ? h.filter(function (x) { return x !== paso; }) : h.concat(paso) });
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
  /* ── Presentación: una vez por persona en cada equipo ── */
  var invitacion = null, reloj = null, INVITACIONES = 3;
  function clave() { return 'auxilios.ayuda.presentacion.v1:' + deQuien; }
  function veces() { try { var v = global.localStorage.getItem(clave()); return v === 'vista' ? Infinity : +v || 0; } catch (e) { return Infinity; } } // sin almacenamiento no se insiste
  function anotar(v) { try { global.localStorage.setItem(clave(), v); } catch (e) { /* se vuelve a ofrecer */ } }
  function nombre() { var n = String((perfil() || {}).full_name || '').trim().split(/\s+/)[0]; return rol() === 'administracion' || /^admin/i.test(n) || !/^[a-záéíóúñü]{2,14}$/i.test(n) ? '' : n.charAt(0).toUpperCase() + n.slice(1).toLowerCase(); }
  function ocupado() {
    return document.hidden || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName) || document.getElementById('ayu-bot').getClientRects().length === 0
      || [].some.call(document.querySelectorAll('dialog[open], [aria-modal="true"], .modal-backdrop.open, #pantalla-login, #pantalla-seleccion-camion'), function (e) { return e.getClientRects().length > 0; });
  }
  function despedir() {
    clearTimeout(reloj);
    var g = invitacion, b = document.getElementById('ayu-bot'); invitacion = null;
    if (b) b.classList.remove('ayu-invita');
    if (g) { g.classList.add('ayu-se-va'); setTimeout(function () { g.remove(); }, 220); }
  }
  /* El bot se ofrece solo. Espera a que no haya ventanas abiertas ni nadie escribiendo; si no le hacen caso, prueba en otra entrada. */
  function invitar() {
    clearTimeout(reloj);
    if (!usa() || estado.abierta || invitacion || veces() >= INVITACIONES) return;
    if (ocupado()) { reloj = setTimeout(invitar, 3000); return; }
    anotar(veces() + 1); cargar().catch(function () {});
    var n = nombre(); invitacion = document.createElement('div');
    invitacion.id = 'ayu-globo'; invitacion.setAttribute('role', 'status');
    invitacion.innerHTML = '<p><b></b>Soy el bot de ayuda. ¿Te muestro cómo te puedo dar una mano?</p><div><button type="button" data-ayu-si>Mostrame</button><button type="button" data-ayu-no>Ahora no</button></div>';
    invitacion.querySelector('b').textContent = n ? '¡Hola, ' + n + '!' : '¡Hola!';
    invitacion.addEventListener('click', function (e) {
      if (e.target.closest('[data-ayu-si]')) abrir();
      else if (e.target.closest('[data-ayu-no]')) { anotar('vista'); despedir(); }
    });
    var b = document.getElementById('ayu-bot'); b.after(invitacion); b.classList.add('ayu-invita');
    reloj = setTimeout(despedir, 25000);
  }
  function presentar() { poner({ presentar: true }); }
  function terminar() { anotar('vista'); poner({ presentar: false }); }

  function marcar() {
    var b = global.document && document.getElementById('ayu-bot');
    if (!b) return;
    b.hidden = !usa(); mirarPagina();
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
      despedir();
      poner({ abierta: true, ideas: SUGERENCIAS[rol()], ejemplo: EJEMPLOS[rol()], nombre: nombre(), presentar: veces() !== Infinity });
    } catch (e) {
      if (global.toast) global.toast('No se pudo abrir la ayuda. Revisá la conexión y probá de nuevo.', 'error');
    } finally { if (b) b.removeAttribute('aria-busy'); }
  }
  function cerrar() { if (estado.presentar) anotar('vista'); poner({ abierta: false }); }
  /* El lugar para el bot al final de la página va sólo donde ya había scroll: si la pantalla entraba justa, no se le agrega. */
  function medirLugar() {
    var c = document.querySelector('.content'); if (!c) return;
    c.classList.remove('ayu-largo');
    if (c.scrollHeight > c.clientHeight + 1) c.classList.add('ayu-largo');
  }
  function cuidarLugar() {
    if (!global.ResizeObserver || cuidarLugar.o) return;
    var o = cuidarLugar.o = new ResizeObserver(medirLugar), c = document.querySelector('.content'), mirar = function () { [].forEach.call(c.children, function (e) { o.observe(e); }); };
    if (!c) return;
    o.observe(c); mirar();
    new MutationObserver(mirar).observe(c, { childList: true }); // Combustible y otras pantallas se crean al entrar
  }
  /* Lo que el estilo del bot necesita saber de la página va en clases del body. Con body:has(…) el navegador revisaba toda la página ante cualquier cambio. */
  var BOTON = '.screen.active :is(.ax-scroll-fab:not(.is-role-hidden, .p3-driver-remitos *), .oh-fab, .doc-fab:not([style*="none"])), .dtr-fab';
  function mirarPagina() {
    var d = document, b = d.getElementById('ayu-bot'), foco = d.activeElement, remito = d.getElementById('remitos-nuevo');
    if (!d.body || !d.body.classList) return;
    var marcas = {
      'ayu-visible': !!b && !b.hidden,
      'ayu-en-remito': !!remito && remito.classList.contains('active'),
      'ayu-con-boton': !!d.querySelector(BOTON),
      'ayu-boton-abajo': !!d.querySelector('.oh-fab, .ax-scroll-fab'),
      'ayu-escribiendo': !!foco && /^(INPUT|TEXTAREA|SELECT)$/.test(foco.tagName)
    };
    for (var k in marcas) if (d.body.classList.contains(k) !== marcas[k]) d.body.classList.toggle(k, marcas[k]);
  }
  function cuidarPagina() {
    var c = document.querySelector('.content'), pedido = 0;
    if (!c || !global.MutationObserver || cuidarPagina.o) return;
    var luego = function () { if (!pedido) pedido = requestAnimationFrame(function () { pedido = 0; mirarPagina(); }); };
    var o = cuidarPagina.o = new MutationObserver(luego);
    o.observe(c, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    o.observe(document.body, { childList: true }); // el botón de Camión del chofer se dibuja suelto en la página
    document.addEventListener('focusin', luego); document.addEventListener('focusout', luego);
    mirarPagina();
  }
  function revisar() {
    var p = perfil(), id = (p && p.user_id) || null;
    if (id !== deQuien) { deQuien = id; despedir(); poner({ charla: [], abierta: false, esperando: false, presentar: false }); if (id) { reloj = setTimeout(invitar, 2500); cuidarLugar(); cuidarPagina(); } } else marcar();
  }

  var api = {
    abrir: abrir, cerrar: cerrar, preguntar: preguntar, reintentar: enviar, votar: votar, nueva: nueva, tildar: tildar, presentar: presentar, terminar: terminar, bloques: bloques, SUGERENCIAS: SUGERENCIAS, EJEMPLOS: EJEMPLOS,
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
