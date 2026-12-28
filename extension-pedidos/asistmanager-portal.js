/* AuxiliOS · Pedidos entrantes · corre en AsistManager. Sólo mira el «Asignador» que el operador tiene abierto:
   no pide nada al portal, no selecciona pedidos ni toca sus botones. */
(function () {
  'use strict';
  const P = globalThis.AuxAsistManagerParser, C = globalThis.AuxPedidosComun, PORTAL = 'CARDINAL', CADA = 30000;
  let ultima = '';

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
  }

  C.tarea(() => leer(true));
  if (window.top === window) C.tarea(C.limpiar);
  let espera = 0;
  const ojo = new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(() => C.tarea(() => leer(false)), 500); });
  ojo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  const reloj = setInterval(() => { if (!C.viva()) { ojo.disconnect(); return clearInterval(reloj); } C.tarea(() => leer(true)); }, CADA);
})();
