/* AuxiliOS · Pedidos entrantes · corre en Wayla. Sólo mira «Asistencias en curso» cuando el operador la tiene abierta:
   no pide nada al portal ni toca sus botones. */
(function () {
  'use strict';
  const P = globalThis.AuxWaylaParser, C = globalThis.AuxPedidosComun, PORTAL = P.PORTAL, CADA = 30000;
  let ultima = '';
  async function leer(porReloj) {
    const filas = P.leerLista(document);
    if (!filas) { if (document.querySelector('input[type=password]')) await C.sinSesion(PORTAL); return; }
    await C.anotar(PORTAL, filas);
    const filtrada = [...document.querySelectorAll('input')].some(i => /direcci|tel[eé]fono/i.test(i.placeholder || '') && i.value.trim());
    const numeros = filas.map(f => f.numero), firma = numeros.join();
    if (!filtrada && (porReloj || firma !== ultima)) { ultima = firma; await C.leido(PORTAL, numeros); }
  }
  C.tarea(() => leer(true)); C.tarea(C.limpiar);
  let espera = 0;
  const ojo = new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(() => C.tarea(() => leer(false)), 500); });
  ojo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  const reloj = setInterval(() => { if (!C.viva()) { ojo.disconnect(); return clearInterval(reloj); } C.tarea(() => leer(true)); }, CADA);
})();
