/* AuxiliOS · Mi cuenta del chofer (el engranaje): credencial con cinta reflectiva y una pantalla por ajuste.
   La credencial se inclina con el dedo o con el teléfono y al tocarla muestra la licencia.
   Sólo lee PERFIL_USUARIO; los datos los corrige Administración en Configuración › Personal. */
(function (root) {
  'use strict';
  var DIA = 86400000, AVISO_LICENCIA = 30, MIN_CLAVE = 6;
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var TEMAS = [['dark', 'Oscuro'], ['light', 'Claro'], ['system', 'Como el teléfono']];

  /* ── Datos (sin pantalla: se prueban solos) ── */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dni(v) { var s = String(v || '').trim(); return /^\d{7,8}$/.test(s) ? s.replace(/\B(?=(\d{3})+$)/g, '.') : s; }
  function dia(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function licencia(vence, hoy) {
    var d = dia(vence); if (!d) return null;
    var h = hoy || new Date(), faltan = Math.round((d - new Date(h.getFullYear(), h.getMonth(), h.getDate())) / DIA);
    var aviso = faltan < 0 ? 'Tu licencia está vencida' : faltan === 0 ? 'Tu licencia vence hoy' : faltan === 1 ? 'Tu licencia vence mañana' : faltan <= AVISO_LICENCIA ? 'Tu licencia vence en ' + faltan + ' días' : '';
    return { texto: d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear(), aviso: aviso, vencida: faltan < 0 };
  }
  function errorClave(clave, otra) {
    if (String(clave || '').length < MIN_CLAVE) return 'Usá al menos ' + MIN_CLAVE + ' caracteres.';
    return otra !== undefined && otra !== clave ? 'No coincide con la que elegiste. Escribila de nuevo.' : '';
  }
  function errorServidor(e) {
    var m = String((e && (e.code || '') + ' ' + (e.message || '')) || '').toLowerCase();
    if (/same_password|different from the old/.test(m)) return 'Es la misma contraseña que ya usás. Elegí otra.';
    if (/weak_password|weak|at least/.test(m)) return 'Es muy fácil de adivinar. Probá con una más larga.';
    if (/fetch|network|retryable/.test(m)) return 'No hay señal. La contraseña no cambió; probá de nuevo.';
    if (/session|jwt|reauthentication/.test(m)) return 'Tu sesión venció. Cerrá sesión, volvé a entrar y probá de nuevo.';
    return 'No se pudo cambiar la contraseña. Probá de nuevo.';
  }
  /* Qué dice la fila de Notificaciones: primero lo que falta para que el chofer se entere. */
  function resumenAvisos(push, suena) {
    if (push === 'prendido') return { texto: suena ? 'Activadas, también con AuxiliOS cerrado' : 'Campana apagada; el teléfono te avisa' };
    if (push === 'sin-servicio') return { texto: suena ? 'Sólo con AuxiliOS abierto' : 'Apagadas', falta: !suena };
    return { texto: 'Falta activarlas', falta: true };
  }
  var ondas = function (volumen) { return Math.max(1, Math.min(5, Math.ceil(volumen / 20))); };
  var datos = { resumenAvisos: resumenAvisos, ondas: ondas, dni: dni, licencia: licencia, errorClave: errorClave, errorServidor: errorServidor };
  if (typeof module !== 'undefined' && module.exports) module.exports = datos;
  if (!root.document) return;

  var doc = root.document, SALIDA = 'cubic-bezier(.16,1,.3,1)', st = { panel: null, vista: '', clave: '', antes: null, ocupado: false };
  var ico = function (n) { return '<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#' + n + '"/></svg>'; };
  function quieto() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function perfil() { try { return PERFIL_USUARIO || {}; } catch (e) { return {}; } }
  function jornada() { try { return (_jornadasAbiertasCache && _jornadasAbiertasCache.length > 0) || !!(_jornadaActivaLocal && _jornadaActivaLocal.log_id); } catch (e) { return false; } }
  function patente() { try { return (_camionActual && _camionActual.plate) || (_jornadaActivaLocal && _jornadaActivaLocal.patente) || ''; } catch (e) { return ''; } }
  function tema() { return root.AuxTheme ? root.AuxTheme.get() : 'dark'; }
  function $(q) { return st.panel && st.panel.querySelector(q); }

  /* ── Credencial ── */
  function credencial() {
    var p = perfil(), l = licencia(p.license_expiry), falta = '<i>Sin cargar</i>';
    var dato = function (k, v) { return '<div><dt>' + k + '</dt><dd>' + (v ? esc(v) : falta) + '</dd></div>'; };
    var cinta = '<span class="cta-cinta" aria-hidden="true"></span>';
    return '<div class="cta-escena"><div class="cta-credencial" data-girar>'
      + '<section class="cta-cara cta-frente"><p class="cta-empresa">Sigma Remolques</p><h3' + (String(p.full_name || '').length > 22 ? ' class="es-largo"' : '') + '>' + esc(p.full_name || 'Chofer') + '</h3><dl>' + dato('Legajo', p.legajo) + dato('DNI', dni(p.dni)) + '</dl>' + cinta + '</section>'
      + '<section class="cta-cara cta-dorso" aria-hidden="true"><dl>' + dato('Licencia', p.license_number) + dato('Vence', l && l.texto) + dato('Teléfono', p.phone) + dato('Email', p.email) + '</dl>' + cinta + '</section>'
      + '</div></div>'
      + '<button type="button" class="cta-girar" data-girar aria-pressed="false">' + ico('repeat') + '<span>Ver licencia y contacto</span></button>'
      + (l && l.aviso ? '<p class="cta-licencia' + (l.vencida ? ' es-vencida' : '') + '">' + ico('triangle-alert') + l.aviso + '</p>' : '');
  }
  /* Un resorte mueve la inclinación, el giro y el brillo de la cinta: la luz sale siempre del mismo ángulo. */
  var g = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, cara: 0, cuadro: 0, dedo: null, base: null };
  function poner() {
    var c = $('.cta-credencial'); if (!c) return;
    c.style.setProperty('--gx', g.x.toFixed(2) + 'deg'); c.style.setProperty('--gy', g.y.toFixed(2) + 'deg');
    c.style.setProperty('--luz', (34 + (g.y - g.cara) * 2.6 - g.x * 1.6).toFixed(1) + '%');
  }
  function paso() {
    g.cuadro = 0; if (!$('.cta-credencial')) return;
    var fy = g.cara + g.ty; g.vx = (g.vx + (g.tx - g.x) * .055) * .84; g.vy = (g.vy + (fy - g.y) * .055) * .84; g.x += g.vx; g.y += g.vy;
    if (Math.abs(g.vx) + Math.abs(g.vy) + Math.abs(g.tx - g.x) + Math.abs(fy - g.y) < .04) { g.x = g.tx; g.y = fy; g.vx = g.vy = 0; poner(); return; }
    poner(); mover();
  }
  function mover() {
    if (quieto()) { g.x = 0; g.y = g.cara; poner(); return; }
    if (!g.cuadro) g.cuadro = root.requestAnimationFrame(paso);
  }
  function soltar() { g.tx = g.ty = 0; mover(); }
  function girar() {
    g.cara = g.cara ? 0 : 180; g.tx = g.ty = 0;
    var dorso = !!g.cara, b = $('.cta-girar');
    $('.cta-frente').setAttribute('aria-hidden', dorso); $('.cta-dorso').setAttribute('aria-hidden', !dorso);
    b.setAttribute('aria-pressed', dorso); b.querySelector('span').textContent = dorso ? 'Ver el frente' : 'Ver licencia y contacto';
    mover();
  }
  function telefono(e) { // Android la inclina sola; iPhone pide permiso aparte y se deja sólo el dedo.
    if (g.dedo || e.beta == null || e.gamma == null) return;
    if (!g.base) g.base = { b: e.beta, g: e.gamma };
    g.base.b += (e.beta - g.base.b) * .02; g.base.g += (e.gamma - g.base.g) * .02;
    var t = function (v) { return Math.max(-12, Math.min(12, v * .6)); };
    g.tx = -t(e.beta - g.base.b); g.ty = t(e.gamma - g.base.g); mover();
  }

  /* ── Vistas ── */
  function fila(accion, icono, titulo, detalle, clase) {
    var quietaFila = clase === 'es-fija';
    return '<' + (quietaFila ? 'div' : 'button type="button" data-' + accion) + ' class="cta-fila ' + (clase || '') + '"><span class="cta-ico">' + ico(icono) + '</span><span class="cta-txt"><b>' + titulo + '</b>' + (detalle ? '<small>' + detalle + '</small>' : '') + '</span>'
      + (quietaFila || clase === 'es-salir' ? '' : ico('chevron-right')) + '</' + (quietaFila ? 'div' : 'button') + '>';
  }
  /* Los datos y el sonido son de sonidos-v1.js; el aviso con la app cerrada, de avisos-push-v1.js. Acá sólo se muestran. */
  function sonido() { return root.AuxSonidos ? root.AuxSonidos.leer() : null; }
  function push() { return root.AuxAvisosPush ? root.AuxAvisosPush.S.estado : 'sin-servicio'; }
  function filaAvisos() {
    var v = sonido(); if (!v) return '';
    var r = resumenAvisos(push(), v.activo);
    return fila('ir="avisos"', 'bell', 'Notificaciones', r.texto, r.falta ? 'es-falta' : '');
  }
  function estadoPush() {
    var e = push(), t = { prendido: 'Te suena el teléfono, con su propio tono.', 'sin-servicio': 'Ahora no se puede en este teléfono. Dejá AuxiliOS abierto.', bloqueado: 'Están bloqueadas en el teléfono.', instalar: 'Falta agregar AuxiliOS a tu inicio.' }[e] || 'Sin activar: no te enterás si cerrás AuxiliOS.';
    return '<span class="cta-txt"><b>Con AuxiliOS cerrado</b><small>' + t + '</small></span>'
      + (e === 'prendido' ? '<span class="cta-si">' + ico('check') + '<span class="cta-oculto">Activadas</span></span>' : '')
      + (e === 'sin-servicio' ? '' : '<button type="button" class="' + (e === 'prendido' ? 'cta-probar" data-push-probar>Mandarme una de prueba' : 'cta-principal" data-push-activar>Activar') + '</button>');
  }
  var VISTAS = {
    inicio: { titulo: 'Mi cuenta', html: function () {
      var p = esc(patente()), j = jornada();
      return credencial() + '<nav class="cta-filas" aria-label="Ajustes">'
        + (j ? fila('', 'truck', p || 'Tu camión', 'Cerrá la jornada para cambiar de camión', 'es-fija') : fila('camion', 'truck', 'Cambiar de camión', p ? 'Ahora estás con ' + p : 'Elegí con cuál salís'))
        + filaAvisos()
        + fila('ir="tema"', { dark: 'moon', light: 'sun', system: 'monitor' }[tema()], 'Pantalla', TEMAS.filter(function (t) { return t[0] === tema(); })[0][1])
        + fila('ir="clave"', 'key', 'Contraseña', 'Cambiala cuando quieras')
        + fila('salir', 'log-out', 'Cerrar sesión', '', 'es-salir') + '</nav>';
    } },
    tema: { titulo: 'Pantalla', html: function () {
      return '<h2>¿Cómo la ves mejor?</h2><p class="cta-ayuda">Elegí la que leas mejor en la cabina. Se guarda en este teléfono.</p><div class="cta-temas" role="radiogroup" aria-label="Tema de pantalla">'
        + TEMAS.map(function (t) {
          var si = tema() === t[0];
          return '<button type="button" role="radio" aria-checked="' + si + '" tabindex="' + (si ? 0 : -1) + '" data-tema="' + t[0] + '"><span class="cta-mini es-' + t[0] + '" aria-hidden="true"><i></i><i></i><i></i><i></i></span><b>' + t[1] + '</b></button>';
        }).join('') + '</div>';
    } },
    avisos: { titulo: 'Notificaciones', html: function () {
      var v = sonido();
      return '<h2>Así suena un servicio nuevo</h2><div class="cta-avisos" data-snd-panel>'
        + '<button type="button" class="cta-campana" data-snd="probar" aria-label="Escuchar la campana"><span class="cta-ondas" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>'
        + '<svg viewBox="0 0 120 132" aria-hidden="true"><g class="cta-badajo"><path d="M60 22v84"/><circle cx="60" cy="110" r="12"/></g><g class="cta-cuerpo"><path d="M60 4a9 9 0 0 1 9 9v3c21 4 31 20 31 41 0 24 5 33 14 41 3 3 1 8-3 8H9c-4 0-6-5-3-8 9-8 14-17 14-41 0-21 10-37 31-41v-3a9 9 0 0 1 9-9z"/></g></svg></button>'
        + '<p class="cta-toque" aria-hidden="true"></p>'
        + '<label class="cta-fila cta-llave"><span class="cta-txt"><b>Con AuxiliOS abierto</b><small>Suena esta campana.</small></span><input type="checkbox" role="switch" data-snd="activo"' + (v.activo ? ' checked' : '') + '></label>'
        + '<label class="cta-volumen">' + ico('volume-2') + '<input type="range" min="5" max="100" step="5" value="' + v.volumen + '" data-snd="volumen" aria-label="Volumen de la campana"' + (v.activo ? '' : ' disabled') + '><output></output></label>'
        + '<div class="cta-fila cta-push" aria-live="polite">' + estadoPush() + '</div><i data-push-panel hidden></i></div>';
    }, lista: function (n) {
      // AuxAvisosPush repinta los [data-push-panel] cuando cambia el permiso: se usa de señal.
      new MutationObserver(function () { var c = n.querySelector('.cta-push'), h = estadoPush(); if (c.dataset.e !== push()) { c.dataset.e = push(); c.innerHTML = h; } }).observe(n.querySelector('[data-push-panel]'), { childList: true });
      n.querySelector('.cta-push').dataset.e = push(); medirVolumen();
    } },
    clave: { titulo: 'Contraseña', html: function () { return preguntaClave('Elegí una contraseña nueva', 'Que sea fácil de recordar para vos y difícil para el resto.', 'Siguiente', true); } },
    repetir: { titulo: 'Contraseña', html: function () { return preguntaClave('Escribila otra vez', 'Así nos aseguramos de que quedó bien.', 'Cambiar contraseña'); } },
    lista: { titulo: '', html: function () {
      return '<div class="cta-listo"><svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="44" pathLength="1"/><path d="M30 49.500 42.500 62 67 36" pathLength="1"/></svg><h2 role="status">Contraseña cambiada</h2><p class="cta-ayuda">La próxima vez entrás con la nueva.</p></div><div class="cta-pie"><button type="button" class="cta-principal" data-ir="inicio">Listo</button></div>';
    } }
  };
  function preguntaClave(titulo, ayuda, boton, medir) {
    return '<form class="cta-clave" novalidate><h2 id="cta-pregunta">' + titulo + '</h2><p class="cta-ayuda">' + ayuda + '</p>'
      + '<div class="cta-campo"><input type="password" name="clave" autocomplete="new-password" autocapitalize="none" autocorrect="off" spellcheck="false" aria-labelledby="cta-pregunta" aria-describedby="cta-error"><button type="button" class="cta-redondo" data-ver aria-label="Mostrar la contraseña" aria-pressed="false">' + ico('eye') + '</button></div>'
      + (medir ? '<div class="cta-medida"><span aria-hidden="true">' + new Array(MIN_CLAVE + 1).join('<i></i>') + '</span><small>Mínimo ' + MIN_CLAVE + ' caracteres</small></div>' : '')
      + '<p class="cta-error" id="cta-error" role="alert"></p><div class="cta-pie"><button type="submit" class="cta-principal">' + boton + '</button></div></form>';
  }

  /* ── Notificaciones: la campana mueve tantas ondas como volumen tenga ── */
  function medirVolumen() {
    var c = $('.cta-vista .cta-avisos'); if (!c) return;
    var i = c.querySelector('[data-snd="volumen"]'), si = c.querySelector('[data-snd="activo"]').checked, n = si ? ondas(+i.value) : 0;
    c.classList.toggle('es-muda', !si); i.style.setProperty('--v', (i.value - i.min) / (i.max - i.min));
    c.querySelector('output').textContent = i.value + '%'; c.querySelector('.cta-toque').textContent = si ? 'Tocala para escucharla' : 'Está apagada';
    c.querySelectorAll('.cta-ondas i').forEach(function (o, k) { o.classList.toggle('on', k < n); });
  }
  function repicar() { // tres golpes, a la par de las tres notas
    var c = $('.cta-vista .cta-avisos'); if (!c || quieto()) return;
    c.querySelectorAll('.cta-ondas i, .cta-campana g').forEach(function (e) { e.getAnimations().forEach(function (a) { if (!(a instanceof root.CSSTransition)) a.cancel(); }); });
    if (c.classList.contains('es-muda')) return;
    var mover = function (q, grados, demora) { c.querySelector(q).animate(grados.map(function (d) { return { transform: 'rotate(' + d + 'deg)', easing: 'ease-in-out' }; }), { duration: 1500, delay: demora }); };
    mover('.cta-cuerpo', [0, 15, -13, 11, -8, 5, -3, 1, 0], 0); mover('.cta-badajo', [0, -13, 19, -16, 12, -8, 4, -2, 0], 40);
    c.querySelectorAll('.cta-ondas i.on').forEach(function (o, k) {
      o.animate([{ opacity: 1, transform: 'scale(.9)', borderColor: 'var(--ax-accent)' }, { opacity: 1, transform: 'scale(1.05)', borderColor: 'var(--ax-accent)', offset: .3 }, {}], { duration: 900, delay: 60 + k * 90, easing: 'ease-out' });
    });
  }
  async function probarPush(b) {
    b.disabled = true;
    try {
      var reg = await navigator.serviceWorker.ready;
      await reg.showNotification('Te asignaron un servicio', { body: 'Es una prueba. Así te llega aunque AuxiliOS esté cerrado.', icon: '/assets/icons/icon-192.png', tag: 'auxilios-prueba', renotify: true, vibrate: [250, 120, 250] });
      b.textContent = 'Enviada. ¿La viste?';
    } catch (e) { b.textContent = 'No salió. Probá de nuevo'; }
    setTimeout(function () { b.disabled = false; if (b.isConnected) b.textContent = 'Mandarme una de prueba'; }, 3500);
  }

  function pintar(nombre, sentido, foco) {
    var hoja = $('.cta-hoja'), vieja = $('.cta-vista'), v = VISTAS[nombre], nueva = doc.createElement('div');
    st.vista = nombre; if (nombre !== 'repetir' && nombre !== 'clave') st.clave = '';
    nueva.className = 'cta-vista'; nueva.dataset.vista = nombre;
    nueva.innerHTML = '<header>' + (nombre === 'inicio' || nombre === 'lista' ? '<span></span>' : '<button type="button" class="cta-redondo" data-atras aria-label="Volver">' + ico('chevron-left') + '</button>') + '<h1>' + v.titulo + '</h1><button type="button" class="cta-redondo" data-cerrar aria-label="Cerrar">' + ico('x') + '</button></header>' + v.html();
    if (vieja) { vieja.classList.remove('cta-vista'); vieja.classList.add('cta-saliente'); vieja.inert = true; }
    hoja.appendChild(nueva); if (v.lista) v.lista(nueva);
    if (nombre === 'inicio') { g.cara = 0; g.x = g.vx = g.vy = g.tx = g.ty = 0; g.y = sentido ? 0 : -76; g.base = null; poner(); mover(); }
    if (vieja) {
      if (quieto() || !sentido) vieja.remove();
      else {
        nueva.animate([{ transform: 'translateX(' + sentido * 100 + '%)' }, { transform: 'none' }], { duration: 440, easing: SALIDA });
        vieja.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(' + sentido * -28 + '%)', opacity: 0 }], { duration: 440, easing: SALIDA, fill: 'forwards' }).onfinish = function () { vieja.remove(); };
      }
    }
    var f = nueva.querySelector(foco || 'input:not([data-snd])') || nueva.querySelector('.cta-principal:not([data-push-activar]), [aria-checked="true"]') || nueva.querySelector('[data-atras]') || st.panel;
    if (f) f.focus({ preventScroll: true });
  }
  function atras() {
    if ($('.cta-hojita')) return cerrarSalida();
    if (st.ocupado) return;
    if (st.vista === 'inicio') return cerrar();
    if (st.vista === 'repetir') return pintar('clave', -1);
    pintar('inicio', -1, '[data-ir="' + st.vista + '"]');
  }

  /* ── Tema: la pantalla nueva se abre en círculo desde donde tocaste. ── */
  function elegirTema(boton) {
    var t = boton.dataset.tema; if (t === tema()) return;
    var r = boton.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, html = doc.documentElement;
    var cambiar = function () {
      root.AuxTheme.set(t);
      st.panel.querySelectorAll('[data-tema]').forEach(function (b) { var si = b === boton; b.setAttribute('aria-checked', si); b.tabIndex = si ? 0 : -1; });
    };
    if (quieto() || !doc.startViewTransition) return cambiar();
    html.classList.add('cta-cambia-tema');
    var vt = doc.startViewTransition(cambiar), radio = Math.hypot(Math.max(x, root.innerWidth - x), Math.max(y, root.innerHeight - y));
    vt.ready.then(function () { html.animate({ clipPath: ['circle(0 at ' + x + 'px ' + y + 'px)', 'circle(' + radio + 'px at ' + x + 'px ' + y + 'px)'] }, { duration: 620, easing: 'cubic-bezier(.4,0,.1,1)', pseudoElement: '::view-transition-new(root)' }); }).catch(function () {});
    vt.finished.finally(function () { html.classList.remove('cta-cambia-tema'); });
  }

  /* ── Contraseña ── */
  function falla(texto) {
    var campo = $('.cta-campo'), i = campo.querySelector('input');
    $('#cta-error').textContent = texto; i.setAttribute('aria-invalid', 'true'); i.focus();
    if (!quieto()) campo.animate({ transform: ['none', 'translateX(-9px)', 'translateX(7px)', 'translateX(-4px)', 'none'] }, { duration: 320, easing: 'ease-out' });
  }
  async function enviarClave() {
    if (st.ocupado) return;
    var valor = $('.cta-campo input').value, e = errorClave(valor, st.vista === 'repetir' ? st.clave : undefined);
    if (e) return falla(e);
    if (st.vista === 'clave') { st.clave = valor; return pintar('repetir', 1); }
    var b = $('.cta-principal'); st.ocupado = true; b.disabled = true; b.textContent = 'Cambiando…';
    var error = null;
    try { error = (await _db.auth.updateUser({ password: valor })).error; } catch (x) { error = x; }
    st.ocupado = false; if (!st.panel) return;
    if (error) { b.disabled = false; b.textContent = 'Cambiar contraseña'; return falla(errorServidor(error)); }
    pintar('lista', 1);
  }

  /* ── Cerrar sesión ── */
  async function pedirSalida() {
    if ($('.cta-hojita')) return;
    var h = doc.createElement('div'); h.className = 'cta-hojita';
    h.innerHTML = '<div role="alertdialog" aria-labelledby="cta-salir-t" aria-describedby="cta-salir-d"><h2 id="cta-salir-t">¿Cerrás la sesión?</h2><p class="cta-ayuda" id="cta-salir-d">Para volver a entrar vas a necesitar tu email y tu contraseña.' + (jornada() ? ' Tu jornada sigue abierta.' : '') + '</p><button type="button" class="cta-peligro" data-salir-si>Cerrar sesión</button><button type="button" class="cta-secundario" data-salir-no>Quedarme</button></div>';
    $('.cta-vista').inert = true; $('.cta-hoja').appendChild(h);
    if (!quieto()) { h.animate({ opacity: [0, 1] }, { duration: 200 }); h.firstChild.animate({ transform: ['translateY(100%)', 'none'] }, { duration: 420, easing: SALIDA }); }
    h.querySelector('[data-salir-no]').focus();
    var n = 0; try { n = await obCount(); } catch (e) { /* sin cola */ }
    if (n && h.isConnected) h.querySelector('p').insertAdjacentHTML('afterend', '<p class="cta-sin-enviar">' + ico('wifi-off') + (n === 1 ? 'Hay 1 registro sin enviar.' : 'Hay ' + n + ' registros sin enviar.') + ' Esperá a tener señal antes de salir.</p>');
  }
  function cerrarSalida() {
    var h = $('.cta-hojita'); if (!h || h.dataset.va) return; h.dataset.va = '1';
    var fin = function () { h.remove(); var v = $('.cta-vista'); if (v) { v.inert = false; v.querySelector('[data-salir]').focus({ preventScroll: true }); } };
    if (quieto()) return fin();
    h.animate({ opacity: [1, 0] }, { duration: 200, fill: 'forwards' });
    h.firstChild.animate({ transform: ['none', 'translateY(100%)'] }, { duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).onfinish = fin;
  }

  /* ── Abrir y cerrar ── */
  function alto() { // con el teclado abierto el botón queda a la vista
    var v = root.visualViewport; if (!st.panel || !v) return;
    st.panel.style.setProperty('--cta-alto', Math.round(v.height) + 'px'); st.panel.style.setProperty('--cta-arriba', Math.round(v.offsetTop) + 'px');
  }
  function teclas(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return atras(); }
    var t = e.target.closest && e.target.closest('[data-tema]');
    if (t && /^Arrow/.test(e.key)) {
      e.preventDefault(); var l = Array.from(st.panel.querySelectorAll('[data-tema]')), n = l[(l.indexOf(t) + (/Right|Down/.test(e.key) ? 1 : -1) + l.length) % l.length]; n.focus(); elegirTema(n); return;
    }
    if (e.key !== 'Tab') return;
    var f = Array.from(st.panel.querySelectorAll('button:not([disabled]):not([tabindex="-1"]), input:not([disabled])')).filter(function (x) { return !x.closest('[inert]'); });
    if (!f.length) return;
    var i = f.indexOf(doc.activeElement);
    if (i < 0 || (e.shiftKey ? i === 0 : i === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
  }
  function abrir() {
    if (st.panel) return;
    var p = doc.createElement('div'); st.antes = doc.activeElement; st.panel = p; st.ocupado = false;
    p.id = 'panel-config-chofer'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true'); p.tabIndex = -1; p.setAttribute('aria-label', 'Mi cuenta');
    p.innerHTML = '<div class="cta-hoja"></div>';
    p.addEventListener('click', clic); p.addEventListener('keydown', teclas);
    p.addEventListener('submit', function (e) { e.preventDefault(); enviarClave(); });
    p.addEventListener('change', function (e) { if (e.target.dataset.snd) { medirVolumen(); repicar(); } });
    p.addEventListener('input', function (e) {
      if (e.target.dataset.snd) return medirVolumen();
      if (e.target.name !== 'clave') return;
      $('#cta-error').textContent = ''; e.target.removeAttribute('aria-invalid');
      p.querySelectorAll('.cta-vista .cta-medida i').forEach(function (x, i) { x.classList.toggle('on', i < e.target.value.length); });
    });
    p.addEventListener('pointerdown', function (e) { var c = e.target.closest('.cta-credencial'); if (c) g.dedo = { x: e.clientX, y: e.clientY, lejos: false }; });
    p.addEventListener('pointermove', function (e) {
      if (!g.dedo) return; var dx = e.clientX - g.dedo.x, dy = e.clientY - g.dedo.y; if (Math.hypot(dx, dy) > 8) g.dedo.lejos = true;
      g.ty = Math.max(-24, Math.min(24, dx * .16)); g.tx = Math.max(-14, Math.min(14, -dy * .12)); mover();
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { p.addEventListener(t, function () { if (!g.dedo) return; g.arrastre = g.dedo.lejos; g.dedo = null; soltar(); }); });
    doc.body.appendChild(p); doc.body.classList.add('cta-abierta'); alto();
    if (root.visualViewport) { root.visualViewport.addEventListener('resize', alto); root.visualViewport.addEventListener('scroll', alto); }
    if (!quieto() && root.DeviceOrientationEvent && !root.DeviceOrientationEvent.requestPermission) root.addEventListener('deviceorientation', telefono);
    pintar('inicio', 0);
    if (!quieto()) {
      p.animate({ opacity: [0, 1] }, { duration: 180 });
      p.querySelectorAll('.cta-girar, .cta-licencia, .cta-fila').forEach(function (el, i) { el.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 160 + 45 * i, easing: SALIDA, fill: 'backwards' }); });
    }
  }
  function cerrar(despues) {
    var p = st.panel; if (!p || st.ocupado) return;
    st.panel = null; st.clave = ''; g.dedo = null; doc.body.classList.remove('cta-abierta');
    root.removeEventListener('deviceorientation', telefono);
    if (root.visualViewport) { root.visualViewport.removeEventListener('resize', alto); root.visualViewport.removeEventListener('scroll', alto); }
    if (st.antes && st.antes.isConnected) st.antes.focus({ preventScroll: true });
    if (typeof despues === 'function') { p.remove(); return despues(); }
    if (quieto()) return p.remove();
    p.inert = true;
    p.firstChild.animate({ transform: ['none', 'translateY(40px)'] }, { duration: 180, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    p.animate({ opacity: [1, 0] }, { duration: 180, fill: 'forwards' }).onfinish = function () { p.remove(); };
  }
  function clic(e) {
    if (e.target === st.panel) return atras();
    if (e.target.classList.contains('cta-hojita')) return cerrarSalida();
    var b = e.target.closest('button, .cta-credencial'); if (!b) return;
    if (b.hasAttribute('data-girar')) { var arrastre = g.arrastre && b.tagName !== 'BUTTON'; g.arrastre = false; if (!arrastre) girar(); }
    else if (b.hasAttribute('data-cerrar')) cerrar();
    else if (b.hasAttribute('data-atras')) atras();
    else if (b.dataset.ir) pintar(b.dataset.ir, b.dataset.ir === 'inicio' ? -1 : 1);
    else if (b.dataset.tema) elegirTema(b);
    else if (b.dataset.snd === 'probar') repicar();
    else if (b.hasAttribute('data-push-probar')) probarPush(b);
    else if (b.hasAttribute('data-push-activar')) root.AuxAvisosPush.revisar(); // abre su pantalla, que pide el permiso
    else if (b.hasAttribute('data-camion')) cerrar(function () { root._cambiarSesionChofer(); });
    else if (b.hasAttribute('data-salir')) pedirSalida();
    else if (b.hasAttribute('data-salir-no')) cerrarSalida();
    else if (b.hasAttribute('data-salir-si')) { b.disabled = true; b.textContent = 'Cerrando…'; Promise.resolve(root.logoutUsuario()).catch(function () { b.disabled = false; b.textContent = 'Cerrar sesión'; }); }
    else if (b.hasAttribute('data-ver')) {
      var i = b.parentNode.querySelector('input'), ver = i.type === 'password'; i.type = ver ? 'text' : 'password';
      b.setAttribute('aria-pressed', ver); b.setAttribute('aria-label', ver ? 'Ocultar la contraseña' : 'Mostrar la contraseña'); b.innerHTML = ico(ver ? 'eye-off' : 'eye'); i.focus();
    }
  }

  root.AuxCuentaChofer = Object.assign({ abrir: abrir, cerrar: cerrar, vista: function () { return st.panel ? st.vista : ''; } }, datos);
})(typeof window !== 'undefined' ? window : globalThis);
