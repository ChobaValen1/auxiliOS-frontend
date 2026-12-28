/* AuxiliOS · Pedidos entrantes · corre en «Asistencias» de 24siete.
   Esa lista no se actualiza sola: si nadie usa la página, se recarga cada minuto (como apretar F5) y, si está de fondo,
   se abre la solapa «Todas», donde se ven juntas las ofrecidas y las confirmadas. No toca nada más: ni cotiza, ni confirma. */
(function () {
  'use strict';
  const P = globalThis.AuxClaimsParser, C = globalThis.AuxPedidosComun, PORTAL = P.PORTAL, CADA = 30000, QUIETO = 60000, ENTRE = 60000;
  const PAGINA = /^\/asistencias\/prestador\/?$/, NOMBRE = { cotizar: /cotizar/i, confirmadas: /confirmadas/i, todas: /^\s*todas\s*$/i };
  let uso = 0, cargo = Date.now(), ultima = '';

  async function leer(porReloj) {
    const filas = P.leerLista(document);
    if (!filas) { if (document.querySelector('input[type=password]')) await C.sinSesion(PORTAL); return; }
    const todo = await chrome.storage.local.get(null), pref = `pedido:${PORTAL}:`;
    const guardados = Object.keys(todo).filter(k => k.startsWith(pref)).map(k => ({ n: k.slice(pref.length), fase: P.fase((todo[k].datos || {}).estado) }));
    // Los que se perdieron o anularon sólo interesan si ya los habíamos traído.
    await C.anotar(PORTAL, filas.filter(f => P.fase(f.datos.estado) !== 'cerrado' || guardados.some(g => g.n === f.numero)));
    // Cada solapa muestra una parte: lo que no le toca mostrar no se da por terminado.
    const donde = P.solapa(document), siguen = guardados.filter(g => g.fase === 'confirmado' || (g.fase === 'oferta' && donde !== 'cotizar')).map(g => g.n);
    const numeros = [...new Set(filas.map(f => f.numero).concat(siguen))], firma = numeros.join();
    if (porReloj || firma !== ultima) { ultima = firma; await C.leido(PORTAL, numeros); }
  }

  /* ── Mantener la lista al día ── */
  for (const t of ['pointerdown', 'keydown', 'wheel', 'pointermove']) window.addEventListener(t, () => { uso = Date.now(); }, { capture: true, passive: true });
  function refrescar() {
    if (!C.permitido() || !PAGINA.test(location.pathname) || Date.now() - uso < QUIETO || Date.now() - cargo < ENTRE || !P.solapa(document)) return;
    if (document.querySelector('.modal.show, [role=dialog], .dropdown-menu.show') || [...document.querySelectorAll('input,textarea')].some(i => i === document.activeElement)) return;
    cargo = Date.now();
    sessionStorage.setItem('auxilios-solapa', document.hidden ? 'todas' : P.solapa(document));
    location.reload();
  }
  function volverASolapa() {
    const quiero = sessionStorage.getItem('auxilios-solapa');
    if (!quiero || !P.solapa(document)) return;
    sessionStorage.removeItem('auxilios-solapa');
    if (P.solapa(document) === quiero || uso > cargo) return;
    const a = [...document.querySelectorAll('a.nav-link')].find(x => NOMBRE[quiero] && NOMBRE[quiero].test(x.textContent));
    if (a) a.click();
  }

  C.tarea(() => leer(true)); C.tarea(C.limpiar);
  let espera = 0;
  const ojo = new MutationObserver(() => { clearTimeout(espera); espera = setTimeout(() => { volverASolapa(); C.tarea(() => leer(false)); }, 500); });
  ojo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  const reloj = setInterval(() => { if (!C.viva()) { ojo.disconnect(); return clearInterval(reloj); } refrescar(); C.tarea(() => leer(true)); }, CADA);
})();
