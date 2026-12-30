/* Servicios activos · «Personalizar columnas»: qué datos se ven, en qué orden, y si la tabla va compacta o amplia.
   Compacta: los datos que se leen juntos comparten columna y todo entra sin desplazarse de costado.
   Amplia: una columna por dato. Cada usuario guarda la suya; el Historial tiene la propia y no se mezclan. */
(function (global) {
  'use strict';
  const CLAVE = 'operator_services_mesa_v1';
  // Dato: nombre y campo por el que ordena la tabla.
  const DATOS = { code: ['Código', 'code'], datetime: ['Fecha', 'date'], client: ['Cliente', 'customer'], vehicle: ['Vehículo', 'vehicle'], type: ['Tipo de servicio', 'type'], origin: ['Origen', 'origin'], destination: ['Destino', 'destination'], km: ['Km', 'km'], provider: ['Prestadora', 'provider'], base: ['Base', 'base'], driver: ['Chofer', 'driver'], mobile: ['Móvil', 'mobile'], delay: ['Demora restante', 'due'], status: ['Estado', 'status'], amount_due: ['Por cobrar', 'amount_due'], actions: ['Acciones', ''] };
  // Columna compacta: título y datos que junta.
  const GRUPOS = { code: ['Código', ['code']], when: ['Fecha', ['datetime']], client: ['Cliente', ['client']], vehicle: ['Vehículo', ['vehicle', 'type']], route: ['Recorrido', ['origin', 'destination', 'km']], company: ['Prestadora', ['provider', 'base']], crew: ['Chofer y móvil', ['driver', 'mobile']], due: ['Demora restante', ['delay']], status: ['Estado', ['status']], pay: ['Por cobrar', ['amount_due']], more: ['Acciones', ['actions']] };
  const GRUPO_DE = Object.fromEntries(Object.entries(GRUPOS).flatMap(([g, [, datos]]) => datos.map(d => [d, g])));
  const LUGAR = { address: 'Dirección', locality: 'Localidad', province: 'Provincia' };
  const ORDEN = Object.keys(DATOS);
  const deFabrica = () => ({ density: 'compact', column_order: ORDEN.slice(), column_visibility: Object.fromEntries(ORDEN.map(k => [k, true])), location_detail: { address: true, locality: true, province: false }, widths: { compact: {}, wide: {} } });
  /* Anchos a gusto (servicios-anchos-v1.js): compacta en %, por columna; amplia en píxeles, por dato. */
  const anchos = (x, claves, desde, hasta) => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter(([k, w]) => Object.hasOwn(claves, k) && typeof w === 'number' && w >= desde && w <= hasta));

  /* Lo guardado puede ser de otra versión: se descarta lo que ya no existe y lo nuevo aparece visible, al final. */
  function normalizar(x) {
    if (!x || !Array.isArray(x.column_order)) return null;
    const d = deFabrica(), orden = [...new Set(x.column_order)].filter(k => Object.hasOwn(DATOS, k)), si = (de, k, base) => (typeof (de || {})[k] === 'boolean' ? de[k] : base);
    return { density: x.density === 'wide' ? 'wide' : 'compact', column_order: orden.concat(ORDEN.filter(k => !orden.includes(k))),
      column_visibility: Object.fromEntries(ORDEN.map(k => [k, si(x.column_visibility, k, true)])), location_detail: Object.fromEntries(Object.keys(LUGAR).map(k => [k, si(x.location_detail, k, d.location_detail[k])])),
      widths: { compact: anchos((x.widths || {}).compact, GRUPOS, 1, 95), wide: anchos((x.widths || {}).wide, DATOS, 40, 640) } };
  }
  const grupos = orden => [...new Set(orden.map(k => GRUPO_DE[k]))];
  /* Columnas que se dibujan: { k: estilo de la celda, id, label, campo, ve: datos que muestra }. */
  function columnas(cfg, amplia = cfg.density === 'wide') {
    const visibles = cfg.column_order.filter(k => cfg.column_visibility[k]);
    if (!visibles.length) visibles.push('code'); // una tabla sin columnas no se puede tocar
    if (amplia) return visibles.map(d => ({ k: GRUPO_DE[d], id: d, label: DATOS[d][0], campo: DATOS[d][1], ve: { [d]: true }, sola: true }));
    return grupos(visibles).map(g => {
      const ve = GRUPOS[g][1].filter(d => visibles.includes(d)), manda = g === 'route' && ve.includes('km') ? 'km' : ve[0];
      return { k: g, id: g, label: ve.length === 1 ? DATOS[ve[0]][0] : GRUPOS[g][0], campo: DATOS[manda][1], ve: Object.fromEntries(ve.map(d => [d, true])), sola: ve.length === 1 };
    });
  }

  /* ── Preferencia de cada usuario ── */

  let actual, dueno = null, pedida = null, borrador = null;
  const usuario = () => (typeof PERFIL_USUARIO !== 'undefined' && PERFIL_USUARIO && PERFIL_USUARIO.user_id) || (typeof USUARIO_ACTUAL !== 'undefined' && USUARIO_ACTUAL && USUARIO_ACTUAL.id) || null;
  const lugarLocal = () => `auxilios.servicios.mesa.${usuario() || 'local'}`;
  function leerLocal() { try { return normalizar(JSON.parse(localStorage.getItem(lugarLocal()) || 'null')); } catch (_) { return null; } }
  function guardarLocal(p) { try { if (p) localStorage.setItem(lugarLocal(), JSON.stringify(p)); else localStorage.removeItem(lugarLocal()); } catch (_) { /* la copia local no es crítica */ } }
  function config() {
    if (actual === undefined || dueno !== usuario()) { dueno = usuario(); actual = leerLocal() || deFabrica(); pedida = null; }
    return actual;
  }
  /* La del servidor manda: así es la misma en cualquier computadora. */
  function cargar() {
    config();
    const uid = usuario();
    if (!uid || typeof _db === 'undefined') return Promise.resolve();
    return pedida || (pedida = (async () => {
      try {
        const { data, error } = await _db.from('user_view_preferences').select('preferences').eq('user_id', uid).eq('view_key', CLAVE).maybeSingle();
        if (error) throw error;
        const p = normalizar(data && data.preferences);
        if (uid !== usuario()) return;
        actual = p || deFabrica(); guardarLocal(p);
      } catch (e) { pedida = null; console.warn('[Servicios] No se pudo leer la vista guardada:', (e && e.message) || e); }
    })());
  }
  const avisar = (texto, tono) => global.OperatorServices.notify(texto, tono);
  function aplicar(p) { actual = p || deFabrica(); dueno = usuario(); pedida = Promise.resolve(); guardarLocal(p); cerrar(); global.OperatorServices.renderServices(); }
  async function guardar(cual) {
    const p = normalizar(cual || borrador), uid = usuario();
    if (!p || !uid) return avisar('No se pudo identificar tu usuario', 'error');
    aplicar(p);
    const { error } = await _db.from('user_view_preferences').upsert({ user_id: uid, view_key: CLAVE, preferences: p, updated_at: new Date().toISOString() }, { onConflict: 'user_id,view_key' });
    if (error) return avisar('La vista quedó guardada en esta computadora, pero no en tu usuario', 'warning');
    if (!cual) avisar('Vista guardada', 'success');
  }
  async function restaurar() {
    const uid = usuario();
    aplicar(null);
    if (!uid) return;
    const { error } = await _db.from('user_view_preferences').delete().eq('user_id', uid).eq('view_key', CLAVE);
    if (error) return avisar('Volvió la vista original en esta computadora, pero no en tu usuario', 'warning');
    avisar('Volvió la vista original', 'success');
  }

  /* ── Ventana ── Usa la misma de «Personalizar columnas» del Historial. */

  const ventana = () => document.getElementById('os-view-settings');
  const cuerpo = () => document.getElementById('os-view-settings-body');
  const interruptor = (que, k, texto, si, oculto) => `<label class="ax-switch"${oculto ? ` aria-label="Mostrar ${texto}"` : ''}><input type="checkbox" data-svc-${que}="${k}" ${si ? 'checked' : ''}>${oculto ? '' : `<span>${texto}</span>`}</label>`;
  const flecha = (k, texto, hacia, no) => `<button type="button" class="os-move${hacia < 0 ? ' os-move-up' : ''}" data-svc-mover="${k}" data-hacia="${hacia}" aria-label="${hacia < 0 ? 'Subir' : 'Bajar'} ${texto}" ${no ? 'disabled' : ''}><svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#chevron-down"/></svg></button>`;
  const lista = () => (borrador.density === 'wide' ? borrador.column_order.slice() : grupos(borrador.column_order));
  function html() {
    const amplia = borrador.density === 'wide', v = borrador.column_visibility, claves = lista(), agarre = global.AxDragSort ? global.AxDragSort.grip : '';
    const fila = (k, i) => {
      const datos = amplia ? [k] : GRUPOS[k][1], nombre = amplia ? DATOS[k][0] : GRUPOS[k][0], n = datos.filter(d => v[d]).length;
      const detalle = datos.length > 1 ? `<div class="svc-datos">${datos.map(d => interruptor('dato', d, DATOS[d][0], v[d])).join('')}</div>` : `<small>${n ? 'Visible' : 'Oculta'}</small>`;
      return `<div class="os-view-row" data-drag-key="${k}">${agarre}<div><b>${nombre}</b>${detalle}</div>${datos.length > 1 ? '<i></i>' : interruptor('dato', datos[0], nombre, n, true)}<span>${flecha(k, nombre, -1, i === 0)}${flecha(k, nombre, 1, i === claves.length - 1)}</span></div>`;
    };
    return `<section class="os-density-settings"><div><b>Vista</b><small>${amplia ? 'Amplia: una columna por dato. La tabla se desplaza de costado.' : 'Compacta: los datos que se leen juntos comparten columna y entra todo en la pantalla.'}</small></div><div class="ax-seg" role="radiogroup" aria-label="Vista">${[['compact', 'Compacta'], ['wide', 'Amplia']].map(([k, l]) => `<button type="button" role="radio" data-svc-vista="${k}" aria-checked="${borrador.density === k}" aria-pressed="${borrador.density === k}" class="${borrador.density === k ? 'active is-active' : ''}">${l}</button>`).join('')}</div></section>`
      + `<section class="os-location-settings"><div><b>Origen y destino</b><small>Qué parte de la dirección se ve.</small></div>${Object.entries(LUGAR).map(([k, l]) => interruptor('lugar', k, l, borrador.location_detail[k])).join('')}</section>${claves.map(fila).join('')}`;
  }
  function pintar(foco) {
    const c = cuerpo();
    if (!c || !borrador) return;
    c.innerHTML = html();
    if (foco) { const b = c.querySelector(foco); if (b) b.focus({ preventScroll: true }); }
    if (global.AxDragSort) global.AxDragSort.attach(c, { onMove: (k, a) => { if (!borrador) return; const l = lista(); global.AxDragSort.reorder(l, k, a); ordenar(l); pintar(); } });
  }
  /* En compacta se mueven columnas enteras: sus datos viajan juntos. */
  function ordenar(l) { borrador.column_order = borrador.density === 'wide' ? l : l.flatMap(g => borrador.column_order.filter(d => GRUPO_DE[d] === g)); }
  function mover(k, hacia) {
    const l = lista(), i = l.indexOf(k), j = i + hacia;
    if (i < 0 || j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]]; ordenar(l); pintar(`[data-svc-mover="${k}"][data-hacia="${hacia}"]:not(:disabled), [data-svc-mover="${k}"]:not(:disabled)`);
  }
  function abrir() {
    const m = ventana(), c = cuerpo();
    if (!m || !c) return;
    borrador = normalizar(config());
    if (!c.__svc) {
      c.__svc = true;
      c.addEventListener('click', ev => {
        const b = borrador && ev.target.closest('[data-svc-vista], [data-svc-mover]');
        if (!b) return;
        if (b.dataset.svcMover) return mover(b.dataset.svcMover, Number(b.dataset.hacia));
        borrador.density = b.dataset.svcVista; pintar(`[data-svc-vista="${borrador.density}"]`);
      });
      c.addEventListener('change', ev => {
        const d = borrador && ev.target.dataset;
        if (!d) return;
        if (d.svcDato) { borrador.column_visibility[d.svcDato] = ev.target.checked; pintar(`[data-svc-dato="${d.svcDato}"]`); }
        if (d.svcLugar) borrador.location_detail[d.svcLugar] = ev.target.checked;
      });
    }
    rotular('Volver a la vista original'); pintar(); m.hidden = false; m.classList.add('open');
  }
  /* El botón de la izquierda dice lo que hace en cada tabla. */
  let rotulo = '';
  function rotular(texto) { const b = ventana().querySelector('footer .btn-ghost'); if (b) { rotulo = rotulo || b.textContent; b.textContent = texto; } }
  function cerrar() {
    const m = ventana();
    borrador = null;
    if (m) { rotular(rotulo); m.hidden = true; m.classList.remove('open'); }
  }

  /* «Compacta | Amplia» en la barra: cambia la vista de un toque y queda guardada. */
  function selector(ver) {
    const s = document.getElementById('os-densidad');
    if (!s) return;
    s.hidden = !ver;
    if (!ver) return;
    if (!s.firstElementChild) {
      s.innerHTML = '<button type="button" data-vista="compact" title="Los datos que se leen juntos comparten columna">Compacta</button><button type="button" data-vista="wide" title="Una columna por dato">Amplia</button>';
      s.addEventListener('click', ev => { const b = ev.target.closest('[data-vista]'); if (b && b.dataset.vista !== config().density) guardar({ ...config(), density: b.dataset.vista }); });
    }
    for (const b of s.children) { const si = String(b.dataset.vista === config().density); if (b.getAttribute('aria-pressed') !== si) b.setAttribute('aria-pressed', si); }
  }

  const api = { DATOS, GRUPOS, deFabrica, normalizar, columnas, config, cargar, abrir, cerrar, guardar, restaurar, selector, abierta: () => !!borrador, usar: p => { dueno = usuario(); actual = normalizar(p) || deFabrica(); } };
  global.AuxServiciosColumnas = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
