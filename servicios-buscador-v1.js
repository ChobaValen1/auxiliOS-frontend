/* Servicios · el buscador queda en la lupa y se abre al tocarla (o con «/»). El ancho y la transición están en servicios-vista-v1.css.
   Con algo escrito sigue abierto. Vacío, se cierra al salir; si se salió tocando otro control, espera a que suelte
   el botón: si la barra se corriera antes, ese clic caería en otro lado. */
(function (global) {
  'use strict';
  const doc = global.document;
  let apretado = false, cerrar = null;
  const campo = t => (t && t.id === 'os-q' ? t : null);
  const caja = q => q.closest('.auxf-search');
  const rotular = (c, abierta) => { if (abierta) c.removeAttribute('title'); else c.title = 'Buscar servicios (/)'; };
  const abrir = q => { cerrar = null; caja(q)?.classList.add('is-abierta'); if (caja(q)) rotular(caja(q), true); };
  function salir(q) {
    const c = caja(q);
    if (!c || doc.activeElement === q || c.contains(doc.activeElement)) return;
    c.classList.remove('is-abierta'); rotular(c, !!q.value);
  }
  const soltar = () => { apretado = false; const q = cerrar; cerrar = null; if (q) setTimeout(() => salir(q), 0); };
  doc.addEventListener('pointerdown', () => { apretado = true; }, true);
  doc.addEventListener('pointerup', soltar, true);
  doc.addEventListener('pointercancel', soltar, true);
  doc.addEventListener('focusin', e => { const q = campo(e.target); if (q) abrir(q); });
  doc.addEventListener('focusout', e => { const q = campo(e.target); if (!q) return; if (apretado) cerrar = q; else setTimeout(() => salir(q), 0); });
  // La primera Esc limpia (lo hace el campo y frena el evento); con el campo vacío, cierra.
  doc.addEventListener('keydown', e => { const q = campo(e.target); if (q && e.key === 'Escape' && !q.value && !e.isComposing) q.blur(); });
})(window);
