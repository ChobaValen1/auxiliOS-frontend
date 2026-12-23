// offline.js — Outbox offline-first para operaciones del chofer
//
// Modelo: cada escritura que el chofer hace sin conexión se encola como una
// "op" en IndexedDB (DB: SigmaOutboxDB v1) y se reproduce en orden estricto
// cuando vuelve la señal. Los archivos (fotos/firmas) se guardan como Blobs
// en un store aparte y se suben recién al sincronizar. Las ops que generan
// un id en el servidor (ej. abrir jornada → log_id) usan un id provisorio
// 'TMP-*'; al sincronizar, el id real se guarda en la tabla idmap y las ops
// posteriores que referencien ese TMP- se remapean antes de ejecutarse.
//
// Stores:
//   ops   { id (autoIncrement), tipo, payload, blobs: {campo: blobKey},
//           dependeDe (tempId|null), tempId (si la op genera un id),
//           estado: 'pendiente'|'error', errorMsg, createdAt }
//   blobs { key (string, keyPath), blob (Blob), mime }
//   idmap { tempId (string, keyPath), realId }
//   cache { clave (string, keyPath), data, guardadoAt }  ← lecturas offline (Fase 3)
//
// Sync (obSync): recorre las ops en orden por id. Las ops en 'error' se
// saltean (quedan para reintento manual). Una dependencia (dependeDe) se
// considera resuelta si el tempId está en idmap O si ya no queda ninguna op
// pendiente/error con ese tempId (op procesada = dependencia satisfecha,
// caso remitos que se encadenan por nro y no por id). Si el handler falla,
// la op pasa a 'error' con su mensaje y el sync sigue con las ops que no
// dependan de ella.

const OB_DB = 'SigmaOutboxDB';
const OB_DB_VERSION = 2; // v2: agrega store 'cache' para lecturas offline
let _obHandlers = {};          // tipo -> async (payload, blobsResueltos) => ({ realId? })
let _obSyncEnCurso = false;
let _obDbPromise = null;

function obRegistrarHandler(tipo, fn) { _obHandlers[tipo] = fn; }
function obTempId() { return 'TMP-' + Date.now() + '-' + Math.floor(Math.random() * 1e4); }

// ── Apertura de la DB ──────────────────────────────────────────────────────
function _obOpen() {
  if (_obDbPromise) return _obDbPromise;
  _obDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(OB_DB, OB_DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('ops')) {
        db.createObjectStore('ops', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('blobs')) {
        db.createObjectStore('blobs', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('idmap')) {
        db.createObjectStore('idmap', { keyPath: 'tempId' });
      }
      if (!db.objectStoreNames.contains('cache')) {
        db.createObjectStore('cache', { keyPath: 'clave' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { _obDbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { _obDbPromise = null; reject(req.error); };
  });
  return _obDbPromise;
}

// ── Helpers de promisificación ─────────────────────────────────────────────
function _obReq(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function _obStoreGet(storeName, key) {
  const db = await _obOpen();
  return _obReq(db.transaction(storeName, 'readonly').objectStore(storeName).get(key));
}

async function _obStorePut(storeName, valor) {
  const db = await _obOpen();
  return _obReq(db.transaction(storeName, 'readwrite').objectStore(storeName).put(valor));
}

async function _obStoreDelete(storeName, key) {
  const db = await _obOpen();
  return _obReq(db.transaction(storeName, 'readwrite').objectStore(storeName).delete(key));
}

async function _obStoreGetAll(storeName) {
  const db = await _obOpen();
  return _obReq(db.transaction(storeName, 'readonly').objectStore(storeName).getAll());
}

// ── Conversión dataURL → Blob ──────────────────────────────────────────────
async function _obABlob(valor) {
  if (valor instanceof Blob) return valor;
  if (typeof valor === 'string' && valor.startsWith('data:')) {
    const res = await fetch(valor);
    return await res.blob();
  }
  throw new Error('Blob inválido: se esperaba Blob o dataURL');
}

// ── API pública ────────────────────────────────────────────────────────────

// Encola una operación. blobs: { campo: Blob|dataURL }
async function obAdd({ tipo, payload, blobs = null, dependeDe = null, tempId = null }) {
  const blobKeys = {};
  if (blobs) {
    for (const campo of Object.keys(blobs)) {
      if (blobs[campo] == null) continue;
      const blob = await _obABlob(blobs[campo]);
      const key = `${tipo}_${Date.now()}_${campo}_${Math.floor(Math.random() * 1e4)}`;
      await _obStorePut('blobs', { key, blob, mime: blob.type || 'application/octet-stream' });
      blobKeys[campo] = key;
    }
  }
  const op = {
    tipo,
    payload,
    blobs: blobKeys,
    dependeDe: dependeDe || null,
    tempId: tempId || null,
    estado: 'pendiente',
    errorMsg: null,
    createdAt: new Date().toISOString()
  };
  const db = await _obOpen();
  const id = await _obReq(db.transaction('ops', 'readwrite').objectStore('ops').add(op));
  await _obActualizarIndicador();
  if (navigator.onLine) setTimeout(obSync, 100);
  return id;
}

// Lista todas las ops ordenadas por id (getAll de un store con keyPath
// autoIncrement ya devuelve en orden de clave).
async function obPendientes() {
  return await _obStoreGetAll('ops');
}

// Cantidad total de ops (pendientes + error)
async function obCount() {
  const ops = await _obStoreGetAll('ops');
  return ops.length;
}

// Borra una op y sus blobs asociados
async function obEliminar(id) {
  const op = await _obStoreGet('ops', id);
  if (op && op.blobs) {
    for (const campo of Object.keys(op.blobs)) {
      try { await _obStoreDelete('blobs', op.blobs[campo]); } catch (e) { /* no crítico */ }
    }
  }
  await _obStoreDelete('ops', id);
  await _obActualizarIndicador();
}

// Limpia el estado de error de una op (vuelve a 'pendiente') y dispara el sync.
async function obReintentar(id) {
  const op = await _obStoreGet('ops', id);
  if (!op) return;
  op.estado = 'pendiente';
  op.errorMsg = null;
  await _obStorePut('ops', op);
  await _obActualizarIndicador();
  if (navigator.onLine) setTimeout(obSync, 100);
}

// Si valor es un tempId 'TMP-*', devuelve el realId del idmap o null si aún
// no se sincronizó la op que lo genera. Si no es TMP-, devuelve el valor tal cual.
async function obResolverRef(valor) {
  if (typeof valor !== 'string' || !valor.startsWith('TMP-')) return valor;
  const entrada = await _obStoreGet('idmap', valor);
  return entrada ? entrada.realId : null;
}

// Resuelve todos los valores 'TMP-*' de primer nivel del payload vía idmap.
// Si alguno no se puede resolver, devuelve null (la op debe esperar).
async function _obResolverPayload(payload) {
  const copia = Object.assign({}, payload);
  for (const campo of Object.keys(copia)) {
    const v = copia[campo];
    if (typeof v === 'string' && v.startsWith('TMP-')) {
      const real = await obResolverRef(v);
      if (real === null) return null;
      copia[campo] = real;
    }
  }
  return copia;
}

// ¿Está resuelta la dependencia? Sí si el tempId figura en idmap, O si ya no
// queda ninguna op pendiente/error con ese tempId (op procesada y borrada).
async function _obDependenciaResuelta(tempId, ops) {
  const enMapa = await _obStoreGet('idmap', tempId);
  if (enMapa) return true;
  const viva = ops.some(o => o.tempId === tempId);
  return !viva;
}

// ¿La op quedó huérfana? Sí si alguna referencia TMP-* de su payload no está
// en idmap Y ya no existe ninguna op viva con ese tempId → nunca va a
// resolverse (la op generadora fue eliminada o falló y se borró).
async function _obEsHuerfano(payload, ops) {
  for (const campo of Object.keys(payload || {})) {
    const v = payload[campo];
    if (typeof v !== 'string' || !v.startsWith('TMP-')) continue;
    const enMapa = await _obStoreGet('idmap', v);
    if (enMapa) continue;
    if (!ops.some(o => o.tempId === v)) return true;
  }
  return false;
}

// Reintento de las ops que fallaron por la red (err.transitorio): siguen 'pendiente' y se
// prueban de nuevo a los 30 s, 1 min, 2 min… hasta cada 5 min, mientras la app esté abierta.
let _obReintentoTimer = null;
function _obProgramarReintento(intentos) {
  clearTimeout(_obReintentoTimer);
  _obReintentoTimer = setTimeout(obSync, Math.min(300000, 30000 * Math.pow(2, Math.max(0, intentos - 1))));
}

// Sincroniza el outbox: reproduce las ops en orden contra los handlers.
// Hace hasta 5 pasadas por ciclo: si en una pasada se sincronizó algo y
// quedan pendientes (dependientes recién desbloqueados), vuelve a intentar
// sin esperar al próximo evento online.
async function obSync() {
  if (!navigator.onLine || _obSyncEnCurso) return;
  _obSyncEnCurso = true;
  let sincronizadas = 0;
  try {
    for (let pasada = 0; pasada < 5; pasada++) {
      const ops = await obPendientes();
      // tempIds cuya op falló o quedó esperando en ESTA pasada → sus dependientes se saltean
      const bloqueados = new Set();
      let sincronizadasPasada = 0;

      for (const op of ops) {
        let resultado = null;
        let handlerOk = false;
        try {
          if (op.estado === 'error') {
            if (op.tempId) bloqueados.add(op.tempId);
            continue;
          }
          if (op.dependeDe) {
            if (bloqueados.has(op.dependeDe)) {
              if (op.tempId) bloqueados.add(op.tempId);
              continue;
            }
            const resuelta = await _obDependenciaResuelta(op.dependeDe, ops);
            if (!resuelta) {
              if (op.tempId) bloqueados.add(op.tempId);
              continue;
            }
          }

          const handler = _obHandlers[op.tipo];
          if (!handler) {
            // Sin handler registrado todavía (ej. script que no cargó): esperar
            if (op.tempId) bloqueados.add(op.tempId);
            continue;
          }

          // Resolver referencias TMP-* dentro del payload (ej. log_id)
          const payload = await _obResolverPayload(op.payload || {});
          if (payload === null) {
            // Referencia TMP-* sin resolver: si la op generadora ya no existe
            // ni está mapeada, esta op nunca va a poder ejecutarse → error.
            if (await _obEsHuerfano(op.payload || {}, ops)) {
              op.estado = 'error';
              op.errorMsg = 'La operación de la que depende fue eliminada o falló';
              await _obStorePut('ops', op);
            }
            if (op.tempId) bloqueados.add(op.tempId);
            continue;
          }

          // Cargar blobs del store
          const blobsResueltos = {};
          if (op.blobs) {
            for (const campo of Object.keys(op.blobs)) {
              const entrada = await _obStoreGet('blobs', op.blobs[campo]);
              blobsResueltos[campo] = entrada ? entrada.blob : null;
            }
          }

          resultado = await handler(payload, blobsResueltos);
          handlerOk = true;
        } catch (err) {
          // Falla del handler: marcar error y seguir con las no-dependientes
          try {
            if (err && err.transitorio) {
              op.intentos = (op.intentos || 0) + 1;
              _obProgramarReintento(op.intentos);
            } else {
              op.estado = 'error';
            }
            op.errorMsg = (err && err.message) ? err.message : String(err);
            await _obStorePut('ops', op);
          } catch (e2) {
            console.error('[outbox] No se pudo marcar la op en error:', e2);
          }
          if (op.tempId) bloqueados.add(op.tempId);
          console.error(`[outbox] Op #${op.id} (${op.tipo}) falló:`, err);
          continue;
        }

        // Bookkeeping SEPARADO del handler: si el handler ya aplicó la op en
        // el servidor, un error acá NO la marca en error ni la re-ejecuta como
        // fallida. Queda pendiente y se reintenta en el próximo ciclo — seguro
        // porque los handlers son idempotentes.
        if (handlerOk) {
          try {
            if (op.tempId && resultado && resultado.realId != null) {
              await _obStorePut('idmap', { tempId: op.tempId, realId: resultado.realId });
            }
            await obEliminar(op.id);
          } catch (errBk) {
            console.warn(`[outbox] Op #${op.id} (${op.tipo}) aplicada pero falló el bookkeeping local — se reintenta en el próximo ciclo:`, errBk);
            if (op.tempId) bloqueados.add(op.tempId);
          }
          sincronizadas++;
          sincronizadasPasada++;
        }
      }

      // ¿Hace falta otra pasada? Solo si algo se sincronizó y quedan ops
      // pendientes (no en error) que podrían haberse desbloqueado.
      if (sincronizadasPasada === 0) break;
      const restantes = await obPendientes();
      if (!restantes.some(o => o.estado !== 'error')) break;
    }
  } catch (err) {
    console.error('[outbox] Error general en obSync:', err);
  } finally {
    _obSyncEnCurso = false;
    await _obActualizarIndicador();
    if (sincronizadas > 0 && typeof toast === 'function') {
      toast(`Se sincronizaron ${sincronizadas} operación${sincronizadas === 1 ? '' : 'es'} pendiente${sincronizadas === 1 ? '' : 's'} ✅`, 'success');
    }
  }
}

// ── Caché de lecturas (Fase 3) ─────────────────────────────────────────────
// Guarda el resultado de una lectura online para servirlo cuando no hay señal.
// Fire-and-forget: NUNCA lanza (una falla de caché no debe romper la pantalla).
async function obCacheSet(clave, data) {
  try {
    await _obStorePut('cache', { clave, data, guardadoAt: new Date().toISOString() });
  } catch (e) {
    console.warn('[cache] No se pudo guardar la clave', clave, e);
  }
}

// Devuelve { data, guardadoAt } o null si no hay nada cacheado. Nunca lanza.
async function obCacheGet(clave) {
  try {
    const entrada = await _obStoreGet('cache', clave);
    return entrada ? { data: entrada.data, guardadoAt: entrada.guardadoAt || null } : null;
  } catch (e) {
    console.warn('[cache] No se pudo leer la clave', clave, e);
    return null;
  }
}

// Patrón lectura-con-caché:
//   - Con conexión: intenta fnOnline(); si sale bien, cachea y devuelve
//     { data, deCache: false }.
//   - Sin conexión, o si fnOnline() falla: devuelve lo último cacheado como
//     { data, deCache: true, guardadoAt }, o { data: null, deCache: true }
//     si nunca se cacheó nada. Nunca lanza.
async function obLecturaConCache(clave, fnOnline) {
  if (navigator.onLine && typeof fnOnline === 'function') {
    try {
      const data = await fnOnline();
      obCacheSet(clave, data); // fire-and-forget
      return { data, deCache: false, guardadoAt: null };
    } catch (e) {
      console.warn('[cache] Lectura online falló para', clave, '— se usa la caché:', e);
    }
  }
  const cacheado = await obCacheGet(clave);
  if (cacheado) return { data: cacheado.data, deCache: true, guardadoAt: cacheado.guardadoAt };
  return { data: null, deCache: true, guardadoAt: null };
}

// Notifica a la UI el estado de la cola
async function _obActualizarIndicador() {
  let count = 0;
  try { count = await obCount(); } catch (e) { /* DB no disponible */ }
  window.dispatchEvent(new CustomEvent('outbox-changed', { detail: { count } }));
}

window.addEventListener('online', () => setTimeout(obSync, 1500));
window.addEventListener('load',   () => setTimeout(obSync, 3000));
