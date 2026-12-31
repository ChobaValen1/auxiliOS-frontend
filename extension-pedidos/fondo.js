/* AuxiliOS · Pedidos entrantes · muestra el aviso de datos al instalar y al tocar el ícono de la extensión.
   No lee portales ni guarda pedidos. */
'use strict';
const aviso = () => chrome.tabs.create({ url: chrome.runtime.getURL('aviso.html') });

/* También al actualizar: quien la tenía de antes todavía no aceptó. */
chrome.runtime.onInstalled.addListener(async () => {
  if (!(await chrome.storage.local.get('permiso')).permiso) aviso();
});
chrome.action.onClicked.addListener(aviso);
/* AuxiliOS lo pide cuando la extensión está instalada pero falta aceptar. */
chrome.runtime.onMessage.addListener((m, quien) => { if (quien.id === chrome.runtime.id && m === 'abrir-aviso') aviso(); });
