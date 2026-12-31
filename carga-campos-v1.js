/* AuxiliOS · Carga de combustible paso a paso: escanear el ticket, preguntar de a uno lo que el ticket
   no trae y mostrar el resumen. Los campos son siempre los mismos (#cb-…): cada paso muestra el suyo.
   sigma.js lee, valida y guarda; acá se decide qué se ve. */
(function (root) {
  'use strict';
  var CAMPOS = ['cb-fecha', 'cb-litros', 'cb-precio', 'cb-km'];
  var actual = 'escanear', pasos = [], metodo = '', app = '', pintando = false, totalAntes = '$0', mesVisto = null;
  var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  var doc = root.document, $ = function (id) { return doc.getElementById(id); };
  var valor = function (id) { return String(($(id) || {}).value || '').trim(); };

  /* Lo que hay que preguntar, en orden. valores: { 'cb-litros': '63,62', … } */
  function faltantes(valores, pago, conApp) {
    var lista = CAMPOS.filter(function (id) { return !String(valores[id] || '').trim(); });
    if (!pago || (pago === 'app' && !conApp)) lista.push('cb-pay');
    return lista;
  }
  /* Revisa un solo dato antes de avanzar. guardarCombustible() vuelve a revisar todo. */
  function revisar(id, texto, N, ultimoKm, hoy, jornada) {
    var t = String(texto || '').trim(), n;
    if (id === 'cb-fecha') return !t ? { msg: 'Elegí la fecha del ticket' } : t > hoy ? { msg: 'La fecha no puede ser posterior a hoy' } : null;
    if (id === 'cb-litros') {
      n = N.decimal(t, 'litros');
      return !n || n <= 0 ? { msg: 'Ingresá los litros cargados' } : n > 5000 ? { msg: 'Los litros ingresados parecen incorrectos (máx. 5000)' } : null;
    }
    if (id === 'cb-precio') {
      n = N.decimal(t, 'importe');
      if (!n || n <= 0) return { msg: 'Ingresá el precio por litro' };
      var raro = N.revisarPrecio(n);
      return raro.error ? { msg: raro.error } : null;
    }
    if (id === 'cb-km') {
      n = N.km(t);
      if (!t || !n || n <= 0) return { msg: 'Ingresá el kilometraje del tablero' };
      if (jornada) { var fuera = N.revisarKmJornada(n, jornada); return fuera.error ? { msg: fuera.error } : null; }
      var odo = N.revisarOdometro(n, ultimoKm);
      if (odo.error) return { msg: odo.error };
      if (odo.bloquea) return { msg: odo.aviso + ' Poné el mismo odómetro que usás en la jornada. Si el de la jornada está mal, avisá a Administración.' };
      return odo.aviso ? { msg: odo.aviso + ' Fijate en el tablero.', confirmar: n } : null;
    }
    return null;
  }
  /* Días del mes para el calendario: huecos hasta el primer lunes y { iso, dia, futuro }. */
  function diasDelMes(anio, mes, hoy) {
    var dos = function (n) { return (n < 10 ? '0' : '') + n; };
    var huecos = (new Date(anio, mes, 1).getDay() + 6) % 7, total = new Date(anio, mes + 1, 0).getDate(), lista = [];
    for (var h = 0; h < huecos; h++) lista.push(null);
    for (var d = 1; d <= total; d++) { var iso = anio + '-' + dos(mes + 1) + '-' + dos(d); lista.push({ iso: iso, dia: d, futuro: iso > hoy }); }
    return lista;
  }
  /* mover: -1 o 1 mes; sin mover, se abre en la fecha cargada o en hoy. */
  function calendario(mover) {
    var caja = $('cb-calendario'), hoy = _fuelHoy(), elegida = valor('cb-fecha'), base = (elegida || hoy).split('-');
    if (!mover || !mesVisto) mesVisto = [+base[0], +base[1] - 1];
    else { var m = new Date(mesVisto[0], mesVisto[1] + mover, 1); mesVisto = [m.getFullYear(), m.getMonth()]; }
    var ultimo = mesVisto[0] + '-' + ('0' + (mesVisto[1] + 1)).slice(-2) >= hoy.slice(0, 7);
    var nombre = MESES[mesVisto[1]] + ' ' + mesVisto[0];
    caja.innerHTML = '<div class="cc-mes"><button type="button" data-mes="-1" aria-label="Mes anterior"></button><strong aria-live="polite">' + nombre + '</strong><button type="button" data-mes="1" aria-label="Mes siguiente"' + (ultimo ? ' disabled' : '') + '></button></div>'
      + '<div class="cc-dias">' + ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(function (d) { return '<span aria-hidden="true">' + d + '</span>'; }).join('')
      + diasDelMes(mesVisto[0], mesVisto[1], hoy).map(function (d) {
        return !d ? '<span></span>' : '<button type="button" data-dia="' + d.iso + '" aria-label="' + d.dia + ' de ' + nombre + (d.iso === hoy ? ', hoy' : '') + '" aria-pressed="' + (d.iso === elegida) + '"' + (d.iso === hoy ? ' class="hoy"' : '') + (d.futuro ? ' disabled' : '') + '>' + d.dia + '</button>';
      }).join('') + '</div>';
  }
  function elegirDia(iso) {
    var campo = $('cb-fecha');
    campo.value = iso;
    campo.dispatchEvent(new Event('input', { bubbles: true })); // guarda el borrador y marca que la eligió el chofer
    $('cb-calendario').querySelectorAll('[data-dia]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-dia') === iso)); });
    setTimeout(function () { if (actual === 'cb-fecha' && valor('cb-fecha') === iso) siguiente(); }, 260); // se ve la elección y avanza
  }
  function pregunta(paso) {
    var N = root.AuxFuelNumbers, l = root._fuelLectura || {}, litros = valor('cb-litros');
    var jornada = paso === 'cb-km' ? _fuelJornadaRef(false) : null, ultimo = jornada ? jornada.ultimo : Number(_truckActual && _truckActual.current_km) || 0;
    switch (paso) {
      case 'escanear': return ['Empezá por el ticket', $('cb-scan-hint').textContent];
      case 'leyendo': return ['Leyendo el ticket', 'Tarda unos segundos.'];
      case 'cb-fecha': return ['¿De qué día es el ticket?', valor('cb-fecha') ? 'Tocá el día.' : 'No pudimos leer la fecha. Tocá el día.'];
      case 'cb-litros': return ['¿Cuántos litros cargaste?', 'Fijate en el ticket.'];
      case 'cb-precio': return ['¿Cuánto salió el litro?', (l.tipo === 'ypf_ruta' ? 'Tu ticket no lo trae. ' : '') + (litros ? 'Cargaste ' + litros + ' L.' : '')];
      case 'cb-km': return ['¿Cuántos km marca el tablero?', 'Miralo en el tablero, no en el ticket. ' + (ultimo ? (jornada && !jornada.cerrada ? 'Arrancaste en ' : 'Último registro: ') + N.miles(ultimo) + ' km.' : '')];
      case 'cb-pay': return ['¿Cómo pagaste?', ''];
      default: return ['', ''];
    }
  }

  function ir(paso, sentido) {
    var modal = $('modal-combustible'), antes = actual, M = root.AuxCargaMovimiento;
    var previa = M && antes !== paso ? M.foto(antes) : null;
    actual = paso;
    modal.setAttribute('data-paso', paso);
    modal.classList.toggle('cc-leido', !!root._fuelLectura); // lo que falta ya lo pregunta cada paso
    var texto = pregunta(paso), caja = $('cb-pregunta');
    caja.querySelector('h2').textContent = texto[0]; caja.querySelector('p').textContent = texto[1];
    var i = pasos.indexOf(paso), avance = $('cb-avance');
    avance.innerHTML = i < 0 ? '' : pasos.map(function (_, k) { return '<i' + (k <= i ? ' class="on"' : '') + '></i>'; }).join('');
    if (paso === 'cb-fecha') calendario();
    if (paso === 'resumen') { var km = root.AuxFuelNumbers.km(valor('cb-km')); if (km) $('cb-km').value = root.AuxFuelNumbers.miles(km); }
    if (paso === 'resumen' && root._fuelLectura) { // los avisos que siguen valiendo después de completar
      var estado = $('cb-scan-status'), avisos = root._fuelLectura.avisos || [];
      estado.textContent = avisos.join(' '); estado.style.display = avisos.length ? 'block' : 'none';
    }
    pintar();
    if (antes === paso) return;
    if (typeof _modalError === 'function') _modalError('cb-error', '');
    modal.querySelector('.modal-body').scrollTop = 0;
    var espera = M && modal.classList.contains('open') ? M.paso(previa, paso, sentido || 1) : 0;
    var campo = CAMPOS.indexOf(paso) >= 0 && paso !== 'cb-fecha' && $(paso);
    if (!campo) return;
    // Con un toque el foco va ya (el iPhone sólo abre el teclado así); después de leer, cuando la foto deja ver el campo.
    var enfocar = function () { if (actual === paso) { try { campo.focus({ preventScroll: true }); } catch (e) { /* no crítico */ } } };
    if (espera > 300) setTimeout(enfocar, espera); else enfocar();
  }
  function siguiente() {
    var i = pasos.indexOf(actual);
    if (i < 0) return;
    var error = actual === 'cb-pay'
      ? (!metodo ? { msg: 'Elegí cómo pagaste' } : metodo === 'app' && !app ? { msg: 'Elegí la app' } : null)
      : revisar(actual, valor(actual), root.AuxFuelNumbers, _truckActual && _truckActual.current_km, _fuelHoy(), actual === 'cb-km' ? _fuelJornadaRef() : null);
    if (error && !(error.confirmar && _fuelKmConfirmado === error.confirmar)) {
      _modalError('cb-error', error.msg, { fijo: true });
      if (root.AuxCargaMovimiento) root.AuxCargaMovimiento.error(actual);
      if (error.confirmar) { _fuelKmConfirmado = error.confirmar; $('cb-siguiente').textContent = 'Está bien, seguir'; }
      return;
    }
    $('cb-siguiente').textContent = 'Siguiente';
    var sigue = i + 1;
    if (pasos[sigue] === 'cb-km' && _fuelKmAuto && valor('cb-km') === _fuelKmAuto) sigue++; // lo completó la jornada de esa fecha
    ir(pasos[sigue] || 'resumen', 1);
  }
  function atras() {
    var i = pasos.indexOf(actual);
    $('cb-siguiente').textContent = 'Siguiente';
    if (i > 0) ir(pasos[i - 1], -1);
  }
  function empezar() { pasos = []; metodo = ''; app = ''; $('cb-siguiente').textContent = 'Siguiente'; $('cb-km').placeholder = '0'; ir('escanear'); }

  /* selectPayBtn y selectAppBtn avisan qué se eligió. */
  function pago(m, nombre) {
    metodo = m; app = nombre;
    var et = $('cb-nombre-app'); if (et) et.textContent = m === 'app' && nombre ? nombre : 'App';
  }

  /* Pone la pantalla al día con lo cargado: tamaño de los números, centavos y el paso que toca. */
  function pintar() {
    var modal = doc && $('modal-combustible');
    if (!modal || !modal.querySelectorAll || modal.classList.contains('cm-cerrando')) return; // ya se guardó: se está yendo
    ['cb-litros', 'cb-precio', 'cb-km'].forEach(function (id) {
      var el = $(id); if (el) el.style.setProperty('--n', Math.max((el.value || el.placeholder).length, 1));
    });
    var total = $('cb-total'), texto = total.textContent, partes = texto.split(',');
    total.innerHTML = ''; total.append(partes[0]);
    if (partes[1]) { var c = doc.createElement('small'); c.textContent = ',' + partes[1]; total.append(c); }
    modal.classList.toggle('cc-sin-fecha', !valor('cb-fecha'));
    modal.classList.toggle('cc-sin-total', !/[1-9]/.test(total.textContent));
    if (root.AuxCargaMovimiento && totalAntes !== texto) root.AuxCargaMovimiento.cifras(total, totalAntes);
    totalAntes = texto;
    if (pintando) return;
    pintando = true;
    try {
      var leyendo = !!modal.querySelector('#cb-scan-btn.is-leyendo');
      if (!root._fuelTicketFile) { if (actual !== 'escanear') ir('escanear'); else $('cb-pregunta').querySelector('p').textContent = $('cb-scan-hint').textContent; }
      else if (leyendo) { if (actual !== 'leyendo') ir('leyendo'); }
      else if (actual === 'escanear' || actual === 'leyendo') {
        pasos = faltantes(CAMPOS.reduce(function (o, id) { o[id] = valor(id); return o; }, {}), metodo, app);
        ir(pasos[0] || 'resumen');
      }
    } finally { pintando = false; }
  }

  if (doc && doc.addEventListener) {
    var enModal = function (ev) { return ev.target && ev.target.closest && ev.target.closest('#modal-combustible'); };
    doc.addEventListener('input', function (ev) { if (enModal(ev)) { $('cb-siguiente').textContent = 'Siguiente'; pintar(); } });
    doc.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target.tagName === 'INPUT' && enModal(ev) && pasos.indexOf(actual) >= 0) { ev.preventDefault(); siguiente(); }
    });
    doc.addEventListener('click', function (ev) {
      if (!enModal(ev)) return;
      var dia = ev.target.closest('#cb-calendario button');
      if (dia && !dia.disabled) { if (dia.dataset.dia) elegirDia(dia.dataset.dia); else calendario(+dia.dataset.mes); return; }
      var boton = ev.target.closest('.fuel-pay button, .app-btn2');
      if (!boton || boton.disabled) return;
      if (actual === 'resumen' && boton.id === 'cb-app') { pasos = ['cb-pay']; ir('cb-pay'); } // hay que elegir cuál
      else if (actual === 'cb-pay' && boton.id !== 'cb-app') setTimeout(function () { if (actual === 'cb-pay') siguiente(); }, 220); // se ve la elección y avanza
    });
    // En el resumen, tocar la fecha abre el calendario en vez del campo para escribirla.
    doc.addEventListener('click', function (ev) {
      if (actual !== 'resumen' || !enModal(ev) || !ev.target.closest('.fuel-fecha') || $('cb-fecha').disabled) return;
      ev.preventDefault(); ev.stopPropagation(); pasos = ['cb-fecha']; ir('cb-fecha');
    }, true);
    // Al salir del km se muestra con puntos de miles, como en el tablero: 212800 → 212.800.
    doc.addEventListener('focusout', function (ev) {
      if (!ev.target || ev.target.id !== 'cb-km') return;
      var N = root.AuxFuelNumbers, km = N && N.km(ev.target.value);
      if (km) { ev.target.value = N.miles(km); pintar(); }
    });
    // Con el teclado abierto, el botón queda justo arriba de las teclas.
    var vv = root.visualViewport;
    if (vv) {
      var ajustar = function () {
        var m = $('modal-combustible'); if (!m) return;
        m.style.setProperty('--cc-alto', vv.height + 'px'); m.style.setProperty('--cc-arriba', vv.offsetTop + 'px');
      };
      vv.addEventListener('resize', ajustar); vv.addEventListener('scroll', ajustar);
    }
  }
  root.AuxCargaCampos = { pintar: pintar, empezar: empezar, siguiente: siguiente, atras: atras, pago: pago, faltantes: faltantes, revisar: revisar, diasDelMes: diasDelMes, paso: function () { return actual; } };
  if (typeof module === 'object' && module.exports) module.exports = root.AuxCargaCampos;
})(typeof window !== 'undefined' ? window : globalThis);
