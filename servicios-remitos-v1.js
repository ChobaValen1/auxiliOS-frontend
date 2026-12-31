/* Remitos sin servicio: los que hizo un chofer sin un servicio asignado. En la mesa ocupan sólo un botón al lado de las
   pestañas; la lista se abre en un panel a la derecha, y desde ahí se crea el servicio o se asocia a uno existente
   sin salir de la pantalla. Las reglas de cada ingreso las da operator-services.js (O.intakes). */
(function (global) {
  'use strict';
  const O = () => global.OperatorServices;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = n => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  const titulo = v => global.AuxTexto.toTitleCase(v);
  let panel = null, volverA = null, abierto = false, dibujado = '';

  /* ── Botón ── */
  function boton() {
    const el = document.getElementById('os-orphan-remitos'), S = O().S;
    if (!el) return;
    const { ready, waiting } = O().intakes.queue(S.intakes), total = ready.length + waiting.length;
    el.hidden = !total || S.view !== 'active';
    el.dataset.pendiente = String(ready.length > 0);
    el.setAttribute('aria-expanded', String(abierto));
    const html = `${ico('file-warning')}<span>Remitos sin servicio</span><b>${total}</b>`;
    if (el.dataset.total !== String(total)) { el.dataset.total = String(total); el.innerHTML = html; }
    el.title = [ready.length && `${ready.length} para resolver`, waiting.length && `${waiting.length} esperando la firma del chofer`].filter(Boolean).join(' · ');
    if (abierto && el.hidden) cerrar(); else if (abierto) dibujar();
  }

  /* ── Tarjeta ── */
  function tarjeta(i, ahora) {
    const I = O().intakes, st = I.state(i), edad = I.age(i, ahora), mejor = st.ready ? I.bestMatch(i) : null, hay = st.ready && !i.driver_activated && I.candidates(i).candidates.length > 0;
    const codigo = i.service_code || i.service_reference || i.intake_number || 'Sin código', desde = I.place(i, 'origin'), hasta = I.place(i, 'destination'), id = esc(i.intake_id);
    const de = mejor && (mejor.service.service_order_number || mejor.service.service_number), km = Number(i.km_traveled) || 0, gestiona = I.canAnnul();
    const crear = `<button type="button" class="sv-accion${mejor ? '' : ' is-principal'}" data-sr="crear" aria-label="Crear servicio con el remito ${esc(codigo)}">Crear servicio</button>`;
    const asociar = hay ? `<button type="button" class="sv-accion${mejor ? ' is-principal' : ''}" data-sr="asociar" aria-label="Asociar el remito ${esc(codigo)} a un servicio">Asociar</button>` : '';
    return `<li class="sv-remito" data-intake-id="${id}" data-tarde="${edad.late && st.ready}"><div class="sv-remito-cab"><b class="os-service-code">${esc(codigo)}</b><span class="sv-remito-edad">${esc(edad.label)}</span></div>
<p class="sv-remito-ruta" title="${esc(`${desde.full || desde.short} → ${hasta.full || hasta.short}`)}">${esc(titulo(desde.short))} <span aria-label="a">→</span> ${esc(titulo(hasta.short))}${km ? ` <span class="sv-remito-km">${esc(km.toLocaleString('es-AR'))} km</span>` : ''}</p>
<dl><div><dt>Vehículo</dt><dd><b>${esc(String(i.vehicle_plate || 'Sin patente').replace(/^(?!Sin ).*/, x => x.toUpperCase()))}</b> ${esc(titulo(i.vehicle_make_model))}</dd></div><div><dt>Cliente</dt><dd>${esc(titulo(i.customer_name) || 'Sin cliente')}</dd></div><div><dt>Chofer</dt><dd>${esc(titulo(i.driver_name) || 'Chofer')}${i.truck_label ? ` · ${esc(/^m[oó]vil/i.test(i.truck_label) ? i.truck_label : 'Móvil ' + i.truck_label)}` : ''}</dd></div><div><dt>Cargos</dt><dd>${I.charges(i)}</dd></div></dl>
${mejor ? `<p class="sv-remito-posible">${ico('link')}<span>Parece ser el servicio <b>${esc(de || '')}</b>. Coincide en ${esc(global.AuxiliosIntakeMatch.describe(mejor.matches))}.</span></p>` : ''}
${!st.ready ? '<p class="sv-remito-espera">El chofer todavía no firmó.</p>' : ''}
${gestiona ? `<div class="sv-remito-pie"><button type="button" class="sv-remito-anular" data-sr="anular" aria-label="Anular el ingreso ${esc(codigo)}">Anular</button>${st.ready ? (mejor ? crear + asociar : asociar + crear) : ''}</div>` : ''}</li>`;
  }

  /* ── Panel ── */
  function asegurar() {
    if (panel) return;
    panel = document.createElement('aside');
    panel.id = 'sv-remitos'; panel.className = 'sv-panel'; panel.hidden = true; panel.tabIndex = -1;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-labelledby', 'sv-remitos-titulo');
    panel.innerHTML = `<header><div><h2 id="sv-remitos-titulo">Remitos sin servicio</h2><p>Los hizo un chofer sin un servicio asignado. Creá el servicio o asocialo a uno que ya existe para que pase a Facturación.</p></div><button type="button" class="sv-cerrar" data-sr="cerrar" aria-label="Cerrar">${ico('x')}</button></header><div class="sv-panel-lista"></div>`;
    panel.addEventListener('click', ev => {
      const b = ev.target.closest('[data-sr]'), id = ev.target.closest('[data-intake-id]');
      if (!b) return;
      if (b.dataset.sr === 'cerrar') return cerrar();
      const n = id.dataset.intakeId;
      if (b.dataset.sr === 'asociar') return global.abrirVinculoIngresoChofer(n);
      if (b.dataset.sr === 'anular') return global.abrirAnularIngreso(n);
      return O().intakes.create(n);
    });
    document.addEventListener('keydown', ev => {
      if (ev.key !== 'Escape' || !abierto || ev.defaultPrevented) return;
      if (document.querySelector('.os-modal.open, #os-lifecycle-modal:not([hidden])')) return; // hay una ventana encima: Escape es de ella
      cerrar();
    });
    document.body.appendChild(panel);
  }
  function dibujar() {
    const { ready, waiting } = O().intakes.queue(O().S.intakes), ahora = Date.now(), caja = panel.querySelector('.sv-panel-lista');
    const grupo = (nombre, lista) => (lista.length ? `<h3>${nombre} <b>${lista.length}</b></h3><ul>${lista.map(i => tarjeta(i, ahora)).join('')}</ul>` : '');
    const html = grupo('Para resolver', ready) + grupo('Esperando la firma del chofer', waiting) || '<p class="sv-panel-vacio">No quedan remitos sin servicio.</p>';
    if (html === dibujado) return;
    const arriba = caja.scrollTop; caja.innerHTML = html; dibujado = html; caja.scrollTop = arriba;
  }
  function abrir() {
    asegurar();
    global.AuxiliosHistoryDetail && global.AuxiliosHistoryDetail.close(); // un solo panel a la vez
    if (abierto) return;
    volverA = document.activeElement; abierto = true; dibujado = ''; dibujar();
    panel.hidden = false; void panel.offsetWidth; panel.classList.add('is-open'); panel.focus({ preventScroll: true });
    boton();
  }
  function cerrar() {
    if (!abierto) return;
    abierto = false; panel.classList.remove('is-open');
    setTimeout(() => { if (!abierto) panel.hidden = true; }, 260);
    if (volverA && volverA.isConnected) volverA.focus({ preventScroll: true });
    boton();
  }
  /* La tarjeta anulada se desvanece antes de salir de la lista. */
  function quitar(id, listo) {
    const el = panel && panel.querySelector(`[data-intake-id="${CSS.escape(String(id))}"]`);
    if (!el || global.matchMedia('(prefers-reduced-motion: reduce)').matches) return listo();
    el.classList.add('is-leaving'); setTimeout(listo, 220);
  }

  const api = { boton, abrir, cerrar, quitar, tarjeta, get abierto() { return abierto; } };
  global.AuxRemitosSinServicio = api;
  global.abrirRemitosSinServicio = abrir;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
