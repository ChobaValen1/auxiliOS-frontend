/* AuxiliOS · Hora de fin al finalizar un servicio (v1)

   El arribo se marca solo cuando el chofer firma el remito; la hora de fin se marca cuando Operaciones o
   Administración finalizan el servicio. Por defecto viene una hora estimada (arribo + carga + viaje de origen a destino), porque la
   oficina suele cerrar bastante después de que el chofer terminó. Sin datos para estimar, la hora actual. Siempre se puede editar.
   · estimar(): la cuenta, sin tocar la pantalla. sugerir(): junta los datos de un servicio y la devuelve.
   · field({ service }): campo "Hora de fin" para dentro de un formulario (modal de Estado).
   · read(el) : lee y valida ese campo; devuelve la fecha o null.
   · ask()    : pregunta la hora en un cuadro chico (cierre desde Revisión del remito).
   · finalize(): guarda el cierre y la hora elegida en una única transacción. */
(function (global) {
  'use strict';

  function pad(n) { return String(n).padStart(2, '0'); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function local(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function notify(m, t) { if (typeof global.toast === 'function') global.toast(m, t || 'info'); }

  /* Minutos de carga y descarga cuando hay traslado, y de trabajo cuando no lo hay (UML). Contrastado con el arribo siguiente del mismo
     chofer (60 días): la estimación lo supera en 1 de cada 20 servicios, y ahí manda ese arribo. */
  var MIN = 60000, CARGA = 15, SIN_TRASLADO = 20;
  function hhmm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function ms(v) { return typeof v === 'number' ? v : Date.parse(v || ''); }
  /* Minutos de viaje de origen a destino. 0 = sin traslado, null = no se sabe. Tramos: base→origen, origen→destino, destino→base. */
  function viaje(s) {
    if (s.single_address) return 0;
    var t = Array.isArray(s.route_legs) ? s.route_legs : [], tramo = t.length === 3 ? t[1] : null, seg = tramo && Number(tramo.durationSeconds);
    return tramo && Number.isFinite(seg) ? seg / 60 : null;
  }
  /* { fecha, tope, minutos } o null. siguiente: arribo del mismo chofer a su próximo servicio. */
  function estimar(s, siguiente, ahora) {
    var arribo = ms(s && s.arrived_at), min = s ? viaje(s) : null;
    ahora = ahora || Date.now();
    if (!Number.isFinite(arribo) || min == null || s.driver_activated) return null;
    var minutos = min < 2 ? SIN_TRASLADO : Math.round(min) + CARGA, fin = arribo + minutos * MIN, sig = ms(siguiente), tope = Number.isFinite(sig) && sig > arribo && sig < fin;
    if (tope) fin = sig;
    if (fin >= ahora) return null;
    return { fecha: new Date(fin), tope: tope, minutos: minutos };
  }
  function siguienteArribo(s) {
    var clip = global.AuxEngancheClip, filas = (global.OperatorServices && global.OperatorServices.S && global.OperatorServices.S.services) || [];
    var chofer = function (x) { return String(x.responsible_driver_id || x.assigned_driver_id || ''); }, mio = chofer(s), desde = ms(s.arrived_at);
    /* Enganchados o con varios servicios a la vez: arriba al segundo sin haber terminado el primero. */
    if (!mio || s.driver_multi_service || (clip && clip.isChained && clip.isChained(s.service_id))) return null;
    return filas.reduce(function (min, x) {
      var a = ms(x.arrived_at);
      return String(x.service_id) !== String(s.service_id) && chofer(x) === mio && a > desde && (min == null || a < min) ? a : min;
    }, null);
  }
  /* El listado de Operaciones no trae los tramos: se piden con los datos de la ficha. Si algo falla, queda la hora actual. */
  async function sugerir(id) {
    try {
      var O = global.OperatorServices, s = O && O.service && O.service(id);
      if (!s || !s.arrived_at || s.driver_activated) return null;
      if (!s.single_address && !Array.isArray(s.route_legs) && typeof _db !== 'undefined') {
        var r = await _db.rpc('get_operator_service_handoff_context_v2', { p_service_id: id });
        if (r.error || !r.data) return null;
        s = Object.assign({}, s, { route_legs: (r.data.service || {}).route_legs });
      }
      return estimar(s, siguienteArribo(s));
    } catch (e) { return null; }
  }
  function explicar(x) {
    if (x.tope) return 'Estimada: a las ' + hhmm(x.fecha) + ' el chofer ya había arribado a otro servicio.';
    return x.minutos === SIN_TRASLADO ? 'Estimada: arribo más el trabajo, sin traslado.' : 'Estimada: arribo más la carga y el viaje.';
  }

  /* ── El campo: Arribo, lo que duró y Fin, en una línea ──
     El valor vive en un input oculto (AAAA-MM-DDTHH:MM:SS); a la vista, la hora y, si el arribo no fue hoy, el día. */
  var seq = 0, NOTA = 'Es la hora actual. Cambiala si terminó antes.';
  function dia(d) { return local(d).slice(0, 10); }
  function corto(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7); }
  function duracion(min) { var h = Math.floor(min / 60), m = min % 60; return h ? h + ' h' + (m ? ' ' + pad(m) : '') : m + ' min'; }
  /* Del arribo a hoy. Si pasó más de una semana se listan los últimos días y el del arribo. */
  function dias(arribo, ahora) {
    var hoy = new Date(ahora), lista = [], d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate(), 12), primero = Number.isFinite(arribo) ? dia(new Date(arribo)) : dia(hoy);
    for (var n = 0; n < 8 && dia(d) >= primero; n++) { lista.push(dia(d)); d.setDate(d.getDate() - 1); }
    if (lista.indexOf(primero) < 0) lista.push(primero);
    return lista;
  }
  /* '' si la hora sirve; si no, qué le pasa. */
  function problema(fin, arribo, ahora) {
    if (!Number.isFinite(fin)) return 'Escribí la hora, por ejemplo 15:30.';
    if (fin > (ahora || Date.now()) + 2 * MIN) return 'Todavía no es esa hora.';
    if (Number.isFinite(arribo) && Math.floor(fin / MIN) < Math.floor(arribo / MIN)) return 'Es anterior al arribo.';
    return '';
  }
  function field(opts) {
    opts = opts || {};
    var id = opts.id || 'osl-finish-at', now = new Date(), O = global.OperatorServices, cual = opts.service || opts.arribo;
    var s = cual && O && O.service ? O.service(cual) : null, arribo = ms(s && s.arrived_at), hay = Number.isFinite(arribo), lista = dias(arribo, now.getTime());
    if (opts.service) setTimeout(function () { completar(id, opts.service); }, 0);
    return '<div class="ax-fin" data-arribo="' + (hay ? arribo : '') + '">' +
      '<input type="hidden" id="' + esc(id) + '" value="' + local(now) + '" data-default-value="' + local(now) + '">' +
      '<div class="ax-fin-linea">' +
      (hay ? '<div class="ax-fin-punta"><span>Arribo' + (lista.length > 1 ? ' ' + corto(dia(new Date(arribo))) : '') + '</span><b>' + hhmm(new Date(arribo)) + '</b></div><div class="ax-fin-tramo"><output data-fin-duro>' + (opts.service || problema(now.getTime(), arribo) ? '' : duracion(Math.max(0, Math.floor(now / MIN) - Math.floor(arribo / MIN)))) + '</output></div>' : '') +
      '<div class="ax-fin-punta is-fin"><label for="' + esc(id) + '-hora">Hora de fin</label><div class="ax-fin-campos">' +
      (lista.length > 1 ? '<select data-fin-dia aria-label="Día de fin">' + lista.map(function (x, i) { return '<option value="' + x + '">' + (i ? corto(x) : 'Hoy') + '</option>'; }).join('') + '</select>' : '') +
      '<input type="text" id="' + esc(id) + '-hora" data-fin-hora inputmode="numeric" autocomplete="off" maxlength="5" placeholder="00:00" aria-describedby="' + esc(id) + '-nota" value="' + hhmm(now) + '"></div></div></div>' +
      '<p class="ax-fin-nota" id="' + esc(id) + '-nota" aria-live="polite"><span data-fin-nota>' + (opts.service ? 'Calculando la hora de fin…' : NOTA) + '</span></p></div>';
  }
  function partes(caja) { return { valor: caja.querySelector('input[type="hidden"]'), hora: caja.querySelector('[data-fin-hora]'), dia: caja.querySelector('[data-fin-dia]'), nota: caja.querySelector('.ax-fin-nota'), duro: caja.querySelector('[data-fin-duro]'), arribo: caja.dataset.arribo === '' ? NaN : Number(caja.dataset.arribo) }; }
  /* mostrar el error sólo cuando la hora está completa: mientras escribe, no se lo reta. */
  function repasar(caja, avisar) {
    var x = partes(caja), fin = ms(x.valor.value), mal = problema(fin, x.arribo), completo = Number.isFinite(fin);
    if (x.duro) { x.duro.textContent = mal ? '' : duracion(Math.max(0, Math.floor(fin / MIN) - Math.floor(x.arribo / MIN))); }
    if (mal && (avisar || completo)) { x.nota.classList.add('is-mal'); x.nota.textContent = mal; x.hora.setAttribute('aria-invalid', 'true'); }
    else if (x.nota.classList.contains('is-mal')) { x.nota.classList.remove('is-mal'); x.nota.textContent = ''; x.hora.removeAttribute('aria-invalid'); }
    return mal;
  }
  function anotar(caja, texto, ahora) {
    var x = partes(caja);
    x.nota.classList.remove('is-mal'); x.hora.removeAttribute('aria-invalid'); x.nota.textContent = texto;
    if (!ahora) return;
    var b = global.document.createElement('button');
    b.type = 'button'; b.textContent = 'Usar la hora actual'; b.setAttribute('data-fin-ahora', '');
    x.nota.append(' ', b);
  }
  function poner(caja, d, esAhora) {
    var x = partes(caja), v = local(d);
    x.valor.value = v; x.valor.dataset.defaultValue = esAhora ? v : '';
    x.hora.value = hhmm(d); if (x.dia) x.dia.value = v.slice(0, 10);
    repasar(caja);
  }
  function escribir(caja) {
    var x = partes(caja), m = /^(\d{1,2}):(\d{2})$/.exec(x.hora.value), bien = m && +m[1] < 24 && +m[2] < 60;
    x.valor.dataset.defaultValue = '';
    x.valor.value = bien ? (x.dia ? x.dia.value : dia(new Date())) + 'T' + pad(+m[1]) + ':' + m[2] + ':00' : '';
    if (!x.nota.classList.contains('is-mal')) x.nota.textContent = '';
    repasar(caja);
  }
  /* Completa el campo sin pisar lo que ya escribió el operador. */
  async function completar(id, service) {
    var x = await sugerir(service), input = global.document && global.document.getElementById(id), caja = input && input.closest('.ax-fin');
    if (!caja) return;
    if (!input.dataset.defaultValue) return;
    if (!x) { anotar(caja, NOTA); return repasar(caja); }
    poner(caja, x.fecha); anotar(caja, explicar(x), true);
  }
  if (global.document && global.document.addEventListener) {
    var doc0 = global.document, cajaDe = function (ev, sel) { var t = ev.target; return t && t.closest && t.closest(sel) ? t.closest('.ax-fin') : null; };
    doc0.addEventListener('input', function (ev) {
      var caja = cajaDe(ev, '[data-fin-hora]'); if (!caja) return;
      var h = ev.target;
      if (!String(ev.inputType || '').startsWith('delete')) { var n = h.value.replace(/[^\d:]/g, ''); if (/^\d{3,4}$/.test(n) && (n.length === 4 || +n.slice(0, 2) > 23)) n = n.length === 4 ? n.slice(0, 2) + ':' + n.slice(2) : n.slice(0, 1) + ':' + n.slice(1); h.value = n; }
      escribir(caja);
    });
    doc0.addEventListener('change', function (ev) { var caja = cajaDe(ev, '[data-fin-dia]'); if (caja) return escribir(caja); caja = cajaDe(ev, '[data-fin-hora]'); if (caja) repasar(caja, true); });
    doc0.addEventListener('focusin', function (ev) { if (cajaDe(ev, '[data-fin-hora]')) ev.target.select(); });
    doc0.addEventListener('click', function (ev) { var caja = cajaDe(ev, '[data-fin-ahora]'); if (!caja) return; ev.preventDefault(); poner(caja, new Date(), true); anotar(caja, NOTA); partes(caja).hora.focus(); });
  }

  function read(root, id) {
    var input = root && root.querySelector('#' + (id || 'osl-finish-at'));
    if (!input) return null;
    var d = input.value && input.value === input.dataset?.defaultValue ? new Date() : new Date(input.value), caja = input.closest ? input.closest('.ax-fin') : null;
    var arribo = caja ? partes(caja).arribo : NaN, mal = problema(d.getTime(), arribo);
    if (mal) { if (caja) { repasar(caja, true); partes(caja).hora.focus(); } notify('Hora de fin: ' + mal.charAt(0).toLowerCase() + mal.slice(1), 'error'); return undefined; }
    /* El mismo minuto que el arribo: la base compara con segundos. */
    return Number.isFinite(arribo) && d.getTime() < arribo ? new Date(arribo) : d;
  }

  /* Devuelve una promesa: la fecha elegida o null si cancela. */
  function ask(service) {
    return new Promise(function (resolve) {
      var doc = global.document, n = ++seq;
      var el = doc.createElement('div');
      el.id = 'ax-finish-ask';
      el.className = 'ax-finish-ask';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', 'Hora de fin');
      el.innerHTML = '<form><b>¿A qué hora terminó?</b>' + field({ id: 'ax-finish-at-' + n, service: service }) +
        '<div><button type="button" data-cancel>Cancelar</button><button type="submit" class="primary">Finalizar servicio</button></div></form>';
      doc.body.appendChild(el);
      var form = el.querySelector('form');
      function cerrar(valor) { el.remove(); doc.removeEventListener('keydown', tecla, true); resolve(valor); }
      function tecla(ev) { if (ev.key === 'Escape') { ev.preventDefault(); cerrar(null); } }
      doc.addEventListener('keydown', tecla, true);
      el.addEventListener('mousedown', function (ev) { if (ev.target === el) cerrar(null); });
      el.querySelector('[data-cancel]').addEventListener('click', function () { cerrar(null); });
      form.addEventListener('submit', function (ev) { ev.preventDefault(); var d = read(el, 'ax-finish-at-' + n); if (d) cerrar(d); });
      setTimeout(function () { var i = el.querySelector('[data-fin-hora]'); if (i) i.focus(); }, 30);
    });
  }

  async function finalize(serviceId, date, mode, payload) {
    if (!date || isNaN(date.getTime())) throw new Error('Indicá la hora de fin');
    var client = typeof _db !== 'undefined' ? _db : null;
    if (!client) throw new Error('La sesión no está disponible');
    return client.rpc('finalize_operator_service_at_v1_km_v1', {
      p_service_id: serviceId, p_finished_at: date.toISOString(),
      p_mode: mode, p_payload: payload || {}
    });
  }
  global.AuxiliosFinishTime = { estimar: estimar, problema: problema, sugerir: sugerir, field: field, read: read, ask: ask, finalize: finalize };
})(window);
