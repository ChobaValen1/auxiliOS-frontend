/* AuxiliOS · Pedidos entrantes · corre en AsistManager. Mira el «Asignador» que el operador tiene abierto.
   La dirección sólo está en el detalle, así que selecciona cada pedido nuevo, lo lee y vuelve al que estaba (menos de un segundo).
   Lo hace si nadie está usando esa pantalla o si el operador tocó «Cargar» en AuxiliOS. No toca ningún botón del portal. */
(function () {
  'use strict';
  const P = globalThis.AuxAsistManagerParser, C = globalThis.AuxPedidosComun, PORTAL = 'CARDINAL', CADA = 30000, QUIETO = 8000, INTENTOS = 3;
  let ultima = '', uso = 0, leyendo = false;
  const intentos = {};
  /* Empresa de cada pedido, vista en su detalle: hace falta cuando la columna «Empresa» está oculta. */
  let empresas = null;
  async function saberEmpresas(nuevas) {
    if (!empresas) empresas = (await chrome.storage.local.get('cardinal:empresas'))['cardinal:empresas'] || {};
    const hay = Object.entries(nuevas || {}).filter(([n, e]) => empresas[n] !== e);
    if (hay.length) { empresas = Object.fromEntries(Object.entries({ ...empresas, ...Object.fromEntries(hay) }).slice(-200)); await chrome.storage.local.set({ 'cardinal:empresas': empresas }); }
  }

  async function leer(porReloj) {
    await saberEmpresas(P.empresaDetalle(document));
    if (P.sinEmpresa(document, empresas).length && Date.now() - uso > QUIETO) await completar([]);
    const filas = P.leerLista(document, empresas);
    if (!filas) {
      if (window.top === window && document.querySelector('input[type=password]')) await C.sinSesion(PORTAL);
      return;
    }
    const detalle = P.leerDetalle(document);
    await C.anotar(PORTAL, filas.concat(detalle || []));
    // Con el buscador escrito la tabla está incompleta: no sirve para saber cuáles ya no están.
    const filtrada = [...document.querySelectorAll('input')].some(i => /buscar/i.test(i.placeholder || '') && i.value.trim());
    const numeros = filas.map(f => f.numero), firma = numeros.join();
    if (!filtrada && !P.sinEmpresa(document, empresas).some(n => (intentos[n] || 0) < INTENTOS) && (porReloj || firma !== ultima)) { ultima = firma; await C.leido(PORTAL, numeros); }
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
    const deQuien = P.sinEmpresa(document, empresas).filter(n => (intentos[n] || 0) < INTENTOS);
    if (!numeros.length && !deQuien.length || ocupada()) return;
    const g = await chrome.storage.local.get(numeros.map(n => `pedido:${PORTAL}:${n}`));
    const faltan = deQuien.concat(numeros.filter(n => !((g[`pedido:${PORTAL}:${n}`] || {}).datos || {}).completo && (pedido || (intentos[n] || 0) < INTENTOS)));
    if (!faltan.length) return;
    const antes = P.seleccionado(document), leidos = [];
    leyendo = true;
    try {
      for (const n of faltan) { intentos[n] = (intentos[n] || 0) + 1; if (await seleccionar(n)) { await saberEmpresas(P.empresaDetalle(document)); leidos.push(P.leerDetalle(document)); } }
      if (antes && !await seleccionar(antes)) await seleccionar(antes);
    } finally { leyendo = false; }
    await C.anotar(PORTAL, leidos.filter(Boolean));
  }
  C.alPedir(PORTAL, async n => { await saberEmpresas(); if (P.leerLista(document, empresas)) await completar([n], true); });

  C.tarea(() => leer(true));
  if (window.top === window) C.tarea(C.limpiar);
  let espera = 0;
  const ojo = new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(() => C.tarea(() => leer(false)), 500); });
  ojo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  const reloj = setInterval(() => { if (!C.viva()) { ojo.disconnect(); return clearInterval(reloj); } C.tarea(() => leer(true)); }, CADA);
})();
