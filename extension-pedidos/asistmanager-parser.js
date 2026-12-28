/* AuxiliOS · Pedidos entrantes · lector del «Asignador» de AsistManager, por donde llegan los pedidos de Cardinal.
   Sólo lee el documento que recibe: no hace clics ni cambia nada. Lo que la página no muestra queda vacío. */
(function (global) {
  'use strict';

  const limpio = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const valor = v => { const t = limpio(v); return /^[—-]*$/.test(t) ? '' : t; };
  /* Los títulos traen pegado el orden («MOVIL2») y marcas de arrastre. */
  const clave = v => limpio(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  /* Empresas que ya se leen por acá, y cómo se llaman en AuxiliOS. */
  const EMPRESAS = { cardinal: 'CARDINAL' };

  /* «Provincia == Localidad == Calle 172 & Calle 529, Localidad, Partido… == lo que escribió el operador» */
  function direccion(texto) {
    const t = valor(texto);
    if (!t || /^sin destino$/i.test(t)) return {};
    const p = t.split('==').map(limpio);
    if (p.length < 3) return { calle: t };
    return { provincia: p[0], localidad: p[1], calle: limpio(p[2].split(',')[0]), nota: limpio(p.slice(3).join(' ').replace(/[*-]+$/, '')) };
  }

  /* «lat,lng,lat,lng» de las columnas OrigenGeo y DestinoGeo: el punto exacto que marcó la prestadora. */
  function punto(v) {
    const m = limpio(v).match(/^(-\d{2}\.\d+),(-\d{2}\.\d+)/);
    return m ? `${Number(m[1]).toFixed(6)},${Number(m[2]).toFixed(6)}` : '';
  }

  const FECHA = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}:\d{2})/;
  function iso(v) {
    const h = limpio(v).match(FECHA), t = h ? `${h[1]}-${h[2]}-${h[3]}T${h[4]}:00-03:00` : '';
    return t && !Number.isNaN(Date.parse(t)) ? t : '';
  }

  /* c: columnas de la lista o campos del detalle. deLista: sólo la lista trae el estado al día. */
  function pedido(c, deLista) {
    const portal = EMPRESAS[clave(c.empresa)], n = limpio(c.cod || c.identifier || c.codautorizacion).match(/(?:^|[^\d])(\d{5,9}-\d{1,2})$/);
    if (!portal || !n) return null;
    const desde = direccion(c.ubicacion), hasta = direccion(c.destino);
    const v = valor(c.vehiculo).split(' / '), lugar = x => valor(String(x || '').replace(/^\s*[?!]\s*/, ''));
    const datos = {
      patente: valor(c.patente), vehiculo: v.length === 2 ? limpio(v[1] + ' ' + v[0]) : v.join(' '), color: valor(c.color),
      origen: desde.calle, origen_localidad: desde.localidad || lugar(c.localidad), origen_provincia: desde.provincia, origen_geo: punto(c.origengeo),
      destino: hasta.calle, destino_localidad: hasta.localidad || lugar(c.destinolocalidad), destino_provincia: hasta.provincia, destino_geo: punto(c.destinogeo),
      cliente: valor(c.titular) || valor(c.denunciante), telefono: valor(c.telefono), diagnostico: valor(c.desperfecto), tipo: valor(c.tiposervicioinicial),
      referencia: [desde.nota && 'Origen: ' + desde.nota, hasta.nota && 'Destino: ' + hasta.nota].filter(Boolean).join('. '),
      // Lo que sigue a «Cia.» y «Geo.» es el registro interno de AsistManager.
      observaciones: valor(String(c.observaciones || '').split(/(?:Cia|Geo)\.[A-Z]/)[0]), completo: desde.calle ? 'si' : ''
    };
    if (deLista && 'movil' in c) {
      const llego = limpio(c.horallegada).match(FECHA);
      Object.assign(datos, { movil_asignado: valor(c.movil), llegada: llego ? llego[4] : '', prometida: iso(c.horaprometida), estado: llego ? 'LLEGADA' : valor(c.movil) ? 'ASIGNADO' : 'SIN ASIGNAR' });
    }
    for (const k of Object.keys(datos)) { if (!datos[k]) delete datos[k]; else datos[k] = datos[k].slice(0, 500); }
    return { portal, numero: n[1], derivado: iso(c.horainicio || c.hora) || null, datos };
  }

  /* Tabla de servicios, ubicada por sus títulos. Cada operador elige qué columnas ve: alcanza con que esté la patente y una
     de las dos que traen el código. null = no está en pantalla. */
  const CODIGOS = ['codautorizacion', 'identifier'];
  const digitos = v => (limpio(v).match(/(\d{5,9}-\d{1,2})$/) || [])[1] || '';
  function tablaServicios(doc) {
    for (const tabla of doc.querySelectorAll('table')) {
      const titulos = [...tabla.querySelectorAll('th')].map(x => clave(x.textContent)), id = titulos.findIndex(t => CODIGOS.includes(t));
      if (id < 0 || !titulos.includes('patente')) continue;
      return { titulos, id, filas: [...tabla.rows].filter(r => r.cells.length === titulos.length && r.cells[0].tagName !== 'TH') };
    }
    return null;
  }
  /* empresas: { código: empresa } de los pedidos cuya empresa ya se vio en el detalle, por si la columna está oculta. */
  function leerLista(doc, empresas) {
    const t = tablaServicios(doc);
    return t && t.filas.map(f => {
      const c = Object.fromEntries(t.titulos.map((k, i) => [k, f.cells[i].textContent]));
      if (!('empresa' in c)) c.empresa = (empresas || {})[digitos(f.cells[t.id].textContent)];
      return pedido(c, true);
    }).filter(Boolean);
  }
  /* Códigos de la lista de los que no se sabe la empresa: hay que mirar su detalle. */
  function sinEmpresa(doc, empresas) {
    const t = tablaServicios(doc);
    return !t || t.titulos.includes('empresa') ? [] : t.filas.map(f => digitos(f.cells[t.id].textContent)).filter(n => n && !(n in (empresas || {})));
  }

  /* Panel «Detalle servicio»: el pedido que el operador tiene seleccionado. */
  const ROTULOS = ['empresa', 'cod', 'patente', 'vehiculo', 'desperfecto', 'ubicacion', 'destino', 'localidad', 'destinolocalidad', 'denunciante', 'telefono', 'titular', 'color', 'observaciones', 'tiposervicioinicial', 'hora'];
  function camposDetalle(doc) {
    const c = {};
    for (const s of doc.querySelectorAll('span')) {
      const k = clave(s.textContent), sig = s.nextElementSibling;
      if (ROTULOS.includes(k) && sig && sig.tagName === 'DIV' && !(k in c)) c[k] = sig.textContent;
    }
    return c;
  }
  function leerDetalle(doc) { const c = camposDetalle(doc); return c.cod && c.empresa ? pedido(c) : null; }
  const empresaDetalle = doc => { const c = camposDetalle(doc), n = digitos(c.cod); return n && c.empresa ? { [n]: limpio(c.empresa) } : {}; };
  /* Código del pedido seleccionado, sea de la empresa que sea. */
  const seleccionado = doc => limpio(camposDetalle(doc).cod);
  /* Celda «Patente» de un pedido: tocarla lo selecciona y muestra su detalle, nada más. null = no está en la lista. */
  function celdaPedido(doc, codigo) {
    const t = tablaServicios(doc), n = digitos(codigo), f = t && n && t.filas.find(r => digitos(r.cells[t.id].textContent) === n);
    return f ? f.cells[t.titulos.indexOf('patente')] : null;
  }

  const api = { direccion, pedido, leerLista, sinEmpresa, empresaDetalle, leerDetalle, seleccionado, celdaPedido };
  global.AuxAsistManagerParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
