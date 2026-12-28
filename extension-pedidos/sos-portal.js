/* AuxiliOS · Pedidos entrantes · corre en el portal de SOS que el operador ya tiene abierto.
   Cada minuto vuelve a pedir la lista (sin tocar la que se está viendo) y guarda los pedidos en el navegador.
   De los pedidos nuevos trae sola la hoja «Servicio Completo», con los cuidados que explica sos-completo.js. */
(function () {
  'use strict';
  const P = globalThis.AuxSosParser, C = globalThis.AuxPedidosComun, S = globalThis.AuxSosCompleto;
  const LISTA = '/Trafico.aspx', CADA = 60000, QUIETO = 15000, TOPE = 20000, POR_VEZ = 5, INTENTOS = 3;
  const esperar = ms => new Promise(r => setTimeout(r, ms));

  async function pedir(url, cuerpo) {
    const corte = new AbortController(), t = setTimeout(() => corte.abort(), 8000);
    try {
      const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: corte.signal, ...(cuerpo ? { method: 'POST', body: cuerpo, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } } : {}) });
      if (!r.ok) throw new Error('SOS ' + r.status);
      return new DOMParser().parseFromString(await r.text(), 'text/html');
    } finally { clearTimeout(t); }
  }

  async function leerPagina() {
    const d = P.leerCompleto(document) || P.leerDetalle(document);
    if (d) await C.anotar('SOS', [d]);
  }

  async function leerLista() {
    let filas = null;
    try { filas = P.leerGrilla(await pedir(LISTA)); } catch (e) { return; /* sin red: AuxiliOS avisa solo cuando la última lectura queda vieja */ }
    if (!filas) return C.sinSesion('SOS', true);
    await C.anotar('SOS', filas.map(f => P.pedidoDeFila(f, Date.now())));
    await C.leido('SOS', filas.map(f => f.numero));
    await completar(filas.map(f => f.numero));
  }

  /* ── Mientras se lee, ninguna pantalla de SOS recibe clics ── */
  let cortina = null, corte = 0;
  function tapar(si) {
    clearTimeout(corte);
    if (!si) { if (cortina) cortina.remove(); cortina = null; return; }
    if (!cortina) {
      cortina = document.createElement('div');
      cortina.id = 'auxilios-leyendo'; cortina.setAttribute('role', 'status');
      cortina.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:rgba(0,0,0,.55);cursor:wait';
      const t = document.createElement('div');
      t.textContent = 'AuxiliOS está leyendo los pedidos nuevos. Son unos segundos.';
      t.style.cssText = 'padding:14px 20px;border-radius:10px;background:#111;color:#fff;font:600 16px Arial,sans-serif';
      cortina.append(t); document.documentElement.append(cortina);
    }
    corte = setTimeout(() => tapar(false), TOPE); // nunca queda tapado
  }
  for (const tipo of ['pointerdown', 'mousedown', 'click', 'keydown', 'submit']) {
    window.addEventListener(tipo, e => {
      if (cortina) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      usar();
    }, true);
  }
  let avisado = 0;
  function usar() { if (C.viva() && C.permitido() && Date.now() - avisado > 1000) { avisado = Date.now(); chrome.storage.local.set({ 'sos:uso': avisado }).catch(() => {}); } }
  chrome.storage.onChanged.addListener(c => {
    if (c['sos:leyendo']) { tapar(c['sos:leyendo'].newValue > Date.now()); if (!c['sos:leyendo'].newValue) revisarCarga(); }
    if (c['sos:recargar']) recargar();
  });
  function recargar() { if (window.top === window && !P.leerCompleto(document)) location.assign(LISTA); }
  /* Una pantalla que cargó en medio de la lectura puede mostrar otro pedido que el seleccionado: se vuelve a pedir. */
  async function revisarCarga() {
    const g = await chrome.storage.local.get(['sos:leyendo', 'sos:ultimo']), u = g['sos:ultimo'], nav = performance.getEntriesByType('navigation')[0];
    if (g['sos:leyendo'] > Date.now()) return tapar(true);
    if (u && nav && performance.timeOrigin + nav.requestStart < u.cuando && performance.timeOrigin + nav.responseEnd > u.desde) recargar();
  }
  revisarCarga().catch(() => {});

  const quieto = async () => Date.now() - ((await chrome.storage.local.get('sos:uso'))['sos:uso'] || 0) > QUIETO;

  /* Una sola ventana a la vez, y sólo si nadie está usando SOS. «pedido»: lo está esperando el operador en AuxiliOS, no se demora. */
  async function completar(numeros, pedido) {
    if (!numeros.length) return;
    await navigator.locks.request('auxilios-sos-completo', { ifAvailable: !pedido }, async turno => {
      const libre = async () => pedido || await quieto();
      if (!turno || !await libre()) return;
      const g = await chrome.storage.local.get(numeros.map(n => 'pedido:SOS:' + n).concat('sos:intentos')), intentos = g['sos:intentos'] || {};
      const faltan = numeros.filter(n => !((g['pedido:SOS:' + n] || {}).datos || {}).completo && (pedido || (intentos[n] || 0) < INTENTOS)).slice(0, POR_VEZ);
      if (!faltan.length) return;
      const hoy = pedido ? { ...intentos } : Object.fromEntries(numeros.filter(n => intentos[n]).map(n => [n, intentos[n]]));
      for (const n of faltan) hoy[n] = (hoy[n] || 0) + 1;
      await chrome.storage.local.set({ 'sos:intentos': hoy, 'sos:leyendo': Date.now() + TOPE });
      let r = null; const desde = Date.now();
      try {
        await esperar(400); // que la cortina llegue a todas las pantallas
        if (!await libre()) { for (const n of faltan) hoy[n]--; await chrome.storage.local.set({ 'sos:intentos': hoy }); return; }
        r = await S.traer(faltan, { pedir, P });
        for (const d of r.leidos) await C.anotar('SOS', [d]);
      } finally {
        if (r && !r.restaurado) await chrome.storage.local.set({ 'sos:recargar': Date.now() });
        await chrome.storage.local.set({ 'sos:leyendo': 0, 'sos:ultimo': { desde, cuando: Date.now(), pedidos: faltan.length, motivo: r ? r.motivo : '' } });
      }
    });
  }

  C.tarea(leerPagina);
  /* La lista y las hojas las pide la ventana de Tráfico, no la que se abre con «Servicio Completo». */
  const principal = window.top === window && !P.leerCompleto(document);
  if (principal) { C.alPedir('SOS', n => completar([n], true)); C.tarea(leerLista); C.tarea(C.limpiar); }

  /* El portal cambia el detalle sin recargar la página. */
  let espera = 0;
  const ojo = new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(() => C.tarea(leerPagina), 500); });
  ojo.observe(document.body, { childList: true, subtree: true, characterData: true });
  const reloj = setInterval(() => { if (!C.viva()) { ojo.disconnect(); return clearInterval(reloj); } if (principal) C.tarea(leerLista); }, CADA);
})();
