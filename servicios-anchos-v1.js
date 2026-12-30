/* Servicios activos · ancho de las columnas a gusto. Se arrastra el borde del título; con el teclado, las flechas; doble clic, vuelve esa columna.
   Compacta: entra siempre en la pantalla, lo que se agranda se lo ceden las de la derecha. Se guarda en % y sirve en otro monitor.
   Amplia: cada columna crece por su cuenta y la tabla se desplaza. Se guarda en píxeles. */
(function (global) {
  'use strict';
  const K = () => global.AuxServiciosColumnas;
  const MINIMO = { code: 104, when: 58, datetime: 58, status: 118, more: 48, actions: 60, km: 52 }, MIN = 64, MAX = 640, PASO = 16;
  const minimo = id => MINIMO[id] || MIN;

  /* Anchos nuevos al mover el borde derecho de la columna i. Las de la izquierda no se tocan: el borde queda bajo el cursor. */
  function calcular(cols, i, delta, caja, amplia) {
    const izq = cols.slice(0, i).reduce((t, c) => t + c.w, 0), der = cols.slice(i + 1), total = cols.reduce((t, c) => t + c.w, 0);
    let w = Math.min(MAX, Math.max(minimo(cols[i].id), cols[i].w + delta));
    // Mientras la amplia no entra en la pantalla, sólo cambia la columna que se mueve.
    if (amplia && total - cols[i].w + w >= caja) return cols.map((c, j) => ({ ...c, w: j === i ? w : c.w }));
    const pisos = der.map(c => Math.min(c.w, minimo(c.id))), piso = pisos.reduce((t, x) => t + x, 0);
    w = Math.max(minimo(cols[i].id), Math.min(w, caja - izq - piso));
    const queda = caja - izq - w, sobra = der.map((c, j) => c.w - pisos[j]), suma = sobra.reduce((t, x) => t + x, 0);
    return cols.map((c, j) => (j < i ? c : j === i ? { ...c, w } : { ...c, w: pisos[j - i - 1] + (queda - piso) * (suma > 0 ? sobra[j - i - 1] / suma : 1 / der.length) }));
  }
  /* { id: ancho } como se guarda. */
  const aGuardar = (cols, amplia) => { const t = cols.reduce((s, c) => s + c.w, 0); return Object.fromEntries(cols.map(c => [c.id, amplia ? Math.round(c.w) : Math.round(c.w / t * 1e4) / 100])); };
  const reglas = (anchos, amplia) => Object.entries(anchos || {}).map(([id, w]) => `#screen-operaciones .sv-table${amplia ? `.is-amplia th.de-${id}` : `:not(.is-amplia) th.col-${id}`}{width:${w}${amplia ? 'px' : '%'}}`).join('');

  const amplia = () => !!document.querySelector('#os-table-head') && document.querySelector('#os-table-head').closest('table').classList.contains('is-amplia');
  const vista = () => (amplia() ? 'wide' : 'compact');
  function pintar(anchos, modo) {
    let s = document.getElementById('sv-anchos');
    if (!s) { s = document.createElement('style'); s.id = 'sv-anchos'; document.head.appendChild(s); }
    const css = `@media (min-width:721px){${reglas(anchos, modo === 'wide')}}`;
    if (s.textContent !== css) s.textContent = css;
  }
  /* Después de dibujar la tabla: aplica lo guardado y muestra el botón sólo si hay algo para deshacer. */
  function aplicar(ver) {
    if (mov) return;
    const modo = vista(), a = ver ? K().config().widths[modo] : {}, b = document.getElementById('os-anchos');
    pintar(a, modo);
    if (b) b.hidden = !ver || !Object.keys(a).length;
  }
  const tirador = c => `<span class="sv-tirador" data-ancho="${c.id}" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Ancho de ${c.label}" title="Arrastrá para cambiar el ancho. Doble clic: ancho original"></span>`;
  /* Todas menos la última: su borde es el de la tabla. */
  const conTirador = (th, c, ultima) => (ultima ? th : th.replace(/<\/th>\s*$/, tirador(c) + '</th>'));

  function guardar(anchos, modo) {
    const cfg = K().config();
    return K().guardar({ ...cfg, widths: { ...cfg.widths, [modo]: anchos } });
  }
  const restaurar = () => guardar({}, vista());

  let mov = null, espera = 0;
  function medir(t) {
    const ths = [...t.closest('tr').children], ids = K().columnas(K().config(), amplia()).map(c => c.id);
    return { cols: ths.map((th, j) => ({ id: ids[j], w: th.getBoundingClientRect().width })), i: ths.indexOf(t.closest('th')), caja: t.closest('.os-table-wrap').clientWidth, modo: vista() };
  }
  const mover = (m, delta) => { m.ahora = calcular(m.cols, m.i, delta, m.caja, m.modo === 'wide'); pintar(aGuardar(m.ahora, m.modo === 'wide'), m.modo); };
  function soltar(ok) {
    const m = mov; mov = null;
    document.documentElement.classList.remove('sv-moviendo');
    if (!m) return;
    m.t.classList.remove('is-activo');
    if (ok && m.ahora) guardar(aGuardar(m.ahora, m.modo === 'wide'), m.modo); else aplicar(true);
  }
  function iniciar() {
    const de = ev => ev.target.closest && ev.target.closest('.sv-tirador');
    document.addEventListener('pointerdown', ev => {
      const t = de(ev);
      if (!t || ev.button) return;
      ev.preventDefault(); ev.stopPropagation();
      mov = { ...medir(t), t, x: ev.clientX }; t.classList.add('is-activo'); document.documentElement.classList.add('sv-moviendo');
    }, true);
    document.addEventListener('pointermove', ev => { if (mov && (mov.ahora || Math.abs(ev.clientX - mov.x) > 2)) mover(mov, ev.clientX - mov.x); });
    document.addEventListener('pointerup', () => { if (mov) soltar(true); });
    document.addEventListener('pointercancel', () => { if (mov) soltar(false); });
    // El título ordena la tabla: soltar el borde no tiene que ordenarla.
    document.addEventListener('click', ev => { if (de(ev)) { ev.preventDefault(); ev.stopPropagation(); } }, true);
    document.addEventListener('dblclick', ev => {
      const t = de(ev);
      if (!t) return;
      const modo = vista(), a = { ...K().config().widths[modo] };
      if (modo === 'wide') delete a[t.dataset.ancho]; else {
        // En compacta los anchos se reparten: se mide el original y se le devuelve a esa columna.
        const m = medir(t); pintar({}, modo); const era = medir(t).cols[m.i].w; m.ahora = calcular(m.cols, m.i, era - m.cols[m.i].w, m.caja, false);
        return guardar(aGuardar(m.ahora, false), modo);
      }
      guardar(a, modo);
    }, true);
    document.addEventListener('keydown', ev => {
      if (mov && ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); return soltar(false); }
      const t = de(ev), paso = { ArrowLeft: -PASO, ArrowRight: PASO }[ev.key];
      if (!t || !paso) return;
      ev.preventDefault(); ev.stopPropagation();
      const m = medir(t); mover(m, paso);
      const cfg = K().config(), a = aGuardar(m.ahora, m.modo === 'wide');
      cfg.widths = { ...cfg.widths, [m.modo]: a };
      clearTimeout(espera); espera = setTimeout(() => guardar(a, m.modo), 700); // un guardado por ráfaga
    }, true);
  }

  const api = { calcular, aGuardar, reglas, conTirador, aplicar, restaurar };
  global.AuxServiciosAnchos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
