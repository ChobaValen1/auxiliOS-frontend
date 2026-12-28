/* AuxiliOS · Marca en la página qué pantalla está abierta (body[data-pantalla]) para que los estilos la usen.
   Reemplaza a las reglas body:has(#screen-x.active): con ellas el navegador revisaba toda la página ante cualquier cambio. */
(function (global) {
  'use strict';
  const doc = global.document, SUB = 'camion-sub-combustible';
  function pantalla() {
    const activa = doc.querySelector('.content > .screen.active'), id = activa ? activa.id.replace(/^screen-/, '') : '';
    if (doc.body.dataset.pantalla !== id) doc.body.dataset.pantalla = id;
  }
  function historial() {
    const sub = doc.getElementById(SUB);
    const abierto = !!sub && sub.classList.contains('con-historial') && !/none/.test(sub.getAttribute('style') || '');
    doc.body.classList.toggle('hc-abierto', abierto);
    doc.body.classList.toggle('hc-con-pie', abierto && !!sub.querySelector('.hc-pie'));
  }
  function iniciar() {
    const content = doc.querySelector('.content'); if (!content) return;
    const vistas = new WeakSet(), ojo = new MutationObserver(pantalla);
    const sumar = () => { for (const s of content.children) if (s.classList.contains('screen') && !vistas.has(s)) { vistas.add(s); ojo.observe(s, { attributes: true, attributeFilter: ['class'] }); } pantalla(); };
    new MutationObserver(sumar).observe(content, { childList: true }); sumar();
    const sub = doc.getElementById(SUB);
    if (sub) { new MutationObserver(historial).observe(sub, { attributes: true, attributeFilter: ['class', 'style'], childList: true, subtree: true }); historial(); }
  }
  global.AuxPantalla = { pantalla, historial, iniciar };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(window);
