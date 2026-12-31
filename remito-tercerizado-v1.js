/* AuxiliOS · Remito del tercerizado. Página pública /t/<token>: datos, foto de la patente y firma.
   Lee el servicio con get_outsourced_remito_v1 y envía por la función «remito-tercerizado». Lo cargado queda en el
   teléfono hasta que se envía: si falla la señal o se cierra la página, no se pierde nada. */
(function (global) {
  'use strict';
  const doc = global.document;
  const SALIDA = 'cubic-bezier(.16,1,.3,1)', REBOTE = 'cubic-bezier(.34,1.45,.64,1)';
  const ESPERA_ENVIO = 60000, FOTO_LADO = 1800;
  const svg = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const ICO = {
    atras: svg('<path d="M15 5l-7 7 7 7"/>'),
    camara: svg('<path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.6"/>'),
    tilde: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  };
  const AVISOS = {
    invalid: ['Este link no es válido', 'Pedile a la base que te lo mande de nuevo por WhatsApp.'],
    expired: ['El link venció', 'Pedile a la base que te lo mande de nuevo por WhatsApp.'],
    sent: ['El remito ya está enviado', 'La base ya lo tiene. No hace falta que hagas nada más.'],
    closed: ['El servicio ya se cerró', 'Este remito ya no hace falta.'],
    reassigned: ['El servicio pasó a otra grúa', 'Este remito ya no hace falta.'],
  };

  // ── Reglas, sin pantalla (se prueban con Node) ──────────────────────────
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const soloNumeros = v => String(v ?? '').replace(/\D/g, '');
  function patente(v) {
    const p = String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return /^[A-Z]{2}\d{3}[A-Z]{2}$/.test(p) ? p.slice(0, 2) + ' ' + p.slice(2, 5) + ' ' + p.slice(5)
      : /^[A-Z]{3}\d{3}$/.test(p) ? p.slice(0, 3) + ' ' + p.slice(3)
      : /^[A-Z]\d{3}[A-Z]{3}$/.test(p) ? p.slice(0, 1) + ' ' + p.slice(1, 4) + ' ' + p.slice(4) : String(v ?? '').trim();
  }
  // Devuelve el primer dato que falta: { paso, campo, texto }, o null. El DNI sólo es obligatorio si firma el cliente.
  function falta(d, hasta) {
    const doctos = soloNumeros(d.documento);
    if (!String(d.cliente || '').trim()) return { paso: 1, campo: 'cliente', texto: 'Escribí el nombre del cliente' };
    if (doctos && !/^\d{7,11}$/.test(doctos)) return { paso: 1, campo: 'documento', texto: 'Tiene que tener entre 7 y 11 números' };
    if (hasta < 2) return null;
    if (!d.foto) return { paso: 2, campo: 'foto', texto: 'Falta la foto de la patente' };
    if (hasta < 3) return null;
    if (d.presente && !doctos) return { paso: 1, campo: 'documento', texto: 'Falta el DNI del cliente que firma' };
    if (!d.servicio) return { paso: 3, campo: 'servicio', texto: 'Marcá que el servicio se realizó' };
    if (!d.sin_danos) return { paso: 3, campo: 'sin_danos', texto: 'Si hubo un daño, avisale a la base antes de enviar' };
    if (!d.firmada) return { paso: 3, campo: 'firma', texto: d.presente ? 'Falta la firma del cliente' : 'Falta tu firma' };
    return null;
  }
  const api = { patente, falta, soloNumeros };
  if (!doc) { global.AuxRemitoTercerizado = api; return; }

  // ── Estado ──────────────────────────────────────────────────────────────
  const token = (global.location.pathname.match(/\/t\/([0-9a-f]{32})\/?$/) || [])[1] || '';
  const cfg = global.AUXILIOS_RUNTIME || {};
  const clave = 'auxilios.remito-terc.' + token;
  const raiz = doc.getElementById('rt');
  let info = null, paso = 0, enviando = false, fotoUrl = '', lienzo = null;
  let d = { operacion: '', cliente: '', documento: '', presente: true, servicio: true, sin_danos: true, foto: null, firma: '', firmada: false };
  const $ = s => raiz.querySelector(s);
  const quieto = () => global.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const animar = (el, cuadros, op) => (el && !quieto() ? el.animate(cuadros, op) : null);
  const vibrar = v => { try { global.navigator.vibrate?.(v); } catch (_) { /* sin vibración */ } };

  function uuid() {
    if (global.crypto.randomUUID) return global.crypto.randomUUID();
    const b = global.crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('');
  }
  const aDataUrl = blob => new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = no; l.readAsDataURL(blob); });
  function deDataUrl(u) {
    const [cab, datos] = String(u).split(','), bin = atob(datos), b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return new Blob([b], { type: cab.slice(5, cab.indexOf(';')) });
  }
  let fotoGuardada = '';
  function guardar() {
    const base = { v: 1, operacion: d.operacion, cliente: d.cliente, documento: d.documento, presente: d.presente, servicio: d.servicio, sin_danos: d.sin_danos, firma: d.firma };
    // Si la foto no entra en el espacio del navegador, se guarda el resto.
    for (const foto of [fotoGuardada, '']) try { global.localStorage.setItem(clave, JSON.stringify({ ...base, foto })); return; } catch (_) { /* sin espacio */ }
  }
  function olvidar() { try { global.localStorage.removeItem(clave); } catch (_) { /* nada */ } }
  function recuperar() {
    try {
      const g = JSON.parse(global.localStorage.getItem(clave) || 'null');
      if (!g || g.v !== 1) return;
      for (const k of ['operacion', 'cliente', 'documento', 'firma']) d[k] = String(g[k] || '');
      for (const k of ['presente', 'servicio', 'sin_danos']) d[k] = g[k] !== false;
      d.firmada = !!d.firma;
      if (g.foto) { fotoGuardada = g.foto; ponerFoto(deDataUrl(g.foto)); }
    } catch (_) { /* borrador ilegible: se empieza de nuevo */ }
  }
  function ponerFoto(blob) { if (fotoUrl) URL.revokeObjectURL(fotoUrl); d.foto = blob; fotoUrl = blob ? URL.createObjectURL(blob) : ''; }

  // ── Pantallas ───────────────────────────────────────────────────────────
  function aviso(titulo, texto, boton, alTocar) {
    paso = 0; raiz.dataset.paso = 'aviso';
    raiz.innerHTML = '<section class="rt-aviso"><h1>' + esc(titulo) + '</h1><p>' + esc(texto) + '</p>' + (boton ? '<button type="button" class="btn btn-primary">' + esc(boton) + '</button>' : '') + '</section>';
    if (boton) $('.btn').addEventListener('click', alTocar);
    entrar(1);
  }
  const cabeza = n => '<header class="rt-cabeza">' + (n > 1 ? '<button type="button" class="rt-atras" data-a="volver" aria-label="Volver">' + ICO.atras + '</button>' : '<span></span>') +
    '<div class="rt-avance" role="img" aria-label="Paso ' + n + ' de 3">' + [1, 2, 3].map(i => '<i class="' + (i < n ? 'on' : '') + '"></i>').join('') + '</div><span></span></header>';
  const fila = (campo, texto) => '<button type="button" class="rt-fila" role="switch" data-t="' + campo + '" aria-checked="' + (campo === 'ausente' ? !d.presente : d[campo]) + '"><span>' + texto + '</span><i aria-hidden="true"></i></button>';
  const PANTALLAS = {
    1: () => '<section class="rt-paso"><h1>Remito del servicio ' + esc(info.service_number) + '</h1>' +
      (info.correction ? '<p class="rt-corregir">Hay que corregirlo: <span>' + esc(info.correction) + '</span></p>' : '') +
      '<p class="rt-patente">' + esc(patente(info.plate)) + '</p>' + (info.vehicle ? '<p class="rt-modelo">' + esc(info.vehicle) + '</p>' : '') +
      '<ol class="rt-ruta">' + [...new Set([info.origin, info.destination].filter(Boolean))].map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>' +
      '<p class="rt-quien">Lo realiza <b>' + esc(info.provider_name) + '</b></p>' +
      '<div class="rt-campos"><label class="rt-campo"><span>Nombre del cliente</span><input id="rt-cliente" data-c="cliente" autocomplete="off" autocapitalize="words" enterkeyhint="next" maxlength="120" placeholder="Nombre y apellido" value="' + esc(d.cliente) + '"></label>' +
      '<label class="rt-campo"><span>DNI del cliente</span><input id="rt-documento" data-c="documento" inputmode="numeric" autocomplete="off" enterkeyhint="done" maxlength="14" placeholder="Número" value="' + esc(d.documento) + '"><small data-ayuda="De 7 a 11 números">De 7 a 11 números</small></label></div></section>' +
      '<footer class="rt-pie"><button type="button" class="btn btn-primary" data-a="seguir">Seguir a la foto</button></footer>',
    2: () => '<section class="rt-paso"><h1>Foto de la patente</h1><p class="rt-baja">Tiene que leerse ' + esc(patente(info.plate)) + '.</p>' +
      '<button type="button" class="rt-visor' + (d.foto ? ' con-foto' : '') + '" data-a="foto" aria-label="' + (d.foto ? 'Sacar otra foto de la patente' : 'Sacar foto de la patente') + '">' +
      (d.foto ? '<img alt="Foto de la patente" src="' + fotoUrl + '">' : '') + '<span class="rt-chapa" aria-hidden="true"><b>' + esc(patente(info.plate)) + '</b></span><span class="rt-barrido" aria-hidden="true"></span><span class="rt-esquinas" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
      (d.foto ? '<span class="rt-lista"><i>' + ICO.tilde + '</i><b>Foto cargada</b></span>' : '') + '</button></section>' +
      '<footer class="rt-pie">' + (d.foto ? '<button type="button" class="rt-enlace" data-a="foto">Sacar otra</button><button type="button" class="btn btn-primary" data-a="seguir">Seguir a la firma</button>'
        : '<button type="button" class="btn btn-primary" data-a="foto">' + ICO.camara + 'Sacar foto de la patente</button>') + '</footer>',
    3: () => '<section class="rt-paso"><h1 id="rt-tit-firma"></h1><div class="rt-filas">' + fila('servicio', 'El servicio se realizó') + fila('sin_danos', 'El vehículo se entregó sin daños') + fila('ausente', 'El cliente no está o no quiere firmar') + '</div>' +
      '<div class="rt-firma-tit"><p>Firma <b id="rt-firmante"></b></p><button type="button" class="rt-enlace" data-a="borrar">Borrar</button></div>' +
      '<div class="rt-firma"><canvas aria-label="Espacio para firmar con el dedo"></canvas><p>Firmá acá con el dedo</p></div></section>' +
      '<footer class="rt-pie"><p class="rt-estado" role="alert"></p><button type="button" class="btn btn-primary" data-a="enviar">Enviar remito</button></footer>',
  };

  function entrar(sentido) {
    const hojas = raiz.querySelectorAll('.rt-paso > *:not(.rt-campos):not(.rt-filas), .rt-campos > *, .rt-filas > *, .rt-aviso > *:not(.rt-espera), .rt-pie');
    hojas.forEach((el, i) => animar(el, [{ opacity: 0, transform: el.matches('.rt-pie') ? 'translateY(26px)' : 'translateX(' + 44 * sentido + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: i * 42, easing: SALIDA, fill: 'backwards' }));
  }
  function mostrar(n, sentido = 1) {
    paso = n; raiz.dataset.paso = n;
    raiz.innerHTML = cabeza(n) + PANTALLAS[n]();
    global.scrollTo(0, 0);
    if (n === 3) { firmante(); prepararFirma(); }
    entrar(sentido);
    // El tramo del paso actual se llena al entrar.
    requestAnimationFrame(() => requestAnimationFrame(() => raiz.querySelectorAll('.rt-avance i')[n - 1]?.classList.add('on')));
    brillo();
  }
  function brillo() {
    const b = $('.rt-pie .btn-primary'); if (!b || quieto()) return;
    const luz = doc.createElement('span'); luz.className = 'rt-luz'; b.appendChild(luz);
    luz.animate([{ transform: 'translateX(-120%)' }, { transform: 'translateX(320%)' }], { duration: 900, delay: 650, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' }).finished.then(() => luz.remove(), () => {});
  }
  // Cada paso es una entrada del historial: el Atrás del teléfono vuelve un paso, no sale del remito.
  async function ir(n) {
    if (n === paso) return;
    const sentido = n > paso ? 1 : -1;
    if (sentido < 0) return global.history.go(n - paso);
    global.history.pushState({ rt: n }, '');
    await salir(1); mostrar(n, 1);
  }
  async function salir(sentido) {
    if (quieto()) return;
    const hojas = [...raiz.querySelectorAll('.rt-paso > *')];
    await Promise.all(hojas.map((el, i) => el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + -36 * sentido + 'px)' }], { duration: 170, delay: Math.min(i, 4) * 16, easing: 'ease-in', fill: 'both' }).finished.catch(() => {})));
  }
  global.addEventListener('popstate', async e => {
    const n = e.state?.rt;
    if (!n || !info || !paso || n === paso || enviando) { if (enviando && n) global.history.pushState({ rt: paso }, ''); return; }
    const sentido = n > paso ? 1 : -1;
    await salir(sentido); mostrar(n, sentido);
  });

  function marcar(f) {
    vibrar([20, 40, 20]);
    const el = f.campo === 'firma' ? $('.rt-firma') : f.campo === 'foto' ? $('.rt-visor') : raiz.querySelector('[data-c="' + f.campo + '"]')?.closest('.rt-campo') || raiz.querySelector('[data-t="' + f.campo + '"]');
    if (!el) return;
    el.classList.add('mal');
    if (el.matches('.rt-campo')) {
      let s = el.querySelector('small'); if (!s) { s = doc.createElement('small'); s.dataset.ayuda = ''; el.appendChild(s); }
      s.textContent = f.texto; el.querySelector('input').focus();
    } else { const s = $('.rt-estado'); if (s) s.textContent = f.texto; }
    el.scrollIntoView({ block: 'center', behavior: quieto() ? 'auto' : 'smooth' });
    animar(el, [0, -9, 8, -6, 4, -2, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), { duration: 380, easing: 'ease-out' });
  }
  function limpiar(el) {
    if (!el) return;
    el.classList.remove('mal'); const s = el.querySelector?.('small'); if (s) s.textContent = s.dataset.ayuda || '';
    const e = $('.rt-estado'); if (e) e.textContent = '';
  }
  async function pedir(f) {
    if (f.paso !== paso) {
      // Vuelve al paso del dato que falta y lo señala ahí.
      const listo = new Promise(ok => { const t0 = Date.now(), t = setInterval(() => { if (paso === f.paso || Date.now() - t0 > 2000) { clearInterval(t); setTimeout(ok, 480); } }, 30); });
      void ir(f.paso); await listo;
    }
    marcar(f);
  }

  // ── Foto ────────────────────────────────────────────────────────────────
  const elegir = quien => { const i = doc.getElementById(quien); i.value = ''; i.click(); };
  async function sacarFoto() {
    const cam = global.AuxCamara;
    if (!cam?.disponible()) return elegir('rt-telefono');
    const f = await cam.abrir({ titulo: 'Foto de la patente', guia: 'Encuadrá la patente ' + patente(info.plate), pregunta: '¿Se lee la patente?', nombre: 'patente.jpg', forma: 'ancho', alTelefono: () => elegir('rt-telefono'), alGaleria: () => elegir('rt-galeria') });
    if (f) await recibirFoto(f);
  }
  async function achicar(f) {
    try {
      const m = await createImageBitmap(f, { imageOrientation: 'from-image' }), e = Math.min(1, FOTO_LADO / Math.max(m.width, m.height)), c = doc.createElement('canvas');
      c.width = Math.round(m.width * e); c.height = Math.round(m.height * e); c.getContext('2d').drawImage(m, 0, 0, c.width, c.height); m.close();
      return await new Promise(ok => c.toBlob(b => ok(b || f), 'image/jpeg', .86));
    } catch (_) { return f; } // formato que el navegador no abre: va como está
  }
  async function recibirFoto(f) {
    const chica = await achicar(f);
    ponerFoto(chica);
    try { fotoGuardada = await aDataUrl(chica); } catch (_) { fotoGuardada = ''; }
    guardar();
    if (paso !== 2) return;
    mostrarFoto();
  }
  function mostrarFoto() {
    raiz.innerHTML = cabeza(2) + PANTALLAS[2]();
    raiz.querySelectorAll('.rt-avance i')[1].classList.add('on');
    // Las esquinas se cierran sobre la foto y sube el botón para seguir.
    animar($('.rt-visor img'), [{ opacity: 0, transform: 'scale(1.16)' }, { opacity: 1, transform: 'none' }], { duration: 620, easing: SALIDA });
    animar($('.rt-esquinas'), [{ transform: 'scale(1.16)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 560, easing: REBOTE, fill: 'backwards' });
    animar($('.rt-pie'), [{ transform: 'translateY(26px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 480, delay: 160, easing: SALIDA, fill: 'backwards' });
    // El tick aparece grande sobre la foto, se dibuja y baja a su lugar junto al texto.
    const tick = $('.rt-lista i'), v = $('.rt-visor').getBoundingClientRect(), t = tick.getBoundingClientRect();
    const alCentro = 'translate(' + (v.left + v.width / 2 - t.left - t.width / 2) + 'px,' + (v.top + v.height / 2 - t.top - t.height / 2) + 'px) ';
    animar(tick, [{ transform: alCentro + 'scale(.6)', opacity: 0, easing: REBOTE }, { transform: alCentro + 'scale(3.4)', opacity: 1, offset: .24 }, { transform: alCentro + 'scale(3.4)', opacity: 1, offset: .66, easing: 'cubic-bezier(.5,0,.1,1)' }, { transform: 'none', opacity: 1 }], { duration: 1500, delay: 220, fill: 'backwards' });
    animar(tick.querySelector('path'), [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 340, delay: 520, easing: 'ease-out', fill: 'backwards' });
    animar($('.rt-lista b'), [{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 1560, easing: SALIDA, fill: 'backwards' });
    animar($('.rt-lista'), [{ backgroundColor: 'transparent' }, { backgroundColor: 'rgba(10,12,16,.82)' }], { duration: 260, delay: 1440, fill: 'backwards' });
    setTimeout(() => vibrar([18, 50, 28]), quieto() ? 0 : 480); brillo();
  }
  for (const i of ['rt-telefono', 'rt-galeria']) doc.getElementById(i).addEventListener('change', e => { const f = e.target.files?.[0]; if (f) void recibirFoto(f); });

  // ── Firma ───────────────────────────────────────────────────────────────
  function firmante() {
    $('#rt-tit-firma').textContent = d.presente ? 'Que firme el cliente' : 'Firmá vos';
    $('#rt-firmante').textContent = d.presente ? d.cliente.trim() : info.provider_name;
  }
  function prepararFirma() {
    lienzo = $('.rt-firma canvas');
    const c = lienzo, r = c.getBoundingClientRect(), dpr = Math.min(global.devicePixelRatio || 1, 2), x = c.getContext('2d');
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    x.strokeStyle = x.fillStyle = '#f5a623'; x.lineWidth = 2.8 * dpr; x.lineCap = x.lineJoin = 'round';
    if (d.firma) { const im = new Image(); im.onload = () => { if (c !== lienzo || !d.firma) return; const e = Math.min(c.width / im.width, c.height / im.height, 1); x.drawImage(im, (c.width - im.width * e) / 2, (c.height - im.height * e) / 2, im.width * e, im.height * e); }; im.src = d.firma; $('.rt-firma').classList.add('firmada'); }
    let activo = null, ult = null, largo = 0;
    // La caja puede moverse durante la animación de entrada: se mide en cada punto.
    const punto = e => { const q = c.getBoundingClientRect(); return { x: (e.clientX - q.left) * c.width / q.width, y: (e.clientY - q.top) * c.height / q.height }; };
    c.addEventListener('pointerdown', e => { if (activo !== null || enviando) return; e.preventDefault(); activo = e.pointerId; try { c.setPointerCapture(activo); } catch (_) { /* sigue igual */ } ult = punto(e); largo = 0; $('.rt-firma').classList.add('firmada'); limpiar($('.rt-firma')); });
    c.addEventListener('pointermove', e => {
      if (e.pointerId !== activo) return; e.preventDefault();
      const pasos = e.getCoalescedEvents?.() || []; if (!pasos.length) pasos.push(e);
      for (const ev of pasos) { const p = punto(ev), m = { x: (ult.x + p.x) / 2, y: (ult.y + p.y) / 2 }; x.beginPath(); x.moveTo(ult.x, ult.y); x.quadraticCurveTo(m.x, m.y, p.x, p.y); x.stroke(); largo += Math.hypot(p.x - ult.x, p.y - ult.y); ult = p; }
    });
    const fin = e => {
      if (e.pointerId !== activo) return; activo = null;
      // Un toque sin querer no es una firma.
      if (largo < 24 * dpr && !d.firmada) { x.clearRect(0, 0, c.width, c.height); $('.rt-firma')?.classList.remove('firmada'); return; }
      d.firmada = true; d.firma = c.toDataURL('image/png'); guardar();
    };
    c.addEventListener('pointerup', fin); c.addEventListener('pointercancel', fin);
  }
  function borrarFirma() {
    d.firma = ''; d.firmada = false; guardar();
    if (!lienzo) return;
    const c = lienzo, limpio = () => c.getContext('2d').clearRect(0, 0, c.width, c.height), a = animar(c, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 });
    if (a) a.finished.then(limpio, limpio); else limpio();
    $('.rt-firma').classList.remove('firmada');
  }

  // ── Envío ───────────────────────────────────────────────────────────────
  async function enviar() {
    if (enviando) return;
    const f = falta(d, 3); if (f) return pedir(f);
    enviando = true; raiz.classList.add('enviando');
    const b = $('[data-a="enviar"]'), est = $('.rt-estado'); b.disabled = true; b.setAttribute('aria-busy', 'true'); b.textContent = 'Enviando…'; est.textContent = '';
    raiz.querySelectorAll('.rt-fila, .rt-enlace, .rt-atras').forEach(x => { x.disabled = true; });
    let r = null, texto = '';
    const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), ESPERA_ENVIO);
    try {
      const form = new FormData();
      form.set('token', token); form.set('operacion', d.operacion);
      form.set('datos', JSON.stringify({ cliente: d.cliente.trim(), documento: soloNumeros(d.documento), presente: d.presente, servicio: d.servicio, sin_danos: d.sin_danos }));
      form.set('foto', d.foto, 'patente'); form.set('firma', deDataUrl(d.firma), 'firma.png');
      const resp = await fetch(cfg.supabaseUrl + '/functions/v1/remito-tercerizado', { method: 'POST', body: form, headers: { apikey: cfg.supabaseKey }, signal: corte.signal });
      r = await resp.json();
      if (!r.ok) texto = r.error || '';
    } catch (_) { texto = global.navigator.onLine === false ? 'No hay señal. Lo que cargaste quedó guardado.' : 'No se pudo enviar. Lo que cargaste quedó guardado.'; }
    finally { clearTimeout(reloj); enviando = false; raiz.classList.remove('enviando'); }
    if (r?.ok) { olvidar(); return exito(); }
    if (r?.state && AVISOS[r.state]) { if (r.state === 'sent') olvidar(); return aviso(...AVISOS[r.state]); }
    b.disabled = false; b.removeAttribute('aria-busy'); b.textContent = 'Reintentar';
    raiz.querySelectorAll('.rt-fila, .rt-enlace, .rt-atras').forEach(x => { x.disabled = false; });
    est.textContent = texto || 'No se pudo enviar. Probá de nuevo.'; vibrar([20, 40, 20]);
  }
  // El remito sube, se sella y queda en pantalla.
  function exito() {
    paso = 0;
    const capa = doc.createElement('section'); capa.className = 'rt-exito'; capa.setAttribute('role', 'status');
    capa.innerHTML = '<div class="rt-escena"><div class="rt-papel"><span>Servicio ' + esc(info.service_number) + '</span><b>' + esc(patente(info.plate)) + '</b><span>' + esc(info.provider_name) + '</span><hr><img alt="Firma" src="' + d.firma + '"><span>' + esc(d.presente ? d.cliente.trim() : 'Firmó ' + info.provider_name) + '</span></div><div class="rt-sello">' + ICO.tilde + '</div></div><h1>Remito enviado</h1><p>La base ya lo recibió. Podés cerrar esta página.</p>';
    raiz.after(capa); raiz.dataset.paso = 'enviado'; raiz.inert = true;
    const [papel, sello] = [capa.querySelector('.rt-papel'), capa.querySelector('.rt-sello')];
    animar(capa, [{ clipPath: 'circle(0% at 50% 94%)' }, { clipPath: 'circle(150% at 50% 94%)' }], { duration: 620, easing: 'cubic-bezier(.3,0,.1,1)' });
    animar(papel, [{ transform: 'translateY(70vh) rotate(9deg)' }, { transform: 'rotate(-3deg)' }], { duration: 760, delay: 140, easing: SALIDA, fill: 'backwards' });
    animar(sello, [{ opacity: 0, transform: 'scale(2.1) rotate(-22deg)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 800, easing: REBOTE, fill: 'backwards' });
    animar(sello.querySelector('path'), [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 300, delay: 980, easing: 'ease-out', fill: 'backwards' });
    [capa.querySelector('h1'), capa.querySelector('p')].forEach((e, i) => animar(e, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 900 + i * 70, easing: SALIDA, fill: 'backwards' }));
    setTimeout(() => vibrar([30, 60, 30]), quieto() ? 0 : 860);
  }

  // ── Toques ──────────────────────────────────────────────────────────────
  raiz.addEventListener('click', e => {
    if (enviando) return;
    const t = e.target.closest('[data-t]');
    if (t) {
      const k = t.dataset.t;
      if (k === 'ausente') { d.presente = !d.presente; t.setAttribute('aria-checked', String(!d.presente)); borrarFirma(); firmante(); animar($('#rt-tit-firma'), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: SALIDA }); }
      else { d[k] = !d[k]; t.setAttribute('aria-checked', String(d[k])); }
      limpiar(t); vibrar(10); return guardar();
    }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'volver') global.history.back();
    else if (a === 'foto') void sacarFoto();
    else if (a === 'borrar') borrarFirma();
    else if (a === 'enviar') void enviar();
    else if (a === 'seguir') { const f = falta(d, paso); if (f) void pedir(f); else void ir(paso + 1); }
  });
  raiz.addEventListener('input', e => {
    const k = e.target.dataset?.c; if (!k) return;
    if (k === 'documento') { const v = soloNumeros(e.target.value).slice(0, 11); if (v !== e.target.value) e.target.value = v; }
    d[k] = e.target.value; limpiar(e.target.closest('.rt-campo')); guardar();
  });
  raiz.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.dataset?.c) return; e.preventDefault();
    if (e.target.dataset.c === 'cliente') $('#rt-documento').focus(); else { e.target.blur(); $('[data-a="seguir"]').click(); }
  });
  let ancho = global.innerWidth;
  global.addEventListener('resize', () => { if (paso === 3 && global.innerWidth !== ancho && !enviando) prepararFirmaDeNuevo(); ancho = global.innerWidth; });
  function prepararFirmaDeNuevo() { const n = lienzo.cloneNode(); lienzo.replaceWith(n); prepararFirma(); }

  // ── Arranque ────────────────────────────────────────────────────────────
  async function abrir() {
    if (!token) return aviso(...AVISOS.invalid);
    try {
      const r = await fetch(cfg.supabaseUrl + '/rest/v1/rpc/get_outsourced_remito_v1', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.supabaseKey }, body: JSON.stringify({ p_token: token }) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      info = await r.json();
    } catch (error) {
      console.warn('[Remito]', error?.message);
      return aviso('No pudimos abrir el remito', 'Revisá la señal y probá de nuevo.', 'Reintentar', () => { raiz.innerHTML = '<section class="rt-aviso"><span class="rt-espera" aria-hidden="true"></span><h1>Abriendo el remito…</h1></section>'; void abrir(); });
    }
    const estado = info?.state || 'invalid';
    if (estado !== 'open') { if (estado === 'sent') olvidar(); return aviso(...(AVISOS[estado] || AVISOS.invalid)); }
    recuperar();
    if (!d.operacion) d.operacion = uuid();
    if (!d.cliente) d.cliente = String(info.customer_name || '').trim();
    guardar();
    global.history.replaceState({ rt: 1 }, '');
    mostrar(1, 1);
  }
  global.AuxRemitoTercerizado = api;
  void abrir();
})(typeof window === 'undefined' ? globalThis : window);
