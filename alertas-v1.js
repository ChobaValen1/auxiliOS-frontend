/* AuxiliOS · Alertas: todo en la campanita de la barra de arriba.
   Un solo panel lateral, en dos grupos. Urgente: servicios sin asignar o atrasados, documentos y services vencidos,
   faltantes de efectivo del día e incidentes graves. Para revisar: el resto. El número de la campanita cuenta sólo lo urgente.
   Administración y Supervisión ven todo; el Operador, los servicios. Al Chofer la campanita lo lleva a sus servicios.
   Los servicios los trae sonidos-v1.js, que ya los consulta cada minuto para saber si tiene que sonar. */
(function (global) {
  'use strict';
  var KM_IGUAL = 10; // hasta esta diferencia, el km cargado coincide con el que se leyó en la foto
  var NOTA_JUNTOS = 'Coincide con la foto (hasta ' + KM_IGUAL + ' km de diferencia). Aprobado en conjunto desde Alertas.';
  var DIA = 86400000;
  // items: alertas de Administración · km y rendiciones: pendientes que se resuelven, no se marcan como vistos
  var S = { items: [], servicios: [], km: [], rendiciones: 0, fallas: [], cargado: false, filtro: 'todas', km_vista: '', km_nota: null, km_confirma: false, ocupado: false, curso: null };

  function rol() { try { return String(PERFIL_USUARIO.roles.name || '').toLowerCase(); } catch (e) { return ''; } }
  function gestion() { return /^(administracion|supervision)$/.test(rol()); }
  function tienePanel() { return gestion() || rol() === 'operador'; }
  function puedeAprobar() { return rol() === 'administracion'; }

  /* ── Texto ── */
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sinTags(v) { return String(v || '').replace(/<[^>]+>/g, ''); }
  function num(v) { return Number(v).toLocaleString('es-AR'); }
  function plata(v) { return '$ ' + Math.round(v).toLocaleString('es-AR'); }
  function ico(n) { return '<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#' + n + '"/></svg>'; }
  function mayus(v) { v = String(v || ''); return v.charAt(0).toUpperCase() + v.slice(1); }
  function plural(n, uno, varios) { return n === 1 ? uno : varios; }
  function fecha(iso) { return iso && iso.length >= 10 ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : ''; }
  function movilDe(t) { return t && t.numero_interno ? 'móvil ' + t.numero_interno : (t && t.plate) || ''; }
  // Días de calendario entre hoy y una fecha AAAA-MM-DD: negativo si ya pasó.
  function diasHasta(iso) {
    var p = iso.slice(0, 10).split('-').map(Number), h = new Date();
    return Math.round((Date.UTC(p[0], p[1] - 1, p[2]) - Date.UTC(h.getFullYear(), h.getMonth(), h.getDate())) / DIA);
  }
  function cuando(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    var dia = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), n = diasHasta(dia);
    return (n === 0 ? 'Hoy' : n === -1 ? 'Ayer' : fecha(dia)) + ' ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  /* ── Vistas: se guardan 30 días en este navegador ── */
  function vistasGuardadas() {
    try {
      var v = JSON.parse(localStorage.getItem('alertasVistas') || '[]'), desde = Date.now() - 30 * DIA;
      return Array.isArray(v) ? v.filter(function (x) { return x && x.id && (x.ts || 0) >= desde; }) : [];
    } catch (e) { return []; }
  }
  function guardarVistas(ids) {
    var v = vistasGuardadas(), ya = new Set(v.map(function (x) { return x.id; }));
    ids.forEach(function (id) { if (!ya.has(id)) v.push({ id: id, ts: Date.now() }); });
    try { localStorage.setItem('alertasVistas', JSON.stringify(v)); } catch (e) { /* sin almacenamiento vuelven a aparecer */ }
  }

  /* ── De dónde sale cada alerta ── */
  async function rendiciones() {
    var r = await _db.from('rendicion_cierre').select('rendicion_id', { count: 'exact', head: true })
      .or('admin_status.eq.pendiente,admin_status.is.null').neq('estado', 'rechazado');
    if (r.error) throw r.error;
    return r.count || 0;
  }

  // Faltantes del día (últimos 7) y faltante neto del mes, con la misma fórmula y tolerancia que Sueldos.
  async function efectivo() {
    var hoy = new Date(), d7 = new Date(hoy); d7.setDate(d7.getDate() - 7);
    var mes = String(hoy.getFullYear()) + String(hoy.getMonth() + 1).padStart(2, '0');
    var r = await Promise.all([
      _db.from('rendicion_cierre').select('rendicion_id, driver_id, fecha, efectivo_declarado, efectivo_esperado, gastos_extra, users(full_name)')
        .neq('estado', 'rechazado').gte('fecha', d7.toISOString().slice(0, 10)).order('fecha', { ascending: false }),
      cargarRendicionesPeriodo(Number(mes))
    ]);
    if (r[0].error) throw r[0].error;
    var items = [];
    (r[0].data || []).forEach(function (x) {
      var declarado = Number(x.efectivo_declarado) || 0, esperado = Number(x.efectivo_esperado) || 0, gastos = Number(x.gastos_extra) || 0, dif = declarado + gastos - esperado;
      if (dif >= -PAYROLL_TOLERANCIA_RENDICION) return;
      items.push({ id: 'efectivo|rend|' + x.rendicion_id, urgente: true, ico: 'banknote', titulo: 'Faltan ' + plata(-dif) + ' en la rendición de ' + ((x.users && x.users.full_name) || 'un chofer'),
        detalle: 'Declaró ' + plata(declarado) + (gastos ? ' y ' + plata(gastos) + ' de gastos' : '') + ', debía entregar ' + plata(esperado), cuando: fecha(x.fecha), accion: 'Ver rendición', ir: irSueldos });
    });
    Object.values((r[1] && r[1].porChofer) || {}).forEach(function (c) {
      var falta = Math.max(0, -(c.neto || 0));
      if (falta <= PAYROLL_TOLERANCIA_RENDICION) return;
      items.push({ id: 'efectivo|mes|' + c.driver_id + '|' + mes, ico: 'banknote', titulo: 'A ' + (c.chofer_nombre || 'un chofer') + ' le faltan ' + plata(falta) + ' en el mes',
        detalle: 'Supera la tolerancia, se descontaría en el recibo', cuando: c.cant + ' ' + plural(c.cant, 'rendición', 'rendiciones'), accion: 'Ver rendiciones', ir: irSueldos });
    });
    return items;
  }

  async function incidentes() {
    var r = await _db.from('incidents').select('incident_id, driver_id, log_id, type, severity, description, location, photo_urls, created_at_device')
      .gte('created_at_device', new Date(Date.now() - 7 * DIA).toISOString()).order('created_at_device', { ascending: false }).limit(20);
    if (r.error) throw r.error;
    var filas = r.data || []; if (!filas.length) return [];
    var unicos = function (k) { return Array.from(new Set(filas.map(function (i) { return i[k]; }).filter(Boolean))); }, choferes = unicos('driver_id'), jornadas = unicos('log_id');
    var x = await Promise.all([
      choferes.length ? _db.from('users').select('user_id, full_name').in('user_id', choferes) : { data: [] },
      jornadas.length ? _db.from('daily_logs').select('log_id, trucks(numero_interno, plate)').in('log_id', jornadas) : { data: [] }
    ]);
    var nombres = new Map((x[0].data || []).map(function (u) { return [u.user_id, u.full_name]; })), moviles = new Map((x[1].data || []).map(function (l) { return [l.log_id, movilDe(l.trucks)]; }));
    return filas.map(function (i) {
      var info = _INC_TIPO_INFO[i.type] || _INC_TIPO_INFO.otro, movil = moviles.get(i.log_id), quien = nombres.get(i.driver_id) || 'Chofer', d = String(i.description || '').trim();
      var fotos = Array.isArray(i.photo_urls) ? i.photo_urls.length : 0;
      if (d.length > 90) d = d.slice(0, 90) + '…';
      return { id: 'incidentes|' + i.incident_id, urgente: i.severity === 'grave', tono: i.severity === 'moderado' ? 'amb' : '', ico: 'triangle-alert',
        titulo: (i.type && i.type !== 'otro' ? info.label : 'Incidente') + (i.severity ? ' ' + concordar(i.severity, i.type) : '') + (movil ? ', ' + movil : ''),
        detalle: quien + (d ? ': «' + d + '»' : '') + [i.location, fotos ? fotos + ' ' + plural(fotos, 'foto', 'fotos') : ''].filter(Boolean).map(function (t) { return ', ' + t; }).join(''),
        cuando: cuando(i.created_at_device), accion: i.log_id ? 'Ver incidente' : '', ir: function () { abrirDetalleJornadaAdmin(Number(i.log_id)); }, sigue: true };
    });
  }
  function concordar(gravedad, tipo) { return gravedad === 'moderado' && (tipo === 'averia' || tipo === 'multa') ? 'moderada' : gravedad; }

  // La grilla del día tiene su propio «visto» (marcarAlertaGrillaVista): vence con el día.
  function deGrilla() {
    return (_alertasGrillaActuales || []).map(function (a) {
      return { id: 'grilla|' + a.id, grilla: a.id, tono: a.sev === 'warn' ? 'amb' : '', ico: 'calendar', titulo: sinTags(a.texto).replace(/\.$/, ''), detalle: sinTags(a.sub).replace(/ · /g, ', '),
        motivo: a.motivo, cuando: 'Hoy', accion: 'Corregir grilla', ir: function () { corregirGrillaDesdeAlerta(a.fecha, a.truckId); } };
    });
  }
  async function grilla() { await cargarAlertasGrilla(); return deGrilla(); }

  var DOCS = { VTV: 'VTV', SEGURO: 'Póliza de seguro', SEGURO_POLIZA: 'Póliza de seguro', CEDULA_VERDE: 'Cédula verde', MATAFUEGOS: 'Matafuegos', HABILITACION: 'Habilitación CNRT', LIBRETA_PORTE: 'Libreta de porte', RUTA: 'Permiso de ruta', OTRO: 'Documento' };
  function nombreDoc(t) { var k = String(t || 'otro').toUpperCase(); return DOCS[k] || mayus(k.toLowerCase().replace(/_/g, ' ')); }
  async function documentos() {
    var r = await _db.from('truck_docs').select('doc_id, doc_type, doc_number, expiry_date, alert_days, trucks(numero_interno, plate, status)').not('expiry_date', 'is', null);
    if (r.error) throw r.error;
    return (r.data || []).filter(function (d) { return d.trucks && /^activ[eo]$/.test(d.trucks.status); })
      .map(function (d) { return { d: d, dias: diasHasta(d.expiry_date) }; })
      .filter(function (x) { return x.dias <= (x.d.alert_days == null ? 30 : x.d.alert_days); })
      .sort(function (a, b) { return a.dias - b.dias; })
      .map(function (x) {
        var n = Math.abs(x.dias), dias = n + ' ' + plural(n, 'día', 'días');
        return { id: 'documentos|' + x.d.doc_id + '|' + x.d.expiry_date, urgente: x.dias < 0, tono: 'amb', ico: 'shield-check', titulo: nombreDoc(x.d.doc_type) + ', ' + movilDe(x.d.trucks),
          detalle: (x.dias < 0 ? 'Venció el ' : 'Vence el ') + fecha(x.d.expiry_date), cuando: x.dias < 0 ? 'Hace ' + dias : x.dias === 0 ? 'Vence hoy' : 'En ' + dias, accion: 'Ver documento', ir: function () { goTo('documentos'); } };
      });
  }

  async function mantenimiento() {
    return ((await cargarMantenimientoFlota()) || []).map(function (x) {
      var horas = x.manda === 'horas', u = horas ? ' h' : ' km', resta = Math.abs((horas ? x.horas_restantes : x.km_restantes) || 0), va = horas ? x.current_hours : x.current_km, toca = horas ? x.next_due_hours : x.next_due_km, vencido = x.estado === 'vencido';
      return { id: 'mantenimiento|' + x.truck_id + '|' + x.plan_name + '|' + x.next_due_km, urgente: vencido, ico: 'wrench', titulo: x.plan_name + ', ' + movilDe(x),
        detalle: (va == null ? '' : 'Está en ' + num(va) + u) + (toca == null ? '' : (va == null ? 'Tocaba' : vencido ? ' y tocaba' : ' y toca') + ' a los ' + num(toca)),
        cuando: (vencido ? 'Hace ' : 'Faltan ') + num(resta) + u, accion: 'Ver plan', ir: function () { goTo('mantenimiento'); } };
    });
  }

  var FUENTES = [['Efectivo', efectivo], ['Incidentes', incidentes], ['Grilla', grilla], ['Documentos', documentos], ['Mantenimiento', mantenimiento]];
  function traer() {
    if (S.curso) return S.curso;
    var fallas = [], probar = function (nombre, fn, si_falla) { return Promise.resolve().then(fn).catch(function (e) { console.error('[alertas] ' + nombre + ':', e); fallas.push(nombre); return si_falla; }); };
    S.curso = Promise.all([probar('Rendiciones', rendiciones, 0), probar('Kilómetros', function () { return cargarAlertasKmManual(); }, [])].concat(FUENTES.map(function (f) { return probar(f[0], f[1], []); }))).then(function (r) {
      S.rendiciones = r[0]; S.km = r[1] || []; S.items = [].concat.apply([], r.slice(2)); S.fallas = fallas; S.cargado = true;
    }).finally(function () { S.curso = null; });
    return S.curso;
  }

  /* Llega de sonidos-v1.js: servicios sin asignar o atrasados, con el texto que ya usa la tabla. */
  function servicios(lista) {
    S.servicios = lista.map(function (a) {
      var s = a.s, sin = a.kind === 'unassigned', donde = String(s.origin || '').split(',').slice(0, 2).join(',');
      return { id: 'servicio|' + a.id, urgente: true, ico: 'truck', titulo: 'Servicio ' + a.n + (sin ? ' sin asignar' : ' atrasado'),
        detalle: [s.company_name, sin ? '' : [s.driver_name, s.truck_label && 'móvil ' + String(s.truck_label).replace(/^m[óo]vil\s+/i, '')].filter(Boolean).join(', '), donde].filter(Boolean).join(', '),
        cuando: sin ? mayus(a.text) : a.text.replace(/^Atrasado /, '') + ' tarde', accion: sin ? 'Asignar' : 'Ver servicio', ir: function () { irServicio(s.service_id, sin); } };
    });
    pintar();
  }

  /* ── A dónde llevan ── */
  function irSueldos() { _sueldosSubActual = 'mes'; goTo('sueldos'); }
  function irServicio(id, editar) {
    var O = global.OperatorServices;
    if (O && O.S && O.S.wizard) return toast('Terminá o cerrá el servicio que tenés abierto para ver el de la alerta.', 'info');
    goTo('operaciones');
    var f = editar && O && O.canManage && O.canManage() ? global.editarServicioOperador : global.verServicioOperador;
    if (typeof f === 'function') f(id);
  }

  /* ── Qué se muestra ── */
  function actuales() {
    var vistas = new Set(vistasGuardadas().map(function (v) { return v.id; }));
    return S.servicios.concat(gestion() ? S.items : []).filter(function (i) { return i.grilla || !vistas.has(i.id); });
  }
  function gruposKm() {
    var g = { iguales: [], difieren: [], sinfoto: [] };
    S.km.forEach(function (a) { (a.km_ia == null || a.km_chofer == null ? g.sinfoto : Math.abs(a.km_chofer - a.km_ia) <= KM_IGUAL ? g.iguales : g.difieren).push(a); });
    return g;
  }
  function filaItem(i, llena) {
    return '<li class="alx-fila ' + (i.urgente ? 'red' : i.tono || '') + '"><span class="alx-ico">' + ico(i.ico) + '</span><div class="alx-cont"><div class="alx-cab"><b>' + esc(i.titulo) + '</b><span class="alx-cuando">' + esc(i.cuando) + '</span></div>' +
      (i.detalle ? '<p>' + esc(i.detalle) + '</p>' : '') + (i.motivo ? '<p class="alx-motivo">Motivo del chofer: «' + esc(i.motivo) + '»</p>' : '') +
      '<div class="alx-acc">' + (i.accion ? '<button type="button" class="alx-btn' + (llena ? ' es-llena' : '') + '" data-alx="ir" data-id="' + esc(i.id) + '">' + i.accion + '</button>' : '') +
      '<button type="button" class="alx-btn es-texto" data-alx="vista" data-id="' + esc(i.id) + '">Marcar vista</button></div></div></li>';
  }
  function filaKm() {
    var g = gruposKm(), n = g.iguales.length, choferes = new Set(S.km.map(function (a) { return a.driver_id; })).size, desde = S.km.map(function (a) { return a.fecha || ''; }).filter(Boolean).sort()[0];
    var renglon = function (l, texto, boton) { return l.length ? '<div><b>' + l.length + '</b><span>' + texto + '</span>' + boton + '</div>' : ''; }, revisar = function (k) { return '<button type="button" class="alx-btn" data-alx="km" data-km="' + k + '">Revisar</button>'; };
    var juntos = !puedeAprobar() ? '' : S.km_confirma
      ? '<button type="button" class="alx-btn es-texto" data-alx="km-no">Cancelar</button><button type="button" class="alx-btn es-llena" data-alx="km-juntos"' + (S.ocupado ? ' disabled' : '') + '>' + (S.ocupado ? 'Aprobando…' : 'Confirmar') + '</button>'
      : '<button type="button" class="alx-btn" data-alx="km-confirmar">' + (n === 1 ? 'Aprobar' : 'Aprobar los ' + n) + '</button>';
    return '<li class="alx-fila amb"><span class="alx-ico">' + ico('gauge') + '</span><div class="alx-cont"><div class="alx-cab"><b>Kilómetros cargados a mano</b><span class="alx-cuando">' + S.km.length + '</span></div>' +
      '<p>' + choferes + ' ' + plural(choferes, 'chofer', 'choferes') + (desde ? ', desde el ' + fecha(desde) : '') + '</p><div class="alx-km">' +
      renglon(g.iguales, S.km_confirma ? '¿Aprobar ' + (n === 1 ? 'el que coincide' : 'los ' + n + ' juntos') + '?' : plural(n, 'coincide', 'coinciden') + ' con la foto (hasta ' + KM_IGUAL + ' km)', juntos) +
      renglon(g.difieren, plural(g.difieren.length, 'no coincide', 'no coinciden'), revisar('difieren')) + renglon(g.sinfoto, plural(g.sinfoto.length, 'sin lectura de la foto', 'sin lectura de la foto'), revisar('sinfoto')) + '</div></div></li>';
  }
  function filaRendiciones() {
    return '<li class="alx-fila"><span class="alx-ico">' + ico('hand-coins') + '</span><div class="alx-cont"><div class="alx-cab"><b>Rendiciones sin aprobar</b><span class="alx-cuando">' + S.rendiciones + '</span></div>' +
      '<div class="alx-acc"><button type="button" class="alx-btn" data-alx="sueldos">Ir a Sueldos</button></div></div></li>';
  }
  function filaKmUno(a) {
    var dif = a.km_ia != null && a.km_chofer != null ? a.km_chofer - a.km_ia : null, nota = S.km_nota && S.km_nota.id === a.alerta_id ? S.km_nota : null, id = ' data-id="' + esc(a.alerta_id) + '"';
    return '<li class="alx-fila amb"><div class="alx-cont"><div class="alx-cab"><b>' + esc(a.chofer_nombre) + ', ' + esc(a.movil ? 'móvil ' + a.movil : a.patente) + '</b><span class="alx-cuando">' + (dif == null ? '' : num(Math.abs(dif)) + ' km ' + (dif > 0 ? 'de más' : 'de menos')) + '</span></div>' +
      '<p>Cargó ' + (a.km_chofer == null ? 'sin km' : num(a.km_chofer)) + (a.km_ia == null ? '' : ' y la foto dice ' + num(a.km_ia)) + '. ' + (a.extremo === 'inicio' ? 'Inicio' : 'Cierre') + ' de jornada del ' + fecha(a.fecha) + '</p>' +
      (nota ? '<form class="alx-nota" data-alx-nota' + id + '><label for="alx-nota">' + (nota.estado === 'aprobado' ? '¿Por qué lo aprobás?' : '¿Por qué lo rechazás?') + '</label><input id="alx-nota" maxlength="300" autocomplete="off" required value="' + esc(nota.texto) + '">' +
        '<div class="alx-acc"><button type="submit" class="alx-btn es-llena"' + (S.ocupado ? ' disabled' : '') + '>' + (S.ocupado ? 'Guardando…' : nota.estado === 'aprobado' ? 'Aprobar' : 'Rechazar') + '</button><button type="button" class="alx-btn es-texto" data-alx="nota-no">Cancelar</button></div></form>'
        : '<div class="alx-acc">' + (puedeAprobar() ? '<button type="button" class="alx-btn" data-alx="nota" data-estado="aprobado"' + id + '>Aprobar</button><button type="button" class="alx-btn" data-alx="nota" data-estado="rechazado"' + id + '>Rechazar</button>' : '') +
        (a.log_id ? '<button type="button" class="alx-btn es-texto" data-alx="jornada" data-log="' + Number(a.log_id) + '">Ver jornada</button>' : '') + '</div>') + '</div></li>';
  }

  function cuerpo() {
    var lista = actuales(), urg = lista.filter(function (i) { return i.urgente; }), rev = lista.filter(function (i) { return !i.urgente; }), esperando = gestion() && !S.cargado;
    var fijos = gestion() ? (S.km.length ? [filaKm()] : []).concat(S.rendiciones ? [filaRendiciones()] : []) : [], nUrg = urg.length, nRev = rev.length + fijos.length, f = S.filtro;
    if (S.km_vista && !gruposKm()[S.km_vista].length) S.km_vista = '';
    var cabeza = document.getElementById('alx-cabeza'), tabs = document.getElementById('alx-tabs'), body = document.getElementById('alx-body');
    if (S.km_vista) {
      var g = gruposKm()[S.km_vista];
      cabeza.innerHTML = '<button type="button" class="alx-icono" data-alx="volver" aria-label="Volver a Alertas">' + ico('arrow-left') + '</button><h2 id="alx-titulo" tabindex="-1">' + (S.km_vista === 'difieren' ? 'Kilómetros que no coinciden' : 'Kilómetros sin lectura') + '</h2>';
      tabs.hidden = true;
      body.innerHTML = '<ul class="alx-lista">' + g.map(filaKmUno).join('') + '</ul>';
      return;
    }
    cabeza.innerHTML = '<h2 id="alx-titulo" tabindex="-1">Alertas</h2>' + (lista.length ? '<button type="button" class="alx-btn es-texto" data-alx="todas-vistas">Marcar todas como vistas</button>' : '');
    tabs.hidden = !gestion();
    tabs.innerHTML = [['todas', 'Todas', nUrg + nRev], ['urgente', 'Urgente', nUrg], ['revisar', 'Para revisar', nRev]].map(function (t) {
      return '<button type="button" aria-pressed="' + (f === t[0]) + '" data-alx="filtro" data-filtro="' + t[0] + '">' + t[1] + ' <span>' + t[2] + '</span></button>';
    }).join('');
    var grupo = function (titulo, filas) { return filas.length ? '<section><h3>' + titulo + '</h3><ul class="alx-lista">' + filas.join('') + '</ul></section>' : ''; };
    var html = (f === 'revisar' ? '' : grupo('Urgente', urg.map(function (i, n) { return filaItem(i, !n); }))) + (f === 'urgente' ? '' : grupo('Para revisar', rev.map(function (i) { return filaItem(i); }).concat(fijos)));
    var vacio = f === 'urgente' ? 'Nada urgente por ahora.' : f === 'revisar' ? 'Nada para revisar.' : gestion() ? 'No hay alertas. Cuando algo necesite tu atención, aparece acá.' : 'Ningún servicio sin asignar ni atrasado.';
    body.innerHTML = (S.fallas.length && gestion() ? '<div class="alx-falla">' + ico('circle-alert') + '<span>No se pudo cargar: ' + S.fallas.join(', ') + '.</span><button type="button" class="alx-btn" data-alx="reintentar">Reintentar</button></div>' : '') +
      html + (esperando ? '<p class="alx-vacio">Cargando alertas…</p>' : html ? '' : '<p class="alx-vacio">' + vacio + '</p>');
  }

  /* ── Pintar: el número de la campanita siempre; el panel, si está abierto ── */
  function panel() { return document.getElementById('alx-panel'); }
  function abierto() { var p = panel(); return !!p && p.classList.contains('open'); }
  function pintar() {
    var n = tienePanel() ? actuales().filter(function (i) { return i.urgente; }).length : 0, b = document.getElementById('alx-bell-badge'), campana = document.getElementById('tb-bell');
    if (b) { b.textContent = n > 99 ? '99+' : String(n); b.style.display = n ? 'flex' : 'none'; }
    if (campana && tienePanel()) campana.setAttribute('aria-label', n ? 'Alertas: ' + n + ' ' + plural(n, 'urgente', 'urgentes') : 'Alertas');
    if (!abierto()) return;
    // Un refresco no puede sacarle el foco a quien está escribiendo la nota.
    var a = document.activeElement, dentro = a && panel().contains(a), enNota = dentro && a.id === 'alx-nota' ? [a.selectionStart, a.selectionEnd] : null;
    cuerpo();
    if (enNota && document.getElementById('alx-nota')) { var i = document.getElementById('alx-nota'); i.focus(); i.setSelectionRange(enNota[0], enNota[1]); }
    else if (dentro && !document.contains(a)) document.getElementById('alx-titulo').focus({ preventScroll: true });
  }
  async function refrescar() { if (gestion()) await traer(); pintar(); }

  function abrir() {
    var p = panel(); if (!p || !tienePanel()) return;
    S.km_vista = ''; S.km_nota = null; S.km_confirma = false; S.filtro = 'todas';
    var A = global.AuxSonidos, pie = document.getElementById('alx-pie');
    pie.innerHTML = A ? A.filaHtml() : ''; pie.hidden = !pie.innerHTML;
    p.classList.add('open'); document.body.style.overflow = 'hidden';
    pintar(); document.getElementById('alx-body').scrollTop = 0; document.getElementById('alx-titulo').focus();
    refrescar(); if (A) A.mirar();
  }
  function cerrar(devolver) {
    var p = panel(); if (!p) return;
    p.classList.remove('open'); document.body.style.overflow = '';
    var b = document.getElementById('tb-bell'); if (b && devolver !== false) b.focus();
  }
  function campanita() {
    if (tienePanel()) return abrir();
    var n = ((global.AuxiliosPhase3 && global.AuxiliosPhase3.queue) || []).filter(function (s) { return ['assigned', 'at_origin'].includes(s.status); }).length;
    if (n > 0) goTo('remitos'); else toast('No tenés notificaciones pendientes', 'info');
  }

  /* ── Acciones ── */
  function marcar(items) {
    guardarVistas(items.filter(function (i) { return !i.grilla; }).map(function (i) { return i.id; }));
    items.forEach(function (i) { if (i.grilla) marcarAlertaGrillaVista(i.grilla); });
    pintar();
  }
  function quitarKm(ids) { var s = new Set(ids.map(String)); S.km = S.km.filter(function (a) { return !s.has(String(a.alerta_id)); }); }
  async function resolver(ids, estado, nota, ok) {
    if (S.ocupado) return;
    S.ocupado = true; pintar();
    var r = await resolverAlertasKmManual(ids, estado, nota).catch(function (e) { console.error('[alertas] resolver km:', e); return { hechas: [], error: e }; });
    S.ocupado = false; quitarKm(r.hechas);
    if (r.error || r.hechas.length < ids.length) {
      toast(r.hechas.length ? 'Se guardaron ' + r.hechas.length + ' de ' + ids.length + '. Probá de nuevo con el resto.' : 'No se guardó. Probá de nuevo.', 'error');
      if (!r.error) await traer(); // las que faltan ya las resolvió otra persona, o no hay permiso
    } else { S.km_nota = null; toast(ok, 'success'); }
    S.km_confirma = false; pintar();
  }
  function clic(e) {
    var b = e.target.closest('[data-alx]'); if (!b) return;
    var q = b.dataset.alx, item = b.dataset.id && actuales().find(function (i) { return i.id === b.dataset.id; }), g;
    if (q === 'ir' && item) { if (!item.sigue) cerrar(false); item.ir(); }
    if (q === 'vista' && item) marcar([item]);
    if (q === 'todas-vistas') marcar(actuales());
    if (q === 'filtro') { S.filtro = b.dataset.filtro; pintar(); var t = panel().querySelector('[data-filtro="' + S.filtro + '"]'); if (t) t.focus(); }
    if (q === 'sueldos') { cerrar(false); irSueldos(); }
    if (q === 'reintentar') refrescar();
    if (q === 'km') { S.km_vista = b.dataset.km; S.km_nota = null; pintar(); document.getElementById('alx-body').scrollTop = 0; }
    if (q === 'volver') { S.km_vista = ''; S.km_nota = null; pintar(); }
    if (q === 'km-confirmar') { S.km_confirma = true; pintar(); g = panel().querySelector('[data-alx="km-juntos"]'); if (g) g.focus(); }
    if (q === 'km-no') { S.km_confirma = false; pintar(); }
    if (q === 'km-juntos') { g = gruposKm().iguales.map(function (a) { return a.alerta_id; }); if (g.length) resolver(g, 'aprobado', NOTA_JUNTOS, g.length === 1 ? 'Kilómetro aprobado' : g.length + ' kilómetros aprobados'); }
    if (q === 'nota') { S.km_nota = { id: S.km.find(function (a) { return String(a.alerta_id) === b.dataset.id; }).alerta_id, estado: b.dataset.estado, texto: '' }; pintar(); document.getElementById('alx-nota').focus(); }
    if (q === 'nota-no') { S.km_nota = null; pintar(); }
    if (q === 'jornada') abrirDetalleJornadaAdmin(Number(b.dataset.log));
  }

  function iniciar() {
    var p = panel(); if (!p) return;
    p.addEventListener('click', clic);
    p.addEventListener('input', function (e) { if (e.target.id === 'alx-nota' && S.km_nota) S.km_nota.texto = e.target.value; });
    p.addEventListener('submit', function (e) {
      e.preventDefault(); var n = S.km_nota, texto = n && n.texto.trim(); if (!n) return;
      if (!texto) return toast('Escribí el motivo antes de guardar', 'error');
      resolver([n.id], n.estado, texto, n.estado === 'aprobado' ? 'Kilómetro aprobado' : 'Kilómetro rechazado');
    });
    document.addEventListener('keydown', function (ev) {
      if (!abierto()) return;
      // Si hay otra ventana arriba (la jornada), Escape y Tab son de ella.
      if (document.querySelector('.modal-backdrop.open:not(#alx-panel)')) return;
      if (ev.key === 'Escape') return cerrar();
      if (ev.key !== 'Tab') return;
      var f = Array.from(p.querySelectorAll('button:not(:disabled),input:not(:disabled)')).filter(function (x) { return x.offsetParent; }), i = f.indexOf(document.activeElement);
      if (f.length && (ev.shiftKey ? i <= 0 : i === f.length - 1)) { ev.preventDefault(); f[ev.shiftKey ? f.length - 1 : 0].focus(); }
    });
    // Cambia la persona: nada de lo anterior puede quedar a la vista.
    document.addEventListener('auxilios:perfil', function () { S.items = []; S.servicios = []; S.km = []; S.rendiciones = 0; S.fallas = []; S.cargado = false; pintar(); });
  }

  global.alxBellClick = campanita; global.alxAbrirPanel = abrir; global.alxCerrarPanel = cerrar;
  global.AuxAlertas = { abrir: abrir, cerrar: cerrar, abierto: abierto, refrescar: refrescar, servicios: servicios, S: S, gruposKm: gruposKm, actuales: actuales,
    sincronizarGrilla: function () { S.items = S.items.filter(function (i) { return !i.grilla; }).concat(deGrilla()); pintar(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})(window);
