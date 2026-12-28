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
    const pedidos = Object.keys(todo).filter(k => k.startsWith('pedido:')).map(k => ({ clave: k, firma: JSON.stringify([todo[k].derivado, todo[k].datos]), ...todo[k] })).filter(p => todo['enviado:' + p.clave] !== p.firma).slice(0, 50);
    const portales = Object.keys(todo).filter(k => k.startsWith('portal:')).map(k => ({ portal: k.slice(7), ...todo[k] }));
    if (pedidos.length || portales.length) window.postMessage({ canal: 'auxilios-pedidos', tipo: 'pedidos', pedidos, portales }, ORIGEN);
  }

  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== ORIGEN || !e.data || e.data.canal !== 'auxilios-pedidos' || !viva()) return;
    if (e.data.tipo === 'listo') { lista = true; mandar().catch(() => {}); }
    if (e.data.tipo === 'guardados' && Array.isArray(e.data.guardados)) {
      const o = {};
      for (const g of e.data.guardados) if (g && /^pedido:[A-Z]+:[\dA-Za-z-]+$/.test(g.clave)) o['enviado:' + g.clave] = String(g.firma);
      chrome.storage.local.set(o).catch(() => {});
    }
  });
  let espera = 0;
  chrome.storage.onChanged.addListener(c => { if (Object.keys(c).some(k => /^(pedido|portal):/.test(k))) { clearTimeout(espera); espera = setTimeout(() => mandar().catch(() => {}), 400); } });
  window.postMessage({ canal: 'auxilios-pedidos', tipo: 'hola' }, ORIGEN);
})();
