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
          asignado: texto(fila, 'asignado'), llegada: texto(fila, 'llegada'), demora: texto(fila, 'dem est') || texto(fila, 'dem. est.'), movil: texto(fila, 'movil'),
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

  /* Pantalla «Servicio Completo»: trae titular, destino exacto y referencias. Se lee por el orden de los textos y no
     por la forma de la tabla. Provincia, Localidad y Calle aparecen dos veces: primero el origen y después el destino;
     si no son exactamente dos, no se sabe cuál es cuál y no se usan. */
  const UNICOS = {
    'titular': 'cliente', 'patente': 'patente', 'marca': 'vehiculo', 'modelo': 'anio', 'color': 'color', 'telefono del cliente': 'telefono',
    'referencia de localizacion': 'referencia', 'referencia de servicio': 'referencia_servicio', 'diagnostico': 'diagnostico',
    'movil necesario': 'movil', 'monto a cobrar': 'importe', 'peaje': 'peaje', 'codigo de diagnostico': '', 'kms del traslado': 'kms', 'pais': ''
  };
  const DOBLES = { 'provincia': 'provincia', 'localidad': 'localidad', 'calle / altura': '' };
  const TITULOS = /^(datos del cliente|origen|destino|datos adicionales del servicio|cerrar)$/;
  function leerCompleto(doc) {
    const textos = [], cursor = doc.createTreeWalker(doc.body || doc.documentElement, 4);
    for (let n = cursor.nextNode(); n; n = cursor.nextNode()) {
      const t = limpio(n.nodeValue), padre = n.parentElement;
      if (t && padre && !padre.closest('script,style')) textos.push({ t, celda: padre.closest('td,th,div,p,li') });
    }
    return completoDeTextos(textos);
  }
  /* textos: [{ t, celda }] en el orden de la página. */
  function completoDeTextos(textos) {
    const todo = textos.map(x => x.t).join(' ');
    const numero = (todo.match(/Servicio\s*:\s*(\d{12,16})\s*-\s*Fecha\s*:/i) || [])[1];
    if (!numero) return null;
    const etiqueta = t => (/:$/.test(t) && (clave(t) in UNICOS || clave(t) in DOBLES) ? clave(t) : null);
    const vistos = {};
    textos.forEach((x, i) => {
      const k = etiqueta(x.t);
      if (!k) return;
      const partes = [];
      let celda;
      for (let j = i + 1; j < textos.length; j++) {
        if (etiqueta(textos[j].t) || TITULOS.test(clave(textos[j].t))) break;
        if (partes.length && textos[j].celda !== celda) break;
        celda = textos[j].celda; partes.push(textos[j].t);
      }
      (vistos[k] = vistos[k] || []).push(partes.join(' ').slice(0, 500));
    });
    if (!vistos.titular || !vistos['calle / altura']) return null;
    const datos = {};
    for (const [k, campo] of Object.entries(UNICOS)) if (campo && vistos[k] && vistos[k][0]) datos[campo] = vistos[k][0];
    for (const [k, campo] of Object.entries(DOBLES)) {
      if (!vistos[k] || vistos[k].length !== 2) continue;
      ['origen', 'destino'].forEach((lado, i) => { if (vistos[k][i]) datos[campo ? lado + '_' + campo : lado] = vistos[k][i]; });
    }
    datos.completo = 'si';
    return { numero, datos };
  }

  /* El número de SOS empieza con la fecha (AAAAMMDD) y la grilla trae la hora. */
  function derivadoISO(numero, hora) {
    const f = String(numero).match(/^(\d{4})(\d{2})(\d{2})/), h = String(hora || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!f || !h) return null;
    const iso = `${f[1]}-${f[2]}-${f[3]}T${h[1].padStart(2, '0')}:${h[2]}:00-03:00`;
    return Number.isNaN(Date.parse(iso)) ? null : iso;
  }

  /* «Dem. Est.» son los minutos que faltan para la hora prometida (negativos si ya pasó). Al llegar el móvil deja de
     correr, así que se cuenta desde la llegada; si no llegó, desde ahora. */
  function prometidaISO(fila, derivado, ahora) {
    const d = Date.parse(derivado);
    if (!Number.isFinite(d) || !/^-?\d{1,4}$/.test(fila.demora || '')) return '';
    let desde = ahora;
    if (fila.llegada) {
      desde = Date.parse(derivadoISO(fila.numero, fila.llegada));
      if (!Number.isFinite(desde)) return '';
      if (desde < d) desde += 864e5; // llegó pasada la medianoche
    }
    const t = Math.round((desde + Number(fila.demora) * 60000) / 60000) * 60000;
    return t >= d ? new Date(t).toISOString() : '';
  }

  /* Una fila de la grilla como pedido. */
  function pedidoDeFila(f, ahora) {
    const derivado = derivadoISO(f.numero, f.derivado);
    return { numero: f.numero, derivado, datos: {
      diagnostico: f.diagnostico, zona: f.zona, prioridad: f.prioridad, programado: f.programado, estado: f.estado,
      asignado: f.asignado, llegada: f.llegada, movil_asignado: f.movil, prometida: prometidaISO(f, derivado, ahora)
    } };
  }

  const api = { leerGrilla, leerDetalle, leerCompleto, completoDeTextos, derivadoISO, prometidaISO, pedidoDeFila };
  global.AuxSosParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
