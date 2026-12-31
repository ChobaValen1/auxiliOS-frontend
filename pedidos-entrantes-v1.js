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
  const E = { pedidos: [], portales: [], vias: {}, ahora: 0, activo: true, leido: false, cargando: false, vistos: null, tomados: {}, sinTomar: false, version: '', traido: '' };
  const VENTANA = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 8)).join('');
  const VIEJA = 5 * 60000;
  /* Espera desde que la prestadora lo derivó: ámbar a los 15 min, rojo a los 30. */
  const ESPERA_AVISO = 15, ESPERA_ROJO = 30;
  const TZ = 'America/Argentina/Buenos_Aires';

  /* ── Reglas (sin pantalla, con pruebas) ─────────────────────────────── */

  /* El portal viaja en mayúsculas; en pantalla va como se lo nombra. */
  const nombrePortal = v => (String(v || '').length > 3 ? v[0] + v.slice(1).toLowerCase() : String(v || ''));
  /* Dónde abre el operador los pedidos de cada prestadora. */
  const DONDE = { CARDINAL: 'el Asignador de AsistManager', '24SIETE': 'Asistencias de 24siete', WAYLA: 'Asistencias de Wayla' };
  /* Portales que no todos los días están abiertos: sólo se avisa si se leyeron hace poco. */
  const OCASIONAL = { '24SIETE': 12 * 36e5, WAYLA: 12 * 36e5 };
  /* 24siete primero pide cotización: hasta que la confirman no es un servicio nuestro. */
  function oferta(p) {
    const e = String((p.data || {}).estado || '');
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
      d.peaje && 'Peaje: ' + d.peaje, d.importe && !/^0+([.,]0+)?$/.test(d.importe) && 'Importe a cobrar: ' + d.importe, d.programado && 'Programado: ' + d.programado, d.referencia, d.kms && !/^0*([.,]0*)?$/.test(d.kms) && 'Km informados por la prestadora: ' + d.kms, d.referencia_servicio && 'Referencia de servicio:\n' + enRenglones(d.referencia_servicio), d.observaciones
    ].filter(Boolean).join('\n');
  }
  /* ── Qué está pasando con el pedido en el portal ── */

  /* 'llegada', 'asignado' o 'libre'. '' = el portal no lo dijo. */
  function enPortal(d) {
    const e = String(d.estado || '');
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
    const cliente = /(cargo|cuenta) del? (cliente|socio)/, nuestro = /sin cargo|(cargo|cuenta) de (?!l? ?(cliente|socio))/;
    const partes = t.split('/').map(x => (cliente.test(x) || /cargo del cliente/.test(x) ? 'c' : nuestro.test(x) ? 'p' : '?'));
    if (partes.includes('?') || (cliente.test(t) && nuestro.test(t) && partes.length === 1)) return '';
    return partes.every(x => x === 'c') ? 'customer_roundtrip' : partes.every(x => x === 'p') ? 'provider_roundtrip' : 'mixed_manual';
  }
  const PEAJES = { customer_roundtrip: 'Peajes a cargo del cliente', provider_roundtrip: 'Peajes a cargo de la prestadora', mixed_manual: 'Peajes: uno y uno' };
  const movilTexto = v => (/^\d+$/.test(v) ? 'Móvil ' + v : v);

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

  const plano = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  /* Localidades del partido de La Plata: Google las nombra a veces por su nombre y a veces «La Plata». */
  const LA_PLATA = ['la plata', 'villa elvira', 'tolosa', 'los hornos', 'city bell', 'gonnet', 'manuel b gonnet', 'ringuelet', 'san carlos', 'altos de san lorenzo', 'melchor romero', 'lisandro olmos', 'olmos', 'abasto', 'angel etcheverry', 'etcheverry', 'villa elisa', 'jose hernandez', 'gorina', 'joaquin gorina', 'arturo segui'];
  /* Tratamientos y tipos de calle: cada uno los escribe a su manera, no distinguen una dirección de otra. */
  const SOBRA = /^(calle|c|avenida|av|avda|n|nro|numero|al|de|del|la|las|los|el|y|e|gral|general|dr|doctor|pres|pte|presidente|cnel|coronel|bv|blvd|boulevard|int|intendente|gob|gdor|gobernador|ing|ingeniero|alte|almirante|cap|capitan|tte|teniente|cte|cdte|comandante|brig|brigadier|prof|profesor|sgto|sargento)$/;
  const calleClave = v => plano(v).replace(/\bp\.?\s?º\.?/g, 'paseo ').replace(/\bdiag(onal)?\b\.?/g, 'diag').replace(/\b(pje|psje)\b\.?/g, 'pasaje').split(/[^a-z0-9]+/).filter(x => x && !SOBRA.test(x));
  const zonaClave = v => plano(v).replace(/[^a-z0-9]+/g, ' ').trim().replace(/^[a-z]\d{4}[a-z]{0,3} /, '').replace(/\b(gral|gdor|gob|pte|int|cnel|ing|sta|sto|cdad)\b/g, x => ({ gral: 'general', gdor: 'gobernador', gob: 'gobernador', pte: 'presidente', int: 'intendente', cnel: 'coronel', ing: 'ingeniero', sta: 'santa', sto: 'santo', cdad: 'ciudad' }[x]));
  /* Localidades que el portal y Google nombran distinto. */
  const OTRO_NOMBRE = { 'general madariaga': 'general juan madariaga', 'ciudad autonoma de buenos aires': 'caba' };
  /* Posición de la sugerencia de Google que es, sin duda, la dirección del pedido: misma calle, misma altura y misma
     localidad, y una sola que cumpla. Si no, -1 y la elige el operador: la dirección define los km y el precio. */
  const VIA_NUMERADA = /^(diag|ruta|rn|rp|autopista|au|paseo|alameda|pasaje|camino)$/;
  /* «Calle 607 & Calle 10»: las dos calles, sin importar el orden. null = no es una esquina. */
  function esquina(v) {
    const lado = x => {
      const k = calleClave(x), n = k.length;
      // «Calle 149 1100 & Calle 13»: en una esquina la altura sobra.
      if (n > 1 && /^\d+$/.test(k[n - 1]) && (/^\d+$/.test(k[n - 2]) || (Number(k[n - 1]) >= 100 && !VIA_NUMERADA.test(k[n - 2])))) k.pop();
      return k.join(' ');
    };
    const p = plano(v).split(/&|\besq(?:uina)?\b\.?|\sy\s/).map(lado).filter(Boolean);
    return p.length === 2 ? p.sort().join('|') : null;
  }
  /* «V. Fair» es «Vicente Fair»: una inicial vale por su palabra, si además coincide una palabra entera. */
  function mismasPalabras(quiero, hay) {
    const letra = x => /^[a-z]$/.test(x), igual = (x, y) => x === y || (letra(x) && /^[a-z]/.test(y) && y[0] === x) || (letra(y) && /^[a-z]/.test(x) && x[0] === y);
    return quiero.every(x => hay.some(y => igual(x, y))) && quiero.slice(0, -1).some(x => !letra(x) && hay.includes(x));
  }
  function mismaAltura(calle, hay) {
    // «Los Laureles - 502 2534»: la calle con sus dos nombres. Alcanza con uno.
    const dos = calle.match(/^(.+?)\s+-\s+(.+?)\s+(\d+)$/), formas = [calle, ...(dos ? [`${dos[1]} ${dos[3]}`, `${dos[2]} ${dos[3]}`] : [])];
    return formas.some(f => {
      const quiero = calleClave(f), alt = quiero[quiero.length - 1];
      if (quiero.length === 2 && VIA_NUMERADA.test(quiero[0])) return false; // «RUTA 74» o «PASEO 128»: es el nombre de la calle, falta la altura
      return quiero.length > 1 && /^\d+$/.test(alt) && hay[hay.length - 1] === alt && mismasPalabras(quiero, hay) && hay.every(x => quiero.includes(x) || !/\d|^(diag|bis)$/.test(x));
    });
  }
  function enZona(sit, s) {
    const loc = zonaClave(sit.localidad), nombres = LA_PLATA.includes(loc) ? [loc, 'la plata'] : [loc, OTRO_NOMBRE[loc]].filter(Boolean);
    const partes = String(s.secondaryText || String(s.text || '').split(',').slice(1).join(',')).split(',').map(zonaClave);
    // La ciudad de Buenos Aires a veces viene sola como «Buenos Aires»; en la provincia, antes va la localidad.
    return !!loc && (partes.some(x => nombres.includes(x)) || (nombres.includes('caba') && partes[0] === 'buenos aires'));
  }
  function direccionSegura(sit, sugerencias) {
    const cruce = esquina(sit.calle);
    const sirven = (sugerencias || []).map((s, i) => {
      const titulo = s.mainText || String(s.text || '').split(',')[0], otra = esquina(titulo);
      // Una esquina no es una altura: «607 y 10» no es «Calle 607 número 10».
      const igual = cruce || otra ? cruce === otra : mismaAltura(sit.calle, calleClave(titulo));
      return igual && enZona(sit, s) ? i : -1;
    }).filter(i => i >= 0);
    return sirven.length === 1 ? sirven[0] : -1;
  }
  /* Google a veces acepta «C. 467 158» y ubica sólo la calle: sin la altura, el punto puede quedar a varias cuadras. */
  function tieneAltura(sit, encontrada) {
    const k = calleClave(sit.calle), alt = k[k.length - 1], cruce = esquina(sit.calle);
    // Una esquina que vuelve como «Melchor Romero» es el centro de la localidad, no la esquina.
    if (cruce) { const calle = String(encontrada).split(',')[0], hay = calleClave(calle); return !!esquina(calle) || cruce.split('|').some(x => x.split(' ').every(y => hay.includes(y))); }
    return !/^\d+$/.test(alt || '') || calleClave(encontrada).includes(alt);
  }
  /* Cómo se le pregunta a Google. Si la primera no alcanza: la esquina dada vuelta y con la ciudad, o el lugar que nombra la referencia de una ruta. */
  function consultas(sit, provincia, referencia) {
    const armar = (...x) => x.filter(Boolean).join(', ').slice(0, 180), lista = [armar(sit.texto, provincia)], cruce = esquina(sit.calle);
    if (cruce) {
      const [a, b] = cruce.split('|').map(x => (/^\d+$/.test(x) ? 'Calle ' + x : x)), ciudad = LA_PLATA.includes(zonaClave(sit.localidad)) ? 'La Plata' : sit.localidad;
      lista.push(armar(`${a} & ${b}`, ciudad, provincia), armar(`${b} & ${a}`, ciudad, provincia));
    } else if (/^(ruta|rn|rp|autopista)\b/i.test(sit.calle)) {
      const punto = String(referencia || '').split(/[>;|]|\/\/|\.\s/).map(x => x.trim()).filter(x => x.length > 5 && !/^(ruta|mano|vhc|vh|veh|entre|e\/)/i.test(x))[0];
      if (punto) lista.push(armar(punto.replace(/^(fte|frente|al lado)\.?\s+(a|al|de|del)\s+/i, '').replace(/\bserv\b\.?/i, 'servicio'), sit.localidad, provincia));
    }
    return [...new Set(lista)];
  }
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
    const b = baseCercana(w.context && w.context.bases, d.origin_lat, d.origin_lng);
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
    const quien = E.tomados[p.order_id];
    if (quien && !p.loaded_in) return { key: 'tomado', label: 'Cargando', nota: `Lo está cargando ${quien}` };
    if (p.loaded_in) return { key: 'revisar', label: 'Ya cargado', nota: `Está en Servicios como ${p.loaded_in}: corregí la prestadora` };
    const of = oferta(p);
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
    const d = p.data || {}, fase = enPortal(d), donde = nombrePortal(p.portal), falta = Math.round((Date.parse(d.prometida) - ahora) / 60000);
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
      if (!p.last_read_at || ahora - Date.parse(p.last_read_at) > VIEJA) return `No se está leyendo ${n}${p.last_read_at ? ' (última lectura ' + edad(p.last_read_at, ahora) + ')' : ''}. Abrí ${DONDE[p.portal] || 'su portal'} en Chrome para recibir los pedidos.`;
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
      await leerTomados();
      avisarNuevos();
      if (document.getElementById('os-table-body') && O() && O().renderServices) O().renderServices(); else render();
    } finally { E.cargando = false; }
  }

  /* ── Quién lo está cargando ─────────────────────────────────────────── */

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
    let renovado = Date.now(), avisado = false;
    const t = setInterval(async () => {
      if (!O() || O().S.wizard !== w) { clearInterval(t); if (!avisado) await tomar(id, false); return; }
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

  const fecha = (iso, op) => new Date(iso).toLocaleString('es-AR', Object.assign({ timeZone: TZ }, op));
  const dia = iso => fecha(iso, { day: '2-digit', month: '2-digit', year: '2-digit' });
  const hora = iso => fecha(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const llegada = p => p.derived_at || p.first_seen_at;

  function viaHtml(v) {
    const icono = v === 'MANUAL' ? 'pencil' : v === 'CHOFER' ? 'user' : 'download';
    return `<small class="pe-via" data-via="${v === 'MANUAL' || v === 'CHOFER' ? v.toLowerCase() : 'portal'}">${ico(icono)}<span><span class="pe-sr">Vía: </span>${esc(viaTexto(v))}</span></small>`;
  }
  /* Vía de un servicio ya creado. Mientras no se haya leído la base no se afirma nada. */
  const viaDe = s => (E.leido ? E.vias[String(s.service_id)] || 'MANUAL' : '');

  const lugar = (sit, tipo) => `<div class="os-route-line"><span class="os-hist-place ${tipo === 'Origen' ? 'from' : 'to'}"><i aria-hidden="true"></i><span class="os-route-text">${esc(sit.calle && sit.localidad ? sit.calle + ' · ' + sit.localidad : sit.texto || tipo + ' sin informar')}</span></span></div>`;
  const nada = '<b class="os-muted-value">—</b>';

  /* Una celda por columna de la tabla de Servicios, en vista compacta o amplia. */
  function celda(k, p) {
    const d = p.data || {}, desde = sitio(d.origen, d.origen_localidad), hasta = sitio(d.destino, d.destino_localidad), iso = llegada(p);
    const movil = d.movil_asignado && enPortal(d) !== 'libre' ? `<small class="pe-dato">${esc(movilTexto(d.movil_asignado))} en ${esc(nombrePortal(p.portal))}</small>` : '';
    if (k === 'when' || k === 'datetime') return `<b>${esc(dia(iso))}</b><small class="os-scheduled-time">${esc(hora(iso))}</small>`;
    if (k === 'company' || k === 'provider') return `<b>${esc(nombrePortal(p.portal))}</b>`;
    if (k === 'type') return d.diagnostico || d.movil ? `<small class="pe-diag"><span class="pe-sr">Diagnóstico: </span>${esc([d.diagnostico, d.movil && 'Pide ' + d.movil.toLowerCase()].filter(Boolean).join(' · '))}</small>` : nada;
    if (k === 'code') return `<b class="os-service-code">${esc(p.order_number)}</b>${viaHtml(p.portal)}`;
    if (k === 'route') return desde.texto || hasta.texto ? `<div class="os-hist-route">${lugar(desde, 'Origen')}${!hasta.texto && enElLugar(d) ? '<span class="os-muted-value">Se atiende en el lugar</span>' : lugar(hasta, 'Destino')}</div>${PEAJES[formatoPeajes(d.peaje)] ? `<small class="pe-dato">${esc(PEAJES[formatoPeajes(d.peaje)])}</small>` : ''}` : '<span class="os-muted-value">Sin datos todavía</span>';
    if (k === 'origin' || k === 'destination') { const s = k === 'origin' ? desde : hasta; return s.texto ? `<b>${esc(s.calle || s.localidad)}</b>${s.calle && s.localidad ? `<small class="os-location-locality">${esc(s.localidad)}</small>` : ''}` : nada; }
    if (k === 'client') return d.patente || d.vehiculo ? `<b>${esc(d.patente || 'Sin patente')}</b><small>${esc([d.vehiculo || 'Sin marca / modelo', d.color].filter(Boolean).join(' · '))}</small>${d.cliente || d.telefono ? `<small class="pe-dato">${esc([d.cliente, d.telefono].filter(Boolean).join(' · '))}</small>` : ''}` : nada;
    if (k === 'status') {
      const e = estado(p), t = reloj(p, E.ahora);
      return `<span class="os-status pe-estado is-${e.key}">${esc(e.label)}</span>${p.gone || oferta(p) === 'esperando' ? '' : `<small class="os-alert-time is-${t.nivel}" data-alert="inbound">${ico('clock')}<span>${esc(t.texto)}</span></small>`}${e.nota ? `<small class="pe-nota">${esc(e.nota)}</small>` : ''}`;
    }
    if (k === 'delay') { const m = demoraPrometida(p); return m ? `<b>${m} min</b><small>Hasta ${esc(hora(d.prometida))}</small>` : nada; }
    if ((k === 'crew' || k === 'driver' || k === 'mobile') && !(puedeCargar() && k !== 'mobile' && !oferta(p))) return movil || nada;
    if (k === 'crew' || k === 'driver') return `<button type="button" class="btn pe-cargar" data-pe="cargar" data-id="${esc(p.order_id)}" aria-label="Cargar el pedido ${esc(p.order_number)}">${ico('plus')}Cargar</button>${movil}`;
    if (k === 'actions') return puedeCargar() ? `<button type="button" class="pe-descartar" data-pe="descartar" data-id="${esc(p.order_id)}" aria-label="Descartar el pedido ${esc(p.order_number)}" data-ax-tip="Descartar">${ico('x')}</button>` : '';
    return nada;
  }
  /* data-inbound-id y no data-service-id: los menús de estado, el mapa y el resto sólo actúan sobre servicios. */
  function fila(p, columnas, titulo) {
    const cols = columnas.slice();
    // Si ocultaron Chofer, «Cargar» va debajo del estado: el pedido siempre se puede cargar.
    const sinLugar = !cols.includes('crew') && !cols.includes('driver');
    return `<tr class="pe-pedido is-${estado(p).key}${p.gone || E.tomados[p.order_id] || oferta(p) === 'esperando' ? '' : reloj(p, E.ahora).nivel === 'danger' ? ' os-alert-danger' : ' os-alert-warn'}" data-inbound-id="${esc(p.order_id)}">${cols.map(k => `<td class="col-${k}${k === 'actions' ? ' actions' : ''}" data-label="${esc(k === 'type' ? 'Diagnóstico' : titulo(k))}">${celda(k, p)}${k === 'status' && sinLugar && puedeCargar() && !oferta(p) ? celda('crew', p) : ''}</td>`).join('')}</tr>`;
  }
  /* En «Todos», un título separa lo que falta cargar de los servicios. */
  function separar(pedidos, servicios, columnas) {
    const titulo = (texto, n, clase) => `<tr class="pe-separador ${clase}"><th scope="colgroup" colspan="${columnas}"><span>${texto} <b>${n}</b></span></th></tr>`;
    return pedidos.length && servicios ? [titulo('Pedidos de los portales para cargar', pedidos.length, 'is-pedidos'), titulo('Servicios', servicios, 'is-servicios')] : ['', ''];
  }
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
    if (nuevos.length) avisar(nuevos.length === 1 ? `Nuevo pedido de ${nombrePortal(nuevos[0].portal)}: ${nuevos[0].order_number}` : `${nuevos.length} pedidos nuevos`, 'info');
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
    return /^(SOS|CARDINAL)$/.test(p.portal) && !(p.data || {}).completo && !p.gone && !!E.version && !!portal && portal.session_ok && E.ahora - Date.parse(portal.last_read_at) < VIEJA;
  }
  const TRAER = 15000, TOPE = 45000;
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

  /* Tapa la pantalla hasta que el servicio esté validado: el operador nunca ve un formulario a medio completar. */
  function mostrarCarga(p) {
    const donde = nombrePortal(p.portal), pasos = [['portal', `Datos del pedido en ${donde}`], ['prestadora', 'Prestadora, tarifas y tipo de servicio'], ['direcciones', 'Direcciones y base'], ['km', 'Recorrido y kilómetros']];
    const foco = document.activeElement, d = document.createElement('div');
    d.id = 'pe-cargando'; d.tabIndex = -1; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'pe-cargando-t');
    d.innerHTML = `<div class="pe-carga"><h2 id="pe-cargando-t">Cargando el servicio</h2><p>${esc(donde)} · ${esc(p.order_number)}</p><ol aria-live="polite">${pasos.map(([k, t]) => `<li data-paso="${k}"><i aria-hidden="true"></i><span>${esc(t)}</span></li>`).join('')}</ol><button type="button" class="btn" data-pe-cancelar>Cancelar</button></div>`;
    const c = { cancelado: false, abierto: true }, modal = () => document.getElementById('modal-operador-wizard');
    c.paso = k => { let antes = true; d.querySelectorAll('li').forEach(li => { if (li.dataset.paso === k) { antes = false; li.className = 'is-ahora'; } else li.className = antes ? 'is-listo' : ''; }); if (modal()) modal().inert = true; };
    c.cerrar = () => { if (!c.abierto) return; c.abierto = false; clearTimeout(corte); d.remove(); if (modal()) modal().inert = false; };
    const cancelar = () => { c.cancelado = true; c.cerrar(); if (foco && foco.isConnected) foco.focus({ preventScroll: true }); if (c.alCancelar) c.alCancelar(); };
    d.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Escape') { ev.preventDefault(); cancelar(); } if (ev.key === 'Tab') { ev.preventDefault(); d.querySelector('button').focus(); } });
    d.querySelector('button').addEventListener('click', cancelar);
    // Si algo no contesta, no queda tapado para siempre.
    const corte = setTimeout(() => { if (c.abierto) { c.cerrar(); avisar('Está tardando más de lo normal. Revisá los datos que falten.', 'info'); } }, TOPE);
    document.body.append(d); d.focus({ preventScroll: true });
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
  function guiar() {
    const caja = document.getElementById('osv4-guia'), w = O() && O().S && O().S.wizard;
    if (!caja) return;
    const demora = document.querySelector('#osv4-delay [data-delay-pending]');
    const g = guia(w, { peajes: ((O().commercialState && O().commercialState()) || {}).toll_coverage_mode, demora: !!demora && !demora.hidden, chofer: elegido('osv4-driver'), movil: elegido('osv4-truck') });
    caja.hidden = !g;
    document.querySelectorAll('.pe-falta').forEach(x => x.classList.remove('pe-falta'));
    if (!g) return;
    g.pasos.filter(p => p.estado === 'falta').forEach(p => { const c = cajaDe(p.foco); if (c) c.classList.add('pe-falta'); });
    const html = `<div class="pe-guia-que" role="status">${ico(g.listo ? 'circle-check' : 'list-checks')}<div><b>${esc(g.titulo)}</b><small>${esc(g.detalle)}</small></div></div><ul>${g.pasos.map(p => `<li><button type="button" class="is-${p.estado}" data-pe-ir="${p.foco}">${ico(p.estado === 'ok' ? 'check' : 'pencil')}<span>${esc(p.texto)}</span>${p.estado === 'ok' ? '<i class="pe-sr">, listo</i>' : ''}</button></li>`).join('')}</ul>`;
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
    try { await abrirPedido(id); } finally { abriendo = false; }
  }
  async function abrirPedido(id) {
    let p = buscar(id); const o = O();
    if (!p || !o) return;
    if (oferta(p)) return avisar(estado(p).nota + '.', 'info');
    const toma = await tomar(p.order_id, true);
    if (!toma.ok) {
      const pedir = global.OperatorServiceLifecycleV2 && global.OperatorServiceLifecycleV2.confirmAction;
      E.tomados[p.order_id] = toma.por;
      if (o.renderServices) o.renderServices();
      if (!pedir) return avisar(`Lo está cargando ${toma.por}.`, 'info');
      if (!await pedir({ title: `Lo está cargando ${toma.por}`, subtitle: `${nombrePortal(p.portal)} · ${p.order_number}`, message: 'Si lo cargan los dos, sólo se guarda el primero.', confirmLabel: 'Cargarlo yo' })) return;
      await tomar(p.order_id, true, true);
      delete E.tomados[p.order_id];
    }
    const carga = mostrarCarga(p);
    try {
      carga.paso('portal');
      if (traible(p)) p = await traer(p, () => carga.abierto);
      if (carga.cancelado) { await tomar(p.order_id, false); return; }
      const w = await completarFormulario(p, o, carga);
      if (!w || carga.cancelado || o.S.wizard !== w) return;
      const falta = sinValidar(w), g = guiar();
      carga.cerrar();
      // La guía ya dice qué falta: el foco va al primer dato pendiente.
      const primero = g && g.pasos.find(x => x.estado === 'falta');
      if (primero) setTimeout(() => { if (o.S.wizard === w) irA(primero.foco); }, 60);
      if (!g) avisar(falta.length ? `Falta revisar ${falta.join(', ')}.` : 'Servicio validado. Elegí chofer y móvil.', falta.length ? 'info' : 'success');
    } finally { carga.cerrar(); }
  }
  async function completarFormulario(p, o, carga) {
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
    w.portalAuto = { donde: nombrePortal(p.portal), movil: d.movil_asignado && enPortal(d) !== 'libre' ? movilTexto(d.movil_asignado) : '', pistas: { origin: referenciaDe(d, 'origen'), destination: referenciaDe(d, 'destino') } };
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
    const validar = async (kind, sit, provincia, referencia, mostrar) => {
      const lista = consultas(sit, provincia, referencia);
      for (let i = 0; i < lista.length && O().S.wizard === w; i++) {
        const elegir = l => {
          // Buscando por la referencia: se ofrecen sólo los lugares de esa localidad, y elige el operador.
          if (i && !esquina(sit.calle)) { l.splice(0, l.length, ...l.filter(x => enZona(sit, x))); return -1; }
          const n = direccionSegura(sit, l); if (n >= 0 && mostrar) carga.paso('km');
          return n;
        };
        if (await R.autoAddress(kind, lista[i], elegir, mostrar && i === lista.length - 1, f => tieneAltura(sit, f))) return;
      }
    };
    if (hasta.calle && !uno) await validar('destination', hasta, d.destino_provincia, w.portalAuto.pistas.destination, false);
    if (o.S.wizard === w && desde.calle) await validar('origin', desde, d.origen_provincia, w.portalAuto.pistas.origin, true);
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
      const ir = ev.target.closest && ev.target.closest('[data-pe-ir]');
      if (ir) return irA(ir.dataset.peIr);
      const tr = ev.target.closest && ev.target.closest('#os-table-body tr[data-inbound-id]');
      if (!tr || !puedeCargar()) return;
      const b = ev.target.closest('[data-pe]');
      (b && b.dataset.pe === 'descartar' ? descartar : abrir)(tr.dataset.inboundId).catch(e => avisar(e.message || 'No se pudo abrir el pedido.', 'error'));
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

  const api = { E, referenciaDe, lugarDe, tieneAltura, consultas, enZona, pista, oferta, sinValidar, traible, enPortal, demoraPrometida, formatoPeajes, reloj, direccionSegura, tipoSugerido, baseCercana, etiquetaBase, origenListo, notaAuto, render, cargar, abrir, campos, faltantes, observaciones, alertas, edad, patenteTapada, estado, espera, lista, guia, guiar, separar, fila, textoBusqueda, viaDe, viaHtml, viaTexto, viasDisponibles };
  global.AuxPedidosEntrantes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else iniciar();
})(typeof window !== 'undefined' ? window : globalThis);
