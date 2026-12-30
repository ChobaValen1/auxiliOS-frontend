/* AuxiliOS · Ayuda: se pregunta con palabras propias y contesta con las fichas del rol (función asistente).
   Se abre con el bot flotante, abajo a la derecha, para todos los roles. Sólo explica: no ve ni cambia datos. La charla se borra al cerrar sesión o recargar. */
(function (global) {
  'use strict';
  var SUGERENCIAS = {
    chofer: ['No me deja iniciar la jornada', 'No me aparece el servicio', 'Llegué y el servicio no se hizo', 'Cerré la jornada por error'],
    operador: ['Hay un servicio duplicado', 'No me deja asignar el móvil', 'Finalicé un servicio por error', 'El remito está mal'],
    administracion: ['Quedó una jornada abierta', 'El odómetro quedó más alto que el real', 'Un chofer no puede entrar', 'Hay un servicio duplicado']
  };
  var charla = [], hoja = null, esperando = false, deQuien = null;

  function perfil() { try { return typeof PERFIL_USUARIO !== 'undefined' ? PERFIL_USUARIO : null; } catch (e) { return null; } }
  function rol() { var p = perfil(), r = String((p && p.roles && p.roles.name) || '').toLowerCase(); return !r ? null : SUGERENCIAS[r] ? r : 'operador'; }
  function usa() { return !!rol() && global.AUXILIOS_EDITION !== 'monogruero'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ico(n) { return '<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#' + n + '"/></svg>'; }

  /* El bot va en tres capas para que pestañee y salude sin video. */
  var FIGURA = '<span class="ayu-figura" aria-hidden="true">' + ['cuerpo', 'ojos', 'brazo'].map(function (n) { return '<img class="ayu-' + n + '" src="/assets/ayuda/bot-' + n + '.webp" alt="">'; }).join('') + '</span>';

  /* Pasos numerados y viñetas como lista; el resto, párrafos. */
  function formato(texto) {
    var html = '', abierta = '';
    function cerrar() { if (abierta) html += '</' + abierta + '>'; abierta = ''; }
    String(texto || '').split(/\n+/).forEach(function (r) {
      var m = /^\s*(?:(\d+)[.)]|[-•])\s+(.+)$/.exec(r), tipo = m ? (m[1] ? 'ol' : 'ul') : '';
      if (!r.trim()) return;
      if (tipo !== abierta) { cerrar(); if (tipo) { html += '<' + tipo + (m[1] && m[1] !== '1' ? ' start="' + m[1] + '"' : '') + '>'; abierta = tipo; } }
      html += m ? '<li>' + esc(m[2]) + '</li>' : '<p>' + esc(r.trim()) + '</p>';
    });
    cerrar();
    return html;
  }

  function turno(t, i) {
    var pie = '';
    if (t.fuentes && t.fuentes.length) pie += '<small class="ayu-fuente">Según: ' + t.fuentes.map(esc).join(' · ') + '</small>';
    if (t.id) pie += t.sirvio == null
      ? '<div class="ayu-voto"><span>¿Te sirvió?</span><button type="button" data-ayu-voto="1" data-i="' + i + '">Sí</button><button type="button" data-ayu-voto="0" data-i="' + i + '">No</button></div>'
      : '<small class="ayu-fuente">' + (t.sirvio ? 'Gracias.' : 'Gracias, lo vamos a mejorar.') + '</small>';
    return '<div class="ayu-yo">' + esc(t.pregunta) + '</div>'
      + (t.error ? '<div class="ayu-error" role="alert"><p>' + esc(t.error) + '</p><button type="button" data-ayu-otra="' + i + '">Reintentar</button></div>'
        : t.respuesta ? '<div class="ayu-ella">' + formato(t.respuesta) + pie + '</div>'
          : '<div class="ayu-espera"><i></i><i></i><i></i><span class="ayu-sr">Buscando la respuesta</span></div>');
  }
  function pintar() {
    if (!hoja) return;
    var c = hoja.querySelector('.ayu-charla');
    c.innerHTML = charla.length ? charla.map(turno).join('')
      : FIGURA + '<h2>¿En qué te ayudo?</h2><p class="ayu-intro">Contame qué querés hacer o qué mensaje te aparece.</p><div class="ayu-ideas">'
        + SUGERENCIAS[rol()].map(function (s) { return '<button type="button" data-ayu-idea>' + esc(s) + ico('chevron-right') + '</button>'; }).join('') + '</div>';
    var ultima = c.querySelectorAll('.ayu-yo');
    c.scrollTop = ultima.length ? ultima[ultima.length - 1].offsetTop - 16 : 0;
    hoja.querySelector('[data-ayu-nueva]').hidden = !charla.length;
    hoja.querySelector('.ayu-enviar').disabled = esperando;
  }

  async function llamar(cuerpo) {
    var r = await _db.functions.invoke('asistente', { body: cuerpo });
    if (!r.error) return r.data;
    var d = null;
    try { d = await r.error.context.json(); } catch (e) { /* sin red no hay cuerpo */ }
    throw new Error((d && d.error) || (global.navigator.onLine === false ? 'No hay señal. Probá cuando vuelva la conexión.' : 'No se pudo consultar. Probá de nuevo.'));
  }
  async function enviar(t) {
    if (esperando) return;
    var mia = charla;
    esperando = true; t.error = null; pintar();
    try {
      var antes = mia.slice(0, mia.indexOf(t)).filter(function (x) { return x.respuesta; }).slice(-3).map(function (x) { return { pregunta: x.pregunta, respuesta: x.respuesta }; });
      Object.assign(t, await llamar({ pregunta: t.pregunta, anteriores: antes }));
    } catch (e) { t.error = e.message; }
    esperando = false; pintar();
  }
  function preguntar(texto) {
    texto = String(texto || '').trim().slice(0, 500);
    if (texto.length < 3 || esperando) return false;
    var t = { pregunta: texto };
    charla.push(t); enviar(t);
    return true;
  }
  function votar(i, si) {
    var t = charla[i];
    if (!t || !t.id) return;
    t.sirvio = si; pintar();
    llamar({ voto: t.id, sirvio: si }).catch(function () { /* el voto no es importante para quien pregunta */ });
  }

  function crear() {
    hoja = document.createElement('dialog');
    hoja.id = 'ayu-hoja'; hoja.setAttribute('aria-labelledby', 'ayu-titulo');
    hoja.innerHTML = '<header><h1 id="ayu-titulo">Ayuda</h1><button type="button" class="ayu-texto" data-ayu-nueva hidden>Empezar de nuevo</button><button type="button" class="ayu-redondo" data-ayu-cerrar aria-label="Cerrar la ayuda">' + ico('x') + '</button></header>'
      + '<div class="ayu-charla" aria-live="polite"></div>'
      + '<form><textarea rows="1" maxlength="500" placeholder="Escribí tu pregunta" aria-label="Tu pregunta" enterkeyhint="send"></textarea><button class="ayu-enviar" aria-label="Enviar">' + ico('send') + '</button></form>'
      + '<p class="ayu-nota">Responde una IA y puede equivocarse. Las preguntas se guardan para mejorar la ayuda.</p>';
    document.body.appendChild(hoja);
    var campo = hoja.querySelector('textarea');
    function alto() { campo.style.height = 'auto'; campo.style.height = Math.min(campo.scrollHeight, 120) + 'px'; }
    function mandar(e) { e.preventDefault(); if (preguntar(campo.value)) { campo.value = ''; alto(); } }
    campo.addEventListener('input', alto);
    campo.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) mandar(e); });
    hoja.querySelector('form').addEventListener('submit', mandar);
    hoja.addEventListener('click', function (e) {
      if (e.target === hoja) return hoja.close(); // el fondo
      var b = e.target.closest('button');
      if (!b) return;
      if (b.matches('[data-ayu-cerrar]')) hoja.close();
      else if (b.matches('[data-ayu-idea]')) preguntar(b.textContent);
      else if (b.matches('[data-ayu-nueva]')) { if (!esperando) { charla = []; pintar(); campo.focus(); } }
      else if (b.dataset.ayuOtra) enviar(charla[b.dataset.ayuOtra]);
      else if (b.dataset.ayuVoto) votar(b.dataset.i, b.dataset.ayuVoto === '1');
    });
  }
  function abrir() {
    if (!usa()) return;
    if (!hoja) crear();
    if (!hoja.open) hoja.showModal();
    pintar();
    // En el teléfono el teclado taparía las sugerencias: se abre recién al tocar el campo.
    if (global.matchMedia('(pointer: fine)').matches) hoja.querySelector('textarea').focus();
  }
  function revisar() {
    var b = document.getElementById('ayu-bot'), p = perfil(), id = (p && p.user_id) || null;
    if (id !== deQuien) { deQuien = id; charla = []; if (hoja && hoja.open) hoja.close(); }
    if (b) b.hidden = !usa();
  }

  var api = { abrir: abrir, preguntar: preguntar, formato: formato, SUGERENCIAS: SUGERENCIAS };
  global.AuxAyuda = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    document.addEventListener('auxilios:perfil', revisar);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', revisar); else revisar();
  }
})(typeof window !== 'undefined' ? window : globalThis);
