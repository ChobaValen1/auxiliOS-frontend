/* AuxiliOS · Tipos de móvil (v1)

   Un solo catálogo con los cuatro tipos de móvil, su nombre, para qué sirve y
   la imagen que se le asigna al crearlo. Lo usan el alta y la edición del
   móvil, la flota, el detalle del camión, los planes por tipo y Mantenimiento.
   Los códigos viejos (plancha, percha, asistencia) se leen como el tipo nuevo,
   así nada se rompe antes de que la base esté migrada.
   Un móvil con foto propia (trucks.foto_url) muestra esa foto en vez de la del tipo. */
(function (global) {
  'use strict';

  var LISTA = [
    { code: 'grua', label: 'Grúas', short: 'Grúa', hint: 'Plataforma, doble piso o wheel-lift', img: '/ui/trucks/grua.jpg', badge: 'cfg-badge-plancha' },
    { code: 'pickup', label: 'Pickups', short: 'Pickup', hint: 'Acceso difícil y rescate ligero', img: '/ui/trucks/pickup.jpg', badge: 'cfg-badge-asistencia' },
    { code: 'pesado', label: 'Pesados', short: 'Pesado', hint: 'Rotativas, perchas y rescate mayor', img: null, badge: 'cfg-badge-pesado' },
    { code: 'uml', label: 'Móviles de mecánica ligera', short: 'Mecánica ligera', hint: 'Utilitarios con herramientas, en el lugar', img: '/ui/trucks/uml.jpg', badge: 'cfg-badge-percha' }
  ];
  var VIEJOS = { plancha: 'grua', percha: 'grua', asistencia: 'pickup', grua_pesada: 'pesado' };
  var SIN_IMAGEN = '/ui/trucks/grua.jpg'; // hasta que Pesados tenga la suya

  function code(t) {
    var c = String(t == null ? '' : t).trim().toLowerCase();
    return VIEJOS[c] || c;
  }
  function get(t) {
    var c = code(t);
    for (var i = 0; i < LISTA.length; i++) if (LISTA[i].code === c) return LISTA[i];
    return null;
  }
  function label(t) {
    var x = get(t);
    return x ? x.label : (t ? String(t).charAt(0).toUpperCase() + String(t).slice(1) : 'Sin tipo');
  }
  function badge(t) { var x = get(t); return x ? x.badge : 'cfg-badge-tipo'; }
  // Foto propia del móvil; si no tiene, la del tipo.
  function imagen(t, fotoUrl) {
    if (fotoUrl) return String(fotoUrl);
    var x = get(t);
    return (x && x.img) || SIN_IMAGEN;
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  // Tarjetas del alta: imagen + nombre + para qué sirve.
  function tarjetas(onclickFn) {
    return LISTA.map(function (x) {
      return '<button type="button" data-nv-tipo="' + x.code + '" aria-pressed="false" onclick="' + onclickFn + '(\'' + x.code + '\')">' +
        '<img src="' + esc(x.img || SIN_IMAGEN) + '" alt="" loading="lazy" draggable="false"><b>' + esc(x.label) + '</b><small>' + esc(x.hint) + '</small></button>';
    }).join('');
  }

  global.AuxTiposMovil = { LISTA: LISTA, code: code, get: get, label: label, badge: badge, imagen: imagen, tarjetas: tarjetas };
})(typeof window !== 'undefined' ? window : globalThis);
