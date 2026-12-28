/* AuxiliOS · Pedidos entrantes · lector de «Asistencias en curso» de Wayla. Sólo lee el documento que recibe.
   Se escribió con los títulos de la tabla, sin ningún pedido a la vista: lo que no se reconoce queda vacío. */
(function (global) {
  'use strict';
  const PORTAL = 'WAYLA';
  const limpio = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const valor = v => { const t = limpio(v); return /^[—-]*$/.test(t) ? '' : t; };
  const clave = v => limpio(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  function fecha(t) {
    const m = limpio(t).match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})\D+(\d{1,2}):(\d{2})/);
    if (!m) return null;
    const dos = x => x.padStart(2, '0'), iso = `${m[3].length === 2 ? '20' + m[3] : m[3]}-${dos(m[2])}-${dos(m[1])}T${dos(m[4])}:${m[5]}:00-03:00`;
    return Number.isNaN(Date.parse(iso)) ? null : iso;
  }
  /* Patentes argentinas: AB123CD, ABC123 y las de moto. */
  const PATENTE = /\b([A-Z]{2}[ -]?\d{3}[ -]?[A-Z]{2}|[A-Z]{3}[ -]?\d{3}|[A-Z]\d{3}[A-Z]{3}|\d{3}[A-Z]{3})\b/;
  /* «Calle 7 850, La Plata, Buenos Aires» */
  function lugar(t) { const p = valor(t).split(',').map(limpio).filter(Boolean); return { calle: p[0] || '', localidad: (p[1] || '').replace(/^[A-Z]\d{4}[A-Z]{0,3}\s+/, '') }; }

  function pedido(c) {
    const numero = limpio(c.orden).replace(/^(orden|n[°º])\s*/i, '').replace(/^#/, '');
    if (!/^[0-9A-Za-z-]{4,30}$/.test(numero)) return null;
    const auto = valor(c.vehiculo), pat = auto.toUpperCase().match(PATENTE), desde = lugar(c.origen), hasta = lugar(c.destino);
    const datos = {
      estado: valor(c.estado), patente: pat ? pat[1].replace(/[^0-9A-Z]/g, '') : '', vehiculo: pat ? limpio(auto.replace(new RegExp(pat[1], 'i'), '').replace(/[()·|]|\s-\s*$/g, ' ')) : auto,
      origen: desde.calle, origen_localidad: desde.localidad, destino: hasta.calle, destino_localidad: hasta.localidad,
      diagnostico: valor(c.tipodeasistencia), kms: valor(c.km).replace(/\s*km\.?$/i, ''), completo: desde.calle ? 'si' : ''
    };
    for (const k of Object.keys(datos)) { if (!datos[k]) delete datos[k]; else datos[k] = datos[k].slice(0, 500); }
    return { portal: PORTAL, numero, derivado: fecha(c.creacion), datos };
  }
  /* null = no se está viendo «Asistencias en curso». El historial no sirve: son pedidos terminados. */
  function leerLista(doc) {
    if (![...doc.querySelectorAll('h1,h2,h3,h4,p,span,div')].some(x => !x.children.length && /^asistencias en curso$/i.test(limpio(x.textContent)))) return null;
    for (const tabla of doc.querySelectorAll('table')) {
      const titulos = [...tabla.querySelectorAll('th')].map(x => clave(x.textContent));
      if (!['orden', 'origen', 'destino', 'estado'].every(x => titulos.includes(x))) continue;
      return [...tabla.querySelectorAll('tbody tr')].map(f => (f.cells.length === titulos.length ? pedido(Object.fromEntries(titulos.map((t, i) => [t, f.cells[i].textContent]))) : null)).filter(Boolean);
    }
    return null;
  }
  const api = { PORTAL, leerLista, pedido, fecha };
  global.AuxWaylaParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
