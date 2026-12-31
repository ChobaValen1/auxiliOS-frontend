/* AuxiliOS · Pedidos entrantes (v1)
   La extensión lee los pedidos en el portal de la prestadora y se los pasa a esta página, que los guarda
   con la sesión del operador. Se ven en la misma tabla de Servicios, primeros, como un paso previo a «Sin asignar»:
   Nuevo → Listo para cargar → (servicio) Sin asignar → Asignado → Arribado → Finalizado.
   «Cargar» abre Nuevo servicio con los datos puestos y sugiere direcciones, tipo y base. Nunca crea un servicio
   sola: el operador revisa, elige chofer y móvil y guarda; por eso un pedido no es un servicio todavía y no cuenta en Facturación ni en el mapa.
   La fila del pedido se va cuando ya existe el servicio con ese número, que conserva la vía por la que entró. */
(function (global) {
  'use strict';

  const O = () => global.OperatorServices;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = n => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  const rol = () => (O() && O().role ? O().role() : '');
  const puedeCargar = () => ['administracion', 'operador'].includes(rol());
  const puedeVer = () => puedeCargar() || rol() === 'supervision';
  const avisar = (m, t) => typeof global.toast === 'function' ? global.toast(m, t || 'info') : undefined;
  const E = { pedidos: [], portales: [], vias: {}, ahora: 0, activo: true, leido: false, cargando: false, vistos: null, tomados: {}, sinTomar: false, abierto: '', version: '', traido: '' };
  const auto = () => global.AuxCargaAutomatica;
  const VENTANA = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 8)).join('');
  const VIEJA = 5 * 60000;
  /* Espera desde que la prestadora lo derivó: ámbar a los 15 min, rojo a los 30. */
  const ESPERA_AVISO = 15, ESPERA_ROJO = 30;
  const TZ = 'America/Argentina/Buenos_Aires';

  /* ── Reglas (sin pantalla, con pruebas) ─────────────────────────────── */

  /* El portal viaja en mayúsculas; en pantalla va como se lo nombra. */
  const nombrePortal = v => (String(v || '').length > 3 ? v[0] + v.slice(1).toLowerCase() : String(v || ''));
  /* Dónde abre el operador los pedidos de cada prestadora. */
  const DONDE = { CARDINAL: 'el Asignador de AsistManager', IKE: 'Servicios viales de Nexus', '24SIETE': 'Asistencias de 24siete', WAYLA: 'Asistencias de Wayla' };
  /* Portales que no todos los días están abiertos: sólo se avisa si se leyeron hace poco. */
  const OCASIONAL = { IKE: 12 * 36e5, '24SIETE': 12 * 36e5, WAYLA: 12 * 36e5 };
  /* 24siete primero pide cotización: hasta que la confirman no es un servicio nuestro. */
  /* IKE subasta cada pedido: el operador responde la demora en Nexus y recién si lo gana es nuestro. */
  const enSubasta = p => p.portal === 'IKE' && /^(en subasta|pendiente proveedor)$/i.test(String((p.data || {}).estado || ''));
  function oferta(p) {
    const e = String((p.data || {}).estado || '');
    if (enSubasta(p)) return 'cotizar';
    if (p.portal !== '24SIETE' || !e || /^confirmad/i.test(e)) return '';
    return /perdid|negativ|rechaz|finaliz|realizad/i.test(e) ? 'cerrada' : /anulad/i.test(e) ? 'anulada' : /cotizar|revisi/i.test(e) ? 'cotizar' : 'esperando';
  }
  /* Asistencia en el lugar, dicha por el portal: no lleva destino. */
  const enElLugar = d => /mec[aá]nica ligera/i.test(d.tipo || '');
  const patenteTapada = p => /X{3}|\*{2}/i.test(String(p || ''));
  function sitio(calle, localidad) {
    // «LA PLATA · PC1»: la zona es un código interno de la prestadora, no va en la dirección.
    const loc = String(localidad || '').split(' · ')[0].trim();
    const via = String(calle || '').trim().replace(/\s+0$/, ''); // «RUTA 74 0»: sin altura
    return { calle: via, localidad: loc, texto: [via, loc].filter(Boolean).join(', ') };
  }
  /* Lo que hay que completar a mano, dicho antes de abrir el formulario. */
  function faltantes(d) {
    const f = [];
    if (!d.patente && !d.vehiculo && !d.origen) return ['Abrí el servicio en el portal para traer el detalle'];
    if (!d.patente) f.push('patente'); else if (patenteTapada(d.patente)) f.push('patente completa');
    if (!d.origen) f.push('dirección de origen');
    if (!d.destino && !enElLugar(d)) f.push('dirección de destino');
    return f;
  }
  /* La referencia de cada punta. SOS: «Referencia de Origen REFERENCIA: …»; Cardinal: «Origen: … . Destino: …». */
  function referenciaDe(d, lado) {
    const t = String(d.referencia || '').replace(/\s+/g, ' '), corte = /(?:Referencia de )?\b(Origen|Destino)\b(?: REFERENCIA)?:|Referencia de (Origen|Destino) REFERENCIA:/g;
    const marcas = [...t.matchAll(corte)].map(m => ({ lado: (m[1] || m[2]).toLowerCase(), desde: m.index, hasta: m.index + m[0].length }));
    if (!marcas.length) return lado === 'origen' ? t.trim() : '';
    const i = marcas.findIndex(m => m.lado === lado);
    return i < 0 ? '' : t.slice(marcas[i].hasta, (marcas[i + 1] || {}).desde).replace(/^[\s>.]+|[\s>.]+$/g, '');
  }
  /* «CALLE 467 158» con la referencia «467 ESQ 158»: no es la altura 158, es la esquina. Sólo si son los mismos dos números. */
  function lugarDe(d, lado) {
    const s = sitio(d[lado], d[lado + '_localidad']), m = s.calle.match(/^(?:calle |c\.? )?(\d+) (\d+)$/i);
    if (!m || !new RegExp(`\\b${m[1]}\\s*(?:esq(?:uina)?\\b\\.?|&|y)\\s*(?:calle\\s+|c\\.?\\s+)?${m[2]}\\b`, 'i').test(referenciaDe(d, lado))) return s;
    return sitio(`Calle ${m[1]} & Calle ${m[2]}`, s.localidad);
  }
  /* SOS manda las indicaciones en un solo renglón: una por renglón se lee. */
  const INDICACIONES = /\s+(?=(?:HORA (?:DESDE|HASTA)|Personas junto al veh[ií]culo|Menor junto al veh[ií]culo|Acompañantes - |TARJETA VERDE|LLAVES DEL VEH[IÍ]CULO|AUTORIZACI[OÓ]N|(?:TEL[EÉ]FONO )?RECIBE VEH[IÍ]CULO|RUEDAS GIRAN|INDICAR RUEDAS|VEH[IÍ]CULOS DELANTE|CONFORMIDAD DE ARRASTRE|CARGA ¿?)[^:\n]*:)/gi;
  const enRenglones = v => String(v || '').replace(INDICACIONES, '\n').replace(/(TEL[EÉ]FONO)\n(RECIBE)/gi, '$1 $2');
  function observaciones(d) {
    const destino = sitio(d.destino, d.destino_localidad);
    return [
      d.diagnostico && 'Diagnóstico: ' + d.diagnostico, d.movil && 'Móvil necesario: ' + d.movil, d.color && 'Color: ' + d.color, d.anio && 'Modelo: ' + d.anio,
      !destino.calle && destino.localidad && 'Destino informado: ' + destino.localidad,
      d.peaje && 'Peaje: ' + d.peaje, d.zona && 'Base según el portal: ' + d.zona, d.importe && !/^0+([.,]0+)?$/.test(d.importe) && 'Importe a cobrar: ' + d.importe, d.programado && 'Programado: ' + d.programado, d.referencia, d.kms && !/^0*([.,]0*)?$/.test(d.kms) && 'Km informados por la prestadora: ' + d.kms, d.referencia_servicio && 'Referencia de servicio:\n' + enRenglones(d.referencia_servicio), d.observaciones
    ].filter(Boolean).join('\n');
  }
  /* ── Qué está pasando con el pedido en el portal ── */

  /* 'llegada', 'asignado' o 'libre'. '' = el portal no lo dijo. */
  function enPortal(d, portal) {
    const e = String(d.estado || '');
    // En IKE «Aceptado» es del chofer y «Aceptado proveedor», nuestro. En SOS «ACEPTADO» todavía no tiene móvil.
    if (/^(localizado|en reparaci[oó]n|cargado|completado|finalizado)$/i.test(e)) return 'llegada';
    if (portal === 'IKE' && /^(aceptado|iniciado)$/i.test(e)) return 'asignado';
    return /lleg|arrib/i.test(e) ? 'llegada' : /sin asig|acept|deriv|pend/i.test(e) ? 'libre' : /asig|camino/i.test(e) ? 'asignado' : '';
  }
  /* Minutos entre que lo derivaron y la hora prometida, de a 5. 0 = no se sabe. */
  function demoraPrometida(p) {
    const min = (Date.parse((p.data || {}).prometida) - Date.parse(p.derived_at)) / 60000;
    if (!(min >= 1 && min <= 1440)) return 0;
    return [30, 60, 75, 90, 120, 180, 240].find(x => Math.abs(x - min) <= 3) || Math.max(5, Math.round(min / 5) * 5);
  }
  /* Quién paga los peajes, como lo elige hoy el operador al leer el mismo texto. Si no es claro, lo elige él. */
  function formatoPeajes(texto) {
    const t = plano(texto).replace(/s\.o\.s\.?/g, 'sos').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    const cliente = /(cargo|cuenta) del? (cliente|socio)|^sin cobertura$/, nuestro = /sin cargo|^ilimitad|(cargo|cuenta) de (?!l? ?(cliente|socio))/;
    const partes = t.split('/').map(x => (cliente.test(x) || /cargo del cliente/.test(x) ? 'c' : nuestro.test(x) ? 'p' : '?'));
    if (partes.includes('?') || (cliente.test(t) && nuestro.test(t) && partes.length === 1)) return '';
    return partes.every(x => x === 'c') ? 'customer_roundtrip' : partes.every(x => x === 'p') ? 'provider_roundtrip' : 'mixed_manual';
  }
  const PEAJES = { customer_roundtrip: 'Peajes a cargo del cliente', provider_roundtrip: 'Peajes a cargo de la prestadora', mixed_manual: 'Peajes: uno y uno' };
  const textoPeajes = v => PEAJES[formatoPeajes(v)] || '';
  /* «Operaciones» es el usuario de la oficina en el portal, no un móvil. */
  const movilTexto = v => (/^\s*operaciones\s*$/i.test(v || '') ? '' : /^\d+$/.test(v) ? 'Móvil ' + v : v);

  /* Nuestro móvil, según el portal. Cardinal e IKE usan la misma numeración que AuxiliOS («M116», «Movil 120»). SOS usa códigos propios
     que no siguen al móvil: ahí no se deduce nada. */
  const MISMO_NUMERO = { CARDINAL: true, IKE: true };
  const cifras = v => ((String(v || '').match(/^\s*(?:m[oó]vil|m)?\s*(\d+)\s*$/i) || [])[1] || '').replace(/^0+/, '');
  function movilNuestro(portal, texto, moviles) {
    const n = MISMO_NUMERO[portal] ? cifras(texto) : '', hay = n ? (moviles || []).filter(t => cifras(t.numero_interno) === n) : [];
    return hay.length === 1 ? hay[0] : null;
  }

  /* Campos del formulario. Lo que el portal no trae no se pone: nada se completa por suposición. */
  const MARCA_DOBLE = /^(alfa romeo|mercedes[ -]benz|land rover|great wall)\b/i;
  function campos(pedido) {
    const d = pedido.data || {}, auto = String(d.vehiculo || '').trim().replace(/\s+/g, ' ').replace(/^VW\b/i, 'VOLKSWAGEN'), marca = (auto.match(MARCA_DOBLE) || auto.match(/^\S+/) || [''])[0], c = {};
    const poner = (k, x) => { if (x) c[k] = x; };
    poner('service_order_number', pedido.order_number);
    poner('vehicle_make', marca); poner('vehicle_model', auto.slice(marca.length).trim());
    poner('vehicle_plate', String(d.patente || '').replace(/[^0-9A-Za-z*]/g, '').toUpperCase());
    poner('customer_phone', String(d.telefono || '').replace(/\D/g, ''));
    poner('customer_name', d.cliente);
    poner('operator_notes', observaciones(d));
    return c;
  }
  /* ── Lo que sugiere el sistema ── */

  /* Las direcciones se reconocen en direcciones-v1.js. */
  const { plano, calleClave, esquina, enZona, direccionSegura, tieneAltura, consultas, reconocer } = global.AuxDirecciones || require('./direcciones-v1.js');
  /* Debajo de una dirección sin validar: lo que dice el portal, para elegir el punto sin volver a abrirlo. */
  function pista(w, kind) {
    const t = w && w.portalAuto && w.portalAuto.pistas && w.portalAuto.pistas[kind];
    return t ? `${w.portalAuto.donde} indica: ${t.length > 140 ? t.slice(0, 139) + '…' : t}` : '';
  }
  /* Tipo de servicio: SOS no lo nombra y Cardinal sólo separa «mecánica ligera» de «remolque». Se deduce de dos datos del pedido y sólo entre los tipos con precio:
     mismo origen y destino → se resuelve en el lugar; con traslado → según el vehículo. Sin destino no se sugiere. */
  const SEMIPESADO = /\b(ranger|amarok|hilux|s-?10|frontier|alaskan|l-?200|ram(?! rampage)|f-? ?(100|150|250|350|4000)|sprinter|transit|ducato|jumper|master|daily)\b/i;
  function tipoSugerido(d, items) {
    const libres = (items || []).filter(x => x.can_be_primary && x.available && x.has_price), por = re => libres.find(x => re.test(x.name));
    const local = enElLugar(d);
    if (!d.origen || (!d.destino && !local) || /viajero/i.test(d.diagnostico || '')) return null;
    const igual = (a, b) => calleClave(a).join(' ') === calleClave(b).join(' ');
    const mismo = local || igual(d.origen, d.destino) && igual(sitio('', d.origen_localidad).localidad, sitio('', d.destino_localidad).localidad);
    const v = String(d.vehiculo || ''), pesado = SEMIPESADO.test(v) || /\bpeugeot\b.*\bboxer\b/i.test(v);
    const item = mismo ? libres.find(x => x.single_address && /^uml\b/i.test(x.name)) : !v ? null : pesado ? por(/^semipesado\b/i) : por(/^liviano\b/i);
    return item ? { id: item.concept_id, porque: `${item.name}: ${local ? 'el portal lo informa como mecánica ligera' : mismo ? 'el origen y el destino son el mismo lugar' : pesado ? 'es camioneta o utilitario grande' : 'por el vehículo'}` } : null;
  }
  /* El tipo que se va a sugerir al cargar, para mostrarlo antes en la tabla. Los precios de la prestadora se miran recién ahí. */
  const TIPOS = ['UML', 'Semipesado', 'Liviano'].map(name => ({ concept_id: name, name, can_be_primary: true, available: true, has_price: true, single_address: name === 'UML' }));
  function tipoSegunPortal(d) {
    const t = tipoSugerido(d, TIPOS);
    return t ? { nombre: t.id, porque: `Sugerido. ${t.porque}` } : { nombre: '', porque: 'Con estos datos no se puede deducir el tipo: se elige al cargar' };
  }
  const numero = v => (v === '' || v == null ? NaN : Number(v));
  /* Bases habilitadas de la prestadora, de la más cercana al origen a la más lejana (en línea recta). */
  function basesPorDistancia(bases, lat, lng) {
    const r = Math.PI / 180, la = numero(lat), lo = numero(lng);
    const dist = b => { const bl = numero(b.latitude), bo = numero(b.longitude), h = Math.sin((bl - la) * r / 2) ** 2 + Math.cos(la * r) * Math.cos(bl * r) * Math.sin((bo - lo) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
    const todas = (bases || []).map(b => ({ id: b.base_id, nombre: b.name || b.base_code || 'Base', km: dist(b) }));
    // Si a una base le falta la ubicación no se puede saber cuál es la más cercana.
    if (todas.some(b => !Number.isFinite(b.km))) return [];
    return todas.sort((a, b) => a.km - b.km);
  }
  /* La base que nombra el portal, si está habilitada para la prestadora. IKE la informa en cada pedido y liquida los km desde ahí. */
  function basePortal(bases, nombre) {
    const k = v => plano(v).replace(/^base\s+/, '').trim(), hay = k(nombre) ? (bases || []).filter(b => k(b.name) === k(nombre)) : [];
    return hay.length === 1 ? { id: hay[0].base_id, nombre: hay[0].name } : null;
  }
  const baseCercana = (bases, lat, lng) => basesPorDistancia(bases, lat, lng)[0] || null;
  /* Etiqueta del campo Base. Con una sola base habilitada no hay nada que comparar. */
  function etiquetaBase(w) {
    const d = w && w.data;
    if (!d || !d.billing_base_id) return null;
    const orden = basesPorDistancia(w.context && w.context.bases, d.origin_lat, d.origin_lng), i = orden.findIndex(b => String(b.id) === String(d.billing_base_id));
    if (orden.length < 2 || i < 0) return null;
    const lugar = i === 0 ? 'Más cercana' : i === orden.length - 1 ? 'Más lejana' : `${i + 1}.ª más cercana`;
    return { nivel: i === 0 ? 'cerca' : i === orden.length - 1 ? 'lejos' : 'media', texto: `${lugar} · ${Math.round(orden[i].km)} km` };
  }
  /* Al validarse el origen de un pedido del portal. No pisa una base que haya elegido el operador. */
  async function origenListo(w) {
    const a = w && w.portalAuto, d = w && w.data;
    if (!a || (d.billing_base_id && d.billing_base_id !== a.base)) return;
    const bases = w.context && w.context.bases, b = basePortal(bases, a.zona) || baseCercana(bases, d.origin_lat, d.origin_lng);
    if (!b) return;
    a.base = b.id;
    if (d.billing_base_id !== b.id) await global.cambiarBaseServicio(b.id);
  }
  /* Qué puso el sistema, mientras siga puesto: si el operador lo cambia, deja de decirlo. */
  function notaAuto(w) {
    const a = w && w.portalAuto;
    if (!a) return '';
    const base = a.base && a.base === w.data.billing_base_id, tipo = a.tipo && a.tipo === w.data.primary_concept_id;
    return base || tipo ? `${base && tipo ? 'Base y tipo sugeridos' : base ? 'Base sugerida' : 'Tipo sugerido'} por AuxiliOS.${tipo ? ' ' + a.tipoTexto + '.' : ''}` : '';
  }

  /* ── Guía del formulario: qué está listo y qué falta, en el orden en que se resuelve ── */

  /* c: { peajes: formato elegido, demora: falta elegirla, chofer, movil: nombres }. estado: 'ok', 'falta' o 'revisar' (conviene, pero no frena). */
  function guia(w, c) {
    const a = w && w.portalAuto, d = (w && w.data) || {}, x = c || {};
    if (!a || w.mode !== 'create') return null;
    const hay = k => d[k] !== '' && d[k] != null, item = (w.items || []).find(i => String(i.concept_id) === String(d.primary_concept_id)), uno = !!(item && item.single_address);
    const base = ((w.context && w.context.bases) || []).find(b => String(b.base_id) === String(d.billing_base_id)), km = Number(d.estimated_distance_km), calle = v => String(v || '').split(',')[0];
    const pasos = [], paso = (key, foco, ok, listo, falta, frase) => pasos.push({ key, foco, estado: ok ? 'ok' : 'falta', texto: ok ? listo : falta, frase });
    paso('origen', 'osv4-origin', hay('origin_lat'), calle(d.origin), 'Origen sin validar', 'el origen');
    if (!uno) paso('destino', 'osv4-destination', hay('destination_lat'), calle(d.destination), 'Destino sin validar', 'el destino');
    paso('tipo', 'osv4-primary', !!item, item && item.name, 'Tipo de servicio', 'el tipo de servicio');
    // Sin origen no se pide la base: se elige sola al validarlo.
    if (base || hay('origin_lat')) paso('base', 'osv4-base', !!base, base && 'Base ' + String(base.name || base.base_code || '').replace(/^base\s+/i, ''), 'Base', 'la base');
    if (base && hay('origin_lat')) paso('km', 'osv4-asphalt', km > 0, km.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' km', 'Kilómetros', 'los kilómetros');
    if (x.demora) paso('demora', 'osv4-delay', false, '', 'Demora', 'la demora');
    paso('peajes', 'peajes', !!x.peajes, PEAJES_CORTO[x.peajes], 'Formato de peajes', 'el formato de peajes');
    if (!hay('vehicle_plate') || patenteTapada(d.vehicle_plate)) pasos.push({ key: 'patente', foco: 'osv4-plate', estado: 'revisar', texto: hay('vehicle_plate') ? 'Patente incompleta' : 'Sin patente' });
    if (d.logistics_type !== 'third_party') {
      paso('chofer', 'osv4-driver', hay('assigned_driver_id'), x.chofer || 'Chofer', 'Chofer', 'el chofer');
      paso('movil', 'osv4-truck', hay('assigned_truck_id'), x.movil || 'Móvil', 'Móvil', 'el móvil');
    }
    const faltan = pasos.filter(p => p.estado === 'falta').map(p => p.frase);
    const lista = faltan.length > 1 ? faltan.slice(0, -1).join(', ') + ' y ' + faltan[faltan.length - 1] : faltan[0];
    const soloEquipo = faltan.length > 0 && pasos.every(p => p.estado !== 'falta' || /^(chofer|movil)$/.test(p.key));
    return { pasos, listo: !faltan.length, titulo: !faltan.length ? 'Listo para crear' : `${soloEquipo ? 'Sólo falta elegir' : 'Falta completar'} ${lista}`, detalle: [`Pedido de ${a.donde}`, a.movil && `En el portal: ${a.movil}`, soloEquipo && 'También podés crearlo sin asignar'].filter(Boolean).join(' · ') };
  }
  const PEAJES_CORTO = { customer_roundtrip: 'Peajes: cliente', provider_roundtrip: 'Peajes: prestadora', mixed_manual: 'Peajes: uno y uno' };

  /* Estado del pedido. La prestadora tiene los suyos; acá sólo importa qué tiene que hacer el operador. */
  function estado(p) {
    const solo = auto() && auto().estado(p);
    if (solo) return solo;
    const quien = E.tomados[p.order_id];
    if (quien && !p.loaded_in) return { key: 'tomado', label: 'Cargando', nota: `Lo está cargando ${quien}` };
    if (p.loaded_in) return { key: 'revisar', label: 'Ya cargado', nota: `Está en Servicios como ${p.loaded_in}: corregí la prestadora` };
    const of = oferta(p);
    if (of === 'cotizar' && enSubasta(p) && !p.gone) return { key: 'oferta', label: 'En subasta', nota: 'Respondé la demora en Nexus' };
    if (of === 'cotizar') return { key: 'oferta', label: 'Para cotizar', nota: `Cotizalo en ${nombrePortal(p.portal)}` };
    if (of === 'esperando') return { key: 'esperando', label: 'Cotizado', nota: `Esperando la confirmación de ${nombrePortal(p.portal)}` };
    if (p.gone || of === 'anulada') return { key: 'fuera', label: `Fuera de ${nombrePortal(p.portal)}`, nota: 'Puede estar anulado o cerrado' };
    const falta = faltantes(p.data || {});
    if (p.company_id === null) return { key: 'nuevo', label: 'Nuevo', nota: `Falta crear la prestadora ${nombrePortal(p.portal)} en AuxiliOS` };
    // La extensión lo trae sola cuando nadie usa SOS. Si a los 10 minutos no pudo, se pide abrirlo.
    const trayendo = p.portal === 'SOS' && E.ahora - Date.parse(p.first_seen_at) < 10 * 60000;
    if (/^Abrí/.test(falta[0] || '')) return { key: 'nuevo', label: 'Nuevo', nota: trayendo ? 'Trayendo los datos de SOS' : `Abrí «Servicio Completo» en ${nombrePortal(p.portal)}` };
    // El Asignador siempre muestra patente y vehículo; la dirección, sólo si el pedido está seleccionado o la columna visible.
    if (p.portal === 'CARDINAL' && !(p.data || {}).completo) return { key: 'nuevo', label: 'Nuevo', nota: E.ahora - Date.parse(p.first_seen_at) < 3 * 60000 ? 'Trayendo la dirección de AsistManager' : 'Falta la dirección: abrí el Asignador de AsistManager' };
    if (p.portal === 'IKE' && !(p.data || {}).completo) return { key: 'nuevo', label: 'Nuevo', nota: E.ahora - Date.parse(p.first_seen_at) < 3 * 60000 ? 'Trayendo los datos de IKE' : 'Faltan datos: abrí Servicios viales de Nexus' };
    // El destino y el titular sólo están en «Servicio Completo».
    if (p.portal === 'SOS' && !(p.data || {}).completo && falta.includes('dirección de destino')) return { key: 'listo', label: 'Listo para cargar', nota: trayendo ? 'Trayendo el destino de SOS' : 'Falta destino: abrí «Servicio Completo» en SOS' };
    // SOS tapa siempre la patente: decirlo en cada fila no distingue nada, se avisa en el formulario.
    const dicho = falta.filter(f => f !== 'patente completa');
    return { key: 'listo', label: 'Listo para cargar', nota: dicho.length ? 'Falta ' + dicho.join(', ') : '' };
  }
  function espera(p, ahora) {
    const min = Math.floor((ahora - Date.parse(p.derived_at || p.first_seen_at)) / 60000);
    if (!Number.isFinite(min) || min < 1) return { nivel: 'info', texto: 'Recién llegado' };
    return { nivel: min >= ESPERA_ROJO ? 'danger' : min >= ESPERA_AVISO ? 'warn' : 'info', texto: 'Espera ' + edad(p.derived_at || p.first_seen_at, ahora).replace('hace ', '') };
  }
  /* El reloj del pedido. Si el portal ya tiene móvil, lo que importa es la hora prometida; si no, cuánto hace que espera. */
  function reloj(p, ahora) {
    const d = p.data || {}, fase = enPortal(d, p.portal), donde = nombrePortal(p.portal), falta = Math.round((Date.parse(d.prometida) - ahora) / 60000);
    // El móvil ya llegó y el servicio sigue sin cargar: es lo más atrasado de la lista.
    if (fase === 'llegada') return { nivel: 'danger', texto: `Arribado en ${donde}${d.llegada ? ' ' + d.llegada : ''}, sin cargar` };
    if (fase === 'asignado') {
      if (!Number.isFinite(falta)) return { nivel: 'info', texto: `Asignado en ${donde}` };
      return falta < 0 ? { nivel: 'danger', texto: `Demora vencida ${edad(d.prometida, ahora)}` } : { nivel: falta <= 15 ? 'warn' : 'info', texto: `Asignado, vence en ${duracion(falta)}` };
    }
    return espera(p, ahora);
  }
  const VIAS = { MANUAL: 'Carga manual', CHOFER: 'Chofer' };
  const viaTexto = v => VIAS[v] || 'Portal ' + nombrePortal(v);
  const duracion = min => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ' ' + (min % 60) + ' min' : ''}`);
  function edad(iso, ahora) {
    const min = Math.floor((ahora - Date.parse(iso)) / 60000);
    if (!Number.isFinite(min) || min < 1) return 'recién';
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    return h < 24 ? `hace ${h} h${min % 60 ? ' ' + (min % 60) + ' min' : ''}` : `hace ${Math.floor(h / 24)} d`;
  }
  /* Bandeja vacía ≠ no hay pedidos: si el portal dejó de leerse, se dice fuerte. */
  function alertas(portales, ahora) {
    return (portales || []).map(p => {
      const n = nombrePortal(p.portal), tope = OCASIONAL[p.portal];
      if (tope && !(ahora - Date.parse(p.last_read_at) < tope)) return '';
      if (!p.session_ok) return `Se cerró la sesión de ${n}. No están entrando pedidos: volvé a iniciar sesión en su portal.`;
      if (!p.last_read_at || ahora - Date.parse(p.last_read_at) > VIEJA) return `No se está leyendo ${n}${p.last_read_at ? ' (última lectura ' + edad(p.last_read_at, ahora) + ')' : ''}. Abrí ${DONDE[p.portal] || 'su portal'} en Chrome. Si ya está abierto, apretá F5 en esa pestaña.`;
      return '';
    }).filter(Boolean);
  }

  /* ── Datos ──────────────────────────────────────────────────────────── */

  const sinFuncion = e => e && (e.code === 'PGRST202' || /schema cache|does not exist/i.test(e.message || ''));
  async function cargar() {
    if (!E.activo || E.cargando || typeof _db === 'undefined' || !puedeVer()) return;
    E.cargando = true;
    try {
      const { data, error } = await _db.rpc('list_inbound_orders_v1');
      // Todavía sin la migración: no aparece nada nuevo y no molesta.
      if (sinFuncion(error)) { E.activo = false; return; }
      if (error) return;
      E.pedidos = (data && data.orders) || []; E.portales = (data && data.portals) || []; E.vias = (data && data.sources) || {};
      E.ahora = Date.parse(data && data.now) || Date.now(); E.leido = true;
      await Promise.all([leerTomados(), leerVencen()]);
      if (auto()) await auto().leer();
      avisarNuevos();
      if (document.getElementById('os-table-body') && O() && O().renderServices) O().renderServices(); else render();
    } finally { E.cargando = false; }
    if (auto()) auto().procesar().catch(() => {});
  }

  /* ── Quién lo está cargando ─────────────────────────────────────────── */

  /* Hora prometida que da el portal para los servicios ya cargados. Sin la función, cada servicio sigue con la demora que cargó el operador. */
  async function leerVencen() {
    if (E.sinVencen) return;
    const { data, error } = await _db.rpc('list_inbound_due_v1');
    if (sinFuncion(error)) E.sinVencen = true;
    if (!error) E.vencen = data || {};
  }
  /* { portal, desde, vence } en milisegundos, o null. */
  function promesaDe(s) {
    const x = (E.vencen || {})[String(s && s.service_id)], vence = Date.parse(x && x.vence), desde = Date.parse(x && x.desde);
    return Number.isFinite(vence) ? { portal: x.portal, vence, desde } : null;
  }
  async function leerTomados() {
    if (E.sinTomar || !E.pedidos.length) { E.tomados = {}; return false; }
    const { data, error } = await _db.rpc('list_inbound_claims_v1', { p_token: VENTANA });
    if (sinFuncion(error)) E.sinTomar = true;
    if (error) return false;
    const antes = JSON.stringify(E.tomados);
    E.tomados = data || {};
    return antes !== JSON.stringify(E.tomados);
  }
  /* { ok } o { ok:false, por }. Sin red o sin la función se deja cargar igual: el número repetido se rechaza al guardar. */
  async function tomar(id, tomarlo, forzar) {
    if (E.sinTomar) return { ok: true };
    try {
      const { data, error } = await _db.rpc('claim_inbound_order_v1', { p_order_id: id, p_token: VENTANA, p_claim: tomarlo, p_force: !!forzar });
      if (sinFuncion(error)) E.sinTomar = true;
      return error || !data ? { ok: true } : data;
    } catch (e) { return { ok: true }; }
  }
  /* Mientras el formulario siga abierto se renueva la marca; al cerrarlo o guardarlo, se suelta. */
  function mantener(id, w) {
    E.abierto = id; // esta ventana lo está cargando a mano: la carga automática no lo toca
    let renovado = Date.now(), avisado = false;
    const t = setInterval(async () => {
      if (!O() || O().S.wizard !== w) { clearInterval(t); if (E.abierto === id) E.abierto = ''; if (!avisado) await tomar(id, false); return; }
      if (avisado || Date.now() - renovado < 45000) return;
      renovado = Date.now();
      const r = await tomar(id, true);
      if (!r.ok && !avisado) { avisado = true; avisar(`${r.por} también abrió este pedido.`, 'info'); }
    }, 2000);
  }

  async function recibir(msg) {
    if (!E.activo || !puedeCargar() || typeof _db === 'undefined') return;
    let pedidos = Array.isArray(msg.pedidos) ? msg.pedidos.slice(0, 50) : [];
    const portales = Array.isArray(msg.portales) ? msg.portales.slice(0, 10) : [];
    const guardar = (pedidos, portales) => _db.rpc('save_inbound_orders_v1', {
      p_orders: pedidos.map(p => ({ portal: p.portal, numero: p.numero, derivado: p.derivado || null, datos: p.datos || {} })),
      p_portals: portales.map(p => ({ portal: p.portal, sesion: !!p.sesion, leido: p.leido || null, numeros: p.numeros || [] }))
    });
    let { error } = await guardar(pedidos, portales);
    // La base todavía no acepta 24siete (migración 20261228210000): que no frene a los demás portales.
    if (error && !sinFuncion(error) && [...pedidos, ...portales].some(p => /\d/.test(p.portal))) {
      const sin = l => l.filter(p => !/\d/.test(p.portal));
      pedidos = sin(pedidos);
      ({ error } = await guardar(pedidos, sin(portales)));
    }
    if (sinFuncion(error)) { E.activo = false; return; }
    if (error) return; // sin confirmar: la extensión lo vuelve a mandar
    if (pedidos.length) global.postMessage({ canal: 'auxilios-pedidos', tipo: 'guardados', guardados: pedidos.map(p => ({ clave: p.clave, firma: p.firma })) }, location.origin);
    await cargar();
  }

  /* ── Pantalla ───────────────────────────────────────────────────────── */

  /* Vía de un servicio ya creado. Mientras no se haya leído la base no se afirma nada. */
  const viaDe = s => (E.leido ? E.vias[String(s.service_id)] || 'MANUAL' : '');

  const textoBusqueda = p => { const d = p.data || {}; return [p.order_number, p.portal, d.patente, d.vehiculo, d.cliente, d.origen, d.origen_localidad, d.destino, d.destino_localidad, d.diagnostico].filter(Boolean).join(' '); };
  const lista = () => (E.activo && puedeVer() ? E.pedidos.filter(p => { const of = oferta(p); return of !== 'cerrada' && !(p.gone && of); }) : []);
  /* Opciones del filtro Vía: sólo las que hay. */
  function viasDisponibles(servicios) {
    if (!E.leido) return [];
    const n = {};
    lista().forEach(p => { n[p.portal] = (n[p.portal] || 0) + 1; });
    (servicios || []).forEach(s => { const v = viaDe(s); n[v] = (n[v] || 0) + 1; });
    return Object.keys(n).sort((a, b) => viaTexto(a).localeCompare(viaTexto(b))).map(v => ({ value: v, label: viaTexto(v), hint: String(n[v]) }));
  }

  /* Un pedido que entra con la app abierta se avisa una vez; los que ya estaban al abrir, no. */
  function avisarNuevos() {
    const ids = lista().filter(p => !p.gone).map(p => p.order_id), nuevos = E.vistos ? lista().filter(p => !p.gone && !E.vistos.has(p.order_id)) : [];
    E.vistos = new Set([...(E.vistos || []), ...ids]);
    const uno = nuevos[0], texto = nuevos.length !== 1 ? `${nuevos.length} pedidos nuevos` : enSubasta(uno) ? `IKE abrió una subasta: ${uno.order_number}. Respondé la demora en Nexus` : `Nuevo pedido de ${nombrePortal(uno.portal)}: ${uno.order_number}`;
    if (nuevos.length) global.dispatchEvent(new CustomEvent('auxilios:pedidos-nuevos', { detail: { id: nuevos.map(p => p.order_id).sort().join(','), texto } }));
    if (nuevos.length && (nuevos.some(enSubasta) || !(auto() && auto().A.prendida))) avisar(texto, 'info');
  }

  /* Arriba de la tabla queda sólo la alerta de que el portal dejó de leerse. */
  function render() {
    const caja = document.getElementById('os-inbound-orders');
    if (!caja) return;
    const avisos = alertas(E.portales, E.ahora), S = O() && O().S;
    caja.hidden = !E.activo || !puedeVer() || (S && S.view !== 'active') || !avisos.length;
    if (caja.hidden) return;
    const html = avisos.map(a => `<p class="pe-alerta" role="alert">${ico('wifi-off')}<span>${esc(a)}</span></p>`).join('');
    if (caja.__html !== html) { caja.innerHTML = html; caja.__html = html; }
  }

  /* ── Cargar un pedido ── */

  const buscar = id => E.pedidos.find(x => String(x.order_id) === String(id));
  /* Al pedido le falta lo que sólo está en su hoja, y hay una extensión que puede traerlo ya. */
  function traible(p) {
    const portal = E.portales.find(x => x.portal === p.portal);
    return /^(SOS|CARDINAL|IKE)$/.test(p.portal) && !(p.data || {}).completo && !p.gone && !!E.version && !!portal && portal.session_ok && E.ahora - Date.parse(portal.last_read_at) < VIEJA;
  }
  const TRAER = 8000, TOPE = 45000;
  async function traer(p, sigue) {
    E.traido = '';
    global.postMessage({ canal: 'auxilios-pedidos', tipo: 'traer', portal: p.portal, numero: p.order_number }, location.origin);
    const clave = p.portal + ':' + p.order_number, desde = Date.now();
    let contesto = 0;
    while (sigue() && Date.now() - desde < TRAER) {
      await new Promise(r => setTimeout(r, 200));
      if (((buscar(p.order_id) || {}).data || {}).completo) break;
      if (E.traido === clave && !contesto) contesto = Date.now();
      if (contesto && Date.now() - contesto > 3000) break; // contestó, pero sin nada nuevo
    }
    return buscar(p.order_id) || p;
  }

  /* Tapa la pantalla con la ficha en bloques vacíos hasta que el servicio esté validado: el operador nunca ve un formulario a medio completar. */
  function mostrarCarga(p) {
    const donde = nombrePortal(p.portal), pasos = { portal: `Trayendo los datos del pedido desde ${donde}…`, prestadora: 'Buscando tarifas y tipo de servicio…', direcciones: 'Ubicando las direcciones y la base más cercana…', km: 'Calculando el recorrido…' };
    const c = { cancelado: false, abierto: true }, modal = () => document.getElementById('modal-operador-wizard');
    const e = global.AuxServicioEsqueleto.poner({ titulo: 'Cargando el servicio', detalle: `${donde} · ${p.order_number}`, paso: pasos.prestadora, cancelar: () => { c.cancelado = true; c.cerrar(true); if (c.alCancelar) c.alCancelar(); } });
    c.paso = k => { if (!c.abierto) return; e.paso(pasos[k]); if (modal()) modal().inert = true; };
    c.cerrar = volver => { if (!c.abierto) return; c.abierto = false; clearTimeout(corte); if (modal()) modal().inert = false; e.cerrar(volver); };
    // Si algo no contesta, no queda tapado para siempre.
    const corte = setTimeout(() => { if (c.abierto) { c.cerrar(); avisar('Está tardando más de lo normal. Revisá los datos que falten.', 'info'); } }, TOPE);
    return c;
  }
  /* Lo que el sistema no pudo validar solo y tiene que mirar el operador. */
  function sinValidar(w) {
    const d = w.data, f = [], hay = k => d[k] !== '' && d[k] != null, uno = !!(w.items || []).find(x => x.concept_id === d.primary_concept_id && x.single_address);
    if (!d.company_id) f.push('la prestadora');
    if (!d.primary_concept_id) f.push('el tipo de servicio');
    if (!hay('origin_lat')) f.push('la dirección de origen');
    if (!uno && !hay('destination_lat')) f.push('la dirección de destino');
    if (!d.billing_base_id) f.push('la base');
    if (!f.length && !(Number(d.estimated_distance_km) > 0)) f.push('los kilómetros');
    return f;
  }

  const elegido = id => { const el = document.getElementById(id); return el && el.value ? (el.options[el.selectedIndex] || {}).text : ''; };
  const campoDe = foco => (foco === 'peajes' ? document.querySelector('.osv4-reactive .osca-format') : document.getElementById(foco));
  const cajaDe = foco => { const el = campoDe(foco); return el && (foco === 'peajes' ? el : el.closest('label') || el.closest('.osv4-address-input') || el); };
  /* Quién lo tiene según el portal, listo para usar de un toque. El chofer es el que hoy tiene abierta la jornada de ese móvil. */
  function equipoPortal(w) {
    const t = w.data.logistics_type !== 'third_party' && !w.data.assigned_truck_id && movilNuestro(w.portalAuto.portal, w.portalAuto.movil, O().S.trucks);
    if (!t) return '';
    const chofer = t.active_driver_id && O().driver(t.active_driver_id);
    return `<button type="button" class="pe-usar" data-pe-movil="${esc(t.truck_id)}">Usar Móvil ${esc(cifras(t.numero_interno))}${chofer ? ' con ' + esc(global.AuxTexto.toTitleCase(chofer.full_name)) : ''}</button>`;
  }
  function usarMovil(id) {
    const el = document.getElementById('osv4-truck');
    if (!el) return;
    el.value = id;
    if (el.value !== id) return avisar('Ese móvil no está disponible ahora.', 'info');
    el.dispatchEvent(new Event('change', { bubbles: true }));
    setTimeout(guiar, 0);
  }
  function guiar() {
    const caja = document.getElementById('osv4-guia'), w = O() && O().S && O().S.wizard;
    if (!caja) return;
    if (w && w.mode !== 'create') {
      const D = global.AuxServiciosDetalle, html = (D && D.cargadoSolo && O().service(w.serviceId) && D.cargadoSolo(O().service(w.serviceId), O().canManage())) || '';
      caja.hidden = !html;
      if (caja.__html !== html) { caja.innerHTML = html; caja.__html = html; }
      return;
    }
    const demora = document.querySelector('#osv4-delay [data-delay-pending]');
    const g = guia(w, { peajes: ((O().commercialState && O().commercialState()) || {}).toll_coverage_mode, demora: !!demora && !demora.hidden, chofer: elegido('osv4-driver'), movil: elegido('osv4-truck') });
    caja.hidden = !g;
    document.querySelectorAll('.pe-falta').forEach(x => x.classList.remove('pe-falta'));
    if (!g) return;
    g.pasos.filter(p => p.estado === 'falta').forEach(p => { const c = cajaDe(p.foco); if (c) c.classList.add('pe-falta'); });
    const html = `<div class="pe-guia-que" role="status">${ico(g.listo ? 'circle-check' : 'list-checks')}<div><b>${esc(g.titulo)}</b><small>${esc(g.detalle)}</small></div>${equipoPortal(w)}</div><ul>${g.pasos.map(p => `<li><button type="button" class="is-${p.estado}" data-pe-ir="${p.foco}">${ico(p.estado === 'ok' ? 'check' : 'pencil')}<span>${esc(p.texto)}</span>${p.estado === 'ok' ? '<i class="pe-sr">, listo</i>' : ''}</button></li>`).join('')}</ul>`;
    caja.classList.toggle('is-listo', g.listo);
    if (caja.__html !== html) {
      const foco = caja.contains(document.activeElement) ? document.activeElement.dataset.peIr : '';
      caja.innerHTML = html; caja.__html = html;
      if (foco) { const b = caja.querySelector(`[data-pe-ir="${foco}"]`); if (b) b.focus(); }
    }
    return g;
  }
  /* Lleva al campo y lo deja con el foco puesto. */
  function irA(foco) {
    const caja = cajaDe(foco), el = campoDe(foco);
    if (!caja) return;
    caja.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const visible = x => x && x.offsetParent !== null && !x.disabled;
    const destino = [el, ...caja.querySelectorAll('button, input, select')].find(x => x && x.matches('button, input, select, textarea') && visible(x));
    if (destino) destino.focus({ preventScroll: true });
  }

  let abriendo = false;
  async function abrir(id) {
    if (abriendo) return;
    abriendo = true;
    try { await abrirPedido(id); } catch (e) { avisar(e.message || 'No se pudo abrir el pedido.', 'error'); } finally { abriendo = false; if (!(O() && O().S.wizard)) E.abierto = ''; }
  }
  async function abrirPedido(id) {
    let p = buscar(id); const o = O();
    if (!p || !o) return;
    if (oferta(p)) return avisar(estado(p).nota + '.', 'info');
    if (auto() && auto().A.ahora === p.order_id) return avisar('Este pedido se está cargando solo.', 'info');
    E.abierto = p.order_id;
    let carga = mostrarCarga(p);
    // Mientras se pide la marca ya se van ubicando las direcciones: son las dos cosas que más esperan.
    let lugares = traible(p) ? null : ubicarLugares(p);
    const toma = await tomar(p.order_id, true);
    if (carga.cancelado) { await tomar(p.order_id, false); return; }
    if (!toma.ok) {
      const pedir = global.OperatorServiceLifecycleV2 && global.OperatorServiceLifecycleV2.confirmAction;
      carga.cerrar(true);
      E.tomados[p.order_id] = toma.por;
      if (o.renderServices) o.renderServices();
      if (!pedir) return avisar(`Lo está cargando ${toma.por}.`, 'info');
      if (!await pedir({ title: `Lo está cargando ${toma.por}`, subtitle: `${nombrePortal(p.portal)} · ${p.order_number}`, message: 'Si lo cargan los dos, sólo se guarda el primero.', confirmLabel: 'Cargarlo yo' })) return;
      await tomar(p.order_id, true, true);
      delete E.tomados[p.order_id];
      carga = mostrarCarga(p);
    }
    try {
      if (!lugares) { carga.paso('portal'); p = await traer(p, () => carga.abierto); lugares = ubicarLugares(p); }
      if (carga.cancelado) { await tomar(p.order_id, false); return; }
      const w = await completarFormulario(p, o, carga, lugares);
      if (!w || carga.cancelado || o.S.wizard !== w) return;
      const falta = sinValidar(w), g = guiar();
      carga.cerrar();
      // La guía ya dice qué falta: el foco va al primer dato pendiente.
      const primero = g && g.pasos.find(x => x.estado === 'falta');
      if (primero) setTimeout(() => { if (o.S.wizard === w) irA(primero.foco); }, 60);
      if (!g) avisar(falta.length ? `Falta revisar ${falta.join(', ')}.` : 'Servicio validado. Elegí chofer y móvil.', falta.length ? 'info' : 'success');
    } finally { carga.cerrar(); }
  }
  /* Las dos puntas a la vez, cada una con su sesión de Google. */
  function ubicarLugares(p) {
    const d = p.data || {}, una = lado => reconocer(lugarDe(d, lado), d[lado + '_provincia'], referenciaDe(d, lado), d[lado + '_geo'], auto().nuevoMapa()).catch(() => null);
    return { origen: una('origen'), destino: enElLugar(d) ? Promise.resolve(null) : una('destino') };
  }
  async function completarFormulario(p, o, carga, lugares) {
    carga.paso('prestadora');
    await o.openWizard();
    const w = o.S.wizard;
    if (!w || w.mode !== 'create' || w.error) { await tomar(p.order_id, false); return null; }
    const cerrar = () => { if (o.S.wizard === w) global.cerrarNuevoServicio(true); };
    mantener(p.order_id, w);
    if (carga.cancelado) { cerrar(); return null; }
    carga.alCancelar = cerrar;
    carga.paso('prestadora');
    // La hora es la del portal, no la de carga: con la demora prometida da la hora a la que hay que llegar.
    const derivado = Date.parse(p.derived_at), demora = demoraPrometida(p);
    if (derivado <= Date.now() || (p.portal === '24SIETE' && derivado)) global.osSetServicio('scheduled_for', new Date(derivado - 3 * 36e5).toISOString().slice(0, 16));
    if (demora) global.osSetServicio('granted_delay_minutes', demora);
    if (p.company_id) await global.seleccionarEmpresaServicio(p.company_id);
    if (o.S.wizard !== w) return null; // lo cerraron mientras cargaba
    for (const [k, v] of Object.entries(campos(p))) global.osSetServicio(k, v);
    const d = p.data || {}, desde = lugarDe(d, 'origen'), hasta = lugarDe(d, 'destino');
    if (desde.calle) global.osSetServicio('origin', desde.texto);
    if (hasta.calle) global.osSetServicio('destination', hasta.texto);
    w.portalAuto = { portal: p.portal, zona: d.zona || '', donde: nombrePortal(p.portal), movil: d.movil_asignado && enPortal(d, p.portal) !== 'libre' ? movilTexto(d.movil_asignado) : '', pistas: { origin: referenciaDe(d, 'origen'), destination: referenciaDe(d, 'destino') } };
    const peajes = formatoPeajes(d.peaje);
    if (peajes) o.setCommercialCoverage?.(peajes);
    const tipo = tipoSugerido(d, w.items);
    if (tipo && !w.data.primary_concept_id) { w.portalAuto.tipo = tipo.id; w.portalAuto.tipoTexto = tipo.porque; await global.seleccionarPrincipalServicio(tipo.id); }
    if (o.S.wizard !== w) return null;
    global.OperatorServiceWorkspaceV2?.hydrate?.();
    global.validarCodigoPrestadoraServicio?.();
    const R = global.OperatorServiceWorkspaceReactiveV1;
    if (!R || !R.autoAddress) return w;
    carga.paso('direcciones');
    // El destino va primero: al validar el origen se elige la base y el recorrido se calcula una sola vez.
    const uno = !!(w.items || []).find(x => x.concept_id === w.data.primary_concept_id && x.single_address);
    const validar = async (kind, sit, provincia, r, referencia) => {
      // Segura: ya se sabe el punto y no hace falta volver a preguntar. Lo probable se ofrece en la lista con su motivo y lo elige
      // el operador: la dirección define los km y el precio.
      if (r && r.nivel === 'segura') { if (kind === 'origin') carga.paso('km'); return R.setAddress(kind, r); }
      if (r) { w.portalAuto.pistas[kind] = [r.porque, referencia].filter(Boolean).join('. '); }
      return R.autoAddress(kind, r ? r.consulta : consultas(sit, provincia)[0], () => -1, kind === 'origin', () => true);
    };
    const [de, a] = await Promise.all([lugares.origen, uno ? null : lugares.destino]);
    if (o.S.wizard !== w) return null;
    if ((hasta.calle || d.destino_geo) && !uno) await validar('destination', hasta, d.destino_provincia, a, w.portalAuto.pistas.destination);
    if (o.S.wizard === w && (desde.calle || d.origen_geo)) await validar('origin', desde, d.origen_provincia, de, w.portalAuto.pistas.origin);
    return w;
  }

  async function descartar(id) {
    const p = E.pedidos.find(x => String(x.order_id) === String(id));
    if (!p) return;
    const pedir = global.OperatorServiceLifecycleV2 && global.OperatorServiceLifecycleV2.confirmAction;
    if (!pedir) return avisar('No se pudo abrir la confirmación.', 'error');
    if (!await pedir({ title: 'Descartar pedido', subtitle: `${nombrePortal(p.portal)} · ${p.order_number}`, message: (E.tomados[p.order_id] ? `Lo está cargando ${E.tomados[p.order_id]}. ` : '') + 'Sale de la lista para todos. No cambia nada en el portal de la prestadora.', confirmLabel: 'Descartar', tone: 'danger' })) return;
    const { error } = await _db.rpc('discard_inbound_order_v1', { p_order_id: p.order_id, p_discard: true });
    if (error) return avisar('No se pudo descartar el pedido. Volvé a intentarlo.', 'error');
    await cargar();
  }

  function iniciar() {
    document.addEventListener('click', ev => {
      if (ev.target.closest && ev.target.closest('#osv4-guia [data-hd="revisado"]')) { Promise.resolve(auto().revisado(O().S.wizard.serviceId, true)).then(guiar); return; }
      const usar = ev.target.closest && ev.target.closest('#osv4-guia [data-pe-movil]');
      if (usar) return usarMovil(usar.dataset.peMovil);
      const ir = ev.target.closest && ev.target.closest('[data-pe-ir]');
      if (ir) return irA(ir.dataset.peIr);
      // El botón carga; tocar el resto de la fila abre el detalle (servicios-vista-v1.js).
      const b = ev.target.closest && ev.target.closest('#os-table-body [data-pe="cargar"]');
      if (b && puedeCargar()) abrir(b.closest('tr').dataset.inboundId);
    });
    const saludar = () => { if (puedeCargar() && E.activo) global.postMessage({ canal: 'auxilios-pedidos', tipo: 'listo' }, location.origin); };
    global.addEventListener('message', ev => {
      if (ev.source !== global || ev.origin !== location.origin || !ev.data || ev.data.canal !== 'auxilios-pedidos') return;
      if (ev.data.tipo === 'version') E.version = String(ev.data.version || '');
      if (ev.data.tipo === 'traido') E.traido = ev.data.portal + ':' + ev.data.numero;
      if (ev.data.tipo === 'hola') saludar();
      if (ev.data.tipo === 'pedidos') recibir(ev.data).catch(() => {});
    });
    const vuelta = () => { if (document.visibilityState !== 'hidden') cargar().catch(() => {}); saludar(); };
    vuelta();
    global.postMessage({ canal: 'auxilios-pedidos', tipo: 'version?' }, location.origin);
    setInterval(vuelta, 60000);
    // «Lo está cargando…» se refresca más seguido que la lista, y sólo se redibuja si cambió.
    setInterval(async () => {
      if (!E.activo || !E.leido || E.cargando || E.sinTomar || document.visibilityState === 'hidden' || !document.getElementById('os-table-body')) return;
      if (await leerTomados().catch(() => false) && O() && O().renderServices) O().renderServices();
    }, 15000);
  }

  const api = { E, VENTANA, enSubasta, promesaDe, basePortal, avisarNuevos, movilNuestro, cifras, tipoSegunPortal, tomar, esquina, referenciaDe, lugarDe, tieneAltura, consultas, enZona, pista, oferta, sinValidar, traible, enPortal, demoraPrometida, formatoPeajes, reloj, direccionSegura, tipoSugerido, baseCercana, etiquetaBase, origenListo, notaAuto, render, cargar, abrir, campos, faltantes, observaciones, alertas, edad, patenteTapada, estado, espera, lista, guia, guiar, sitio, enElLugar, movilTexto, nombrePortal, textoPeajes, descartar, textoBusqueda, viaDe, viaTexto, viasDisponibles };
  global.AuxPedidosEntrantes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
