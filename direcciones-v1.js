/* AuxiliOS · Reconocer las direcciones de los pedidos de los portales (v1)
   Sólo reglas: no toca la pantalla ni la base. Lo usan «Cargar» (pedidos-entrantes-v1.js) y la carga automática. */
(function (global) {
  'use strict';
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
    // «Py y Margall 1568» es una calle con altura, no una esquina.
    if (/^[^\d&]+\sy\s[^\d&]+\s\d{2,5}$/i.test(String(v || '').trim()) && !/\b(calle|av|avenida|esq|esquina)\b/i.test(plano(v).replace(/^(calle|av|avenida)\b/, ''))) return null;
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
  /* Las sugerencias que son la dirección pedida, de la más a la menos parecida.
     Entre varias, gana la única que nombra exactamente esa calle y esa localidad: «Rivadavia 1358, Pinamar» antes que «C M Rivadavia 1358, Valeria del Mar, Pinamar». */
  function candidatas(sit, sugerencias) {
    const cruce = esquina(sit.calle), loc = zonaClave(sit.localidad), propia = calleClave(sit.calle).join(' ');
    return (sugerencias || []).map((s, i) => {
      const titulo = s.mainText || String(s.text || '').split(',')[0], otra = esquina(titulo), hay = calleClave(titulo);
      // Una esquina no es una altura: «607 y 10» no es «Calle 607 número 10».
      const igual = cruce || otra ? cruce === otra : mismaAltura(sit.calle, hay);
      if (!igual || !enZona(sit, s)) return null;
      const lugar = zonaClave(String(s.secondaryText || String(s.text || '').split(',').slice(1).join(',')).split(',')[0]);
      return { i, calle: cruce || hay.join(' ') === propia ? 1 : 0, zona: lugar === loc || lugar === OTRO_NOMBRE[loc] ? 1 : 0 };
    }).filter(Boolean).sort((a, b) => b.calle - a.calle || b.zona - a.zona || a.i - b.i);
  }
  /* Con calle exacta alcanza para estar seguros. Si la misma calle y altura existe en dos localidades del partido, no. */
  function direccionSegura(sit, sugerencias) {
    const c = candidatas(sit, sugerencias), exactas = c.filter(x => x.calle);
    return c.length === 1 ? c[0].i : exactas.length === 1 && exactas[0].zona ? exactas[0].i : -1;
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

  /* ── Reconocer un lugar ──
     Como en cualquier cruce de datos: se juntan candidatos por varios caminos y se decide por las pruebas que los confirman.
     «segura»: calle, altura y localidad iguales, o las coordenadas del portal. «probable»: hay un punto razonable pero falta
     una prueba; se usa para calcular y queda marcado. null: no hay nada que se pueda defender y lo elige una persona. */

  const metros = (a, b) => { const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
  /* «-34.92,-57.95» del portal, sólo si cae en la Argentina. */
  function coordenadas(v) {
    const m = String(v || '').match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/), lat = m && Number(m[1]), lng = m && Number(m[2]);
    return m && lat <= -21 && lat >= -56 && lng <= -53 && lng >= -74 ? { lat, lng } : null;
  }
  /* La calle que cruza, según la referencia: «ESQ 107», «e/ Frías y Mitre», «entre calle 2 y calle 3». */
  function cruceDe(referencia) {
    const m = plano(referencia).match(/(?:\besq(?:uina)?\b\.?|\be\/|\bentre\b|^e\s)\s*(?:con\s+)?(?:calles?\s+|c\.\s*)?([a-z0-9][a-z0-9 .]*?)(?=\s+y\s|[>,;/|(]|\s-|$)/);
    const x = m ? m[1].trim() : '';
    return x && x.split(' ').length <= 4 ? (/^\d+$/.test(x) ? 'Calle ' + x : x) : '';
  }
  /* Las calles que cruzan, según la referencia. «entre Mitre y Frías» da las dos. */
  function crucesDe(referencia) {
    const uno = cruceDe(referencia), m = plano(referencia).match(/(?:\be\/|\bentre\b|^e\s)[^>;/|(]*?\sy\s+(?:calles?\s+|c\.\s*)?([a-z0-9][a-z0-9 .]*?)(?=\s*[>,;/|(]|\s-|\.\s|\.?$)/), dos = m && m[1].split(' ').length <= 4 ? m[1].trim() : '';
    return [uno, /^\d+$/.test(dos) ? 'Calle ' + dos : dos].filter(Boolean);
  }
  /* La sugerencia que es esa localidad, y no una calle o un barrio de otra parte que se llama igual: «General Madariaga» también es una calle de Lanús. */
  function localidadDe(localidad, sugerencias) {
    const loc = zonaClave(localidad), nombres = [loc, OTRO_NOMBRE[loc]].filter(Boolean), lista = sugerencias || [];
    const i = lista.findIndex(s => nombres.includes(zonaClave(s.mainText)) && /^((provincia de )?buenos aires|argentina)$/.test(zonaClave(String(s.secondaryText || '').split(',')[0])));
    return lista[i < 0 ? 0 : i] || null;
  }
  const nombreLocalidad = v => (OTRO_NOMBRE[zonaClave(v)] || '').replace(/^caba$/, '') || v;
  /* Comercios o lugares que nombra la referencia: «YPF PUENTE 12», «fte a casino Valeria del Mar». */
  const NO_ES_LUGAR = /^(ruta|mano|vhc|vh|veh|entre|e\/|e |esq|cierra|cte|calle|se ha|detalle|dup|b |lunes|horario|cc |depto|casa|sentido|sobre)|\d+ ?(h|hs)\b|\d:\d/i;
  function lugaresDe(referencia) {
    return String(referencia || '').split(/[>;|,]|\/\/|\.\s/).map(x => x.trim().replace(/^(fte|frente|al lado)\.?\s+(a|al|de|del)\s+/i, '').replace(/\bserv\b\.?/i, 'servicio')).filter(x => x.length > 5 && !NO_ES_LUGAR.test(x) && x.split(' ').length <= 7).slice(0, 2);
  }
  const PALABRA = /^(estacion|servicio|de|del|la|el|los|las|en|complejo|taller|km|a|al|y)$/;
  /* La sugerencia es ese comercio: tiene todas las palabras que lo distinguen, está en esa localidad y es uno solo (o el mismo punto). */
  function lugarNombrado(nombre, sit, sugerencias) {
    const palabras = v => plano(v).split(/[^a-z0-9]+/).filter(x => x && !PALABRA.test(x)), quiero = palabras(nombre), loc = zonaClave(sit.localidad);
    if (!quiero.length || quiero.join(' ') === loc) return -1;
    const i = (sugerencias || []).findIndex(s => {
      const todo = `${s.mainText || ''} ${s.secondaryText || ''}`;
      return quiero.every(x => palabras(s.mainText).includes(x)) && (zonaClave(todo).includes(loc) || enZona(sit, s));
    });
    return i;
  }
  /* «F. B. Recondo» que Google llama sólo «Recondo», o una letra de diferencia: misma altura, misma localidad y una sola. */
  function unaLetra(a, b) {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
    let i = 0; while (a[i] === b[i] && i < a.length) i++;
    const x = a.slice(i), y = b.slice(i);
    return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
  }
  function parecida(sit, sugerencias) {
    const quiero = calleClave(sit.calle), alt = quiero[quiero.length - 1], loc = zonaClave(sit.localidad);
    if (esquina(sit.calle) || quiero.length < 2 || !/^\d+$/.test(alt) || /^\d+$/.test(quiero[quiero.length - 2])) return -1;
    const sirven = (sugerencias || []).map((s, i) => {
      const hay = calleClave(s.mainText || ''), primera = zonaClave(String(s.secondaryText || '').split(',')[0]);
      return hay.length > 1 && hay[hay.length - 1] === alt && (primera === loc || primera === OTRO_NOMBRE[loc]) && unaLetra(hay[hay.length - 2], quiero[quiero.length - 2]) && hay.slice(0, -1).every(x => quiero.some(y => unaLetra(x, y))) ? i : -1;
    }).filter(i => i >= 0);
    return sirven.length === 1 ? sirven[0] : -1;
  }
  const ALIAS = [[/\bpy\s+y?\s*margall\b/i, 'Pi y Margall']];
  const conAlias = v => ALIAS.reduce((t, [de, a]) => t.replace(de, a), v);

  /* mapa: { buscar(texto) → sugerencias, punto(sugerencia) → { texto, id, lat, lng } }. geo: coordenadas del portal. */
  async function reconocer(sit, provincia, referencia, geo, mapa) {
    const armar = (...x) => x.filter(Boolean).join(', ').slice(0, 180);
    const lugar = (p, nivel, porque, consulta, elegida) => ({ ...p, nivel, porque, consulta, elegida: elegida || p.elegida || '' });
    let texto = null, probable = null;
    if (sit.calle) {
      const otro = conAlias(sit.calle), s2 = otro === sit.calle ? sit : { calle: otro, localidad: sit.localidad, texto: armar(otro, sit.localidad) };
      for (const q of consultas(s2, provincia, '')) {
        const s = await mapa.buscar(q); let n = direccionSegura(s2, s), seguro = n >= 0;
        if (n < 0) { const c = candidatas(s2, s); n = c.length && c[0].calle && c[0].zona ? c[0].i : parecida(s2, s); }
        if (n < 0 || (probable && !seguro)) continue;
        const p = await mapa.punto(s[n]);
        if (!p || !tieneAltura(s2, p.texto)) continue;
        if (seguro) { texto = lugar(p, 'segura', 'Coinciden calle, altura y localidad', q, s[n].placeId); break; }
        probable = lugar(p, 'probable', `Es lo más parecido a «${sit.calle}» en ${sit.localidad}`, q, s[n].placeId);
      }
    }
    const propio = coordenadas(geo);
    if (propio) {
      const q = `${propio.lat}, ${propio.lng}`, s = await mapa.buscar(q), p = s.length ? await mapa.punto(s[0]) : null, calle = p && String(p.texto).split(',')[0];
      // El punto es el del portal; el nombre es el de Google sólo si dice la misma calle.
      const nombra = p && sit.calle && direccionSegura(sit, [{ mainText: calle, secondaryText: String(p.texto).split(',').slice(1).join(',') }]) === 0;
      const r = { texto: nombra ? p.texto : texto && metros(texto, propio) < 400 ? texto.texto : armar(sit.texto, provincia) || (p && p.texto) || q, id: (p && p.id) || '', ...propio };
      if (texto && metros(texto, propio) > 1500) return lugar(r, 'probable', `El portal lo ubica a ${(metros(texto, propio) / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km de donde lo encuentra Google`, q);
      return lugar(r, 'segura', 'Son las coordenadas del portal', q);
    }
    if (!sit.calle) return null;
    // IKE escribe la dirección como la da Google, a veces sin localidad: «Calle 80, Provincia de Buenos Aires». Si Google contesta
    // con esas mismas palabras es la misma, pero calles con ese nombre hay varias: la confirma una persona.
    if (!texto && !probable && !sit.localidad && provincia) {
      const q = armar(sit.calle, provincia), s = await mapa.buscar(q), igual = v => plano(v).replace(/,?\s*argentina$/, '').replace(/\s+/g, ' ').trim();
      const n = s.findIndex(x => calleClave(x.mainText || '').join(' ') === calleClave(sit.calle).join(' ') || (esquina(sit.calle) && esquina(x.mainText || '') === esquina(sit.calle))), p = n < 0 ? null : await mapa.punto(s[n]);
      if (p && igual(p.texto) === igual(q)) probable = lugar(p, 'probable', 'El portal no dice la localidad', q, s[n].placeId);
    }
    let r = texto || probable;
    const cruzar = async (via, otra, exacta) => {
      const s = await mapa.buscar(armar(`${via} & ${otra}`, sit.localidad, provincia)), quiero = calleClave(otra), propia = calleClave(via);
      const esta = (lados, k) => k.length && lados.some(l => k.every(y => l.split(' ').includes(y)));
      const x = s.find(x => { const lados = (esquina(x.mainText) || '').split('|'); return lados.length === 2 && enZona(sit, x) && esta(lados, quiero) && (!exacta || esta(lados, propia)); }), p = x && await mapa.punto(x);
      return p ? { ...p, elegida: x.placeId } : null;
    };
    // La referencia nombra la esquina: es una segunda prueba, a favor o en contra.
    const cruce = r && !esquina(sit.calle) && /\d$/.test(sit.calle) ? cruceDe(referencia) : '';
    if (cruce) {
      const p = await cruzar(sit.calle.replace(/\s+\d+$/, ''), cruce);
      const lejos = p ? metros(r, p) : NaN;
      if (lejos <= 350) r = lugar(r, 'segura', `Coincide con la referencia (${cruce})`, r.consulta);
      else if (lejos > 900) r = lugar(r, 'probable', `La referencia dice ${cruce} y queda a ${Math.round(lejos / 100) / 10} km`.replace('.', ','), r.consulta);
    }
    if (r) return r;
    // «CALLE 99 0, entre Mitre y Frías»: sin altura, la cuadra la dice la referencia.
    if (!esquina(sit.calle) && !/^(ruta|rn|rp|autopista|au|camino)\b/i.test(sit.calle) && !/\D\s+\d+\s+\d+$/.test(sit.calle)) for (const otra of crucesDe(referencia)) {
      const p = await cruzar(sit.calle, otra, true);
      if (p && esquina(String(p.texto).split(',')[0])) return lugar(p, 'probable', `No trae altura: es la esquina que nombra la referencia (${otra})`, armar(`${sit.calle} & ${otra}`, sit.localidad, provincia));
    }
    for (const nombre of lugaresDe(referencia)) {
      const q = armar(nombre, sit.localidad, provincia), s = await mapa.buscar(q), n = lugarNombrado(nombre, sit, s), p = n < 0 ? null : await mapa.punto(s[n]);
      if (p) return lugar({ ...p, texto: `${s[n].mainText}, ${p.texto}` }, 'probable', `Es el lugar que nombra la referencia: ${s[n].mainText}`, q, s[n].placeId);
    }
    return null;
  }
  /* Los km del traslado que informa SOS contra los del recorrido: si no dan, una de las dos puntas está mal. null = no se puede saber. */
  function kmCoinciden(informado, recorrido) {
    const a = Number(String(informado || '').replace(',', '.')), b = Number(recorrido);
    return a > 0 && b > 0 ? Math.abs(a - b) <= Math.max(1.5, a * 0.07) : null;
  }

  const api = { plano, calleClave, zonaClave, esquina, enZona, candidatas, direccionSegura, tieneAltura, consultas, coordenadas, cruceDe, crucesDe, localidadDe, nombreLocalidad, lugaresDe, lugarNombrado, parecida, metros, reconocer, kmCoinciden };
  global.AuxDirecciones = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
