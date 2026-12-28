const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const leer = f => fs.readFileSync(require('node:path').join(__dirname, '..', f), 'utf8');

/* Extrae las funciones reales de supabase.js y las corre con una base inventada que cuenta las consultas. */
function flota({ subs, logs, falla }) {
  const src = leer('supabase.js'), i = src.indexOf('async function cargarPlanesDetalleOptimizados'), j = src.indexOf('async function cargarHistorialServices'), k = src.indexOf('async function _planesDeLaFlota'), l = src.indexOf('async function cargarTimelineCamion');
  const pedidos = [], planes = { 1: { id: 1, name: 'Aceite' }, 2: { id: 2, name: 'Frenos' } };
  const from = tabla => {
    const f = []; let uno = false, varios = false;
    const q = { select: () => q, order: () => q, limit: () => q, not: () => q, single: () => q, eq: (c, v) => (f.push(r => String(r[c]) === String(v)), q), in: (c, vs) => (varios = true, f.push(r => vs.includes(r[c])), q), maybeSingle: () => (uno = true, q),
      then: ok => {
        pedidos.push(tabla); if (varios && falla) return ok({ data: null, error: { message: 'x' } });
        const todo = { trucks: [10, 20].map(truck_id => ({ truck_id, status: 'active', current_km: 5000 })), truck_subscriptions: subs.map(s => ({ ...s, is_active: true, master_service_plans: planes[s.master_plan_id] })), maintenance_logs: logs.slice().sort((a, b) => (a.performed_at < b.performed_at ? 1 : -1)) }[tabla].filter(r => f.every(x => x(r)));
        return ok({ data: uno ? todo[0] || null : todo, error: null });
      } };
    return q;
  };
  const c = vm.createContext({ _db: { from }, console, estadoServicePlan: (p, log) => ({ plan_estado: 'vencido', urgencia: log ? log.next_due_km : 0 }) });
  vm.runInContext(src.slice(i, j) + src.slice(k, l).replace(/\/\*\*[\s\S]*$/, '') + ';this.correr=cargarMantenimientoFlota', c);
  return c.correr().then(items => ({ items: Array.from(items).map(x => [x.truck_id, x.plan_name, x.next_due_km, x.ultimo_km]).sort(), pedidos }));
}
const datos = { subs: [{ truck_id: 10, master_plan_id: 1 }, { truck_id: 10, master_plan_id: 2 }, { truck_id: 20, master_plan_id: 1 }], logs: [{ truck_id: 10, master_plan_id: 1, performed_at: '2026-01-01', next_due_km: 100, km_at_service: 1 }, { truck_id: 10, master_plan_id: 1, performed_at: '2026-05-01', next_due_km: 900, km_at_service: 8 }, { truck_id: 20, master_plan_id: 1, performed_at: '2026-02-01', next_due_km: 300, km_at_service: 3 }] };

test('mantenimiento de la flota: tres consultas en total y el mismo resultado que camión por camión', async () => {
  const junto = await flota(datos), separado = await flota({ ...datos, falla: true });
  assert.equal(junto.pedidos.length, 3); assert.ok(separado.pedidos.length > 3);
  assert.deepEqual(junto.items, separado.items);
  assert.deepEqual(junto.items, [[10, 'Aceite', 900, 8], [10, 'Frenos', null, null], [20, 'Aceite', 300, 3]]);
});

test('Excel y PDF no frenan la entrada: se bajan después de cargar', () => {
  const html = leer('Index.html'), lib = leer('librerias-v1.js');
  for (const n of ['jspdf.umd.min.js', 'xlsx.full.min.js', 'html2canvas.min.js', 'html2pdf.bundle.min.js']) { assert.ok(!html.includes(n), n); assert.ok(lib.includes(n), n); }
  assert.match(html, /librerias-v1\.js/); assert.match(leer('sw.js'), /'\/librerias-v1\.js'/);
});

test('la tabla no se redibuja si no cambió nada', () => {
  const src = leer('operator-services.js'), fn = src.match(/function scrollMemory\(table\)\{[\s\S]*?\n(?=function renderServices)/)[0];
  let veces = 0; const c = vm.createContext({ document: { activeElement: null }, CSS: { escape: x => x } });
  const body = { contains: () => false, firstElementChild: null, set innerHTML(v) { veces++; this.firstElementChild = v ? {} : null; } };
  vm.runInContext(fn + ';this.pintar=paintBody', c);
  c.pintar(body, '<tr>1'); c.pintar(body, '<tr>1'); assert.equal(veces, 1);
  c.pintar(body, '<tr>2'); assert.equal(veces, 2);
  body.firstElementChild = {}; c.pintar(body, '<tr>2'); assert.equal(veces, 3); // alguien más tocó la tabla
});

test('ninguna regla de estilo revisa toda la página para saber qué pantalla está abierta', () => {
  const dir = path.join(__dirname, '..');
  const archivos = [...fs.readdirSync(dir).filter(f => /\.(css|html)$/.test(f)).map(f => path.join(dir, f)), ...fs.readdirSync(path.join(dir, 'ui')).filter(f => f.endsWith('.css')).map(f => path.join(dir, 'ui', f))];
  for (const f of archivos) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /(body|html|:root|\.content|\.main):has\(/, path.basename(f));
});
