/* AuxiliOS · Movimiento de la carga de combustible. Es todo visual: los datos y los pasos cambian al
   instante (carga-campos-v1.js) y esto se dibuja encima sin frenar nada. Con movimiento reducido
   se ve directamente el final. */
(function (root) {
  'use strict';
  var doc = root.document, SALIDA = 'cubic-bezier(.16,1,.3,1)', ENTRA = 'cubic-bezier(.4,0,1,1)', REBOTE = 'cubic-bezier(.34,1.45,.64,1)';
  var $ = function (id) { return doc.getElementById(id); };
  var quieto = function () { return !root.matchMedia || root.matchMedia('(prefers-reduced-motion: reduce)').matches; };
  function vibrar(p) { try { if (root.navigator.vibrate) root.navigator.vibrate(p); } catch (e) { /* no todos vibran */ } }
  function crear(clase, texto, padre) { var e = doc.createElement('div'); e.className = clase; if (texto) e.textContent = texto; if (padre) padre.appendChild(e); return e; }
  function ubicar(e, r) { e.style.left = r.left + 'px'; e.style.top = r.top + 'px'; e.style.width = r.width + 'px'; e.style.height = r.height + 'px'; }
  function limpiar() { doc.querySelectorAll('.cm-capa').forEach(function (e) { e.remove(); }); }

  /* Se llama antes de cambiar de paso: guarda cómo se veía lo que se va. */
  function foto(antes) {
    var modal = $('modal-combustible');
    if (quieto() || !modal || !modal.classList.contains('open')) return null;
    if (antes === 'leyendo') {
      var marco = $('cb-scan-btn').firstElementChild;
      return { antes: antes, marco: marco.getBoundingClientRect(), imagen: marco.style.backgroundImage };
    }
    if (antes.indexOf('cb-') !== 0) return null;
    var partes = [modal.querySelector('.cc-pregunta')], valor = $(antes) && $(antes).closest('.fuel-valor');
    if (valor && antes !== 'cb-fecha') partes.push(valor);
    return { antes: antes, partes: partes.map(function (el) {
      var r = el.getBoundingClientRect(), copia = el.cloneNode(true), originales = el.querySelectorAll('input');
      copia.querySelectorAll('input').forEach(function (i, k) { var t = doc.createElement('span'), s = root.getComputedStyle(originales[k]); t.textContent = originales[k].value; t.style.cssText = 'font:' + s.font + ';letter-spacing:' + s.letterSpacing + ';color:' + s.color + ';line-height:' + s.height; i.replaceWith(t); });
      if (originales.length) copia.style.cssText = 'display:flex;justify-content:flex-start;align-items:baseline;gap:10px;opacity:1';
      var unidad = el.querySelector('i'), otra = copia.querySelector('i'); if (unidad) otra.style.fontSize = root.getComputedStyle(unidad).fontSize;
      copia.removeAttribute('id'); copia.querySelectorAll('[id]').forEach(function (x) { x.removeAttribute('id'); });
      return { el: copia, r: r };
    }) };
  }

  /* Entra el paso nuevo y se va el anterior. Devuelve cuánto tarda en quedar listo para escribir. */
  function paso(previa, nuevo, sentido) {
    if (quieto()) return 0;
    limpiar();
    var modal = $('modal-combustible'), espera = 0;
    if (previa && previa.marco) espera = lectura(previa, nuevo);
    else if (previa) {
      var capa = crear('cm-capa', '', modal.querySelector('.modal-box'));
      previa.partes.forEach(function (p, i) {
        capa.appendChild(p.el); ubicar(p.el, p.r);
        p.el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + -36 * sentido + 'px)' }], { duration: 170, delay: i * 20, easing: ENTRA, fill: 'both' });
      });
      setTimeout(function () { capa.remove(); }, 240);
      espera = 110;
      vibrar(8);
    }
    var fin = nuevo === 'resumen';
    var lista = fin ? '.fuel-total, #cb-scan-btn, .fuel-ficha, .fuel-ficha .fuel-field, .fuel-pay button, .modal-footer'
      : nuevo === 'escanear' || nuevo === 'leyendo' ? '.cc-pregunta h2, .cc-pregunta p' : '.cc-pregunta h2, .cc-pregunta p, .fuel-ficha, .fuel-total, .fuel-pay button, #cb-app-select, .fuel-status';
    if (previa && previa.marco && !fin) lista += ', .cc-avance, .modal-footer'; // que no asomen detrás de la foto
    var orden = 0;
    modal.querySelectorAll(lista).forEach(function (el) {
      if (!el.offsetParent) return;
      el.animate([{ opacity: 0, transform: fin ? 'translateY(26px)' : 'translateX(' + 44 * sentido + 'px)' }, { opacity: 1, transform: 'none' }],
        { duration: 520, delay: espera + 42 * orden++, easing: SALIDA, fill: 'backwards' });
    });
    if (fin) { cifras($('cb-total'), '', espera + 90); brillo(espera + 620); }
    return espera;
  }

  /* La foto muestra lo que se leyó y se achica hasta su lugar. */
  function lectura(previa, nuevo) {
    var leidos = root._fuelLectura ? root._fuelLeidos || {} : {}, r = previa.marco;
    var datos = [['cb-litros', '', ' L'], ['cb-precio', '$', ' por litro'], ['cb-km', '', ' km'], ['cb-estacion', '', '']]
      .filter(function (d) { return leidos[d[0]]; }).map(function (d) { return d[1] + leidos[d[0]] + d[2]; });
    var capa = crear('cm-capa', '', $('modal-combustible').querySelector('.modal-box')), marco = crear('cm-foto', '', capa);
    ubicar(marco, r); marco.style.backgroundImage = previa.imagen;
    var titulo = datos.length ? crear('cm-titulo', 'Listo, esto leímos', capa) : null;
    if (titulo) { titulo.style.left = r.left + 'px'; titulo.style.top = Math.max(60, r.top - 86) + 'px'; titulo.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: SALIDA }); }
    var fichas = crear('cm-fichas', '', marco);
    datos.forEach(function (t, i) {
      crear('cm-ficha', t, fichas).animate([{ opacity: 0, transform: 'translateY(22px) scale(.86)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 90 + i * 130, easing: REBOTE, fill: 'backwards' });
    });
    if (datos.length) vibrar(15);
    var pausa = datos.length ? 760 + datos.length * 130 : 120;
    var destino = nuevo === 'resumen' ? $('cb-scan-btn').firstElementChild.getBoundingClientRect() : { left: r.left + r.width / 2 - 20, top: r.top - 60, width: 40, height: 40 };
    var caja = function (b, radio) { return { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px', borderRadius: radio }; };
    if (titulo) titulo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: pausa, fill: 'forwards' });
    fichas.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: pausa, fill: 'forwards' });
    marco.animate([caja(r, '28px'), Object.assign(caja(destino, '20px'), { opacity: nuevo === 'resumen' ? 1 : 0 })], { duration: 480, delay: pausa, easing: SALIDA, fill: 'forwards' });
    setTimeout(function () { capa.remove(); }, pausa + 500);
    return pausa + 160;
  }

  /* Las cifras que cambian suben a su lugar una detrás de otra. El texto del total no se toca. */
  function cifras(el, antes, demora) {
    if (quieto() || !el || !el.offsetParent) return;
    var ahora = el.textContent, orden = 0;
    if (ahora === antes) return;
    clearTimeout(el._cifras);
    var envolver = function (nodo, desde) {
      Array.from(nodo.childNodes).forEach(function (n) {
        if (n.nodeType !== 3) { desde = envolver(n, desde); return; }
        var trozo = doc.createDocumentFragment();
        Array.from(n.textContent).forEach(function (c) {
          var s = doc.createElement('b'); s.className = 'cm-cifra'; s.textContent = c; trozo.appendChild(s);
          if (antes.charAt(antes.length - (ahora.length - desde)) !== c) s.animate([{ opacity: 0, transform: 'translateY(.55em)', filter: 'blur(5px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 460, delay: (demora || 0) + 34 * orden++, easing: SALIDA, fill: 'backwards' });
          desde++;
        });
        n.replaceWith(trozo);
      });
      return desde;
    };
    envolver(el, 0);
    el._cifras = setTimeout(function () { // vuelve a ser texto común
      el.querySelectorAll('.cm-cifra').forEach(function (s) { s.replaceWith(s.textContent); }); el.normalize();
    }, (demora || 0) + 500 + 34 * orden);
  }
  function brillo(demora) {
    var b = $('btn-guardar-combustible'), luz = crear('cm-brillo', '', b);
    luz.animate([{ transform: 'translateX(-120%)' }, { transform: 'translateX(320%)' }], { duration: 900, delay: demora, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' });
    setTimeout(function () { luz.remove(); }, demora + 950);
  }
  function error(id) {
    vibrar([20, 45, 20]);
    var campo = $(id), el = campo ? campo.closest('.fuel-valor') : $('modal-combustible').querySelector('.fuel-pay');
    if (quieto() || !el) return;
    el.animate([0, -9, 8, -6, 4, -2, 0].map(function (x) { return { transform: 'translateX(' + x + 'px)' }; }), { duration: 380, easing: 'ease-out' });
  }

  /* Cierre: el ticket con la carga sube, se sella y se va. Reemplaza al aviso común de «guardado». */
  function exito(titulo, detalle, tipo, ms) {
    var dura = Math.max(2300, ms || 0), viejo = $('cm-exito'); if (viejo) viejo.remove();
    var capa = doc.createElement('div'); capa.id = 'cm-exito'; capa.setAttribute('role', 'status'); capa.setAttribute('aria-live', 'assertive');
    var escena = crear('cm-escena', '', capa); escena.setAttribute('aria-hidden', 'true');
    var papel = crear('cm-papel', '', escena);
    crear('cm-dominio', $('cb-camion-info').textContent.replace(/^✓ /, '').split(' · ')[0], papel);
    crear('cm-linea', (($('cb-litros') || {}).value || '') + ' L', papel); crear('cm-corte', '', papel);
    crear('cm-monto', $('cb-total').textContent, papel);
    var sello = crear('cm-sello', '', escena);
    sello.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path pathLength="1" d="m6.5 12.5 3.7 3.7 7.3-8"/></svg>';
    var h = crear('cm-hecho', titulo, capa), p = crear('cm-detalle', detalle, capa);
    doc.body.appendChild(capa);
    var cerrar = function () {
      if (capa._cerrando) return; capa._cerrando = true;
      if (quieto()) { capa.remove(); return; }
      papel.animate([{ transform: 'rotate(-3deg)' }, { transform: 'translateY(-90vh) rotate(5deg)' }], { duration: 460, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
      sello.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.6)' }], { duration: 160, fill: 'forwards' });
      capa.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 260, fill: 'forwards' });
      setTimeout(function () { capa.remove(); }, 540);
    };
    capa.addEventListener('click', cerrar); setTimeout(cerrar, dura);
    vibrar([14, 70, 28]);
    if (quieto()) return;
    var modal = $('modal-combustible'); modal.classList.add('cm-cerrando'); // el formulario se cierra ya, pero se ve hasta quedar tapado
    setTimeout(function () { modal.classList.remove('cm-cerrando'); }, 640);
    capa.animate([{ clipPath: 'circle(0% at 50% 94%)' }, { clipPath: 'circle(150% at 50% 94%)' }], { duration: 620, easing: 'cubic-bezier(.3,0,.1,1)' });
    papel.animate([{ transform: 'translateY(70vh) rotate(9deg)' }, { transform: 'rotate(-3deg)' }], { duration: 760, delay: 140, easing: SALIDA, fill: 'backwards' });
    sello.animate([{ opacity: 0, transform: 'scale(2.1) rotate(-22deg)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 800, easing: REBOTE, fill: 'backwards' });
    sello.querySelector('path').animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 300, delay: 980, easing: 'ease-out', fill: 'backwards' });
    [h, p].forEach(function (e, i) { e.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 900 + i * 70, easing: SALIDA, fill: 'backwards' }); });
  }

  root.AuxCargaMovimiento = { foto: foto, paso: paso, cifras: cifras, error: error, exito: exito, limpiar: limpiar };
})(window);
