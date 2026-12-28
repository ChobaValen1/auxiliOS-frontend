/* AuxiliOS · Carga de combustible: dice en cada campo si el dato salió del ticket o si falta.
   Lo llama sigma.js al leer el ticket, al calcular el total y al abrir el formulario. */
(function (root) {
  'use strict';
  var OBLIGATORIOS = { 'cb-litros': 1, 'cb-precio': 1, 'cb-km': 1 };

  /* 'ticket': lo completó la lectura y nadie lo tocó. 'falta': hay ticket y el campo sigue vacío. */
  function estado(id, valor, leidos, hayTicket) {
    var v = String(valor || '').trim();
    if (v) return leidos && leidos[id] === valor ? 'ticket' : '';
    return hayTicket && OBLIGATORIOS[id] ? 'falta' : '';
  }
  function pintar() {
    var doc = root.document, modal = doc && doc.getElementById('modal-combustible');
    if (!modal || !modal.querySelectorAll) return;
    var leyendo = !!modal.querySelector('.is-leyendo');
    modal.querySelectorAll('.fuel-estado').forEach(function (marca) {
      var id = marca.getAttribute('data-campo'), campo = doc.getElementById(id);
      var e = leyendo ? '' : estado(id, campo && campo.value, root._fuelLeidos, !!root._fuelTicketFile);
      marca.textContent = e === 'ticket' ? 'Del ticket' : e === 'falta' ? 'Falta' : '';
      marca.closest('.fuel-field').setAttribute('data-estado', e);
    });
  }
  if (root.document && root.document.addEventListener) {
    root.document.addEventListener('input', function (ev) { if (ev.target && ev.target.closest && ev.target.closest('#modal-combustible')) pintar(); });
    // Al salir del km se muestra con puntos de miles, como en el tablero: 212800 → 212.800.
    root.document.addEventListener('focusout', function (ev) {
      if (!ev.target || ev.target.id !== 'cb-km') return;
      var N = root.AuxFuelNumbers, km = N && N.km(ev.target.value);
      if (km) ev.target.value = N.miles(km);
    });
  }
  root.AuxCargaCampos = { pintar: pintar, estado: estado };
  if (typeof module === 'object' && module.exports) module.exports = root.AuxCargaCampos;
})(typeof window !== 'undefined' ? window : globalThis);
