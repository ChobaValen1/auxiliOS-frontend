/* AuxiliOS · Pedidos entrantes · corre en AsistManager. Mira el «Asignador» que el operador tiene abierto.
   La dirección sólo está en el detalle, así que selecciona cada pedido nuevo, lo lee y vuelve al que estaba (menos de un segundo).
   Lo hace si nadie está usando esa pantalla o si el operador tocó «Cargar» en AuxiliOS. No toca ningún botón del portal. */
(function () {
  'use strict';
  const P = globalThis.AuxAsistManagerParser, C = globalThis.AuxPedidosComun, PORTAL = 'CARDINAL', CADA = 30000, QUIETO = 8000, INTENTOS = 3;
  let ultima = '', uso = 0, leyendo = false;
  const intentos = {};

  async function leer(porReloj) {
    const filas = P.leerLista(document);
    if (!filas) {
      if (window.top === window && document.querySelector('input[type=password]')) await C.sinSesion(PORTAL);
      return;
    }
    const detalle = P.leerDetalle(document);
    await C.anotar(PORTAL, filas.concat(detalle || []));
    // Con el buscador escrito la tabla está incompleta: no sirve para saber cuáles ya no están.
    const filtrada = [...document.querySelectorAll('input')].some(i => /buscar/i.test(i.placeholder || '') && i.value.trim());
    const numeros = filas.map(f => f.numero), firma = numeros.join();
    if (!filtrada && (porReloj || firma !== ultima)) { ultima = firma; await C.leido(PORTAL, numeros); }
    if (Date.now() - uso > QUIETO) await completar(numeros);
  }

  /* Mientras cambia la selección no pasa ningún clic: los botones del portal actúan sobre el pedido seleccionado. */
  for (const t of ['pointerdown', 'mousedown', 'click', 'keydown']) window.addEventListener(t, e => { if (!e.isTrusted) return; uso = Date.now(); if (leyendo) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  const ocupada = () => { const a = document.activeElement; return !!document.querySelector('[role=dialog], dialog[open]') || (!!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !/buscar/i.test(a.placeholder || '')); };
  function seleccionar(codigo) {
    const celda = P.celdaPedido(document, codigo), listo = () => P.seleccionado(document).replace(/^\D+/, '') === codigo.replace(/^\D+/, '');
    if (!celda) return Promise.resolve(false);
    return new Promise(res => {
      const fin = v => { ojo.disconnect(); clearTimeout(corte); res(v); };
      const ojo = new MutationObserver(() => { if (listo()) fin(true); }), corte = setTimeout(() => fin(listo()), 2500);
      ojo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      celda.click();
      if (listo()) fin(true);
    });
  }
  async function completar(numeros, pedido) {
    if (!numeros.length || ocupada()) return;
    const g = await chrome.storage.local.get(numeros.map(n => `pedido:${PORTAL}:${n}`));
    const faltan = numeros.filter(n => !((g[`pedido:${PORTAL}:${n}`] || {}).datos || {}).completo && (pedido || (intentos[n] || 0) < INTENTOS));
    if (!faltan.length) return;
    const antes = P.seleccionado(document), leidos = [];
    leyendo = true;
    try {
      for (const n of faltan) { intentos[n] = (intentos[n] || 0) + 1; if (await seleccionar(n)) leidos.push(P.leerDetalle(document)); }
      if (antes && !await seleccionar(antes)) await seleccionar(antes);
    } finally { leyendo = false; }
    await C.anotar(PORTAL, leidos.filter(Boolean));
  }
  C.alPedir(PORTAL, async n => { if (P.leerLista(document)) await completar([n], true); });

  C.tarea(() => leer(true));
  if (window.top === window) C.tarea(C.limpiar);
  let espera = 0;
  const ojo = new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(() => C.tarea(() => leer(false)), 500); });
  ojo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  const reloj = setInterval(() => { if (!C.viva()) { ojo.disconnect(); return clearInterval(reloj); } C.tarea(() => leer(true)); }, CADA);
})();
