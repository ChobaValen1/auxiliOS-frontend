/* AuxiliOS · Pedidos entrantes · lo común a todos los portales: guardar en el navegador lo que se leyó. */
(function (global) {
  'use strict';
  const DIAS = 3;
  const guardar = o => chrome.storage.local.set(o);

  /* Un dato nuevo pisa al viejo; uno vacío nunca borra lo que ya se leyó. */
  function unir(viejo, nuevo) {
    const r = { ...(viejo || {}) };
    for (const [k, v] of Object.entries(nuevo || {})) if (v !== '' && v != null) r[k] = v;
    return r;
  }

  /* La hora prometida se calcula con minutos enteros y baila de a uno: si es la misma, no se vuelve a mandar. */
  const PROMESA = 3 * 60000;
  function firme(viejo, nuevo) {
    const a = viejo && Date.parse(viejo.prometida), b = nuevo && Date.parse(nuevo.prometida);
    return Math.abs(a - b) < PROMESA ? { ...nuevo, prometida: viejo.prometida } : nuevo;
  }

  async function anotar(portal, pedidos) {
    if (!pedidos.length) return;
    const clave = n => `pedido:${portal}:${n}`, previos = await chrome.storage.local.get(pedidos.map(p => clave(p.numero))), cambios = {};
    for (const p of pedidos) {
      const k = clave(p.numero), antes = cambios[k] || previos[k];
      const datos = unir(antes && antes.datos, firme(antes && antes.datos, p.datos)), derivado = p.derivado || (antes && antes.derivado) || null;
      if (antes && antes.derivado === derivado && JSON.stringify(antes.datos) === JSON.stringify(datos)) continue;
      cambios[k] = { portal, numero: p.numero, derivado, datos, visto: (antes && antes.visto) || Date.now() };
    }
    if (Object.keys(cambios).length) await guardar(cambios);
  }

  const leido = (portal, numeros) => guardar({ ['portal:' + portal]: { sesion: true, leido: Date.now(), intento: Date.now(), numeros } });
  /* Sólo avisa la sesión cerrada de un portal que alguna vez se leyó acá. */
  async function sinSesion(portal, siempre) {
    const k = 'portal:' + portal, antes = (await chrome.storage.local.get(k))[k];
    if (antes || siempre) await guardar({ [k]: { ...(antes || {}), sesion: false, intento: Date.now() } });
  }

  async function limpiar() {
    const todo = await chrome.storage.local.get(null), limite = Date.now() - DIAS * 864e5;
    const viejos = Object.keys(todo).filter(k => k.startsWith('pedido:') && todo[k].visto < limite);
    if (viejos.length) await chrome.storage.local.remove(viejos.concat(viejos.map(k => 'enviado:' + k)));
  }

  /* Si se recarga o actualiza la extensión, la copia que ya corría queda huérfana: se apaga en silencio. */
  const viva = () => !!(chrome.runtime && chrome.runtime.id);
  /* Hasta que el operador acepta el aviso de datos (aviso.html) no se lee ni se toca ningún portal. Lo exige Google. */
  let permiso = false, sabido = null;
  if (typeof chrome !== 'undefined' && chrome.storage) {
    sabido = chrome.storage.local.get('permiso').then(g => { permiso = !!g.permiso; }).catch(() => {});
    chrome.storage.onChanged.addListener(c => { if (c.permiso) permiso = !!c.permiso.newValue; });
  }
  const permitido = () => permiso;
  /* De a una: la lista y el detalle escriben el mismo pedido y no tienen que pisarse. */
  let cola = Promise.resolve();
  const tarea = fn => { cola = cola.then(async () => { await sabido; return viva() && permiso ? fn() : null; }).catch(() => {}); return cola; };

  /* AuxiliOS necesita este pedido ya: el operador tocó «Cargar» y el formulario espera. Se contesta siempre, se haya podido o no. */
  function alPedir(portal, hacer) {
    chrome.storage.onChanged.addListener(c => {
      const p = c['pedir:' + portal] && c['pedir:' + portal].newValue;
      if (p && p.numero) tarea(async () => { try { await hacer(p.numero); } finally { await guardar({ ['traido:' + portal]: { numero: p.numero, cuando: Date.now() } }); } });
    });
  }

  const api = { alPedir, unir, firme, anotar, leido, sinSesion, limpiar, viva, permitido, tarea };
  global.AuxPedidosComun = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
