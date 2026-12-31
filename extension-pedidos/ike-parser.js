/* AuxiliOS · Pedidos entrantes · lector de «Servicios viales» de Nexus, el portal de IKE. Sólo lee el documento que recibe. */
(function (global) {
  'use strict';
  const PORTAL = 'IKE';
  const limpio = v => String(v == null ? '' : v).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const clave = v => limpio(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  /* En subasta todavía no es nuestro: sólo se avisa, para que el operador responda en Nexus. Lo rechazado y lo anulado no vuelve. */
  const EN_CURSO = /^(aceptadoproveedor|agendado|aceptado|iniciado|localizado|enreparacion|cargado)$/, TERMINADO = /^(completado|finalizado)$/, SUBASTA = /^(ensubasta|pendienteproveedor)$/;
  const fase = e => (EN_CURSO.test(clave(e)) ? 'curso' : TERMINADO.test(clave(e)) ? 'terminado' : SUBASTA.test(clave(e)) ? 'subasta' : '');

  /* «DJF, Libertad 1772, B1602 Florida, Provincia de Buenos Aires, Argentina»: la nombró Google, siempre en ese orden. */
  function direccion(t) {
    const p = limpio(t).replace(/^[A-Z]\d{4} - /, '').split(',').map(limpio).filter(x => x && !/^argentina$/i.test(x)), r = { calle: '', localidad: '', provincia: '', lugar: '' };
    if (/^provincia de |^cdad\.? aut|^ciudad aut/i.test(p[p.length - 1] || '')) r.provincia = p.pop();
    const capital = [r.provincia, p[p.length - 1]].some(x => /\b(cdad\.?|ciudad) aut[oó]noma/i.test(x || ''));
    if (capital) { if (/aut[oó]noma/i.test(p[p.length - 1] || '')) p.pop(); r.localidad = 'Ciudad Autónoma de Buenos Aires'; r.provincia = ''; }
    else if (p.length > 1) r.localidad = p.pop().replace(/^[A-Z]\d{4}[A-Z]{0,3}\s*/, '');
    // Antes de la calle puede venir el nombre del lugar.
    if (p.length > 1 && /\d/.test(p[p.length - 1])) r.lugar = p.slice(0, -1).join(', ');
    r.calle = r.lugar ? p[p.length - 1] : p.join(', ');
    return r;
  }
  /* «FORD KA 2019, NEGRO» */
  function auto(t) {
    const [antes, ...resto] = limpio(t).split(','), m = antes.match(/^(.*?)\s*\b((?:19|20)\d{2})$/);
    return { vehiculo: limpio(m ? m[1] : antes), anio: m ? m[2] : '', color: limpio(resto.join(',')) };
  }
  /* «NLO***, 2054-NLO449»: el portal tapa la patente, pero a veces la repite entera en el dato de al lado. */
  function patente(t) {
    const p = limpio(t).toUpperCase(), tapada = (p.split(',')[0] || '').replace(/[^0-9A-Z*]/g, '');
    if (!/^[0-9A-Z*]{6,7}$/.test(tapada)) return '';
    const m = tapada.includes('*') && p.slice(p.indexOf(',') + 1).match(/-([A-Z]{2}\d{3}[A-Z]{2}|[A-Z]{3}\d{3})(?![0-9A-Z])/);
    return m && m[1].length === tapada.length && [...tapada].every((x, i) => x === '*' || x === m[1][i]) ? m[1] : tapada;
  }
  const telefono = t => limpio(t).replace(/\D/g, '').replace(/^54(?=\d{10,11}$)/, '').replace(/^9(?=\d{10}$)/, '');
  /* La fecha está sólo en el primer paso; si la hora vuelve atrás, es que pasó la medianoche. */
  function linea(pasos) {
    let dia = null, antes = -1;
    return pasos.map(({ cuando, que }) => {
      const f = limpio(cuando).match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/), h = limpio(cuando).match(/(?:^|\s)(\d{1,2}):(\d{2})/);
      if (!h) return null;
      const min = h[1] * 60 + +h[2];
      if (f) dia = Date.UTC(f[3].length === 2 ? 2000 + +f[3] : +f[3], f[2] - 1, +f[1]); else if (dia !== null && min < antes) dia += 864e5;
      antes = min;
      return dia === null ? null : { que: clave(que), hora: `${h[1].padStart(2, '0')}:${h[2]}`, iso: `${new Date(dia).toISOString().slice(0, 10)}T${h[1].padStart(2, '0')}:${h[2]}:00-03:00` };
    }).filter(Boolean);
  }
  const recortar = d => { for (const k of Object.keys(d)) { if (!d[k]) delete d[k]; else d[k] = String(d[k]).slice(0, 500); } return d; };

  /* c: los textos del detalle, ya separados. */
  function pedido(c) {
    const numero = limpio(c.numero).replace(/^.*?(\d{4,}(?:-\d+)?)$/, '$1');
    if (!/^\d{4,}(-\d+)?$/.test(numero)) return null;
    const pasos = linea(c.pasos || []), paso = n => pasos.find(x => x.que === n), nuestro = paso('aceptadoproveedor') || paso('aceptado');
    const de = direccion(c.recogida), a = direccion(c.entrega), v = auto(c.vehiculo), demora = +((limpio(c.ejecucion).match(/demora propuesta de (\d+) min/i) || [])[1] || 0);
    const base = (limpio(c.ejecucion).match(/origen dep[oó]sito: (.+?)(?= Geocerca:| Demora propuesta| Usuario:| Ver ruta|$)/i) || [])[1] || '';
    const peaje = (limpio(c.cobertura).match(/peajes?: ?(.+?)(?= (?:extracciones|maniobras|[a-záéíóú]+): |$)/i) || [])[1] || '';
    const punta = (lugar, nota) => [lugar, limpio(nota)].filter(Boolean).join('. '), ro = punta(de.lugar, c.notaRecogida), re = punta(a.lugar, c.notaEntrega);
    const formulario = (c.formulario || []).filter(([q, r]) => limpio(r) && !/original de f[aá]brica/i.test(q)).map(([q, r]) => `${limpio(q).replace(/[¿?*]/g, '').replace(/\(opcional\)/i, '').trim()}: ${limpio(r)}`);
    const movil = limpio(c.movil).match(/\(\s*(m?\s*\d+)\s*\)/i);
    const notas = (c.notas || []).map(limpio).filter(Boolean).join('\n');
    return { portal: PORTAL, numero, derivado: nuestro ? nuestro.iso : null, datos: recortar({
      patente: patente(c.matricula), vehiculo: v.vehiculo, anio: v.anio, color: v.color, cliente: limpio(c.asistido), telefono: telefono(c.telefono),
      origen: de.calle, origen_localidad: de.localidad, origen_provincia: de.provincia, destino: a.calle, destino_localidad: a.localidad, destino_provincia: a.provincia,
      referencia: [ro && `Origen: ${ro}`, re && `Destino: ${re}`].filter(Boolean).join('. '),
      tipo: limpio(c.averia), diagnostico: limpio(c.comentario), zona: base, peaje, observaciones: notas, referencia_servicio: formulario.join('\n'),
      movil_asignado: movil ? movil[1].replace(/\s/g, '') : '', llegada: (paso('localizado') || {}).hora,
      prometida: demora && nuestro ? new Date(Date.parse(nuestro.iso) + demora * 60000).toISOString() : '', completo: de.calle ? 'si' : ''
    }) };
  }

  /* ── Lo que se ve en la pantalla ── */

  function tabla(doc) {
    for (const t of doc.querySelectorAll('table')) {
      const titulos = [...t.querySelectorAll('thead th')].map(x => clave(x.textContent)), exp = titulos.findIndex(x => /^nexpediente$/.test(x)), donde = titulos.indexOf('lugarrecogida');
      if (exp >= 0 && donde >= 0) return { exp, donde, auto: titulos.indexOf('vehiculo'), averia: titulos.indexOf('averia'), filas: [...t.querySelectorAll('tbody tr')].filter(f => f.cells.length === titulos.length) };
    }
    return null;
  }
  /* null = no se está viendo la lista, o todavía no terminó de cargar (el historial nunca está vacío). */
  function leerLista(doc) {
    const t = tabla(doc);
    if (!t || !t.filas.length) return null;
    return t.filas.map(f => {
      const numero = limpio(f.cells[t.exp].textContent), tip = f.querySelector('.avatar__tip'), de = direccion(f.cells[t.donde].textContent);
      if (!/^\d{4,}(-\d+)?$/.test(numero)) return null;
      return { portal: PORTAL, numero, derivado: null, datos: recortar({ estado: limpio(tip && tip.textContent), patente: t.auto < 0 ? '' : patente(f.cells[t.auto].textContent), tipo: t.averia < 0 ? '' : limpio(f.cells[t.averia].textContent), origen: de.calle, origen_localidad: de.localidad, origen_provincia: de.provincia }) };
    }).filter(Boolean);
  }
  const celdaPedido = (doc, numero) => { const t = tabla(doc), f = t && t.filas.find(x => limpio(x.cells[t.exp].textContent) === numero); return f ? f.cells[t.exp] : null; };

  const cajas = doc => [...doc.querySelectorAll('.ServiceDetail__box')];
  const caja = (doc, titulo) => cajas(doc).find(c => { const t = c.querySelector('.ServiceDetail__box__title'); return t && clave(t.textContent) === titulo; }) || null;
  /* El expediente abierto, sólo cuando ya está completo en la pantalla. */
  function abierto(doc) {
    const t = doc.querySelector('.FullPagePanel__header__title'), m = t && limpio(t.textContent).match(/(\d{4,}(?:-\d+)?)$/);
    return m && ['lineadetiempo', 'vehiculo', 'recogida', 'ejecucion', 'notas'].every(x => caja(doc, x)) ? m[1] : '';
  }
  const todos = (c, s) => (c ? [...c.querySelectorAll(s)].map(x => limpio(x.textContent)) : []);
  /* Los saltos de renglón separan datos: sin esto se pegan uno con otro. */
  function texto(n) { if (!n) return ''; if (n.nodeType === 3) return n.data; if (n.tagName === 'BR') return ' '; return [...n.childNodes].map(texto).join('') + (n.nodeType === 1 && /^(DIV|P|LI)$/.test(n.tagName) ? ' ' : ''); }
  const desplegado = c => { const d = c && c.querySelector('.ServiceDetail__box__dropdown'), t = d && d.querySelector('.ServiceDetail__box__dropdown__title'); return d ? limpio(texto(d)).replace(t ? limpio(texto(t)) : '', '').trim() : ''; };
  function formulario(doc) {
    return [...doc.querySelectorAll('.ServiceFormModal .sd-question')].map(q => {
      const t = q.querySelector('.sd-question__title .sv-string-viewer, .sd-element__title .sv-string-viewer'), larga = q.querySelector('textarea'), v = q.querySelector('input'), c = q.querySelector('.sd-question__content');
      return [t ? limpio(t.textContent) : '', larga ? larga.value : (v && v.value) || (c ? texto(c) : '')];
    });
  }
  function leerDetalle(doc, preguntas) {
    const numero = abierto(doc);
    if (!numero) return null;
    const v = caja(doc, 'vehiculo'), as = caja(doc, 'asistido'), ej = caja(doc, 'ejecucion'), de = caja(doc, 'recogida'), a = caja(doc, 'entrega'), T = '.ServiceDetail__box__body__title', X = '.ServiceDetail__box__body__text';
    // El portal deja renglones vacíos en medio: se elige por lo que dice, no por el lugar.
    const conAlgo = (c, forma) => todos(c, X).filter(x => forma.test(x)).pop() || '';
    const calle = c => { const n = c && c.querySelector('.ServiceDetail__box__body__fullAddress'); return n ? texto(n) : ''; }, tips = c => (c ? [...c.querySelectorAll('.ServiceDetail__box-icon__tip')].map(texto).join(' ') : ''), textoAuto = todos(v, X);
    return pedido({
      numero, vehiculo: todos(v, T)[0], matricula: textoAuto[0], averia: textoAuto[textoAuto.length - 1], comentario: desplegado(v), cobertura: [...v.querySelectorAll('.ServiceDetail__box-icon__tip')].map(texto).find(x => /peaje/i.test(x)),
      asistido: todos(as, T)[0], telefono: conAlgo(as, /\d{6}/), recogida: calle(de), notaRecogida: desplegado(de), entrega: calle(a), notaEntrega: desplegado(a),
      ejecucion: tips(ej), movil: conAlgo(ej, /\(\s*m?\s*\d+\s*\)/i), notas: caja(doc, 'notas') ? [...caja(doc, 'notas').querySelectorAll('.ServiceDetail__notelist__item')].map(n => { const t = n.querySelector('.ServiceDetail__notelist__item__title'); return limpio(texto(n)).replace(t ? limpio(texto(t)) : '', ''); }) : [],
      pasos: [...doc.querySelectorAll('.ServiceDetail__timeline .MuiTimelineItem-root')].map(p => { const c = p.querySelector('.MuiTimelineOppositeContent-root'), q = p.querySelector('.MuiTimelineContent-root'); return { cuando: c ? c.textContent : '', que: q ? q.textContent : '' }; }), formulario: preguntas || []
    });
  }
  const api = { PORTAL, fase, direccion, auto, patente, telefono, linea, pedido, leerLista, celdaPedido, caja, abierto, formulario, leerDetalle };
  global.AuxIkeParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
