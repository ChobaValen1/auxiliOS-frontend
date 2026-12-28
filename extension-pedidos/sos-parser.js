/* AuxiliOS · Pedidos entrantes · lector de la página de SOS (Tráfico Web).
   Sólo lee el documento que recibe: no hace clics ni envía formularios. Copia los datos tal como
   están escritos; lo que la página no muestra queda vacío. */
(function (global) {
  'use strict';

  const limpio = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const clave = v => limpio(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[:.*]/g, '').replace(/\s*\/\s*/g, ' / ').trim();
  const NUMERO = /^\d{12,16}$/;

  /* Etiqueta del portal → dato de AuxiliOS. «zona» se separa cuando viene en la misma celda. */
  const CAMPOS = {
    'patente': 'patente', 'marca': 'vehiculo', 'marca / modelo': 'vehiculo', 'vehiculo': 'vehiculo', 'color': 'color',
    'localidad / zona origen': 'origen_localidad', 'localidad / zona destino': 'destino_localidad',
    'lugar del servicio': 'origen', 'destino': 'destino', 'lugar de destino': 'destino',
    'telefono del cliente': 'telefono', 'telefono': 'telefono', 'titular': 'cliente', 'cliente': 'cliente', 'socio': 'cliente',
    'diagnostico': 'diagnostico', 'movil necesario': 'movil', 'importe a cobrar': 'importe', 'peaje': 'peaje', 'observaciones': 'observaciones'
  };

  function valorCelda(celda) {
    const partes = [...celda.querySelectorAll('span')].filter(s => !s.querySelector('span')).map(s => limpio(s.textContent)).filter(Boolean);
    return partes.length > 1 ? partes.join(' · ') : limpio(celda.textContent);
  }

  /* Grilla de servicios: se ubica por sus títulos, no por la posición. null = la página no la tiene (sesión cerrada u otra pantalla). */
  function leerGrilla(doc) {
    for (const tabla of doc.querySelectorAll('table')) {
      const filas = [...tabla.rows];
      const cabecera = filas[0] && [...filas[0].cells].map(c => clave(c.textContent));
      if (!cabecera || cabecera[0] !== 'servicio' || !cabecera.includes('derivado')) continue;
      const col = nombre => cabecera.indexOf(nombre);
      const texto = (fila, nombre) => { const i = col(nombre); return i < 0 || !fila.cells[i] ? '' : limpio(fila.cells[i].textContent); };
      return filas.slice(1).map(fila => {
        const boton = fila.cells[0] && fila.cells[0].querySelector('input,button,a');
        const numero = limpio(boton ? (boton.value || boton.textContent) : fila.cells[0] && fila.cells[0].textContent);
        if (!NUMERO.test(numero)) return null;
        return {
          numero, derivado: texto(fila, 'derivado'), diagnostico: texto(fila, 'diagnostico'), zona: texto(fila, 'zona'),
          prioridad: texto(fila, 'prioridad'), estado: texto(fila, 'estado'), programado: texto(fila, 'programado')
        };
      }).filter(Boolean);
    }
    return null;
  }

  /* Detalle del servicio que el operador tiene abierto. Sin número no se usa: no se sabe de quién es. */
  function leerDetalle(doc) {
    const datos = {};
    let numero = '';
    for (const celda of doc.querySelectorAll('td,th')) {
      if (celda.querySelector('table')) continue;
      const texto = limpio(celda.textContent);
      const n = texto.match(/^(?:N[°º.]*\s*(?:de\s*)?)?Servicio\s*:\s*(\d{12,16})$/i);
      if (n) { numero = n[1]; continue; }
      if (/^servicio\s*:$/i.test(texto)) {
        const v = limpio(celda.nextElementSibling && celda.nextElementSibling.textContent);
        if (NUMERO.test(v)) numero = v;
        continue;
      }
      if (!/:$/.test(texto) || texto.length > 40) continue;
      const campo = CAMPOS[clave(texto)], sig = celda.nextElementSibling;
      if (!campo || !sig || sig.querySelector('table')) continue;
      const valor = valorCelda(sig);
      if (valor && !/:$/.test(valor) && !datos[campo]) datos[campo] = valor.slice(0, 300);
    }
    return numero ? { numero, datos } : null;
  }

  /* El número de SOS empieza con la fecha (AAAAMMDD) y la grilla trae la hora. */
  function derivadoISO(numero, hora) {
    const f = String(numero).match(/^(\d{4})(\d{2})(\d{2})/), h = String(hora || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!f || !h) return null;
    const iso = `${f[1]}-${f[2]}-${f[3]}T${h[1].padStart(2, '0')}:${h[2]}:00-03:00`;
    return Number.isNaN(Date.parse(iso)) ? null : iso;
  }

  /* Un dato nuevo pisa al viejo; uno vacío nunca borra lo que ya se leyó. */
  function unir(viejo, nuevo) {
    const r = { ...(viejo || {}) };
    for (const [k, v] of Object.entries(nuevo || {})) if (v !== '' && v != null) r[k] = v;
    return r;
  }

  const api = { leerGrilla, leerDetalle, derivadoISO, unir };
  global.AuxSosParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
