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
    return 'Estimada: ' + x.minutos + ' min desde el arribo, ' + (x.minutos === SIN_TRASLADO ? 'sin traslado.' : 'con la carga y el viaje.');
  }
  /* Completa el campo sin pisar lo que ya escribió el operador (al enfocarlo, el campo de fecha pierde los segundos). */
  async function completar(id, service) {
    var x = await sugerir(service), doc = global.document, input = doc && doc.getElementById(id);
    if (!input) return;
    var nota = input.closest('label').querySelector('small');
    if (!x || input.value.slice(0, 16) !== input.dataset.defaultValue.slice(0, 16)) { if (nota) nota.textContent = NOTA; return; }
    input.value = local(x.fecha); input.dataset.defaultValue = '';
    if (!nota) return;
    nota.textContent = explicar(x) + ' Corregila si sabés la hora real. ';
    var b = doc.createElement('button');
    b.type = 'button'; b.className = 'ax-finish-ahora'; b.textContent = 'Usar la hora actual'; b.disabled = input.disabled;
    b.addEventListener('click', function (ev) { ev.preventDefault(); input.value = input.dataset.defaultValue = local(new Date()); nota.textContent = NOTA; });
    nota.appendChild(b);
  }

  var seq = 0, NOTA = 'Es la hora actual. Podés cambiarla si el servicio terminó antes.';
  function field(opts) {
    opts = opts || {};
    var id = opts.id || 'osl-finish-at', now = new Date();
    if (opts.service) setTimeout(function () { completar(id, opts.service); }, 0);
    return '<label class="osl-other osl-finish-time"><span>Hora de fin</span>' +
      '<input type="datetime-local" id="' + esc(id) + '" value="' + local(now) + '" data-default-value="' + local(now) + '" step="1" required>' +
      '<small>' + (opts.service ? 'Calculando la hora de fin…' : NOTA) + '</small></label>';
  }

  function read(root, id) {
    var input = root && root.querySelector('#' + (id || 'osl-finish-at'));
    if (!input) return null;
    var d = input.value === input.dataset?.defaultValue ? new Date() : new Date(input.value);
    if (isNaN(d.getTime())) { notify('Indicá la hora de fin', 'error'); return undefined; }
    if (d.getTime() > Date.now() + 2 * 60 * 1000) { notify('La hora de fin no puede ser futura', 'error'); return undefined; }
    return d;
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
      el.innerHTML = '<form><b>Hora de fin del servicio</b><p>Revisala antes de cerrar el servicio.</p>' + field({ id: 'ax-finish-at-' + n, service: service }) +
        '<div><button type="button" data-cancel>Cancelar</button><button type="submit" class="primary">Guardar y finalizar</button></div></form>';
      doc.body.appendChild(el);
      var form = el.querySelector('form');
      function cerrar(valor) { el.remove(); doc.removeEventListener('keydown', tecla, true); resolve(valor); }
      function tecla(ev) { if (ev.key === 'Escape') { ev.preventDefault(); cerrar(null); } }
      doc.addEventListener('keydown', tecla, true);
      el.addEventListener('mousedown', function (ev) { if (ev.target === el) cerrar(null); });
      el.querySelector('[data-cancel]').addEventListener('click', function () { cerrar(null); });
      form.addEventListener('submit', function (ev) { ev.preventDefault(); var d = read(el, 'ax-finish-at-' + n); if (d) cerrar(d); });
      setTimeout(function () { var i = el.querySelector('input'); if (i) i.focus(); }, 30);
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
  global.AuxiliosFinishTime = { estimar: estimar, sugerir: sugerir, field: field, read: read, ask: ask, finalize: finalize };
})(window);
