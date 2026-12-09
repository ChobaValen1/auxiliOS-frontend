const test = require('node:test');
const assert = require('node:assert');

const cat = {
  trucks: [{ truck_id: 7, plate: 'AB123CD' }, { truck_id: 9, plate: 'NQZ933' }],
  workshops: [{ workshop_id: 1, name: 'Diaz Cars' }, { workshop_id: 2, name: 'Pinacars' }],
  systems: [{ system_id: 10, name: 'Frenos' }, { system_id: 11, name: 'Motor' }],
  jobs: [{ job_id: 100, system_id: 10, name: 'Cambio de pastillas' }, { job_id: 101, system_id: 11, name: 'Cambio de aceite' }],
};
const load = () => import('../supabase/functions/_shared/mtto-bot-core.mjs');
const ctx = (core, extra = {}) => ({ cat, user: { role: 'chofer' }, extract: core.heuristicExtract, ...extra });

test('número desconocido: no registrado', async () => {
  const c = await load();
  const r = c.step(c.newState(), { text: 'hola' }, { cat, user: null, extract: c.heuristicExtract });
  assert.match(r.replies[0].text, /no está registrado/);
});

test('mensaje completo va directo a confirmar y guarda con las reglas de la app', async () => {
  const c = await load();
  let r = c.step(c.newState(), { text: 'AB123CD cambio de pastillas en Diaz Cars $85.000 con 123.456 km' }, ctx(c));
  assert.equal(r.state.step, 'confirm');
  assert.match(r.replies[0].text, /Diaz Cars/);
  r = c.step(r.state, { id: 'btn:guardar' }, ctx(c));
  assert.equal(r.save.source, 'whatsapp');
  assert.equal(r.save.truck_id, 7);
  assert.equal(r.save.km, 123456);
  assert.equal(r.save.total_cost, 85000);
  assert.deepEqual(r.save.jobs[0], { system_id: 10, job_id: 100, other_text: null, position: null });
  assert.equal(r.state.step, 'idle');
});

test('pregunta solo lo que falta, en orden', async () => {
  const c = await load();
  let r = c.step(c.newState(), { text: 'AB123CD cambio de aceite' }, ctx(c));
  assert.equal(r.state.asking, 'km');
  r = c.step(r.state, { text: '120000' }, ctx(c));
  assert.equal(r.state.asking, 'status');
  r = c.step(r.state, { id: 'st:resuelto' }, ctx(c));
  assert.equal(r.state.asking, 'workshop_id');
  r = c.step(r.state, { id: 'ws:2' }, ctx(c));
  assert.equal(r.state.asking, 'total_cost');
  r = c.step(r.state, { text: '45.000' }, ctx(c));
  assert.equal(r.state.step, 'confirm');
  assert.equal(r.state.draft.total_cost, 45000);
});

test('pendiente (reportado) no pide taller ni costo; texto libre queda como «Otro»', async () => {
  const c = await load();
  let r = c.step(c.newState(), { text: 'NQZ933 mañana lo llevo, 90000 km' }, ctx(c));
  assert.equal(r.state.asking, 'jobs');
  r = c.step(r.state, { text: 'hace un ruido raro atrás' }, ctx(c, { cat: { ...cat, otherSystemId: 11 } }));
  assert.equal(r.state.step, 'confirm');
  assert.equal(r.state.draft.status, 'reportado');
  assert.equal(r.state.draft.jobs[0].other_text, 'hace un ruido raro atrás');
});

test('cancelar descarta; corregir vuelve a juntar datos', async () => {
  const c = await load();
  let r = c.step(c.newState(), { text: 'AB123CD cambio de aceite en Pinacars 100.000 km $5.000' }, ctx(c));
  assert.equal(r.state.step, 'confirm');
  const corr = c.step(r.state, { id: 'btn:corregir' }, ctx(c));
  assert.equal(corr.state.step, 'collect');
  const fixed = c.step(corr.state, { text: 'el costo fue $9.000' }, ctx(c));
  assert.equal(fixed.state.draft.total_cost, 9000);
  const x = c.step(fixed.state, { text: 'cancelar' }, ctx(c));
  assert.equal(x.state.step, 'idle');
});
