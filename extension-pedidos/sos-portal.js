/* AuxiliOS · Pedidos entrantes · corre en el portal de SOS que el operador ya tiene abierto.
   Cada minuto vuelve a pedir la lista (la misma página, sin tocar la que se está viendo) y guarda los
   pedidos en el navegador. El detalle se toma cuando el operador abre el servicio: pedirlo por atrás
   cambiaría el servicio seleccionado y podría hacer que se asigne un móvil al pedido equivocado. */
(function () {
  'use strict';
  const P = globalThis.AuxSosParser, LISTA = '/Trafico.aspx', CADA = 60000, DIAS = 3;
  const guardar = o => chrome.storage.local.set(o);

  async function anotar(pedidos) {
    if (!pedidos.length) return;
    const claves = pedidos.map(p => 'pedido:SOS:' + p.numero), previos = await chrome.storage.local.get(claves), cambios = {};
    for (const p of pedidos) {
      const k = 'pedido:SOS:' + p.numero, antes = previos[k];
      const datos = P.unir(antes && antes.datos, p.datos), derivado = p.derivado || (antes && antes.derivado) || null;
      if (antes && antes.derivado === derivado && JSON.stringify(antes.datos) === JSON.stringify(datos)) continue;
      cambios[k] = { portal: 'SOS', numero: p.numero, derivado, datos, visto: (antes && antes.visto) || Date.now() };
    }
    if (Object.keys(cambios).length) await guardar(cambios);
  }

  function deGrilla(filas) {
    return filas.map(f => ({ numero: f.numero, derivado: P.derivadoISO(f.numero, f.derivado), datos: { diagnostico: f.diagnostico, zona: f.zona, prioridad: f.prioridad, programado: f.programado } }));
  }

  async function leerPagina() {
    const d = P.leerCompleto(document) || P.leerDetalle(document);
    if (d) await anotar([d]);
  }

  async function leerLista() {
    let filas = null;
    try {
      const r = await fetch(LISTA, { credentials: 'same-origin', cache: 'no-store' });
      if (r.ok) filas = P.leerGrilla(new DOMParser().parseFromString(await r.text(), 'text/html'));
    } catch (e) { return; /* sin red: la bandeja avisa sola cuando la última lectura queda vieja */ }
    if (!filas) { const { 'portal:SOS': antes } = await chrome.storage.local.get('portal:SOS'); return guardar({ 'portal:SOS': { ...(antes || {}), sesion: false, intento: Date.now() } }); }
    await anotar(deGrilla(filas));
    await guardar({ 'portal:SOS': { sesion: true, leido: Date.now(), intento: Date.now(), numeros: filas.map(f => f.numero) } });
  }

  async function limpiar() {
    const todo = await chrome.storage.local.get(null), limite = Date.now() - DIAS * 864e5;
    const viejos = Object.keys(todo).filter(k => k.startsWith('pedido:') && todo[k].visto < limite);
    if (viejos.length) await chrome.storage.local.remove(viejos.concat(viejos.map(k => 'enviado:' + k)));
  }

  /* Si se recarga o actualiza la extensión, esta copia queda huérfana: se apaga en silencio. */
  const viva = () => !!(chrome.runtime && chrome.runtime.id);
  /* De a una: la lista y el detalle escriben el mismo pedido y no tienen que pisarse. */
  let cola = Promise.resolve();
  const tarea = fn => { cola = cola.then(() => viva() ? fn() : null).catch(() => {}); };
  tarea(leerPagina);
  /* «Servicio Completo» se abre aparte: ahí sólo se lee lo que muestra. La lista la pide una sola ventana. */
  const principal = window.top === window && !P.leerCompleto(document);
  if (principal) { tarea(leerLista); tarea(limpiar); }

  /* El portal cambia el detalle sin recargar la página. */
  let espera = 0;
  const ojo = new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(() => tarea(leerPagina), 500); });
  ojo.observe(document.body, { childList: true, subtree: true, characterData: true });
  const reloj = setInterval(() => { if (!viva()) { ojo.disconnect(); return clearInterval(reloj); } if (principal) tarea(leerLista); }, CADA);
})();
