// Cerebro del bot de Mantenimiento por WhatsApp. Sin red ni base de datos:
// recibe el mensaje (ya normalizado por el adaptador del proveedor), el
// estado de la conversación y el catálogo, y devuelve el estado nuevo, lo que
// hay que responder y, cuando corresponde, el arreglo listo para guardar con
// maint_repair_save_v1 (las mismas reglas que la app).

export const REQUIRED_ORDER = ['truck_id', 'jobs', 'km', 'status', 'workshop_id', 'total_cost'];
const STATUS_LABEL = { reportado: 'Reportado', en_taller: 'En taller', resuelto: 'Resuelto', cancelado: 'Cancelado' };
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const money = (n) => '$' + Number(n).toLocaleString('es-AR');

export function newState() { return { step: 'idle', draft: emptyDraft(), asking: null, options: [] }; }
export function emptyDraft() {
  return { truck_id: null, jobs: [], km: null, status: null, workshop_id: null, total_cost: null, kind: 'reparacion', notes: null };
}

// ── Extracción sin IA (respaldo y pruebas). La IA devuelve la misma forma. ──
export function heuristicExtract(text, cat) {
  const t = norm(text), out = {};
  const plate = (text.toUpperCase().match(/\b([A-Z]{2}\s?\d{3}\s?[A-Z]{2}|[A-Z]{3}\s?\d{3})\b/) || [])[1];
  if (plate) {
    const p = plate.replace(/\s/g, '');
    const tr = cat.trucks.find((x) => x.plate.replace(/\s/g, '').toUpperCase() === p);
    if (tr) out.truck_id = tr.truck_id;
  }
  const km = t.match(/(\d{1,3}(?:[.,]\d{3})+|\d{4,7})\s*(?:km|kms|kilometros)\b/);
  if (km) out.km = Number(km[1].replace(/[.,]/g, ''));
  const cost = text.match(/\$\s*(\d{1,3}(?:[.,]\d{3})+|\d+)/) || t.match(/(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:pesos|mil)\b/);
  if (cost) {
    let n = Number(String(cost[1]).replace(/[.,]/g, ''));
    if (/\bmil\b/.test(cost[0]) && n < 1000) n *= 1000;
    out.total_cost = n;
  }
  const ws = cat.workshops.find((w) => t.includes(norm(w.name)));
  if (ws) out.workshop_id = ws.workshop_id;
  const jobs = [];
  for (const j of cat.jobs) {
    if (t.includes(norm(j.name))) jobs.push({ system_id: j.system_id, job_id: j.job_id });
  }
  if (jobs.length) out.jobs = jobs;
  if (/\b(mañana|manana|lo llevo|hay que)\b/.test(t)) out.status = 'reportado';
  else if (/\b(en el taller|lo dejé|lo deje|esta en taller)\b/.test(t)) out.status = 'en_taller';
  else if (/\b(listo|arreglad|cambi[eé]|cambiamos|resuelto|pagu[eé])\b/.test(t) || out.total_cost) out.status = 'resuelto';
  return out;
}

export function mergeDraft(draft, ex) {
  const d = { ...draft, jobs: [...draft.jobs] };
  for (const k of ['truck_id', 'km', 'status', 'workshop_id', 'total_cost', 'kind', 'notes', 'performed_on']) {
    if (ex[k] != null && ex[k] !== '') d[k] = ex[k];
  }
  for (const j of ex.jobs || []) {
    const dup = d.jobs.some((x) => x.system_id === j.system_id && (x.job_id ?? null) === (j.job_id ?? null) && (x.other_text ?? null) === (j.other_text ?? null));
    if (!dup) d.jobs.push(j);
  }
  return d;
}

// Qué falta (mismas reglas obligatorias que maint_repair_save_v1).
export function missingFields(d) {
  const m = [];
  if (!d.truck_id) m.push('truck_id');
  if (!d.jobs.length) m.push('jobs');
  if (d.km == null) m.push('km');
  if (!d.status) m.push('status');
  if (d.status === 'resuelto') {
    if (!d.workshop_id) m.push('workshop_id');
    if (d.total_cost == null) m.push('total_cost');
  }
  return m;
}

export function summary(d, cat, { showMoney = true } = {}) {
  const tr = cat.trucks.find((x) => x.truck_id === d.truck_id);
  const ws = cat.workshops.find((x) => x.workshop_id === d.workshop_id);
  const jobs = d.jobs.map((j) => {
    const job = cat.jobs.find((x) => x.job_id === j.job_id), sys = cat.systems.find((x) => x.system_id === j.system_id);
    return '• ' + (job ? job.name : j.other_text ? `Otro: ${j.other_text}` : sys?.name || 'Trabajo') + (sys && job ? ` (${sys.name})` : '');
  });
  const lines = [`🚛 ${tr ? tr.plate : '—'}`, ...jobs, `Estado: ${STATUS_LABEL[d.status] || '—'}`, `Km: ${d.km != null ? d.km.toLocaleString('es-AR') : '—'}`];
  if (ws) lines.push(`Taller: ${ws.name}`);
  if (d.total_cost != null && showMoney) lines.push(`Costo: ${money(d.total_cost)}`);
  return lines.join('\n');
}

const QUESTION = {
  truck_id: () => ({ text: '¿De qué camión es? Mandame la patente.' }),
  jobs: () => ({ text: '¿Qué se hizo o qué hay que hacer? Contámelo con tus palabras.' }),
  km: () => ({ text: '¿Con cuántos km?' }),
  status: () => ({ text: '¿En qué estado está?', buttons: [{ id: 'st:resuelto', title: 'Resuelto' }, { id: 'st:en_taller', title: 'En taller' }, { id: 'st:reportado', title: 'Reportado' }] }),
  workshop_id: (cat) => ({ text: '¿En qué taller?', list: cat.workshops.slice(0, 9).map((w) => ({ id: `ws:${w.workshop_id}`, title: w.name })).concat([{ id: 'ws:none', title: 'Otro / no está' }]) }),
  total_cost: () => ({ text: '¿Cuánto fue el costo final (en pesos)?' }),
};

// Procesa un mensaje. ctx: { user:{role}, cat, extract(text)->parcial, now }
export function step(state, msg, ctx) {
  const cat = ctx.cat, user = ctx.user;
  if (!user) return { state, replies: [{ text: 'Este número no está registrado en AuxiliOS. Pedile a Administración que cargue tu teléfono.' }] };
  const input = norm(msg.id || msg.text || '');
  let s = { ...state, draft: { ...state.draft, jobs: [...state.draft.jobs] } };

  if (input === 'cancelar' || input === 'btn:cancelar') return { state: newState(), replies: [{ text: 'Listo, descarté el arreglo.' }] };

  if (s.step === 'confirm') {
    if (input === 'btn:guardar' || input === 'guardar' || input === 'si' || input === 'sí') {
      const payload = toPayload(s.draft);
      return { state: newState(), replies: [{ text: 'Guardado ✅' }], save: payload };
    }
    if (input === 'btn:corregir' || input === 'corregir') {
      return { state: { ...s, step: 'collect', asking: 'edit' }, replies: [{ text: 'Dale, decime qué cambiar (ej: «el costo fue 90.000» o «el camión es AB123CD»).' }] };
    }
  }

  // Respuestas de botón/lista a lo último que se preguntó.
  if (msg.id?.startsWith('st:')) s.draft.status = msg.id.slice(3);
  else if (msg.id?.startsWith('ws:')) s.draft.workshop_id = msg.id === 'ws:none' ? null : Number(msg.id.slice(3));
  else if (msg.id?.startsWith('truck:')) s.draft.truck_id = Number(msg.id.slice(6));
  else {
    let ex = ctx.extract(msg.text || '', cat) || {};
    // Respuesta suelta de un número cuando se esperaba km o costo.
    const bare = String(msg.text || '').replace(/[.\s$]/g, '').replace(',', '');
    if (/^\d+$/.test(bare) && s.asking === 'km' && ex.km == null) ex = { ...ex, km: Number(bare) };
    if (/^\d+$/.test(bare) && s.asking === 'total_cost' && ex.total_cost == null) ex = { ...ex, total_cost: Number(bare) };
    // Un chofer sin camión nombrado y con uno solo asignado: lo completa el adaptador (ctx.defaultTruckId).
    if (ex.truck_id == null && ctx.defaultTruckId && !s.draft.truck_id) ex = { ...ex, truck_id: ctx.defaultTruckId };
    // «Otro»: texto libre que no cuadra con la lista → arreglo «Para revisar».
    if (!(ex.jobs || []).length && !s.draft.jobs.length && msg.text && s.asking === 'jobs') {
      ex = { ...ex, jobs: [{ system_id: cat.otherSystemId ?? cat.systems[0]?.system_id, other_text: String(msg.text).slice(0, 200) }] };
    }
    s.draft = mergeDraft(s.draft, ex);
  }
  s.draft = normalizeDraft(s.draft);

  const miss = missingFields(s.draft);
  if (miss.length) {
    s.step = 'collect'; s.asking = miss[0];
    return { state: s, replies: [QUESTION[miss[0]](cat)] };
  }
  s.step = 'confirm'; s.asking = null;
  return {
    state: s,
    replies: [{ text: `Confirmame este arreglo:\n${summary(s.draft, cat, { showMoney: user.role === 'administracion' || s.draft.createdByMe !== false })}`,
      buttons: [{ id: 'btn:guardar', title: 'Guardar' }, { id: 'btn:corregir', title: 'Corregir' }, { id: 'btn:cancelar', title: 'Cancelar' }] }],
  };
}

function normalizeDraft(d) {
  if (d.status !== 'resuelto' && d.status != null) { /* taller y costo son opcionales fuera de «resuelto» */ }
  return d;
}

export function toPayload(d) {
  return {
    truck_id: d.truck_id, kind: d.kind || 'reparacion', status: d.status, km: d.km,
    workshop_id: d.workshop_id, total_cost: d.total_cost, performed_on: d.performed_on || null,
    notes: d.notes || null, source: 'whatsapp',
    jobs: d.jobs.map((j) => ({ system_id: j.system_id, job_id: j.job_id ?? null, other_text: j.other_text ?? null, position: j.position ?? null })),
  };
}
