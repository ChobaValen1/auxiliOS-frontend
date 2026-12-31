/* AuxiliOS · Pedidos entrantes · corre en AuxiliOS y le pasa a la página lo que leyó del portal.
   No maneja claves: guarda AuxiliOS, con la sesión del operador. Un pedido se reintenta hasta que
   AuxiliOS confirma que lo guardó. */
(function () {
  'use strict';
  const ORIGEN = location.origin;
  let lista = false;
  const viva = () => !!(chrome.runtime && chrome.runtime.id);

  async function mandar() {
    if (!lista || !viva()) return;
    const todo = await chrome.storage.local.get(null);
    if (!todo.permiso) return; // falta aceptar el aviso de datos
    const pedidos = Object.keys(todo).filter(k => k.startsWith('pedido:')).map(k => ({ clave: k, firma: JSON.stringify([todo[k].derivado, todo[k].datos]), ...todo[k] })).filter(p => todo['enviado:' + p.clave] !== p.firma).slice(0, 50);
    const portales = Object.keys(todo).filter(k => k.startsWith('portal:')).map(k => ({ portal: k.slice(7), ...todo[k] }));
    if (pedidos.length || portales.length) window.postMessage({ canal: 'auxilios-pedidos', tipo: 'pedidos', pedidos, portales }, ORIGEN);
  }

  /* tienda: la instaló la Chrome Web Store, que la actualiza sola. permiso: ya aceptó el aviso de datos. */
  async function version() {
    const m = chrome.runtime.getManifest(), { permiso } = await chrome.storage.local.get('permiso');
    window.postMessage({ canal: 'auxilios-pedidos', tipo: 'version', version: m.version, tienda: !!m.update_url, permiso: !!permiso }, ORIGEN);
  }

  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== ORIGEN || !e.data || e.data.canal !== 'auxilios-pedidos' || !viva()) return;
    if (e.data.tipo === 'version?') version().catch(() => {});
    if (e.data.tipo === 'aviso') chrome.runtime.sendMessage('abrir-aviso').catch(() => {});
    // Traer un pedido puntual sin esperar la próxima lectura.
    if (e.data.tipo === 'traer' && /^(SOS|CARDINAL)$/.test(e.data.portal) && /^[\dA-Za-z-]{4,30}$/.test(e.data.numero)) chrome.storage.local.set({ ['pedir:' + e.data.portal]: { numero: e.data.numero, cuando: Date.now() } }).catch(() => {});
    if (e.data.tipo === 'listo') { lista = true; mandar().catch(() => {}); }
    if (e.data.tipo === 'guardados' && Array.isArray(e.data.guardados)) {
      const o = {};
      for (const g of e.data.guardados) if (g && /^pedido:[A-Z0-9]+:[\dA-Za-z-]+$/.test(g.clave)) o['enviado:' + g.clave] = String(g.firma);
      chrome.storage.local.set(o).catch(() => {});
    }
  });
  let espera = 0;
  chrome.storage.onChanged.addListener(c => { if (c.permiso) { version().catch(() => {}); mandar().catch(() => {}); } });
  chrome.storage.onChanged.addListener(c => {
    for (const k of Object.keys(c)) if (/^traido:/.test(k) && c[k].newValue) mandar().catch(() => {}).then(() => window.postMessage({ canal: 'auxilios-pedidos', tipo: 'traido', portal: k.slice(7), numero: c[k].newValue.numero }, ORIGEN));
  });
  chrome.storage.onChanged.addListener(c => { if (Object.keys(c).some(k => /^(pedido|portal):/.test(k))) { clearTimeout(espera); espera = setTimeout(() => mandar().catch(() => {}), 400); } });
  version().catch(() => {});
  window.postMessage({ canal: 'auxilios-pedidos', tipo: 'hola' }, ORIGEN);
})();
