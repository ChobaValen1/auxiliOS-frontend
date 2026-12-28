/* AuxiliOS · Pedidos entrantes · corre en el portal de SOS que el operador ya tiene abierto.
   Cada minuto vuelve a pedir la lista (la misma página, sin tocar la que se está viendo) y guarda los
   pedidos en el navegador. El detalle se toma cuando el operador abre el servicio: pedirlo por atrás
   cambiaría el servicio seleccionado y podría hacer que se asigne un móvil al pedido equivocado. */
(function () {
  'use strict';
  const P = globalThis.AuxSosParser, C = globalThis.AuxPedidosComun, LISTA = '/Trafico.aspx', CADA = 60000;

  const deGrilla = filas => filas.map(f => ({ numero: f.numero, derivado: P.derivadoISO(f.numero, f.derivado), datos: { diagnostico: f.diagnostico, zona: f.zona, prioridad: f.prioridad, programado: f.programado } }));

  async function leerPagina() {
    const d = P.leerCompleto(document) || P.leerDetalle(document);
    if (d) await C.anotar('SOS', [d]);
  }

  async function leerLista() {
    let filas = null;
    try {
      const r = await fetch(LISTA, { credentials: 'same-origin', cache: 'no-store' });
      if (r.ok) filas = P.leerGrilla(new DOMParser().parseFromString(await r.text(), 'text/html'));
    } catch (e) { return; /* sin red: AuxiliOS avisa solo cuando la última lectura queda vieja */ }
    if (!filas) return C.sinSesion('SOS', true);
    await C.anotar('SOS', deGrilla(filas));
    await C.leido('SOS', filas.map(f => f.numero));
  }

  C.tarea(leerPagina);
  /* «Servicio Completo» se abre aparte: ahí sólo se lee lo que muestra. La lista la pide una sola ventana. */
  const principal = window.top === window && !P.leerCompleto(document);
  if (principal) { C.tarea(leerLista); C.tarea(C.limpiar); }

  /* El portal cambia el detalle sin recargar la página. */
  let espera = 0;
  const ojo = new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(() => C.tarea(leerPagina), 500); });
  ojo.observe(document.body, { childList: true, subtree: true, characterData: true });
  const reloj = setInterval(() => { if (!C.viva()) { ojo.disconnect(); return clearInterval(reloj); } if (principal) C.tarea(leerLista); }, CADA);
})();
