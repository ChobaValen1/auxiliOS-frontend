/* Mantenimiento · pestaña Resumen (maqueta v13, aprobada por Valentin el 2026-12-06).
   Muestra datos para que la gerencia decida; no escribe recomendaciones.
   - 4 KPIs: gasto (mes / 12 meses), costo por km de la flota, km recorridos y arreglos.
   - Matriz de rentabilidad: km del año (X) contra costo por km (Y), burbuja = gasto.
     Tocar una burbuja abre el resumen del camión comparado con la flota.
   - Sobrecosto vs la flota: lo que cada camión gastó de más o de menos si costara
     lo mismo por km que el promedio.
   - Comparativo de la flota: tabla ordenable + pestañas Sistema, Taller y Tipo.
   Regla de color: sólo se pinta lo inusual (ámbar = +25 % sobre la flota).
   compute() no toca el DOM: se prueba en test/mantenimiento-resumen.test.js. */
(function (global) {
  'use strict';

  var MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  var UMBRAL = 1.25;

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sum(a) { return a.reduce(function (x, y) { return x + (Number(y) || 0); }, 0); }
  function pc1(v) { return (Math.round(v * 10) / 10).toLocaleString('es-AR'); }
  function money(v) { return '$' + Math.round(Number(v) || 0).toLocaleString('es-AR'); }
  function mm(v) { v = Number(v) || 0; var a = Math.abs(v); return a >= 1e6 ? '$' + pc1(a / 1e6) + ' M' : a >= 1e3 ? '$' + Math.round(a / 1e3) + ' mil' : '$' + Math.round(a); }
  function kmK(v) { return Math.round((Number(v) || 0) / 1000).toLocaleString('es-AR') + ' mil'; }
  function pct(a, b) { return b ? Math.round((a / b - 1) * 100) : 0; }
  function sg(v) { return (v > 0 ? '+' : '') + v + '%'; }
  function monthKeys(today, n) {
    var y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)), out = [];
    for (var i = n - 1; i >= 0; i--) { var mm2 = m - i, yy = y; while (mm2 < 1) { mm2 += 12; yy--; } out.push(yy + '-' + String(mm2).padStart(2, '0')); }
    return out;
  }
  function dayNum(d) { return Math.round(new Date(String(d).slice(0, 10) + 'T12:00:00Z').getTime() / 86400000); }
  /* Días en el taller dentro de la ventana [desde, hoy]: salida - ingreso (o hoy - ingreso si sigue adentro). */
  function diasTaller(r, desde, today) {
    if (!r.taller_in || r.status === 'cancelado') return 0;
    var a = Math.max(dayNum(r.taller_in), dayNum(desde)), b = Math.min(dayNum(r.taller_out || today), dayNum(today));
    return Math.max(0, b - a);
  }
  function tipoOf(meta) { var T = global.AuxTiposMovil; return T && meta ? T.code(meta.tipo_equipo) : null; }
  function tipoLabel(code) { var T = global.AuxTiposMovil; return T && code ? T.label(code) : 'Sin tipo'; }
  function imgOf(meta) { var T = global.AuxTiposMovil; return T ? T.imagen(meta && meta.tipo_equipo, meta && meta.foto_url) : ''; }

  /* trucks: catálogo (activos); repairs: maint_repairs_list_v1; km: maint_fleet_km_v1 */
  function compute(trucks, repairs, kmData, today) {
    var months = monthKeys(today, 12), idx = {};
    months.forEach(function (k, i) { idx[k] = i; });
    var meta = {}, kmBy = {};
    ((kmData && kmData.trucks) || []).forEach(function (t) { meta[t.truck_id] = t; });
    ((kmData && kmData.km) || []).forEach(function (r) {
      if (!(r.ym in idx)) return;
      (kmBy[r.truck_id] = kmBy[r.truck_id] || months.map(function () { return 0; }))[idx[r.ym]] += Number(r.km) || 0;
    });
    var rows = trucks.map(function (t) {
      var m = meta[t.truck_id] || {}, tipo = tipoOf(m);
      return { truck: t, id: t.truck_id, tipo: tipo, tipoLabel: tipoLabel(tipo), img: imgOf(m), kmMes: kmBy[t.truck_id] || months.map(function () { return 0; }), mes: months.map(function () { return 0; }), n: 0, sinCosto: 0, dias: 0, ingresos: 0, diasIngreso: 0, sys: {}, ws: {} };
    });
    var byId = {}; rows.forEach(function (r) { byId[r.id] = r; });
    var sys = {}, ws = {}, hidden = 0, desde = months[0] + '-01', ventana = dayNum(today) - dayNum(desde) + 1;
    (repairs || []).forEach(function (r) {
      var row0 = byId[r.truck_id];
      if (row0 && r.taller_in && r.status !== 'cancelado' && String(r.taller_out || today) >= desde) {
        row0.dias += diasTaller(r, desde, today);
        if (String(r.taller_in) >= desde) { row0.ingresos++; row0.diasIngreso += Math.max(0, dayNum(r.taller_out || today) - dayNum(r.taller_in)); }
      }
      var k = String(r.performed_on || '').slice(0, 7), row = byId[r.truck_id];
      if (r.status !== 'resuelto' || !(k in idx) || !row) return;
      row.n++;
      if (r.can_see_cost === false) { hidden++; return; }
      var c = Number(r.total_cost) || 0;
      if (!c) { row.sinCosto++; return; }
      row.mes[idx[k]] += c;
      var names = (r.jobs || []).map(function (j) { return j.system_name; }).filter(Boolean);
      names = names.filter(function (n, i) { return names.indexOf(n) === i; });
      (names.length ? names : ['Otro']).forEach(function (n) { sys[n] = (sys[n] || 0) + c / (names.length || 1); });
      var w = r.workshop_name || 'Sin taller';
      ws[w] = (ws[w] || 0) + c;
    });
    rows.forEach(function (r) {
      r.km = sum(r.kmMes); r.gasto = sum(r.mes);
      r.costKm = r.km > 0 && r.gasto > 0 ? r.gasto / r.km : null;
      r.disp = Math.max(0, Math.min(100, (1 - r.dias / ventana) * 100));
    });
    var ingresos = sum(rows.map(function (r) { return r.ingresos; })), dias = sum(rows.map(function (r) { return r.dias; }));
    var conKm = rows.filter(function (r) { return r.km > 0; }), conGasto = rows.filter(function (r) { return r.gasto > 0; });
    var mes = months.map(function (_, i) { return sum(rows.map(function (r) { return r.mes[i]; })); });
    var kmCost = rows.filter(function (r) { return r.costKm != null; });
    var fleetCostKm = kmCost.length ? sum(kmCost.map(function (r) { return r.gasto; })) / sum(kmCost.map(function (r) { return r.km; })) : null;
    var avg = function (list, k) { return list.length ? sum(list.map(function (r) { return r[k]; })) / list.length : 0; };
    var tipos = {};
    conGasto.forEach(function (r) { var t = tipos[r.tipoLabel] || (tipos[r.tipoLabel] = { name: r.tipoLabel, total: 0, n: 0 }); t.total += r.gasto; t.n++; });
    var orden = function (o) { return Object.keys(o).map(function (k) { return { name: k, total: o[k] }; }).sort(function (a, b) { return b.total - a.total; }); };
    return {
      months: months, rows: rows, mes: mes,
      gastoMes: mes[11], gastoPrev: mes[10], gasto12: sum(mes),
      km12: sum(rows.map(function (r) { return r.km; })),
      n12: sum(rows.map(function (r) { return r.n; })),
      sinCosto: sum(rows.map(function (r) { return r.sinCosto; })), oculto: hidden,
      costKm: fleetCostKm, limite: fleetCostKm != null ? fleetCostKm * UMBRAL : null,
      avgGasto: avg(conGasto, 'gasto'), avgKm: avg(conKm, 'km'), avgN: avg(rows.filter(function (r) { return r.km > 0 || r.n > 0; }), 'n'),
      hasCost: kmCost.length > 0, ventana: ventana,
      dias: dias, ingresos: ingresos, hasDias: ingresos > 0 || dias > 0,
      disp: rows.length ? (1 - dias / (rows.length * ventana)) * 100 : null,
      tiempoMedio: ingresos ? sum(rows.map(function (r) { return r.diasIngreso; })) / ingresos : null,
      avgDias: rows.length ? dias / rows.length : 0,
      bySystem: orden(sys), byWorkshop: orden(ws),
      byTipo: Object.keys(tipos).map(function (k) { return { name: k, total: tipos[k].total / tipos[k].n, n: tipos[k].n }; }).sort(function (a, b) { return b.total - a.total; })
    };
  }

  /* Sobrecosto: gasto real menos lo que habría gastado al costo por km de la flota. */
  function sobrecosto(st) {
    if (st.costKm == null) return [];
    return st.rows.filter(function (r) { return r.costKm != null; })
      .map(function (r) { return { row: r, v: r.gasto - st.costKm * r.km }; })
      .sort(function (a, b) { return b.v - a.v; });
  }

  // ── Dibujo ───────────────────────────────────────────────────────────────
  function spark(a, w, h, un) {
    var m = Math.max.apply(null, a.concat([1])), pts = a.map(function (v, i) { return [i * (w / (a.length - 1)), h - 3 - (v / m) * (h - 8)]; });
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    return '<svg class="mres-spark' + (un ? ' u' : '') + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="' + d + ' L' + w + ' ' + h + ' L0 ' + h + 'Z"/><path class="l" d="' + d + '"/></svg>';
  }
  function kpi(lbl, big, small, sub, un, extra) {
    return '<div class="mres-k"><h4>' + esc(lbl) + '</h4>' + (extra && extra.top || '') + '<div class="mres-big"><b>' + big + '</b>' + (small ? '<small>' + esc(small) + '</small>' : '') + '</div><span class="mres-sub' + (un ? ' u' : '') + '">' + sub + '</span>' + (extra && extra.bottom || '') + '</div>';
  }
  function bar(p, u) { return '<span class="mres-bar' + (u ? ' u' : '') + '"><i style="width:' + Math.max(2, Math.min(100, p)).toFixed(1) + '%"></i></span>'; }
  function hrow(l, v, max, txt, u) {
    return '<li title="' + esc(l + ' · ' + txt) + '"><span>' + esc(l) + '</span><i class="mres-hb"><i class="' + (u ? 'u' : '') + '" style="width:' + Math.max(2, Math.round(v / (max || 1) * 100)) + '%"></i></i><b>' + esc(txt) + '</b></li>';
  }
  function empty(txt) { return '<p class="mres-empty">' + esc(txt) + '</p>'; }

  function kpis(st, ui) {
    var d = pct(st.gastoMes, st.gastoPrev), doce = ui.gasto === '12';
    var seg = '<div class="ax-seg mres-mini" role="group" aria-label="Período del gasto"><button type="button" data-mres-gasto="mes" aria-pressed="' + !doce + '">Mes</button><button type="button" data-mres-gasto="12" aria-pressed="' + doce + '">12M</button></div>';
    var gastoSub = doce ? 'Promedio ' + mm(st.gasto12 / 12) + ' por mes' : (st.gastoPrev ? sg(d) + ' vs mes anterior' : 'sin gasto el mes anterior');
    var top = st.rows.filter(function (r) { return r.costKm != null; }).sort(function (a, b) { return b.costKm - a.costKm; })[0];
    var topUn = top && st.costKm && top.costKm > st.limite;
    return '<div class="mres-k4">' +
      kpi('Gasto en mantenimiento', doce ? mm(st.gasto12) : money(st.gastoMes), '', gastoSub, false, { top: seg, bottom: spark(st.mes, 200, 30) }) +
      kpi('Costo por km de la flota', st.costKm == null ? '—' : '$' + Math.round(st.costKm), '/km', st.costKm == null ? 'Falta el costo de los arreglos' : top ? esc(top.truck.plate) + ' $' + Math.round(top.costKm) + ' · ' + sg(pct(top.costKm, st.costKm)) + ' vs flota' : '', topUn) +
      kpi('Disponibilidad de flota', st.hasDias ? pc1(st.disp) + '%' : '—', '', st.hasDias ? st.dias + ' días parados · ' + pc1(st.avgDias) + ' por camión' : 'Cargá ingreso y salida del taller en los arreglos', st.hasDias && st.disp < 95, { bottom: st.hasDias ? bar(st.disp, st.disp < 95) : '' }) +
      kpi('Tiempo medio en taller', st.tiempoMedio == null ? '—' : pc1(st.tiempoMedio), st.tiempoMedio == null ? '' : 'días por ingreso', st.ingresos ? st.ingresos + (st.ingresos === 1 ? ' ingreso' : ' ingresos') + ' en 12 meses' : 'Sin ingresos al taller con fecha', false) +
      '</div>';
  }

  function niceStep(span) { var s = Math.pow(10, Math.floor(Math.log10(span / 4))), r = span / 4 / s; return (r > 5 ? 10 : r > 2 ? 5 : r > 1 ? 2 : 1) * s; }
  function matriz(st) {
    var P = st.rows.filter(function (r) { return r.costKm != null; });
    var head = '<header class="mres-h"><div><h3>Matriz de rentabilidad</h3><span>12 meses · el tamaño es el gasto</span></div></header>';
    if (P.length < 2) return head + empty(st.hasCost ? 'Hacen falta al menos dos camiones con km y gasto para comparar.' : 'Cargá el costo de los arreglos para ver la matriz: hoy ningún arreglo del año tiene monto.');
    var xs = P.map(function (p) { return p.km; }), ys = P.map(function (p) { return p.costKm; }).concat([st.limite]);
    var xa = Math.min.apply(null, xs), xb = Math.max.apply(null, xs), ya = Math.min.apply(null, ys), yb = Math.max.apply(null, ys);
    var xp = (xb - xa) * 0.15 || xa * 0.2 || 1000, yp = (yb - ya) * 0.18 || ya * 0.2 || 10;
    var X0 = Math.max(0, xa - xp), X1 = xb + xp, Y0 = ya - Math.max(yp, (yb - ya) * 0.22), Y1 = yb + yp;
    var gx = function (v) { return ((v - X0) / (X1 - X0) * 100).toFixed(2); }, gy = function (v) { return (100 - (v - Y0) / (Y1 - Y0) * 100).toFixed(2); };
    var gmx = Math.max.apply(null, P.map(function (p) { return p.gasto; })), xm = st.avgKm;
    var dia = function (g) { return Math.round(16 + Math.sqrt(g / gmx) * 34); };
    var h = '<div class="mres-mx" data-mres-mx><div class="yt">Costo por km</div><div class="pl">';
    h += '<i class="zn" style="height:' + gy(st.limite) + '%"></i>';
    var ys2 = niceStep(Y1 - Y0); for (var y = Math.max(0, Math.ceil(Y0 / ys2) * ys2); y < Y1; y += ys2) h += '<i class="gl h" style="top:' + gy(y) + '%"></i><span class="tk y" style="top:' + gy(y) + '%">$' + Math.round(y) + '</span>';
    var xs2 = niceStep(X1 - X0); for (var x = Math.ceil(X0 / xs2) * xs2; x < X1; x += xs2) h += '<i class="gl v" style="left:' + gx(x) + '%"></i><span class="tk x" style="left:' + gx(x) + '%">' + kmK(x) + '</span>';
    h += '<i class="rl av" style="top:' + gy(st.costKm) + '%" title="Promedio de la flota $' + Math.round(st.costKm) + '/km"></i>';
    h += '<i class="rl th" style="top:' + gy(st.limite) + '%"><em>Límite $' + Math.round(st.limite) + '</em></i>';
    if (xm > X0 && xm < X1) h += '<i class="rl vm" style="left:' + gx(xm) + '%" title="Uso promedio ' + kmK(xm) + ' km"></i>';
    h += '<b class="q q1">Poco uso, costo alto</b><b class="q q2">Mucho uso, costo alto</b><b class="q q3">Poco uso, costo bajo</b><b class="q q4">Mucho uso, costo bajo</b>';
    h += '<i class="cx"></i><i class="cy"></i><span class="chx"></span><span class="chy"></span>';
    P.forEach(function (p, k) {
      var u = p.costKm > st.limite, d = dia(p.gasto), left = Number(gx(p.km)) > 82;
      h += '<button type="button" class="pt' + (u ? ' u' : '') + (left ? ' l' : '') + '" style="left:' + gx(p.km) + '%;top:' + gy(p.costKm) + '%;--d:' + d + 'px;animation-delay:' + (200 + k * 70) + 'ms" data-id="' + p.id + '" data-x="' + gx(p.km) + '" data-y="' + gy(p.costKm) + '" data-km="' + kmK(p.km) + ' km" data-c="$' + Math.round(p.costKm) + '/km" aria-label="' + esc(p.truck.plate + ': ' + kmK(p.km) + ' km, $' + Math.round(p.costKm) + ' por km, gasto ' + mm(p.gasto)) + '"><i class="bb"></i><span class="lb">' + esc(p.truck.plate) + '</span></button>';
    });
    h += '<div class="pop" role="dialog" aria-label="Resumen del camión"></div></div><div class="xt">Km recorridos en 12 meses</div></div>';
    return head + h;
  }

  function popHtml(st, r) {
    function mt(l, v, raw, ref, refTxt, lo) {
      var p = ref ? pct(raw, ref) : 0, u = lo ? p < lo : p > 25;
      return '<div class="mt' + (u ? ' u' : '') + '" title="Promedio de la flota: ' + esc(refTxt) + '"><small>' + esc(l) + '</small><b>' + v + '</b><em>' + (ref ? (p === 0 ? 'igual a la flota' : sg(p) + ' vs flota') : '') + '</em></div>';
    }
    var t = r.truck;
    return '<button type="button" class="px" data-mres-close aria-label="Cerrar">×</button>' +
      '<div class="ph"><img src="' + esc(r.img) + '" alt=""><div><b>' + esc(t.plate) + '</b><small>' + esc([t.numero_interno ? 'Int ' + t.numero_interno : '', [t.brand, t.model].filter(Boolean).join(' ')].filter(Boolean).join(' · ')) + '</small><small>' + esc((t.current_km != null ? Number(t.current_km).toLocaleString('es-AR') + ' km · ' : '') + ({ 'Grúas': 'Grúa', 'Pickups': 'Pickup', 'Pesados': 'Pesado', 'Móviles de mecánica ligera': 'Móvil de mecánica ligera' }[r.tipoLabel] || r.tipoLabel)) + '</small></div></div>' +
      '<div class="mg' + (st.hasDias ? ' m3' : '') + '">' +
        mt('Costo por km', '$' + Math.round(r.costKm), r.costKm, st.costKm, '$' + Math.round(st.costKm)) +
        mt('Gasto 12 meses', mm(r.gasto), r.gasto, st.avgGasto, mm(st.avgGasto)) +
        mt('Km recorridos', kmK(r.km), r.km, st.avgKm, kmK(st.avgKm), -25) +
        mt('Arreglos', String(r.n), r.n, st.avgN, pc1(st.avgN)) +
        (st.hasDias ? mt('Días en taller', r.dias + ' d', r.dias, st.avgDias, pc1(st.avgDias) + ' d') + mt('Disponibilidad', Math.round(r.disp) + '%', r.disp, st.disp, Math.round(st.disp) + '%', -3) : '') +
      '</div><div class="gsp"><small>Gasto mes a mes</small>' + spark(r.mes, 360, 28, r.costKm > st.limite) + '</div>' +
      '<button type="button" class="ax-btn ax-btn-sm ax-btn-ghost" data-mtto="abrir-camion" data-truck="' + r.id + '">Ver camión →</button>';
  }

  function sobreView(st) {
    var head = '<header class="mres-h"><div><h3>Sobrecosto vs la flota</h3><span>' + (st.costKm == null ? 'Lo que cada camión gastó de más o de menos en el año' : 'Lo que cada camión gastó de más (o de menos) en el año si costara $' + Math.round(st.costKm) + '/km') + '</span></div></header>';
    var L = sobrecosto(st);
    if (!L.length) return head + empty('Aparece cuando haya arreglos con costo y jornadas con km.');
    var mx = Math.max.apply(null, L.map(function (x) { return Math.abs(x.v); }).concat([1]));
    return head + '<ul class="mres-dv">' + L.map(function (x, k) {
      var pos = x.v > 0, u = pos && x.row.costKm > st.limite, w = Math.abs(x.v) / mx * 50;
      return '<li title="' + esc(x.row.truck.plate + ' · $' + Math.round(x.row.costKm) + '/km · ' + (pos ? '+' : '−') + mm(x.v) + ' en 12 meses') + '"><span class="' + (u ? 'u' : '') + '">' + esc(x.row.truck.plate) + '</span><i class="dt"><i class="z"></i><i class="db ' + (pos ? 'po' : 'ne') + (u ? ' u' : '') + '" style="width:' + w.toFixed(1) + '%;animation-delay:' + (k * 60) + 'ms"></i></i><b class="' + (u ? 'u' : '') + '">' + (pos ? '+' : '−') + mm(x.v) + '</b></li>';
    }).join('') + '</ul><div class="mres-dax"><span>ahorra</span><span>gasta de más</span></div>';
  }

  var COLS = [['odo', 'Odómetro'], ['km', 'Km 12M'], ['gasto', 'Gasto 12M'], ['costKm', 'Costo/km'], ['dias', 'Días en taller'], ['n', 'Arreglos']];
  function compView(st, ui) {
    var tabs = [['cam', 'Por camión'], ['sis', 'Por sistema'], ['tal', 'Por taller'], ['tip', 'Por tipo']];
    var h = '<header class="mres-h"><div><h3>Comparativo de la flota</h3><span>12 meses · tocá un título para ordenar · en ámbar lo que está +25% sobre el promedio</span></div>' +
      '<div class="ax-seg mres-mini" role="group" aria-label="Agrupar">' + tabs.map(function (t) { return '<button type="button" data-mres-tab="' + t[0] + '" aria-pressed="' + (ui.tab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div></header>';
    if (ui.tab === 'sis' || ui.tab === 'tal' || ui.tab === 'tip') {
      var L = ui.tab === 'sis' ? st.bySystem : ui.tab === 'tal' ? st.byWorkshop : st.byTipo;
      if (!L.length) return h + empty('Todavía no hay arreglos con costo en los últimos 12 meses.');
      var tot = sum(L.map(function (x) { return x.total; })), m = L[0].total;
      return h + '<ul class="mres-hl">' + L.map(function (x) { return hrow(x.name, x.total, m, ui.tab === 'tip' ? mm(x.total) + ' por móvil' : mm(x.total) + ' · ' + Math.round(x.total / tot * 100) + '%', false); }).join('') + '</ul>';
    }
    var un = function (r, k, ref) { return r.gasto > 0 && ref && r[k] > ref * UMBRAL; };
    var R = st.rows.map(function (r) { return Object.assign({}, r, { odo: Number(r.truck.current_km) || 0 }); });
    var key = ui.sort.k, dir = ui.sort.d;
    R.sort(function (a, b) { var x = a[key] == null ? -1 : a[key], y = b[key] == null ? -1 : b[key]; return (x - y) * dir || String(a.truck.plate).localeCompare(b.truck.plate); });
    h += '<div class="mres-tw"><table class="mres-ct"><thead><tr><th></th><th>Camión</th>' + COLS.map(function (c) {
      var on = key === c[0];
      return '<th class="n"><button type="button" data-mres-sort="' + c[0] + '" aria-sort="' + (on ? (dir < 0 ? 'descending' : 'ascending') : 'none') + '">' + c[1] + (on ? (dir < 0 ? ' ↓' : ' ↑') : '') + '</button></th>';
    }).join('') + '<th class="n">Gasto mes a mes</th></tr></thead><tbody>';
    h += R.map(function (r) {
      var t = r.truck, z = !r.gasto && !r.km;
      return '<tr class="' + (z ? 'z' : '') + '"><td><img src="' + esc(r.img) + '" alt=""></td><td><b>' + esc(t.plate) + '</b><small>' + esc([t.numero_interno ? 'Int ' + t.numero_interno : '', [t.brand, t.model].filter(Boolean).join(' ')].filter(Boolean).join(' · ')) + '</small></td>' +
        '<td class="n">' + (r.odo ? r.odo.toLocaleString('es-AR') + ' km' : '—') + '</td>' +
        '<td class="n">' + (r.km ? kmK(r.km) : '—') + '</td>' +
        '<td class="n' + (un(r, 'gasto', st.avgGasto) ? ' u' : '') + '">' + (r.gasto ? mm(r.gasto) : '—') + '</td>' +
        '<td class="n"><em class="mres-pk' + (r.costKm != null && r.costKm > st.limite ? ' u' : '') + '">' + (r.costKm != null ? '$' + Math.round(r.costKm) + '/km' : '—') + '</em></td>' +
        '<td class="n' + (r.dias && st.avgDias && r.dias > st.avgDias * UMBRAL ? ' u' : '') + '">' + (st.hasDias ? r.dias + ' d' : '—') + '</td>' +
        '<td class="n' + (un(r, 'n', st.avgN) ? ' u' : '') + '">' + r.n + '</td>' +
        '<td class="n">' + (r.gasto ? spark(r.mes, 110, 26, r.costKm != null && r.costKm > st.limite) : '<small>sin gastos</small>') + '</td></tr>';
    }).join('');
    h += '</tbody><tfoot><tr><td></td><td>Promedio de la flota</td><td></td><td class="n">' + kmK(st.avgKm) + '</td><td class="n">' + (st.avgGasto ? mm(st.avgGasto) : '—') + '</td><td class="n">' + (st.costKm != null ? '$' + Math.round(st.costKm) + '/km' : '—') + '</td><td class="n">' + (st.hasDias ? pc1(st.avgDias) + ' d' : '—') + '</td><td class="n">' + pc1(st.avgN) + '</td><td></td></tr></tfoot></table></div>';
    return h;
  }

  function render(st, ui) {
    var aviso = !st.hasCost && st.n12 ? '<p class="mres-aviso">Ninguno de los ' + st.n12 + ' arreglos del año tiene costo cargado. Cargalo en cada arreglo (Arreglos → editar) para ver gasto, costo por km y la matriz.</p>' : '';
    return '<div class="mres">' + kpis(st, ui) + aviso +
      '<div class="mres-g21"><section class="mres-card">' + matriz(st) + '</section><section class="mres-card">' + sobreView(st) + '</section></div>' +
      '<section class="mres-card">' + compView(st, ui) + '</section></div>';
  }

  /* Interacción: hover con mira, tocar para abrir el resumen, cerrar con ×, afuera o Esc. */
  function bind(root, st, ui, repaint) {
    root.querySelectorAll('[data-mres-gasto]').forEach(function (b) { b.onclick = function () { ui.gasto = b.dataset.mresGasto; repaint(); }; });
    root.querySelectorAll('[data-mres-tab]').forEach(function (b) { b.onclick = function () { ui.tab = b.dataset.mresTab; repaint(); }; });
    root.querySelectorAll('[data-mres-sort]').forEach(function (b) { b.onclick = function () { var k = b.dataset.mresSort; ui.sort = ui.sort.k === k ? { k: k, d: -ui.sort.d } : { k: k, d: -1 }; repaint(); }; });
    var m = root.querySelector('[data-mres-mx]');
    if (!m) return;
    var q = function (s) { return m.querySelector(s); }, pop = q('.pop'), cur = null;
    function cross(p) {
      var x = p.dataset.x + '%', y = p.dataset.y + '%';
      q('.cx').style.left = x; q('.cx').style.top = y; q('.cy').style.top = y; q('.cy').style.width = x;
      q('.chx').style.left = x; q('.chx').textContent = p.dataset.km; q('.chy').style.top = y; q('.chy').textContent = p.dataset.c;
    }
    function shut() { if (!cur) return; cur.classList.remove('on'); m.classList.remove('hov'); pop.classList.remove('in'); cur = null; }
    function show(p) {
      shut(); cur = p; cross(p); p.classList.add('on'); m.classList.add('hov');
      var r = st.rows.find(function (x) { return String(x.id) === p.dataset.id; });
      pop.innerHTML = popHtml(st, r);
      var plot = pop.parentNode, W = plot.offsetWidth, H = plot.offsetHeight, off = p.offsetWidth / 2 + 14;
      pop.style.setProperty('--off', off + 'px');
      pop.classList.toggle('lf', Number(p.dataset.x) / 100 * W + off + pop.offsetWidth > W - 8);
      pop.style.left = p.dataset.x + '%';
      pop.style.top = Math.min(Math.max(Number(p.dataset.y) / 100 * H, pop.offsetHeight / 2 - 16), H - pop.offsetHeight / 2 + 16) + 'px';
      requestAnimationFrame(function () { pop.classList.add('in'); });
      pop.querySelector('[data-mres-close]').onclick = function (e) { e.stopPropagation(); shut(); };
    }
    m.querySelectorAll('.pt').forEach(function (p) {
      p.onmouseenter = function () { if (cur) return; m.classList.add('hov'); p.classList.add('on'); cross(p); };
      p.onmouseleave = function () { if (cur) return; m.classList.remove('hov'); p.classList.remove('on'); };
      p.onclick = function (e) { e.stopPropagation(); if (cur === p) shut(); else show(p); };
    });
    pop.addEventListener('click', function (e) { if (!e.target.closest('[data-mtto]')) e.stopPropagation(); });
    if (global.__mresDoc) { document.removeEventListener('click', global.__mresDoc); document.removeEventListener('keydown', global.__mresKey); }
    global.__mresDoc = function () { shut(); };
    global.__mresKey = function (e) { if (e.key === 'Escape') shut(); };
    document.addEventListener('click', global.__mresDoc); document.addEventListener('keydown', global.__mresKey);
  }

  global.AuxMttoResumen = { compute: compute, diasTaller: diasTaller, sobrecosto: sobrecosto, render: render, bind: bind, monthKeys: monthKeys, UMBRAL: UMBRAL, MONTHS: MONTHS };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.AuxMttoResumen;
})(typeof window !== 'undefined' ? window : globalThis);
