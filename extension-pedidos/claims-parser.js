/* AuxiliOS · Pedidos entrantes · lector de «Asistencias» de 24siete (Claims Services). Sólo lee el documento que recibe. */
(function (global) {
  'use strict';
  const PORTAL = '24SIETE';
  const limpio = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const valor = v => { const t = limpio(v); return /^[—-]*$/.test(t) ? '' : t; };
  const clave = v => limpio(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');

  /* Lo que se ve en la celda, un renglón por texto. El globo de ayuda va aparte: también está en la página. */
  function renglones(celda) {
    const r = [];
    (function bajar(n) {
      for (const h of n.childNodes) {
        if (h.nodeType === 3) { const t = limpio(h.textContent); if (t) r.push(t); }
        else if (h.nodeType === 1 && !h.classList.contains('dropdown-menu')) bajar(h);
      }
    })(celda);
    return r;
  }
  /* «CALLE 8 776», «GUERNICA», «(BUENOS AIRES)». Una esquina viene con altura 0. */
  function lugar(celda) {
    const r = renglones(celda).filter(x => valor(x));
    if (!r.length) return {};
    const globo = celda.querySelector('.dropdown-menu'), g = globo ? limpio(globo.textContent).match(/Direcci[oó]n (?:Origen|Destino):?\s*(.+?)\s*Localidad:/i) : null;
    return { calle: r[0].replace(/\s+0$/, ''), localidad: r[1] || '', provincia: (r[2] || '').replace(/[()]/g, ''), mapa: g ? g[1].replace(/[,\s]+$/, '') : '' };
  }
  function fecha(t) {
    const m = limpio(t).match(/(\d{2})\/(\d{2})\/(\d{4})\D+(\d{2}:\d{2})/), iso = m ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}:00-03:00` : '';
    return iso && !Number.isNaN(Date.parse(iso)) ? iso : null;
  }

  function pedido(c, solapa) {
    const numero = limpio(c.id && c.id.textContent);
    if (!/^\d{4,12}$/.test(numero)) return null;
    const auto = limpio(renglones(c.vehiculo).join(' ')), p = auto.match(/^(.*?)\s*\(([^()]*)\)\s*$/), desde = lugar(c.origen), hasta = lugar(c.destino);
    const aseguradora = valor(c.aseguradora && c.aseguradora.textContent), poliza = valor(c.poliza && c.poliza.textContent);
    const estado = renglones(c.estado)[0] || solapa;
    const datos = {
      estado, patente: p ? p[2].replace(/[^0-9A-Za-z]/g, '').toUpperCase() : '', vehiculo: valor((p ? p[1] : auto).replace(/\s+-\s+/, ' ')),
      origen: desde.calle, origen_localidad: desde.localidad, origen_provincia: desde.provincia,
      destino: hasta.calle, destino_localidad: hasta.localidad, destino_provincia: hasta.provincia,
      cliente: valor(c.asegurado && c.asegurado.textContent),
      // Sin destino y con el ícono de herramientas: se resuelve en el lugar.
      tipo: c.estado.querySelector('.fa-screwdriver-wrench') && !hasta.calle ? 'Mecánica ligera' : c.estado.querySelector('.fa-truck-pickup') ? 'Acarreo' : '',
      referencia: [desde.mapa && 'Origen en el mapa de 24siete: ' + desde.mapa, hasta.mapa && 'Destino en el mapa de 24siete: ' + hasta.mapa].filter(Boolean).join('. '),
      observaciones: [aseguradora && 'Aseguradora: ' + aseguradora, poliza && 'Póliza: ' + poliza].filter(Boolean).join('. '), completo: desde.calle ? 'si' : ''
    };
    for (const k of Object.keys(datos)) { if (!datos[k]) delete datos[k]; else datos[k] = datos[k].slice(0, 500); }
    return { portal: PORTAL, numero, derivado: c.fechaservicio ? fecha(renglones(c.fechaservicio).join(' ')) : null, datos };
  }

  /* 'cotizar', 'confirmadas' o 'todas', según la solapa elegida. '' = no es la pantalla de asistencias. */
  function solapa(doc) {
    const t = clave(([...doc.querySelectorAll('a.nav-link.active')].find(a => /cotizar|confirmad|todas/i.test(a.textContent)) || {}).textContent);
    return /cotizar/.test(t) ? 'cotizar' : /confirmad/.test(t) ? 'confirmadas' : t === 'todas' ? 'todas' : '';
  }
  /* null = la lista no está en pantalla. */
  function leerLista(doc) {
    const donde = solapa(doc);
    if (!donde) return null;
    for (const tabla of doc.querySelectorAll('table')) {
      const titulos = [...tabla.querySelectorAll('th')].map(x => clave(x.textContent));
      if (!['id', 'vehiculo', 'origen', 'destino', 'estado'].every(x => titulos.includes(x))) continue;
      const defecto = donde === 'cotizar' ? 'Pendiente cotizar' : donde === 'confirmadas' ? 'Confirmada' : '';
      return [...tabla.querySelectorAll('tbody tr')].map(f => (f.cells.length === titulos.length ? pedido(Object.fromEntries(titulos.map((t, i) => [t, f.cells[i]])), defecto) : null)).filter(Boolean);
    }
    return null;
  }
  /* Ofrecido (todavía no es nuestro), confirmado, o terminado. */
  const fase = e => (/^confirmad/i.test(e || '') ? 'confirmado' : /perdid|anulad|negativ|rechaz|finaliz|realizad/i.test(e || '') ? 'cerrado' : 'oferta');

  const api = { PORTAL, leerLista, solapa, fase, fecha };
  global.AuxClaimsParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
