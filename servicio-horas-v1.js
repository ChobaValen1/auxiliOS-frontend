/* AuxiliOS · Horas reales en la ficha del servicio (v1)

   Arribo y Fin de la ficha leían sólo las horas estimadas, que nadie carga. La hora real se guarda sola: el arribo cuando el
   chofer firma o Operaciones marca «Arribado», y el fin al finalizar. Acá se muestran esas horas (sólo lectura: se cambian
   desde Estado) y, mientras no existan, lo prometido. También avisa si la demora cargada no da la hora que prometió el portal. */
(function (global) {
  'use strict';
  const ZONA = 'America/Argentina/Buenos_Aires', MIN = 60000, TOLERANCIA = 5;
  const O = () => global.OperatorServices;
  const ms = v => (typeof v === 'number' ? v : Date.parse(v || ''));
  function partes(v) {
    const t = ms(v);
    if (!Number.isFinite(t)) return null;
    const g = {};
    for (const p of new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t))) g[p.type] = p.value;
    return { dia: `${g.year}-${g.month}-${g.day}`, corto: `${g.day}/${g.month}`, hora: `${g.hour}:${g.minute}` };
  }
  /* s: el servicio (arrived_at, completed_at, status, scheduled_for, granted_delay_minutes, estimated_*). promesa: { portal, vence } o null. */
  function horas(s, promesa) {
    const estado = s.status || 'pending', programado = partes(s.scheduled_for), demora = Number(s.granted_delay_minutes) || 0;
    const real = (v, estimada, falta) => {
      const p = partes(v);
      if (p) return { hora: p.hora, real: true, nota: programado && p.dia !== programado.dia ? `El ${p.corto}` : '' };
      if (partes(estimada)) return { hora: '', real: false, estimada: true, nota: 'Estimado' };
      return { hora: '', real: false, nota: estado === 'cancelled' ? '' : falta };
    };
    const cargada = demora && programado ? ms(s.scheduled_for) + demora * MIN : null, vence = promesa && Number.isFinite(promesa.vence) ? promesa.vence : null;
    const prometida = partes(vence || cargada), cerrado = ['completed', 'cancelled'].includes(estado);
    const arribo = real(s.arrived_at || s.driver_arrived_at, s.estimated_arrival_at, cerrado ? 'Sin registro' : prometida ? `Prometido ${prometida.hora}` : 'Al marcar Arribado');
    const fin = real(s.completed_at, s.estimated_finish_at, 'Al finalizar');
    let aviso = null;
    if (vence && programado && !arribo.real && !cerrado) {
      const debida = Math.round((vence - ms(s.scheduled_for)) / MIN), hora = partes(vence).hora;
      if (debida > 0 && Math.abs(debida - demora) > TOLERANCIA) aviso = { minutos: debida, texto: `${promesa.portal || 'El portal'} prometió ${hora}`, detalle: `Con la hora y la demora cargadas da ${partes(cargada || s.scheduled_for).hora}. Para llegar a la hora prometida son ${debida} min.` };
    }
    return { arribo, fin, aviso };
  }

  function nota(input, id, texto, clase) {
    let el = document.getElementById(id);
    if (!el) { el = document.createElement('small'); el.id = id; input.after(el); }
    el.className = 'osv4-hora-nota' + (clase ? ' ' + clase : '');
    if (el.textContent !== texto) el.textContent = texto;
    el.hidden = !texto;
    return el;
  }
  function pintar(id, x) {
    const input = document.getElementById(id);
    if (!input) return;
    if (!x.estimada) { if (input.value !== x.hora) input.value = x.hora; input.disabled = true; }
    input.title = x.estimada ? '' : 'Se registra solo al cambiar el Estado del servicio.';
    nota(input, id + '-nota', x.nota);
  }
  function limpiar() {
    for (const id of ['osv4-arrival', 'osv4-finish']) { const i = document.getElementById(id); if (i) { i.disabled = false; i.title = ''; } }
    for (const id of ['osv4-arrival-nota', 'osv4-finish-nota', 'osv4-delay-nota']) document.getElementById(id)?.remove();
  }
  /* La fila de la lista tiene las horas; si el servicio se abrió desde Facturación, se leen una vez. */
  function fila(w) {
    const s = O()?.service?.(w.serviceId);
    if (s) return s;
    if (!w.horasPedidas && typeof _db !== 'undefined') {
      w.horasPedidas = true;
      Promise.resolve(_db.rpc('get_operator_billing_export_rows_v1', { p_service_ids: [w.serviceId] }))
        .then(r => { const x = r?.data?.rows?.[0]; if (x) { w.horasLeidas = { status: w.serviceStatus, arrived_at: x.arrived_at, completed_at: x.completed_at }; if (O()?.S?.wizard === w) sync(w); } }).catch(() => {});
    }
    return w.horasLeidas || null;
  }
  function sync(w) {
    if (!w || !document.getElementById('osv4-arrival')) return;
    if (w.mode === 'create' || !w.serviceId || w.intakeId) return limpiar();
    if (w.busy && !w.serviceSnapshot?.status) return;
    const d = w.data || {}, f = fila(w), base = w.serviceSnapshot || {};
    const fecha = d.scheduled_for ? new Date(d.scheduled_for).toISOString() : base.scheduled_for;
    const promesa = global.AuxPedidosEntrantes?.promesaDe?.({ service_id: w.serviceId }) || null;
    const x = horas({ ...base, ...(f ? { status: f.status, arrived_at: f.arrived_at, driver_arrived_at: f.driver_arrived_at, completed_at: f.completed_at } : {}), scheduled_for: fecha, granted_delay_minutes: d.granted_delay_minutes }, promesa);
    /* Hasta saber si hay hora guardada no se dice «Sin registro». */
    if (!f && !x.arribo.real) x.arribo.nota = ''; if (!f && !x.fin.real) x.fin.nota = '';
    pintar('osv4-arrival', x.arribo); pintar('osv4-finish', x.fin);
    const demora = document.getElementById('osv4-delay');
    if (!demora) return;
    const el = nota(demora, 'osv4-delay-nota', x.aviso ? x.aviso.texto : '', 'is-aviso');
    el.title = x.aviso ? x.aviso.detalle : '';
    if (x.aviso && w.mode === 'edit' && !demora.disabled) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = `Usar ${x.aviso.minutos} min`;
      b.addEventListener('click', e => { e.preventDefault(); global.osSetServicio?.('granted_delay_minutes', x.aviso.minutos); global.OperatorServiceWorkspaceReactiveV1?.sync?.(true); });
      el.append(' ', b);
    }
  }
  /* Con la ficha abierta, la lista se sigue actualizando: si el chofer arriba o alguien finaliza, la hora aparece sola. */
  if (global.document?.addEventListener) global.document.addEventListener('auxilios:services-rendered', () => { const w = O()?.S?.wizard; if (w && !w.busy) sync(w); });
  const api = { horas, sync };
  global.AuxServicioHoras = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
