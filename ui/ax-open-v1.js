/* AuxiliOS · Abrir y cerrar desde donde se tocó (opción A, 2026-12-08).
   Un diálogo o panel crece desde la fila, tarjeta o botón que lo abrió y, al cerrar, vuelve ahí.
   Se recorta con clip-path (el contenido no se estira) y usa la misma curva en toda la app:
   abrir con resorte de 0,5 s (rebote 0,12), cerrar en 0,24 s, fondo en 0,2 s, contenido escalonado cada 40 ms.
   Con «reducir movimiento» todo es instantáneo. Sin dependencias: Web Animations del navegador.
   El elemento que lleva data-ax-open queda fuera de la animación genérica de ui/motion. */
(function (g) {
  'use strict';
  var OPEN = 500, CLOSE = 240, FADE = 200, STEP = 40;
  var EASE_CLOSE = 'cubic-bezier(.4,0,.6,1)', EASE_OUT = 'cubic-bezier(.16,1,.3,1)';

  /* Resorte amortiguado muestreado como easing linear(): rebote 0,12 = amortiguación 0,88. */
  function springEasing(bounce, ms) {
    var z = 1 - bounce, T = ms / 1000, w = 6.9 / (z * T), wd = w * Math.sqrt(1 - z * z), pts = [];
    for (var i = 0; i <= 40; i++) {
      var t = T * i / 40, x = 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
      pts.push(i === 40 ? 1 : Math.round(x * 10000) / 10000);
    }
    return 'linear(' + pts.join(', ') + ')';
  }
  var SPRING = springEasing(0.12, OPEN);
  try { if (!(g.CSS && CSS.supports && CSS.supports('transition-timing-function', SPRING))) SPRING = 'cubic-bezier(.22,1.1,.36,1)'; } catch (e) { SPRING = 'cubic-bezier(.22,1.1,.36,1)'; }

  function reduced() { return !!(g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function can(el) { return !!(el && el.animate && el.isConnected) && !reduced(); }

  /* Lo último que tocó la persona: así quien abre no tiene que pasar el origen a mano. */
  var last = null;
  function remember(el) { if (el && el.nodeType === 1) last = { el: el, t: Date.now() }; }
  if (g.document) {
    document.addEventListener('pointerdown', function (e) { remember(e.target); }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') remember(document.activeElement); }, true);
  }
  var ORIGIN = 'tr, .mfl-gc, [data-ax-origin], button, [role="button"], a';
  function origin(selector) {
    if (!last || Date.now() - last.t > 2000 || !last.el.isConnected) return null;
    return last.el.closest(selector || ORIGIN);
  }

  function visible(el) {
    if (!el || !el.isConnected || !el.getClientRects().length) return false;
    var r = el.getBoundingClientRect(), H = g.innerHeight || document.documentElement.clientHeight, W = g.innerWidth || document.documentElement.clientWidth;
    return r.width > 0 && r.height > 0 && r.bottom > 4 && r.top < H - 4 && r.right > 4 && r.left < W - 4;
  }
  function radius(el) { var r = getComputedStyle(el).borderTopLeftRadius; return r && r !== '0px' ? r : '0px'; }
  function inset(a, b, round) {
    return 'inset(' + (a.top - b.top) + 'px ' + (b.right - a.right) + 'px ' + (b.bottom - a.bottom) + 'px ' + (a.left - b.left) + 'px round ' + round + ')';
  }
  function kids(panel, sel) { return sel ? Array.prototype.slice.call(panel.querySelectorAll(sel)) : []; }
  function done(a) { return a ? new Promise(function (ok) { a.onfinish = a.oncancel = function () { ok(); }; }) : Promise.resolve(); }

  var running = new WeakMap(), pending = new WeakMap();
  function stop(el) { if (pending.has(el)) { pending.delete(el); el.style.clipPath = ''; } var list = running.get(el); if (list) list.forEach(function (a) { try { a.cancel(); } catch (e) {} }); running.delete(el); }
  function track(el, a) { var l = running.get(el) || []; l.push(a); running.set(el, l); return a; }

  /* Abre panel desde from. opts: backdrop (se funde), stagger (selector de bloques que entran escalonados). */
  function expand(panel, from, opts) {
    opts = opts || {};
    if (opts.backdrop) opts.backdrop.setAttribute('data-ax-open', '');
    panel.setAttribute('data-ax-open', '');
    stop(panel); if (opts.backdrop) stop(opts.backdrop);
    if (!can(panel)) return Promise.resolve();
    if (opts.backdrop && opts.backdrop.animate) track(opts.backdrop, opts.backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease-out' }));
    kids(panel, opts.stagger).forEach(function (c, i) {
      track(panel, c.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 280, delay: 120 + i * STEP, easing: EASE_OUT, fill: 'backwards' }));
    });
    var b = panel.getBoundingClientRect();
    if (!from || !visible(from) || !b.width || !b.height) {
      return done(track(panel, panel.animate([{ opacity: 0, transform: 'translateY(16px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: OPEN, easing: SPRING })));
    }
    /* El contenido puede terminar de armarse un instante después (la ficha de Mantenimiento es React):
       queda recortado sobre el origen y arranca cuando el tamaño del panel deja de cambiar (máx. 700 ms). */
    var end = radius(panel), t0 = Date.now(), prev = '', same = 0, token = {};
    panel.style.clipPath = inset(from.getBoundingClientRect(), b, '10px');
    pending.set(panel, token);
    return new Promise(function (ok) {
      (function wait() {
        if (pending.get(panel) !== token) return ok();
        var r = panel.getBoundingClientRect(), key = [r.left, r.top, r.width, r.height].map(Math.round).join(',');
        same = key === prev ? same + 1 : 0; prev = key;
        if (same < 2 && Date.now() - t0 < 700) { panel.style.clipPath = inset(from.getBoundingClientRect(), r, '10px'); return requestAnimationFrame(wait); }
        pending.delete(panel);
        var a = from.isConnected ? from.getBoundingClientRect() : r;
        var anim = track(panel, panel.animate([{ clipPath: inset(a, r, '10px') }, { clipPath: 'inset(0px 0px 0px 0px round ' + end + ')' }], { duration: OPEN, easing: SPRING }));
        panel.style.clipPath = '';
        done(anim).then(ok);
      })();
    });
  }

  /* Cierra panel hacia to (si sigue a la vista) o lo achica y funde. Resuelve cuando termina: ahí se oculta. */
  function collapse(panel, to, opts) {
    opts = opts || {};
    stop(panel); if (opts.backdrop) stop(opts.backdrop);
    if (!can(panel)) return Promise.resolve();
    var list = [];
    if (opts.backdrop && opts.backdrop.animate) list.push(track(opts.backdrop, opts.backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CLOSE, easing: EASE_CLOSE, fill: 'forwards' })));
    var b = panel.getBoundingClientRect(), main;
    if (to && visible(to) && b.width && b.height) {
      kids(panel, opts.stagger).forEach(function (c) { track(panel, c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' })); });
      main = panel.animate([{ clipPath: 'inset(0px 0px 0px 0px round ' + radius(panel) + ')' }, { clipPath: inset(to.getBoundingClientRect(), b, '10px') }], { duration: CLOSE, easing: EASE_CLOSE, fill: 'forwards' });
    } else {
      main = panel.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: CLOSE, easing: EASE_CLOSE, fill: 'forwards' });
    }
    list.push(track(panel, main));
    return Promise.all(list.map(done));
  }
  /* Después de ocultar: saca los rellenos de la animación de cierre para que la próxima apertura arranque limpia. */
  function reset(panel, backdrop) { stop(panel); if (backdrop) stop(backdrop); }

  /* Para pantallas que se vacían al cerrar (el espacio de trabajo de Servicios): una copia muda del panel hace
     la animación encima mientras el original ya se ocultó, así no cambia nada del cierre real. */
  function ghost(panel, to, backdrop) {
    if (!can(panel)) return Promise.resolve();
    var b = panel.getBoundingClientRect();
    if (!b.width || !b.height) return Promise.resolve();
    var veil = document.createElement('div'), copy = panel.cloneNode(true), bg = backdrop ? getComputedStyle(backdrop).backgroundColor : 'rgba(0,0,0,.6)';
    copy.removeAttribute('id'); Array.prototype.forEach.call(copy.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
    copy.setAttribute('aria-hidden', 'true'); copy.inert = true;
    veil.className = 'ax-open-ghost'; veil.setAttribute('aria-hidden', 'true');
    veil.style.cssText = 'position:fixed;inset:0;z-index:9000;pointer-events:none;background:' + bg;
    copy.style.cssText += ';position:fixed;margin:0;left:' + b.left + 'px;top:' + b.top + 'px;width:' + b.width + 'px;height:' + b.height + 'px;max-width:none;max-height:none;overflow:hidden';
    veil.appendChild(copy); document.body.appendChild(veil);
    return collapse(copy, to, { backdrop: veil, stagger: ':scope > *' }).then(function () { veil.remove(); });
  }

  g.AxOpen = { expand: expand, collapse: collapse, ghost: ghost, reset: reset, origin: origin, remember: remember, reduced: reduced, visible: visible,
    SPRING: SPRING, EASE_CLOSE: EASE_CLOSE, EASE_OUT: EASE_OUT, OPEN: OPEN, CLOSE: CLOSE, FADE: FADE, STEP: STEP };
})(window);
