/* AuxiliOS · Pedidos entrantes · corre en Nexus, el portal de IKE. Trabaja sólo con «Servicios viales» abierta.
   Esa lista no se actualiza sola: si nadie usa la pestaña, sale a «Servicios auxiliares» y vuelve, y abre cada pedido en curso para leerlo.
   Sólo toca el menú, la fila del pedido, sus comentarios, su formulario (de lectura) y cómo cerrarlos. Nada que cambie el pedido. */
(function () {
  'use strict';
  const P = globalThis.AuxIkeParser, C = globalThis.AuxPedidosComun, PORTAL = P.PORTAL, CADA = 30000, QUIETO = 20000, ENTRE = 55000, INTENTOS = 3;
  let ultima = '', uso = 0, leyendo = false, cortar = false, vuelta = 0;
  const intentos = {};

  for (const t of ['pointerdown', 'mousedown', 'click', 'dblclick', 'keydown', 'wheel', 'pointermove']) window.addEventListener(t, e => {
    if (!e.isTrusted) return;
    uso = Date.now();
    if (!leyendo || /wheel|move/.test(t)) return;
    // Si la persona hace algo, se deja de leer. Sólo se frena lo que caería sobre la pantalla que estamos cambiando;
    // una ventana del portal, como la de la subasta, responde siempre.
    cortar = true;
    if (!ventana() && e.target.closest && e.target.closest('table, a[href], .ServiceDetail__box, .FullPagePanel__header, .ServiceFormModal')) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, { capture: true, passive: false });

  /* Espera mirando los cambios de la pantalla: con la pestaña de fondo, Chrome frena los relojes. */
  function hasta(listo, tope) {
    if (listo()) return Promise.resolve(true);
    return new Promise(res => {
      const fin = v => { ojo.disconnect(); clearTimeout(corte); res(v); };
      const ojo = new MutationObserver(() => { if (listo()) fin(true); }), corte = setTimeout(() => fin(!!listo()), tope || 8000);
      ojo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true });
    });
  }
  /* Una ventana del portal que no abrimos nosotros: la de la subasta, un aviso, un diálogo. */
  function ventana() {
    if (document.querySelector('.AppModal:not(.ServiceFormModal), [role=dialog]:not(.ServiceFormModal), [role=alertdialog]')) return true;
    for (let n = document.elementFromPoint(innerWidth / 2, innerHeight / 2); n && n !== document.body; n = n.parentElement) { if (n.matches('.ServiceFormModal')) return false; if (getComputedStyle(n).position === 'fixed') return true; }
    return false;
  }
  const tocar = n => { if (n) n.click(); return !!n; };
  const enLista = () => location.pathname === '/services' && !document.querySelector('.ServiceDetail__box, .FullPagePanel__header') && !!P.leerLista(document);
  /* Con algo buscado o filtrado, otra hoja o una ventana abierta, la persona está en algo: no se le cambia la pantalla. */
  const filtrada = () => [...document.querySelectorAll('input')].some(i => /matr[ií]cula/i.test(i.placeholder || '') && i.value.trim()) || [...document.querySelectorAll('button')].some(b => /^estados\s*\(\d/i.test(b.textContent.trim()) || /\d{2}\/\d{2}\/\d{2}\s*-/.test(b.textContent));
  const libre = () => enLista() && !filtrada() && !ventana() && !document.querySelector('.AppModal') && Date.now() - uso > QUIETO;

  async function volver() {
    if (document.querySelector('.ServiceFormModal')) { tocar(document.querySelector('.ServiceFormModal .closeBtnWrapper button')); await hasta(() => !document.querySelector('.ServiceFormModal')); }
    if (document.querySelector('.ServiceDetail__box')) { tocar(document.querySelector('.FullPagePanel__header__title > img.pointer')); await hasta(enLista); }
  }
  async function abrir(numero) {
    const celda = P.celdaPedido(document, numero);
    if (!celda) return null;
    // En Nexus el pedido se abre con doble clic en su fila.
    celda.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    if (!await hasta(() => P.abierto(document) === numero)) return null;
    const veh = P.caja(document, 'vehiculo');
    for (const t of ['vehiculo', 'recogida', 'entrega']) { const c = P.caja(document, t), d = c && c.querySelector('.ServiceDetail__box__dropdown'), n = d && d.querySelector('.ServiceDetail__box__dropdown__title'); if (n && d.textContent.trim() === n.textContent.trim()) { tocar(n); await hasta(() => d.textContent.trim() !== n.textContent.trim(), 1500); } }
    let preguntas = [];
    if (tocar([...veh.querySelectorAll('button')].find(b => /^formulario$/i.test(b.textContent.trim())))) {
      await hasta(() => P.formulario(document).some(x => x[1].trim()), 3000);
      preguntas = P.formulario(document);
    }
    return P.leerDetalle(document, preguntas);
  }

  /* Los que faltan leer enteros, y los que cambiaron de estado: ahí aparecen el móvil y la llegada. */
  async function completar(filas, forzar) {
    const leidos = (await chrome.storage.local.get('ike:leidos'))['ike:leidos'] || {}, faltan = filas.filter(f => forzar || (leidos[f.numero] !== f.datos.estado && (intentos[f.numero + f.datos.estado] || 0) < INTENTOS));
    if (!faltan.length) return;
    leyendo = true; cortar = false;
    try {
      for (const f of faltan) {
        if (cortar || ventana()) break;
        const k = f.numero + f.datos.estado; intentos[k] = (intentos[k] || 0) + 1;
        const p = await abrir(f.numero);
        if (p) {
          p.datos.estado = f.datos.estado; await C.anotar(PORTAL, [p]);
          if (p.datos.completo) { leidos[f.numero] = f.datos.estado; await chrome.storage.local.set({ 'ike:leidos': Object.fromEntries(Object.entries(leidos).slice(-100)) }); }
        }
        await volver();
        if (!enLista()) break;
      }
    } finally { leyendo = false; }
  }
  async function refrescar() {
    const ir = r => tocar(document.querySelector(`a[href="${r}"]`));
    leyendo = true;
    // «Servicios auxiliares» está en el menú de todos; «Depósitos», sólo en el de un administrador.
    try { if (ir('/auxservices')) { await hasta(() => location.pathname === '/auxservices' && !P.leerLista(document), 4000); ir('/services'); await hasta(enLista); } } finally { leyendo = false; }
    vuelta = Date.now();
  }

  async function leer(porReloj) {
    if (document.querySelector('input[type=password]')) return C.sinSesion(PORTAL);
    if (porReloj && libre() && Date.now() - vuelta > ENTRE) await refrescar();
    if (!enLista()) return;
    const filas = P.leerLista(document), pref = `pedido:${PORTAL}:`, conocidos = Object.keys(await chrome.storage.local.get(null)).filter(k => k.startsWith(pref)).map(k => k.slice(pref.length));
    // Uno ya terminado sólo interesa si lo habíamos traído: puede haber quedado sin cargar.
    const nuestras = filas.filter(f => { const x = P.fase(f.datos.estado); return x === 'curso' || x === 'subasta' || (x === 'terminado' && conocidos.includes(f.numero)); });
    if (libre()) await completar(nuestras.filter(f => P.fase(f.datos.estado) !== 'subasta'));
    // Lo leído del detalle es más completo que la fila: de un pedido conocido, de la lista sólo se toma el estado.
    const todo = await chrome.storage.local.get(nuestras.map(f => pref + f.numero));
    await C.anotar(PORTAL, nuestras.map(f => (((todo[pref + f.numero] || {}).datos || {}).completo ? { ...f, datos: { estado: f.datos.estado } } : f)));
    const numeros = nuestras.map(f => f.numero), firma = numeros.join();
    if (!filtrada() && (porReloj || firma !== ultima)) { ultima = firma; await C.leido(PORTAL, numeros); }
  }
  C.alPedir(PORTAL, async n => {
    if (!enLista() || ventana() || document.querySelector('.AppModal')) return;
    const f = P.leerLista(document).find(x => x.numero === n);
    if (f) await completar([f], true);
  });

  C.tarea(() => leer(true)); C.tarea(C.limpiar);
  let espera = 0;
  const ojo = new MutationObserver(() => { if (leyendo) return; clearTimeout(espera); espera = setTimeout(() => C.tarea(() => leer(false)), 500); });
  ojo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  const reloj = setInterval(() => { if (!C.viva()) { ojo.disconnect(); return clearInterval(reloj); } C.tarea(() => leer(true)); }, CADA);
})();
