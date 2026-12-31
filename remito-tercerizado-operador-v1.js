/* AuxiliOS · Remito del tercerizado, lado del operador (window.AuxRemitoTercero).
   enviar(id): arma el link del servicio y abre WhatsApp con el tercerizado. resumen(data): quién lo hizo, quién firmó
   y la foto de la patente, dentro de Revisión y cierre. */
(function (global) {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const L = () => global.OperatorServiceLifecycleV2;
  const avisar = (m, t = 'info') => (typeof global.toast === 'function' ? global.toast(m, t) : console.log(m));
  const cuando = v => (v ? new Date(v).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '');

  // Tercerizado asignado y sin remito enviado.
  function puedeEnviar(s) {
    return !!s && s.logistics_type === 'third_party' && s.status === 'assigned' && !s.driver_activated && !(s.remito_id && ['submitted', 'approved'].includes(s.document_status));
  }
  const direccion = d => global.location.origin + '/t/' + d.token;
  function mensaje(d) {
    return ['Hola ' + d.provider_name + ', te paso el remito del servicio ' + d.service_number + '.',
      [d.plate, d.vehicle].filter(Boolean).join(' · '),
      d.destination && d.destination !== d.origin ? d.origin + ' → ' + d.destination : d.origin,
      '\nCompletalo cuando entregues el vehículo (datos, foto de la patente y firma):\n' + direccion(d)].filter(Boolean).join('\n');
  }
  const whatsapp = (tel, d) => 'https://wa.me/' + tel + '?text=' + encodeURIComponent(mensaje(d));

  async function enviar(id) {
    const { data: d, error } = await _db.rpc('create_outsourced_remito_link_v1', { p_service_id: id });
    if (error) return avisar(error.message || 'No se pudo preparar el remito', 'error');
    const cuerpo = '<label class="osl-other"><span>WhatsApp de ' + esc(d.provider_name) + '</span><input id="rto-tel" type="tel" inputmode="tel" maxlength="20" placeholder="Ej: 11 2345 6789" value="' + esc(d.phone || '') + '"></label>' +
      '<p class="rto-nota">' + (d.opened_at ? 'Ya abrió el link el ' + esc(cuando(d.opened_at)) + '. Todavía no lo envió.' : 'Le llega un link para completar los datos, la foto de la patente y la firma. Sirve hasta el ' + esc(cuando(d.expires_at)) + '.') + '</p>' +
      '<button type="button" class="rto-copiar">Copiar mensaje y link</button><p class="rto-error" role="alert"></p>';
    const m = L().openModal(L().shell('Enviar remito', 'Servicio ' + d.service_number + ' · ' + (d.plate || ''), cuerpo, 'Abrir WhatsApp'), id);
    const tel = m.querySelector('#rto-tel'), err = m.querySelector('.rto-error');
    m.querySelector('.rto-copiar').addEventListener('click', async e => {
      try { await global.navigator.clipboard.writeText(mensaje(d)); e.target.textContent = 'Mensaje y link copiados'; }
      catch (_) { err.textContent = mensaje(d); } // sin permiso para copiar: queda a la vista para copiarlo a mano
    });
    tel.addEventListener('input', () => { err.textContent = ''; });
    m.querySelector('#osl-form').addEventListener('submit', e => {
      e.preventDefault();
      const n = global.telefonoWhatsApp?.(tel.value) || '';
      if (!n) { err.textContent = 'Revisá el número: código de área y teléfono, sin 0 ni 15.'; return tel.focus(); }
      global.open(whatsapp(n, d), '_blank', 'noopener'); L().close();
    });
  }

  function resumen(data) {
    const r = data?.remito; if (r?.document_source !== 'external_provider') return '';
    const foto = (data.original_reported?.evidence || data.reported?.evidence || []).find(e => e.kind === 'vehicle_front');
    const firmo = r.customer_present === false ? esc(r.driver_name) + ' · el cliente no estaba o no quiso' : esc([r.customer_name, r.customer_document && 'DNI ' + r.customer_document].filter(Boolean).join(' · '));
    return '<section class="rto-resumen"><dl><dt>Hecho por</dt><dd>' + esc(r.driver_name || 'Tercerizado') + '</dd><dt>Firmó</dt><dd>' + firmo + '</dd><dt>Enviado</dt><dd>' + esc(cuando(r.signed_at)) + '</dd></dl><div>' +
      (foto ? '<button type="button" data-rto-bucket="' + esc(foto.bucket) + '" data-rto-path="' + esc(foto.path) + '">Ver foto de la patente</button>' : '') +
      (/^https:\/\//.test(r.signature_url || '') ? '<a href="' + esc(r.signature_url) + '" target="_blank" rel="noopener">Ver firma</a>' : '') + '</div></section>';
  }
  const api = { puedeEnviar, mensaje, resumen, enviar };
  global.AuxRemitoTercero = api;
  global.document?.addEventListener('click', e => {
    const b = e.target.closest?.('[data-rto-path]'); if (b) void global.AuxiliosRemitoReviewV2?.openEvidence?.(b.dataset.rtoBucket, b.dataset.rtoPath);
  });
})(typeof window === 'undefined' ? globalThis : window);
