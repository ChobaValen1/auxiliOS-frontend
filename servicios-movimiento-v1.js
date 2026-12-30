/* Servicios activos · Movimiento de la tabla. Cada animación cuenta un cambio: entró un pedido, una fila cambió de lugar,
   avanzó un estado, venció una demora. Lo que no cambió no se mueve, y el refresco de cada 30 s no anima nada.
   No mide la pantalla: las posiciones salen del orden de las filas. Con «reducir movimiento» no hace nada. */
(function (global) {
  'use strict';
  const ENTRA = 'cubic-bezier(.16, 1, .3, 1)', RESORTE = 'cubic-bezier(.34, 1.45, .64, 1)';
  const MAX_SALTO = 6; // filas: más lejos que eso, la fila viene desde ahí nomás

  /* Qué cambió entre dos dibujos. Puro: { contexto, vista, filas: [{ id, nivel, estado }] }.
     contexto = pestaña, búsqueda y filtros; vista = columnas elegidas. */
  function plan(antes, ahora) {
    if (!ahora.filas.length) return [];
    if (!antes || !antes.filas.length) return [{ que: 'aparecer' }];
    if (antes.vista !== ahora.vista) return [{ que: 'columnas' }];
    if (antes.contexto !== ahora.contexto) return [{ que: 'aparecer' }];
    const viejas = new Map(antes.filas.map((f, i) => [f.id, { ...f, i }])), pasos = [];
    const nuevas = ahora.filas.filter(f => !viejas.has(f.id)).length;
    if (nuevas > ahora.filas.length / 2) return [{ que: 'aparecer' }];
    ahora.filas.forEach((f, i) => {
      const v = viejas.get(f.id);
      if (!v) return pasos.push({ que: 'entra', id: f.id });
      if (v.i !== i) pasos.push({ que: 'mueve', id: f.id, salto: Math.max(-MAX_SALTO, Math.min(MAX_SALTO, v.i - i)) });
      if (v.estado !== f.estado) pasos.push({ que: 'estado', id: f.id });
      if (v.nivel !== f.nivel && f.nivel && f.nivel !== 'info') pasos.push({ que: 'demora', id: f.id });
    });
    return pasos;
  }

  const quieto = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
  const O = () => global.OperatorServices;
  let antes = null, vivas = [], primera = null;
  const clave = tr => (tr.dataset.inboundId ? 'p' + tr.dataset.inboundId : 's' + tr.dataset.serviceId);
  const nivelDe = tr => (/\bis-(warn|danger|grave)\b/.exec(tr.className) || [, ''])[1];
  function leer(cuerpo) {
    const S = O().S, filas = [...cuerpo.rows].map(tr => { const e = tr.querySelector('td.col-status .os-status'); return { id: clave(tr), tr, nivel: nivelDe(tr), estado: e ? e.textContent : '' }; });
    return { contexto: [S.view, S.status, S.query, S.company, JSON.stringify(S.filters || '')].join('|'), vista: JSON.stringify(global.AuxServiciosColumnas.config()), filas };
  }

  /* Si la tabla se vuelve a dibujar a mitad de una animación, la fila nueva la sigue desde donde iba. */
  function animar(buscar, cuadros, opciones) {
    vivas.push({ buscar, cuadros, opciones, desde: performance.now(), dura: opciones.duration + (opciones.delay || 0) });
    correr(vivas[vivas.length - 1]);
  }
  function correr(v) {
    const el = v.buscar();
    if (!el || !el.animate) return;
    const a = el.animate(v.cuadros, { fill: 'backwards', ...v.opciones });
    a.currentTime = performance.now() - v.desde;
  }

  function mover(cuerpo, previo, ahora) {
    const t = performance.now();
    vivas = vivas.filter(v => t - v.desde < v.dura);
    const pasos = plan(previo, ahora), de = id => { const f = antes.filas.find(x => x.id === id); return f && f.tr; }; // en el dibujo vigente
    if (pasos.some(p => p.que === 'aparecer' || p.que === 'columnas')) vivas = []; else vivas.forEach(correr);
    const alto = global.innerWidth > 720 ? (cuerpo.closest('.is-amplia') ? 56 : 64) : 0;
    const arriba = alto && (cuerpo.closest('.os-table-wrap').__scroll || {}).top || 0, desde = Math.floor(arriba / (alto || 64)), hasta = desde + Math.ceil(global.innerHeight / 64) + 1;
    const lugar = new Map(ahora.filas.map((f, i) => [f.id, i])), aLaVista = id => { const i = lugar.get(id); return i >= desde - MAX_SALTO && i <= hasta + MAX_SALTO; };
    for (const p of pasos) {
      if (p.que === 'aparecer') ahora.filas.slice(desde, hasta).forEach((f, i) => animar(() => de(f.id), [{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: Math.min(i, 14) * 38, easing: ENTRA }));
      else if (p.que === 'columnas') ahora.filas.slice(desde, hasta).forEach(f => [...f.tr.cells].forEach((_, c) => animar(() => { const tr = de(f.id); return tr && tr.cells[c] && tr.cells[c].firstElementChild; }, [{ opacity: 0, transform: 'translateX(36px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: c * 34, easing: ENTRA })));
      else if (!aLaVista(p.id)) continue;
      else if (p.que === 'mueve') { if (alto) animar(() => de(p.id), [{ transform: `translateY(${p.salto * alto}px)` }, { transform: 'none' }], { duration: 620, easing: ENTRA }); }
      else if (p.que === 'entra') {
        animar(() => de(p.id), [{ opacity: 0, transform: 'translateY(-48px)' }, { opacity: 1, transform: 'none' }], { duration: 620, easing: ENTRA });
        // La marca ámbar se va apagando: alcanza para ubicar lo nuevo si se estaba mirando otra cosa.
        animar(() => de(p.id), [{ backgroundColor: 'color-mix(in srgb, var(--ax-accent) 34%, transparent)', offset: 0 }], { duration: 3600, easing: 'ease-in' });
      } else if (p.que === 'estado') animar(() => { const tr = de(p.id); return tr && tr.querySelector('td.col-status .os-status'); }, [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: RESORTE });
      if (p.que === 'estado' || p.que === 'demora') animar(() => de(p.id), [{ backgroundColor: 'color-mix(in srgb, var(--ax-text) 13%, transparent)', offset: 0 }], { duration: 2000, easing: 'ease-in' });
      if (p.que === 'demora') animar(() => { const tr = de(p.id); return tr && tr.querySelector('.sv-vence b'); }, [{ transform: 'translateY(16px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: RESORTE });
    }
  }
  /* El número de una pestaña que cambió rueda hacia arriba si subió y hacia abajo si bajó. */
  let cuentas = null;
  function contar() {
    const botones = [...document.querySelectorAll('#os-status-tabs [data-os-tab]')], n = new Map(botones.map(b => [b.dataset.osTab, Number((b.querySelector('b') || {}).textContent)]));
    if (cuentas && !quieto.matches) botones.forEach(b => { const a = cuentas.get(b.dataset.osTab), x = n.get(b.dataset.osTab), el = b.querySelector('b'); if (a !== undefined && a !== x && el && el.animate) el.animate([{ transform: `translateY(${x > a ? 14 : -14}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 450, easing: ENTRA }); });
    cuentas = n;
  }
  function alDibujar(ev) {
    if (!O() || O().S.view !== 'active') { antes = null; cuentas = null; return; }
    contar();
    const cuerpo = ev.target;
    if (antes && cuerpo.firstElementChild === primera) return; // no se redibujó nada
    primera = cuerpo.firstElementChild;
    const ahora = leer(cuerpo), previo = antes;
    antes = ahora;
    if (quieto.matches || document.visibilityState === 'hidden') { vivas = []; return; }
    mover(cuerpo, previo, ahora);
  }
  const api = { plan };
  global.AuxServiciosMovimiento = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else document.addEventListener('auxilios:services-rendered', alDibujar);
})(typeof window !== 'undefined' ? window : globalThis);
