/* AuxiliOS · Pedidos entrantes · guarda si el operador aceptó el aviso de datos. Sin «permiso» ningún portal se lee. */
(function () {
  'use strict';
  const VERSION = 1, $ = id => document.getElementById(id);

  async function pintar() {
    const { permiso } = await chrome.storage.local.get('permiso');
    $('elegir').hidden = !!permiso; $('activa').hidden = !permiso;
    $('titulo').textContent = permiso ? 'La extensión está activa' : 'Antes de empezar, mirá qué datos lee';
  }
  $('aceptar').addEventListener('click', async () => {
    await chrome.storage.local.set({ permiso: { version: VERSION, cuando: Date.now() } });
    await pintar();
    $('estado').textContent = 'Listo. Apretá F5 en AuxiliOS y en los portales que ya tenías abiertos: los pedidos empiezan a entrar en un minuto.';
  });
  $('rechazar').addEventListener('click', () => { $('estado').textContent = 'No se va a leer nada. Si cambiás de idea, tocá el ícono de la extensión y volvés a ver este aviso.'; });
  $('apagar').addEventListener('click', async () => {
    await chrome.storage.local.clear();
    await pintar();
    $('estado').textContent = 'Listo, no lee más y se borró lo guardado en este navegador. Los pedidos que ya están en AuxiliOS siguen ahí.';
  });
  pintar();
})();
