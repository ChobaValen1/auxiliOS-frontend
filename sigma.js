// Variable global: jornada activa del chofer (persiste en localStorage entre reinicios)
let _jornadaActivaLocal = null;

// ── ANTI-AUTOFILL GLOBAL ──────────────────────────────────
// Chrome/Firefox rellenan inputs con usuarios/contraseñas guardados aunque no
// sean campos de login. Marcamos todos los inputs con autocomplete="new-password"
// (bypass que los password managers respetan) salvo el input de email de nuevo
// usuario, que necesita permitir la entrada de email pero sin sugerencias.
function _antiAutofillPatch(root = document) {
  const inputs = root.querySelectorAll('input:not([data-af-patched]), textarea:not([data-af-patched])');
  inputs.forEach(inp => {
    if (inp.closest('.osv4-reactive')) return;
    inp.setAttribute('autocomplete', 'new-password');
    inp.setAttribute('autocorrect', 'off');
    inp.setAttribute('autocapitalize', 'off');
    inp.setAttribute('spellcheck', 'false');
    inp.dataset.afPatched = '1';
  });
  root.querySelectorAll('form:not([data-af-patched])').forEach(f => {
    f.setAttribute('autocomplete', 'off');
    f.dataset.afPatched = '1';
  });
}
document.addEventListener('DOMContentLoaded', () => {
  _antiAutofillPatch();
  const obs = new MutationObserver(muts => {
    muts.forEach(m => m.addedNodes.forEach(n => {
      if (n.nodeType !== 1) return;
      if (n.matches?.('input,textarea,form')) _antiAutofillPatch(n.parentNode || document);
      else if (n.querySelector?.('input,textarea,form')) _antiAutofillPatch(n);
    }));
  });
  obs.observe(document.body, { childList: true, subtree: true });
});

function showModalError(errorDivId, msg) {
  const el = document.getElementById(errorDivId);
  if (!el) { operationFeedback('Revisá los datos', msg, 'error', 2800); return; }
  el.textContent = '⚠ ' + msg;
  el.style.display = 'block';
  operationFeedback('Revisá los datos', msg, 'error', 2800);
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.style.display = 'none'; }, 3000);
}

function _validarPatente(val, targetId) {
  const el = document.getElementById(targetId || 'warn-patente');
  if (!el) return;
  // Las prestadoras pueden enviar patentes parciales.
  el.textContent = '';
  el.className = 'rem-warn-patente';
}

// ── REPARACIÓN DE ESTRUCTURA DOM ──────────────────────────────
// El browser anidó elementos incorrectamente por tags mal cerrados.
// Este bloque los reubica antes de que el usuario interactúe.
// ── FUNCIÓN DEL AUDITOR (Va afuera del DOMContentLoaded, flotando libre) ──
function auditarPagosActivos() {
  const totalStr = document.getElementById('imp-total')?.textContent || '$0';
  const totalVal = parseFloat(totalStr.replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')) || 0;
  const opcionesPago = document.querySelectorAll('#rem-pago-opts > div, #rem-pago-opts2 > div');

  if (totalVal === 0) {
    opcionesPago.forEach(btn => {
      btn.style.pointerEvents = 'none';
      btn.style.opacity = '0.4';
      btn.style.borderColor = 'var(--border)'; 
    });
    const m1 = document.getElementById('pago1-monto'); if (m1) m1.value = '';
    const m2 = document.getElementById('pago2-monto'); if (m2) m2.value = '';
  } else {
    opcionesPago.forEach(btn => {
      btn.style.pointerEvents = 'auto';
      btn.style.opacity = '1';
    });
  }
}

// ── UX PROACTIVA: TACHADO CRUZADO DE PAGOS ──────────────────

function actualizarPagosCruzados() {
  const opts1 = document.querySelectorAll('#rem-pago-opts > div');
  const opts2 = document.querySelectorAll('#rem-pago-opts2 > div');

  // 1. Limpiamos cualquier tachadura previa
  opts1.forEach(btn => btn.classList.remove('pago-tachado'));
  opts2.forEach(btn => btn.classList.remove('pago-tachado'));

  // 2. Función helper para obtener el nombre del medio seleccionado
  const getNombreSeleccionado = (grupoId) => {
    const seleccionado = document.querySelector(`${grupoId} > div[style*="var(--amber)"]`);
    return seleccionado ? seleccionado.querySelector('div:last-child')?.textContent?.trim() : null;
  };

  const medio1 = getNombreSeleccionado('#rem-pago-opts');
  const medio2 = getNombreSeleccionado('#rem-pago-opts2');

  // 3. Cruzamos los bloqueos (Tachamos en el Grupo 2 lo que está en el Grupo 1)
  if (medio1) {
    opts2.forEach(btn => {
      if (btn.querySelector('div:last-child')?.textContent?.trim() === medio1) {
        btn.classList.add('pago-tachado');
      }
    });
  }

  // 4. Tachamos en el Grupo 1 lo que está en el Grupo 2
  if (medio2) {
    opts1.forEach(btn => {
      if (btn.querySelector('div:last-child')?.textContent?.trim() === medio2) {
        btn.classList.add('pago-tachado');
      }
    });
  }
}

// ── INICIALIZACIÓN PRINCIPAL DE LA APP ──────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const screenRemitos = document.getElementById('screen-remitos');

  // 1. remitos-firma y remitos-nuevo → hijos directos de screen-remitos
  ['remitos-firma', 'remitos-nuevo', 'remitos-detalle'].forEach(id => {
    const el = document.getElementById(id);
    if (el && screenRemitos && el.parentElement.id !== 'screen-remitos') {
      screenRemitos.appendChild(el);
    }
  });

  // 2. Modales → hijos directos de body (¡FIX DE LLAVES ACÁ!)
  ['modal-ver-remito', 'modal-anular-remito', 'modal-nueva-jornada', 'modal-cerrar-jornada', 'modal-taller-pregunta', 'modal-rendicion-cierre'].forEach(id => {
    const modal = document.getElementById(id);
    if (modal && modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }
  }); // <-- ACÁ CIERRA EL FOREACH CORRECTAMENTE

  // 2b. Sueldos: screen-sueldos → hijo directo de .content; modales payroll → body
  const contentEl = document.querySelector('.content');
  const screenSueldos = document.getElementById('screen-sueldos');
  if (screenSueldos && contentEl && screenSueldos.parentElement !== contentEl) {
    contentEl.appendChild(screenSueldos);
  }
  ['modal-objetivo-edit', 'modal-esquema-edit', 'modal-comision-payroll', 'modal-esquema-masivo', 'modal-recibo-payroll', 'modal-cumplimiento-nuevo'].forEach(id => {
    const modal = document.getElementById(id);
    if (modal && modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }
  });

  // 3. Boton Configuración (Global)
  const btnSettings = document.getElementById('btn-admin-settings');
  if (btnSettings) {
    btnSettings.style.display = 'flex'; 
  }

  // 4. INICIALIZACIÓN: AUDITOR DE PAGOS 
  auditarPagosActivos(); // Ejecuta una vez al inicio por si el total arranca en $0

  // 4A. Escuchar cambios al tipear importes (Acá audita que no sea $0)
  ['imp-peaje', 'imp-excedente'].forEach(id => {
    const input = document.getElementById(id);
    if (input) {
      input.addEventListener('input', () => {
        setTimeout(() => {
            auditarPagosActivos();
            // Limpiamos los tachados si el chofer borró los montos y volvió a $0
            if (typeof actualizarPagosCruzados === 'function') actualizarPagosCruzados(); 
        }, 50); 
      });
    }
  });

  // 4B. Escuchar clicks en los medios de pago (ACÁ VA EL TACHADO)
  document.querySelectorAll('#rem-pago-opts > div, #rem-pago-opts2 > div').forEach(btn => {
    btn.addEventListener('click', function(e) {
      const totalStr = document.getElementById('imp-total')?.textContent || '$0';
      const totalVal = parseFloat(totalStr.replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')) || 0;

      // Si es 0, rebota y no hace nada
      if (totalVal === 0) {
         toast('Primero ingresá los montos extras antes de elegir el medio', 'warning');
         e.stopPropagation();
         return;
      }

      // Validación Cruzada (No mismo medio)
      const esGrupo1 = this.closest('#rem-pago-opts') !== null;
      const nombreMedio = this.querySelector('div:last-child')?.textContent?.trim();
      const otroGrupoId = esGrupo1 ? '#rem-pago-opts2' : '#rem-pago-opts';
      const seleccionadoOtro = document.querySelector(`${otroGrupoId} [style*="border-color: var(--amber)"], ${otroGrupoId} [style*="border-color:var(--amber)"]`);
      const nombreOtro = seleccionadoOtro?.querySelector('div:last-child')?.textContent?.trim();

      if (nombreMedio === nombreOtro && nombreMedio !== undefined) {
         toast(`El medio "${nombreMedio}" ya está seleccionado. Elegí uno distinto.`, 'error');
         setTimeout(() => { this.style.borderColor = 'var(--border)'; }, 10);
      }

      // 🚨 MAGIA VISUAL: Ejecutamos la función de tachar medio de pago
      setTimeout(actualizarPagosCruzados, 15);
    });
  });

  // 4B. Escuchar clicks en los medios de pago (Anti-Duplicados y Anti-$0)
  document.querySelectorAll('#rem-pago-opts > div, #rem-pago-opts2 > div').forEach(btn => {
    btn.addEventListener('click', function(e) {
      const totalStr = document.getElementById('imp-total')?.textContent || '$0';
      const totalVal = parseFloat(totalStr.replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')) || 0;

      // Si es 0, rebota
      if (totalVal === 0) {
         toast('Primero ingresá los montos extras antes de elegir el medio', 'warning');
         e.stopPropagation();
         return;
      }

      // Validación Cruzada (No mismo medio)
      const esGrupo1 = this.closest('#rem-pago-opts') !== null;
      const nombreMedio = this.querySelector('div:last-child')?.textContent?.trim();
      const otroGrupoId = esGrupo1 ? '#rem-pago-opts2' : '#rem-pago-opts';
      const seleccionadoOtro = document.querySelector(`${otroGrupoId} [style*="border-color: var(--amber)"], ${otroGrupoId} [style*="border-color:var(--amber)"]`);
      const nombreOtro = seleccionadoOtro?.querySelector('div:last-child')?.textContent?.trim();

      if (nombreMedio === nombreOtro && nombreMedio !== undefined) {
         toast(`El medio "${nombreMedio}" ya está seleccionado. Elegí uno distinto.`, 'error');
         setTimeout(() => { this.style.borderColor = 'var(--border)'; }, 10);
      }
    });
  });

});
// ── SCREENS ──────────────────────────────────
function saludoDashboard(profile,now=new Date()) {
  const hour=Number(new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',hour:'numeric',hourCycle:'h23'}).format(now));
  const greeting=hour>=6&&hour<12?'Buen día':hour>=12&&hour<20?'Buenas tardes':'Buenas noches';
  const name=String(profile?.full_name||'').trim().split(/\s+/)[0];
  return name?`${greeting}, ${name}`:greeting;
}
function actualizarSaludoDashboard() {
  if(!document.getElementById('screen-dashboard')?.classList.contains('active'))return;
  const title=document.getElementById('topbar-title'),sub=document.getElementById('topbar-sub');
  if(title)title.textContent=saludoDashboard(typeof PERFIL_USUARIO==='undefined'?null:PERFIL_USUARIO);
  if(sub)sub.textContent='';
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)actualizarSaludoDashboard();});
setInterval(actualizarSaludoDashboard,60000);
const SCREENS = {
  dashboard:  { title:() => saludoDashboard(typeof PERFIL_USUARIO==='undefined'?null:PERFIL_USUARIO),sub:'' },
  registro:   { title:'Registro diario',    sub:'Módulo 1 · Carga de kilómetros' },
  camion:     { title:'Control del camión', sub:'Estado de la flota y de cada móvil' },
  documentos: { title:'Documentación',      sub:'Módulo 3 · Vencimientos y archivos' },
  remitos:    { title:'Remitos virtuales',  sub:'Remitos firmados, pendientes y cobros' },
  sueldos:    { title:'Liquidación de sueldos', sub:'Liquidaciones, comisiones y esquemas de pago' },
  'jornadas-admin': { title:'Jornadas', sub:'Historial de jornadas de la flota' },
  grilla:     { title:'Grilla mensual',     sub:'Asignaciones de móviles y francos' },
};

function goTo(name) {
  // Administración y Supervisión ya no tienen la pantalla Camiones: la flota está en Mantenimiento.
  if (name === 'camion' && ['administracion','supervision'].includes((typeof PERFIL_USUARIO!=='undefined'?PERFIL_USUARIO:null)?.roles?.name) && document.getElementById('screen-mantenimiento')) return window.goTo('mantenimiento');
  if (name !== 'chofer') _resetJornadasMobile();
  if (typeof _menuAutomaticoServicios === 'function') _menuAutomaticoServicios(name);
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('screen-' + name).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('nav-' + name)?.classList.add('active');
  const title=SCREENS[name].title;
  document.getElementById('topbar-title').textContent = typeof title==='function'?title():title;
  const sub = SCREENS[name].sub;
  document.getElementById('topbar-sub').textContent   = typeof sub === 'function' ? sub() : sub;
  if (name === 'dashboard') cargarDashboard();
  if (name === 'registro') actualizarPantallaJornadas();
  if (name === 'camion') cargarScreenCamion();
  if (name === 'documentos') cargarDocumentos();
  if (name === 'remitos') {
    showRemitosView('lista');
    cargarRemitos();
    actualizarKpisRemitos();
  }
  if (name === 'sueldos') cargarSueldosTab();
  if (name === 'jornadas-admin') initJornadasAdmin();
  if (name === 'grilla') initGrilla();
}

function toggleWorkshop(row) {
  const toggle = row.querySelector('.toggle');
  const detail = document.getElementById('workshop-detail');
  toggle.classList.toggle('on');
  detail.style.display = toggle.classList.contains('on') ? 'block' : 'none';
}

// filter tabs behaviour
document.querySelectorAll('.filter-tabs').forEach(group => {
  group.querySelectorAll('.ftab').forEach(tab => {
    tab.addEventListener('click', () => {
      group.querySelectorAll('.ftab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
    });
  });
});


// ── MODALS ───────────────────────────────────

function openFuelModal() {
  if (_fuelBusy === 'save') { toast('Se está guardando la carga anterior. Esperá un momento.', 'info'); return; }
  if (_fuelBusy === 'scan') { _fuelScanId++; _setFuelBusy(''); } // quedó leyendo un ticket: se descarta y se empieza de nuevo
  selectPayBtn('cb', '');
  document.querySelectorAll('.app-btn2').forEach(el => { el.setAttribute('aria-pressed','false'); el.style.borderColor='var(--border)'; el.style.background='var(--bg)'; });
  _actualizarEstadoConexion();
  if (!_truckActual?.truck_id) { toast('No hay un camión activo para esta jornada', 'error'); return; }
  const info = document.getElementById('cb-camion-info');
  if (info) info.textContent = _truckActual.plate || '—'; // sólo el dominio: la fila con la fecha queda compacta
  const fecha = document.getElementById('cb-fecha');
  if (fecha) { fecha.max = _fuelHoy(); fecha.value = _fuelHoy(); }
  _fuelFechaElegida = false;
  const kmInput = document.getElementById('cb-km');
  if (kmInput) kmInput.placeholder = Number(_truckActual.current_km) > 0 ? `Último: ${window.AuxFuelNumbers.miles(_truckActual.current_km)}` : 'Ej: 180240';
  ['cb-litros','cb-precio','cb-km','cb-estacion'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const scanStatus = document.getElementById('cb-scan-status'); if (scanStatus) scanStatus.style.display = 'none';
  const total = document.getElementById('cb-total'); if (total) total.textContent = '$0';
  const appSel = document.getElementById('cb-app-select'); if (appSel) appSel.style.display = 'none';
  document.querySelectorAll('[id^="cb-efectivo"],[id^="cb-transferencia"],[id^="cb-app"]').forEach(el => { el.style.borderColor = 'var(--border)'; el.style.background = 'var(--bg)'; });
  selectedPayMethod = ''; selectedApp = '';
  window._fuelTicketFile = null; window._fuelLeidos = {}; window._fuelLectura = null;
  _fuelCreatedAtDevice = new Date().toISOString(); // misma clave si hay que reintentar: no duplica la carga
  _fuelKmConfirmado = null;
  window.AuxCargaCampos?.empezar();
  _fuelTicketEstado();
  const ticketInput = document.getElementById('cb-ticket-input'); if (ticketInput) ticketInput.value = '';
  const galeriaInput = document.getElementById('cb-ticket-galeria'); if (galeriaInput) galeriaInput.value = '';
  _modalError('cb-error', '');
  _fuelMarcar(null);
  openModal('modal-combustible');
  _fuelBorradorAplicar(_fuelBorradorLeer()); // quedó una carga sin terminar: se retoma
}
async function openPlanModal() {
  // 1. Verificamos que ya haya un camión seleccionado en la jornada
  if (!_truckActual?.truck_id) { 
    toast('Seleccioná un camión de la flota primero', 'error'); 
    return; 
  }

  // 2. Escribimos la info del camión en el modal
  const info = document.getElementById('ap-camion-info');
  if (info) {
    const nombre = `${_truckActual.brand || ''} ${_truckActual.model || ''}`.trim();
    info.textContent = `${nombre} · ${_truckActual.plate || ''}`.trim().replace(/^·\s*/, '') || '—';
  }

  // 3. Abrimos el modal y preparamos el selector
  const select = document.getElementById('ap-plan-select');
  if (select) select.innerHTML = '<option value="">⏳ Cargando catálogo...</option>';
  
  // OJO AQUÍ: Asegúrate de que el ID coincida con tu HTML
  openModal('modal-asignar-plan'); 

  // 4. Buscamos los planes maestros en la base de datos
  const catalogo = await cargarCatalogoPlanes();

  // 5. Poblamos la lista
  if (select) {
    if (catalogo.length === 0) {
      select.innerHTML = '<option value="">⚠ No hay planes globales creados</option>';
      return;
    }

    select.innerHTML = '<option value="">— Seleccioná un plan del catálogo —</option>';
    catalogo.forEach(plan => {
      const opt = document.createElement('option');
      opt.value = plan.id;
      
      const cadencia = plan.interval_km ? `${plan.interval_km.toLocaleString('es-AR')} km` : `${plan.interval_hours} hs`;
      opt.textContent = `${plan.name} (Cada ${cadencia})`;
      
      select.appendChild(opt);
    });
  }
}
function closeModal(id) {
  const m = document.getElementById(id);
  if (!m) { console.warn('⚠ Modal no encontrado:', id); return; }
  m.classList.remove('open');
  m.style.display = m.classList.contains('modal-overlay') ? 'none' : '';
  document.body.style.overflow = '';
  if (typeof window !== 'undefined') window.AuxJornadaFoto?.alCerrar(id);
}

// Un toque afuera no cierra estos formularios: el chofer perdería la foto y lo cargado.
const MODALES_SIN_TOQUE_AFUERA = ['modal-combustible', 'modal-nueva-jornada', 'modal-cerrar-jornada'];

// Cerrar con click en el backdrop
document.querySelectorAll('.modal-backdrop').forEach(m => {
  m.addEventListener('click', e => {
    if (e.target === m && !MODALES_SIN_TOQUE_AFUERA.includes(m.id)) closeModal(m.id);
  });
});

// Cerrar con tecla ESC
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-backdrop.open').forEach(m => closeModal(m.id));
  }
});

// ── ADMINISTRACIÓN DE PLANES GLOBALES ───────────────────────

function openAdminPlanModal() {
  planEditandoId = null;
  ['mg-nombre', 'mg-km', 'mg-hs'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const tipoEl = document.getElementById('mg-tipo'); if (tipoEl) tipoEl.value = '';
  const alertaEl = document.getElementById('mg-alerta'); if (alertaEl) alertaEl.value = '500';
  const titulo = document.querySelector('#modal-crear-plan-global .modal-head-title');
  if (titulo) titulo.textContent = 'Nuevo plan de mantenimiento';
  const btnG = document.getElementById('btn-guardar-global');
  if (btnG) btnG.textContent = 'Guardar plan';

  if (typeof toggleAdminPlanFields === 'function') toggleAdminPlanFields();

  const modal = document.getElementById('modal-crear-plan-global');
  if (modal) {
    document.body.appendChild(modal);
    modal.style.zIndex = '10000000';
  }
  openModal('modal-crear-plan-global');
}

function abrirEditarPlan(planId) {
  const plan = (window._planesCache || []).find(p => String(p.id) === String(planId));
  if (!plan) { toast('Plan no encontrado', 'error'); return; }

  planEditandoId = planId;

  const nombreEl = document.getElementById('mg-nombre');
  const tipoEl   = document.getElementById('mg-tipo');
  const kmEl     = document.getElementById('mg-km');
  const hsEl     = document.getElementById('mg-hs');
  const alertaEl = document.getElementById('mg-alerta');

  if (nombreEl) nombreEl.value = plan.name;
  if (tipoEl)   { tipoEl.value = plan.trigger_type; if (typeof toggleAdminPlanFields === 'function') toggleAdminPlanFields(); }
  if (kmEl)     kmEl.value = plan.interval_km || '';
  if (hsEl)     hsEl.value = plan.interval_hours || '';
  if (alertaEl) alertaEl.value = plan.alert_before_km || 500;

  const titulo = document.querySelector('#modal-crear-plan-global .modal-head-title');
  if (titulo) titulo.textContent = 'Editar plan de mantenimiento';
  const btn = document.getElementById('btn-guardar-global');
  if (btn) btn.textContent = 'Guardar cambios';

  const modal = document.getElementById('modal-crear-plan-global');
  if (modal) { document.body.appendChild(modal); modal.style.zIndex = '10000000'; }
  openModal('modal-crear-plan-global');
}

async function toggleEstadoPlan(planId, estaActivo) {
  if (estaActivo) {
    if (!confirm('¿Dar de baja este plan maestro?')) return;
  }
  const { error } = await _db
    .from('master_service_plans')
    .update({ activo: !estaActivo })
    .eq('id', planId);
  if (error) { toast(`Error: ${error.message}`, 'error'); return; }
  toast(!estaActivo ? 'Plan reactivado' : 'Plan dado de baja', 'success');
  cargarTablaAdminPlanes();
}
function toggleAdminPlanFields() {
  const tipo = document.getElementById('mg-tipo')?.value;
  const rowKm = document.getElementById('mg-km-row');
  const rowHs = document.getElementById('mg-hs-row');

  if (rowKm) rowKm.style.display = (tipo === 'km' || tipo === 'both') ? 'block' : 'none';
  if (rowHs) rowHs.style.display = (tipo === 'hours' || tipo === 'both') ? 'block' : 'none';
}

async function guardarPlanGlobal() {
  const nombre = document.getElementById('mg-nombre')?.value.trim();
  const tipo = document.getElementById('mg-tipo')?.value;
  const km = parseInt(document.getElementById('mg-km')?.value) || null;
  const hs = parseInt(document.getElementById('mg-hs')?.value) || null;
  const alerta = parseInt(document.getElementById('mg-alerta')?.value) || 500;

  if (!nombre) { showModalError('mg-modal-error', 'Para guardar completá Nombre del Plan'); return; }
  if (!tipo)   { showModalError('mg-modal-error', 'Para guardar seleccioná el Tipo de Cadencia'); return; }
  if ((tipo === 'km'    || tipo === 'both') && !km) { showModalError('mg-modal-error', 'Para guardar completá Intervalo en KM'); return; }
  if ((tipo === 'hours' || tipo === 'both') && !hs) { showModalError('mg-modal-error', 'Para guardar completá Intervalo en Horas'); return; }

  const btn = document.getElementById('btn-guardar-global');
  if (btn) { btn.textContent = 'Guardando...'; btn.style.pointerEvents = 'none'; }

  if (planEditandoId) {
    const { error } = await _db
      .from('master_service_plans')
      .update({ name: nombre, trigger_type: tipo, interval_km: km, interval_hours: hs, alert_before_km: alerta })
      .eq('id', planEditandoId);
    if (btn) { btn.textContent = 'Guardar plan'; btn.style.pointerEvents = 'auto'; }
    planEditandoId = null;
    if (error) { toast(`Error: ${error.message}`, 'error'); return; }
    toast('Plan actualizado', 'success');
    closeModal('modal-crear-plan-global');
    cargarTablaAdminPlanes();
    return;
  }

  // Armamos el payload
  const datos = {
    name: nombre,
    trigger_type: tipo,
    interval_km: km,
    interval_hours: hs,
    alert_before_km: alerta
  };

  // Llamamos a Supabase (La función que creamos en el paso anterior)
  const resultado = await crearPlanGlobal(datos);

  if (btn) { btn.textContent = 'Guardar plan'; btn.style.pointerEvents = 'auto'; }

  if (resultado.ok) {
    toast('Plan maestro agregado al catálogo exitosamente', 'success');
    closeModal('modal-crear-plan-global');
    cargarTablaAdminPlanes();
  } else {
    toast(`Error al guardar: ${resultado.errorMsg}`, 'error');
  }
}

// ── PAYMENT METHOD SELECTOR ───────────────────
function selectPayment(method) {
  document.querySelectorAll('.payment-opt').forEach(el => {
    el.style.borderColor = 'var(--border)';
    el.style.background  = 'var(--bg)';
  });
  const sel = document.getElementById('pay-' + method);
  sel.style.borderColor = 'var(--amber)';
  sel.style.background  = 'var(--amber-lo)';
  // show app selector only when method = app
  document.getElementById('app-selector').style.display = method === 'app' ? 'block' : 'none';
}

function selectApp(el, name) {
  document.querySelectorAll('.app-opt').forEach(o => {
    o.style.borderColor = 'var(--border)';
    o.style.background  = 'var(--bg)';
  });
  el.style.borderColor = 'var(--cyan)';
  el.style.background  = 'rgba(46,196,214,0.1)';
}

// ── TRIGGER TYPE SELECTOR ─────────────────────
function selectTrigger(type) {
  document.querySelectorAll('.trigger-opt').forEach(el => {
    el.style.borderColor = 'var(--border)';
    el.style.background  = 'var(--bg)';
  });
  const sel = document.getElementById('trig-' + type);
  sel.style.borderColor = 'var(--amber)';
  sel.style.background  = 'var(--amber-lo)';

  const kmInput    = document.getElementById('input-km');
  const hoursInput = document.getElementById('input-hours');
  if (type === 'km')    { kmInput.style.display='block'; hoursInput.style.display='none'; }
  if (type === 'hours') { kmInput.style.display='none';  hoursInput.style.display='block'; }
  if (type === 'both')  { kmInput.style.display='block'; hoursInput.style.display='block'; }
}

// ── REMITO WIZARD ──────────────────────────────────────────
let _remPasoActual = 1;
const REM_TOTAL_PASOS = 4;
const REM_TOTAL_PASOS_SIN_ASIGNACION = 5;
const _remWizardEsAdHoc = () => !!window.AuxiliosRemitoMobileV3?.isAdHocMode?.();
const _remWizardTotalPasos = () => _remWizardEsAdHoc() ? REM_TOTAL_PASOS_SIN_ASIGNACION : REM_TOTAL_PASOS;
const _remWizardPasoCliente = () => _remWizardEsAdHoc() ? 2 : 1;
const _remWizardPasoCargos = () => _remWizardEsAdHoc() ? 3 : 2;
const _remWizardPasoFirma = () => _remWizardTotalPasos();

function remWizardReset() {
  window.AuxiliosRemitoDelivery?.begin();
  _remPasoActual = window.AuxiliosRemitoMobileV3?.isSignedEditMode?.() ? 2 : 1;
  _remWizardActualizar();
  
  const ahora = new Date();
  const arStr = ahora.toLocaleString('sv', { timeZone: 'America/Argentina/Buenos_Aires' });
  const dt = document.getElementById('rem-fecha');
  if (dt) dt.value = arStr.replace(' ', 'T').slice(0, 16);
  
  const f = arStr.slice(0,10).replace(/-/g,'');
  const r = Math.floor(Math.random() * 9000) + 1000;
  const nro = document.getElementById('rem-nro');
  if (nro) nro.value = `REM-${f}-${r}`;
  if (nro) { delete nro.dataset.operationId; delete nro.dataset.operationContext; }
  
  if (typeof resetPagoForm === 'function') resetPagoForm();
  window.AuxiliosRemitoAddonsV2?.reset?.();
  window.AuxiliosRemitoMobileV3?.resetMapLocations?.();
  if (typeof limpiarFirma === 'function') limpiarFirma();
  
  fotosCount = 0;
  if (typeof updateFotoCounter === 'function') updateFotoCounter();
  
  document.querySelectorAll('.foto-slot').forEach(s => {
    s.classList.remove('loaded');
    s.style.borderColor = ''; s.style.background = '';
    const st = s.querySelector('.pu-text'); if (st) st.textContent = s.getAttribute('data-label') || 'Cargar Foto';
    const prev = s.querySelector('.img-preview'); if (prev) prev.remove();
    const inp = s.querySelector('input[type="file"]'); if (inp) inp.value = '';
  });

  // Limpieza general de inputs de texto
  ['rem-nro-prestadora','rem-patente','rem-marca-modelo','rem-km','rem-origen','rem-destino',
   'rem-cliente','rem-cuit','rem-telefono','imp-peaje','imp-excedente','rem-observaciones'
  ].forEach(id => { 
      const el = document.getElementById(id); 
      if (el) { el.value = ''; el.readOnly = false; el.style.opacity = ''; } 
  });
  const kmRemito = document.getElementById('rem-km');
  if (kmRemito && _remWizardEsAdHoc()) {
    kmRemito.readOnly = true;
    kmRemito.setAttribute('aria-readonly', 'true');
  }

  const tipo = document.getElementById('rem-tipo-servicio');
  if (tipo) tipo.value = '';

  const total = document.getElementById('imp-total'); 
  if (total) total.textContent = '$0';

  // Reseteo de Toggles del Paso 5 (Arrastre apagado, el resto encendido)
  document.querySelectorAll(`#rem-step-${_remWizardPasoFirma()} .acept-toggle`).forEach(row => {
    const t = row.querySelector('.toggle');
    const titulo = row.querySelector('.toggle-title')?.textContent.trim();
    if (t) {
      if (titulo === 'Conformidad de Arrastre') {
          t.classList.remove('on');
      } else {
          t.classList.add('on');
      }
    }
  });

  // Apagar Toggle de Firma de Chofer y resetear título
  const toggleChofer = document.querySelector(`#rem-step-${_remWizardPasoFirma()} .toggle-row[onclick*="toggleFirmaChofer"] .toggle`);
  if (toggleChofer) toggleChofer.classList.remove('on');
  const labelFirma = document.getElementById('label-firma-canvas');
  if (labelFirma) {
      labelFirma.textContent = '✍ Firma digital del socio';
      labelFirma.style.color = 'var(--text)';
  }

  // Ejecutar auditores visuales
  if (typeof auditarPagosActivos === 'function') auditarPagosActivos();
  if (typeof actualizarPagosCruzados === 'function') actualizarPagosCruzados();
  if (typeof actualizarProgresoFirmas === 'function') actualizarProgresoFirmas();

  // Limpieza de mensajes de error
  document.querySelectorAll('.rem-error-msg').forEach(e => e.classList.remove('visible'));
  document.querySelectorAll('.rem-field-error').forEach(e => e.classList.remove('rem-field-error'));
}

function _remWizardActualizar() {
  const signedEdit = !!window.AuxiliosRemitoMobileV3?.isSignedEditMode?.();
  const totalPasos = _remWizardTotalPasos();
  document.querySelectorAll('#remitos-nuevo .rem-step-panel').forEach(panel => panel.classList.toggle('active', panel.id === `rem-step-${_remPasoActual}`));
  
  const fill = document.getElementById('rem-progress-fill');
  if (fill) fill.style.width = signedEdit ? `${((_remPasoActual - 1) / 2) * 100}%` : `${(_remPasoActual / totalPasos) * 100}%`;
  
  const num = document.getElementById('rem-step-num');
  if (num) num.textContent = signedEdit ? (_remPasoActual - 1) : _remPasoActual;
  const counter = document.querySelector('.rem-wizard-counter');
  if (counter && signedEdit) counter.innerHTML = `<span id="rem-step-num">${_remPasoActual - 1}</span> de 2`;
  else if (counter) counter.innerHTML = `<span id="rem-step-num">${_remPasoActual}</span> de ${totalPasos}`;
  
  document.querySelectorAll('.rem-step-dot').forEach((d, i) => {
    d.classList.remove('active', 'done');
    d.style.display = i >= (signedEdit ? 2 : totalPasos) ? 'none' : '';
    const visibleStep = signedEdit ? _remPasoActual - 1 : _remPasoActual;
    if (i + 1 < visibleStep) d.classList.add('done');
    else if (i + 1 === visibleStep) d.classList.add('active');
  });
  
  const btnBack = document.getElementById('rem-btn-back');
  const btnNext = document.getElementById('rem-btn-next');
  if (btnBack) btnBack.style.display = signedEdit ? (_remPasoActual === 2 ? 'none' : '') : (_remPasoActual === 1 ? 'none' : '');
  
  // ── INYECCIÓN DEL BOTÓN PENDIENTE EN EL FOOTER ──
  const footer = document.querySelector('.rem-wizard-footer');
  let btnPendiente = document.getElementById('btn-pendiente-footer');
  
  // Si no existe el botón en el footer, lo creamos y lo metemos en el medio
  if (!btnPendiente && footer && btnNext) {
      btnPendiente = document.createElement('button');
      btnPendiente.id = 'btn-pendiente-footer';
      btnPendiente.className = 'btn btn-ghost';
      btnPendiente.innerHTML = '💾 Pendiente';
      btnPendiente.onclick = guardarRemitoPendiente;
      // Estilos para que quede alineado perfecto
      btnPendiente.style.flex = '1';
      btnPendiente.style.margin = '0 10px';
      btnPendiente.style.padding = '12px 0';
      btnPendiente.style.fontSize = '14px';
      footer.insertBefore(btnPendiente, btnNext);
  }
  
  if (btnNext) {
    if (signedEdit) {
      if (btnPendiente) btnPendiente.style.display = 'none';
      btnNext.textContent = _remPasoActual === 3 ? 'Guardar cambios' : 'Siguiente →';
      btnNext.onclick = _remPasoActual === 3 ? () => window.guardarEdicionRemitoFirmado?.() : () => remWizardIr(1);
    } else
    if (_remPasoActual === totalPasos) {
      // ESTAMOS EN EL PASO FINAL (FIRMA)
      btnNext.textContent = '✅ Finalizar';
      if (btnPendiente) btnPendiente.style.display = 'none';
      btnNext.onclick = () => {
          if (typeof validarPaso5Final === 'function' && validarPaso5Final()) {
              finalizarRemito();
          }
      };
    } else if (_remPasoActual === 1) {
      // PASO 1 — mostrar "Guardar y seguir después"
      btnNext.textContent = 'Siguiente →';
      if (btnPendiente) { btnPendiente.style.display = 'block'; btnPendiente.innerHTML = '💾 Guardar y seguir después'; }
      btnNext.onclick = () => remWizardIr(1);
    } else {
      // PASOS 2 al 4
      btnNext.textContent = 'Siguiente →';
      if (btnPendiente) btnPendiente.style.display = 'none';
      btnNext.onclick = () => remWizardIr(1);
    }
  }
  
  document.querySelector('.content')?.scrollTo(0, 0);
}

window.remWizardActualizarFlujo = _remWizardActualizar;

function remWizardIr(delta) {
  if (delta > 0 && !_remWizardValidar(_remPasoActual)) return;
  const signedEdit = !!window.AuxiliosRemitoMobileV3?.isSignedEditMode?.();
  const totalPasos = _remWizardTotalPasos();
  _remPasoActual = signedEdit ? Math.max(2, Math.min(3, _remPasoActual + delta)) : Math.max(1, Math.min(totalPasos, _remPasoActual + delta));
  _remWizardActualizar();
  if (_remPasoActual === totalPasos && typeof initCanvas === 'function') {
    setTimeout(() => initCanvas('sig-canvas'), 80);
  }
}

function _remWizardValidar(paso) {
  let ok = true;
  const marcar = (inputId, errorId) => {
    const inp = document.getElementById(inputId);
    const err = document.getElementById(errorId);
    const vacio = !inp || !String(inp.value).trim();
    if (inp) inp.classList.toggle('rem-field-error', vacio);
    if (err) err.classList.toggle('visible', vacio);
    if (vacio) ok = false;
  };
  
  if (_remWizardEsAdHoc() && paso === 1) {
    if (window.AuxiliosCobroParticular?.validateIntake?.() === false) ok = false;
    marcar('rem-patente', 'err-patente');
    marcar('rem-origen', 'err-origen');
    marcar('rem-destino', 'err-destino');
    if (window.AuxiliosRemitoMobileV3&&!window.AuxiliosRemitoMobileV3.validateMapLocations()) ok=false;
  }
  if (paso === _remWizardPasoCliente()) {
    marcar('rem-cliente', 'err-cliente');
    if (window.AuxiliosRemitoMobileV3&&!window.AuxiliosRemitoMobileV3.validateCustomerFields()) ok=false;
  }
  if (paso === _remWizardPasoCargos()) {
    if (window.AuxiliosRemitoAddonsV2) {
      return window.AuxiliosRemitoAddonsV2.validate().ok;
    }
    const errorEl = document.getElementById('rem-pago-error');

    // ── NOTA 1: HELPER PARA ERRORES ──
    // Función auxiliar. Muestra el texto rojo en pantalla y marca "ok = false" 
    // para bloquear automáticamente el avance al Paso 4.
    const showError = (msg) => {
      if (errorEl) {
        errorEl.textContent = msg;
        errorEl.classList.add('visible');
      }
      ok = false;
    };

    // ── NOTA 2: LIMPIEZA INICIAL ──
    // Siempre que validamos, apagamos el error viejo para no confundir.
    if (errorEl) errorEl.classList.remove('visible');

    // ── NOTA 3: PARSEO DE MONEDA ARS (EL FIX CRÍTICO) ──
    // Toma "$ 1.250,50" -> Quita el punto -> Cambia coma por punto -> Parsea a 1250.50
    const totalStr = document.getElementById('imp-total')?.textContent || '$0';
    const totalVal = parseFloat(totalStr.replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')) || 0;

    // ── NOTA 4: IGNORAR SI ES $0 ──
    // Si el servicio no tiene cargos extra, salteamos toda la validación de pagos.
    if (totalVal > 0) {

      // ── NOTA 5: CAPTURA DE DATOS DE LA UI ──
      // Buscamos qué botones tienen el borde ámbar (están seleccionados)
      const p1El = document.querySelector('#rem-pago-opts [style*="var(--amber)"]');
      const p2El = document.querySelector('#rem-pago-opts2 [style*="var(--amber)"]');
      const p1 = p1El?.querySelector('div:last-child')?.textContent?.trim();
      const p2 = p2El?.querySelector('div:last-child')?.textContent?.trim();

      // Verificamos si el switch de "Pago Mixto" está abierto en pantalla
      const contenedor2 = document.getElementById('pago2-container');
      const pagoMixtoActivo = contenedor2 && window.getComputedStyle(contenedor2).display !== 'none';

      // Capturamos lo que el chofer escribió en los inputs numéricos
      const m1Str = document.getElementById('pago1-monto')?.value || '0';
      const m2Str = document.getElementById('pago2-monto')?.value || '0';
      const m1 = parseFloat(m1Str.replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')) || 0;
      const m2 = parseFloat(m2Str.replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '')) || 0;

      // ── NOTA 6: BARRERAS DE VALIDACIÓN (REGLAS DE NEGOCIO ESTRICTAS) ──

      if (!p1) {
        // REGLA A: Sí o sí tiene que elegir un Medio 1 si hay plata a cobrar.
        showError('Seleccioná un medio de pago principal.');
      } 
      else if (m1 <= 0) {
        // REGLA B: El monto 1 no puede ser cero ni negativo.
        showError('El monto del primer medio de pago debe ser mayor a $0.');
      } 
      else if (pagoMixtoActivo) {
        // --- SI EL PAGO MIXTO ESTÁ ACTIVADO ---
        if (!p2) {
          // REGLA C.1: Exige que elija con qué va a pagar la segunda parte.
          showError('Seleccioná el segundo medio de pago (Medio 2).');
        } 
        else if (p1 === p2) {
          // REGLA C.2: Bloquea medios idénticos (ej: Efectivo y Efectivo).
          showError('Los medios de pago no pueden ser iguales. Elegí uno distinto.');
        } 
        else if (m1 >= totalVal) {
          // REGLA C.3: El Medio 1 no puede ser el 100% de la plata si eligió dividir el pago.
          showError(`En un pago mixto, el Monto 1 no puede cubrir el total ($${totalVal.toLocaleString('es-AR')}).`);
        } 
        else {
          // REGLA C.4: La suma matemática (M1 + M2) debe ser idéntica al Total. 
          // (Usamos tolerancia de 0.01 por posibles redondeos de centavos en JS).
          const diff = Math.abs((m1 + m2) - totalVal);
          if (diff > 0.01) {
            showError(`La suma ingresada ($${(m1+m2).toLocaleString('es-AR')}) no coincide con el total ($${totalVal.toLocaleString('es-AR')}).`);
          }
        }
      } 
      else {
        // --- SI ES PAGO ÚNICO (MIXTO APAGADO) ---
        // REGLA D: El monto 1 debe cubrir el 100% del total. Ni un centavo más, ni uno menos.
        const diff = Math.abs(m1 - totalVal);
        if (diff > 0.01) {
          showError(`El Monto 1 ($${m1.toLocaleString('es-AR')}) debe ser exactamente igual al Total ($${totalVal.toLocaleString('es-AR')}).`);
        }
      }
    }
  }
  return ok;
}

// ── LÓGICA DE CONFIRMACIONES DINÁMICAS (PASO 5) ──────────────

function toggleAcept(elemento) {
    const toggleBtn = elemento.querySelector('.toggle');
    if (toggleBtn) {
        // 1. Cambia el estado visual (prende/apaga)
        toggleBtn.classList.toggle('on');
        
        // 2. Ejecuta SOLO nuestra nueva función matemática (si existe)
        if (typeof actualizarProgresoFirmas === 'function') {
            actualizarProgresoFirmas();
        }
    }
}

// ── 1. TOGGLE DE FIRMA DEL CHOFER ──
function toggleFirmaChofer(elemento) {
    const btn = elemento.querySelector('.toggle');
    btn.classList.toggle('on');
    
    const labelFirma = document.getElementById('label-firma-canvas'); // Asegurate de ponerle este ID al <label> de tu firma
    
    if (btn.classList.contains('on')) {
        labelFirma.textContent = '✍ Firma del Chofer (En representación)';
        labelFirma.style.color = 'var(--green)';
    } else {
        labelFirma.textContent = '✍ Firma digital del socio';
        labelFirma.style.color = 'var(--text)';
    }
}

// ── 2. MATEMÁTICA ESTRICTA DE LA BARRA DE PROGRESO ──
function actualizarProgresoFirmas() {
    const panel = document.getElementById(`rem-step-${_remWizardPasoFirma()}`);
    if (!panel) return;

    let esperados = 0;
    let activos = 0;

    const toggles = panel.querySelectorAll('.acept-toggle');
    
    toggles.forEach(row => {
        const tituloElement = row.querySelector('.toggle-title');
        if (!tituloElement) return;
        
        const titulo = tituloElement.textContent.trim();
        const isOn = row.querySelector('.toggle').classList.contains('on');

        if (titulo === 'Conformidad de Arrastre') {
            // El arrastre suma al total SOLO si está prendido
            if (isOn) {
                esperados++;
                activos++;
            }
        } else {
            // Servicio, Cargos y Daños siempre son obligatorios
            esperados++;
            if (isOn) activos++;
        }
    });

    const txtProgreso = document.getElementById('acept-progress');
    const barra = document.getElementById('acept-bar');
    const txtStatus = document.getElementById('acept-status');

    if (txtProgreso) txtProgreso.textContent = `${activos} / ${esperados}`;

    if (barra) {
        // Evitamos división por cero por las dudas
        const porcentaje = esperados === 0 ? 100 : (activos / esperados) * 100;
        barra.style.width = `${porcentaje}%`;

        if (activos === esperados && esperados > 0) {
            barra.style.background = 'var(--green)';
            if (txtStatus) { txtStatus.textContent = '✓ Completo'; txtStatus.style.color = 'var(--green)'; }
        } else {
            barra.style.background = 'var(--red)';
            if (txtStatus) { txtStatus.textContent = 'Faltan confirmaciones'; txtStatus.style.color = 'var(--red)'; }
        }
    }
}

function cerrarModalFirmaFalta() {
  closeModal('modal-firma-falta');
  const canvasWizard = document.getElementById('sig-canvas');
  const canvasFirma  = document.getElementById('sig-canvas-firma');
  const target = (canvasWizard && canvasWizard.offsetParent !== null) ? canvasWizard
               : (canvasFirma && canvasFirma.offsetParent !== null) ? canvasFirma
               : null;
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

// ── 3. GUARD CLAUSE (VALIDACIÓN ANTES DE GUARDAR) ──
// Esta función se ejecuta cuando el chofer toca "Finalizar y Guardar"
function validarPaso5Final() {
    // 1. Verificamos las confirmaciones obligatorias (excluye Arrastre por ser opcional)
    const obligatorios = document.querySelectorAll(`#rem-step-${_remWizardPasoFirma()} .acept-toggle:not(#row-arrastre) .toggle`);
    let todasConfirmadas = true;
    obligatorios.forEach(t => {
        if (!t.classList.contains('on')) todasConfirmadas = false;
    });

    if (!todasConfirmadas) {
        const titulo = document.getElementById('modal-validacion-titulo');
        const msgEl  = document.getElementById('modal-validacion-msg');
        if (titulo) titulo.textContent = '⚠ Faltan confirmaciones';
        if (msgEl)  msgEl.textContent  = 'Marcá todas las confirmaciones obligatorias antes de finalizar el servicio.';
        openModal('modal-validacion');
        return false;
    }

    // 2. Verificamos la firma usando hasSig (más confiable que comparar pixel-data)
    if (!hasSig) {
        const canvas = document.getElementById('sig-canvas');
        if (canvas) {
            canvas.style.border = '2px dashed var(--red)';
            canvas.style.background = 'rgba(226,80,74,0.06)';
        }
        openModal('modal-firma-falta');
        return false;
    }

    return true;
}

// ── CLÁUSULA DE GUARDIA (BLINDAJE DE GUARDADO) ──────────────

function calcPagoAuto() {
  const totalStr = document.getElementById('imp-total')?.textContent || '$0';
  const total = parseFloat(totalStr.replace(/[^0-9.,]/g,'').replace(',','.')) || 0;
  const monto1 = parseFloat(document.getElementById('pago1-monto')?.value) || 0;
  const monto2El = document.getElementById('pago2-monto');
  const contenedor2 = document.getElementById('pago2-container');
  if (monto2El && contenedor2?.style.display !== 'none') {
    const resto = Math.max(0, total - monto1);
    monto2El.value = resto > 0 ? resto.toFixed(2) : '';
  }
}

function abrirNuevoRemito() {
  const esChofer = PERFIL_USUARIO?.roles?.name === 'chofer';
  const jActiva  = _jornadasAbiertasCache?.[0] || _jornadaActivaLocal;
  if (esChofer && !jActiva) {
    openModal('modal-sin-jornada');
    return;
  }
  showRemitosView('nuevo');
}

function actualizarEstadoBtnNuevoRemito() {
  const esChofer = PERFIL_USUARIO?.roles?.name === 'chofer';
  const jActiva  = _jornadasAbiertasCache?.[0] || _jornadaActivaLocal;
  const deshabilitar = esChofer && !jActiva;
  ['btn-nuevo-remito-desktop','btn-nuevo-remito-fab'].forEach(id => {
    const b = document.getElementById(id);
    if (!b) return;
    if (deshabilitar) {
      b.style.opacity = '0.45';
      b.style.cursor = 'not-allowed';
      b.title = 'Requiere una jornada activa';
    } else {
      b.style.opacity = '';
      b.style.cursor = '';
      b.title = '';
    }
  });
}

// ── REMITOS SUB-VISTAS ────────────────────────
function showRemitosView(view, param) {
  // Destrucción incondicional de superposiciones antes de cambiar de vista
document.querySelectorAll('.modal-backdrop').forEach(m => m.style.display = 'none');
 // Scroll al inicio de la pantalla para evitar que el usuario quede atrapado en un scroll profundo al cambiar de vista
  window.scrollTo(0, 0);
  document.querySelector('.content')?.scrollTo(0, 0);

  // 1. Barrido de pantallas brutal y limpio
  ['lista', 'nuevo', 'detalle', 'firma'].forEach(v => {
    const el = document.getElementById('remitos-' + v);
    if (el) {
      el.style.display = 'none';
      el.classList.remove('active');
    }
  });

  // 2. Aniquilación de modales fantasma
  document.querySelectorAll('.modal.open, .modal-backdrop.open, .modal-backdrop').forEach(m => {
    m.classList.remove('open');
    m.style.display = ''; // ESTRICTAMENTE VACÍO para devolver el control al CSS
  });
  document.body.style.overflow = ''; // Libera el bloqueo de scroll

  const vistaDestino = document.getElementById('remitos-' + view);
  if (!vistaDestino) return console.error(`❌ No existe la vista: remitos-${view}`);
  
  // 2. Encender solo la vista destino
  vistaDestino.style.display = 'block';
  vistaDestino.classList.add('active'); // Mantiene el estado consistente

  // 2. Lógica para NUEVO REMITO
if (view === 'nuevo') {
  const esChofer = PERFIL_USUARIO?.roles?.name === 'chofer';
  const jActiva  = _jornadasAbiertasCache?.[0] || _jornadaActivaLocal;
  if (esChofer && !jActiva) {
    vistaDestino.style.display = 'none';
    vistaDestino.classList.remove('active');
    const lista = document.getElementById('remitos-lista');
    if (lista) { lista.style.display = 'block'; lista.classList.add('active'); }
    openModal('modal-sin-jornada');
    return;
  }
  remWizardReset();
}
  // 3. Lógica para FIRMA
 if (view === 'firma') {
  setTimeout(() => {
    // Resetear estado cliente presente
    clientePresente = true;
    if (typeof setClientePresente === 'function') setClientePresente(true);

    initCanvas('sig-canvas-firma');

    let d = null;
    if (param && typeof param === 'object' && param.getAttribute) {
      try { d = JSON.parse(param.getAttribute('data-rem')); } catch(e) {}
    } else if (param && typeof param === 'string') {
      const rows = document.querySelectorAll('#tbody-remitos tr');
      for (const r of rows) {
        try {
          const rd = JSON.parse(r.getAttribute('data-rem') || '{}');
          if (rd.nro === param) { d = rd; break; }
        } catch(e) {}
      }
    }

    if (d) {
      if (d.operatorServiceId) {
        sessionStorage.removeItem('auxilios_driver_ad_hoc_mode');
        sessionStorage.setItem('auxilios_phase3_service_id', d.operatorServiceId);
      } else if (d.driverIntakeId || d.documentSource === 'driver_ad_hoc') {
        sessionStorage.removeItem('auxilios_phase3_service_id');
        sessionStorage.setItem('auxilios_driver_ad_hoc_mode', '1');
      }
      const setT = (id, val) => { const el = document.getElementById(id); if(el) el.textContent = val || '—'; };
      const setV = (id, val) => { const el = document.getElementById(id); if(el) el.value = val || ''; };

      setT('firma-nro',     d.nro);
      setT('firma-fecha',   d.fecha);
      setT('firma-nro-srv', d.nroSrv);

      setV('firma-edit-patente',   d.patente);
      setV('firma-edit-marca',     d.marca);
      setV('firma-edit-cliente',   d.cliente);
      setV('firma-edit-origen',    d.origen);
      setV('firma-edit-destino',   d.destino);
      setV('firma-edit-km',        d.km);
      resetFirmaPagoForm();
      setV('firma-edit-peaje',     d.peaje);
      setV('firma-edit-excedente', d.excedente);
      setV('firma-edit-otros',     d.otros);
      calcularTotalFirma();

      setT('firma-origen',  d.origen);
      setT('firma-destino', d.destino);
      setT('firma-km',      (d.km || '—') + ' km');
      setT('firma-patente', d.patente);
      setT('firma-marca',   d.marca || '—');
    }

    const arrastreTrigger = document.getElementById('firma-arrastre-trigger');
    const arrastreRow     = document.getElementById('firma-arrastre-row');
    if (arrastreTrigger) arrastreTrigger.style.display = 'block';
    if (arrastreRow)     arrastreRow.style.display     = 'none';

    document.querySelectorAll('#remitos-firma .toggle-row .toggle')
      .forEach(t => t.classList.add('on'));

  }, 80);
}
} // cierra showRemitosView


function verRemito(nro) {
  showRemitosView('detalle', nro);
}

// ── FIRMA CANVAS ──────────────────────────────
let activeCanvas = null, activeCtx = null, drawing = false, hasSig = false;
// Map nro → signature dataURL (persistido en localStorage)
const sigDataStore = {};
(function _restoreSigs() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sig_')) sigDataStore[k.slice(4)] = localStorage.getItem(k);
    }
  } catch(_) {}
})();
function _saveSig(nro, dataURL) {
  sigDataStore[nro] = dataURL;
  try { localStorage.setItem('sig_' + nro, dataURL); } catch(_) {}
}
// Elemento activo en modal de detalles (para PDF)
let _currentRemitoEl = null;

function initCanvas(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  
  activeCanvas = canvas;
  
  // 1. Forzar dimensiones basadas en el CSS real AHORA, sin timeouts.
  const rect = canvas.getBoundingClientRect();
  canvas.width  = rect.width  > 0 ? rect.width  : (canvas.parentElement.offsetWidth || 300);
  canvas.height = rect.height > 0 ? rect.height : 220;
  
  // 2. Crear el contexto DESPUÉS de redimensionar (vital)
  activeCtx = canvas.getContext('2d');
  activeCtx.strokeStyle = '#f5a623'; // Lápiz naranja
  activeCtx.lineWidth   = 2.5;
  activeCtx.lineCap     = 'round';
  activeCtx.lineJoin    = 'round';

  // 3. Resetear estados
  hasSig = false;
  updateSigStatus(canvasId, false);

  // 4. Pointer Events + captura mantienen el trazo aunque el dedo se mueva
  // momentáneamente fuera del canvas. Cada handler conserva su propio contexto.
  if (typeof canvas.__auxiliosSignatureCleanup === 'function') canvas.__auxiliosSignatureCleanup();
  const ctx = activeCtx;
  const listeners = [];
  const on = (type, handler, options) => {
    canvas.addEventListener(type, handler, options);
    listeners.push([type, handler, options]);
  };
  const begin = e => {
    if (e.cancelable) e.preventDefault();
    if (e.pointerId != null && canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
    startDraw(e, canvas, ctx);
  };
  const move = e => {
    if (e.cancelable) e.preventDefault();
    draw(e, canvas, ctx);
  };
  const end = e => {
    if (e?.cancelable) e.preventDefault();
    if (e?.pointerId != null && canvas.hasPointerCapture?.(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    stopDraw(canvasId);
  };
  if (window.PointerEvent) {
    on('pointerdown', begin);
    on('pointermove', move);
    on('pointerup', end);
    on('pointercancel', end);
  } else {
    on('mousedown', begin);
    on('mousemove', move);
    on('mouseup', end);
    on('mouseleave', end);
    on('touchstart', e => begin(e.touches[0]), { passive: false });
    on('touchmove', e => move(e.touches[0]), { passive: false });
    on('touchend', end, { passive: false });
    on('touchcancel', end, { passive: false });
  }
  canvas.__auxiliosSignatureCleanup = () => {
    listeners.forEach(([type, handler, options]) => canvas.removeEventListener(type, handler, options));
  };
}

function getPos(e, canvas) {
  const r = canvas.getBoundingClientRect();
  const scaleX = canvas.width  / r.width;
  const scaleY = canvas.height / r.height;
  return {
    x: (e.clientX - r.left) * scaleX,
    y: (e.clientY - r.top)  * scaleY
  };
}

function startDraw(e, canvas, ctx = canvas.getContext('2d')) {
  drawing = true;
  const p = getPos(e, canvas);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  // hide placeholder
  const ph = document.getElementById('sig-placeholder');
  if (ph) ph.style.display = 'none';
  canvas.style.border = '2px dashed var(--amber)';
  canvas.style.background = 'rgba(245,166,35,0.04)';
}

function draw(e, canvas, ctx = canvas.getContext('2d')) {
  if (!drawing) return;
  const p = getPos(e, canvas);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

function stopDraw(canvasId) {
  if (!drawing) return;
  drawing = false;
  hasSig  = true;
  updateSigStatus(canvasId, true);
  const dot = document.getElementById('sig-status-dot');
const txt = document.getElementById('sig-status-txt');
if (dot && txt) {
    dot.style.background = 'var(--green)';
    txt.textContent = '✓ Firma registrada';
    txt.style.color = 'var(--green)';
}
}

function updateSigStatus(canvasId, signed) {
  if (canvasId === 'sig-canvas') {
    const dot = document.getElementById('sig-status-dot');
    const txt = document.getElementById('sig-status-txt');
    if (dot) dot.style.background = signed ? 'var(--green)' : 'var(--muted)';
    if (txt) txt.style.color      = signed ? 'var(--green)' : 'var(--muted)';
    if (txt) txt.textContent      = signed ? '✓ Firma registrada' : 'Sin firma';
  }
  if (canvasId === 'sig-canvas-firma') {
    const el = document.getElementById('sig-status-firma');
    if (el) { el.textContent = signed ? '✅ Firma registrada' : '⬜ Sin firma'; el.style.color = signed ? 'var(--green)' : 'var(--muted)'; }
  }
}

function limpiarFirma() {
  if (!activeCtx || !activeCanvas) return;
  activeCtx.clearRect(0, 0, activeCanvas.width, activeCanvas.height);
  activeCanvas.style.border     = '2px dashed var(--border2)';
  activeCanvas.style.background = 'var(--bg)';
  const ph = document.getElementById('sig-placeholder');
  if (ph) ph.style.display = 'flex';
  hasSig = false;
  updateSigStatus('sig-canvas', false);
}

function limpiarFirmaModal() {
  const canvas = document.getElementById('sig-canvas-firma');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  canvas.style.border     = '2px dashed var(--border2)';
  canvas.style.background = 'var(--bg)';
  hasSig = false;
  updateSigStatus('sig-canvas-firma', false);
}

function drawDemoSignature() {
  const canvas = document.getElementById('sig-display');
  if (!canvas) return;
  canvas.width  = canvas.offsetWidth || 400;
  canvas.height = canvas.offsetHeight || 90;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#27c47a';
  ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // draw a demo cursive signature stroke
  const pts = [[30,55],[45,35],[60,50],[75,30],[90,52],[110,28],[130,55],[145,40],[160,52],
               [180,34],[200,55],[215,45],[230,55],[250,38],[265,55],[275,48],[285,55]];
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
}

// ── FINALIZAR BTN LOGIC ───────────────────────
let arrastreRequerido = false;
let _finalizacionRemitoEnCurso = false;

// Mismo aviso que al crear un servicio: tilde verde, sin botones.
function _mostrarConfirmacionRemitoCreado() {
  operationFeedback('Remito finalizado correctamente', 'Se creó y quedó guardado.', 'success', 2400);
  return new Promise(resolve => setTimeout(resolve, 1700));
}

async function finalizarRemito() {
  if (_finalizacionRemitoEnCurso) {
    toast('El remito ya se está guardando. Esperá un momento.', 'info');
    return false;
  }
  const btn = document.getElementById('rem-btn-next');
  const originalText = btn?.textContent || '✅ Finalizar';
  _finalizacionRemitoEnCurso = true;
  window.AuxiliosRemitoDelivery?.begin();
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Guardando…';
  }
  try {
    return await _finalizarRemitoInner();
  } catch (e) {
    console.error('Error en finalizarRemito:', e);
    toast('Error al finalizar: ' + (e?.message || e), 'error');
    window.AuxiliosRemitoDelivery?.failed();
    return false;
  } finally {
    _finalizacionRemitoEnCurso = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = _remPasoActual === _remWizardTotalPasos() ? '✅ Finalizar' : originalText;
    }
  }
}

function remWizardAbrirEdicionFirmada() {
  _remPasoActual = 2;
  _remWizardActualizar();
}

async function _finalizarRemitoInner() {
  // ── Leer datos del formulario ─────────────────────────
  const _fecha = new Date().toISOString().slice(0,10).replace(/-/g,'');
  const _rand  = Math.floor(Math.random() * 9000) + 1000;
  const nro       = document.getElementById('rem-nro')?.value || `REM-${_fecha}-${_rand}`;
  const nroInput = document.getElementById('rem-nro');
  if (nroInput) nroInput.value = nro; // Reintentos usan el mismo remito.
  const servicioAsignado = typeof window.obtenerServicioAsignadoRemito === 'function'
    ? window.obtenerServicioAsignadoRemito()
    : null;
  const tipo      = String(servicioAsignado?.concept_name || '').trim() || (_remWizardEsAdHoc() ? 'A definir por Operaciones' : 'Servicio');
  let patente     = document.getElementById('rem-patente')?.value?.trim() || servicioAsignado?.vehicle_plate || '';
  const km        = document.getElementById('rem-km')?.value || '0';
  let origen      = document.getElementById('rem-origen')?.value?.trim() || servicioAsignado?.origin || '';
  let destino     = document.getElementById('rem-destino')?.value?.trim() || servicioAsignado?.destination || '';
  const cliente   = document.getElementById('rem-cliente')?.value?.trim() || '';
  const cuit      = document.getElementById('rem-cuit')?.value?.trim() || '';
  const telefono  = document.getElementById('rem-telefono')?.value?.trim() || '';
  const pago      = document.getElementById('rem-pago-selected')?.value || remPago1 || '—';
  const nroSrv    = document.getElementById('rem-nro-prestadora')?.value || '';

  // ── Validaciones ──────────────────────────────────────
  const mostrarValidacion = (titulo, msg) => {
    const tEl = document.getElementById('modal-validacion-titulo');
    const mEl = document.getElementById('modal-validacion-msg');
    if (tEl) tEl.textContent = titulo;
    if (mEl) mEl.textContent = msg;
    openModal('modal-validacion');
  };

  if (!patente) { window.AuxiliosRemitoMobileV3?.syncPlateField?.(); mostrarValidacion('⚠ Falta la patente', 'Ingresá la patente del vehículo en el paso 1 antes de finalizar.'); remWizardIr(1 - _remPasoActual); return; }
  if (!origen)  { mostrarValidacion('⚠ Falta el origen', 'Ingresá el origen del servicio en el paso 1 antes de finalizar.');  remWizardIr(1 - _remPasoActual); return; }
  if (!destino) { mostrarValidacion('⚠ Falta el destino', 'Ingresá el destino del servicio en el paso 1 antes de finalizar.'); remWizardIr(1 - _remPasoActual); return; }
  [
    ['rem-patente',patente],
    ['rem-origen',origen],
    ['rem-destino',destino],
  ].forEach(([id,value])=>{
    const el=document.getElementById(id);
    if(el&&!el.value&&value)el.value=value;
  });
  if (cuit && !/^\d{7,11}$/.test(cuit)) {
    mostrarValidacion('⚠ DNI/CUIT inválido', `El DNI/CUIT debe contener únicamente entre 7 y 11 dígitos. Corregilo en el paso ${_remWizardPasoCliente()}.`);
    remWizardIr(_remWizardPasoCliente() - _remPasoActual);
    const cuitInp = document.getElementById('rem-cuit');
    if (cuitInp) cuitInp.classList.add('rem-field-error');
    return;
  }
  if (window.AuxiliosRemitoMobileV3&&!window.AuxiliosRemitoMobileV3.validateCustomerFields()) {
    mostrarValidacion('⚠ Faltan datos del cliente', 'Completá los campos obligatorios configurados para la empresa.');
    remWizardIr(_remWizardPasoCliente() - _remPasoActual);
    return;
  }
  const requiredConfirmations=[...document.querySelectorAll(`#rem-step-${_remWizardPasoFirma()} .acept-toggle`)]
    .filter(row=>row.id!=='row-arrastre'&&row.offsetParent!==null);
  if(requiredConfirmations.some(row=>!row.querySelector('.toggle')?.classList.contains('on'))){mostrarValidacion('⚠ Faltan conformidades','Marcá las conformidades obligatorias antes de finalizar.');return false}
  if(!hasSig){mostrarValidacion('⚠ Falta la firma','Solicitá la firma del socio o activá “Socio Ausente” y firmá como chofer.');document.getElementById('sig-canvas')?.classList.add('rem-field-error');return false}
  const addonValidation = window.AuxiliosRemitoAddonsV2?.validate?.();
  if (addonValidation && !addonValidation.ok) {
    mostrarValidacion('⚠ Revisá peajes y excedentes', addonValidation.errors[0] || `Hay datos incompletos en el paso ${_remWizardPasoCargos()}.`);
    remWizardIr(_remWizardPasoCargos() - _remPasoActual);
    return;
  }
  const totalStr = document.getElementById('imp-total')?.textContent || '$0';
  const totalVal = parseFloat(totalStr.replace(/[^0-9.,]/g,'').replace(',','.')) || 0;
  if (!window.AuxiliosRemitoAddonsV2 && totalVal > 0 && (!pago || pago === '—')) {
    mostrarValidacion('⚠ Falta medio de pago', `Hay un importe total mayor a cero pero no seleccionaste un medio de pago. Elegilo en el paso ${_remWizardPasoCargos()}.`);
    remWizardIr(_remWizardPasoCargos() - _remPasoActual);
    return;
  }

  // Capturamos la firma antes de persistir para no perder el canvas. Se pasa
  // explícitamente al guardado para no depender del estado visual del paso.
  const sigCanvas = document.getElementById('sig-canvas');
  let firmaDataURL = null;
  if (sigCanvas && hasSig) {
    firmaDataURL = sigCanvas.toDataURL('image/png');
    _saveSig(nro, firmaDataURL);
  }

  const remitoAddons = window.AuxiliosRemitoAddonsV2?.collect?.() || null;
  if (_remWizardEsAdHoc() && window.AuxiliosCobroParticular?.validateIntake?.() === false) {
    remWizardIr(1 - _remPasoActual);
    return false;
  }
  const mapLocations = window.AuxiliosRemitoMobileV3?.getMapLocations?.() || null;
  if (_remWizardEsAdHoc() && !mapLocations) {
    mostrarValidacion('⚠ Revisá origen y destino', 'Seleccioná ambas direcciones desde las sugerencias de Google Maps.');
    remWizardIr(1 - _remPasoActual);
    window.AuxiliosRemitoMobileV3?.validateMapLocations?.();
    return false;
  }

  // Recolectar confirmaciones
  const confirmaciones = [];
  document.querySelectorAll('#remitos-nuevo .acept-toggle .toggle.on').forEach(el => {
    const row = el.closest('.toggle-row');
    if (row?.querySelector('.toggle-title')) {
      confirmaciones.push(row.querySelector('.toggle-title').textContent.trim());
    }
  });

  // Guardar en Supabase antes de modificar la interfaz local. La vista se
  // refresca desde la fuente canónica solamente cuando el RPC confirma el guardado.
  // 1. Mini-función para arreglar el bug de los miles (ej: "9.100" -> 9100)
  const parsearImporte = (val) => {
    if (!val) return 0;
    let limpio = String(val).trim().replace(/[^0-9,.-]/g, '');
    if (limpio.includes(',')) limpio = limpio.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) limpio = limpio.replace(/\./g, '');
    return parseFloat(limpio) || 0;
  };

  // 2. Recalculamos los valores numéricos de forma segura
  const peajeLimpio     = parsearImporte(document.getElementById('imp-peaje')?.value);
  const excedenteLimpio = parsearImporte(document.getElementById('imp-excedente')?.value);
  const otrosLimpio     = parsearImporte(document.getElementById('imp-otros')?.value);

  // Registro silencioso: si la jornada se abrió offline el log_id es TMP-*.
  // Intentamos resolverlo al id real; si sigue provisorio NO lo mandamos
  // (un TMP-* rompería el insert — el remito queda sin vínculo a la jornada).
  let _logIdRemito = _jornadasAbiertasCache?.[0]?.log_id || _jornadaActivaLocal?.log_id || null;
  _logIdRemito = await _resolverLogIdLocal(_logIdRemito);
  if (_logIdEsTemporal(_logIdRemito) && navigator.onLine) {
    // Online con TMP sin remapear: mejor sin vínculo que romper el insert.
    // Offline el TMP viaja al outbox y se remapea al sincronizar.
    console.warn('[offline] Remito guardado sin log_id: la jornada offline aún no sincronizó');
    _logIdRemito = null;
  }

  const ok = await guardarRemitoCompleto({
    nro,
    firmaDataURL,
    driver_id: USUARIO_ACTUAL.id, // 🛠 INYECCIÓN DE SEGURIDAD
    log_id:  _logIdRemito, // 🛠 REGISTRO SILENCIOSO
    nroSrv,
    patente,
    marca:   document.getElementById('rem-marca-modelo')?.value || '',
    cliente,
    cuit,
    telefono: telefono || null,
    tipo,
    origen,
    destino,
    km,
    peaje:     String(peajeLimpio),
    excedente: String(excedenteLimpio),
    otros:     String(otrosLimpio),
    pago,
    pago1Monto: (() => {
      const explicit = parsearImporte(document.getElementById('pago1-monto')?.value);
      if (explicit > 0) return explicit;
      const base  = parsearImporte(document.getElementById('imp-base')?.value);
      const total = base + peajeLimpio + excedenteLimpio + otrosLimpio;
      return total > 0 ? total : null;
    })(),
    pago2Monto: parsearImporte(document.getElementById('pago2-monto')?.value) || null,
    observaciones: document.getElementById('rem-observaciones')?.value?.trim() || null,
    confirmaciones,
    remitoAddons,
    ...(mapLocations||{}),
  });

  if (!ok) { window.AuxiliosRemitoDelivery?.failed(); return false; }
  await _mostrarConfirmacionRemitoCreado();
  resetPagoForm();
  return true;
}

// ── CÁLCULO DE TOTAL ──────────────────────────
function calcularTotal() {
  const base = parseFloat(document.getElementById('imp-base')?.value)      || 0;
  const peaj = parseFloat(document.getElementById('imp-peaje')?.value)     || 0;
  const exc  = parseFloat(document.getElementById('imp-excedente')?.value) || 0;
  const otro = parseFloat(document.getElementById('imp-otros')?.value)     || 0;
  const total = base + peaj + exc + otro;
  const el = document.getElementById('imp-total');
  if (el) el.textContent = '$' + total.toLocaleString('es-AR');
  // Auto-llenar monto 1 con el total si no hay pago mixto activo
  const m1El = document.getElementById('pago1-monto');
  if (m1El && !pagoMixtoActivo) {
    m1El.value = total > 0 ? total.toFixed(2) : '';
  }
  // Si hay pago mixto, recalcular diferencia en monto 2
  if (pagoMixtoActivo) calcPagoAuto();
}

// ── FILTROS Y BÚSQUEDA DE REMITOS (server-side) ────────────
let filtroEstado  = 'todos';
let filtroBuscar  = '';
let filtroPeriodo = 'todos';

function _debounce(fn, ms = 350) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function filtrarBusqueda(val) {
  filtroBuscar = (val || '').trim();
  aplicarFiltrosRemitosDebounced();
}

function filtrarEstado(estado, el) {
  el.closest('.filter-tabs').querySelectorAll('.ftab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  filtroEstado = estado;
  aplicarFiltrosRemitos();
}

function filtrarPeriodo(periodo, el) {
  el.closest('.filter-tabs').querySelectorAll('.ftab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  filtroPeriodo = periodo;
  const panelDia   = document.getElementById('panel-dia');
  const panelRango = document.getElementById('panel-rango');
  if (panelDia)   panelDia.style.display   = periodo === 'dia'   ? 'block' : 'none';
  if (panelRango) panelRango.style.display = periodo === 'rango' ? 'flex'  : 'none';
  aplicarFiltrosRemitos();
}

function limpiarFiltrosAdmin() {
  filtroBuscar  = '';
  filtroPeriodo = 'todos';
  filtroEstado  = 'todos';
  ['filtro-chofer-input',
   'input-buscar-remitos','filtro-dia-especifico','filtro-desde','filtro-hasta']
    .forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
  const tipoSel = document.getElementById('filtro-tipo-servicio');
  if (tipoSel) tipoSel.value = '';
  const pagoSel = document.getElementById('filtro-pago');
  if (pagoSel) pagoSel.value = '';
  const panelDia   = document.getElementById('panel-dia');
  const panelRango = document.getElementById('panel-rango');
  if (panelDia)   panelDia.style.display   = 'none';
  if (panelRango) panelRango.style.display = 'none';
  document.querySelectorAll('#ftabs-periodo-admin .ftab').forEach((t,i) => {
    t.classList.toggle('active', i === 0);
  });
  document.querySelectorAll('#ftabs-estado .ftab').forEach((t,i) => {
    t.classList.toggle('active', i === 0);
  });
  aplicarFiltrosRemitos();
}

function _leerFiltrosRemitosUI() {
  return {
    driverId:     document.getElementById('filtro-chofer-input')?.value || '',
    tipoServicio: document.getElementById('filtro-tipo-servicio')?.value || '',
    pagoMetodo:   document.getElementById('filtro-pago')?.value || '',
    estado:       filtroEstado,
    periodo:      filtroPeriodo,
    diaEspecifico: document.getElementById('filtro-dia-especifico')?.value || '',
    desde:        document.getElementById('filtro-desde')?.value || '',
    hasta:        document.getElementById('filtro-hasta')?.value || '',
    buscar:       filtroBuscar || (document.getElementById('input-buscar-remitos')?.value || '').trim(),
  };
}

/* Barra de filtros de Remitos con los filtros compartidos (auxilios-filters-v1).
   Los <select>/<input> ocultos de #filtros-remitos siguen siendo la fuente de
   valores que lee _leerFiltrosRemitosUI; acá solo se dibujan los botones. */
function _rmxRenderFilters() {
  const F = window.AuxFilters;
  const $ = id => document.getElementById(id);
  if (!F || !$('rmx-estado-host')) return;
  let rol = '';
  try { rol = PERFIL_USUARIO?.roles?.name || ''; } catch (_) { /* perfil todavía no cargado */ }
  const opts = id => [...($(id)?.options || [])].filter(o => o.value).map(o => ({ value: o.value, label: o.textContent.trim() }));
  const estados = rol === 'chofer' ? [['finalizado','Finalizados'],['activado','Activados'],['anulado','Anulados'],['firmado','Firmados'],['pendiente','Pendientes']] : [['firmado','Firmados'],['pendiente','Pendientes'],['revisar','Por revisar'],['sin_enviar','Por enviar al cliente'],['anulado','Anulados']];
  if (rol === 'administracion' || rol === 'supervision') estados.push(['cerrado_admin','Cerrados admin']);
  $('rmx-estado-host').innerHTML = F.select({ id: 'estado', label: 'Estado', value: filtroEstado === 'todos' ? '' : filtroEstado, options: estados.map(([value, label]) => ({ value, label })), allLabel: 'Todos' });
  const admin = $('filtros-admin') && $('filtros-admin').style.display !== 'none';
  if (admin && !window._rmxTiposCargados && typeof _rmxCargarConceptos === 'function') {
    window._rmxTiposCargados = true;
    _rmxCargarConceptos().then(conceptos => {
      const tipoSel = $('filtro-tipo-servicio');
      if (!tipoSel) return;
      const actual = tipoSel.value;
      tipoSel.innerHTML = '<option value="">Todos</option>' + conceptos.filter(c => c.is_active !== false).map(c => `<option value="${_rmxEsc(c.concept_id)}">${_rmxEsc(c.name)}</option>`).join('') + '<option value="__sin__">Sin clasificar</option>';
      tipoSel.value = [...tipoSel.options].some(o => o.value === actual) ? actual : '';
      _rmxRenderFilters();
    });
  }
  let count = [filtroEstado !== 'todos', (filtroBuscar || '').trim()].filter(Boolean).length;
  if (admin) {
    const desde = $('filtro-desde')?.value, hasta = $('filtro-hasta')?.value, dia = $('filtro-dia-especifico')?.value;
    const hoy = new Date(), mesActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
    const periodo = filtroPeriodo === 'mes' ? { mode: 'mes', mes: mesActual }
      : filtroPeriodo === 'dia' && dia ? { mode: 'rango', desde: dia, hasta: dia }
      : filtroPeriodo === 'rango' && desde && hasta ? (/-01$/.test(desde) && F.rangoDeMes(desde.slice(0, 7))?.hasta === hasta ? { mode: 'mes', mes: desde.slice(0, 7) } : { mode: 'rango', desde, hasta })
      : { mode: 'all' };
    $('rmx-periodo-host').innerHTML = F.period({ id: 'periodo', value: periodo, allLabel: 'Todas las fechas' });
    $('rmx-chofer-host').innerHTML = F.select({ id: 'chofer', label: 'Chofer', icon: '👤', value: $('filtro-chofer-input')?.value || '', options: opts('filtro-chofer-input'), allLabel: 'Todos' });
    $('rmx-tipo-host').innerHTML = F.select({ id: 'tipo', label: 'Servicio', value: $('filtro-tipo-servicio')?.value || '', options: opts('filtro-tipo-servicio'), allLabel: 'Todos' });
    $('rmx-pago-host').innerHTML = F.select({ id: 'pago', label: 'Pago', value: $('filtro-pago')?.value || '', options: opts('filtro-pago'), allLabel: 'Todos' });
    count += [periodo.mode !== 'all', $('filtro-chofer-input')?.value, $('filtro-tipo-servicio')?.value, $('filtro-pago')?.value].filter(Boolean).length;
  }
  $('rmx-clear-host').innerHTML = F.clear({ count });
  window.RemitosFiltros?.sync();
  F.bind($('rmx-filters'), (id, v) => {
    if (id === 'estado') filtroEstado = v || 'todos';
    if (id === 'periodo') {
      const b = F.periodBounds(v);
      if (v.mode === 'all') filtroPeriodo = 'todos';
      else { filtroPeriodo = 'rango'; if ($('filtro-desde')) $('filtro-desde').value = b.start || ''; if ($('filtro-hasta')) $('filtro-hasta').value = b.end || ''; }
    }
    const sel = { chofer: 'filtro-chofer-input', tipo: 'filtro-tipo-servicio', pago: 'filtro-pago' }[id];
    if (sel && $(sel)) $(sel).value = v || '';
    aplicarFiltrosRemitos();
  }, () => limpiarFiltrosAdmin());
  if (!window._rmxChoferObserver && $('filtro-chofer-input') && typeof MutationObserver === 'function') {
    window._rmxChoferObserver = new MutationObserver(() => _rmxRenderFilters());
    window._rmxChoferObserver.observe($('filtro-chofer-input'), { childList: true });
  }
}
window._rmxRenderFilters = _rmxRenderFilters;
document.addEventListener('DOMContentLoaded', () => _rmxRenderFilters());

function aplicarFiltrosRemitos() {
  const filtros = _leerFiltrosRemitosUI();
  _rmxRenderFilters();
  window._remitosFiltros = filtros;
  window._remitosPagina = 1;
  _rmxLimpiarSeleccion();
  if (typeof cargarRemitos === 'function') cargarRemitos({ filtros, page: 1 });
  actualizarKpisRemitos();
}

const aplicarFiltrosRemitosDebounced = _debounce(aplicarFiltrosRemitos, 350);

function paginaRemitos(delta) {
  const total = window._remitosTotal || 0;
  const size  = window._REMITOS_PAGE_SIZE || 50;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const actual = window._remitosPagina || 1;
  const nueva = Math.min(totalPages, Math.max(1, actual + delta));
  if (nueva === actual) return;
  window._remitosPagina = nueva;
  if (typeof cargarRemitos === 'function') cargarRemitos({ page: nueva });
}

function renderRemitosPagination() {
  const cont = document.getElementById('remitos-pagination');
  if (!cont) return;
  const total = window._remitosTotal || 0;
  const size  = window._REMITOS_PAGE_SIZE || 50;
  const pag   = window._remitosPagina || 1;
  const totalPages = Math.max(1, Math.ceil(total / size));
  cont.style.display = total > size ? 'flex' : 'none';

  const info   = document.getElementById('remitos-pagination-info');
  const pageEl = document.getElementById('remitos-pagination-page');
  const prev   = document.getElementById('btn-remitos-prev');
  const next   = document.getElementById('btn-remitos-next');
  const start  = total === 0 ? 0 : (pag - 1) * size + 1;
  const end    = Math.min(total, pag * size);
  if (info)   info.textContent   = `${start}–${end} de ${total} ${PERFIL_USUARIO?.roles?.name === 'chofer' ? 'servicios' : 'remitos'}`;
  if (pageEl) pageEl.textContent = `Página ${pag} de ${totalPages}`;
  if (prev)   prev.disabled = pag <= 1;
  if (next)   next.disabled = pag >= totalPages;
}

function actualizarInfoFiltroRemitos() {
  const total = window._remitosTotal || 0;
  const countEl = document.getElementById('filtro-count');
  if (countEl) countEl.textContent = `${total} ${PERFIL_USUARIO?.roles?.name === 'chofer' ? 'servicio' : 'remito'}${total !== 1 ? 's' : ''}`;

  const labelEl = document.getElementById('filtro-label');
  if (labelEl) {
    const f = window._remitosFiltros || {};
    const parts = [];
    if (f.estado && f.estado !== 'todos') parts.push(f.estado);
    if (f.periodo === 'mes') parts.push('este mes');
    else if (f.periodo === 'dia' && f.diaEspecifico) parts.push(f.diaEspecifico);
    else if (f.periodo === 'rango' && f.desde && f.hasta) parts.push(`${f.desde}→${f.hasta}`);
    if (f.patente) parts.push(`patente ~ ${f.patente}`);
    if (f.tipoServicio) parts.push(f.tipoServicio);
    if (f.pagoMetodo) parts.push(f.pagoMetodo);
    if (f.buscar) parts.push(`"${f.buscar}"`);
    labelEl.textContent = parts.length ? parts.join(' · ') : 'Todos los remitos';
  }

  const totalEl = document.getElementById('filtro-total-extras');
  if (totalEl) totalEl.textContent = '';

  const tbody = document.getElementById('tbody-remitos');
  let emptyRow = document.getElementById('remitos-empty-row');
  if (total === 0 && tbody) {
    if (!emptyRow) {
      emptyRow = document.createElement('tr');
      emptyRow.id = 'remitos-empty-row';
      emptyRow.innerHTML = `<td colspan="${document.querySelectorAll('#tabla-remitos thead th').length || 1}" style="text-align:center;padding:24px;color:var(--muted);font-size:12px">No se encontraron remitos</td>`;
      tbody.appendChild(emptyRow);
    }
    emptyRow.style.display = '';
  } else if (emptyRow) {
    emptyRow.remove();
  }
}



// ── CAMERA PICKER ────────────────────────────
let camPickerTarget = null;
let camPickerMode   = null;

function openCamPicker(targetOrId, mode) {
  camPickerTarget = targetOrId;
  camPickerMode   = mode;
  const picker = document.getElementById('cam-picker');
  if (picker) picker.classList.add('open');
  // title
  const title = document.getElementById('cam-picker-title');
  if (title) {
    const lbl = (mode === 'foto-slot' && targetOrId?.getAttribute)
      ? targetOrId.getAttribute('data-label') : 'AGREGAR ARCHIVO';
    title.textContent = '📷 ' + (lbl || 'ADJUNTAR FOTO').toUpperCase();
  }
}

function closeCamPicker() {
  document.getElementById('cam-picker')?.classList.remove('open');
}

function simCamSource(source) {
  closeCamPicker();
  const sourceLabels = {
    camera:  'Foto tomada con cámara',
    gallery: 'Imagen seleccionada de galería',
    google:  'Imagen importada de Google Fotos',
    files:   'Archivo cargado desde almacenamiento',
  };
  const label = sourceLabels[source] || 'Archivo cargado';
  const mode  = camPickerMode;
  const target = camPickerTarget;

  if (mode === 'foto-slot' && target?.classList) {
    // Es un foto-slot del formulario de remito
    target.classList.add('loaded');
    target.style.borderColor = 'var(--green)';
    target.style.background  = 'var(--green-lo)';
    const icon   = target.querySelector('.pu-icon');
    const status = target.querySelector('.pu-text');
    if (icon)   icon.textContent   = '✅';
    if (status) { status.textContent = label; status.style.color = 'var(--green)'; }
    fotosCount++;
    updateFotoCounter();
    toast(label, 'success', 2000);
  } else if (mode === 'doc-upload') {
    // Upload form de documentación
    const icon   = document.getElementById('doc-upload-icon');
    const status = document.getElementById('doc-upload-status');
    if (icon)   icon.textContent   = '✅';
    if (status) { status.textContent = `✅ ${label}`; status.style.color = 'var(--green)'; }
    toast(label, 'success', 2000);
  } else if (mode === 'doc-adjunto') {
    // Modal detalle doc
    const icon   = document.getElementById('dd-adjunto-icon');
    const status = document.getElementById('dd-adjunto-status');
    if (icon)   icon.textContent   = '✅';
    if (status) { status.textContent = `✅ ${label}`; status.style.color = 'var(--green)'; }
    toast(label, 'success', 2000);
  } else if (typeof target === 'string') {
    // Generic: target is an icon/status id pair
    toast(label, 'success', 2000);
  }
  camPickerTarget = null; camPickerMode = null;
}

// ── VER DOCUMENTO (card click) ────────────────
const IS_ADMIN = true; // toggle this to test role restriction

function verDoc(data) {
  const colors = { Vigente:'var(--green)', Próximo:'var(--amber)', Urgente:'var(--red)' };
  document.getElementById('dd-icon').textContent    = data.icon;
  document.getElementById('dd-titulo').textContent  = data.tipo.toUpperCase();
  document.getElementById('dd-tipo').textContent    = data.tipo;
  document.getElementById('dd-nro').textContent     = data.nro;
  document.getElementById('dd-emision').textContent = data.emision;
  document.getElementById('dd-vencimiento').textContent = data.vencimiento;
  document.getElementById('dd-vencimiento').style.color = colors[data.estado] || 'var(--text)';
  const diasEl = document.getElementById('dd-dias');
  diasEl.textContent   = data.dias + ' días';
  diasEl.style.color   = colors[data.estado] || 'var(--text)';
  document.getElementById('dd-estado').innerHTML = `<span class="pill ${data.pill}">${data.estado}</span>`;
  // Reset adjunto
  document.getElementById('dd-adjunto-icon').textContent   = '📎';
  document.getElementById('dd-adjunto-status').textContent = 'Sin archivo adjunto — tocá para subir';
  document.getElementById('dd-adjunto-status').style.color = '';
  // Admin only edit button
  document.getElementById('dd-admin-only').style.display = IS_ADMIN ? 'inline' : 'none';
  openModal('modal-doc-detalle');
}

function guardarDocForm() {
  if (!IS_ADMIN) { toast('Solo los administradores pueden cargar documentos', 'error'); return; }
  const tipo  = document.getElementById('doc-form-tipo')?.value;
  const nro   = document.getElementById('doc-form-nro')?.value;
  const venc  = document.getElementById('doc-form-vencimiento')?.value;
  if (!venc) { toast('Ingresá la fecha de vencimiento', 'error'); return; }
  const dias = Math.round((new Date(venc) - new Date()) / 86400000);
  const pillClass = dias < 30 ? 'pill-red' : dias < 60 ? 'pill-amber' : 'pill-green';
  const color     = dias < 30 ? 'var(--red)' : dias < 60 ? 'var(--amber)' : 'var(--green)';
  const estado    = dias < 30 ? 'Urgente' : dias < 60 ? 'Próximo' : 'Vigente';
  const icons     = { VTV:'🔍', Seguro:'🛡', 'Habilitación de ruta':'📋', 'Libreta de porte':'⚖', Matafuegos:'🧯', Otro:'📄' };
  const icon      = icons[tipo] || '📄';
  const grid = document.getElementById('doc-grid');
  const addCard = document.getElementById('doc-add-card');
  if (grid && addCard) {
    const div = document.createElement('div');
    div.className = 'doc-card';
    div.setAttribute('onclick', `verDoc({icon:'${icon}',tipo:'${tipo}',nro:'${nro||'—'}',emisor:'',emision:'',vencimiento:'${new Date(venc).toLocaleDateString('es-AR')}',dias:${dias},estado:'${estado}',pill:'${pillClass}'})`);
    div.innerHTML = `
      <div class="doc-icon">${icon}</div>
      <div><div class="doc-name">${tipo}</div><div class="doc-meta">Nº ${nro||'—'}</div></div>
      <div class="doc-expiry">
        <div class="doc-days" style="color:${color}">${dias}</div>
        <div class="doc-days-lbl">días restantes</div>
        <span class="pill ${pillClass}" style="margin-top:4px">${estado}</span>
      </div>`;
    grid.insertBefore(div, addCard);
  }
  toast(`Documento "${tipo}" guardado`, 'success');
}

// ── VER REMITO MODAL ──────────────────────────
const PAY_ICONS = { Efectivo:'💵', Transferencia:'🏦', Tarjeta:'💳', App:'📱', 'Mercado Pago':'📱', Otro:'💳', 'No cobrado':'⏳' };
const PAY_COLORS = { Efectivo:'var(--green)', Transferencia:'var(--blue)', Tarjeta:'var(--purple)', App:'var(--cyan)', 'Mercado Pago':'var(--cyan)' };

/**
 * Abre el modal de detalles de un remito y puebla los datos.
 * @param {HTMLElement|Object} elemento - Fila clickeada, card, u objeto de datos.
 */
function verRemitoModal(elemento) {
  const TAG = "[UI-MODAL-DETALLES]";
  _currentRemitoEl = elemento;

  try {
    // 1. Obtener y parsear los datos de manera robusta
    let d = null;
    if (elemento && typeof elemento.getAttribute === 'function') {
      const raw = elemento.getAttribute('data-rem');
      d = raw ? JSON.parse(raw) : null;
    } else if (typeof elemento === 'object') {
      d = elemento; // Por si se pasa el objeto directamente
    }

    if (!d) {
      console.error(`${TAG} ❌ Error: No se encontraron datos válidos en la card/fila.`);
      if (typeof toast === 'function') toast('No hay datos para mostrar', 'error');
      return;
    }

    if (d.historyEntry && PERFIL_USUARIO?.roles?.name === 'chofer') return window.DriverServiceHistory.open(d);

    // Admin/supervisión ven el detalle completo en su propio modal
    const _rol = PERFIL_USUARIO?.roles?.name;
    if ((_rol === 'administracion' || _rol === 'supervision') && d.id) {
      abrirDetalleRemitoAdmin(d.id);
      return;
    }

    console.log(`${TAG} 🔍 Abriendo detalles para remito: ${d.nro}`, d);

    // ── Limpiar estado anterior del modal ────────────────────────
    const confContainer = document.getElementById('vr-confirmaciones');
    if (confContainer) confContainer.innerHTML = '';
    
    const prevCanvas = document.getElementById('vr-sig-display');
    if (prevCanvas) {
      const ctx = prevCanvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, prevCanvas.width, prevCanvas.height);
    }

    // ── Función Helper para Cabecera con sensor de errores ───────
    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = val ?? '—';
      } else {
        console.warn(`${TAG} ⚠ El HTML no tiene el ID: '${id}'. El dato [${val}] no se mostrará.`);
      }
    };

    set('vr-modal-nro', d.nro);
    set('vr-nro',       d.nro);
    set('vr-fecha',     d.fecha);
    set('vr-nro-srv',   d.nroSrv || '—'); 
    set('vr-patente',   d.patente);
    set('vr-marca',     d.marca);
    set('vr-cliente',   d.cliente);
    set('vr-origen',    d.origen);
    set('vr-destino',   d.destino);
    set('vr-km',        (d.km || '—') + ' km');
    set('vr-peaje',     '$' + parseInt(d.peaje     || 0).toLocaleString('es-AR'));
    set('vr-excedente', '$' + (parseInt(d.excedente || 0) + parseInt(d.otros || 0)).toLocaleString('es-AR'));
    const structuredHost = document.getElementById('vr-addons-structured');
    if (structuredHost) {
      const showTolls=d.addonsVersion===2||!!d.operatorServiceId||d.acceptedTotal!=null;
      structuredHost.style.display = showTolls ? 'block' : 'none';
      if (showTolls) void window.AuxiliosRemitoAddonsV2?.renderHistory?.(d.id, structuredHost);
    }

    // ── Forma de pago ─────────────────────────────────────────────
    const pagoEl = document.getElementById('vr-pago');
    if (pagoEl) {
      const pagoParts = (d.pago || '—').split('+').map(p => p.trim());
      // Protegemos las variables globales por si no están definidas
      const iconos = typeof PAY_ICONS !== 'undefined' ? PAY_ICONS : {};
      const colores = typeof PAY_COLORS !== 'undefined' ? PAY_COLORS : {};
      
      pagoEl.innerHTML = pagoParts.map(p => {
        const icon  = iconos[p]  || '💳';
        const color = colores[p] || 'var(--text)';
        return `<span style="color:${color};font-weight:600">${icon} ${p}</span>`;
      }).join('<span style="color:var(--muted);margin:0 4px">+</span>');
    }

    // ── Confirmaciones ────────────────────────────────────────────
    if (confContainer) {
      if (d.confirmaciones?.length) {
        confContainer.innerHTML = d.confirmaciones.map(c => `
          <div style="display:flex;align-items:center;gap:8px;padding:8px 12px;
            background:var(--bg);border-radius:6px;
            border:1px solid rgba(39,196,122,0.2);font-size:12px">
            <span style="color:var(--green)">✓</span><span>${c}</span>
          </div>`).join('');
      } else {
        confContainer.innerHTML = `
          <div style="font-size:12px;color:var(--muted);padding:8px">
            Sin confirmaciones registradas
          </div>`;
      }
    }

    // ── Motivo de anulación ───────────────────────────────────────
    const anuladoSection = document.getElementById('vr-anulado-section');
    if (anuladoSection) {
      if (d.estado === 'anulado') {
        anuladoSection.style.display = 'block';
        const motivoEl = document.getElementById('vr-anulado-motivo');
        if (motivoEl) motivoEl.textContent = d.observaciones || 'Sin motivo registrado';
      } else {
        anuladoSection.style.display = 'none';
      }
    }

    // ── Fecha de firma ────────────────────────────────────────────
    set('vr-sig-fecha', d.fecha);

    // ── Botón anular (Admin) ──────────────────────────────────────
    const btnAnular = document.getElementById('btn-anular-remito');
    if (btnAnular) {
      const esAdmin = typeof PERFIL_USUARIO !== 'undefined' && PERFIL_USUARIO?.roles?.name === 'administracion';
      btnAnular.style.display = (esAdmin && d.estado !== 'anulado') ? 'block' : 'none';
    }

    // ── Dinámica de WhatsApp ──────────────────────────────────────
    const btnWA = document.getElementById('btn-vr-wa'); // Asegurate de que tu botón WA tenga este ID
    if (btnWA) {
      const _extras = (parseFloat(d.peaje)||0)+(parseFloat(d.excedente)||0)+(parseFloat(d.otros)||0);
      const whatsappMsg = encodeURIComponent(
        `*Remito Sigma Remolques*\n` +
        `N°: ${d.nro}\nFecha: ${d.fecha}\n` +
        `Vehículo: ${d.patente}${d.marca ? ' · '+d.marca : ''}\n` +
        `Cliente: ${d.cliente || '—'}\n` +
        `Servicio: ${d.origen} → ${d.destino}\n` +
        `KM: ${d.km || '—'}` +
        (_extras > 0 ? `\nExtras: $${_extras.toLocaleString('es-AR')}` : '') +
        (d.pago && d.pago !== '—' ? `\nPago: ${d.pago}` : '') +
        `\nEstado: ${d.estado.toUpperCase()}`
      );
      
      const linkWA = d.telefono ? `https://wa.me/${d.telefono}?text=${whatsappMsg}` : `https://wa.me/?text=${whatsappMsg}`;
      
      // Truco JS: Clonamos el botón para eliminar listeners anteriores y que no mande 5 mensajes a la vez
      const newBtnWA = btnWA.cloneNode(true);
      btnWA.parentNode.replaceChild(newBtnWA, btnWA);
      newBtnWA.addEventListener('click', () => window.open(linkWA, '_blank'));
    }

    // ── Mostrar Modal y Renderizar Firma ──────────────────────────
    const modalVer = document.getElementById('modal-ver-remito');
    if (modalVer) modalVer.style.display = '';
    if (typeof openModal === 'function') openModal('modal-ver-remito');

    requestAnimationFrame(() => {
      setTimeout(() => {
        const c = document.getElementById('vr-sig-display');
        if (!c) {
          console.warn(`${TAG} ⚠ No se encontró el canvas 'vr-sig-display' para la firma.`);
          return;
        }
        
        const rect = c.getBoundingClientRect();
        c.width  = rect.width  > 0 ? rect.width  : (c.parentElement?.offsetWidth || 360);
        c.height = rect.height > 0 ? rect.height : 120;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, c.width, c.height);

        const savedSig = (typeof sigDataStore !== 'undefined' ? sigDataStore[d.nro] : null) || d.firmaUrl || null;
        console.log(`${TAG} 🔍 Firma nro="${d.nro}", sigDataStore=${!!sigDataStore[d.nro]}, firmaUrl=${!!d.firmaUrl}`);

        if (savedSig) {
          const img = new Image();
          img.onload  = () => {
            ctx.drawImage(img, 0, 0, c.width, c.height);
            console.log(`${TAG} ✅ Firma renderizada correctamente.`);
          };
          img.onerror = () => {
            console.error(`${TAG} ❌ Error cargando la imagen de la firma. src="${savedSig?.slice(0,60)}"`);
            if (typeof dibujarFirmaDemo === 'function') dibujarFirmaDemo(ctx, c.width, c.height);
          };
          img.src = savedSig;
        } else {
          console.log(`${TAG} ℹ No hay firma real, dibujando demo/vacío.`);
          if (typeof dibujarFirmaDemo === 'function') dibujarFirmaDemo(ctx, c.width, c.height);
        }
      }, 100);
    });

  } catch (error) {
    console.error("[UI-MODAL-DETALLES] ❌ CRÍTICO: Crash interno al procesar los datos del remito.", error);
    if (typeof toast === 'function') toast('Ocurrió un error al cargar la información', 'error');
  }
}

// ── DETALLE DE REMITO (admin/supervisión) ─────────────────────
// Panel lateral en remitos-admin-panel-v1.js (corrección de datos, anular,
// revisar cargos). Se usa también desde Jornadas y Liquidaciones.
function abrirDetalleRemitoAdmin(remitoId, opts) {
  if (window.RemitoPanel?.open) return window.RemitoPanel.open(remitoId, opts);
  toast('El detalle de remitos todavía se está cargando', 'warn');
}

// ── FORMA DE PAGO — soporta pago mixto ────────
let remPago1 = '', remPago2 = '', pagoMixtoActivo = false;

function selectRemPago(el, pago, slot) {
  const containerId = slot === 2 ? 'rem-pago-opts2' : 'rem-pago-opts';
  document.querySelectorAll('#' + containerId + ' > div').forEach(o => {
    o.style.borderColor = 'var(--border)'; o.style.background = 'var(--card)';
  });
  el.style.borderColor = 'var(--amber)'; el.style.background = 'var(--amber-lo)';
  if (slot === 2) remPago2 = pago; else remPago1 = pago;
  actualizarPagoResumen();
}

function activarPagoMixto() {
  pagoMixtoActivo = true;
  document.getElementById('pago2-container').style.display = 'block';
  document.getElementById('btn-add-pago2').style.display = 'none';
  // Recalcular diferencia para pago2
  calcPagoAuto();
  actualizarPagoResumen();
}

function desactivarPagoMixto() {
  pagoMixtoActivo = false;
  remPago2 = '';
  document.getElementById('pago2-container').style.display = 'none';
  document.getElementById('btn-add-pago2').style.display = '';
  document.getElementById('pago2-monto').value = '';
  document.querySelectorAll('#rem-pago-opts2 > div').forEach(o => {
    o.style.borderColor = 'var(--border)'; o.style.background = 'var(--card)';
  });
  actualizarPagoResumen();
}

function calcPagoMixto() { actualizarPagoResumen(); }

function actualizarPagoResumen() {
  const resumen = document.getElementById('pago-mixto-resumen');
  const hidden  = document.getElementById('rem-pago-selected');
  if (!resumen) return;
  const m1 = parseFloat(document.getElementById('pago1-monto')?.value) || 0;
  const m2 = parseFloat(document.getElementById('pago2-monto')?.value) || 0;

  if (pagoMixtoActivo && remPago1 && remPago2) {
    resumen.style.display = 'block';
    const fmt = v => v > 0 ? ' $' + v.toLocaleString('es-AR') : '';
    resumen.innerHTML =
      `<b>Pago mixto:</b> ${PAY_ICONS[remPago1]||''} ${remPago1}${fmt(m1)} + ${PAY_ICONS[remPago2]||''} ${remPago2}${fmt(m2)}`;
    if (hidden) hidden.value = `${remPago1}+${remPago2}`;
  } else if (remPago1) {
    resumen.style.display = 'none';
    if (hidden) hidden.value = remPago1;
  } else {
    resumen.style.display = 'none';
    if (hidden) hidden.value = '';
  }
}

function resetPagoForm() {
  remPago1 = ''; remPago2 = ''; pagoMixtoActivo = false;
  const p2 = document.getElementById('pago2-container');
  const btn = document.getElementById('btn-add-pago2');
  if (p2) p2.style.display = 'none';
  if (btn) btn.style.display = '';
  ['pago1-monto','pago2-monto'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  ['rem-pago-opts','rem-pago-opts2'].forEach(cid => {
    document.querySelectorAll('#' + cid + ' > div').forEach(o => {
      o.style.borderColor = 'var(--border)';
      o.style.background  = 'var(--card)';
    });
  });
  const resumen = document.getElementById('pago-mixto-resumen');
  if (resumen) resumen.style.display = 'none';
  const hidden = document.getElementById('rem-pago-selected');
  if (hidden) hidden.value = '';
}

// ── ROLE CHECK ON DOCUMENTOS ──────────────────
function applyDocRole() {
  const isAdmin = IS_ADMIN;
  const uploadForm = document.getElementById('doc-upload-form');
  const addCard    = document.getElementById('doc-add-card');
  const btnCargar  = document.getElementById('btn-cargar-doc');
  const aviso      = document.getElementById('doc-rol-aviso');
  if (!isAdmin) {
    if (uploadForm) uploadForm.style.display = 'none';
    if (addCard)    addCard.style.display    = 'none';
    if (btnCargar)  btnCargar.style.display  = 'none';
    if (aviso)      aviso.style.display      = 'flex';
  }
}

// ── PANTALLA DE FIRMA — helpers ───────────────
// --- NUEVA LÓGICA DE ARRASTRE (Limpia y sin romper el layout) ---

// Esta función reemplaza a activarArrastre y activarArrastreFirma
function toggleConformidadArrastre(btnElement) {
  // Cambia visualmente el interruptor (prende/apaga)
  btnElement.classList.toggle('on');
  
  // Guardamos el estado en tu variable global por si la usás en otro lado
  arrastreRequerido = btnElement.classList.contains('on');
  // Opcional: Si querés mostrar un mensaje o hacer algo más cuando se active/desactive
  if (arrastreRequerido) {
    toast('Arrastre requerido para confirmar esta conformidad', 'info');
  }
}

async function confirmarFirma() {
  // Validar confirmaciones obligatorias (toggles que no estén ocultos)
  const togglesObligatorios = document.querySelectorAll('#remitos-firma .toggle-row:not([style*="display:none"]) .toggle');
  let todasConf = true;
  togglesObligatorios.forEach(t => {
    if (!t.classList.contains('on')) todasConf = false;
  });
  if (!todasConf) {
    const titulo = document.getElementById('modal-validacion-titulo');
    const msgEl  = document.getElementById('modal-validacion-msg');
    if (titulo) titulo.textContent = '⚠ Faltan confirmaciones';
    if (msgEl)  msgEl.textContent  = 'Marcá todas las confirmaciones obligatorias antes de finalizar el servicio.';
    openModal('modal-validacion');
    return;
  }

  if (!hasSig) {
    const canvas = document.getElementById('sig-canvas-firma');
    if (canvas) {
      canvas.style.border = '2px dashed var(--red)';
      canvas.style.background = 'rgba(226,80,74,0.06)';
    }
    openModal('modal-firma-falta');
    return;
  }

  const nro2 = document.getElementById('firma-nro')?.textContent || '—';

  const btnConfirmar = document.getElementById('btn-firma-confirmar');
  if (btnConfirmar) { btnConfirmar.textContent = 'Guardando... ⏳'; btnConfirmar.style.pointerEvents = 'none'; }

  try {
    const sigCF = document.getElementById('sig-canvas-firma');
    if (sigCF && hasSig) _saveSig(nro2, sigCF.toDataURL());

    const confirmaciones = [];
    document.querySelectorAll('#remitos-firma .toggle-row:not([style*="display:none"]) .toggle.on').forEach(t => {
      const row = t.closest('.toggle-row');
      if (row?.querySelector('.toggle-title'))
        confirmaciones.push(row.querySelector('.toggle-title').textContent.trim());
    });

    const datosActualizados = {
      patente:    document.getElementById('firma-edit-patente')?.value    || null,
      marca:      document.getElementById('firma-edit-marca')?.value      || null,
      cliente:    document.getElementById('firma-edit-cliente')?.value    || null,
      origen:     document.getElementById('firma-edit-origen')?.value     || null,
      destino:    document.getElementById('firma-edit-destino')?.value    || null,
      km:         parseInt(document.getElementById('firma-edit-km')?.value)        || null,
      peaje:      parseFloat(document.getElementById('firma-edit-peaje')?.value)     || 0,
      excedente:  parseFloat(document.getElementById('firma-edit-excedente')?.value) || 0,
      otros:      parseFloat(document.getElementById('firma-edit-otros')?.value)     || 0,
      pago:       document.getElementById('firma-pago-selected')?.value   || null,
      pago1Monto: parseFloat(document.getElementById('firma-pago1-monto')?.value) || null,
      pago2Monto: parseFloat(document.getElementById('firma-pago2-monto')?.value) || null,
    };

    // ── Registrar edición en el historial ────────────────
    const edicion = {
      fecha:   new Date().toISOString(),
      usuario: USUARIO_ACTUAL?.email,
      cambios: {
        patente:   datosActualizados.patente,
        origen:    datosActualizados.origen,
        destino:   datosActualizados.destino,
        km:        datosActualizados.km,
        peaje:     datosActualizados.peaje,
        excedente: datosActualizados.excedente,
      }
    };

    // ── Pago mixto (se calcula antes por si hay que encolar offline) ──
    const metodosValidos = ['efectivo','transferencia','tarjeta','app'];
    const pagosFirma = (datosActualizados.pago || '').split('+').map(p => p.trim().toLowerCase());
    const pago1Firma = metodosValidos.includes(pagosFirma[0]) ? pagosFirma[0] : null;
    const pago2Firma = pagosFirma[1] && metodosValidos.includes(pagosFirma[1]) ? pagosFirma[1] : null;

    let _logId = _jornadasAbiertasCache?.[0]?.log_id || _jornadaActivaLocal?.log_id || null;
    _logId = await _resolverLogIdLocal(_logId);

    // ── OFFLINE: encolar la firma en el outbox ────────────
    // También si el log_id sigue siendo TMP-* (jornada offline sin sincronizar):
    // el flujo online haría un update con un id inválido.
    const operatorServiceId = typeof obtenerServicioActivoRemito === 'function'
      ? obtenerServicioActivoRemito()
      : sessionStorage.getItem('auxilios_phase3_service_id');
    const adHocMode = !operatorServiceId && (typeof esRemitoAdHocActivo === 'function'
      ? esRemitoAdHocActivo()
      : sessionStorage.getItem('auxilios_driver_ad_hoc_mode') === '1');
    const clientOperationId = (operatorServiceId || adHocMode) && typeof obtenerOperacionRemito === 'function'
      ? obtenerOperacionRemito(operatorServiceId || 'driver-ad-hoc', nro2)
      : null;

    if ((!navigator.onLine || _logIdEsTemporal(_logId)) && typeof obAdd === 'function') {
      const payloadFirma = {
        nro_remito:           nro2,
        ...(_logId ? { log_id: _logId } : {}),
        patente:              datosActualizados.patente,
        marca_modelo:         datosActualizados.marca,
        razon_social:         datosActualizados.cliente,
        origen:               datosActualizados.origen,
        destino:              datosActualizados.destino,
        km_reales:            datosActualizados.km,
        imp_peaje:            datosActualizados.peaje,
        imp_excedente:        datosActualizados.excedente,
        imp_otros:            datosActualizados.otros,
        firmado_at:           new Date().toISOString(),
        conformidad_servicio: confirmaciones.includes('Conformidad con el servicio'),
        conformidad_cargos:   confirmaciones.includes('Aceptación de cargos variables'),
        sin_danos:            confirmaciones.includes('Sin daños reportados'),
        conformidad_arrastre: confirmaciones.includes('Conformidad de Arrastre') || null,
        pago_1_metodo:        pago1Firma,
        pago_1_monto:         datosActualizados.pago1Monto,
        pago_2_metodo:        pago2Firma,
        pago_2_monto:         datosActualizados.pago2Monto,
        cliente_presente:     clientePresente,
        status:               'firmado',
        edicion:              edicion, // el handler la agrega al historial al sincronizar
        ...(operatorServiceId ? {
          operator_service_id: operatorServiceId,
          client_operation_id: clientOperationId,
          document_source: 'auxilios_driver',
        } : adHocMode ? {
          client_operation_id: clientOperationId,
          document_source: 'driver_ad_hoc',
        } : {}),
      };
      // Si el remito pendiente del mismo nro está en la cola, la firma depende de él.
      // _obRemitoTemp vive solo en memoria: si la app se recargó, buscamos la op
      // 'remito_pendiente' viva con ese nro directamente en el outbox.
      let dependeDe = _obRemitoTemp[nro2] || null;
      if (!dependeDe && typeof obPendientes === 'function') {
        try {
          const opsVivas = await obPendientes();
          const opPend = opsVivas.find(o =>
            o.tipo === 'remito_pendiente' && o.tempId && o.payload?.nro_remito === nro2);
          if (opPend) dependeDe = opPend.tempId;
        } catch (e) { /* no crítico */ }
      }
      // Si no, depende de la jornada TMP (si la hay).
      if (!dependeDe && _logIdEsTemporal(_logId)) dependeDe = _logId;
      await obAdd({
        tipo: 'remito_firmar',
        payload: payloadFirma,
        blobs: { firma: sigCF ? sigCF.toDataURL() : null },
        dependeDe
      });
      try { await cargarRemitos(); } catch (e) { /* lecturas offline: Fase 3 */ }
      showRemitosView('lista');
      toast(`Remito ${nro2} firmado — se sincroniza cuando haya señal 📴`, 'success');
      return;
    }

    const { data: remitoActual } = await _db
      .from('remitos')
      .select('historial_ediciones,cliente_presente,operator_service_id,driver_intake_id,client_operation_id,document_source')
      .eq('nro_remito', nro2)
      .single();

    const historialActual = Array.isArray(remitoActual?.historial_ediciones)
      ? remitoActual.historial_ediciones
      : [];
    historialActual.push(edicion);

    // ── Subir firma ───────────────────────────────────────
    toast('Subiendo firma...', 'info');
    let firmaUrl = null;
    if (sigCF) {
      const blob = await new Promise(r => sigCF.toBlob(r, 'image/png'));
      firmaUrl = await _subirFirmaStorage(blob, nro2);
    }

    // ── Actualizar remito en Supabase ─────────────────────
    toast('Guardando en base de datos...', 'info');

    const firmaDB = {
        nro_remito:           nro2,
        ...(_logId ? { log_id: _logId } : {}),
        patente:              datosActualizados.patente,
        marca_modelo:         datosActualizados.marca,
        razon_social:         datosActualizados.cliente,
        origen:               datosActualizados.origen,
        destino:              datosActualizados.destino,
        km_reales:            datosActualizados.km,
        imp_peaje:            datosActualizados.peaje,
        imp_excedente:        datosActualizados.excedente,
        imp_otros:            datosActualizados.otros,
        firma_imagen_url:     firmaUrl,
        firmado_at:           new Date().toISOString(),
        conformidad_servicio: confirmaciones.includes('Conformidad con el servicio'),
        conformidad_cargos:   confirmaciones.includes('Aceptación de cargos variables'),
        sin_danos:            confirmaciones.includes('Sin daños reportados'),
        conformidad_arrastre: confirmaciones.includes('Conformidad de Arrastre') || null,
        pago_1_metodo:        pago1Firma,
        pago_1_monto:         datosActualizados.pago1Monto,
        pago_2_metodo:        pago2Firma,
        pago_2_monto:         datosActualizados.pago2Monto,
        cliente_presente:     clientePresente,
        historial_ediciones:  historialActual,
        status:               'firmado',
        ...((operatorServiceId || remitoActual?.operator_service_id) ? {
          operator_service_id: operatorServiceId || remitoActual.operator_service_id,
          client_operation_id: clientOperationId || remitoActual?.client_operation_id || null,
          document_source: 'auxilios_driver',
        } : (adHocMode || remitoActual?.driver_intake_id || remitoActual?.document_source === 'driver_ad_hoc') ? {
          driver_intake_id: remitoActual?.driver_intake_id || null,
          client_operation_id: clientOperationId || remitoActual?.client_operation_id || null,
          document_source: 'driver_ad_hoc',
        } : {}),
      };

    let error = null;
    const linkedServiceId = operatorServiceId || remitoActual?.operator_service_id || null;
    if (linkedServiceId && typeof guardarRemitoVinculado === 'function') {
      try {
        await guardarRemitoVinculado(firmaDB, linkedServiceId);
      } catch (linkedError) {
        error = linkedError;
      }
    } else if ((adHocMode || remitoActual?.driver_intake_id || remitoActual?.document_source === 'driver_ad_hoc') && typeof guardarRemitoAdHoc === 'function') {
      try {
        await guardarRemitoAdHoc(firmaDB);
        sessionStorage.removeItem('auxilios_driver_ad_hoc_mode');
      } catch (adHocError) {
        error = adHocError;
      }
    } else {
      ({ error } = await _db.from('remitos')
        .update(firmaDB)
        .eq('nro_remito', nro2));
    }

    if (error) {
      toast('Error al guardar: ' + error.message, 'error');
      return;
    }

    console.log('✅ Remito actualizado en Supabase:', nro2);
    await cargarRemitos();
    // La cola de servicios asignados también cambió: el que se acaba de firmar
    // ya no está para completar. Sin esto el chofer sigue viendo el botón de un
    // servicio que ya cerró, y el segundo intento falla contra la base.
    if (typeof window.actualizarServiciosAsignados === 'function') {
      try { await window.actualizarServiciosAsignados(); }
      catch (e) { console.error('No se pudo refrescar la cola de servicios:', e); }
    }
    showRemitosView('lista');
    // Mismo cuadro que al iniciar jornada: cerrar un servicio es una acción con
    // consecuencias y un toast chico en una esquina se pierde en la calle.
    operationFeedback('Servicio finalizado',
      `El remito ${nro2} quedó firmado y enviado.`, 'success', 2400);

  } catch (err) {
    console.error('Error inesperado en confirmarFirma:', err);
    toast('Error inesperado: ' + err.message, 'error');
  } finally {
    if (btnConfirmar) {
      btnConfirmar.textContent = '✅ Confirmar y guardar remito firmado';
      btnConfirmar.style.pointerEvents = 'auto';
    }
  }
}
// Sube la firma (Blob PNG) al bucket 'firmas' con el naming del flujo online.
// Devuelve la URL pública o null si falló. Compartida por confirmarFirma y
// el handler offline 'remito_firmar'.
function _remitoEvidenceToken(value) {
  return String(value || Date.now()).replace(/[^a-zA-Z0-9-]/g, '');
}

function _nombreFirmaStorage(nro, operationToken = null) {
  return `firma_${nro}_${_remitoEvidenceToken(operationToken)}.png`;
}

async function _subirFirmaStorage(blob, nro, operationToken = null) {
  const nombre = _nombreFirmaStorage(nro, operationToken);
  const { error: fe } = await _db.storage
    .from('firmas')
    .upload(nombre, blob, { contentType: 'image/png', upsert: true });
  if (fe) {
    console.warn('⚠ No se pudo subir la firma:', fe.message);
    return null;
  }
  const { data: fd } = _db.storage.from('firmas').getPublicUrl(nombre);
  return fd.publicUrl;
}

function simFotoSlot(slot) {
  if (slot.classList.contains('loaded')) return;
  slot.classList.add('loaded');
  slot.style.borderColor = 'var(--green)';
  slot.style.background  = 'var(--green-lo)';
  const icon   = slot.querySelector('.pu-icon');
  const status = slot.querySelector('.pu-text');
  const label  = slot.getAttribute('data-label');
  if (icon)   icon.textContent = '✅';
  if (status) { status.textContent = `${label} cargada`; status.style.color = 'var(--green)'; }
  fotosCount++;
  updateFotoCounter();
}
function updateFotoCounter() {
  const dots = document.querySelectorAll('#foto-counter-dots > div');
  const txt  = document.getElementById('foto-counter-txt');
  dots.forEach((d,i) => d.style.background = i < fotosCount ? 'var(--amber)' : 'var(--border2)');
  if (txt) txt.textContent = `${fotosCount} / 6 fotos cargadas`;
}

// ── FILTROS KM (Registro Diario) ──────────────
const KM_FILTROS = {
  hoy:    { label:'Jornadas de hoy',              stat:'1 jornada activa',   km:'287 km' },
  semana: { label:'Jornadas de esta semana',      stat:'5 jornadas',         km:'1.463 km' },
  mes:    { label:'Jornadas de Marzo 2026',       stat:'18 jornadas',        km:'4.280 km' },
  anio:   { label:'Jornadas del año 2026',        stat:'52 jornadas',        km:'14.820 km' },
};
const KM_ESTADOS = {
  todas:    'Todas las jornadas',
  abiertas: 'Solo jornadas abiertas',
  cerradas: 'Solo jornadas cerradas',
  taller:   'Solo días en taller',
};
function filtrarKM(periodo, el) {
  el.closest('.filter-tabs').querySelectorAll('.ftab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  const d = KM_FILTROS[periodo];
  const lbl  = document.getElementById('km-filtro-label');
  const stat = document.getElementById('km-filtro-stat');
  const km   = document.getElementById('km-filtro-km');
  if (lbl)  lbl.textContent  = d.label;
  if (stat) stat.textContent = '— ' + d.stat;
  if (km)   km.textContent   = 'Total: ' + d.km;
}
function filtrarKMEstado(estado, el) {
  el.closest('.filter-tabs').querySelectorAll('.ftab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  const lbl = document.getElementById('km-filtro-label');
  if (lbl) lbl.textContent = KM_ESTADOS[estado];
}
function filtrarKMFecha(val) {
  if (!val) return;
  const d = new Date(val + 'T00:00:00');
  const fmt = d.toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const lbl = document.getElementById('km-filtro-label');
  if (lbl) lbl.textContent = 'Jornada del ' + fmt;
  const stat = document.getElementById('km-filtro-stat');
  if (stat) stat.textContent = '— fecha específica';
}

// ── RANGO PERSONALIZADO KM ───────────────────
function toggleRangoPersonalizado(el) {
  el.closest('.filter-tabs').querySelectorAll('.ftab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  const panel = document.getElementById('km-rango-personalizado');
  if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
  const lbl = document.getElementById('km-filtro-label');
  if (lbl) lbl.textContent = 'Rango personalizado';
  const stat = document.getElementById('km-filtro-stat');
  if (stat) stat.textContent = '— seleccioná fechas arriba';
  const km = document.getElementById('km-filtro-km');
  if (km) km.textContent = 'Total: —';
}
function aplicarRangoKM() {
  const desde = document.getElementById('km-rango-desde')?.value;
  const hasta = document.getElementById('km-rango-hasta')?.value;
  if (!desde || !hasta) return;
  const d1 = new Date(desde + 'T00:00:00');
  const d2 = new Date(hasta + 'T00:00:00');
  if (d2 < d1) { toast('La fecha "hasta" debe ser mayor a "desde"', 'error'); return; }
  const diffDays = Math.round((d2 - d1) / 86400000) + 1;
  const fmtD = d1.toLocaleDateString('es-AR', {day:'numeric',month:'short'});
  const fmtH = d2.toLocaleDateString('es-AR', {day:'numeric',month:'short',year:'numeric'});
  const lbl  = document.getElementById('km-filtro-label');
  const stat = document.getElementById('km-filtro-stat');
  const km   = document.getElementById('km-filtro-km');
  const prev = document.getElementById('km-rango-preview');
  if (lbl)  lbl.textContent  = `Del ${fmtD} al ${fmtH}`;
  if (stat) stat.textContent = `— ${diffDays} día${diffDays > 1 ? 's' : ''} seleccionado${diffDays > 1 ? 's' : ''}`;
  if (km)   km.textContent   = `Total: ${(diffDays * 287).toLocaleString('es-AR')} km (est.)`;
  if (prev) { prev.style.display = 'block'; prev.textContent = `✔ Rango aplicado: ${fmtD} → ${fmtH} · ${diffDays} días`; prev.style.color = 'var(--green)'; }
  toast(`Filtro aplicado: ${fmtD} → ${fmtH}`, 'info');
}
function limpiarRangoKM() {
  const desde = document.getElementById('km-rango-desde');
  const hasta = document.getElementById('km-rango-hasta');
  if (desde) desde.value = '';
  if (hasta) hasta.value = '';
  const prev = document.getElementById('km-rango-preview');
  if (prev) prev.style.display = 'none';
  filtrarKM('hoy', document.querySelector('#ftabs-km-periodo .ftab'));
  document.getElementById('km-rango-personalizado').style.display = 'none';
}

// ── PANEL PRINCIPAL: Dual-Contexto ────────────

let _dashVistaActual = 'rendimiento';
let _rendPeriodo     = 'mes';
let _rendMes = _rendFechaLocal(new Date()).slice(0,7);
let _rendRequest = 0;
let _fltTrucks       = null;   // Set de truck_id seleccionados (null = todos)
let _fltDrivers      = null;   // Set de driver_id seleccionados (null = todos)
let _fltPeriodo      = '6m';   // período activo
let _chartEvolucion = null;   // instancia Chart.js del gráfico evolución 7 días
let _rendRemitosActuales    = [];   // remitos del período activo en vista rendimiento
let _rendFuelActuales       = [];   // combustible del período activo
let _rendRendicionActuales  = [];   // rendiciones del período activo (con gastos_extra)
let _rendTruckIdsActuales   = new Set(); // truck_ids de las jornadas del período
let _rendLogsActuales       = [];   // daily_logs del período activo

// ── helpers ──────────────────────────────────
const _AR = n => Math.round(n).toLocaleString('es-AR');
const _L  = n => (Math.round((n||0)*10)/10).toLocaleString('es-AR', { maximumFractionDigits: 1 });

function _KPI(icon, label, val, color, sub, detail, cta) {
  return `<div class="kpi-dash">
    <div class="kpi-dash-icon">${icon}</div>
    <div class="kpi-dash-label">${label}</div>
    <div class="kpi-dash-val" style="color:${color||'var(--amber)'}">${val}</div>
    ${sub    ? `<div class="kpi-dash-sub">${sub}</div>` : ''}
    ${detail ? `<details class="kpi-more"><summary>Ver más</summary><div class="kpi-more-body">${detail}</div></details>` : ''}
    ${cta    ? `<div class="kpi-dash-cta">${cta}</div>` : ''}
  </div>`;
}

function _mrow(label, val) {
  return `<div class="kpi-more-row"><span>${label}</span><span>${val}</span></div>`;
}

function _metodoRow(label, monto, total) {
  const pct = total > 0 ? Math.round(monto / total * 100) : 0;
  return `<div style="margin-bottom:8px">
    <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:3px">
      <span>${label}</span><span style="font-family:'DM Mono'">$${_AR(monto)} <span style="color:var(--muted)">(${pct}%)</span></span>
    </div>
    <div style="height:4px;background:var(--border);border-radius:2px">
      <div style="width:${pct}%;height:100%;background:var(--amber);border-radius:2px"></div>
    </div>
  </div>`;
}

function _buildChartBuckets(tipo, logs, remitos) {
  const now = new Date();
  if (tipo === 'hoy') {
    // 4 bloques: Mañana 6-12 / Mediodía 12-15 / Tarde 15-19 / Noche 19-24
    const blocks = [
      { label: 'Mañana',   from: 6,  to: 12, km: 0, srvs: 0 },
      { label: 'Mediodía', from: 12, to: 15, km: 0, srvs: 0 },
      { label: 'Tarde',    from: 15, to: 19, km: 0, srvs: 0 },
      { label: 'Noche',    from: 19, to: 24, km: 0, srvs: 0 },
    ];
    const hoyKey = now.toISOString().slice(0,10);
    const hourNow = now.getHours();
    remitos.forEach(r => {
      const ts = r.created_at_device || '';
      if (ts.slice(0,10) !== hoyKey) return;
      const h = parseInt(ts.slice(11,13), 10);
      if (isNaN(h)) return;
      const b = blocks.find(b => h >= b.from && h < b.to);
      if (b) b.srvs++;
    });
    // KM del día (sin granularidad horaria — todo al bloque actual)
    const kmHoy = logs.filter(j => j.log_date === hoyKey)
      .reduce((s, j) => s + Math.max(0, (j.km_final||0) - (j.km_inicio||0)), 0);
    const idxActual = blocks.findIndex(b => hourNow >= b.from && hourNow < b.to);
    if (idxActual >= 0) blocks[idxActual].km = kmHoy;
    return blocks.map((b, i) => ({ ...b, actual: i === idxActual }));
  }
  if (tipo === 'semana') {
    // Lun→Dom de la semana actual
    const day = now.getDay() || 7;
    const monday = new Date(now); monday.setDate(now.getDate() - (day - 1));
    const labels = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
    const dias = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday); d.setDate(monday.getDate() + i);
      dias.push({ key: d.toISOString().slice(0,10), label: labels[i], km: 0, srvs: 0 });
    }
    logs.forEach(j => {
      const d = dias.find(d => d.key === j.log_date);
      if (d) d.km += Math.max(0, (j.km_final||0) - (j.km_inicio||0));
    });
    remitos.forEach(r => {
      const k = (r.created_at_device||'').slice(0,10);
      const d = dias.find(d => d.key === k);
      if (d) d.srvs++;
    });
    const hoyKey = now.toISOString().slice(0,10);
    return dias.map(d => ({ ...d, actual: d.key === hoyKey }));
  }
  const {desde, hasta} = _rendRangoMes();
  const dias = Array.from({length:Number(hasta.slice(8,10))}, (_,i) => ({
    key: desde.slice(0,8)+String(i+1).padStart(2,'0'), label:String(i+1), km:0, srvs:0
  }));
  logs.forEach(j => { const d=dias.find(d=>d.key===j.log_date); if(d) d.km+=Math.max(0,(j.km_final||0)-(j.km_inicio||0)); });
  remitos.forEach(r => { const d=dias.find(d=>d.key===_rendFechaLocal(r.created_at_device)); if(d) d.srvs++; });
  return dias.map(d=>({...d,actual:d.key===_rendFechaLocal(now)}));
}

function _desde(tipo) {
  const now = new Date();
  if (tipo === 'hoy')    return now.toISOString().slice(0, 10);
  if (tipo === 'semana') {
    const d = new Date(now);
    const day = d.getDay() || 7; // domingo=7 para alinear Lun=1
    d.setDate(d.getDate() - (day - 1));
    return d.toISOString().slice(0,10);
  }
  return _rendRangoMes().desde;
}

// Rango del período equivalente inmediatamente anterior (Vista Chofer)
function _periodoAnterior(tipo) {
  const now = new Date();
  if (tipo === 'hoy') {
    const d = new Date(now); d.setDate(d.getDate() - 1);
    const iso = d.toISOString().slice(0, 10);
    return { desde: iso, hasta: iso, label: 'ayer' };
  }
  if (tipo === 'semana') {
    const day = now.getDay() || 7;
    const monday = new Date(now); monday.setDate(now.getDate() - (day - 1));
    const lunAnt = new Date(monday); lunAnt.setDate(monday.getDate() - 7);
    const domAnt = new Date(monday); domAnt.setDate(monday.getDate() - 1);
    return {
      desde: lunAnt.toISOString().slice(0, 10),
      hasta: domAnt.toISOString().slice(0, 10),
      label: 'semana anterior',
    };
  }
  const [year,month] = _rendMes.split('-').map(Number);
  const anterior = _rendRangoMes(_rendFechaLocal(new Date(Date.UTC(year,month-2,1,12))).slice(0,7));
  return {...anterior,label:'mes anterior'};
}

// Rango del período equivalente anterior (1m/3m/6m/12m/año)
function _periodoAnteriorNeg(p) {
  const now = new Date();
  const mesesTable = { '1m': 1, '3m': 3, '6m': 6, '12m': 12 };
  let meses = mesesTable[p];
  if (p === 'año') meses = now.getMonth() + 1; // meses transcurridos del año actual
  if (!meses) meses = 6;
  // rango actual: [ini_actual, hoy]; anterior: [ini_actual - meses, ini_actual - 1día]
  const iniActual = new Date(now.getFullYear(), now.getMonth() - (meses - 1), 1);
  const iniAnt    = new Date(iniActual.getFullYear(), iniActual.getMonth() - meses, 1);
  const finAnt    = new Date(iniActual); finAnt.setDate(0);
  const labels = { '1m': 'mes anterior', '3m': '3 meses previos', '6m': '6 meses previos', '12m': '12 meses previos', 'año': 'año anterior' };
  return {
    desde: iniAnt.toISOString().slice(0, 10),
    hasta: finAnt.toISOString().slice(0, 10),
    label: labels[p] || 'período anterior',
  };
}

// Badge inline con delta ▲/▼/→. invert=true para KPIs donde menos es mejor (ej. pendiente/gastos)
function _deltaBadge(actual, anterior, opts = {}) {
  const invert = !!opts.invert;
  if (anterior === null || anterior === undefined || isNaN(anterior)) return '';
  const cur = Number(actual) || 0;
  const prev = Number(anterior) || 0;
  const base = 'display:inline-block;padding:1px 5px;border-radius:3px;font-size:9px;margin-left:5px;font-weight:600;font-family:\'DM Mono\',monospace';
  if (prev === 0 && cur === 0) {
    return `<span style="${base};background:rgba(107,114,128,0.18);color:var(--muted)" title="Sin cambios">→ 0%</span>`;
  }
  if (prev === 0) {
    return `<span style="${base};background:rgba(74,222,128,0.18);color:#4ade80" data-ax-explica title="Sin dato anterior">▲ nuevo</span>`;
  }
  if (cur === 0) {
    const color = invert ? '#4ade80' : '#ef4444';
    const bg = invert ? 'rgba(74,222,128,0.18)' : 'rgba(239,68,68,0.18)';
    return `<span style="${base};background:${bg};color:${color}" data-ax-explica title="Anterior: ${prev.toLocaleString('es-AR')}">▼ -100%</span>`;
  }
  const pctRaw = ((cur - prev) / Math.abs(prev)) * 100;
  const pct = Math.abs(pctRaw) < 1 ? Math.round(pctRaw * 10) / 10 : Math.round(pctRaw);
  if (pct === 0) {
    return `<span style="${base};background:rgba(107,114,128,0.18);color:var(--muted)" data-ax-explica title="Anterior: ${prev.toLocaleString('es-AR')}">→ 0%</span>`;
  }
  const positivo = pct > 0;
  const good = invert ? !positivo : positivo;
  const color = good ? '#4ade80' : '#ef4444';
  const bg = good ? 'rgba(74,222,128,0.18)' : 'rgba(239,68,68,0.18)';
  const arrow = positivo ? '▲' : '▼';
  const val = positivo ? `+${pct}%` : `${pct}%`;
  return `<span style="${base};background:${bg};color:${color}" data-ax-explica title="Anterior: ${prev.toLocaleString('es-AR')}">${arrow} ${val}</span>`;
}

// ── cargarDashboard ───────────────────────────
async function _inicializarFiltrosRendAdmin() {
  const esAdmin = PERFIL_USUARIO?.roles?.name === 'administracion' ||
                  PERFIL_USUARIO?.roles?.name === 'supervision';
  const bloque = document.getElementById('dash-rend-filtros-admin');
  if (!bloque) return;
  if (!esAdmin) { bloque.style.display = 'none'; return; }
  bloque.style.display = '';

  // Poblar select de choferes (solo si aún vacío)
  const selChofer = document.getElementById('rend-filtro-chofer');
  if (selChofer && selChofer.options.length === 1) {
    const { data } = await _db.from('users').select('user_id, full_name').eq('role_id', 3).order('full_name');
    (data || []).forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.user_id;
      opt.textContent = u.full_name;
      selChofer.appendChild(opt);
    });
  }

  // Poblar select de camiones (solo si aún vacío)
  const selCamion = document.getElementById('rend-filtro-camion');
  if (selCamion && selCamion.options.length === 1) {
    const { data } = await _db.from('trucks').select('truck_id, plate, numero_interno').in('status', ['active', 'activo']).order('plate');
    (data || []).forEach(t => {
      const opt = document.createElement('option');
      opt.value = t.truck_id;
      opt.textContent = t.plate + (t.numero_interno ? ' · N°'+t.numero_interno : '');
      selCamion.appendChild(opt);
    });
  }
}

function dashRendFiltroChange() {
  _cargarViewRendimiento();
}

async function cargarDashboard() {
  if (!USUARIO_ACTUAL?.id) return;
  const esAdmin = PERFIL_USUARIO?.roles?.name === 'administracion' ||
                  PERFIL_USUARIO?.roles?.name === 'supervision';
  /* El botón de Alertas vive en la barra de secciones, que ya es sólo del
     admin: el chofer nunca ve esa barra. */
  /* El operador tiene su propio Inicio, sin importes: no pasa por los filtros
     ni las alertas del admin, que son de otro rol. */
  if (PERFIL_USUARIO?.roles?.name === 'operador') {
    dashCambiarVista('operador');
    return;
  }
  await _inicializarFiltrosRendAdmin();
  _alxActualizarBadges(); // badges de alertas (campanita + botón) en segundo plano
  /* El admin entra directo a Análisis. El chofer no tiene barra de pestañas y su
     dashboard sigue siendo Mi Rendimiento: esa vista no se borró, dejó de ser
     alcanzable para el admin. */
  if (!esAdmin) { _dashVistaActual = 'rendimiento'; await _cargarViewRendimiento(); return; }
  _dashVistaActual = 'analitica';
  dashCambiarVista('analitica');
}

/* Quedan dos vistas y no las elige nadie: el rol decide. 'rendimiento' es el
   dashboard del chofer y 'analitica' el del admin. El parámetro `el` sobrevive
   porque el chofer todavía tiene pestañas propias dentro de su vista. */
function dashCambiarVista(vista, el) {
  if (el) {
    el.closest('.filter-tabs').querySelectorAll('.ftab').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
  }
  _dashVistaActual = vista;
  const vr = document.getElementById('dash-view-rendimiento');
  if (vr) vr.style.display = vista === 'rendimiento' ? '' : 'none';
  const vx = document.getElementById('dash-view-analitica');
  if (vx) vx.style.display = vista === 'analitica' ? '' : 'none';
  const vo = document.getElementById('dash-view-operador');
  if (vo) vo.style.display = vista === 'operador' ? '' : 'none';
  if (vista === 'operador') window.AuxOperatorHome?.cargar();
  if (vista === 'rendimiento') _cargarViewRendimiento();
  if (vista === 'analitica')   _cargarViewAnalitica();
}

/* Las alertas dejaron de ser una vista del panel y son un panel lateral: no
   tienen período ni filtros, no se comparan con las otras secciones, y abrirlas
   ya no obliga a perder de vista el tablero que estabas mirando. */
function alxAbrirPanel() {
  const p = document.getElementById('alx-panel');
  if (!p) return;
  p.classList.add('open');
  document.body.style.overflow = 'hidden';
  cargarCentroAlertas();
  const cerrar = p.querySelector('.modal-close');
  if (cerrar) cerrar.focus();
}

function alxCerrarPanel() {
  const p = document.getElementById('alx-panel');
  if (!p) return;
  p.classList.remove('open');
  document.body.style.overflow = '';
  // La campanita de la barra de arriba es el único acceso al panel.
  const btn = document.getElementById('tb-bell');
  if (btn) btn.focus();
}

function alxPanelAbierto() {
  const p = document.getElementById('alx-panel');
  return !!p && p.classList.contains('open');
}

// Escape cierra, como cualquier modal.
document.addEventListener('keydown', function (ev) {
  if (ev.key === 'Escape' && alxPanelAbierto()) alxCerrarPanel();
});

let _dashxIniciado = false;

// El dashboard nuevo se arma recién al abrir la pestaña: montar los gráficos de
// tres secciones en un canvas oculto los deja con tamaño cero.
function _cargarViewAnalitica() {
  if (typeof AuxDash === 'undefined') return;
  if (_dashxIniciado) { AuxDash.recargar(); return; }
  _dashxIniciado = true;
  Promise.resolve(AuxDash.init()).then(() => {
    const active = AuxDash.seccionActiva();
    dashxSeccion(active, document.querySelector('#dashx-tabs .ftab[data-sec="' + active + '"]'));
  });
}

const _DASHX_TITULOS = {
  inicio: ['Inicio', 'Resumen del día y pendientes para resolver'],
  facturacion: ['Resumen', 'Operación, facturación y cobertura de la flota'],
  operaciones: ['Operaciones', 'Kilómetros, combustible y rendimiento por camión y chofer'],
  tendencia: ['Tendencia', 'Evolución del período y comparación con el anterior'],
  flota: ['Salud de la flota', 'Vencimientos, services y estado de cada camión hoy'],
  mantenimiento: ['Mantenimiento', 'Gasto, costo por km y comparativo de la flota (últimos 12 meses)']
};
function dashxIrATendencia() {
  dashxSeccion('tendencia', document.querySelector('#dashx-tabs .ftab[data-sec="tendencia"]'));
  document.getElementById('dashx-titulo')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function dashxSeccion(seccion, el) {
  if (el) {
    el.closest('.filter-tabs').querySelectorAll('.ftab').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
  }
  const t = _DASHX_TITULOS[seccion];
  if (t) {
    const h = document.getElementById('dashx-titulo'); if (h) h.textContent = t[0];
    const p = document.getElementById('dashx-subtitulo'); if (p) p.textContent = t[1];
  }
  if (typeof AuxDash !== 'undefined') AuxDash.mostrarSeccion(seccion);
}

function _rendFechaLocal(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
}
function _rendRangoMes(mes = _rendMes) {
  const [year,month] = mes.split('-').map(Number);
  return {desde:mes+'-01',hasta:mes+'-'+new Date(year,month,0).getDate()};
}
function dashRendMes(value) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return;
  _rendMes=value;
  _cargarViewRendimiento();
}
function dashRendMoverMes(delta) {
  const [year,month]=_rendMes.split('-').map(Number);
  const date=new Date(Date.UTC(year,month-1+delta,15,12));
  dashRendMes(date.toISOString().slice(0,7));
}
function _rendSyncPeriodo() {
  const date=new Date(_rendMes+'-15T12:00:00');
  const label=date.toLocaleDateString('es-AR',{month:'long'});
  const lbl=document.getElementById('dash-rend-periodo-lbl'); if(lbl) lbl.textContent=label;
  const year=document.getElementById('dash-rend-year'); if(year) year.textContent=String(date.getFullYear());
  const title=document.getElementById('dash-evolucion-title'); if(title) title.textContent='Evolución — '+label+' '+date.getFullYear();
}

// ── Vista Chofer ──────────────────────────────
let _metricsLoadingCount = 0;
async function _cargarViewRendimiento() {
  const status = document.getElementById('metrics-loading');
  _metricsLoadingCount++;
  if (status) status.hidden = false;
  try { return await _cargarViewRendimientoDatos(); }
  finally { if (--_metricsLoadingCount === 0 && status) status.hidden = true; }
}
async function _cargarViewRendimientoDatos() {
  const request=++_rendRequest;
  _rendSyncPeriodo();
  const _vRend = document.getElementById('dash-view-rendimiento');
  if (_vRend) _vRend.style.display = '';

  const LOAD = '<div style="color:var(--muted);font-size:12px;text-align:center;padding:16px">Cargando...</div>';
  ['dash-rend-fin','dash-rend-op-top','dash-rend-op-bot'].forEach(id => {
    const el = document.getElementById(id); if (el) el.innerHTML = LOAD;
  });

  const desde = _desde(_rendPeriodo);
  const esAdmin  = PERFIL_USUARIO?.roles?.name === 'administracion' ||
                   PERFIL_USUARIO?.roles?.name === 'supervision';
  const esChofer = PERFIL_USUARIO?.roles?.name === 'chofer';
  const selChofer = document.getElementById('rend-filtro-chofer');
  const selCamion = document.getElementById('rend-filtro-camion');
  const targetUserId = esAdmin && selChofer?.value ? selChofer.value : USUARIO_ACTUAL.id;
  const targetTruck  = esAdmin && selCamion?.value ? parseInt(selCamion.value, 10) : null;

  // Si es admin y no seleccionó chofer, mostrar placeholder
  if (esAdmin && !selChofer?.value) {
    ['dash-rend-fin','dash-rend-op-top','dash-rend-op-bot'].forEach(id => {
      const el = document.getElementById(id); if (el) el.innerHTML = '';
    });
    const finEl = document.getElementById('dash-rend-fin');
    if (finEl) finEl.innerHTML = '<div style="color:var(--muted);font-size:13px;text-align:center;padding:24px;grid-column:1/-1">Seleccioná un chofer para ver su rendimiento individual.</div>';
    return;
  }

  const periodoAnt = _periodoAnterior(_rendPeriodo);
  const cmpLbl = document.getElementById('dash-rend-comparado');
  if (cmpLbl) cmpLbl.textContent = `vs. ${periodoAnt.label}`;

  // Resumen nuevo del chofer (driver-summary-v1.js): una sola consulta con la
  // cuenta de efectivo de Sueldos. Lo de abajo queda sólo si el módulo no cargó.
  if (window.AuxiliosDriverSummary?.render) {
    return window.AuxiliosDriverSummary.render({ driverId: targetUserId, mes: _rendMes, esChofer, isCurrent: () => request === _rendRequest });
  }

  // Fetch separado del render para cachearlo (Fase 3 offline — solo chofer)
  const fnOnlineRend = async () => {
    const [datos, jornadas, alertasPers, datosAnt] = await Promise.all([
      cargarDatosChofer(targetUserId, desde, targetTruck, _rendPeriodo==='mes' ? _rendRangoMes().hasta : undefined),
      cargarJornadasAbiertas(),
      esChofer ? cargarAlertasPersonales() : Promise.resolve([]),
      cargarComparativoChofer(targetUserId, periodoAnt.desde, periodoAnt.hasta, targetTruck),
    ]);
    return { datos, jornadas, alertasPers, datosAnt };
  };

  let paqueteRend = null, rendDeCache = false, rendGuardadoAt = null;
  try {
    if (esChofer && typeof obLecturaConCache === 'function') {
      const lectura = await obLecturaConCache(`dash_rend_${targetUserId}_${_rendPeriodo}_${_rendMes}_v2`, fnOnlineRend);
      paqueteRend    = lectura.data;
      rendDeCache    = lectura.deCache;
      rendGuardadoAt = lectura.guardadoAt;
    } else {
      paqueteRend = await fnOnlineRend();
    }
  } catch (e) {
    console.error('Dashboard rendimiento:', e);
    rendDeCache = true;
  }

  if(request!==_rendRequest) return;
  if (!paqueteRend) {
    // Offline sin caché: vacío elegante, jamás pantalla rota
    ['dash-rend-op-top','dash-rend-op-bot'].forEach(id => {
      const el = document.getElementById(id); if (el) el.innerHTML = '';
    });
    const finEl = document.getElementById('dash-rend-fin');
    if (finEl) finEl.innerHTML = `<div style="grid-column:1/-1">${typeof _htmlOfflineSinDatos === 'function' ? _htmlOfflineSinDatos() : '<div style="color:var(--muted);font-size:12px;text-align:center;padding:16px">📴 Sin conexión y sin datos guardados</div>'}</div>`;
    const alertaCardOff = document.getElementById('dash-alertas-pers-card');
    if (alertaCardOff) alertaCardOff.style.display = 'none';
    return;
  }

  if (rendDeCache) mostrarBannerOffline('dash-view-rendimiento', rendGuardadoAt);
  else quitarBannerOffline('dash-view-rendimiento');

  const { datos, jornadas, alertasPers, datosAnt } = paqueteRend;
  const { remitos, jornadas: logs, fuel, rendicion, alertas } = datos;

  // ── Cálculos comparativos (período anterior) ──
  let factTotalAnt = 0, factEfAnt = 0, factTrAnt = 0;
  (datosAnt.remitos || []).forEach(r => {
    const p1 = r.pago_1_monto || 0, p2 = r.pago_2_monto || 0;
    factTotalAnt += p1 + p2;
    if (r.pago_1_metodo === 'efectivo') factEfAnt += p1; else if (r.pago_1_metodo === 'transferencia') factTrAnt += p1;
    if (r.pago_2_metodo === 'efectivo') factEfAnt += p2; else if (r.pago_2_metodo === 'transferencia') factTrAnt += p2;
  });
  const efRendidoAnt = (datosAnt.rendicion || []).reduce((s, r) => s + (r.efectivo_declarado || 0), 0);
  const gastosExtraAnt = (datosAnt.rendicion || []).reduce((s, r) => s + (r.gastos_extra || 0), 0);
  const pendienteAnt = Math.max(0, factEfAnt - efRendidoAnt);
  const logsAnt = datosAnt.jornadas || [];
  const kmTotalAnt = logsAnt.reduce((s, j) => s + Math.max(0, (j.km_final||0) - (j.km_inicio||0)), 0);
  const srvsAnt = (datosAnt.remitos || []).length;
  const truckIdsAnt = new Set(logsAnt.map(j => j.truck_id).filter(Boolean));
  const litrosAnt = (datosAnt.fuel || []).filter(f => truckIdsAnt.has(f.truck_id)).reduce((s, f) => s + (f.liters || 0), 0);
  const fuelEfectivoAnt = (datosAnt.fuel || []).filter(f => truckIdsAnt.has(f.truck_id) && f.payment_method === 'efectivo')
    .reduce((s, f) => s + (f.total_cost || 0), 0);
  const netoAnt = Math.max(0, factEfAnt - fuelEfectivoAnt - gastosExtraAnt);
  const kmPorLAnt = litrosAnt > 0 ? (kmTotalAnt / litrosAnt) : null;
  const kmPorJornadaAnt = logsAnt.length > 0 ? (kmTotalAnt / logsAnt.length) : null;
  const logIdsConSrvAnt = new Set((datosAnt.remitos || []).map(r => r.log_id).filter(Boolean));
  const kmJornadasSrvAnt = logsAnt.filter(j => logIdsConSrvAnt.has(j.log_id))
    .reduce((s, j) => s + Math.max(0, (j.km_final||0) - (j.km_inicio||0)), 0);
  const kmPorViajeAnt = srvsAnt > 0 && kmJornadasSrvAnt > 0 ? (kmJornadasSrvAnt / srvsAnt) : null;
  _rendRemitosActuales = remitos;
  _rendFuelActuales       = fuel;
  _rendRendicionActuales  = rendicion;
  _rendTruckIdsActuales   = new Set(logs.map(j => j.truck_id).filter(Boolean));
  _rendLogsActuales       = logs;

  // ── Cálculos financieros ──
  let factTotal = 0, factEf = 0, factTr = 0;
  remitos.forEach(r => {
    const p1 = r.pago_1_monto || 0, p2 = r.pago_2_monto || 0;
    factTotal += p1 + p2;
    if (r.pago_1_metodo === 'efectivo') factEf += p1; else if (r.pago_1_metodo === 'transferencia') factTr += p1;
    if (r.pago_2_metodo === 'efectivo') factEf += p2; else if (r.pago_2_metodo === 'transferencia') factTr += p2;
  });
  const efRendido    = rendicion.reduce((s, r) => s + (r.efectivo_declarado || 0), 0);
  const pendiente    = Math.max(0, factEf - efRendido);
  const totalGastosExtra = rendicion.reduce((s, r) => s + (r.gastos_extra || 0), 0);

  // ── Cálculos operativos ──
  const kmTotal  = logs.reduce((s, j) => s + Math.max(0, (j.km_final||0) - (j.km_inicio||0)), 0);
  const srvs     = remitos.length;
  const truckIds = new Set(logs.map(j => j.truck_id).filter(Boolean));
  const litros   = fuel.filter(f => truckIds.has(f.truck_id)).reduce((s, f) => s + (f.liters || 0), 0);
  const kmPorL      = litros > 0   ? (kmTotal / litros).toFixed(1)  : '—';
  const kmPorJornada = logs.length > 0 ? Math.round(kmTotal / logs.length) : null;
  const srvPorJornada = logs.length > 0 ? Math.round(srvs / logs.length)   : null;
  const logIdsConServicio = new Set(remitos.map(r => r.log_id).filter(Boolean));
  const kmJornadasConServicio = logs.filter(j => logIdsConServicio.has(j.log_id))
    .reduce((s, j) => s + Math.max(0, (j.km_final||0) - (j.km_inicio||0)), 0);
  const kmPorViaje   = srvs > 0 && kmJornadasConServicio > 0
    ? Math.round(kmJornadasConServicio / srvs)
    : null;

  // ── Detalles para ver más ──
  const topRemitos  = [...remitos].sort((a,b)=>((b.pago_1_monto||0)+(b.pago_2_monto||0))-((a.pago_1_monto||0)+(a.pago_2_monto||0))).slice(0,3);
  const gastosFuel  = fuel.filter(f=>truckIds.has(f.truck_id)).reduce((s,f)=>s+(f.total_cost||0),0);

  const detTotal = topRemitos.map(r=>_mrow('#'+(r.nro_remito||'—'), '$'+_AR((r.pago_1_monto||0)+(r.pago_2_monto||0)))).join('')
    + `<span class="kpi-more-link" onclick="goTo('remitos')">Ver todos los remitos →</span>`;


  const detPend = pendiente > 0
    ? _mrow('Cobrado en efectivo', '$'+_AR(factEf)) + _mrow('Ya rendido', '$'+_AR(efRendido)) + _mrow('Diferencia', '$'+_AR(pendiente))
    : '<div style="color:var(--muted);font-size:11px">Todo rendido ✓</div>';

  const detKm = logs.slice(0,3).map(j=>_mrow(j.log_date||'—', Math.max(0,(j.km_final||0)-(j.km_inicio||0)).toLocaleString('es-AR')+' km')).join('')
    + `<span class="kpi-more-link" onclick="goTo('registro')">Ver historial de jornadas →</span>`;


  const detXKm = kmTotal > 0
    ? _mrow('KM recorridos', kmTotal.toLocaleString('es-AR')+' km') + _mrow('Facturación', '$'+_AR(factTotal)) + (litros>0?_mrow('Consumo estimado', kmPorL+' km/l'):'') + (gastosFuel>0?_mrow('Costo combustible', '$'+_AR(gastosFuel)):'')
    : '<div style="color:var(--muted);font-size:11px">Sin jornadas cerradas</div>';

  // ── KPIs financieros ──
  const efCount = remitos.filter(r => r.pago_1_metodo==='efectivo'    || r.pago_2_metodo==='efectivo').length;
  const trCount = remitos.filter(r => r.pago_1_metodo==='transferencia'|| r.pago_2_metodo==='transferencia').length;
  const finEl = document.getElementById('dash-rend-fin');
  if (finEl) {
    finEl.style.gridTemplateColumns = esChofer ? 'repeat(3,1fr)' : 'repeat(2,1fr)';
    finEl.innerHTML =
      (esChofer ? '' : _KPI('💰', 'Total generado',
        factTotal>0 ? '$'+_AR(factTotal) : '<span style="font-size:14px;color:var(--muted);font-weight:400">Sin datos</span>',
        'var(--amber)',
        (factTotal>0 ? `${srvs} servicios` : 'No hay servicios registrados') + _deltaBadge(factTotal, factTotalAnt),
        null,
        factTotal>0 ? `<span class="kpi-dash-cta-btn" onclick="abrirModalTotalGenerado()">📋 Ver detalle</span>` : null)) +
      (() => {
        const fuelEfectivo = fuel.filter(f => truckIds.has(f.truck_id) && f.payment_method === 'efectivo')
          .reduce((s,f)=>s+(f.total_cost||0),0);
        const neto = Math.max(0, factEf - fuelEfectivo - totalGastosExtra);
        return _KPI('💵', 'Efectivo en mano',  '$'+_AR(neto),   'var(--green)',
          `$${_AR(factEf)} cobrado − $${_AR(fuelEfectivo + totalGastosExtra)} gastos${_deltaBadge(neto, netoAnt)}`, null,
          `<span class="kpi-dash-cta-btn" onclick="abrirModalDesgloseEfectivo()">📋 Ver detalle</span>`);
      })() +
      _KPI('📲', 'Transferencias',    '$'+_AR(factTr),   'var(--blue)',
        `${trCount} cobros${_deltaBadge(factTr, factTrAnt)}`, null,
        `<span class="kpi-dash-cta-btn" onclick="abrirModalDesglosePago('transferencia')">📋 Ver detalle</span>`) +
      _KPI('⚠', 'Pendiente de rendir','$'+_AR(pendiente), pendiente>0?'var(--red)':'var(--muted)',
        (pendiente>0?'sin rendir':'al día ✓') + _deltaBadge(pendiente, pendienteAnt, {invert:true}), null,
        `<span class="kpi-dash-cta-btn" onclick="abrirModalPendienteRendir()">📋 Ver detalle</span>`);
  }

  // ── KPIs operativos ──
  const opTop = document.getElementById('dash-rend-op-top');
  const opBot = document.getElementById('dash-rend-op-bot');
  const _EMPTY = '<span style="font-size:14px;color:var(--muted);font-weight:400">Sin datos</span>';
  if (opTop) opTop.innerHTML =
    _KPI('🚛', 'Km recorridos',
      kmTotal>0 ? kmTotal.toLocaleString('es-AR')+' km' : _EMPTY,
      'var(--amber)',
      (kmTotal>0 ? `${logs.length} jornadas` : 'No hay jornadas registradas') + _deltaBadge(kmTotal, kmTotalAnt),
      null,
      kmTotal>0 ? `<span class="kpi-dash-cta-btn" onclick="abrirModalKmRecorridos()">📋 Ver detalle</span>` : null) +
    _KPI('📦', 'Servicios',
      srvs>0 ? String(srvs) : _EMPTY,
      'var(--blue)',
      (srvs>0 ? `en el período <span style="cursor:pointer;color:var(--accent);font-size:10px" onclick="goTo('remitos')">Ver remitos →</span>` : 'No hay servicios registrados') + _deltaBadge(srvs, srvsAnt),
      null) +
    _KPI('⛽', 'KM / Litro',
      kmPorL!=='—' ? kmPorL : _EMPTY,
      'var(--purple)',
      (kmPorL!=='—' ? 'km/l' : 'No hay cargas de combustible') + _deltaBadge(parseFloat(kmPorL), kmPorLAnt),
      null);
  if (opBot) opBot.innerHTML =
    _KPI('📊', 'KM / Jornada',
      kmPorJornada!==null ? String(kmPorJornada) : _EMPTY,
      'var(--green)',
      (kmPorJornada!==null ? `${srvPorJornada} srv/jornada` : 'No hay jornadas registradas') + _deltaBadge(kmPorJornada, kmPorJornadaAnt),
      null) +
    _KPI('📍', 'KM / Viaje',
      kmPorViaje!==null ? String(kmPorViaje) : _EMPTY,
      'var(--green)',
      (kmPorViaje!==null ? 'promedio' : 'No hay servicios con KM') + _deltaBadge(kmPorViaje, kmPorViajeAnt),
      null);

  // ── Gráfico de evolución (modo según filtro Hoy/Semana/Mes) ──
  const buckets = _buildChartBuckets(_rendPeriodo, logs, remitos);
  const canvas  = document.getElementById('dash-evolucion-canvas');
  // typeof Chart: la lib viene de CDN y puede no estar disponible offline
  if (canvas && typeof Chart !== 'undefined') {
    if (_chartEvolucion) { _chartEvolucion.destroy(); _chartEvolucion = null; }
    _chartEvolucion = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: buckets.map(b => b.label),
        datasets: [
          {
            type: 'bar',
            label: 'KM',
            data: buckets.map(b => b.km),
            backgroundColor: buckets.map(b => b.actual ? 'rgba(245,166,35,1)' : 'rgba(245,166,35,0.45)'),
            borderRadius: 4,
            borderSkipped: false,
            yAxisID: 'y',
          },
          {
            type: 'line',
            label: 'Servicios',
            data: buckets.map(b => b.srvs),
            borderColor: '#4ade80',
            backgroundColor: 'rgba(74,222,128,0.12)',
            pointBackgroundColor: '#4ade80',
            pointRadius: 4,
            tension: 0.3,
            yAxisID: 'y1',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            labels: { color: '#6b7280', font: { size: 10 }, boxWidth: 12, padding: 8 },
          },
          tooltip: {
            callbacks: {
              label: ctx => ctx.dataset.label === 'KM'
                ? ctx.parsed.y + ' km'
                : ctx.parsed.y + ' srv',
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: '#6b7280', font: { size: 10 }, maxTicksLimit: 8, maxRotation: 0 },
          },
          y: {
            position: 'left',
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#6b7280', font: { size: 10 }, callback: v => v + ' km' },
            beginAtZero: true,
          },
          y1: {
            position: 'right',
            grid: { display: false },
            ticks: { color: '#4ade80', font: { size: 10 }, stepSize: 1 },
            beginAtZero: true,
          },
        },
      },
    });
  }

  // ── Alertas personales + operativas ──
  const alertaCard = document.getElementById('dash-alertas-pers-card');
  const alertaBody = document.getElementById('dash-alertas-pers');
  if (alertaCard && alertaBody) {
    const persHTML = (alertasPers || []).map(a => {
      const bg = a.sev === 'critico' ? 'var(--red-lo)' : 'rgba(245,158,11,0.10)';
      const bd = a.sev === 'critico' ? 'rgba(231,76,60,0.35)' : 'rgba(245,158,11,0.45)';
      const clr= a.sev === 'critico' ? '#fca5a5' : '#fbbf24';
      const params = JSON.stringify({ target: a.target, tab: a.tab || null, filtro: a.filtro || null }).replace(/"/g,'&quot;');
      return `<div onclick="_dashAlertaGo(${params})" style="cursor:pointer;display:flex;align-items:center;gap:10px;padding:10px 12px;background:${bg};border:1px solid ${bd};border-radius:8px;margin-bottom:6px">
        <div style="font-size:20px;line-height:1">${a.icon}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:12px;font-weight:700;color:${clr}">${a.title}</div>
          <div style="font-size:10px;color:var(--muted);margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${a.detail}</div>
        </div>
        <div style="font-size:11px;color:${clr};font-weight:600">${a.cta} ›</div>
      </div>`;
    }).join('');

    const TIPO = { diferencia_efectivo:'💰 Diferencia de efectivo', gasto_no_registrado:'🧾 Gasto no registrado', sin_rendicion:'⚠ Sin rendición', km_manual: '✏ KM cargado a mano' };
    const opHTML = (alertas || []).map(a =>
      `<div style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;background:var(--red-lo);border:1px solid rgba(231,76,60,0.3);border-radius:7px;margin-bottom:6px">
        <div><div style="font-size:12px;font-weight:600">${TIPO[a.tipo]||a.tipo}</div>
        <div style="font-size:10px;color:var(--muted)">${a.fecha||''}</div></div>
        <div style="font-family:'Bebas Neue';font-size:18px;color:var(--red)">$${_AR(Math.abs(a.diferencia_monto||0))}</div>
      </div>`
    ).join('');

    if (!persHTML && !opHTML) {
      alertaCard.style.display = 'none';
    } else {
      alertaCard.style.display = '';
      alertaBody.innerHTML = persHTML + opHTML;
    }
  }
}

function _dashAlertaGo(opts) {
  if (!opts || !opts.target) return;
  if (opts.target === 'documentos' && opts.tab) _docTabActivo = opts.tab;
  if (opts.target === 'remitos' && opts.filtro) {
    try { filtroEstado = opts.filtro; } catch(e) {}
    if (typeof aplicarFiltrosRemitos === 'function') setTimeout(aplicarFiltrosRemitos, 100);
  }
  goTo(opts.target);
}

function _periodoLabel(p) {
  if (p === '1m')  return '1 mes';
  if (p === '3m')  return '3 meses';
  if (p === '12m') return '12 meses';
  if (p === 'año') return 'este año';
  return '6 meses';
}

function _periodoDesde(p) {
  const now = new Date();
  if (p === '1m')  { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); return d.toISOString().slice(0, 10); }
  if (p === '3m')  { const d = new Date(now.getFullYear(), now.getMonth() - 2, 1); return d.toISOString().slice(0, 10); }
  if (p === '12m') { const d = new Date(now.getFullYear(), now.getMonth() - 11, 1); return d.toISOString().slice(0, 10); }
  if (p === 'año') { return `${now.getFullYear()}-01-01`; }
  // default 6m
  const d = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  return d.toISOString().slice(0, 10);
}

function openModal(id) {
  const m = document.getElementById(id);
 if (!m) {
    console.error(`🚨 ERROR CRÍTICO UI: Intentaste abrir el modal '${id}' pero no existe en el HTML.`);
    return;
  }
  m.classList.add('open');
  if (m.classList.contains('modal-overlay')) m.style.display = 'flex';
  document.body.style.overflow = 'hidden';

  // Inyectar fecha/hora actual automáticamente en modales de Control del Camión
  const now  = new Date();
  const hoy  = now.toISOString().slice(0,10);
  const hora = now.toTimeString().slice(0,5);

  const autoDateFields = {
    'modal-service-log':  ['sl-fecha'],
    'modal-plan':         [],
    'modal-combustible':  [],
  };

  if (autoDateFields[id] !== undefined) {
    autoDateFields[id].forEach(fieldId => {
      const el = document.getElementById(fieldId);
      if (el && !el.value) el.value = hoy;
    });
  }

  // Fecha+hora en remito nuevo
  if (id === 'modal-nueva-jornada') {
    const fd = document.getElementById('nj-fecha');
    const fh = document.getElementById('nj-hora');
    if (fd && !fd.value) fd.value = hoy;
    if (fh && !fh.value) fh.value = hora;
    kmInicioExcepcion = false;
  }
  if (id === 'modal-cerrar-jornada') {
    const fh = document.getElementById('cj-hora');
    if (fh) fh.value = hora; // siempre pone la hora actual
  }
}

// Close on backdrop click
document.querySelectorAll('.modal-backdrop').forEach(m => {
  m.addEventListener('click', e => { if (e.target === m && !MODALES_SIN_TOQUE_AFUERA.includes(m.id)) closeModal(m.id); });
});


// ── INPUT SANITIZERS ────────────────────────────
function sanitizeDecimal(input) {
  let v = input.value.replace(/[^0-9.,]/g, '').replace(',', '.');
  const parts = v.split('.');
  if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
  input.value = v;
}
function sanitizeInt(input) {
  input.value = input.value.replace(/[^0-9]/g, '');
}

// ── MODAL INLINE ERROR ──────────────────────────
// opts.fijo: el mensaje queda hasta que se corrige (sin borrado a los 3 s ni aviso flotante sobre los botones).
function _modalError(id, msg, opts) {
  const el = document.getElementById(id);
  if (!el) return;
  clearTimeout(el._autoClearTimer);
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
  if (msg && !opts?.fijo) {
    if (typeof operationFeedback === 'function') operationFeedback('Revisá los datos', msg, 'error', 2800);
    el._autoClearTimer = setTimeout(() => {
      el.textContent = '';
      el.style.display = 'none';
    }, 3000);
  }
}

function operationFeedback(title, message, type='success', duration=2200) {
  let modal = document.getElementById('operation-feedback');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'operation-feedback';
    modal.className = 'operation-feedback';
    modal.setAttribute('role','status');
    modal.setAttribute('aria-live','assertive');
    document.body.appendChild(modal);
  }
  clearTimeout(modal._closeTimer);
  modal.className = `operation-feedback ${type} is-visible`;
  modal.innerHTML = `<div><span>${type==='success'?'✓':'!'}</span><strong>${title}</strong><small>${message}</small></div>`;
  modal._closeTimer = setTimeout(() => modal.classList.remove('is-visible'), Math.min(3000, Math.max(800, duration)));
}

// Confirmación de archivo — misma tilde que usan jornadas y servicios. Bajar un
// Excel o subir un adjunto no puede quedar mudo: el navegador no avisa nada y
// el usuario se queda sin saber si el archivo salió.
function confirmarDescarga(nombreArchivo, detalle = '') {
  operationFeedback('Descarga lista', detalle ? `${nombreArchivo} · ${detalle}` : nombreArchivo, 'success', 2400);
}

function confirmarSubida(nombreArchivo, detalle = '') {
  operationFeedback('Archivo subido', detalle ? `${nombreArchivo} · ${detalle}` : nombreArchivo, 'success', 2400);
}

// ── TOAST ─────────────────────────────────────
function toast(msg, type='success', duration=3000) {
  const icons = { success:'✅', error:'❌', info:'💡' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${icons[type]}</span><span>${msg}</span>`;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => el.remove(), duration);
}

// ── SIMULA FOTO CARGADA ────────────────────────
function simFoto(boxId, statusId) {
  const box = document.getElementById(boxId);
  const status = document.getElementById(statusId);
  const icon = box.querySelector('[id$="-icon"], .pu-icon');
  if (!box || !status) return;
  box.style.borderColor = 'var(--green)';
  box.style.background  = 'var(--green-lo)';
  status.textContent = '✅ Foto cargada correctamente';
  status.style.color = 'var(--green)';
  if (icon) icon.textContent = '✅';
}

// ── WIRE UP BOTONES ───────────────────────────
// Registro diario

function wireButtons() {
  // 1. Limpieza de botones con atributos inline viejos
  const btnNJ = document.querySelector('button[onclick*="Jornada iniciada"]');
  if (btnNJ) { 
    btnNJ.removeAttribute('onclick'); 
    btnNJ.onclick = () => openModal('modal-nueva-jornada'); 
  }

  const btnCJ = document.querySelector('button[onclick*="Jornada cerrada"]');
  if (btnCJ) { 
    btnCJ.removeAttribute('onclick'); 
    btnCJ.onclick = () => openModal('modal-cerrar-jornada'); 
  }

  // 2. Diccionario de Acciones (Evita los múltiples IFs)
  // Mapeamos el texto exacto con la función que debe ejecutar
  const actionMap = {
    '+ Agregar viaje':     () => openModal('modal-agregar-viaje'),
    '+ Nuevo plan':        () => openPlanModal(),
    '+ Registrar service': () => openServiceModal(),
    '+ Agregar service':   () => openServiceModal(),
    '+ Nuevo registro':    () => openModal('modal-nuevo-registro')
  };

  // 3. Recorremos los botones una sola vez
  document.querySelectorAll('button').forEach(btn => {
    const text = btn.textContent.trim();

    // Si el texto del botón existe en nuestro diccionario, asignamos la acción
    if (actionMap[text]) {
      btn.onclick = actionMap[text];
    }

    // 4. Caso Especial: Prevención de Conflictos para Combustible
    if (text === '+ Cargar') {
      // Usamos .closest() para asegurarnos de que NO estamos afectando 
      // al botón de la nueva pantalla de Documentación.
      if (!btn.closest('#screen-documentos')) {
        btn.onclick = () => openFuelModal();
      }
    }
  });
} 

// ── GUARDAR — JORNADA ─────────────────────────
function guardarNuevaJornada() {
  const km = document.getElementById('nj-km')?.value;
  const camion = document.getElementById('nj-camion');
  const hora = document.getElementById('nj-hora')?.value || new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
  if (!km) { toast('Ingresá el kilometraje inicial', 'error'); return; }
  closeModal('modal-nueva-jornada');

  // Update alert strip
  const strip = document.querySelector('.alert-strip.ok span:nth-child(2)');
  if (strip) strip.innerHTML = `<b>Jornada activa</b> — Iniciada a las ${hora}. Camión: ${camion?.options[camion.selectedIndex]?.text?.split('·')[0]?.trim() || ''}`;

  // Add "Abierta" row to historial (not servicios del día)
  const tbody = document.getElementById('tbody-historial-jornadas');
  if (tbody) {
    const today = new Date().toLocaleDateString('es-AR',{weekday:'short',day:'numeric',month:'short'});
    const existingToday = tbody.querySelector('tr[data-today]');
    if (!existingToday) {
      const tr = document.createElement('tr');
      tr.setAttribute('data-today','1');
      tr.setAttribute('data-km-inicio', km);
      tr.innerHTML = `
        <td><b>${today}</b> <span class="pill pill-blue" style="font-size:8px;padding:2px 5px">Hoy</span></td>
        <td style="font-family:'DM Mono'">${parseInt(km).toLocaleString('es-AR')}</td>
        <td style="font-family:'DM Mono'">—</td>
        <td><span style="font-family:'DM Mono';color:var(--muted)">En curso</span></td>
        <td>—</td>
        <td><span class="pill pill-muted">No</span></td>
        <td><span class="pill pill-amber">Abierta</span></td>`;
      tbody.insertBefore(tr, tbody.firstChild);
    }
  }
  toast(`Jornada iniciada · KM: ${parseInt(km).toLocaleString('es-AR')}`, 'success');
}

function calcKmRecorridos() {
  const kmFinal = parseInt(document.getElementById('cj-km')?.value) || 0;
  const kmInicio = 182340;
  const diff = kmFinal - kmInicio;
  const el = document.getElementById('cj-km-calc');
  if (el) {
    el.textContent = diff > 0 ? `+${diff.toLocaleString('es-AR')} km` : '— km';
    el.style.color = diff > 0 ? 'var(--amber)' : 'var(--muted)';
  }
}

function guardarCerrarJornada() {
  const kmFinal = document.getElementById('cj-km')?.value;
  if (!kmFinal) { toast('Ingresá el kilometraje final', 'error'); return; }
  closeModal('modal-cerrar-jornada');

  const tbody = document.getElementById('tbody-historial-jornadas');
  if (tbody) {
    // Try to find and update existing "today" row first
    const existingRow = tbody.querySelector('tr[data-today]');
    const kmInicio = existingRow ? parseInt(existingRow.getAttribute('data-km-inicio')) || 182340 : 182340;
    const diff = parseInt(kmFinal) - kmInicio;
    const horas = document.getElementById('cj-hora')?.value || '—';
    const today = new Date().toLocaleDateString('es-AR',{weekday:'short',day:'numeric',month:'short'});

    if (existingRow) {
      existingRow.innerHTML = `
        <td><b>${today}</b> <span class="pill pill-blue" style="font-size:8px;padding:2px 5px">Hoy</span></td>
        <td style="font-family:'DM Mono'">${kmInicio.toLocaleString('es-AR')}</td>
        <td style="font-family:'DM Mono'">${parseInt(kmFinal).toLocaleString('es-AR')}</td>
        <td><span style="font-family:'DM Mono';color:var(--amber);font-weight:600">${diff > 0 ? diff.toLocaleString('es-AR') : '—'} km</span></td>
        <td>${horas} hs</td>
        <td><span class="pill pill-muted">No</span></td>
        <td><span class="pill pill-green">Cerrada</span></td>`;
      existingRow.removeAttribute('data-today');
    } else {
      // No open row — just insert a new closed one
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><b>${today}</b></td>
        <td style="font-family:'DM Mono'">${kmInicio.toLocaleString('es-AR')}</td>
        <td style="font-family:'DM Mono'">${parseInt(kmFinal).toLocaleString('es-AR')}</td>
        <td><span style="font-family:'DM Mono';color:var(--amber);font-weight:600">${diff > 0 ? diff.toLocaleString('es-AR') : '—'} km</span></td>
        <td>${horas} hs</td>
        <td><span class="pill pill-muted">No</span></td>
        <td><span class="pill pill-green">Cerrada</span></td>`;
      tbody.insertBefore(tr, tbody.firstChild);
    }
  }
  // Update alert strip
  const strip = document.querySelector('.alert-strip.ok');
  if (strip) {
    strip.className = 'alert-strip warn mb16';
    strip.innerHTML = `<span>ℹ</span><span>No hay jornada activa hoy. <b>Iniciá una nueva jornada</b> para comenzar.</span>`;
  }
  toast('Jornada cerrada y guardada correctamente', 'success');
}

// ── GUARDAR — VIAJE ───────────────────────────
function guardarViaje() {
  const origen  = document.getElementById('av-origen')?.value.trim();
  const destino = document.getElementById('av-destino')?.value.trim();
  const nroSrv  = document.getElementById('av-nro-srv')?.value.trim() || '—';
  const patente = (document.getElementById('av-patente')?.value.trim() || '—').toUpperCase();
  const tipo    = document.getElementById('av-tipo-srv')?.value || 'Servicio';
  const km      = document.getElementById('av-km')?.value || '—';
  const salida  = document.getElementById('av-salida')?.value || new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});

  if (!origen || !destino) { toast('Completá origen y destino', 'error'); return; }
  closeModal('modal-agregar-viaje');

  // → Tabla Servicios del día
  const tbody = document.querySelector('#tabla-viajes tbody');
  if (tbody) {
    const num = String(tbody.rows.length + 1).padStart(2,'0');
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="color:var(--muted);font-family:'DM Mono'">${num}</td>
      <td><span style="font-family:'DM Mono';color:var(--amber);font-size:11px">${nroSrv}</span></td>
      <td><span style="font-family:'DM Mono';font-weight:600">${patente}</span></td>
      <td><span class="pill pill-blue">${tipo}</span></td>
      <td>${origen}</td>
      <td>${destino}</td>
      <td style="font-family:'DM Mono'">${salida}</td>
      <td><span style="font-family:'DM Mono';color:var(--amber)">${km !== '—' ? km+' km' : '—'}</span></td>
      <td><span class="pill pill-green">✓ Completado</span></td>`;
    tbody.appendChild(tr);
    const counter = document.getElementById('viajes-counter');
    if (counter) counter.textContent = `${tbody.rows.length} servicios registrados`;
  }

  // → Historial de jornadas (misma lógica que al guardar remito)
  if (km !== '—') {
    const tbodyH = document.getElementById('tbody-historial-jornadas');
    if (tbodyH) {
      const today = new Date().toLocaleDateString('es-AR',{weekday:'short',day:'numeric',month:'short'});
      const existingRow = tbodyH.querySelector('tr[data-today]');
      if (existingRow) {
        const kmCell = existingRow.querySelector('td:nth-child(4) span');
        if (kmCell) {
          const prev = parseInt(kmCell.textContent.replace(/\D/g,'')) || 0;
          kmCell.textContent = (prev + parseInt(km)) + ' km';
        }
      } else {
        const tr = document.createElement('tr');
        tr.setAttribute('data-today','1');
        tr.innerHTML = `
          <td><b>${today}</b> <span class="pill pill-blue" style="font-size:8px;padding:2px 5px">Hoy</span></td>
          <td style="font-family:'DM Mono'">182.340</td>
          <td style="font-family:'DM Mono'">—</td>
          <td><span style="font-family:'DM Mono';color:var(--amber);font-weight:600">${km} km</span></td>
          <td>—</td>
          <td><span class="pill pill-muted">No</span></td>
          <td><span class="pill pill-amber">Abierta</span></td>`;
        tbodyH.insertBefore(tr, tbodyH.firstChild);
      }
    }
  }

  // Reset fields
  ['av-origen','av-destino','av-km','av-notas','av-nro-srv','av-patente'].forEach(id => {
    const el = document.getElementById(id); if(el) el.value='';
  });
  toast(`Servicio ${origen} → ${destino} agregado`, 'success');
}

// carga extra toggle in viaje modal (legacy - kept for compat)
const _avCargaTipo = document.getElementById('av-carga-tipo');
if (_avCargaTipo) _avCargaTipo.addEventListener('change', function(e) {
  const val  = e.target.value;
  const cont = document.getElementById('av-carga-extra-container');
  if (cont) cont.style.display = val === 'con carga' ? 'block' : 'none';
});
// ── MÓDULO CAMIÓN ─────────────────────────────
let _truckActual        = null;
let _camionCombustible  = [];
let _camionPlanes       = [];
let _camionHistorial    = [];
let _camionLogDate      = null;
let _flotaAdmin         = [];
let _camionVistaAdmin   = 'flota'; // 'flota' | 'detalle'

// ── FASE 3 OFFLINE: banner reutilizable de "datos guardados" ─────────────────
function _formatearGuardadoAt(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Inserta (o actualiza) un banner chico arriba del contenido del contenedor.
// Desaparece solo cuando el render online vuelve a pintar la pantalla
// (los online-paths llaman a quitarBannerOffline).
function mostrarBannerOffline(contenedorId, guardadoAt) {
  try {
    const cont = document.getElementById(contenedorId);
    if (!cont) return;
    const id = 'offline-banner-' + contenedorId;
    let banner = document.getElementById(id);
    if (!banner) {
      banner = document.createElement('div');
      banner.id = id;
      banner.className = 'offline-banner';
      cont.insertBefore(banner, cont.firstChild);
    }
    const cuando = _formatearGuardadoAt(guardadoAt);
    banner.textContent = cuando
      ? `📴 Sin conexión — estás viendo datos guardados el ${cuando}`
      : '📴 Sin conexión — estás viendo datos guardados';
  } catch (e) { /* no crítico */ }
}

function quitarBannerOffline(contenedorId) {
  const banner = document.getElementById('offline-banner-' + contenedorId);
  if (banner) banner.remove();
}

// Mensaje amable para pantallas sin caché (nunca pantalla rota)
function _htmlOfflineSinDatos() {
  return `<div class="card" style="text-align:center;padding:30px;color:var(--muted)">
    <div style="font-size:28px;margin-bottom:8px">📴</div>
    <div style="font-size:13px">Sin conexión y sin datos guardados de esta pantalla</div>
    <div style="font-size:11px;margin-top:6px">Se va a actualizar cuando vuelva la señal</div>
  </div>`;
}

async function cargarScreenCamion() {
  const esAdmin = PERFIL_USUARIO?.roles?.name === 'administracion' ||
                  PERFIL_USUARIO?.roles?.name === 'supervision';

  // Botón "Reportar incidente" — solo para el chofer
  const incQuickCam = document.getElementById('camion-incidente-quick');
  if (incQuickCam) incQuickCam.style.display = esAdmin ? 'none' : '';

  // Admin/supervisor: siempre arrancan en vista flota global
  if (esAdmin) {
    _truckActual       = null;
    _camionCombustible = [];
    _camionPlanes      = [];
    _camionHistorial   = [];
    _camionLogDate     = null;
    _camionVistaAdmin  = 'flota';
    await _renderCamionFlotaAdmin();
    return;
  }

  const truckId   = _jornadasAbiertasCache?.[0]?.truck_id  || null;
  const truckData = _jornadasAbiertasCache?.[0]?.trucks     || null;
  _camionLogDate  = _jornadasAbiertasCache?.[0]?.log_date   || null;

  if (!truckId) {
    // Sin jornada abierta conocida. Si además estamos offline, la falta de
    // jornada puede ser solo falta de señal → mostrar la última foto conocida.
    if (!navigator.onLine && typeof obCacheGet === 'function') {
      let cacheado = null;
      try { cacheado = await obCacheGet('camion_chofer'); } catch (e) { /* no crítico */ }
      if (cacheado?.data) {
        _renderCamionChoferDatos(cacheado.data);
        mostrarBannerOffline('camion-cards-container', cacheado.guardadoAt);
        return;
      }
      _renderCamionOfflineSinDatos();
      return;
    }
    _truckActual       = null;
    _camionCombustible = [];
    _camionPlanes      = [];
    _camionHistorial   = [];
    _renderCamionSinJornada();
    return;
  }

  const jActiva = _jornadasAbiertasCache?.[0] || {};
  const fnOnline = async () => {
    const [combustible, services, planes] = await Promise.all([
      cargarCombustible(truckId),
      cargarHistorialServices(truckId),
      cargarPlanesDetalleOptimizados(truckId),
    ]);
    return {
      truckId,
      truckData:     truckData || null,
      logDate:       _camionLogDate,
      jActiva:       { km_inicio: jActiva.km_inicio ?? null, km_final: jActiva.km_final ?? null },
      combustible:   combustible || [],
      services:      services || [],
      planes:        planes || [],
    };
  };

  let lectura = { data: null, deCache: true, guardadoAt: null };
  try {
    lectura = typeof obLecturaConCache === 'function'
      ? await obLecturaConCache('camion_chofer', fnOnline)
      : { data: await fnOnline(), deCache: false, guardadoAt: null };
  } catch (e) {
    console.error('cargarScreenCamion:', e);
  }

  if (!lectura.data) { _renderCamionOfflineSinDatos(); return; }
  _renderCamionChoferDatos(lectura.data);
  if (lectura.deCache) mostrarBannerOffline('camion-cards-container', lectura.guardadoAt);
  else quitarBannerOffline('camion-cards-container');
}

// Render del control de camión del chofer a partir de un paquete de datos
// (viene fresco de Supabase o de la caché offline — misma forma en ambos casos).
function _renderCamionChoferDatos(d) {
  _truckActual   = { truck_id: d.truckId, ...(d.truckData || {}) };
  _camionLogDate = d.logDate || null;

  const set     = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  const nombre  = `${d.truckData?.brand || ''} ${d.truckData?.model || ''}`.trim() || '—';
  const patente = d.truckData?.plate || '—';
  const kmFallback = d.jActiva?.km_final ?? d.jActiva?.km_inicio ?? null;
  const kmRaw   = _truckActual.current_km ?? kmFallback;
  const km      = kmRaw != null ? Number(kmRaw).toLocaleString('es-AR') : null;
  set('camion-nombre',  nombre.toUpperCase());
  set('camion-detalle', `Patente: ${patente}`);
  set('camion-km-pill', km != null ? `${km} km actuales` : '— km actuales');
  set('camion-sec-sub', `${nombre} · ${patente}`);
  const statusPill = document.getElementById('camion-status-pill');
  if (statusPill) {
    statusPill.textContent = '● Activo';
    statusPill.className = 'pill pill-green';
  }

  _camionCombustible = _camionLogDate
    ? (d.combustible || []).filter(r => r.fuel_date >= _camionLogDate)
    : (d.combustible || []);
  _camionPlanes      = d.planes || [];
  _camionHistorial   = d.services || [];

  _renderCamionCards();
  _volverCamionMain();
}

// Offline sin caché: mensaje amable en lugar de pantalla rota
function _renderCamionOfflineSinDatos() {
  window.AuxiliosTruckUI?.clear();
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  ['camion-nombre','camion-detalle','camion-sec-sub'].forEach(id => set(id, '—'));
  set('camion-km-pill', '— km');
  const pill = document.getElementById('camion-next-service-pill');
  if (pill) pill.style.display = 'none';
  const statusPill = document.getElementById('camion-status-pill');
  if (statusPill) {
    statusPill.textContent = '📴 Sin conexión';
    statusPill.className = 'pill pill-muted';
  }
  const cont = document.getElementById('camion-cards-container');
  if (cont) cont.innerHTML = _htmlOfflineSinDatos();
  _volverCamionMain();
}

function _renderCamionSinJornada() {
  window.AuxiliosTruckUI?.clear();
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  ['camion-nombre','camion-detalle','camion-sec-sub'].forEach(id => set(id, '—'));
  set('camion-km-pill', '— km');
  const pill = document.getElementById('camion-next-service-pill');
  if (pill) pill.style.display = 'none';
  const statusPill = document.getElementById('camion-status-pill');
  if (statusPill) {
    statusPill.textContent = '○ Sin jornada';
    statusPill.className = 'pill pill-muted';
  }
  const cont = document.getElementById('camion-cards-container');
  if (cont) cont.innerHTML = `
    <div class="card" style="text-align:center;padding:30px;color:var(--muted)">
      <div style="margin-bottom:16px">Iniciá una jornada para ver el camión activo</div>
      <button class="btn btn-primary" onclick="abrirModalNuevaJornada()">Iniciar jornada</button>
      ${PERFIL_USUARIO?.roles?.name === 'chofer' && window.AuxHistorialCargas ? `<button type="button" class="hc-entrada" onclick="_abrirSubCamion('camion-sub-combustible')">Ver mis cargas de combustible</button>` : ''}
    </div>`;
  _volverCamionMain();
}

// ── Control del camión · Administración y Supervisión ──
// La flota (tabla) está en fleet-control-v1.js y el detalle de cada móvil en
// fleet-truck-detail-v1.js. Estas dos funciones quedan como punto de entrada.
async function _renderCamionFlotaAdmin() {
  window.AuxiliosTruckUI?.clear();
  if (window.AuxiliosControlFlota) return window.AuxiliosControlFlota.renderFlota();
}

async function _abrirCamionDetalleAdmin(truckId) {
  if (window.AuxiliosDetalleCamion) return window.AuxiliosDetalleCamion.abrir(truckId);
}

function _renderCamionCards() {
  const cont = document.getElementById('camion-cards-container');
  if (!cont) return;

  if (PERFIL_USUARIO?.roles?.name === 'chofer' && _truckActual?.truck_id && window.AuxiliosTruckUI) {
    const journey = _jornadasAbiertasCache?.[0];
    const logId = journey?.truck_id === _truckActual.truck_id ? journey.log_id : null;
    const driverId = typeof USUARIO_ACTUAL !== 'undefined' ? USUARIO_ACTUAL?.id : null;
    window.AuxiliosTruckUI.render(cont, {
      identity: String(driverId || '') + ':' + String(logId || '') + ':' + String(_truckActual.truck_id),
      truck: {..._truckActual, current_km: _truckActual.current_km ?? journey?.km_inicio ?? null},
      logDate: _camionLogDate,
      fuel: _camionCombustible,
      plans: _camionPlanes,
      loadReports: async () => {
        // Reports belong to this driver's current journey, not the entire fleet.
        if (!logId || !driverId || String(logId).startsWith('TMP-')) return [];
        const {data,error} = await _db.from('incidents')
          .select('incident_id,type,severity,description,location,created_at_device,received_at,created_at')
          .eq('driver_id',driverId).eq('log_id',logId)
          .order('created_at_device',{ascending:false}).limit(50);
        if (error) throw error;
        return data || [];
      }
    });
    return;
  }

  const esChofer = PERFIL_USUARIO?.roles?.name === 'chofer';

  // ── Estado Combustible ──
  const totalLitros = _camionCombustible.reduce((s, r) => s + (r.liters || 0), 0);
  const totalPesos  = _camionCombustible.reduce((s, r) => s + (r.total_cost || 0), 0);
  const combStatus  = _camionCombustible.length
    ? (esChofer
        ? `${_camionCombustible.length} carga${_camionCombustible.length > 1 ? 's' : ''} · ${_L(totalLitros)} L`
        : `${_L(totalLitros)} L · ${totalPesos.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })}`)
    : 'Sin cargas esta jornada';
  const combColor = _camionCombustible.length ? '#4ade80' : 'var(--muted)';

  // ── Estado Mantenimiento: el plan más urgente ──
  // El más urgente por km o por horas de motor (urgencia = restante / intervalo)
  const planUrgente = (_camionPlanes || [])
    .filter(p => p.plan_estado && p.plan_estado !== '_error')
    .sort((a, b) => (a.urgencia ?? Infinity) - (b.urgencia ?? Infinity))[0];
  const estadoLabel = { al_dia: '✓ Al día', proximo: '⚠ Próximo', vencido: '✕ Vencido', sin_registro: '— Sin ejecución', sin_odometro: '— Sin odómetro', sin_horas: '— Sin horas actuales' };
  const mantCritico = planUrgente && planUrgente.plan_estado === 'vencido';
  const mantAlerta  = planUrgente && !mantCritico && (planUrgente.plan_estado === 'proximo'
    || (planUrgente.manda === 'km' && planUrgente.km_restantes != null && planUrgente.km_restantes <= 1000));
  const mantStatus  = planUrgente
    ? `${estadoLabel[planUrgente.plan_estado] || ''} · ${planUrgente.name}`
    : (_camionPlanes.length ? 'Al día' : 'Sin planes');
  const mantColor   = mantCritico ? '#ef4444' : mantAlerta ? '#f59e0b' : '#4ade80';

  const mkCard = (icon, title, status, statusColor, borderColor, actionLabel, actionBg, actionFg, actionFn, subId) => `
    <div class="camion-module-card" style="border-left-color:${borderColor}">
      <span class="camion-card-icon">${icon}</span>
      <div class="camion-card-info">
        <div class="camion-card-title">${title}</div>
        <div class="camion-card-status" style="color:${statusColor}">${status}</div>
      </div>
      <div class="camion-card-actions">
        <button class="btn-camion-action"
          style="background:${actionBg};color:${actionFg}"
          onclick="${actionFn}">${actionLabel}</button>
        <button class="btn-camion-ver" onclick="_abrirSubCamion('${subId}')">Ver →</button>
      </div>
    </div>`;

  // Sólo el chofer ve estas tarjetas: Administración y Supervisión usan el detalle nuevo.
  let html = '';
  html += mkCard('⛽','Combustible', combStatus, combColor,'#3b82f6',
    '+ Cargar','#3b82f6','#fff','openFuelModal()','camion-sub-combustible');
  html += mkCard('🔩','Mantenimiento', mantStatus, mantColor,'#4ade80',
    '+ Registrar','#4ade80','#000','registrarArregloCamion()','camion-sub-mantenimiento');
  cont.innerHTML = html;
}

const _CAMION_SUBS = [
  'camion-sub-combustible',
  'camion-sub-mantenimiento',
];

function _volverCamionMain() {
  _CAMION_SUBS.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  const main = document.getElementById('camion-main-view');
  if (main) main.style.display = '';
}

function _abrirSubCamion(subId) {
  const main = document.getElementById('camion-main-view');
  if (main) main.style.display = 'none';
  _CAMION_SUBS.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  const target = document.getElementById(subId);
  if (target) target.style.display = '';

  if (subId === 'camion-sub-combustible')   _renderSubCombustible();
  if (subId === 'camion-sub-mantenimiento') _renderSubMantenimiento();
}

/* Después de asignar o quitar un plan, registrar un service o cerrar la jornada:
   Administración y Supervisión recargan el detalle del móvil si está abierto; el
   chofer, sus tarjetas y la sub-pantalla de mantenimiento. */
async function _refrescarPlanesCamion(kmOverride = null) {
  if (!_truckActual?.truck_id) return;
  const rol = PERFIL_USUARIO?.roles?.name;
  if (rol === 'administracion' || rol === 'supervision') {
    if (window.AuxiliosDetalleCamion?.abierto?.() === _truckActual.truck_id) await window.AuxiliosDetalleCamion.recargar();
    return;
  }
  const [planes, services] = await Promise.all([
    cargarPlanesDetalleOptimizados(_truckActual.truck_id, kmOverride),
    cargarHistorialServices(_truckActual.truck_id),
  ]);
  _camionPlanes    = Array.isArray(planes) ? planes : [];
  _camionHistorial = services || [];
  if (document.getElementById('screen-camion')?.classList.contains('active')) {
    _renderCamionCards();
    if (document.getElementById('camion-sub-mantenimiento')?.style.display !== 'none') _renderSubMantenimiento();
  }
}

function _renderSubCombustible() {
  const body = document.getElementById('camion-sub-combustible-body');
  if (!body) return;
  // El chofer ve todas sus cargas, mes por mes (historial-cargas-v1.js).
  if (PERFIL_USUARIO?.roles?.name === 'chofer' && window.AuxHistorialCargas) return window.AuxHistorialCargas.render(body);

  const esChofer    = PERFIL_USUARIO?.roles?.name === 'chofer';
  const totalLitros = _camionCombustible.reduce((s, r) => s + (r.liters || 0), 0);
  const totalPesos  = _camionCombustible.reduce((s, r) => s + (r.total_cost || 0), 0);

  const summaryPesos = esChofer ? '' : `
    <div class="camion-summary-item">
      <div class="camion-summary-label">Total $</div>
      <div class="camion-summary-value" style="color:#4ade80">
        ${totalPesos.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })}
      </div>
    </div>`;

  body.innerHTML = `
    <div class="camion-summary-row">
      <div class="camion-summary-item">
        <div class="camion-summary-label">Litros</div>
        <div class="camion-summary-value">${_L(totalLitros)} L</div>
      </div>
      ${summaryPesos}
      <div class="camion-summary-item">
        <div class="camion-summary-label">Cargas</div>
        <div class="camion-summary-value">${_camionCombustible.length}</div>
      </div>
    </div>
    <div class="card-label" style="margin-bottom:8px">Cargas de esta jornada</div>
    <div class="card">${_renderCombustibleList(_camionCombustible, esChofer)}</div>
    <div style="color:var(--muted);font-size:10px;text-align:center;margin-top:8px">
      Solo se muestran cargas de la jornada activa
    </div>`;
}

function _renderCombustibleList(data, esChofer) {
  const canEditFuel = PERFIL_USUARIO?.roles?.name === 'administracion';
  const payIcons = { efectivo: '💵', transferencia: '🏦', app: '📱', tarjeta: '💳' };
  if (!data.length) return `
    <div style="text-align:center;color:var(--muted);padding:20px">
      Sin cargas registradas en esta jornada
    </div>`;
  return `<table class="data-table" style="width:100%">
    <thead>
      <tr>
        <th>Fecha</th>
        <th>Litros</th>
        ${esChofer ? '' : '<th>Total</th>'}
        <th>Pago</th>
        ${canEditFuel ? '<th>Acciones</th>' : ''}
      </tr>
    </thead>
    <tbody>
      ${data.map(r => {
        const fecha = new Date(r.fuel_date + 'T12:00:00')
          .toLocaleDateString('es-AR', { day: '2-digit', month: 'short' });
        const total = Number(r.total_cost || 0)
          .toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
        return `<tr>
          <td>${payIcons[r.payment_method] || '💵'} ${fecha}</td>
          <td style="font-family:'DM Mono'">${_L(r.liters)} L</td>
          ${esChofer ? '' : `<td style="font-family:'DM Mono';color:var(--amber)">${total}</td>`}
          <td style="font-size:11px;color:var(--muted)">${r.payment_app || r.payment_method || '—'}</td>
        ${canEditFuel ? `<td><button class="btn btn-ghost" onclick="editarCargaCombustibleAdmin(${Number(r.fuel_id)})">Editar</button></td>` : ''}
        </tr>`;
      }).join('')}
    </tbody>
  </table>`;
}

// Mantenimiento v2 (maintenance-v2.js): el chofer carga cualquier arreglo del camión con la ficha estándar.
function registrarArregloCamion() {
  if (!_truckActual?.truck_id) { toast('No hay un camión activo para esta jornada', 'error'); return; }
  if (window.AuxMantenimiento?.nuevo) return window.AuxMantenimiento.nuevo({ truck_id: _truckActual.truck_id, lockTruck: true });
  return openServiceModal();
}

function _bloqueArreglosCamion() {
  if (!window.AuxMantenimiento?.renderTruckList || !_truckActual?.truck_id) return '';
  return `<div class="mtto-truck-block">
      <div class="mtto-truck-block-head"><h4>Arreglos del camión</h4>
        <button type="button" class="ax-btn ax-btn-sm ax-btn-primary" onclick="registrarArregloCamion()">+ Registrar arreglo</button></div>
      <div id="camion-sub-arreglos-list"></div>
    </div>`;
}

function _pintarArreglosCamion() {
  const el = document.getElementById('camion-sub-arreglos-list');
  if (el && window.AuxMantenimiento?.renderTruckList) window.AuxMantenimiento.renderTruckList(el, _truckActual.truck_id, { limit: 20 });
}

function _renderSubMantenimiento() {
  const body = document.getElementById('camion-sub-mantenimiento-body');
  if (!body) return;

  if (!_camionPlanes?.length) {
    body.innerHTML = `
      <div class="card" style="text-align:center;padding:30px;color:var(--muted)">
        Sin planes de service asignados a este camión
      </div>` + _bloqueArreglosCamion();
    _pintarArreglosCamion();
    return;
  }

  const estadoColor = {
    al_dia: 'var(--green)', proximo: 'var(--amber)', vencido: 'var(--red)',
    sin_registro: 'var(--muted)', sin_odometro: 'var(--muted)', sin_horas: 'var(--muted)',
  };
  const estadoLabel = {
    al_dia: '✓ Al día', proximo: '⚠ Próximo', vencido: '✕ Vencido',
    sin_registro: '— Sin ejecución', sin_odometro: '— Sin odómetro', sin_horas: '— Sin horas actuales',
  };

  const planesHtml = _camionPlanes.map(p => {
    const estado   = p.plan_estado || 'sin_registro';
    const color    = estadoColor[estado];
    const label    = estadoLabel[estado];
    // Por km, por horas de motor o por los dos (manda lo que vence primero)
    const cadencia = [
      p.usa_km !== false && p.interval_km ? `${p.interval_km.toLocaleString('es-AR')} km` : '',
      p.usa_horas && p.interval_hours ? `${p.interval_hours.toLocaleString('es-AR')} h de motor` : '',
    ].filter(Boolean);
    const kmInfo   = cadencia.length
      ? `Cada <b style="color:var(--amber);font-family:'DM Mono'">${cadencia.join(' o ')}</b>${cadencia.length > 1 ? ' · lo que llegue primero' : ''}`
      : '';
    const nextDue  = textoProximoService(p) || '—';
    const restante = _escHtml(textoRestanteService(p))
      + (p.usa_horas && p.current_hours == null ? ' · sin horas actuales del camión' : '');
    const progreso = avanceService(p);
    return `
      <div style="background:var(--bg);border:1px solid var(--border);border-radius:8px;
        padding:14px 16px;margin-bottom:10px">
        <div style="display:flex;align-items:flex-start;gap:12px">
          <div style="width:36px;height:36px;border-radius:8px;background:var(--amber-lo);
            display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0">🔧</div>
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap">
              <span style="font-size:13px;font-weight:600">${p.name}</span>
              <span style="font-size:10px;padding:2px 8px;border-radius:20px;
                background:${color}22;color:${color};font-weight:600">${label}</span>
            </div>
            <div style="font-size:10px;color:var(--muted);margin-bottom:6px">${kmInfo}</div>
            <div style="background:var(--border);border-radius:3px;height:4px;overflow:hidden;margin-bottom:6px">
              <div style="width:${progreso}%;height:100%;background:${color};border-radius:3px"></div>
            </div>
            <div style="font-size:9px;color:var(--muted)">PRÓXIMO VENCIMIENTO</div>
            <div style="font-family:'DM Mono';font-size:14px;font-weight:700;color:${color}">${nextDue}</div>
            ${restante ? `<div style="font-size:10px;color:var(--muted)">${restante}</div>` : ''}
          </div>
        </div>
      </div>`;
  }).join('');

  const histHtml = _camionHistorial.length ? `
    <div class="card-label" style="margin:16px 0 8px">Historial</div>
    <div class="card">
      <table class="data-table">
        <thead><tr><th>Fecha</th><th>Service</th><th>KM</th></tr></thead>
        <tbody>
          ${_camionHistorial.slice(0, 5).map(s => {
            const fecha = new Date(s.performed_at + 'T12:00:00')
              .toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' });
            return `<tr>
              <td>${fecha}</td>
              <td style="font-weight:600">${s.master_service_plans?.name || '—'}</td>
              <td style="font-family:'DM Mono'">${(s.km_at_service || 0).toLocaleString('es-AR')} km</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>` : '';

  // Con Mantenimiento v2 el historial sale de los arreglos (los services anteriores ya están migrados).
  const arreglos = _bloqueArreglosCamion();
  body.innerHTML = planesHtml + (arreglos || histHtml);
  if (arreglos) _pintarArreglosCamion();
}

function renderCombustible(data) {
  const tbody = document.getElementById('tbody-combustible');
  if (!tbody) return;
  if (!data?.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px">Sin cargas registradas</td></tr>';
    return;
  }
  const payIcons  = { efectivo:'💵', transferencia:'🏦', app:'📱', tarjeta:'💳' };
  const payColors = { efectivo:'var(--green)', transferencia:'var(--blue)', app:'var(--cyan)', tarjeta:'var(--purple)' };
  const payLabels = { efectivo:'Efectivo', transferencia:'Transfer.', app:'App', tarjeta:'Tarjeta' };

  tbody.innerHTML = data.map(r => {
    const fecha  = new Date(r.fuel_date + 'T12:00:00').toLocaleDateString('es-AR', { day:'2-digit', month:'short' });
    const total  = Number(r.total_cost || 0).toLocaleString('es-AR', { style:'currency', currency:'ARS', maximumFractionDigits:0 });
    const precio = Number(r.price_per_liter || 0).toLocaleString('es-AR', { style:'currency', currency:'ARS', maximumFractionDigits:0 });
    const method = r.payment_method || 'efectivo';
    const appTag = r.payment_app ? `<div style="font-size:9px;color:var(--muted)">${r.payment_app}</div>` : '';
    return `<tr>
      <td>${fecha}</td>
      <td style="font-family:'DM Mono'">${_L(r.liters)} L</td>
      <td style="font-family:'DM Mono'">${precio}</td>
      <td style="font-family:'DM Mono';color:var(--amber)">${total}</td>
      <td><div style="display:flex;align-items:center;gap:5px">
        <span style="font-size:14px">${payIcons[method] || '💵'}</span>
        <div><div style="font-size:11px;font-weight:600;color:${payColors[method]}">${payLabels[method]}</div>${appTag}</div>
      </div></td>
    </tr>`;
  }).join('');
}

// ── OFFLINE — HANDLERS DEL OUTBOX (offline.js) ─────────────────────────
// Reproducen contra Supabase las operaciones encoladas sin señal.
// offline.js se carga ANTES que sigma.js, así que obRegistrarHandler existe.
if (typeof obRegistrarHandler === 'function') {

  // Apertura de jornada: sube la foto del odómetro guardada localmente y
  // reusa iniciarJornada() real. Devuelve el log_id real para remapear TMP-*.
  // Idempotente: si un intento anterior ya insertó la jornada (mismo
  // driver + created_at_device) pero se perdió el idmap, devuelve el log_id
  // existente sin volver a insertar.
  obRegistrarHandler('jornada_abrir', async (payload, blobs) => {
    if (payload.createdAtDevice) {
      const { data: previas } = await _db
        .from('daily_logs')
        .select('log_id')
        .eq('driver_id', USUARIO_ACTUAL.id)
        .eq('created_at_device', payload.createdAtDevice)
        .limit(1);
      if (previas && previas.length) {
        const logIdExistente = previas[0].log_id;
        if (String(_jornadaActivaLocal?.log_id || '').startsWith('TMP-')) {
          _jornadaActivaLocal.log_id = logIdExistente;
          try { localStorage.setItem('sigma_jornada_activa', JSON.stringify(_jornadaActivaLocal)); } catch (e) { /* no crítico */ }
        }
        return { realId: logIdExistente };
      }
    }
    if (blobs && blobs.foto_km_inicio) {
      payload.fotoKmInicio = await subirFotoOdometro(blobs.foto_km_inicio, 'inicio', payload.truckId);
    }
    const res = await iniciarJornada(payload);
    if (!res || !res.success) throw new Error(res?.error || 'No se pudo abrir la jornada');
    // Si la jornada activa local sigue siendo la provisoria, actualizarla con el id real
    if (String(_jornadaActivaLocal?.log_id || '').startsWith('TMP-')) {
      _jornadaActivaLocal.log_id = res.data.log_id;
      try { localStorage.setItem('sigma_jornada_activa', JSON.stringify(_jornadaActivaLocal)); } catch (e) { /* no crítico */ }
    }
    return { realId: res.data.log_id };
  });

  // Cierre de jornada: reusa cerrarJornada() real (que también sube el Blob
  // de la foto final y actualiza trucks.current_km — no se duplica lógica).
  // El log_id TMP-* ya llega remapeado por obSync.
  obRegistrarHandler('jornada_cerrar', async (payload, blobs) => {
    const { logId, ...datos } = payload;
    if (blobs && blobs.foto_km_final) datos.fotoKmFinal = blobs.foto_km_final;
    const ok = await cerrarJornada(logId, datos);
    if (!ok) throw new Error('No se pudo cerrar la jornada en el servidor');
    return {};
  });

  // Rendición de efectivo: mismo POST a la edge function que el flujo online.
  // Idempotente: si ya hay una rendición para ese log_id (un intento anterior
  // llegó al servidor), no vuelve a postear.
  obRegistrarHandler('rendicion', async (payload) => {
    if (payload.log_id) {
      const { data: previas } = await _db
        .from('rendicion_cierre')
        .select('log_id')
        .eq('log_id', payload.log_id)
        .neq('estado', 'rechazado')
        .limit(1);
      if (previas && previas.length) return {};
    }
    const json = await _postRendicion(payload);
    if (json && json.alerta_generada && typeof toast === 'function') {
      toast('Rendición registrada — se generó una alerta por diferencia de efectivo', 'warning');
    }
    return {};
  });

  // Remito pendiente: mismo upsert idempotente que el flujo online
  // (el nro_remito viene del talonario físico → replayable sin duplicar).
  obRegistrarHandler('remito_pendiente', async (payload, blobs) => {
    const remito = { ...payload };
    const addonFileMap = Array.isArray(remito.remito_addon_file_map) ? remito.remito_addon_file_map : [];
    delete remito.remito_addon_file_map;
    if (remito.addons_version === 2 && addonFileMap.length && window.AuxiliosRemitoAddonsV2) {
      const addonPayload = await window.AuxiliosRemitoAddonsV2.uploadEvidence({
        payload: {
          addons_version: 2,
          tolls: remito.tolls || [],
          excesses: remito.excesses || [],
          evidence: remito.evidence || [],
          customer_collections: remito.customer_collections || null,
          customer_payment: remito.customer_payment || null,
        },
        files: addonFileMap.map(item => ({ ...item, file: blobs?.[item.blob_field] })).filter(item => item.file),
      }, _remitoEvidenceToken(remito.client_operation_id || remito.nro_remito));
      remito.evidence = addonPayload.evidence;
    }
    if (remito.operator_service_id && typeof guardarRemitoVinculado === 'function') {
      const linked = await guardarRemitoVinculado(remito, remito.operator_service_id);
      return { realId: linked?.remito_id || null };
    }
    if (remito.document_source === 'driver_ad_hoc' && typeof guardarRemitoAdHoc === 'function') {
      const intake = await guardarRemitoAdHoc(remito);
      return { realId: intake?.remito_id || null };
    }
    const { data, error } = await _db.from('remitos')
      .upsert(remito, { onConflict: 'nro_remito' })
      .select('remito_id')
      .single();
    if (error) throw new Error(error.message);
    return { realId: data?.remito_id || null };
  });

  // Remito completo (wizard con firma y fotos hecho offline): sube los blobs
  // y hace el mismo upsert idempotente por nro_remito que el flujo online.
  obRegistrarHandler('remito_completo', async (payload, blobs) => {
    const remito = { ...payload };
    const uploads = [];
    const operationToken = _remitoEvidenceToken(remito.client_operation_id || remito.nro_remito);
    try {
      const addonFileMap = Array.isArray(remito.remito_addon_file_map) ? remito.remito_addon_file_map : [];
      delete remito.remito_addon_file_map;
      if (remito.addons_version === 2 && window.AuxiliosRemitoAddonsV2) {
        const addonPayload = await window.AuxiliosRemitoAddonsV2.uploadEvidence({
          payload: {
            addons_version: 2,
            tolls: remito.tolls || [],
            excesses: remito.excesses || [],
            evidence: remito.evidence || [],
            customer_collections: remito.customer_collections || null,
          customer_payment: remito.customer_payment || null,
          },
          files: addonFileMap.map(item => ({ ...item, file: blobs?.[item.blob_field] })).filter(item => item.file),
        }, operationToken);
        remito.evidence = addonPayload.evidence;
        (addonPayload.evidence || []).forEach(item => uploads.push({
          bucket: 'remito-evidence-v2', path: item.storage_path, url: null,
        }));
      }
      if (blobs) {
        const fotoUrls = [];
        for (const [campo, blob] of Object.entries(blobs)) {
          if (campo === 'firma' || campo.startsWith('addon_')) continue;
          const nombre = `${remito.nro_remito}_${operationToken}_${campo}.jpg`;
          const { error: ue } = await _db.storage.from('remitos').upload(nombre, blob, { upsert: true });
          if (ue) throw new Error('No se pudo subir una foto: ' + ue.message);
          const url = _db.storage.from('remitos').getPublicUrl(nombre).data.publicUrl;
          fotoUrls.push(url);
          uploads.push({ bucket: 'remitos', path: nombre, url });
        }
        if (fotoUrls.length) remito.foto_urls = fotoUrls;
        if (blobs.firma) {
          const path = _nombreFirmaStorage(remito.nro_remito, operationToken);
          const url = await _subirFirmaStorage(blobs.firma, remito.nro_remito, operationToken);
          if (!url) throw new Error('No se pudo subir la firma al almacenamiento');
          remito.firma_imagen_url = url;
          uploads.push({ bucket: 'firmas', path, url });
        }
      }
      if (remito.operator_service_id && typeof guardarRemitoVinculado === 'function') {
        const linked = await guardarRemitoVinculado(remito, remito.operator_service_id);
        return { realId: linked?.remito_id || null };
      }
      if (remito.document_source === 'driver_ad_hoc' && typeof guardarRemitoAdHoc === 'function') {
        const intake = await guardarRemitoAdHoc(remito);
        return { realId: intake?.remito_id || null };
      }
      const { tolls, excesses, evidence, customer_collections, customer_payment, addons_version, ...legacyRemito } = remito;
      const { data, error } = await _db.from('remitos')
        .upsert(legacyRemito, { onConflict: 'nro_remito' })
        .select('remito_id')
        .single();
      if (error) throw new Error(error.message);
      return { realId: data?.remito_id || null };
    } catch (error) {
      if (uploads.length && typeof limpiarEvidenciaRemitoFallido === 'function') {
        await limpiarEvidenciaRemitoFallido({
          nroRemito: remito.nro_remito,
          clientOperationId: remito.client_operation_id || null,
          uploads,
        });
      }
      throw error;
    }
  });

  // Firma de remito: sube el blob de la firma al bucket 'firmas' con el mismo
  // naming del flujo online y actualiza el remito por nro_remito. La 'edicion'
  // viaja en el payload y se agrega al historial recién al sincronizar (el
  // historial existente no se puede leer offline).
  obRegistrarHandler('remito_firmar', async (payload, blobs) => {
    const { nro_remito, edicion, operator_service_id, driver_intake_id, client_operation_id, document_source, ...campos } = payload;

    let firmaUrl = null;
    if (blobs && blobs.firma) {
      firmaUrl = await _subirFirmaStorage(blobs.firma, nro_remito);
      if (!firmaUrl) throw new Error('No se pudo subir la firma al almacenamiento');
    }

    const { data: remitoActual } = await _db
      .from('remitos')
      .select('historial_ediciones,operator_service_id,driver_intake_id,client_operation_id,document_source')
      .eq('nro_remito', nro_remito)
      .single();
    const historial = Array.isArray(remitoActual?.historial_ediciones)
      ? remitoActual.historial_ediciones
      : [];
    if (edicion) historial.push(edicion);

    const serviceId = operator_service_id || remitoActual?.operator_service_id || null;
    if (serviceId && typeof guardarRemitoVinculado === 'function') {
      const linked = await guardarRemitoVinculado({
        nro_remito,
        ...campos,
        firma_imagen_url: firmaUrl,
        operator_service_id: serviceId,
        client_operation_id: client_operation_id || remitoActual?.client_operation_id || null,
      }, serviceId);
      return { realId: linked?.remito_id || null };
    }

    const adHoc = document_source === 'driver_ad_hoc'
      || !!driver_intake_id
      || remitoActual?.document_source === 'driver_ad_hoc'
      || !!remitoActual?.driver_intake_id;
    if (adHoc && typeof guardarRemitoAdHoc === 'function') {
      const intake = await guardarRemitoAdHoc({
        nro_remito,
        ...campos,
        firma_imagen_url: firmaUrl,
        driver_intake_id: driver_intake_id || remitoActual?.driver_intake_id || null,
        client_operation_id: client_operation_id || remitoActual?.client_operation_id || null,
        document_source: 'driver_ad_hoc',
      });
      return { realId: intake?.remito_id || null };
    }

    const { data: actualizados, error } = await _db.from('remitos')
      .update({ ...campos, firma_imagen_url: firmaUrl, historial_ediciones: historial })
      .eq('nro_remito', nro_remito)
      .select('remito_id');
    if (error) throw new Error(error.message);
    // 0 filas afectadas = el remito no existe en el servidor: NO dar por
    // sincronizada la firma (quedaría borrada en silencio). La op queda en
    // error y la firma se conserva para reintento.
    if (!actualizados || actualizados.length === 0) {
      throw new Error(`El remito N° ${nro_remito} no existe todavía en el servidor`);
    }
    return {};
  });

  // Carga de combustible: reusa registrarCombustible() (supabase.js). El
  // log_id TMP-* ya llega remapeado por obSync.
  // Idempotente: si un intento anterior ya insertó la carga (mismo camión +
  // created_at_device), no vuelve a insertar.
  // Si la op trae la foto del ticket (obligatoria desde 2026-11), se sube después de la carga;
  // si falla, la op queda en error y el reintento encuentra la carga y vuelve a subir sólo el ticket.
  obRegistrarHandler('fuel', async (payload, blobs) => {
    const { ticket_name, ...datos } = payload || {};
    let fuelId = null, ticketPath = null;
    if (datos.created_at_device) {
      const { data: previas, error: errPrevias } = await _db
        .from('fuel_records')
        .select('fuel_id,ticket_path')
        .eq('truck_id', datos.truck_id)
        .eq('created_at_device', datos.created_at_device)
        .limit(1);
      if (errPrevias) throw _fuelErrorTransitorio(new Error(errPrevias.message));
      if (previas && previas.length) { fuelId = previas[0].fuel_id; ticketPath = previas[0].ticket_path; }
    }
    if (!fuelId) {
      const res = await registrarCombustible(datos, { limiteMs: 30000 });
      if (!res || !res.ok) throw _fuelErrorTransitorio(new Error(res?.errorMsg || 'No se pudo registrar la carga de combustible'), res?.isValidation === false);
      fuelId = res.data?.fuel_id;
    }
    const blob = blobs && blobs.ticket;
    if (blob && fuelId && !ticketPath && window.AuxFuelTickets) {
      const file = blob instanceof File ? blob : new File([blob], ticket_name || 'ticket.jpg', { type: blob.type || 'image/jpeg' });
      try { await _conLimite(AuxFuelTickets.attach(fuelId, file), 90000); }
      catch (e) { throw _fuelErrorTransitorio(e instanceof Error ? e : new Error(e?.message || String(e))); }
    }
    return {};
  });

  // Control de neumáticos: ya no se pide (2026-12-07), pero este handler queda para que se
  // sincronicen los controles que hayan quedado en la cola de un teléfono. Reusa registrarControlNeumaticos().
  // El log_id TMP-* ya llega remapeado por obSync (dependeDe).
  // Idempotencia: tire_checks NO tiene created_at_device. Clave elegida:
  //   - con jornada → log_id + check_date (hay a lo sumo un control por jornada
  //     y por día; el log_id remapeado es estable entre reintentos);
  //   - sin jornada → truck_id + check_date + log_id NULL (un control "suelto"
  //     por camión y día alcanza para no duplicar reintentos).
  obRegistrarHandler('tire_check', async (payload) => {
    // Si el remap no ocurrió (op sin dependeDe o idmap perdido), un TMP-*
    // rompería el insert: se guarda sin vínculo a la jornada.
    if (_logIdEsTemporal(payload.log_id)) payload.log_id = null;
    try {
      let q = _db.from('tire_checks')
        .select('check_id')
        .eq('check_date', payload.check_date)
        .limit(1);
      q = (payload.log_id != null)
        ? q.eq('log_id', payload.log_id)
        : q.eq('truck_id', payload.truck_id).is('log_id', null);
      const { data: previas } = await q;
      if (previas && previas.length) return {}; // ya sincronizado por un intento anterior
    } catch (e) { /* si el pre-chequeo falla, se intenta el insert igual */ }
    const ok = await registrarControlNeumaticos(payload);
    if (!ok) throw new Error('No se pudo registrar el control de neumáticos');
    return {};
  });

  // Incidente reportado offline desde el modal de incidentes (guardarIncidente
  // encola {tipo:'incidente', payload, blobs:{foto_0..foto_2}, dependeDe: log_id
  // TMP-*} con created_at_device capturado al momento del reporte).
  // Idempotencia: driver_id + created_at_device (columna existente en incidents).
  obRegistrarHandler('incidente', async (payload, blobs) => {
    if (payload.created_at_device && payload.driver_id) {
      const { data: previas } = await _db
        .from('incidents')
        .select('incident_id')
        .eq('driver_id', payload.driver_id)
        .eq('created_at_device', payload.created_at_device)
        .limit(1);
      if (previas && previas.length) return {}; // ya sincronizado por un intento anterior
    }
    const incidente = { ...payload };
    // Fotos guardadas offline → subirlas recién al sincronizar (mismo patrón que remito_completo)
    if (blobs) {
      const fotoUrls = Array.isArray(incidente.photo_urls) ? [...incidente.photo_urls] : [];
      for (const [campo, blob] of Object.entries(blobs)) {
        if (!blob) continue;
        const nombre = `incidente_${payload.driver_id || 'sin-chofer'}_${Date.now()}_${campo}.jpg`;
        const { error: ue } = await _db.storage.from('remitos').upload(nombre, blob, { upsert: true });
        if (ue) throw new Error('No se pudo subir una foto del incidente: ' + ue.message);
        fotoUrls.push(_db.storage.from('remitos').getPublicUrl(nombre).data.publicUrl);
      }
      if (fotoUrls.length) incidente.photo_urls = fotoUrls;
    }
    // Un log_id TMP-* sin remapear rompería el insert: se guarda sin vínculo
    if (_logIdEsTemporal(incidente.log_id)) incidente.log_id = null;
    const { error } = await _db.from('incidents').insert(incidente);
    if (error) throw new Error(error.message);
    return {};
  });
}

// Mapa en memoria nro_remito → tempId de la op 'remito_pendiente' encolada,
// para que la firma offline del mismo nro dependa de esa op (no hay id real).
let _obRemitoTemp = {};

// ¿El log_id es un id provisorio del outbox (jornada abierta offline aún sin
// sincronizar)? Esos valores NO sirven para queries contra Supabase.
function _logIdEsTemporal(v) {
  return typeof v === 'string' && v.startsWith('TMP-');
}

// Intenta resolver un log_id TMP-* al id real vía el idmap del outbox.
// Devuelve el id real si ya sincronizó, o el mismo valor si sigue provisorio.
async function _resolverLogIdLocal(v) {
  if (!_logIdEsTemporal(v)) return v;
  try {
    if (typeof obResolverRef === 'function') {
      const real = await obResolverRef(v);
      if (real) return real;
    }
  } catch (e) { /* no crítico */ }
  return v;
}

// ── OFFLINE — ESTADO DE CONEXIÓN (OCR) ────────
window.addEventListener('offline', _actualizarEstadoConexion);
window.addEventListener('online',  _actualizarEstadoConexion);

function _actualizarEstadoConexion() {
  if (typeof _fuelBusy !== 'undefined' && _fuelBusy) return;
  const btn   = document.getElementById('cb-scan-btn');
  const label = document.getElementById('cb-scan-label');
  if (!btn || !label) return;
  // Sin señal no se puede leer el ticket, pero la foto es obligatoria: se saca igual y se sube al volver la señal.
  btn.disabled      = false;
  btn.style.opacity = '1';
  _fuelTicketEstado();
}

// Remarca el campo que falta (borde rojo) y lo trae a la vista; null limpia todas las marcas.
function _fuelMarcar(id) {
  document.querySelectorAll('#modal-combustible .is-missing').forEach(el => { el.classList.remove('is-missing'); el.removeAttribute('aria-invalid'); });
  if (!id) return;
  const el = id === 'cb-pay' ? document.querySelector('#modal-combustible .fuel-pay') : document.getElementById(id);
  if (!el) return;
  const box = el.closest?.('.fuel-field, .fuel-date') || el;
  box.classList?.add('is-missing');
  if (el.setAttribute) el.setAttribute('aria-invalid', 'true');
  try { box.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); } catch (e) { /* no crítico */ }
  if (el.tagName === 'INPUT' && el.type !== 'file') { try { el.focus({ preventScroll: true }); } catch (e) { /* no crítico */ } }
}
// Al corregir un campo marcado, se le saca la marca.
// Los mensajes del modal quedan fijos hasta que se toca un campo.
document.addEventListener('input', e => { if (e.target?.closest?.('#modal-combustible')) { _modalError('cb-error', ''); if (e.target.id === 'cb-fecha') _fuelFechaElegida = true; _fuelBorradorGuardar(); } });
document.addEventListener('input', e => { const f = e.target?.closest?.('#modal-combustible .is-missing'); if (f) { f.classList.remove('is-missing'); e.target.removeAttribute('aria-invalid'); } });
document.addEventListener('click', e => { const f = e.target?.closest?.('#modal-combustible .fuel-pay.is-missing, #modal-combustible #cb-app-select.is-missing'); if (f) f.classList.remove('is-missing'); });

// Muestra si el ticket ya está adjunto. El ticket es obligatorio para guardar la carga.
function _fuelTicketEstado() {
  const btn   = document.getElementById('cb-scan-btn');
  const label = document.getElementById('cb-scan-label');
  const hint  = document.getElementById('cb-scan-hint');
  const file  = typeof window !== 'undefined' ? window._fuelTicketFile : null;
  if (btn) btn.classList.toggle('is-attached', !!file);
  if (label) label.textContent = file ? 'Ticket adjunto · cambiar foto' : (navigator.onLine ? 'Escanear ticket' : 'Sacar foto del ticket');
  if (hint) hint.textContent = file
    ? 'La foto se guarda con la carga'
    : (navigator.onLine ? 'Sin ticket no se puede guardar. Completamos los datos por vos.' : 'Sin señal: sacá la foto igual, se sube cuando vuelva');
  if (typeof window !== 'undefined') { window.AuxLectura?.ticket(file, _fuelBusy === 'scan'); window.AuxCargaCampos?.pintar(); }
}

// El ticket que se sube: la versión liviana en JPEG (la misma que se lee). La original (2 a 5 MB) sólo
// si el teléfono no la pudo achicar o si ya pesaba menos.
function _fuelTicketArchivo(file, base64) {
  if (base64) {
    const bin = atob(base64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (!(file?.type === 'image/jpeg' && file.size <= bytes.length)) return new File([bytes], 'ticket.jpg', { type: 'image/jpeg' });
  }
  try {
    if (window.AuxFuelTickets?.checkFile) { window.AuxFuelTickets.checkFile(file); return file; }
    if (file && /^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type || '') && file.size <= 10 * 1024 * 1024) return file;
  } catch (e) { /* formato o peso no admitido */ }
  return null;
}

// Fecha de hoy en Argentina (toISOString da UTC: desde las 21 h ya es el día siguiente).
function _fuelHoy() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// Corta la espera si la red no responde. El trabajo original sigue, pero su resultado ya no se usa.
function _conLimite(promesa, ms) {
  let t;
  return Promise.race([promesa, new Promise((_, rechazar) => { t = setTimeout(() => rechazar(new Error('La red tardó demasiado')), ms); })]).finally(() => clearTimeout(t));
}

// Errores de red: se reintentan solos desde la cola. Los de validación quedan en error, a la vista.
function _fuelEsErrorDeRed(msg) {
  return !navigator.onLine || /failed to fetch|networkerror|network request|load failed|abort|timeout|timed out|tardó demasiado|fetch failed/i.test(String(msg || ''));
}
function _fuelErrorTransitorio(err, forzar) {
  if (forzar || _fuelEsErrorDeRed(err?.message)) err.transitorio = true;
  return err;
}

// ── OFFLINE — MIGRACIÓN ONE-SHOT DE LA COLA VIEJA DE COMBUSTIBLE ───────
// Mueve los registros que quedaron en la DB vieja SigmaOfflineDB/fuel_queue
// al outbox unificado (ops tipo 'fuel') y borra la DB vieja.
async function _migrarFuelQueueVieja() {
  try {
    // Si el navegador soporta listar DBs, evitar crear la vieja al abrirla
    if (typeof indexedDB.databases === 'function') {
      const dbs = await indexedDB.databases();
      if (!dbs.some(d => d.name === 'SigmaOfflineDB')) return;
    }
    const dbVieja = await new Promise((resolve, reject) => {
      const req = indexedDB.open('SigmaOfflineDB');
      req.onsuccess = () => resolve(req.result);
      req.onerror   = () => reject(req.error);
    });
    let registros = [];
    if (dbVieja.objectStoreNames.contains('fuel_queue')) {
      registros = await new Promise((resolve, reject) => {
        const req = dbVieja.transaction('fuel_queue', 'readonly').objectStore('fuel_queue').getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror   = () => reject(req.error);
      });
    }
    dbVieja.close();
    for (const registro of registros) {
      const { id, _savedAt, _syncError, _errorMsg, ...payload } = registro;
      await obAdd({
        tipo: 'fuel',
        payload,
        dependeDe: String(payload.log_id || '').startsWith('TMP-') ? payload.log_id : null
      });
    }
    indexedDB.deleteDatabase('SigmaOfflineDB');
    if (registros.length) {
      console.log(`[outbox] ${registros.length} carga(s) de combustible migradas de la cola vieja`);
    }
  } catch (err) {
    console.error('[outbox] Error migrando la cola vieja de combustible:', err);
  }
}

// ── OFFLINE — COLA UNIFICADA (UI del outbox) ──────────────────────────
const _OB_ETIQUETAS = {
  jornada_abrir:    () => '🚚 Inicio de jornada',
  jornada_cerrar:   () => '🏁 Cierre de jornada',
  remito_pendiente: p  => `🧾 Remito N° ${p?.nro_remito || '—'}`,
  remito_firmar:    p  => `✍ Firma remito N° ${p?.nro_remito || '—'}`,
  fuel:             () => '⛽ Carga de combustible',
  rendicion:        () => '💵 Rendición',
  tire_check:       () => '🛞 Control de gomas',
  incidente:        () => '⚠ Incidente'
};

async function abrirColaOffline() {
  await _renderColaOffline();
  openModal('modal-offline-queue');
}

async function _renderColaOffline() {
  const lista = document.getElementById('offline-queue-lista');
  if (!lista) return;

  let ops = [];
  try { ops = await obPendientes(); } catch (e) { /* DB no disponible */ }

  if (!ops.length) {
    lista.innerHTML = '<div style="text-align:center;color:var(--muted);padding:20px">Sin operaciones pendientes</div>';
    return;
  }

  lista.innerHTML = ops.map(op => {
    const etiqueta = (_OB_ETIQUETAS[op.tipo] || (() => op.tipo))(op.payload);
    const fecha = op.createdAt
      ? new Date(op.createdAt).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
      : '—';
    const tieneError = op.estado === 'error';

    const pillColor = tieneError ? 'var(--red)' : 'var(--blue)';
    const pillLabel = tieneError ? '⚠ Error' : '⏳ Pendiente';
    const errorMsg  = tieneError ? `<div style="font-size:10px;color:var(--red);margin-top:4px">${op.errorMsg || 'Error al sincronizar'}</div>` : '';

    const btnReintentar = tieneError
      ? `<button onclick="reintentarOpOffline(${op.id})" class="btn btn-primary" style="font-size:11px;padding:5px 12px">↻ Reintentar</button>`
      : '';
    const acciones = `<div style="display:flex;gap:6px;margin-top:10px">
         ${btnReintentar}
         <button onclick="eliminarOpOffline(${op.id})" class="btn btn-ghost" style="font-size:11px;padding:5px 12px;color:var(--red)">🗑 Eliminar</button>
       </div>`;

    return `<div style="background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:12px 14px;margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:4px">
        <div style="font-size:12px;font-weight:600">${etiqueta}</div>
        <span style="font-size:10px;padding:2px 8px;border-radius:20px;background:${pillColor}22;color:${pillColor};font-weight:600;flex-shrink:0">${pillLabel}</span>
      </div>
      <div style="font-size:11px;color:var(--muted)">${fecha}</div>
      ${errorMsg}
      ${acciones}
    </div>`;
  }).join('');
}

async function reintentarOpOffline(id) {
  await obReintentar(id);
  await _renderColaOffline();
}

async function eliminarOpOffline(id) {
  if (!confirm('¿Eliminar esta operación? Los datos se pierden y no se puede deshacer.')) return;
  await obEliminar(id);
  await _renderColaOffline();
}

// ── OFFLINE — INDICADOR FLOTANTE ──────────────────────────────────────
window.addEventListener('outbox-changed', () => {
  _renderIndicadorOffline();
  // Si la cola está abierta, refrescarla en vivo
  const modal = document.getElementById('modal-offline-queue');
  if (modal && modal.classList.contains('open')) _renderColaOffline();
});
window.addEventListener('online',  _renderIndicadorOffline);
window.addEventListener('offline', _renderIndicadorOffline);

async function _renderIndicadorOffline() {
  const indicador = document.getElementById('offline-indicator');
  const badgeText = document.getElementById('offline-badge-text');
  const btnSync   = document.getElementById('btn-sync-manual');
  if (btnSync) btnSync.disabled = !navigator.onLine;
  if (!indicador) return;

  let ops = [];
  try { ops = await obPendientes(); } catch (e) { /* DB no disponible */ }

  if (!ops.length) {
    indicador.style.display = 'none';
    return;
  }

  const conError   = ops.filter(o => o.estado === 'error').length;
  const pendientes = ops.length - conError;
  const partes     = [];
  if (pendientes > 0) partes.push(`${pendientes} pendiente${pendientes > 1 ? 's' : ''}`);
  if (conError   > 0) partes.push(`${conError} con error`);

  indicador.style.display    = 'flex';
  indicador.style.background = conError > 0 ? 'var(--red)' : 'var(--amber)';
  indicador.style.color      = conError > 0 ? '#fff'       : '#000';
  if (badgeText) badgeText.textContent = partes.join(' · ');
}

// ── LECTOR DE TICKET OCR ──────────────────────
// El ticket es obligatorio: la foto queda adjunta aunque no se pueda leer (sin señal o ilegible).
// Los números se leen con AuxFuelNumbers (fuel-numbers-v1.js): «1.234,50», «45,320» y «123.456 km»
// no pierden miles ni decimales, y litros × precio se cruza con el total del ticket.
// ── BORRADOR DE LA CARGA ──────────────────────
// Con poca memoria, Android cierra la página mientras la cámara está abierta: al volver, la app arranca
// de cero y el formulario desaparece. Lo escrito queda en localStorage (se graba al instante, antes de abrir
// la cámara) y la foto en IndexedDB; al reiniciar, la carga se vuelve a abrir sola (fuelRetomarBorrador).
const FUEL_BORRADOR = 'auxilios.combustible.borrador.v1';
const FUEL_BORRADOR_FOTO = 'combustible_borrador_foto';
const FUEL_BORRADOR_MS = 60 * 60 * 1000;
const FUEL_BORRADOR_CAMPOS = ['litros', 'precio', 'km', 'estacion', 'fecha'];

function _fuelBorradorLeer() {
  try {
    const b = JSON.parse(localStorage.getItem(FUEL_BORRADOR) || 'null');
    if (!b) return null;
    const vigente = Date.now() - b.at < FUEL_BORRADOR_MS && b.user === (USUARIO_ACTUAL?.id || null);
    if (!vigente) { _fuelBorradorBorrar(); return null; }
    return b;
  } catch (e) { return null; }
}

// foto: el ticket recién adjuntado. esperando: 'camara' o 'galeria' mientras el chofer está fuera de la app.
function _fuelBorradorGuardar({ foto = null, esperando = null } = {}) {
  if (!document.getElementById('modal-combustible')?.classList?.contains('open') || !_truckActual?.truck_id) return;
  const campos = {};
  FUEL_BORRADOR_CAMPOS.forEach(k => { campos[k] = document.getElementById('cb-' + k)?.value || ''; });
  try {
    localStorage.setItem(FUEL_BORRADOR, JSON.stringify({
      user: USUARIO_ACTUAL?.id || null, truck_id: _truckActual.truck_id, at: Date.now(), clave: _fuelCreatedAtDevice,
      campos, pago: selectedPayMethod, app: selectedApp, fechaElegida: _fuelFechaElegida,
      foto: !!window._fuelTicketFile, esperando,
    }));
  } catch (e) { /* sin espacio: se sigue sin borrador */ }
  if (foto && typeof obCacheSet === 'function') void obCacheSet(FUEL_BORRADOR_FOTO, { clave: _fuelCreatedAtDevice, foto });
}

function _fuelBorradorBorrar() {
  try { localStorage.removeItem(FUEL_BORRADOR); } catch (e) { /* no crítico */ }
  if (typeof obCacheSet === 'function') void obCacheSet(FUEL_BORRADOR_FOTO, null);
}

// Cerrar con la X descarta la carga; si la app se cierra sola, el borrador queda.
function cerrarCombustible() {
  _fuelBorradorBorrar();
  closeModal('modal-combustible');
}

async function _fuelBorradorAplicar(b) {
  if (!b || Number(b.truck_id) !== Number(_truckActual?.truck_id)) return;
  _fuelCreatedAtDevice = b.clave || _fuelCreatedAtDevice; // misma clave: si ya se había guardado, no se duplica
  FUEL_BORRADOR_CAMPOS.forEach(k => { const el = document.getElementById('cb-' + k); if (el) el.value = b.campos?.[k] || ''; });
  _fuelFechaElegida = !!b.fechaElegida;
  if (b.pago) selectPayBtn('cb', b.pago);
  if (b.pago === 'app' && b.app) {
    const btn = [...document.querySelectorAll('#cb-app-select .app-btn2')].find(el => el.textContent.trim() === b.app);
    if (btn) selectAppBtn(btn, b.app);
  }
  calcCombTotal();
  const clave = _fuelCreatedAtDevice;
  if (b.foto && typeof obCacheGet === 'function') {
    const guardada = (await obCacheGet(FUEL_BORRADOR_FOTO))?.data;
    if (clave !== _fuelCreatedAtDevice || window._fuelTicketFile || _fuelBusy) return; // el chofer ya siguió con otra foto
    if (guardada?.foto && guardada.clave === clave) window._fuelTicketFile = guardada.foto;
    _fuelTicketEstado();
  }
  const status = document.getElementById('cb-scan-status');
  if (!status) return;
  status.textContent = window._fuelTicketFile
    ? 'La app se reinició, pero recuperamos la foto y lo que habías cargado. Completá lo que falte y guardá.'
    : b.esperando === 'camara'
      ? 'El teléfono cerró la app al abrir la cámara y la foto no llegó. Sacá la foto con la cámara del teléfono y después tocá «Elegir una foto de la galería».'
      : 'Recuperamos lo que habías cargado. Falta la foto del ticket.';
  Object.assign(status.style, { display: 'block', color: 'var(--amber)', background: 'var(--amber-lo)', border: '1px solid var(--amber)' });
}

// La llama inicializarApp() (supabase.js) al arrancar con un chofer.
async function fuelRetomarBorrador() {
  const b = _fuelBorradorLeer();
  if (!b) return;
  goTo('camion'); // carga _truckActual
  for (let i = 0; i < 60; i++) {
    if (Number(_truckActual?.truck_id) === Number(b.truck_id)) break;
    await new Promise(r => setTimeout(r, 250));
  }
  if (Number(_truckActual?.truck_id) !== Number(b.truck_id)) return; // otra jornada u otro camión
  if (!document.getElementById('screen-camion')?.classList.contains('active') || document.querySelector('.modal-backdrop.open')) return;
  openFuelModal();
}

document.addEventListener('click', e => {
  if (!e.target?.closest?.('#modal-combustible') || !document.getElementById('modal-combustible').classList.contains('open')) return;
  const esperando = e.target.closest('#cb-scan-btn, #cb-ticket-input') ? 'camara' : e.target.closest('#cb-galeria-btn, #cb-ticket-galeria') ? 'galeria' : null;
  _fuelBorradorGuardar({ esperando });
});

// La foto se saca con la cámara de la app (ticket-camera-v1.js) para no salir de AuxiliOS.
// En un navegador que no la permite se abre la del teléfono, como antes.
async function abrirCamaraTicket() {
  if (_fuelBusy) return;
  const delTelefono = () => document.getElementById('cb-ticket-input').click();
  if (!window.AuxCamara?.disponible()) { delTelefono(); return; }
  const foto = await window.AuxCamara.abrir({ destino: document.getElementById('cb-scan-btn').firstElementChild, alTelefono: delTelefono, alGaleria: () => document.getElementById('cb-ticket-galeria').click() });
  if (foto && document.getElementById('modal-combustible')?.classList.contains('open')) await leerTicketCombustible({ files: [foto], value: '' });
}

async function leerTicketCombustible(input) {
  const file = input.files[0];
  if (!file || _fuelBusy) return;
  const scanId = ++_fuelScanId;
  const vigente = () => scanId === _fuelScanId; // false si se cerró y volvió a abrir el modal mientras leía
  _setFuelBusy('scan');
  _modalError('cb-error', '');
  const status = document.getElementById('cb-scan-status');
  const mostrar = (msg, color, bg) => {
    if (!status) return;
    status.style.display = 'block';
    status.style.color = color;
    status.style.background = bg;
    status.style.border = `1px solid ${color}44`;
    status.setAttribute?.('data-tono', color.includes('green') ? 'ok' : color.includes('red') ? 'mal' : 'aviso');
    status.textContent = msg;
  };
  try {
  mostrar('Leyendo ticket… Esperá un momento.', 'var(--amber)', 'var(--amber-lo)');

  // Comprimir imagen si es muy grande
  let base64 = null;
  try {
    base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = e => {
        const img = new Image();
        img.onload = () => {
          const MAX = 1600;
          const scale = Math.min(1, MAX / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width  = img.width  * scale;
          canvas.height = img.height * scale;
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.85).split(',')[1]);
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  } catch (e) { base64 = null; }

  if (!vigente()) return;
  const ticket = _fuelTicketArchivo(file, base64);
  if (!ticket) {
    mostrar('No se pudo abrir la foto. Sacale otra foto al ticket.', 'var(--red)', 'rgba(255,59,48,0.1)');
    return;
  }
  window._fuelLectura = null;
  window._fuelTicketFile = ticket; // se guarda con la carga (fuel-tickets-v1.js)
  document.getElementById('cb-scan-btn')?.classList?.remove('is-missing');
  _fuelTicketEstado();
  _fuelBorradorGuardar({ foto: ticket });

  // Sin una fecha leída no se da por buena la de hoy: el ticket puede ser de otro día.
  const pedirFecha = () => {
    if (_fuelFechaElegida) return '';
    const f = document.getElementById('cb-fecha'); if (f) f.value = '';
    return ' Elegí la fecha del ticket.';
  };
  if (!navigator.onLine || !base64) {
    const pedido = pedirFecha();
    mostrar((navigator.onLine
      ? 'Foto del ticket adjunta. No se pudo leer: completá los datos a mano.'
      : 'Foto del ticket adjunta. Sin señal no se puede leer: completá los datos a mano.') + pedido, 'var(--amber)', 'var(--amber-lo)');
    return;
  }

  try {
    // LLAMADO A LA EDGE FUNCTION DE SUPABASE
    // Hasta 15 s: con mala señal el formulario se libera y se completa a mano.
    const corte = new AbortController();
    const d = await _conLimite((async () => {
      const accessToken = await obtenerAccessToken();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/procesar-ticket`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({ imagen_base64: base64 }),
        signal: corte.signal,
      });
      return res.ok ? await res.json().catch(() => ({})) : {};
    })(), FUEL_LECTURA_MS).finally(() => corte.abort());
    if (!vigente()) return;
    if (d.error || !d.success) {
      mostrar('Foto del ticket adjunta, pero no se pudo leer. Completá los datos a mano.' + pedirFecha(), 'var(--amber)', 'var(--amber-lo)');
      return;
    }

    const N = window.AuxFuelNumbers;
    // Lo que completó una lectura anterior y nadie tocó se borra: no es de este ticket.
    const antes = window._fuelLeidos || {}, leidos = window._fuelLeidos = {};
    Object.keys(antes).forEach(id => { const el = document.getElementById(id); if (el && el.value === antes[id]) el.value = ''; });
    const set = (id, val) => { if (val != null && val !== '') { const el = document.getElementById(id); if (el) { el.value = val; leidos[id] = val; } } };
    // La lectura puede traer texto («1.234,50») o números (1234.5); se concilian con el total del ticket.
    const c = N.conciliar({ litros: d.litros, precio: d.precio_por_litro, total: d.total });
    // En la factura A el precio impreso es sin impuestos: el que vale es lo pagado ÷ litros.
    const porTotal = d.tipo === 'factura' && c.litros > 0 && c.total > 0 ? Math.round(c.total / c.litros * 100) / 100 : null;
    const precioCalculado = porTotal != null && !N.revisarPrecio(porTotal).error && (c.precio == null || Math.abs(c.precio - porTotal) / porTotal > 0.005);
    if (precioCalculado) Object.assign(c, { precio: porTotal, consistente: true, corregidos: [] });
    const km = N.km(d.km);
    set('cb-litros', c.litros != null ? N.texto(c.litros, 3) : null);
    set('cb-precio', c.precio != null ? N.texto(c.precio, 2, true) : null);
    // El km del ticket lo tipea el playero («1234», «987898»): sólo se carga si sigue al último del camión.
    const odo = N.revisarOdometro(km, _truckActual?.current_km);
    const ultimoKm = Number(_truckActual?.current_km) || 0;
    const kmSirve = km != null && !odo.error && (!ultimoKm || (km >= ultimoKm && km <= ultimoKm + 3000));
    set('cb-km', kmSirve ? N.miles(km) : null);
    set('cb-estacion', d.estacion);
    // La fecha leída vale si no es futura ni tiene más de 60 días (año mal leído). Si no, se pide.
    const avisos = [];
    const dias = d.fecha ? Math.round((Date.parse(_fuelHoy()) - Date.parse(d.fecha)) / 86400000) : NaN;
    if (dias >= 0 && dias <= 60) {
      set('cb-fecha', d.fecha);
      if (dias > 7) avisos.push(`El ticket parece ser de hace ${dias} días: revisá la fecha.`);
    } else {
      const pedido = pedirFecha().trim();
      if (pedido) avisos.push('No pudimos leer la fecha. ' + pedido);
    }
    calcCombTotal();

    if (d.app_pago) {
      // El remito «YPF en Ruta» y el comprobante de Shell Flota se pagan siempre con su app.
      selectPayBtn('cb', 'app');
      const app = [...document.querySelectorAll('.app-btn2')].find(b => b.textContent.trim() === d.app_pago);
      if (app) selectAppBtn(app, d.app_pago);
    } else if (d.metodo_pago) {
      const metodos = { efectivo:'efectivo', transferencia:'transferencia', tarjeta:'transferencia' };
      const m = metodos[d.metodo_pago] || null;
      if (m) selectPayBtn('cb', m);
    }

    // Cruzar patente detectada con el camión activo
    if (d.patente) {
      const patenteDetectada = d.patente.replace(/\s|-/g, '').toUpperCase();
      const patenteActual = (_truckActual?.plate || '').replace(/\s|-/g, '').toUpperCase();
      const info = document.getElementById('cb-camion-info');
      if (patenteActual && patenteDetectada === patenteActual) {
        if (info) info.textContent = `✓ ${_truckActual.plate}`;
      } else if (patenteActual && patenteDetectada !== patenteActual) {
        if (info) info.textContent = `⚠ ${_truckActual.plate} · ticket ${d.patente}`;
      }
    }

    // Resumen de lo leído, en formato argentino, para que el chofer lo compare con el papel.
    const leido = [
      c.litros != null && `${N.texto(c.litros, 3)} L`,
      c.precio != null && `$${N.texto(c.precio, 2, true)}/L`,
      c.total  != null && `total $${N.texto(c.total, 2, true)}`,
      kmSirve && `${N.miles(km)} km`,
    ].filter(Boolean);
    if (c.consistente === false) avisos.push(`Litros × precio no da el total del ticket ($${N.texto(c.total, 2)}). Revisá los números.`);
    else if (c.corregidos.length) avisos.push(`Ajustamos ${c.corregidos.join(' y ')} para que litros × precio dé el total del ticket.`);
    if (precioCalculado) avisos.push('El precio es el total de la factura dividido los litros.');
    if (km != null && !kmSirve) avisos.push(`El ticket dice ${N.miles(km)} km y no coincide con el camión.`);
    // Para las preguntas y el resumen (carga-campos-v1.js): lo que se pide en su propio paso no se repite al final.
    window._fuelLectura = { tipo: d.tipo || '', kmTicket: km != null && !kmSirve ? km : null, avisos: avisos.filter(a => !/^(No pudimos leer la fecha|El ticket dice)/.test(a)) };
    // Lo que el ticket no trae queda vacío y se pide por su nombre.
    const faltan = [c.litros == null && 'los litros', c.precio == null && 'el precio por litro', !kmSirve && 'el km del tablero'].filter(Boolean);
    const falta = faltan.length ? `${d.tipo === 'ypf_ruta' && c.precio == null ? 'El ticket de YPF en Ruta no trae el precio. ' : ''}Falta completar ${faltan.join(', ').replace(/, ([^,]*)$/, ' y $1')}. ` : '';
    const dudoso = avisos.length > 0 || c.litros == null || c.precio == null || (d.confianza != null && Number(d.confianza) < 60);
    mostrar(
      (leido.length && !falta ? `Leído: ${leido.join(' · ')}. ` : '') + (avisos.length ? avisos.join(' ') + ' ' : '') + (falta || 'Compará los datos con el papel antes de guardar.'),
      dudoso ? 'var(--amber)' : 'var(--green)', dudoso ? 'var(--amber-lo)' : 'rgba(52,199,89,0.1)'
    );
  } catch (err) {
    if (!vigente()) return;
    mostrar('Foto del ticket adjunta, pero no se pudo leer por la señal. Completá los datos a mano.' + pedirFecha(), 'var(--amber)', 'var(--amber-lo)');
    console.error('[OCR]', err);
  }
  } catch (error) {
    if (vigente()) mostrar('No se pudo abrir la foto. Elegí otra imagen.', 'var(--red)', 'rgba(255,59,48,0.1)');
  } finally { input.value = ''; if (vigente()) { _setFuelBusy(''); _fuelTicketEstado(); _fuelBorradorGuardar(); } }
}

// ── GUARDAR — COMBUSTIBLE ─────────────────────
let selectedPayMethod = '';
function selectPayBtn(prefix, method) {
  ['efectivo','transferencia','app'].forEach(name => {
    const el=document.getElementById(prefix+'-'+name);
    if(el) { el.setAttribute('aria-pressed',String(name===method)); el.style.borderColor=name===method?'var(--amber)':'var(--border)'; el.style.background=name===method?'var(--amber-lo)':'var(--bg)'; }
  });
  selectedPayMethod=method;
  const appSel=document.getElementById('cb-app-select');
  if(appSel) appSel.style.display=method==='app'?'block':'none';
  if(method!=='app') selectedApp='';
  window.AuxCargaCampos?.pago(method,'');
}

let selectedApp = '';
function selectAppBtn(el, name) {
  document.querySelectorAll('.app-btn2').forEach(o => { o.style.borderColor='var(--border)'; o.style.background='var(--bg)'; });
  el.style.borderColor = 'var(--cyan)'; el.style.background = 'rgba(46,196,214,0.1)';
  document.querySelectorAll('.app-btn2').forEach(o => o.setAttribute('aria-pressed',String(o===el)));
  selectedApp = name;
  window.AuxCargaCampos?.pago('app', name);
}

function calcCombTotal() {
  const N = window.AuxFuelNumbers;
  const l = N.decimal(document.getElementById('cb-litros')?.value, 'litros') || 0;
  const p = N.decimal(document.getElementById('cb-precio')?.value, 'importe') || 0;
  const el = document.getElementById('cb-total');
  if (el) el.textContent = '$' + N.texto(l * p, 2);
  window.AuxCargaCampos?.pintar();
}
// Litros y precio aceptan coma o punto como los escribe el chofer («45,5», «1.250,90»).
function sanitizeFuelDecimal(input) {
  input.value = input.value.replace(/[^0-9.,]/g, '');
}

let _fuelBusy = '';
let _fuelScanId = 0;             // cada lectura tiene su número: una vieja no pisa a la nueva
let _fuelFechaElegida = false;   // true si el chofer eligió la fecha a mano
const FUEL_LECTURA_MS = 15000;
let _fuelCreatedAtDevice = null; // fijo mientras el modal está abierto: reintentar no duplica la carga
let _fuelKmConfirmado = null;    // odómetro dudoso que el chofer ya confirmó tocando Guardar otra vez
function _setFuelBusy(state) {
  _fuelBusy = state;
  document.querySelectorAll('#modal-combustible button:not(.modal-close), #modal-combustible input').forEach(el => { el.disabled = !!state; });
  const btn=document.getElementById('btn-guardar-combustible');
  if(btn) { btn.textContent=state==='save'?'Guardando carga…':'Guardar carga'; btn.style.pointerEvents=''; }
  const status=document.getElementById('cb-save-status');
  if(status) status.textContent=state==='save'?'Registrando la carga. Esperá un momento.':'';
  const box=document.querySelector('#modal-combustible .modal-body');
  if(box) box.setAttribute('aria-busy',String(!!state));
  if(!state) _actualizarEstadoConexion();
}
// Botón dentro del aviso del odómetro: confirma el km y guarda.
function _fuelBotonConfirmar() {
  const box = document.getElementById('cb-error');
  if (!box?.appendChild) return;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'cb-km-confirmar'; btn.className = 'btn btn-ghost fuel-confirmar';
  btn.textContent = 'Está bien, guardar';
  btn.onclick = () => guardarCombustible();
  box.appendChild(btn);
}
async function guardarCombustible() {
  if (_fuelBusy) return;
  const N = window.AuxFuelNumbers;
  const litros = N.decimal(document.getElementById('cb-litros')?.value, 'litros');
  const precio = N.decimal(document.getElementById('cb-precio')?.value, 'importe');
  const fecha  = document.getElementById('cb-fecha')?.value;
  const kmTexto = String(document.getElementById('cb-km')?.value || '').trim();
  const km     = N.km(kmTexto);
  const estacion = document.getElementById('cb-estacion')?.value || null;
  const ticket = window._fuelTicketFile || null;

  // Cada error remarca el campo que falta y lo lleva a la vista.
  const falta = (campo, msg) => { _modalError('cb-error', msg, { fijo: true }); _fuelMarcar(campo); };
  if (!ticket)                    return falta('cb-scan-btn', 'Sacale una foto al ticket: es obligatorio para guardar la carga');
  if (!fecha)                     return falta('cb-fecha', 'Elegí la fecha del ticket');
  if (fecha > _fuelHoy())         return falta('cb-fecha', 'La fecha no puede ser posterior a hoy');
  if (!litros || isNaN(litros))   return falta('cb-litros', 'Ingresá los litros cargados');
  if (litros <= 0)                return falta('cb-litros', 'Los litros deben ser un valor mayor a 0');
  if (litros > 5000)              return falta('cb-litros', 'Los litros ingresados parecen incorrectos (máx. 5000)');
  if (!precio || isNaN(precio))   return falta('cb-precio', 'Ingresá el precio por litro');
  if (precio <= 0)                return falta('cb-precio', 'El precio debe ser mayor a 0');
  const precioRaro = N.revisarPrecio(precio);
  if (precioRaro.error)           return falta('cb-precio', precioRaro.error);
  if (!kmTexto)                   return falta('cb-km', 'Ingresá el kilometraje del tablero: es obligatorio');
  if (km === null)                return falta('cb-km', 'El odómetro tiene que ser un número entero de km');
  if (km <= 0)                    return falta('cb-km', 'Los KM deben ser un valor mayor a 0');
  const odo = N.revisarOdometro(km, _truckActual?.current_km);
  if (odo.error)                  return falta('cb-km', odo.error);
  if (odo.bloquea)                return falta('cb-km', odo.aviso + ' Poné el mismo odómetro que usás en la jornada. Si el de la jornada está mal, avisá a Administración.');
  if (!selectedPayMethod)         return falta('cb-pay', 'Seleccioná el medio de pago');
  if (selectedPayMethod === 'app' && !selectedApp) return falta('cb-app-select', 'Seleccioná la app de pago');
  // Va último: al confirmar el km ya no falta nada y la carga se guarda.
  if (odo.aviso && _fuelKmConfirmado !== km) {
    _fuelKmConfirmado = km;
    falta('cb-km', odo.aviso + ' Fijate en el tablero.');
    _fuelBotonConfirmar();
    return;
  }
  _fuelMarcar(null);
  _modalError('cb-error', '');

  const jornadaCombustible = (_jornadasAbiertasCache || []).find(j =>
    Number(j?.truck_id) === Number(_truckActual?.truck_id)
  ) || (Number(_jornadaActivaLocal?.truck_id) === Number(_truckActual?.truck_id) ? _jornadaActivaLocal : null);

  if (!_fuelCreatedAtDevice) _fuelCreatedAtDevice = new Date().toISOString();
  const datos = {
    truck_id:        _truckActual.truck_id,
    log_id:          jornadaCombustible?.log_id || null,
    fuel_date:       fecha,
    liters:          Math.round(litros * 1000) / 1000,
    price_per_liter: Math.round(precio * 100) / 100,
    km_at_load:      km,
    payment_method:  selectedPayMethod,
    payment_app:     selectedPayMethod === 'app' ? selectedApp : null,
    gas_station:     estacion,
    // Momento real de la carga = clave de idempotencia: un reintento no duplica la carga.
    created_at_device: _fuelCreatedAtDevice,
  };
  const cerrarOk = () => {
    window._fuelTicketFile = null; _fuelCreatedAtDevice = null; _fuelKmConfirmado = null;
    _fuelBorradorBorrar();
    closeModal('modal-combustible');
    selectedPayMethod = ''; selectedApp = '';
  };
  // El cierre animado de la carga (carga-movimiento-v1.js); si no está, el aviso común.
  const avisarGuardada = (...a) => (window.AuxCargaMovimiento?.exito || operationFeedback)(...a);
  _setFuelBusy('save');
  try {
  datos.log_id = await _resolverLogIdLocal(datos.log_id);

  // Sin señal, o jornada abierta offline aún sin sincronizar (log_id TMP-*):
  // encolar en el outbox unificado, con la foto del ticket.
  if (!navigator.onLine || _logIdEsTemporal(datos.log_id)) {
    await obAdd({
      tipo: 'fuel',
      payload: { ...datos, ticket_name: ticket.name || 'ticket.jpg' },
      blobs: { ticket: ticket },
      dependeDe: _logIdEsTemporal(datos.log_id) ? datos.log_id : null
    });
    avisarGuardada('Carga guardada', 'La carga y el ticket se sincronizan al recuperar conexión.', 'success', 2400);
    cerrarOk();
    return;
  }

  // Si la red falla, la carga y la foto pasan a la cola del teléfono y se suben solas. No se duplica:
  // created_at_device identifica la carga y la cola busca si ya quedó registrada.
  const aLaCola = async () => {
    await obAdd({ tipo: 'fuel', payload: { ...datos, ticket_name: ticket.name || 'ticket.jpg' }, blobs: { ticket } });
    avisarGuardada('Carga guardada', 'Hay poca señal: se termina de subir sola. No la cargues de nuevo.', 'success', 3000);
    cerrarOk();
  };
  const resultado = await registrarCombustible(datos, { limiteMs: 20000 });
  if (!resultado.ok) {
    if (resultado.isValidation === false || _fuelEsErrorDeRed(resultado.errorMsg)) { await aLaCola(); return; }
    _modalError('cb-error', resultado.errorMsg || 'No se pudo registrar la carga de combustible.', { fijo: true });
    return;
  }
  // La carga ya quedó registrada: si la foto no sube, la reintenta la cola.
  try {
    await _conLimite(AuxFuelTickets.attach(resultado.data?.fuel_id, ticket), 45000);
  } catch (error) {
    console.error('[Combustible] ticket', error);
    await aLaCola();
    return;
  }
  avisarGuardada('Carga registrada', `${N.texto(litros, 3)} litros guardados con el ticket.`, 'success', 2200);
  cerrarOk();
  // Si cargó desde el historial, se queda ahí y ve la carga nueva; si no, se actualiza el camión.
  if (window.AuxHistorialCargas?.visible()) window.AuxHistorialCargas.recargar();
  else cargarScreenCamion();
  } catch (error) {
    console.error('[Combustible]',error);
    _modalError('cb-error','No se pudo guardar la carga. Revisá la conexión y reintentá con Guardar carga.', { fijo: true });
  } finally { _setFuelBusy(''); }
}

// ── PLANES DE SERVICE ─────────────────────────
let selectedTrigger = '';

// ── ASIGNACIÓN DE PLANES (NUEVO FLUJO MASTER-DETAIL) ─────────────────

async function openAsignarPlanModal() {

  if (!_truckActual?.truck_id) { toast('Seleccioná un camión primero', 'error'); return; }

  // 1. Mostramos el nombre del camión en el modal
  const info = document.getElementById('ap-camion-info');
  if (info) info.textContent = `${_truckActual.plate} · ${_truckActual.brand || ''}`;

  // 1. Abrimos el modal y mostramos estado de carga
  const select = document.getElementById('ap-plan-select');
  if (select) select.innerHTML = '<option value="">⏳ Cargando catálogo...</option>';
  openModal('modal-asignar-plan');

  // 2. Traemos las reglas globales desde Supabase
  const catalogo = await cargarCatalogoPlanes();

  // 3. Pobramos el select
  if (select) {
    if (catalogo.length === 0) {
      select.innerHTML = '<option value="">⚠ No hay planes globales creados</option>';
      return;
    }

    select.innerHTML = '<option value="">— Seleccioná un plan del catálogo —</option>';
    catalogo.forEach(plan => {
      const opt = document.createElement('option');
      opt.value = plan.id;
      
      // Armamos un texto descriptivo rápido (ej: "Cambio de Aceite (Cada 40,000 km)")
      const cadencia = plan.interval_km ? `${plan.interval_km.toLocaleString('es-AR')} km` : `${plan.interval_hours} hs`;
      opt.textContent = `${plan.name} (Cada ${cadencia})`;
      
      select.appendChild(opt);
    });
  }
}

async function asignarPlanAlCamion() {
  const masterPlanId = document.getElementById('ap-plan-select')?.value;
  
  if (!masterPlanId) { toast('Seleccioná un plan de la lista', 'error'); return; }

  const btn = document.getElementById('btn-asignar-plan');
  if (btn) { btn.textContent = 'Asignando...'; btn.style.pointerEvents = 'none'; }

  // Llamamos a la nueva función de supabase.js
  const resultado = await suscribirCamionAPlan(_truckActual.truck_id, parseInt(masterPlanId));

  if (btn) { btn.textContent = '➕ Asignar al camión'; btn.style.pointerEvents = 'auto'; }

  if (resultado.ok) {
    toast('Plan asignado exitosamente', 'success');
    closeModal('modal-asignar-plan');
    
    await _refrescarPlanesCamion();
  } else {
    toast(`Error: ${resultado.errorMsg}`, 'error');
  }
}



document.addEventListener('click', (e) => {
  if (e.target.closest('.kebab-wrap')) return;
  document.querySelectorAll('.kebab-menu.open').forEach(m => m.classList.remove('open'));
});



async function desactivarPlanUI(masterPlanId) {
  if (!_truckActual?.truck_id) { toast('Error: no hay camión activo', 'error'); return; }
  if (!confirm('¿Desvincular este plan del camión?\n\nEl plan matriz seguirá disponible para otros camiones — solo se quita de este vehículo.')) return;

  // NUEVO: Pasamos el truck_id y el master_plan_id
  const resultado = await desactivarSuscripcionPlan(_truckActual.truck_id, masterPlanId);

  if (!resultado.ok) {
    toast(`Error: ${resultado.errorMsg}`, 'error');
    return;
  }

  toast('Plan desvinculado del camión', 'success');
  await _refrescarPlanesCamion();
}


// ── HISTORIAL DE SERVICES ─────────────────────
let _planesCache = [];
let _serviceEditId = null;
let _serviceSaving = false;

async function openServiceModal(registro = null) {
  // Un service nuevo se carga como arreglo (Mantenimiento v2); este modal queda para editar los anteriores.
  if (!registro && window.AuxMantenimiento?.nuevo && _truckActual?.truck_id) {
    return window.AuxMantenimiento.nuevo({ truck_id: _truckActual.truck_id, kind: 'service', lockTruck: true });
  }
  _serviceEditId = registro?.maintenance_id || null;
  const title = document.querySelector("#modal-service-log .modal-head-title");
  if (title) title.textContent = registro ? "Editar service realizado" : "Registrar service";
  if (!_truckActual?.truck_id) { toast('No hay un camión activo para esta jornada', 'error'); return; }
  const info = document.getElementById('sl-camion-info');
  if (info) info.textContent = `${_truckActual.plate || '—'} · ${_truckActual.brand || ''} ${_truckActual.model || ''}`;
  const fecha = document.getElementById('sl-fecha');
  if (fecha) fecha.value = new Date().toISOString().slice(0, 10);
  ['sl-km','sl-horas','sl-costo','sl-taller','sl-notas'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  // KM por defecto = odómetro actual del camión (asume que el service se hace ahora)
  const kmInput = document.getElementById('sl-km');
  if (kmInput && _truckActual.current_km != null) kmInput.value = _truckActual.current_km;
  // Horas por defecto = horas de motor actuales (las actualiza cada cierre de jornada)
  const hsInput = document.getElementById('sl-horas');
  if (hsInput && Number(_truckActual.current_hours) > 0) hsInput.value = _truckActual.current_hours;
  // Estado inicial: KM visible (la mayoría de planes son por km), horas oculto
  const kmGroup = document.getElementById('sl-km-group');
  const horasGroup = document.getElementById('sl-horas-group');
  if (kmGroup) kmGroup.style.display = '';
  if (horasGroup) horasGroup.style.display = 'none';
  const next = document.getElementById('sl-next-preview'); if (next) next.style.display = 'none';
  _modalError('sl-error', '');

  // Traer solo los planes a los que este camión está suscrito
  const _planesCacheRaw = await cargarPlanesDetalleOptimizados(_truckActual.truck_id);
  _planesCache = _planesCacheRaw?._error ? [] : (_planesCacheRaw || []);
  const select = document.getElementById('sl-plan');

  if (select) {
    select.innerHTML = '<option value="">— Seleccioná el plan —</option>';
    _planesCache.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.plan_id; // Este es el master_plan_id internamente
      // Mostramos la cadencia para que el usuario sepa qué intervalo tiene el plan
      const partes = [];
      if (p.interval_km)    partes.push(`${p.interval_km.toLocaleString('es-AR')} km`);
      if (p.interval_hours) partes.push(`${p.interval_hours.toLocaleString('es-AR')} hs`);
      opt.textContent = partes.length ? `${p.name} — cada ${partes.join(' / ')}` : p.name;
      opt.dataset.intervalKm = p.interval_km || 0;
      opt.dataset.intervalHours = p.interval_hours || 0;
      opt.dataset.triggerType = p.trigger_type || '';
      select.appendChild(opt);
    });
  }
  if (registro && select) {
    if (![...select.options].some(o => String(o.value) === String(registro.master_plan_id))) {
      const opt = document.createElement('option');
      opt.value = registro.master_plan_id;
      opt.textContent = registro.master_service_plans?.name || 'Plan del registro';
      opt.dataset.intervalKm = registro.master_service_plans?.interval_km || 0;
      opt.dataset.intervalHours = registro.master_service_plans?.interval_hours || 0;
      select.appendChild(opt);
    }
    select.value = registro.master_plan_id;
    onServicePlanChange();
    const valores = { 'sl-fecha': String(registro.performed_at).slice(0,10), 'sl-km': registro.km_at_service, 'sl-horas': registro.hours_at_service, 'sl-costo': registro.cost, 'sl-taller': registro.workshop_name, 'sl-notas': registro.notes };
    Object.entries(valores).forEach(([id, value]) => { document.getElementById(id).value = value ?? ''; });
    calcNextService();
  }
  const save = document.getElementById('btn-guardar-service');
  if (save) save.textContent = registro ? 'Guardar cambios' : 'Guardar service';
  validateServiceForm();
  openModal('modal-service-log');
}

function _slNeeds() {
  // Decide qué inputs mostrar a partir de los intervalos del plan, no del trigger_type
  // (más robusto: si el plan tiene interval_hours > 0, necesita horas, punto).
  const select = document.getElementById('sl-plan');
  const opt = select?.options[select.selectedIndex];
  const intervalKm = parseInt(opt?.dataset?.intervalKm) || 0;
  const intervalHs = parseInt(opt?.dataset?.intervalHours) || 0;
  // Sin plan: mostramos KM por defecto, ocultamos horas
  if (!opt?.value) return { needsKm: true, needsHrs: false, hasPlan: false };
  return { needsKm: intervalKm > 0, needsHrs: intervalHs > 0, hasPlan: true };
}

function onServicePlanChange() {
  const { needsKm, needsHrs } = _slNeeds();
  const kmGroup = document.getElementById('sl-km-group');
  const horasGroup = document.getElementById('sl-horas-group');
  if (kmGroup) kmGroup.style.display = needsKm ? '' : 'none';
  if (horasGroup) horasGroup.style.display = needsHrs ? '' : 'none';
  if (!needsHrs) { const h = document.getElementById('sl-horas'); if (h) h.value = ''; }
  else { const h = document.getElementById('sl-horas'); if (h && !h.value && Number(_truckActual?.current_hours) > 0) h.value = _truckActual.current_hours; }
  if (!needsKm)  { const k = document.getElementById('sl-km');    if (k) k.value = ''; }
  calcNextService();
  validateServiceForm();
}

function calcNextService() {
  const km = parseInt(document.getElementById('sl-km')?.value) || 0;
  const hrs = parseInt(document.getElementById('sl-horas')?.value) || 0;
  const select = document.getElementById('sl-plan');
  const selectedOpt = select?.options[select.selectedIndex];
  const intervalKm = parseInt(selectedOpt?.dataset?.intervalKm) || 0;
  const intervalHs = parseInt(selectedOpt?.dataset?.intervalHours) || 0;
  const preview = document.getElementById('sl-next-preview');
  const el = document.getElementById('sl-next');
  if (!el || !preview) return;
  const partes = [];
  if (km > 0 && intervalKm > 0) partes.push((km + intervalKm).toLocaleString('es-AR') + ' km');
  if (hrs > 0 && intervalHs > 0) partes.push((hrs + intervalHs).toLocaleString('es-AR') + ' hs');
  if (partes.length) {
    preview.style.display = 'flex';
    el.textContent = partes.join(' · ');
  } else {
    preview.style.display = 'none';
  }
}

function validateServiceForm() {
  const btn = document.getElementById('btn-guardar-service');
  if (!btn) return;
  const planId = document.getElementById('sl-plan')?.value;
  const fecha  = document.getElementById('sl-fecha')?.value;
  const { needsKm, needsHrs } = _slNeeds();
  const km  = parseInt(document.getElementById('sl-km')?.value);
  const hrs = parseInt(document.getElementById('sl-horas')?.value);
  let ok = !!planId && !!fecha;
  if (ok && needsKm)  ok = !isNaN(km)  && km  > 0;
  if (ok && needsHrs) ok = !isNaN(hrs) && hrs > 0;
  btn.disabled = !ok;
}


async function guardarServiceLog() {
  if (_serviceSaving) return;
  const planId  = document.getElementById('sl-plan')?.value;
  const { needsKm, needsHrs } = _slNeeds();
  const km      = parseInt(document.getElementById('sl-km')?.value);
  const hrs     = parseInt(document.getElementById('sl-horas')?.value);
  const fecha   = document.getElementById('sl-fecha')?.value;
  const taller  = document.getElementById('sl-taller')?.value || null;
  const costoTexto = document.getElementById('sl-costo')?.value?.trim();
  const costo = costoTexto ? Number(costoTexto) : null;
  const notas   = document.getElementById('sl-notas')?.value || null;

  if (!fecha) { _modalError('sl-error', 'Ingresá la fecha del service'); return; }
  if (!planId)           { _modalError('sl-error', 'Seleccioná el plan de service'); return; }
  if (needsKm && (!km || isNaN(km))) { _modalError('sl-error', 'Ingresá los KM al realizar el service'); return; }
  if (needsKm && km <= 0)            { _modalError('sl-error', 'Los KM deben ser un valor positivo mayor a cero'); return; }
  if (needsHrs && (!hrs || isNaN(hrs))) { _modalError('sl-error', 'Ingresá las horas de motor al realizar el service'); return; }
  if (needsHrs && hrs <= 0)             { _modalError('sl-error', 'Las horas deben ser un valor positivo mayor a cero'); return; }
  if (costo !== null && (!Number.isFinite(costo) || costo < 0)) { _modalError('sl-error', 'El costo debe ser un número igual o mayor a cero'); return; }
  _modalError('sl-error', '');

  if (needsKm && _truckActual?.current_km) {
    const currentKm = _truckActual.current_km;
    if (Math.abs(km - currentKm) > currentKm * 0.2) {
      toast(`El KM ingresado difiere mucho del odómetro actual (${currentKm.toLocaleString('es-AR')} km). Verificá el dato.`, 'error');
    }
  }

  const select = document.getElementById('sl-plan');
  const opt = select?.options[select.selectedIndex];
  const intervalKm = parseInt(opt?.dataset?.intervalKm) || 0;
  const intervalHs = parseInt(opt?.dataset?.intervalHours) || 0;
  const nextDueKm    = (needsKm  && intervalKm > 0) ? km + intervalKm : null;
  const nextDueHours = (needsHrs && intervalHs > 0) ? hrs + intervalHs : null;

  const btn = document.getElementById('btn-guardar-service');
  if (btn) { btn.textContent = 'Guardando...'; btn.disabled = true; btn.style.pointerEvents = 'none'; }

  // NUEVO: Enviamos master_plan_id y recibimos la respuesta estandarizada
  _serviceSaving = true;
  const guardar = _serviceEditId ? datos => modificarServiceRealizado(_serviceEditId, _truckActual.truck_id, datos) : registrarServiceOptimizado;
  const resultado = await guardar({
    truck_id:         _truckActual.truck_id,
    master_plan_id:   parseInt(planId),
    performed_at:     fecha || new Date().toLocaleDateString('sv-SE'),
    km_at_service:    needsKm  ? km  : null,
    hours_at_service: needsHrs ? hrs : null,
    next_due_km:      nextDueKm,
    next_due_hours:   nextDueHours,
    workshop_name:    taller,
    cost:             costo,
    notes:            notas,
  });

  _serviceSaving = false;
  if (btn) { btn.textContent = _serviceEditId ? 'Guardar cambios' : 'Guardar service'; btn.style.pointerEvents = 'auto'; validateServiceForm(); }

  if (resultado.ok) {
    toast(_serviceEditId ? 'Service actualizado correctamente' : 'Service registrado correctamente', 'success');
    closeModal('modal-service-log');
    
    await _refrescarPlanesCamion();
  } else {
    // Si falla por internet o validación, mostramos el motivo real
    toast(`Error al guardar: ${resultado.errorMsg}`, 'error');
  }
}

// ── GUARDAR — DOCUMENTO ───────────────────────
function calcDocDias() {
  const venc = document.getElementById('doc-vencimiento')?.value;
  if (!venc) return;
  const dias = Math.round((new Date(venc) - new Date()) / 86400000);
  const el = document.getElementById('doc-dias-val');
  const preview = document.getElementById('doc-dias-preview');
  if (el && preview) {
    preview.style.display = 'flex';
    el.textContent = dias + ' días';
    el.style.color = dias < 30 ? 'var(--red)' : dias < 60 ? 'var(--amber)' : 'var(--green)';
  }
}

function guardarDoc() {
  const tipo = document.getElementById('doc-tipo')?.value;
  const venc = document.getElementById('doc-vencimiento')?.value;
  if (!venc) { toast('Ingresá la fecha de vencimiento', 'error'); return; }
  const dias = Math.round((new Date(venc) - new Date()) / 86400000);
  closeModal('modal-doc');
  const grid = document.querySelector('#screen-documentos div[style*="grid-template-columns:repeat(3"]');
  if (grid) {
    const addBtn = grid.querySelector('[onclick*="Cargar nuevo"]');
    const pillClass = dias < 30 ? 'pill-red' : dias < 60 ? 'pill-amber' : 'pill-green';
    const pillTxt   = dias < 30 ? 'Urgente' : dias < 60 ? 'Próximo' : 'Vigente';
    const color     = dias < 30 ? 'var(--red)' : dias < 60 ? 'var(--amber)' : 'var(--green)';
    const div = document.createElement('div');
    div.className = 'doc-card';
    div.innerHTML = `
      <div class="doc-icon">📋</div>
      <div>
        <div class="doc-name">${tipo}</div>
        <div class="doc-meta">Nº ${document.getElementById('doc-nro')?.value || '—'}</div>
      </div>
      <div class="doc-expiry">
        <div class="doc-days" style="color:${color}">${dias}</div>
        <div class="doc-days-lbl">días restantes</div>
        <span class="pill ${pillClass}" style="margin-top:4px">${pillTxt}</span>
      </div>`;
    grid.insertBefore(div, addBtn);
  }
  toast(`Documento "${tipo}" guardado`, 'success');
}

// ── NUEVO REGISTRO (selector) ─────────────────
let selectedRegTipo = '';
function selectRegTipo(tipo) {
    // Quitamos la clase de selección a todos
    document.querySelectorAll('.rec-btn').forEach(el => {
        el.style.borderColor = 'var(--border)';
        el.style.background = 'var(--bg)';
    });

    // Aplicamos al seleccionado
    const sel = document.getElementById('rec-' + tipo);
    if (sel) {
        sel.style.borderColor = 'var(--amber)';
        sel.style.background = 'var(--amber-lo)';
        selectedRegTipo = tipo;
        
        // Habilitar botón continuar
        const btn = document.getElementById('rec-btn-continuar');
        if (btn) {
            btn.style.opacity = '1';
            btn.style.cursor = 'pointer';
        }
    }
}

function continueReg() {
  if (!selectedRegTipo) return;
  closeModal('modal-nuevo-registro');
  if (selectedRegTipo === 'combustible') openFuelModal();
  if (selectedRegTipo === 'service')     openServiceModal();
  selectedRegTipo = '';
}
// ── MOTOR DE ARCHIVOS REALES (VERSIÓN DEFINITIVA) ──────────────────
function procesarArchivoReal(input, statusId, iconId) {
  if (!input.files || input.files.length === 0) {
    console.warn("Carga cancelada: no se seleccionó ningún archivo.");
    return;
  }

  const file = input.files[0];
  const statusEl = document.getElementById(statusId);
  const iconEl = document.getElementById(iconId);
  const boxEl = input.closest('.photo-upload, .foto-slot');   // el flujo móvil del remito usa .foto-slot

  console.log("Procesando archivo:", file.name, "| Tipo:", file.type, "| Tamaño:", (file.size / 1024 / 1024).toFixed(2), "MB");

  const notificar = (msg) => {
    if (typeof toast === 'function') { toast(msg); } 
    else { alert(msg); }
  };

  // Validación de peso (5MB)
  const maxSize = 5 * 1024 * 1024;
  if (file.size > maxSize) {
    let pesoMB = (file.size / 1024 / 1024).toFixed(2);
    console.error(`Error: Archivo muy pesado (${pesoMB}MB).`);
    notificar(`El archivo pesa ${pesoMB}MB. El límite máximo es 5MB.`);
    input.value = ''; // Reseteamos el input
    actualizarContadorFotosRemito(); // <-- INYECCIÓN 1: Resta del contador si falla
    return;
  }

  if (iconEl) iconEl.textContent = '⏳';
  if (statusEl) {
    statusEl.textContent = 'Procesando...';
    statusEl.style.color = 'var(--text)';
  }

  const reader = new FileReader();
  
  reader.onload = function(e) {
    try {
      if (boxEl) {
        boxEl.style.borderColor = 'var(--green)';
        boxEl.style.background = 'var(--bg)';
      }

      if (iconEl) iconEl.textContent = '✅';
      if (statusEl) {
        let nombre = file.name;
        if (nombre.length > 22) {
          nombre = nombre.substring(0, 12) + '...' + nombre.substring(nombre.length - 7);
        }
        statusEl.textContent = nombre;
        statusEl.style.color = 'var(--green)';
      }

      // ── INYECCIÓN 2: UX Cambio de subtítulo ──
      let subEl = boxEl && boxEl.querySelector('.pu-sub');
      if (subEl) {
        subEl.textContent = '🔄 Toca para volver a tomar foto';
        subEl.style.color = 'var(--text)'; 
      }

      if (boxEl && file.type.startsWith('image/')) {
        let preview = boxEl.querySelector('.img-preview');
        if (!preview) {
          preview = document.createElement('img');
          preview.className = 'img-preview';
          preview.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; object-fit:cover; opacity:0.15; pointer-events:none; border-radius:inherit; z-index:1;';
          boxEl.appendChild(preview);
        }
        preview.src = e.target.result;
      }
      
      console.log("Renderizado finalizado con éxito.");
      actualizarContadorFotosRemito(); // <-- INYECCIÓN 3: Suma al contador si hay éxito
      
    } catch (error) {
      console.error("Error crítico renderizando UI:", error);
      notificar("Hubo un error al mostrar la imagen.");
    }
  };

  reader.onerror = function() {
    console.error("Lector falló:", reader.error);
    notificar('Error al leer el archivo desde el sistema operativo.');
    if (iconEl) iconEl.textContent = '❌';
  };

  reader.readAsDataURL(file);
}
// ── ACTUALIZACIÓN DE ESTADO UX: Contador de fotos de remitos ──
function actualizarContadorFotosRemito() {
  // Buscamos todos los inputs de archivo solo dentro de la grilla del remito
  const inputsFotos = document.querySelectorAll('#foto-grid input[type="file"]');
  if (inputsFotos.length === 0) return; // Si no estamos en esa pantalla, ignorar

  let fotosCargadas = 0;
  
  // Contamos la fuente real de los datos: ¿el input tiene un archivo de verdad?
  inputsFotos.forEach(input => {
    if (input.files && input.files.length > 0) {
      fotosCargadas++;
    }
  });

  // 1. Actualizamos el texto
  const txtContador = document.getElementById('foto-counter-txt');
  if (txtContador) {
    txtContador.textContent = `${fotosCargadas} / ${inputsFotos.length} fotos cargadas`;
    txtContador.style.color = fotosCargadas > 0 ? 'var(--amber)' : 'var(--muted)';
  }

  // 2. Pintamos los "puntitos" (dots) en base a la cantidad
  const dots = document.querySelectorAll('#foto-counter-dots div');
  dots.forEach((dot, index) => {
    if (index < fotosCargadas) {
      dot.style.background = 'var(--green)'; // Lleno
    } else {
      dot.style.background = 'var(--border2)'; // Vacío
    }
  });
}

// ═══════════════════════════════════════════
// 2. FUNCIONES DE RENDERIZADO Y LÓGICA
// ═══════════════════════════════════════════
function generarHtmlPill(estado, remito = null) {
  if (estado === 'firmado' && remito?.addonsVersion === 2) {
    if (remito.addonsReviewStatus === 'approved') return `<span class="pill pill-green">✓ Aprobado</span>`;
    if (remito.addonsReviewStatus === 'adjusted') return `<span class="pill pill-blue">Ajustado por Administración</span>`;
    return `<span class="pill pill-amber">En revisión</span>`;
  }
  if (estado === 'firmado') return `<span class="pill pill-green">✓ Firmado</span>`;
  if (estado === 'anulado') return `<span class="pill pill-red">🚫 Anulado</span>`;
  if (estado === 'cerrado_admin') return `<span class="pill" style="background:rgba(88,166,255,0.12);color:var(--blue)">🏢 Cerrado por admin</span>`;
  return `<span class="pill pill-amber">⏳ Pendiente</span>`;
}

// ── KPIs de remitos (admin/supervisión) ─────────────────────────
// Usa fetchRemitosFiltrados (mismos filtros que la lista, sin paginar).
function _remitoIncompleto(r) {
  // Cerrado por administración: no espera firma ni datos del chofer
  if (r.estado === 'cerrado_admin') return false;
  const sinFirma = r.estado !== 'anulado' && !r.firmaUrl;
  return !r.telefono || r.km === '—' || !r.fotosCount || sinFirma;
}

// Chips de la barra de Remitos (admin/supervisión): solo lo que pide una acción.
// Respetan los filtros activos salvo el de estado, y al tocarlos filtran la lista.
async function actualizarKpisRemitos() {
  const rol = PERFIL_USUARIO?.roles?.name;
  // Los remitos nacen del chofer o de un Servicio: Administración y Supervisión solo los consultan.
  document.getElementById('btn-nuevo-remito-fab')?.classList.toggle('is-role-hidden', !rol || rol === 'administracion' || rol === 'supervision');
  const ftabCerrado = document.getElementById('ftab-cerrado-admin');
  if (ftabCerrado) ftabCerrado.style.display = (rol === 'administracion' || rol === 'supervision') ? '' : 'none';
  window.RemitosCalidad?.syncRole();
  window.RemitosCalidad?.refrescarBadge();
  const host = document.getElementById('rmx-chips');
  if (!host) return;
  if ((rol !== 'administracion' && rol !== 'supervision') || typeof contarRemitosFiltrados !== 'function') { host.innerHTML = ''; return; }
  const base = { ...(window._remitosFiltros || _leerFiltrosRemitosUI()) };
  const turno = (window._rmxChipsTurno || 0) + 1; window._rmxChipsTurno = turno;
  const [pend, rev, env] = await Promise.all([
    contarRemitosFiltrados({ ...base, estado: 'pendiente' }),
    contarRemitosFiltrados({ ...base, estado: 'revisar' }),
    contarRemitosFiltrados({ ...base, estado: 'sin_enviar' }),
  ]);
  if (turno !== window._rmxChipsTurno) return;
  const chip = (estado, n, txt, cls) => n ? `<button type="button" class="rmx-chip ${cls}${filtroEstado === estado ? ' is-active' : ''}" onclick="_rmxChip('${estado}')" title="${filtroEstado === estado ? 'Quitar filtro' : 'Ver solo estos'}"><b>${n}</b> ${txt}</button>` : '';
  host.innerHTML = chip('pendiente', pend, pend === 1 ? 'pendiente' : 'pendientes', 'is-amber') + chip('revisar', rev, 'por revisar', 'is-red') + chip('sin_enviar', env, 'por enviar', 'is-amber');
}

// Estado en la tabla de Remitos: color solo si pide acción.
// Naranja = pendiente, rojo = por revisar; el resto (firmado, aprobado, ajustado…) va neutro.
function _rmxEstadoHTML(r, asignadoAdmin = false) {
  if (r.historyEntry) return window.DriverServiceHistory.stateHTML(r);
  const tag = (cls, txt) => `<span class="rmx-state ${cls}">${txt}</span>`;
  if (r.estado === 'anulado') return tag('is-void', 'Anulado');
  if (r.estado === 'cerrado_admin') return tag('is-ok', 'Cerrado por admin');
  if (r.estado === 'firmado') {
    if (r.addonsVersion === 2 && r.addonsReviewStatus === 'approved') return tag('is-ok', 'Aprobado');
    if (r.addonsVersion === 2 && r.addonsReviewStatus === 'adjusted') return tag('is-ok', 'Ajustado');
    if (r.addonsVersion === 2) return tag('is-review', 'Por revisar');
    return tag('is-ok', 'Firmado');
  }
  return tag('is-pending', asignadoAdmin ? 'Pendiente · asignado' : 'Pendiente');
}

function _rmxChip(estado) {
  filtroEstado = filtroEstado === estado ? 'todos' : estado;
  aplicarFiltrosRemitos();
}

// ── Remitos · selección múltiple ────────────────────────────────
// La selección se mantiene al cambiar de página y se limpia al cambiar filtros.
function _rmxEsc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function _rmxSeleccion() { return window._rmxSel || (window._rmxSel = new Map()); }
function _rmxLimpiarSeleccion() { _rmxSeleccion().clear(); window._rmxSelTodos = false; _rmxSyncSeleccionUI(); }
// Con la página completa marcada se puede pasar a "todos los remitos del filtro"
// (para exportar sin recorrer páginas). Destildar cualquier fila vuelve a la selección manual.
function _rmxSeleccionarTodoElFiltro() { window._rmxSelTodos = true; _rmxSyncSeleccionUI(); }
function _rmxSyncSeleccionUI() {
  const sel = _rmxSeleccion();
  const rows = [...document.querySelectorAll('#tbody-remitos tr.rmx-row')];
  rows.forEach(tr => {
    const on = sel.has(String(tr.dataset.remitoId));
    tr.classList.toggle('is-selected', on);
    const cb = tr.querySelector('.rmx-check'); if (cb) cb.checked = on;
  });
  const all = document.getElementById('rmx-sel-all');
  if (all) {
    const marcadas = rows.filter(tr => sel.has(String(tr.dataset.remitoId))).length;
    all.checked = rows.length > 0 && marcadas === rows.length;
    all.indeterminate = marcadas > 0 && marcadas < rows.length;
  }
  // Exportar y descargar son de Administración: sin ese rol no hay columna de selección.
  document.getElementById('tabla-remitos')?.classList.toggle('rmx-no-select', PERFIL_USUARIO?.roles?.name !== 'administracion');
  const bar = document.getElementById('rmx-bulk');
  if (!bar) return;
  if (!sel.size) window._rmxSelTodos = false;
  bar.hidden = sel.size === 0;
  const total = window._remitosTotal || 0;
  const todos = !!window._rmxSelTodos;
  const n = document.getElementById('rmx-bulk-count');
  if (n) n.textContent = todos
    ? `Los ${total.toLocaleString('es-AR')} remitos del filtro seleccionados`
    : `${sel.size} ${sel.size === 1 ? 'remito seleccionado' : 'remitos seleccionados'}`;
  const link = document.getElementById('rmx-bulk-all');
  if (link) {
    const paginaCompleta = rows.length > 0 && rows.every(tr => sel.has(String(tr.dataset.remitoId)));
    link.hidden = todos || !paginaCompleta || total <= sel.size;
    link.textContent = `Seleccionar los ${total.toLocaleString('es-AR')} remitos del filtro`;
  }
}
document.addEventListener('change', e => {
  const cb = e.target.closest?.('#tbody-remitos .rmx-check, #rmx-sel-all');
  if (!cb) return;
  const sel = _rmxSeleccion();
  const filas = cb.id === 'rmx-sel-all' ? [...document.querySelectorAll('#tbody-remitos tr.rmx-row')] : [cb.closest('tr')];
  filas.forEach(tr => {
    const id = String(tr?.dataset.remitoId || ''); if (!id) return;
    if (cb.checked) { try { sel.set(id, JSON.parse(tr.getAttribute('data-rem'))); } catch (_) {} }
    else { sel.delete(id); window._rmxSelTodos = false; }
  });
  _rmxSyncSeleccionUI();
});
// Fila de la tabla: el clic abre el detalle (salvo casilla, botones, menú ⋯ o links).
document.addEventListener('click', e => {
  const tr = e.target.closest?.('#tbody-remitos tr.rmx-row');
  if (!tr || e.target.closest('button, a, input, label, details, .rmx-col-check')) return;
  if (window.getSelection && String(window.getSelection()).length) return;
  verRemitoModal(tr);
});
// Tarjeta del celular: tocarla abre el detalle (salvo que se toque un botón).
document.addEventListener('click', e => {
  const card = e.target.closest?.('#mobile-remitos-list .rmx-mcard');
  if (!card || e.target.closest('button, a')) return;
  verRemitoModal(card);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const card = e.target.closest?.('#mobile-remitos-list .rmx-mcard');
  if (!card || e.target !== card) return;
  e.preventDefault();
  verRemitoModal(card);
});
// Cerrar el menú ⋯ al elegir una opción o al tocar afuera.
document.addEventListener('click', e => {
  document.querySelectorAll('#tbody-remitos details.rmx-more[open]').forEach(d => {
    if (!d.contains(e.target) || e.target.closest('.rmx-more-menu button')) d.removeAttribute('open');
  });
});

async function exportarRemitosSeleccionados() {
  if (window._rmxSelTodos) { exportarRemitosExcel(); return; }
  const filas = [..._rmxSeleccion().values()];
  if (!filas.length) return;
  _rmxExportarFilas(filas, 'remitos_seleccion');
}

async function descargarPdfsSeleccionados() {
  let filas = [..._rmxSeleccion().values()];
  if (window._rmxSelTodos) {
    const total = window._remitosTotal || 0;
    if (total > 20 && !confirm(`Vas a descargar ${total} PDF, uno por remito. ¿Seguir?`)) return;
    filas = await fetchRemitosFiltrados({ filtros: window._remitosFiltros ?? _leerFiltrosRemitosUI(), max: 5000 });
  }
  if (!filas.length) return;
  if (filas.length > 1) toast(`Descargando ${filas.length} PDF…`);
  for (const d of filas) {
    const holder = document.createElement('div');
    holder.setAttribute('data-rem', JSON.stringify(d));
    try { await descargarRemitoPDF(holder); } catch (e) { console.error('PDF', d.nro, e); toast(`No se pudo generar el PDF de ${d.srvOrden || d.nro}`, 'error'); }
    await new Promise(r => setTimeout(r, 350));
  }
}

function renderTablaRemitos(data) {
  const tbody = document.getElementById('tbody-remitos');
  const mobileList = document.getElementById('mobile-remitos-list');

  if (!tbody) return;

  tbody.innerHTML = '';
  if (mobileList) mobileList.innerHTML = '';

  const esAdmin = typeof PERFIL_USUARIO !== 'undefined' &&
                  PERFIL_USUARIO?.roles?.name === 'administracion';


  const puedeEditar = esAdmin;
  const esPendiente = r => r.estado === 'pendiente';
  const esGestion = ['administracion', 'supervision'].includes(PERFIL_USUARIO?.roles?.name);
  const sel = _rmxSeleccion();
  data.forEach(r => {
    try {
      const esAnulado = r.estado === 'anulado';
      const esFirmado = r.estado === 'firmado';
      const esCerradoAdmin = r.estado === 'cerrado_admin';
      const esAsignadoAdmin = r.estado === 'pendiente' && r.creadoPor && r.creadoPor !== USUARIO_ACTUAL?.id;
      const estadoPill = _rmxEstadoHTML(r, esAsignadoAdmin);

      const peaje = parseFloat(r.peaje) || 0, excedente = parseFloat(r.excedente) || 0, otros = parseFloat(r.otros) || 0;
      const cobrado = peaje + excedente + otros;
      const detalle = [peaje && `Peaje $${peaje.toLocaleString('es-AR')}`, excedente && `Excedente $${excedente.toLocaleString('es-AR')}`, otros && `Otros $${otros.toLocaleString('es-AR')}`].filter(Boolean).join(' · ');
      const pagos = (r.pago || '—').split('+').map(p => p.trim()).filter(p => p && p !== '—');
      const pagoHTML = pagos.length
        ? pagos.map(p => `<span class="rmx-pay">${_rmxEsc(p)}</span>`).join('<span class="rmx-pay-sep">+</span>')
        : '<span class="rmx-muted">—</span>';
      const [fecha, hora] = String(r.fecha || '—').split(' ');

      // Una acción visible según el caso; el resto en ⋯ (ver remitos-admin-panel-v1.js).
      const vinculado = !!r.operatorServiceId;
      const revisar = esAdmin && vinculado && esFirmado && r.addonsVersion === 2 && !['approved', 'adjusted'].includes(r.addonsReviewStatus);
      const firmadoMs = Date.parse(r.firmadoAt || '') || 0;
      const porEnviar = esAdmin && esFirmado && !r.envio && r.envio !== undefined && Date.now() - firmadoMs < 60 * 864e5;
      const menu = [
        esAdmin && !esPendiente(r) ? `<button type="button" class="btn-pdf-remito">Descargar PDF</button>` : '',
        esAdmin && esFirmado ? `<button type="button" data-rmx-action="enviar">${r.envio ? 'Reenviar al cliente' : 'Enviar al cliente'}</button>` : '',
        esAdmin && vinculado ? `<button type="button" data-rmx-action="servicio">Ir al servicio</button>` : '',
        puedeEditar && !esAnulado ? `<button type="button" data-rmx-action="corregir">Corregir datos</button>` : '',
        esAdmin && !vinculado && !esAnulado ? `<button type="button" class="is-danger" data-rmx-action="anular">Anular remito</button>` : '',
      ].filter(Boolean).join('');
      const acciones = `<div class="rmx-row-actions">
          ${!esFirmado && !esAnulado && !esCerradoAdmin && !esGestion && (!r.historyEntry || r.historyState === 'pendiente') ? `<button class="rmx-act primary btn-firmar-remito" type="button">Completar</button>` : ''}
          ${revisar ? `<button class="rmx-act is-review" type="button" data-rmx-action="revisar">Revisar</button>` : porEnviar ? `<button class="rmx-act is-send" type="button" data-rmx-action="enviar" data-ax-explica title="Todavía no se envió al cliente">Enviar</button>` : `<button class="rmx-act btn-ver-remito" type="button">Ver</button>`}
          ${menu ? `<details class="rmx-more"><summary aria-label="Más acciones" title="Más acciones">⋯</summary><div class="rmx-more-menu">${menu}</div></details>` : ''}
        </div>`;

      const tr = document.createElement('tr');
      tr.setAttribute('data-rem', JSON.stringify(r));
      tr.className = `fila-remito rmx-row estado-${r.estado}${esAnulado ? ' is-anulado' : ''}${sel.has(String(r.id)) ? ' is-selected' : ''}`;
      tr.dataset.remitoId = r.id;
      tr.innerHTML = `
        <td class="rmx-col-check"><input type="checkbox" class="rmx-check" aria-label="Seleccionar remito ${_rmxEsc(r.nro)}" ${sel.has(String(r.id)) ? 'checked' : ''}></td>
        <td title="Remito ${_rmxEsc(r.nro)}"><span class="rmx-srv">${_rmxEsc(r.srvOrden || '—')}</span>${r.srvNumero ? `<span class="rmx-sub">${_rmxEsc(r.srvNumero)}</span>` : ''}</td>
        <td class="rmx-date"><span>${_rmxEsc(fecha)}</span><span class="rmx-sub">${_rmxEsc(hora || '')}</span></td>
        <td class="rmx-client"><span>${_rmxEsc(r.cliente || '—')}</span></td>
        <td class="rmx-vehicle"><span class="rmx-plate">${_rmxEsc(r.patente || '—')}</span>${r.marca ? `<span class="rmx-sub">${_rmxEsc(r.marca)}</span>` : ''}</td>
        <td>${r.tipoReal ? `<span class="rmx-type">${_rmxEsc(r.tipoReal)}</span>` : '<span class="rmx-type is-empty">Sin clasificar</span>'}</td>
        <td class="rmx-col-tolls">${window.AuxiliosHistoryTolls?.render(r.historyTolls)||'<span class="rmx-muted">Peajes no disponibles</span>'}</td>
        <td class="rmx-money"${detalle ? ` data-ax-explica title="${_rmxEsc(detalle)}"` : ''}>${cobrado ? `$ ${cobrado.toLocaleString('es-AR')}` : '<span class="rmx-muted">—</span>'}</td>
        <td><div class="rmx-pays">${pagoHTML}</div></td>
        <td>${estadoPill}</td>
        <td>${acciones}</td>`;
      tbody.appendChild(tr);
    } catch (err) {
      console.error(`❌ Error dibujando remito ${r?.nro}:`, err);
    }
  });
  _rmxSyncSeleccionUI();

  // Mobile card list — pendientes primero, máximo 3 visible inicialmente
  if (mobileList) {
    mobileList.innerHTML = '';

    // Tarjetas compactas (misma paleta que la tabla): una línea de identificación,
    // una de cliente + monto y una de datos. Tocar la tarjeta abre el detalle.
    const esGestionM = ['administracion', 'supervision'].includes(PERFIL_USUARIO?.roles?.name);
    const mobileSorted = [...data].sort((a, b) =>
      (a.estado === 'pendiente' && !a.historyEntry ? 0 : 1) - (b.estado === 'pendiente' && !b.historyEntry ? 0 : 1)
    );
    mobileSorted.forEach(r => {
      const pendiente = r.estado === 'pendiente' && (!r.historyEntry || r.historyState === 'pendiente');
      const cobrado = (parseFloat(r.peaje) || 0) + (parseFloat(r.excedente) || 0) + (parseFloat(r.otros) || 0);
      const tipo = r.tipoReal || (esGestionM || !r.tipo || r.tipo === '—' ? 'Sin clasificar' : r.tipo);
      const meta = [r.patente, tipo, r.fecha].filter(Boolean).map(_rmxEsc).join(' · ');
      const mcard = document.createElement('div');
      mcard.className = `mobile-card-remito rmx-mcard estado-${r.estado}${r.estado === 'anulado' ? ' is-anulado' : ''}`;
      mcard.setAttribute('data-rem', JSON.stringify(r));
      mcard.setAttribute('role', 'button');
      mcard.tabIndex = 0;
      if (r.historyEntry && !esGestionM) {
        // Historial del chofer: misma lectura que las tarjetas de Servicios de Operaciones
        // (rótulos chicos, recorrido con puntos, cobro con su medio de pago).
        mcard.classList.add('dhc-card');
        mcard.style.setProperty('--i', String(Math.min(mobileList.children.length, 10)));
        const [fh, hh] = String(r.fecha || '—').split(' ');
        const medio = r.pago && r.pago !== '—' ? r.pago.split('+').join(' + ') : (cobrado ? 'Medio sin informar' : '');
        const peajes = r.historyTolls && !r.historyTolls.load_error && (r.historyTolls.history_tolls || []).length
          ? `<div class="dhc-field dhc-tolls"><small>Peajes</small>${window.AuxiliosHistoryTolls?.render(r.historyTolls, { compact: true }) || ''}</div>` : '';
        mcard.innerHTML = `
        <div class="rmx-mc-top"><span class="rmx-mc-srv">${_rmxEsc(r.srvOrden || r.nroSrv || 'Sin N° de servicio')}</span>${_rmxEstadoHTML(r)}</div>
        <div class="dhc-grid">
          <div class="dhc-field"><small>Fecha</small><b>${_rmxEsc(fh)}</b>${hh ? `<span>${_rmxEsc(hh)}</span>` : ''}</div>
          <div class="dhc-field"><small>Tipo</small><span class="dhc-pill">${_rmxEsc(tipo)}</span></div>
        </div>
        <div class="dhc-field dhc-route"><small>Recorrido</small><p><i class="is-from"></i>${_rmxEsc(r.origen || '—')}</p><p><i class="is-to"></i>${_rmxEsc(r.destino || '—')}</p></div>
        <div class="dhc-grid">
          <div class="dhc-field"><small>Cliente</small><b>${_rmxEsc(r.cliente || 'Sin nombre')}</b><span>${_rmxEsc([r.patente, r.marca].filter(Boolean).join(' · ') || '—')}</span></div>
          <div class="dhc-field"><small>Cobrado</small><b>${cobrado ? `$ ${cobrado.toLocaleString('es-AR')}` : '—'}</b>${medio ? `<span class="dhc-pay">${_rmxEsc(medio)}</span>` : ''}</div>
        </div>
        ${peajes}
        ${pendiente ? `<button class="rmx-mc-cta btn-firmar-remito" type="button">Completar remito</button>` : ''}`;
        mobileList.appendChild(mcard);
        return;
      }
      mcard.innerHTML = `
        <div class="rmx-mc-top"><span class="rmx-mc-srv">${_rmxEsc(r.srvOrden || r.nroSrv || 'Sin N° de servicio')}</span>${_rmxEstadoHTML(r)}</div>
        <div class="rmx-mc-main"><span class="rmx-mc-client">${_rmxEsc(r.cliente || '—')}</span>${cobrado ? `<span class="rmx-mc-money">$ ${cobrado.toLocaleString('es-AR')}</span>` : ''}</div>
        <div class="rmx-mc-meta">${meta}</div>
        ${window.AuxiliosHistoryTolls?.render(r.historyTolls,{heading:true})||''}
        ${pendiente && !esGestionM ? `<button class="rmx-mc-cta btn-firmar-remito" type="button">Completar remito</button>` : ''}`;
      mobileList.appendChild(mcard);
    });
  }

}

// ── FASE 3 OFFLINE: remitos del outbox aún sin sincronizar ───────────────────
// Muestra al tope de la lista los remitos encolados en el outbox (tipos
// 'remito_completo' / 'remito_pendiente') como cards NO clickeables con badge
// "Pendiente de sincronizar", para que el chofer sepa que existen.
async function _renderRemitosOutboxPendientes() {
  if (typeof obPendientes !== 'function') return;
  const tbody      = document.getElementById('tbody-remitos');
  const mobileList = document.getElementById('mobile-remitos-list');
  if (!tbody && !mobileList) return;

  // Limpiar cards previas (re-render idempotente)
  document.querySelectorAll('.remito-outbox-pendiente').forEach(el => el.remove());

  let ops = [];
  try { ops = await obPendientes(); } catch (e) { return; }
  const remitosOps = ops
    .filter(o => (o.tipo === 'remito_completo' || o.tipo === 'remito_pendiente') && o.payload)
    .reverse(); // más nuevos primero

  remitosOps.forEach(op => {
    const p       = op.payload || {};
    const nro     = p.nro_remito    || '—';
    const cliente = p.razon_social  || '—';
    const tipo    = p.tipo_servicio || '—';
    const patente = p.patente       || '—';
    const badge   = '<span class="pill pill-amber" style="white-space:nowrap">📴 Pendiente de sincronizar</span>';

    if (tbody) {
      const tr = document.createElement('tr');
      tr.className = 'remito-outbox-pendiente';
      tr.style.cssText = 'background:rgba(245,166,35,0.06);pointer-events:none';
      tr.innerHTML = `
        <td class="rmx-col-check"></td>
        <td><span class="rmx-srv">${p.nro_servicio || '—'}</span><span class="rmx-sub">${nro}</span></td>
        <td style="font-size:11px;color:var(--muted)">—</td>
        <td class="rmx-client"><span>${cliente}</span></td>
        <td class="rmx-vehicle"><span class="rmx-plate">${patente}</span></td>
        <td><span class="rmx-type">${tipo}</span></td>
        <td class="rmx-col-tolls"><span class="rmx-muted">Pendiente de sincronizar</span></td>
        <td style="font-size:11px;color:var(--muted)">—</td>
        <td style="font-size:11px;color:var(--muted)">—</td>
        <td>${badge}</td>
        <td style="font-size:10px;color:var(--muted)">Se sincroniza con señal</td>`;
      tbody.insertBefore(tr, tbody.firstChild);
    }

    if (mobileList) {
      const mcard = document.createElement('div');
      mcard.className = 'mobile-card-remito remito-outbox-pendiente';
      mcard.style.cssText = 'pointer-events:none;border-color:rgba(245,166,35,0.4)';
      mcard.innerHTML = `
        <div class="card-header-main">
          <div><span class="text-codigo">N° ${nro}</span><span class="text-patente">${patente}</span></div>
          ${badge}
        </div>
        <div style="font-size:13px;font-weight:600">${tipo}</div>
        <div style="font-size:12px;color:var(--muted)">Cliente: ${cliente}</div>
        <div style="font-size:10px;color:var(--muted);margin-top:6px">Guardado en el teléfono — se sincroniza cuando haya señal</div>`;
      mobileList.insertBefore(mcard, mobileList.firstChild);
    }
  });
}

// --- LÓGICA DE PAGOS (Refactorizada y Segura) ---
let firmaPago1 = '';
let firmaPago2 = '';
let firmaPagoMixtoActivo = false;

// 🛠 HELPER: Centraliza la lectura de inputs para evitar errores y código repetido
function obtenerValorNumericoFirma(id) {
  const valor = parseFloat(document.getElementById(id)?.value);
  return isNaN(valor) ? 0 : valor;
}

// --- FIX: LECTURA SEGURA DE DINERO (ARGENTINA) ---

// Esta función lee lo que escribe el chofer y lo limpia de puntos o comas
function leerPlata(id) {
  const el = document.getElementById(id);
  if (!el || !el.value) return 0;
  
  // Si el chofer escribe "9.000" o "9000,50", lo pasamos a "9000" o "9000.50" para que JS lo entienda
  let valorLimpio = el.value.replace(/\./g, '').replace(',', '.');
  
  return parseFloat(valorLimpio) || 0;
}

// ==========================================
// FIX DEFINITIVO: MATEMÁTICA DE PAGOS (NUEVO REMITO)
// ==========================================

function calcularTotal() {
  // 1. Leemos los valores puros directamente de las cajas de texto
  const peaje = parseFloat(document.getElementById('imp-peaje')?.value) || 0;
  const excedente = parseFloat(document.getElementById('imp-excedente')?.value) || 0;
  const otros = parseFloat(document.getElementById('imp-otros')?.value) || 0;
  
  // 2. Suma matemática pura
  const total = peaje + excedente + otros;
  
  // 3. Formateamos el texto en pantalla (ESTO ES SOLO VISUAL)
  const totalVisual = document.getElementById('imp-total');
  if (totalVisual) {
    totalVisual.textContent = '$' + total.toLocaleString('es-AR');
  }
  
  // 4. Revisamos si el segundo panel de pago está abierto
  const m1El = document.getElementById('pago1-monto');
  const p2Container = document.getElementById('pago2-container');
  const isMixto = p2Container && p2Container.style.display !== 'none';

  // Si es un solo pago, le mandamos el número puro (Ej: 9000, no 9.000)
  if (m1El && !isMixto) {
    m1El.value = total > 0 ? total : ''; 
  }
  
  // Si hay dos pagos, que se encargue la otra función
  if (isMixto) {
    calcPagoAuto();
  }
}

function calcPagoAuto() {
  const m2El = document.getElementById('pago2-monto');
  const p2Container = document.getElementById('pago2-container');
  
  // Si no está abierto el segundo pago, no hacemos nada
  if (!m2El || !p2Container || p2Container.style.display === 'none') return;

  // ¡MAGIA ACÁ! Volvemos a sumar las cajas, NO LEEMOS el texto visual con el signo $
  const peaje = parseFloat(document.getElementById('imp-peaje')?.value) || 0;
  const excedente = parseFloat(document.getElementById('imp-excedente')?.value) || 0;
  const otros = parseFloat(document.getElementById('imp-otros')?.value) || 0;
  const totalGeneral = peaje + excedente + otros;

  const monto1 = parseFloat(document.getElementById('pago1-monto')?.value) || 0;
  
  // Restamos
  const resto = totalGeneral - monto1;
  m2El.value = resto > 0 ? resto : '';
  
  if (typeof actualizarPagoResumen === 'function') {
    actualizarPagoResumen();
  }
}
// --- INTERFAZ Y ESTILOS ---

function selFirmaPago(el, pago, slot) {
  const containerId = slot === 2 ? 'firma-pago-opts2' : 'firma-pago-opts';
  
  // Reset visual de los botones del contenedor correspondiente
  document.querySelectorAll(`#${containerId} > div`).forEach(o => {
    o.style.borderColor = 'var(--border)';
    o.style.background  = 'var(--bg)';
  });
  
  // Activar botón seleccionado
  el.style.borderColor = 'var(--amber)';
  el.style.background  = 'var(--amber-lo)';
  
  // Guardar en variable global
  if (slot === 2) firmaPago2 = pago; 
  else firmaPago1 = pago;
  
  actualizarFirmaPagoResumen();
}

function activarFirmaPagoMixto() {
  firmaPagoMixtoActivo = true;
  document.getElementById('firma-pago2-container').style.display = 'block';
  document.getElementById('firma-btn-add-pago2').style.display = 'none';
  calcFirmaPagoAuto();
  actualizarFirmaPagoResumen();
}

function desactivarFirmaPagoMixto() {
  firmaPagoMixtoActivo = false;
  firmaPago2 = '';
  
  document.getElementById('firma-pago2-container').style.display = 'none';
  document.getElementById('firma-btn-add-pago2').style.display = '';
  document.getElementById('firma-pago2-monto').value = '';
  
  // Reset visual de opciones de pago 2
  document.querySelectorAll('#firma-pago-opts2 > div').forEach(o => {
    o.style.borderColor = 'var(--border)'; 
    o.style.background = 'var(--bg)';
  });
  
  // Al desactivar el mixto, el pago 1 vuelve a absorber todo el total
  calcularTotalFirma(); 
  actualizarFirmaPagoResumen();
}

function actualizarFirmaPagoResumen() {
  const inputHidden = document.getElementById('firma-pago-selected');
  if (!inputHidden) return;
  
  if (firmaPagoMixtoActivo && firmaPago1 && firmaPago2) {
    inputHidden.value = `${firmaPago1}+${firmaPago2}`;
  } else {
    inputHidden.value = firmaPago1 || '';
  }
}

function resetFirmaPagoForm() {
  firmaPago1 = ''; 
  firmaPago2 = ''; 
  firmaPagoMixtoActivo = false;
  
  const container2 = document.getElementById('firma-pago2-container');
  const btnAdd = document.getElementById('firma-btn-add-pago2');
  
  if (container2) container2.style.display = 'none';
  if (btnAdd) btnAdd.style.display = '';
  
  // Limpiar inputs numéricos
  ['firma-pago1-monto', 'firma-pago2-monto'].forEach(id => {
    const el = document.getElementById(id); 
    if (el) el.value = '';
  });
  
  // Reset visual de los métodos de pago
  ['firma-pago-opts', 'firma-pago-opts2'].forEach(cid => {
    document.querySelectorAll(`#${cid} > div`).forEach(o => {
      o.style.borderColor = 'var(--border)'; 
      o.style.background = 'var(--bg)';
    });
  });
  
  const inputHidden = document.getElementById('firma-pago-selected');
  if (inputHidden) inputHidden.value = '';
  
  const totalVisual = document.getElementById('firma-imp-total');
  if (totalVisual) totalVisual.textContent = '$0';
}

function _abrirDetalleMovil(titulo, htmlContent) {
  if (window.innerWidth > 600) return;
  const tituloEl = document.getElementById('mmd-titulo');
  const bodyEl   = document.getElementById('mmd-body');
  if (tituloEl) tituloEl.textContent = titulo;
  if (bodyEl)   bodyEl.innerHTML     = htmlContent;
  openModal('modal-mobile-detalle');
}

function _journeyColumns(fecha, movil, km, servicios, pill, motor = '') {
  const esc=value=>String(value??'—').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  const shortDate=String(fecha).replace(/^(\d{2})-(\d{2})-\d{2}(\d{2})$/, '$1/$2/$3');
  return '<div class="journey-col"><span class="journey-col-label">Fecha</span><strong>'+esc(shortDate)+'</strong></div>'
    +'<div class="journey-col"><span class="journey-col-label">Móvil</span><strong>'+esc(movil)+'</strong></div>'
    +'<div class="journey-col"><span class="journey-col-label">Km y servicios</span><strong>'+esc(km)+' km</strong><span>'+servicios+' '+(servicios===1?'servicio':'servicios')+'</span>'+(motor?'<span class="journey-motor">'+esc(motor)+'</span>':'')+'</div>'
    +'<div class="journey-col journey-status"><span class="journey-col-label">Estado</span>'+pill+'</div>';
}

function renderHistorialJornadas(data) {
  const tbody    = document.getElementById('tbody-historial-jornadas');
  const mList    = document.getElementById('mobile-jornadas-list');
  if (!tbody) return;
  tbody.innerHTML = '';
  if (mList) mList.innerHTML = '';

  const borderColor = { cerrada: '#4ade80', abierta: '#f59e0b', anulada: '#ef4444' };

  data.forEach(j => {
    const tallerPill = j.taller
      ? `<span class="pill pill-amber">Sí</span>`
      : `<span class="pill pill-muted">No</span>`;
    const estadoPill = j.estado === 'abierta'
      ? `<span class="pill pill-amber">Abierta</span>`
      : j.estado === 'anulada' ? `<span class="pill pill-red">Anulada</span>` : `<span class="pill pill-green">Cerrada</span>`;

    // Horas de motor: sólo los camiones con horómetro.
    const motorTxt = _horasMotorTexto(j.horasMotorInicio, j.horasMotorFinal);
    const motorRango = j.horasMotorInicio != null
      ? `${_fmtHoras(j.horasMotorInicio)} → ${j.horasMotorFinal != null ? _fmtHoras(j.horasMotorFinal) : '—'} h`
      : '';

    // ── Desktop: fila de tabla ──
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><b>${j.fecha}</b></td>
      <td style="font-family:'DM Mono';font-weight:600">${j.camion}</td>
      <td style="font-family:'DM Mono'">${j.kmInicio}</td>
      <td style="font-family:'DM Mono'">${j.kmFinal}</td>
      <td><span style="font-family:'DM Mono';color:var(--amber);font-weight:600">${j.kmRec} km</span>${motorTxt ? `<div style="font-size:10px;color:var(--muted)" title="Horas de motor: ${_escHtml(motorRango)}">${_escHtml(motorTxt)}</div>` : ''}</td>
      <td>${j.horas} hs</td>
      <td>${tallerPill}</td>
      <td>${estadoPill}</td>`;
    tbody.appendChild(tr);

    // ── Mobile: fila compacta + modal de detalle ──
    if (!mList) return;
    const color   = borderColor[j.estado] || '#4ade80';
    const titulo  = `${j.fecha} · ${j.camion}`;
    const detalle = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">
        <div>
          <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">KM Inicio</div>
          <div style="color:var(--text);font-size:12px;font-family:'DM Mono'">${j.kmInicio}</div>
        </div>
        <div>
          <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">Taller</div>
          <div style="font-size:12px">${j.taller ? '<span style="color:var(--amber);font-weight:600">Sí</span>' : '<span style="color:var(--muted)">No</span>'}</div>
        </div>
        <div>
          <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">KM Final</div>
          <div style="color:var(--text);font-size:12px;font-family:'DM Mono'">${j.kmFinal}</div>
        </div>
        <div>
          <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">Hs Totales</div>
          <div style="color:var(--text);font-size:12px">${j.horas} hs</div>
        </div>
      </div>
      ${motorRango ? `
      <div style="border-top:1px solid var(--border);padding:10px 0;display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">Horas de motor</span>
        <span style="color:var(--text);font-size:12px;font-family:'DM Mono'">${_escHtml(motorRango)}</span>
      </div>` : ''}
      <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;align-items:center;gap:8px">
        <span style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">Recorrido</span>
        <span style="color:#4ade80;font-size:16px;font-weight:700;font-family:'DM Mono'">${j.kmRec} km</span>
      </div>`;

    const row = document.createElement('div');
    row.className = `journey-columns${j.estado === 'abierta' ? ' is-open' : ''}`;
    row.style.borderLeftColor = color;
    row.innerHTML = _journeyColumns(j.fecha,j.camion,j.kmRec,j.servicios??0,estadoPill,motorTxt);
    row.onclick = () => _abrirDetalleMovil(titulo, detalle);
    mList.appendChild(row);
  });

  // Solo las últimas jornadas a la vista; el resto vive en el modal "Mis Jornadas"
  // que abre el botón "Ver historial completo" que ya está debajo del listado.
  // (Antes un "Ver más" desplegaba todo acá y colapsaba el módulo.)
  if (mList) Array.from(mList.children).forEach(el => {
    if (!el.classList.contains('is-open')) el.remove();
  });
  Array.from(tbody.children).slice(10).forEach(el => { el.remove(); });
}

function _resetJornadasMobile() {
  const mList = document.getElementById('mobile-jornadas-list');
  if (!mList) return;
  const existingBtn = mList.querySelector('button');
  if (existingBtn) existingBtn.remove();
  Array.from(mList.children).forEach(el => {
    if (!el.classList.contains('is-open')) el.remove();
  });
}

// ── MODAL "MIS JORNADAS" (historial completo paginado) ────────
const _JHIST_PAGINA = 20;
let _jhistOffset   = 0;
let _jhistDriverId = null;

async function abrirHistorialJornadas() {
  const esChofer = PERFIL_USUARIO?.roles?.name === 'chofer';
  if (esChofer && window.AuxiliosDriverKm?.openHistory()) return;
  const filtro   = document.getElementById('jhist-admin-filtro');
  const sel      = document.getElementById('jhist-select-chofer');

  if (esChofer) {
    if (filtro) filtro.style.display = 'none';
    _jhistDriverId = USUARIO_ACTUAL?.id || null;
  } else {
    if (filtro) filtro.style.display = 'block';
    if (sel && sel.options.length === 0) {
      const { data } = await _db.from('users').select('user_id, full_name').eq('role_id', 3).order('full_name');
      (data || []).forEach(u => {
        const opt = document.createElement('option');
        opt.value = u.user_id;
        opt.textContent = u.full_name;
        sel.appendChild(opt);
      });
    }
    _jhistDriverId = sel?.value || null;
  }

  openModal('modal-historial-jornadas');
  await _jhistCargarPagina(true);
}

function _jhistCambiarChofer() {
  const sel = document.getElementById('jhist-select-chofer');
  _jhistDriverId = sel?.value || null;
  _jhistCargarPagina(true);
}

function _jhistFecha(iso) {
  // 'AAAA-MM-DD' → 'DD/MM/AA'
  if (!iso) return '—';
  const p = String(iso).slice(0, 10).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0].slice(2)}` : '—';
}

function _jhistHora(h) {
  return h ? String(h).slice(0, 5) : '—';
}

async function _jhistCargarPagina(reset) {
  const lista  = document.getElementById('jhist-lista');
  const btnMas = document.getElementById('jhist-btn-mas');
  if (!lista) return;

  if (reset) {
    _jhistOffset = 0;
    lista.innerHTML = '<div class="jhist-vacio">Cargando jornadas...</div>';
  }
  if (btnMas) { btnMas.disabled = true; btnMas.textContent = 'Cargando...'; }

  if (!_jhistDriverId) {
    lista.innerHTML = '<div class="jhist-vacio">No hay chofer seleccionado.</div>';
    if (btnMas) btnMas.style.display = 'none';
    return;
  }

  const { data, error } = await _db.from('daily_logs')
    .select('log_id, log_date, truck_id, km_inicio, km_final, horas_inicio, horas_final, hora_inicio, hora_fin, status, trucks(plate), remitos!remitos_log_id_fkey(status)')
    .eq('driver_id', _jhistDriverId)
    .order('log_date', { ascending: false })
    .range(_jhistOffset, _jhistOffset + _JHIST_PAGINA - 1);

  if (btnMas) { btnMas.disabled = false; btnMas.textContent = 'Cargar más'; }

  if (error) {
    console.error('_jhistCargarPagina:', error);
    if (reset) lista.innerHTML = '<div class="jhist-vacio" style="color:var(--red)">No se pudieron cargar las jornadas. Probá de nuevo.</div>';
    return;
  }

  if (reset) lista.innerHTML = '';
  const rows = data || [];

  if (reset && rows.length === 0) {
    lista.innerHTML = '<div class="jhist-vacio">Todavía no hay jornadas registradas.</div>';
    if (btnMas) btnMas.style.display = 'none';
    return;
  }

  rows.forEach(j => {
    const abierta = j.status === 'open';
    const movil   = j.trucks?.plate || '—';
    const kmRec   = (j.km_final != null && j.km_inicio != null)
      ? Math.max(0, Number(j.km_final) - Number(j.km_inicio)).toLocaleString('es-AR') + ' km'
      : '—';
    const servicios = (j.remitos || []).filter(r=>r.status!=='anulado').length;
    const pill    = abierta
      ? '<span class="pill pill-amber">Abierta</span>'
      : j.status === 'void' ? '<span class="pill pill-red">Anulada</span>' : '<span class="pill pill-green">Cerrada</span>';

    const row = document.createElement('div');
    row.className = 'journey-columns';
    row.style.borderLeftColor = abierta ? 'var(--amber)' : j.status==='void' ? 'var(--red)' : 'var(--green)';
    row.innerHTML = _journeyColumns(_jhistFecha(j.log_date),movil,kmRec.replace(/ km$/, ''),servicios,pill,_horasMotorTexto(j.horas_inicio, j.horas_final));
    lista.appendChild(row);
  });

  _jhistOffset += rows.length;
  // Si vino la página completa, puede haber más
  if (btnMas) btnMas.style.display = rows.length === _JHIST_PAGINA ? 'block' : 'none';
}

function renderServiciosDia(data) {
  const tbody = document.querySelector('#tabla-viajes tbody');
  const mList = document.getElementById('mobile-viajes-list');
  if (!tbody) return;
  tbody.innerHTML = '';
  if (mList) mList.innerHTML = '';

  const borderColor = { completado: '#4ade80', 'en curso': '#f59e0b', anulado: '#ef4444', pendiente: '#f59e0b' };
  const estadoPillHtml = (estado) => {
    if (estado === 'completado') return `<span class="pill pill-green">✓ Completado</span>`;
    if (estado === 'anulado')    return `<span class="pill pill-red">✕ Anulado</span>`;
    return `<span class="pill pill-amber">⏳ Pendiente</span>`;
  };

  data.forEach(s => {
    const kmCell = s.km
      ? `<span style="font-family:'DM Mono';color:var(--amber)">${s.km} km</span>`
      : `<span style="color:var(--muted)">—</span>`;

    // ── Desktop: fila de tabla (sin cambios) ──
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="color:var(--muted);font-family:'DM Mono'">${s.num}</td>
      <td><span style="font-family:'DM Mono';color:var(--amber);font-size:11px">${s.nroSrv}</span></td>
      <td><span style="font-family:'DM Mono';font-weight:600">${s.patente}</span></td>
      <td><span class="pill pill-blue">${s.tipo}</span></td>
      <td>${s.origen}</td>
      <td>${s.destino}</td>
      <td style="font-family:'DM Mono'">${s.salida}</td>
      <td>${kmCell}</td>
      <td>${estadoPillHtml(s.estado)}</td>`;
    tbody.appendChild(tr);

    // ── Mobile: fila compacta + modal de detalle ──
    if (!mList) return;
    const color  = borderColor[s.estado] || '#f59e0b';
    const titulo = `N° ${s.nroSrv} · ${s.patente}`;
    const detalle = `
      <div style="background:var(--bg);border-radius:8px;padding:10px 12px;margin-bottom:12px;display:flex;align-items:center;gap:8px">
        <span style="color:var(--text);font-size:12px;font-weight:600;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${s.origen}</span>
        <span style="color:#3b82f6;font-size:18px">→</span>
        <span style="color:var(--text);font-size:12px;font-weight:600;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right">${s.destino}</span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:8px">
        <div>
          <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">Salida</div>
          <div style="color:var(--text);font-size:11px;font-family:'DM Mono'">${s.salida}</div>
        </div>
        <div>
          <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">KM</div>
          <div style="color:var(--amber);font-size:11px;font-family:'DM Mono';font-weight:600">${s.km || '—'}</div>
        </div>
        <div>
          <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">Peaje</div>
          <div style="color:var(--text);font-size:11px;font-family:'DM Mono'">${s.peaje}</div>
        </div>
        <div>
          <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.4px">Excedente</div>
          <div style="color:var(--text);font-size:11px;font-family:'DM Mono'">${s.excedente}</div>
        </div>
      </div>`;

    const row = document.createElement('div');
    row.style.cssText = `background:var(--card);border:1px solid var(--border);border-left:3px solid ${color};border-radius:8px;padding:10px 12px;margin-bottom:6px;display:flex;align-items:center;gap:8px;cursor:pointer`;
    row.innerHTML = `
      <div style="flex:1;min-width:0">
        <div style="color:var(--text);font-size:11px;font-weight:700">${s.nroSrv} · <span style="color:var(--amber)">${s.patente}</span></div>
        <div style="color:var(--muted);font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${s.origen} → ${s.destino}</div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
        ${estadoPillHtml(s.estado)}
        <span style="color:var(--muted2);font-size:16px">›</span>
      </div>`;
    row.onclick = () => _abrirDetalleMovil(titulo, detalle);
    mList.appendChild(row);
  });

  const counter = document.getElementById('viajes-counter');
  if (counter) counter.textContent = `${data.length} servicios registrados`;
}

// ═══════════════════════════════════════════
// 3. DELEGACIÓN DE EVENTOS GLOBALES (No necesitan DOMContentLoaded)
// ═══════════════════════════════════════════

// Cerrar modales con ESC (Tu bloque C)
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open').forEach(m => closeModal(m.id));
    }
    });




let _guardandoRemitoPendiente = false;
function _mostrarBorradorEnServiciosActivos() {
  showRemitosView('lista');
  window.cambiarVistaServiciosChofer?.('active');
}

const SIDENAV_COLLAPSED_KEY = 'auxilios.sidenav.collapsed';
function setSidenavCollapsed(collapsed, { persist = true } = {}) {
  const value = !!collapsed;
  document.body.classList.toggle('nav-collapsed', value);
  const button = document.querySelector('.nav-collapse');
  if (button) {
    button.setAttribute('aria-expanded', String(!value));
    button.setAttribute('aria-label', value ? 'Expandir menú' : 'Contraer menú');
    button.title = value ? 'Expandir menú' : 'Contraer menú';
  }
  if (persist) { try { localStorage.setItem(SIDENAV_COLLAPSED_KEY, value ? '1' : '0'); } catch (_) {} }
}
function toggleSidenav() { _navAutoCollapsed = false; setSidenavCollapsed(!document.body.classList.contains('nav-collapsed')); }
/* En Servicios, en pantallas de notebook, el menú se contrae solo para que entre
   la tabla entera. No se guarda: al salir de Servicios vuelve como estaba. Si la
   persona lo abre o cierra a mano, manda lo que eligió. */
let _navAutoCollapsed = false;
function _menuAutomaticoServicios(name) {
  const notebook = window.innerWidth > 720 && window.innerWidth <= 1600;
  if (name === 'operaciones' && notebook && !document.body.classList.contains('nav-collapsed')) {
    _navAutoCollapsed = true;
    setSidenavCollapsed(true, { persist: false });
  } else if (name !== 'operaciones' && _navAutoCollapsed) {
    _navAutoCollapsed = false;
    setSidenavCollapsed(false, { persist: false });
  }
}
try { setSidenavCollapsed(localStorage.getItem(SIDENAV_COLLAPSED_KEY) === '1'); } catch (_) { setSidenavCollapsed(false); }
function _actualizarEstadoGuardadoRemito(btn, texto) {
  if (btn) btn.textContent = texto;
}
async function guardarRemitoPendiente() {
  if (_guardandoRemitoPendiente) {
    toast('El remito ya se está guardando. Esperá un momento.', 'info');
    return false;
  }
  const btnPendiente = document.getElementById('btn-pendiente-footer');
  const textoPendiente = btnPendiente?.textContent || '💾 Guardar y seguir después';
  _guardandoRemitoPendiente = true;
  if (btnPendiente) {
    btnPendiente.disabled = true;
    btnPendiente.textContent = '⏳ Guardando…';
  }
  try {
  const nro       = document.getElementById('rem-nro')?.value;
  const patente   = document.getElementById('rem-patente')?.value?.trim() || '';
  const km        = document.getElementById('rem-km')?.value || '0';
  const origen    = document.getElementById('rem-origen')?.value?.trim() || '';
  const destino   = document.getElementById('rem-destino')?.value?.trim() || '';
  const cliente   = document.getElementById('rem-cliente')?.value || '';
  const cuit      = document.getElementById('rem-cuit')?.value?.trim() || '';
  const telefono  = document.getElementById('rem-telefono')?.value?.trim() || '';
  const peaje     = parseFloat(document.getElementById('imp-peaje')?.value)     || 0;
  const excedente = parseFloat(document.getElementById('imp-excedente')?.value) || 0;
  const otros     = parseFloat(document.getElementById('imp-otros')?.value)     || 0;
  const observaciones = document.getElementById('rem-observaciones')?.value?.trim() || null;
  const nroSrv    = document.getElementById('rem-nro-prestadora')?.value || null;

  // ── Validaciones ──────────────────────────────────────
  if (!patente) { toast('Ingresá la patente del vehículo', 'error'); return false; }
  if (!origen)  { toast('Ingresá el origen del servicio', 'error'); return false; }
  if (!destino) { toast('Ingresá el destino del servicio', 'error'); return false; }

  // ── Registro Silencioso (Asignación a la jornada) ─────
  let _logId = _jornadasAbiertasCache?.[0]?.log_id || _jornadaActivaLocal?.log_id || null;
  _logId = await _resolverLogIdLocal(_logId);

  // ── Empaquetado de Datos ──────────────────────────────
  let operatorServiceId = typeof obtenerServicioActivoRemito === 'function'
    ? obtenerServicioActivoRemito()
    : sessionStorage.getItem('auxilios_phase3_service_id');
  let servicioAsignado = typeof window.obtenerServicioAsignadoRemito === 'function'
    ? window.obtenerServicioAsignadoRemito()
    : null;
  if (!operatorServiceId && (typeof esRemitoAdHocActivo === 'function' ? esRemitoAdHocActivo() : sessionStorage.getItem('auxilios_driver_ad_hoc_mode') === '1')
      && navigator.onLine && typeof window.resolverServicioAsignadoParaRemito === 'function') {
    const detected = await window.resolverServicioAsignadoParaRemito();
    if (detected?.service_id) {
      operatorServiceId = detected.service_id;
      servicioAsignado = detected;
      toast(`El borrador se vinculará al servicio ${detected.service_order_number || detected.service_number || 'asignado'}`, 'info');
    }
  }
  const adHocMode = !operatorServiceId && (typeof esRemitoAdHocActivo === 'function'
    ? esRemitoAdHocActivo()
    : sessionStorage.getItem('auxilios_driver_ad_hoc_mode') === '1');
  const tipo = String(servicioAsignado?.concept_name || '').trim() || (adHocMode ? 'A definir por Operaciones' : 'Servicio');
  if (adHocMode && window.AuxiliosCobroParticular?.validateIntake?.() === false) {
    remWizardIr(1 - _remPasoActual);
    return false;
  }
  const mapLocations = window.AuxiliosRemitoMobileV3?.getMapLocations?.() || null;
  if (adHocMode && !mapLocations) {
    toast('Seleccioná origen y destino desde Google Maps', 'error');
    remWizardIr(1 - _remPasoActual);
    window.AuxiliosRemitoMobileV3?.validateMapLocations?.();
    return false;
  }
  const clientOperationId = (operatorServiceId || adHocMode) && typeof obtenerOperacionRemito === 'function'
    ? obtenerOperacionRemito(operatorServiceId || 'driver-ad-hoc', nro)
    : null;
  const remitoDB = {
    nro_remito:        nro,
    driver_id:         USUARIO_ACTUAL.id,
    log_id:            _logId,
    nro_servicio:      nroSrv,
    patente:           patente,
    marca_modelo:      document.getElementById('rem-marca-modelo')?.value || null,
    razon_social:      cliente || null,
    cuit:              cuit    || null,
    telefono:          telefono || null,
    tipo_servicio:     tipo,
    origen:            origen,
    destino:           destino,
    km_reales:         parseInt(km) || null,
    imp_peaje:         peaje,
    imp_excedente:     excedente,
    imp_otros:         otros,
    observaciones:     observaciones,
    status:            'pendiente',
    created_at_device: new Date().toISOString(),
    ...(operatorServiceId ? {
      operator_service_id: operatorServiceId,
      client_operation_id: clientOperationId,
      document_source: 'auxilios_driver',
    } : adHocMode ? {
      client_operation_id: clientOperationId,
      document_source: 'driver_ad_hoc',
      ...(mapLocations||{}),
    } : {}),
  };

  const addonValidation = window.AuxiliosRemitoAddonsV2?.validate?.();
  if (addonValidation && !addonValidation.ok) {
    toast(addonValidation.errors[0] || 'Revisá los peajes y excedentes', 'error');
    remWizardIr(_remWizardPasoCargos() - _remPasoActual);
    return false;
  }
  const addonBundle = window.AuxiliosRemitoAddonsV2?.collect?.() || null;

  // ── OFFLINE: encolar en el outbox y seguir el flujo normal ──
  // También si el log_id sigue siendo TMP-* (jornada offline sin sincronizar):
  // el upsert online fallaría con un id inválido.
  if ((!navigator.onLine || _logIdEsTemporal(_logId)) && typeof obAdd === 'function') {
    const blobs = {};
    if (addonBundle?.payload) {
      Object.assign(remitoDB, addonBundle.payload);
      if (addonBundle.files?.length) {
        remitoDB.remito_addon_file_map = addonBundle.files.map(({ file, ...item }) => item);
        addonBundle.files.forEach(item => { blobs[item.blob_field] = item.file; });
      }
    }
    const tempId = obTempId();
    _obRemitoTemp[nro] = tempId; // para que la firma del mismo nro dependa de esta op
    const dependeDe = _logIdEsTemporal(_logId) ? _logId : null;
    await obAdd({ tipo: 'remito_pendiente', payload: remitoDB, blobs: Object.keys(blobs).length ? blobs : null, dependeDe, tempId });
    _mostrarBorradorEnServiciosActivos();
    toast(`Remito ${nro} guardado en el teléfono — se sincroniza cuando haya señal 📴`, 'success');
    return true;
  }

  // 🚨 DIAGNÓSTICO DE SEGURIDAD (Mirar Consola F12) 🚨
  console.log("ID del chofer enviado a Supabase:", USUARIO_ACTUAL.id);

  let data = null, error = null;
  if (operatorServiceId && typeof guardarRemitoVinculado === 'function') {
    try {
      if (addonBundle?.payload) {
        if (addonBundle.files?.length) _actualizarEstadoGuardadoRemito(btnPendiente, '⏳ Subiendo evidencia…');
        const uploaded = await window.AuxiliosRemitoAddonsV2.uploadEvidence(addonBundle, clientOperationId);
        Object.assign(remitoDB, uploaded);
      }
      _actualizarEstadoGuardadoRemito(btnPendiente, '⏳ Confirmando…');
      data = await guardarRemitoVinculado(remitoDB, operatorServiceId);
    } catch (linkedError) {
      error = linkedError;
    }
  } else if (adHocMode && typeof guardarRemitoAdHoc === 'function') {
    try {
      if (addonBundle?.payload) {
        if (addonBundle.files?.length) _actualizarEstadoGuardadoRemito(btnPendiente, '⏳ Subiendo evidencia…');
        const uploaded = await window.AuxiliosRemitoAddonsV2.uploadEvidence(addonBundle, clientOperationId);
        Object.assign(remitoDB, uploaded);
      }
      _actualizarEstadoGuardadoRemito(btnPendiente, '⏳ Confirmando…');
      data = await guardarRemitoAdHoc(remitoDB);
    } catch (adHocError) {
      error = adHocError;
    }
  } else {
    _actualizarEstadoGuardadoRemito(btnPendiente, '⏳ Confirmando…');
    ({ data, error } = await _db.from('remitos').upsert(remitoDB, { onConflict: 'nro_remito' }));
  }

  // 🚨 CAPTURA DE ERRORES DE SUPABASE (RLS/Foreign Keys) 🚨
  if (error) {
    console.error("❌ ERROR REAL DE SUPABASE:", error.message, "\nDetalles:", error.details, "\nPista:", error.hint);
    toast('Error al guardar: ' + error.message, 'error');
    return false;
  }

  console.log("✅ Remito guardado en BD exitosamente:", data);

  _mostrarBorradorEnServiciosActivos();
  toast(`Remito ${nro} guardado como pendiente ✓`, 'success');
  return true;
  } catch (e) {
    console.error('Error en guardarRemitoPendiente:', e);
    toast('Error al guardar: ' + (e?.message || e), 'error');
    return false;
  } finally {
    _guardandoRemitoPendiente = false;
    if (btnPendiente) {
      btnPendiente.disabled = false;
      btnPendiente.textContent = textoPendiente;
    }
  }
}

function completarRemitoPendiente(r) {
  let adHocMode = false;
  if (r?.operatorServiceId) {
    sessionStorage.removeItem('auxilios_driver_ad_hoc_mode');
    sessionStorage.setItem('auxilios_phase3_service_id', r.operatorServiceId);
  } else if (r?.driverIntakeId || r?.documentSource === 'driver_ad_hoc') {
    adHocMode = true;
    sessionStorage.removeItem('auxilios_phase3_service_id');
    sessionStorage.setItem('auxilios_driver_ad_hoc_mode', '1');
  }
  window.AuxiliosRemitoMobileV3?.setAdHocMode?.(adHocMode);
  showRemitosView('nuevo'); // calls remWizardReset() internally — clears all fields
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (!el || val == null) return;
    el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  set('rem-nro',            r.nro);
  // Keep the saved draft's idempotency key, including after storage was cleared.
  const numberInput = document.getElementById('rem-nro');
  if (numberInput && r.clientOperationId) {
    numberInput.dataset.operationId = r.clientOperationId;
    numberInput.dataset.operationContext = adHocMode ? 'driver-ad-hoc' : String(r.operatorServiceId || '');
  }
  set('rem-patente',        r.patente);
  set('rem-origen',         r.origen);
  set('rem-destino',        r.destino);
  window.AuxiliosRemitoMobileV3?.restoreMapLocations?.(r);
  set('rem-km',             r.km !== '—' ? r.km : '');
  set('rem-nro-prestadora', r.nroSrv);
  set('rem-marca-modelo',   r.marca);
  set('rem-cliente',        r.cliente);
  set('rem-cuit',           r.cuit);
  set('rem-telefono',       r.telefono);
  set('imp-peaje',          r.peaje && r.peaje !== '0' ? r.peaje : '');
  const _excMasOtros = (parseInt(r.excedente) || 0) + (parseInt(r.otros) || 0);
  set('imp-excedente',      _excMasOtros ? String(_excMasOtros) : '');
  set('rem-observaciones',  r.observaciones);
  if (typeof _validarPatente === 'function') _validarPatente(r.patente || '');
  toast(`Completando remito ${r.nro}`, 'info');
}
// ═══════════════════════════════════════════
// 4. INICIALIZACIÓN DE LA APP (Un solo DOMContentLoaded)
// ═══════════════════════════════════════════
function _restaurarJornadaDesdeStorage() {
  try {
    const raw = localStorage.getItem('sigma_jornada_activa');
    if (raw) {
      _jornadaActivaLocal = JSON.parse(raw);
      console.log('✅ Jornada restaurada desde almacenamiento local:', _jornadaActivaLocal.patente);
    }
  } catch (e) { _jornadaActivaLocal = null; }
}

document.addEventListener('DOMContentLoaded', () => setTimeout(() => {
  console.log("Iniciando FleetLog...");

  _restaurarJornadaDesdeStorage();
  wireButtons();
  _actualizarEstadoConexion();
  _migrarFuelQueueVieja().then(_renderIndicadorOffline);
  applyDocRole();

  if (typeof _db === 'undefined') {
    renderTablaRemitos(REMITOS_DEMO);
    renderHistorialJornadas(JORNADAS_DEMO);
    renderServiciosDia(SERVICIOS_DEMO);
  }

  const searchInput = document.querySelector('#filtros-remitos input[placeholder*="Nº remito"]');
  if (searchInput) {
    searchInput.addEventListener('input', function() {
      filtroBuscar = this.value.trim();
      aplicarFiltrosRemitos();
    }); 
  }
   else {
    console.warn("No se encontró el input de búsqueda en #remitos-lista. La función de búsqueda no estará disponible.");
   }
}, 0));

// ── WhatsApp del remito ────────────────────────────────────────
// Teléfono argentino → número internacional para wa.me (549 + área + número).
// Acepta 10 dígitos (11 5555 1234), con 0 inicial, con 15 después del área
// de Buenos Aires, o ya con 54/549. Devuelve '' si no se puede armar.
function telefonoWhatsApp(tel) {
  let n = String(tel || '').replace(/\D/g, '');
  if (!n) return '';
  if (n.startsWith('00')) n = n.slice(2);
  if (n.startsWith('549') && n.length === 13) return n;
  if (n.startsWith('54') && n.length === 12) return '549' + n.slice(2);
  if (n.startsWith('0')) n = n.slice(1);
  if (/^1115\d{8}$/.test(n)) n = '11' + n.slice(4);
  return n.length === 10 ? '549' + n : '';
}

// Cómo se entregó el remito al cliente (whatsapp | compartido | sin_whatsapp):
// mide la cobertura del control de cobro en Calidad y cobros.
async function registrarEntregaRemito(remitoId, canal) {
  if (!remitoId) return false;
  try {
    const { error } = await _db.rpc('register_remito_delivery_v1', { p_remito_id: Number(remitoId), p_canal: canal });
    if (error) throw error;
    return true;
  } catch (e) { console.warn('registrarEntregaRemito:', e?.message || e); return false; }
}

// Link público del remito (/r/<token>): resumen, PDF y encuesta de calidad
// para el cliente, sin login. Si no se puede crear, el mensaje sale sin link.
async function linkPublicoRemito(remitoId) {
  if (!remitoId) return '';
  try {
    const { data, error } = await _db.rpc('create_remito_public_link_v1', { p_remito_id: Number(remitoId) });
    if (error) throw error;
    return data ? `${location.origin}/r/${data}` : '';
  } catch (e) { console.warn('linkPublicoRemito:', e?.message || e); return ''; }
}

function linkGoogleMapsRemito(d) {
  const origen = String(d?.origen || '').trim();
  const destino = String(d?.destino || '').trim();
  if (!origen || !destino || origen === destino) return '';
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origen)}&destination=${encodeURIComponent(destino)}&travelmode=driving`;
}

function textoWhatsAppRemito(d, empresa = '', link = '') {
  const srv = d.srvOrden || d.nroSrv;
  const extras = (parseFloat(d.peaje) || 0) + (parseFloat(d.excedente) || 0) + (parseFloat(d.otros) || 0);
  const lineas = [
    `*${empresa || 'Remito digital'}*`,
    srv ? `Servicio N° ${srv}` : `Remito N° ${d.nro}`,
    `Fecha: ${d.fecha || '—'}`,
    `Vehículo: ${[d.patente, d.marca].filter(Boolean).join(' · ') || '—'}`,
    d.origen ? (d.destino && d.destino !== d.origen ? `Recorrido: ${d.origen} → ${d.destino}` : `Dirección: ${d.origen}`) : '',
    linkGoogleMapsRemito(d) ? `Ver recorrido en Google Maps:\n${linkGoogleMapsRemito(d)}` : '',
    extras > 0 ? `Cargos cobrados: $ ${extras.toLocaleString('es-AR')}${d.pago && d.pago !== '—' ? ` (${d.pago})` : ''}` : '',
    d.estado === 'firmado' ? 'Remito firmado digitalmente.' : '',
    link ? `\nDescargá tu remito y contanos cómo te atendimos:\n${link}` : '',
    'Gracias por confiar en nosotros.',
  ];
  return lineas.filter(Boolean).join('\n');
}

// Enviar el remito al cliente (Operaciones / Administración): WhatsApp al
// número del cliente, compartir el PDF o registrar que no tiene WhatsApp.
// Queda registrado el canal (Calidad y cobros mide la cobertura).
async function abrirEnvioRemitoCliente(d) {
  if (!d?.id) return;
  document.getElementById('rwa-sheet')?.remove();
  const box = document.createElement('div');
  box.id = 'rwa-sheet';
  box.className = 'rwa-sheet';
  const tel = String(d.telefono || '').replace(/\D/g, '');
  box.innerHTML = `<button class="rwa-backdrop" type="button" aria-label="Cerrar" data-rwa-close></button>
    <section role="dialog" aria-modal="true" aria-labelledby="rwa-title">
      <h3 id="rwa-title">Enviar el remito al cliente</h3>
      <p>${_rmxEsc(d.cliente || 'Cliente')} · ${_rmxEsc(d.srvOrden ? 'Servicio ' + d.srvOrden : 'Remito ' + d.nro)}${d.envio ? ` · ya enviado (${_rmxEsc(_rmxCanal(d.envio.canal))})` : ''}</p>
      <label><span>WhatsApp del cliente</span><input id="rwa-tel" type="tel" inputmode="numeric" maxlength="13" placeholder="Ej: 1123456789" value="${_rmxEsc(tel)}"></label>
      <small id="rwa-err" hidden>Revisá el número: 10 dígitos, código de área sin 0 y número sin 15.</small>
      <button class="rwa-send" type="button" id="rwa-send">Enviar por WhatsApp</button>
      ${navigator.canShare ? '<button class="rwa-alt" type="button" id="rwa-share">Compartir el PDF</button>' : ''}
      <button class="rwa-skip" type="button" id="rwa-none">El cliente no tiene WhatsApp</button>
      <div class="rwa-confirm" id="rwa-confirm" hidden>
        <p>¿Confirmás que el cliente no tiene WhatsApp? Queda registrado y no recibe la encuesta ni el control de cobro.</p>
        <div><button class="rwa-skip" type="button" id="rwa-none-back">Volver</button><button class="rwa-alt" type="button" id="rwa-none-ok">Sí, no tiene</button></div>
      </div>
      <button class="rwa-skip" type="button" data-rwa-close>Cancelar</button>
    </section>`;
  document.body.appendChild(box);
  const listo = () => {
    box.remove();
    if (typeof cargarRemitos === 'function') cargarRemitos();
    if (typeof actualizarKpisRemitos === 'function') actualizarKpisRemitos();
  };
  box.querySelectorAll('[data-rwa-close]').forEach(b => b.addEventListener('click', () => box.remove()));
  box.querySelector('#rwa-none').addEventListener('click', () => { box.querySelector('#rwa-confirm').hidden = false; box.querySelector('#rwa-none').hidden = true; });
  box.querySelector('#rwa-none-back').addEventListener('click', () => { box.querySelector('#rwa-confirm').hidden = true; box.querySelector('#rwa-none').hidden = false; });
  box.querySelector('#rwa-none-ok').addEventListener('click', async e => {
    e.target.disabled = true;
    if (await registrarEntregaRemito(d.id, 'sin_whatsapp')) listo(); else { e.target.disabled = false; toast('No se pudo registrar', 'error'); }
  });
  box.querySelector('#rwa-send').addEventListener('click', async () => {
    const valor = box.querySelector('#rwa-tel').value;
    if (!telefonoWhatsApp(valor)) { box.querySelector('#rwa-err').hidden = false; box.querySelector('#rwa-tel').focus(); return; }
    await compartirRemitoPorWhatsApp(d, { telefono: valor });
    listo();
  });
  box.querySelector('#rwa-share')?.addEventListener('click', async () => {
    if (await compartirRemitoPorWhatsApp(d, { telefono: '' })) listo();
  });
}
const _rmxCanal = c => ({ whatsapp: 'WhatsApp', compartido: 'PDF compartido', sin_whatsapp: 'sin WhatsApp' }[c] || 'link');

// Con teléfono: abre el chat de ese número con el resumen (WhatsApp no deja
// adjuntar archivos por link). Sin teléfono, en el celular comparte el PDF del
// remito (el usuario elige el contacto); en la PC abre WhatsApp con el texto.
async function compartirRemitoPorWhatsApp(tr, opts = {}) {
  const raw = tr?.getAttribute?.('data-rem');
  const d = raw ? JSON.parse(raw) : (tr && typeof tr === 'object' && !tr.getAttribute ? tr : null);
  if (!d) return;
  let empresa = '';
  try { empresa = (await window.CompanyDocuments?.load?.())?.legal_name || ''; } catch (_) {}
  const link = d.estado === 'anulado' ? '' : await linkPublicoRemito(d.id);
  const texto = textoWhatsAppRemito(d, empresa, link);
  const numero = telefonoWhatsApp(opts.telefono ?? d.telefono);

  if (!numero && !opts.soloTexto && navigator.canShare && window.RemitoPdf) {
    try {
      const file = new File([await window.RemitoPdf.blob(d)], window.RemitoPdf.fileName(d), { type: 'application/pdf' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: file.name, text: texto });
        registrarEntregaRemito(d.id, 'compartido');
        return true;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return false;
      console.warn('Compartir PDF:', err);
    }
  }
  window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
  registrarEntregaRemito(d.id, 'whatsapp');
  return true;
}

async function descargarRemitoPDF(tr) {
  const raw = tr?.getAttribute('data-rem');
  const d = raw ? JSON.parse(raw) : null;
  if (!d) { toast('No hay datos para el PDF', 'error'); return; }
  try {
    if (!window.RemitoPdf) throw new Error('El generador de PDF todavía se está cargando');
    await window.RemitoPdf.download(d);
  } catch (err) {
    console.error('descargarRemitoPDF:', err);
    toast('Error al generar el PDF: ' + (err?.message || err), 'error');
  }
}

// ── ANULACIÓN DE REMITOS ──────────────────────
let _nroAnular = null;

function abrirModalAnular() {
  const nroEl = document.getElementById('vr-nro');
  _nroAnular = nroEl?.textContent || null;
  if (!_nroAnular) return;
  document.getElementById('anular-motivo-tipo').value = '';
  document.getElementById('anular-motivo-detalle').value = '';
  closeModal('modal-ver-remito');
  openModal('modal-anular-remito');
}

async function confirmarAnulacion() {
  const tipo    = document.getElementById('anular-motivo-tipo')?.value;
  const detalle = document.getElementById('anular-motivo-detalle')?.value?.trim();

  if (!tipo) { toast('Seleccioná el motivo de anulación', 'error'); return; }
  if (!detalle || detalle.length < 10) {
    toast('Describí el motivo con al menos 10 caracteres', 'error'); return;
  }

  const motivo = `[${tipo}] ${detalle}`;

  const { error } = await _db.from('remitos')
    .update({
      status:            'anulado',
      observaciones:     motivo,
      firmado_at:        new Date().toISOString(),
    })
    .eq('nro_remito', _nroAnular);

  if (error) {
    toast('Error al anular: ' + error.message, 'error');
    return;
  }

  closeModal('modal-anular-remito');
  await cargarRemitos();
  toast(`Remito ${_nroAnular} anulado`, 'error');
  _nroAnular = null;
}

// ── FIRMA SIN CLIENTE ─────────────────────────
let clientePresente = true;

function setClientePresente(presente) {
  clientePresente = presente;

  const btnSi  = document.getElementById('btn-cliente-presente');
  const btnNo  = document.getElementById('btn-cliente-ausente');
  const aviso  = document.getElementById('aviso-cliente-ausente');
  const label  = document.getElementById('firma-canvas-label');

  if (presente) {
    btnSi.style.borderColor = 'var(--green)';
    btnSi.style.background  = 'var(--green-lo)';
    btnSi.style.color       = 'var(--green)';
    btnNo.style.borderColor = 'var(--border)';
    btnNo.style.background  = 'var(--card)';
    btnNo.style.color       = 'var(--muted)';
    if (aviso) aviso.style.display = 'none';
    if (label) label.textContent   = 'Firma del cliente';
  } else {
    btnNo.style.borderColor = 'var(--amber)';
    btnNo.style.background  = 'rgba(245,166,35,0.1)';
    btnNo.style.color       = 'var(--amber)';
    btnSi.style.borderColor = 'var(--border)';
    btnSi.style.background  = 'var(--card)';
    btnSi.style.color       = 'var(--muted)';
    if (aviso) aviso.style.display = 'block';
    if (label) label.textContent   = 'Firma del chofer (testigo)';
  }
}
function dibujarFirmaDemo(ctx, w, h) {
  ctx.fillStyle = "#0c0e12"; // Fondo oscuro (--bg)
  ctx.fillRect(0, 0, w, h);
  ctx.font = "bold 14px monospace";
  ctx.fillStyle = "#5a6278"; // Texto mutado (--muted)
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PENDIENTE DE FIRMA", w/2, h/2);
}

function mostrarVista(idVista) {
  // 1. Apagar TODAS las vistas brutalmente
  document.querySelectorAll('.view').forEach(view => {
    view.style.display = 'none';
    view.classList.remove('active');
  });
  
  // 2. Encender SOLO la que necesitas
  const vistaDestino = document.getElementById(idVista);
  if(vistaDestino) {
    vistaDestino.style.display = 'block';
    vistaDestino.classList.add('active');

    // 3. Inicializaciones específicas POST-Renderizado
    if (idVista === 'remitos-firma') {
      ajustarCanvasFirma();
    }
  }
}

function ajustarCanvasFirma() {
  const canvas = document.getElementById('sig-canvas-firma');
  if (!canvas) {
    console.error("❌ No se encontró el canvas de firma en el DOM.");
    return;
  }

  // Igualar la resolución interna (buffer) a los píxeles físicos reales que ocupa en la pantalla
  canvas.width = canvas.offsetWidth;
  canvas.height = canvas.offsetHeight || 160; // Forzamos los 160px que definiste en tu CSS por seguridad

  // ADVERTENCIA TÉCNICA:
  // Al redimensionar un canvas, su contexto se borra. 
  // Si tienes una función que inicializa el trazo (ej. initSignaturePad, configurar eventos touch/mouse),
  // DEBES llamarla justo en esta línea. 
}

// ══════════════════════════════════════════════
// MÓDULO JORNADAS
// ══════════════════════════════════════════════

let jornadaSeleccionada   = null; // camión seleccionado en modal
let jornadaParaCerrar     = null; // jornada abierta seleccionada para cerrar
let _camionActual         = null; // camión elegido en pantalla post-login
// ══════════════════════════════════════════════
// MÓDULO DOCUMENTACIÓN (Camión y Chofer)
// ══════════════════════════════════════════════
let _docsCamion       = [];
let _docsChofer       = [];
let _docTabActivo     = 'camion';
let _fabContexto      = null; // 'camion' | 'chofer'
let _utdInternalCode  = '';   // internal_code seleccionado en modal upload truck
let _docFiltro        = { camion: 'todos', chofer: 'todos' };
let _adminTruckSeleccionado  = null;
let _adminChoferSeleccionado = null;
let _listaCamiones           = [];
let _listaChoferes           = [];
let _allTruckDocs            = [];
let _allDriverDocs           = [];
let fotoKmInicio          = null;
let fotoKmFinal           = null;
let kmExcepcion = false;  // true si el chofer confirmó excepción de odómetro
let kmInicioExcepcion = false;  // true si el chofer confirmó salto grande al iniciar jornada
// Trazabilidad del odómetro: qué leyó la IA y de dónde salió el KM confirmado
let kmIaInicio     = null;  // lectura IA al abrir (null = no leyó)
let kmIaFinal      = null;  // lectura IA al cerrar
let kmOrigenInicio = null;  // 'ia' | 'manual_ia_fallo' | 'manual_editado' | 'manual_offline'
let kmOrigenFinal  = null;
// Horas de motor (sólo camiones con horómetro): lectura IA y de dónde salió el dato
let horasIaInicio     = null;
let horasIaFinal      = null;
let horasOrigenInicio = null;  // 'ia' | 'manual_ia_fallo' | 'manual_offline' (se resuelve al confirmar)
let horasOrigenFinal  = null;

/* "1.234,5", "1234,5" o "1234.5" → 1234.5 (un decimal). NaN si no es un número. */
function _parseHoras(v) {
  let t = String(v == null ? '' : v).trim().replace(/\s/g, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : NaN;
}
function _fmtHoras(n) {
  return Number(n).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
}
/* Horas de motor que usó una jornada; null mientras falte alguna de las dos. */
function _horasMotorUsadas(ini, fin) {
  if (ini == null || fin == null || !isFinite(Number(ini)) || !isFinite(Number(fin))) return null;
  return Math.max(0, Math.round((Number(fin) - Number(ini)) * 10) / 10);
}
/* Texto corto para las listas: "+4,5 h motor" con la jornada cerrada y
   "6.000 h motor" (las de arranque) mientras sigue abierta. */
function _horasMotorTexto(ini, fin) {
  if (ini == null) return '';
  const usadas = _horasMotorUsadas(ini, fin);
  return usadas != null ? `+${_fmtHoras(usadas)} h motor` : `${_fmtHoras(ini)} h motor`;
}
/* De dónde salieron las horas confirmadas: igual que con los km. */
function _horasResolverOrigen(ia, valor, origen) {
  if (ia != null && valor === ia) return 'ia';
  if (ia != null) return 'manual_editado';
  return origen || 'manual';
}
/* Muestra u oculta el bloque de horas de un modal ('nj' abrir, 'cj' cerrar). */
function _horasPreparar(pre, necesita) {
  const area = document.getElementById(pre + '-horas-area');
  const input = document.getElementById(pre + '-horas');
  const fuente = document.getElementById(pre + '-horas-fuente');
  const calc = document.getElementById(pre + '-horas-calc');
  if (area) area.hidden = !necesita;
  if (input) { input.value = ''; input.removeAttribute('aria-invalid'); }
  if (fuente) { fuente.textContent = 'La IA las lee de la misma foto. Si no las encuentra, escribilas.'; fuente.className = 'jh-fuente'; }
  if (calc) { calc.textContent = ''; calc.className = 'jh-calc'; }
}
function _horasNecesitaInicio() { return !!jornadaSeleccionada?.registra_horas; }
function _horasNecesitaCierre() { return jornadaParaCerrar?.horas_inicio != null; }
function _horasReferencia(pre) {
  const v = pre === 'nj' ? jornadaSeleccionada?.current_hours : jornadaParaCerrar?.horas_inicio;
  const n = Number(v);
  return v != null && isFinite(n) && n > 0 ? n : null;
}
/* Diferencia contra la referencia: último cierre (abrir) o inicio de la jornada (cerrar). */
function onHorasInput(pre) {
  const input = document.getElementById(pre + '-horas');
  const calc = document.getElementById(pre + '-horas-calc');
  if (!input || !calc) return;
  input.removeAttribute('aria-invalid');
  const v = _parseHoras(input.value), ref = _horasReferencia(pre);
  calc.className = 'jh-calc';
  if (isNaN(v)) { calc.textContent = input.value.trim() ? 'Escribí un número, por ejemplo 1234,5' : ''; if (input.value.trim()) calc.className = 'jh-calc is-error'; return; }
  if (ref == null) { calc.textContent = ''; return; }
  const d = Math.round((v - ref) * 10) / 10;
  if (d < 0) {
    calc.textContent = `⚠ ${_fmtHoras(-d)} h menos que ${pre === 'nj' ? 'el último cierre' : 'al iniciar'} (${_fmtHoras(ref)} h)`;
    calc.className = 'jh-calc is-error';
  } else if (pre === 'cj' && d > 24) {
    calc.textContent = `+${_fmtHoras(d)} h de motor en la jornada: revisá el horómetro`;
    calc.className = 'jh-calc is-aviso';
  } else {
    calc.textContent = pre === 'nj' ? `+${_fmtHoras(d)} h desde el último cierre` : `+${_fmtHoras(d)} h de motor en la jornada`;
    calc.className = 'jh-calc is-ok';
  }
}
/* Lo que devolvió la IA para las horas (o que no las vio). */
function _horasDesdeIA(pre, horas) {
  const input = document.getElementById(pre + '-horas');
  const fuente = document.getElementById(pre + '-horas-fuente');
  const leidas = horas != null && isFinite(Number(horas));
  if (pre === 'nj') { horasIaInicio = leidas ? Number(horas) : null; horasOrigenInicio = leidas ? 'ia' : 'manual_ia_fallo'; }
  else { horasIaFinal = leidas ? Number(horas) : null; horasOrigenFinal = leidas ? 'ia' : 'manual_ia_fallo'; }
  if (input) input.value = leidas ? _fmtHoras(horas) : '';
  if (fuente) {
    fuente.textContent = leidas ? '✓ Leídas por la IA · revisá que coincidan con el tablero' : 'La IA no encontró las horas en la foto: escribilas a mano';
    fuente.className = 'jh-fuente ' + (leidas ? 'is-ia' : 'is-manual');
  }
  onHorasInput(pre);
  if (!leidas) input?.focus();
}
/* Valida las horas antes de confirmar. Devuelve {ok, horas, ia, origen} o {ok:false}. */
function _horasValidar(pre, errorId) {
  const necesita = pre === 'nj' ? _horasNecesitaInicio() : _horasNecesitaCierre();
  if (!necesita) return { ok: true, horas: null, ia: null, origen: null };
  const input = document.getElementById(pre + '-horas');
  const v = _parseHoras(input?.value);
  const ref = _horasReferencia(pre);
  if (isNaN(v)) {
    input?.setAttribute('aria-invalid', 'true'); input?.focus();
    _modalError(errorId, 'Este camión registra horas de motor: cargá las horas ' + (pre === 'nj' ? 'iniciales' : 'finales') + '.');
    return { ok: false };
  }
  if (ref != null && v < ref) {
    input?.setAttribute('aria-invalid', 'true'); input?.focus();
    _modalError(errorId, `Las horas (${_fmtHoras(v)} h) son menores a ${pre === 'nj' ? 'las del último cierre' : 'las del inicio de la jornada'} (${_fmtHoras(ref)} h). Revisá el horómetro.`);
    return { ok: false };
  }
  if (pre === 'cj' && ref != null && v - ref > 24 &&
      !confirm(`La jornada suma ${_fmtHoras(v - ref)} h de motor. ¿Es correcto?`)) {
    input?.focus();
    return { ok: false };
  }
  const ia = pre === 'nj' ? horasIaInicio : horasIaFinal;
  const origen = pre === 'nj' ? horasOrigenInicio : horasOrigenFinal;
  return { ok: true, horas: v, ia, origen: _horasResolverOrigen(ia, v, origen) };
}
let _jornadasAbiertasCache    = [];
let _jornadaPendienteCerrar   = null;

// ── Abrir modal nueva jornada ─────────────────
function restablecerFotoOdometro(pre) {
  const status = document.getElementById(pre + '-foto-status');
  const hint = document.getElementById(pre + '-foto-hint');
  const icon = document.getElementById(pre + '-foto-icon');
  if (status) status.textContent = 'Tomar o subir foto';
  if (hint) hint.textContent = 'Que se vea el kilometraje completo.';
  if (icon) icon.innerHTML = '<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#camera"/></svg>';
}
function actualizarReferenciaCamionJornada(pre, camion) {
  const modelo = document.getElementById(pre + '-camion-modelo');
  if (modelo) modelo.textContent = [camion?.brand, camion?.model, camion?.numero_interno ? 'Unidad ' + camion.numero_interno : null].filter(Boolean).join(' · ');
  if (pre === 'nj') {
    const km = document.getElementById('nj-reference-km');
    if (km) km.textContent = camion?.current_km != null ? Number(camion.current_km).toLocaleString('es-AR') + ' km' : 'Sin registro';
  }
}
async function abrirModalNuevaJornada() {
    // Resetear estado
    jornadaSeleccionada = null;
    actualizarReferenciaCamionJornada('nj', null);
    fotoKmInicio = null;
    kmIaInicio = null; kmOrigenInicio = null;
    horasIaInicio = null; horasOrigenInicio = null;
    _horasPreparar('nj', false);
    _modalError('nj-error', '');

    const kmInput = document.getElementById('nj-km-inicio');
    if (kmInput) { kmInput.value = ''; kmInput.placeholder = 'Esperando lectura...'; }

    const fotoBox    = document.getElementById('nj-foto-box');
    const fotoIcon   = document.getElementById('nj-foto-icon');
    const fotoStatus = document.getElementById('nj-foto-status');
    const fotoInput  = document.getElementById('nj-foto-km');
    if (fotoBox)    { fotoBox.style.borderColor = 'var(--amber)'; fotoBox.style.background = 'var(--amber-lo)'; }
    if (fotoIcon)   { fotoIcon.textContent = '📷'; fotoIcon.style.color = ''; }
    if (fotoStatus) { fotoStatus.textContent = 'Tomar o subir foto'; fotoStatus.style.color = ''; }
    if (fotoInput)  fotoInput.value = '';
    restablecerFotoOdometro('nj');

    // Reset nuevos elementos del display gigante
    const njFotoArea = document.getElementById('nj-foto-area');
    const njResult   = document.getElementById('nj-km-result');
    const njManual   = document.getElementById('nj-km-manual-area');
    const njCalc     = document.getElementById('nj-km-calc');
    const njKmInput  = document.getElementById('nj-km-inicio');
    if (njFotoArea) njFotoArea.style.display = 'block';
    if (njResult)   njResult.style.display   = 'none';
    if (njManual)   njManual.style.display   = 'none';
    if (njCalc)     njCalc.textContent        = '';
    if (njKmInput)  njKmInput.value           = '';

    const btnConfirmar = document.getElementById('btn-confirmar-inicio');
    if (btnConfirmar) btnConfirmar.disabled = true;

    // Abrir modal
    const modal = document.getElementById('modal-nueva-jornada');
    if (modal) { modal.classList.add('open'); document.body.style.overflow = 'hidden'; }

    const lista = document.getElementById('lista-camiones-selector');
    if (lista) lista.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:8px">Comprobando disponibilidad...</div>';
    const camiones = typeof cargarDisponibilidadCamiones === 'function'
      ? await cargarDisponibilidadCamiones()
      : [];

    // Si hay camión pre-seleccionado desde la pantalla de selección, usarlo directamente
    const preview    = document.getElementById('camion-seleccionado-preview');
    const previewTxt = document.getElementById('camion-preview-texto');
    const btnSelector = document.getElementById('btn-abrir-selector-camion');
    const panel = document.getElementById('panel-selector-camion');

    const camionActualDisponible = camiones.find(c => Number(c.truck_id) === Number(_camionActual?.truck_id));
    if (_camionActual && camionActualDisponible?.has_open_journey) {
      closeModal('modal-nueva-jornada');
      const mensajeJornadaAbierta = camionActualDisponible.is_own_open_journey
        ? 'Ya tenés una jornada abierta. Cerrala antes de iniciar otra.'
        : 'Este camión ya tiene una jornada abierta y no puede seleccionarse.';
      operationFeedback('Jornada en curso', mensajeJornadaAbierta, 'error', 2800);
      if (camionActualDisponible.is_own_open_journey) goTo('registro');
      return;
    }

    if (_camionActual && camionActualDisponible) {
      _camionActual = { ..._camionActual, ...camionActualDisponible };
      jornadaSeleccionada = _camionActual;
      const kmInput2 = document.getElementById('nj-km-inicio');
      if (kmInput2 && _camionActual.current_km) kmInput2.value = _camionActual.current_km;
      _horasPreparar('nj', _horasNecesitaInicio());
      if (preview)    preview.style.display = 'block';
      if (previewTxt) previewTxt.textContent = _camionActual.plate || 'Camión seleccionado';
      actualizarReferenciaCamionJornada('nj', _camionActual);
      if (btnSelector) btnSelector.style.display = 'none';
      if (panel)      panel.style.display = 'none';
      return; // No hace falta cargar la lista de camiones
    }

    if (preview)    preview.style.display = 'none';
    if (btnSelector) { btnSelector.style.display = ''; btnSelector.textContent = '🚛 Seleccionar Camión'; }
    if (panel)      panel.style.display = 'none';

    const enUso = {};
    camiones.filter(c => c.has_open_journey).forEach(c => {
      enUso[c.truck_id] = c.occupied_by_name || 'otro chofer';
    });

    if (!lista) return;

    if (!camiones.length) {
        lista.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:8px">No hay camiones activos.</div>';
        return;
    }

    // Ordenar: disponibles primero, ocupados al final
    const ordenados = [
      ...camiones.filter(c => !enUso[c.truck_id]),
      ...camiones.filter(c =>  enUso[c.truck_id]),
    ];

    lista.innerHTML = ordenados.map(c => {
      const ocupado = enUso[c.truck_id];
      const searchText = [c.plate, c.numero_interno ? 'N°'+c.numero_interno : null].filter(Boolean).join(' ').toLowerCase();
      // data-camion usa &quot; para escapar comillas dobles en el atributo HTML
      const dataAttr = JSON.stringify(c).replace(/"/g, '&quot;');
      return `
  <div
    data-camion="${dataAttr}"
    ${!ocupado ? `onclick="seleccionarCamionDesdeEl(this)"` : ''}
    data-search="${searchText}"
    style="border-radius:10px;border:2px solid var(--border);background:${ocupado ? 'rgba(0,0,0,0.25)' : 'var(--surface)'};padding:10px;cursor:${ocupado ? 'not-allowed' : 'pointer'};transition:all 0.2s;${ocupado ? 'opacity:0.55' : ''}">
      <div style="font-size:15px;font-weight:800;color:${ocupado ? 'var(--muted)' : 'var(--text)'}">${c.plate}</div>
      ${c.numero_interno ? `<div style="font-size:9px;color:var(--muted);margin:2px 0">N° ${c.numero_interno}</div>` : ''}
      <div style="font-size:9px;color:var(--amber);margin:2px 0">🛣 ${c.current_km ? c.current_km.toLocaleString('es-AR') + ' km' : 'Sin km'}</div>
      ${[c.brand, c.model].filter(Boolean).length ? `<div style="font-size:9px;color:var(--muted)">${[c.brand,c.model].filter(Boolean).join(' ')}</div>` : ''}
      <div style="font-size:9px;margin-top:4px;padding:1px 5px;border-radius:4px;display:inline-block;background:${ocupado ? 'rgba(239,68,68,0.15)' : 'rgba(16,185,129,0.15)'};color:${ocupado ? 'var(--red)' : '#10b981'}">
        ${ocupado ? '● En uso' : '● Libre'}
      </div>
      <div class="camion-check-icon" style="text-align:right;font-size:14px;margin-top:2px"></div>
  </div>`;
    }).join('');
}

function filtrarCamionesPorBusqueda(q) {
  const norm = q.toLowerCase().trim();
  document.querySelectorAll('#lista-camiones-selector > div').forEach(el => {
    const text = el.dataset.search || '';
    el.style.display = !norm || text.includes(norm) ? '' : 'none';
  });
}

function seleccionarCamionDesdeEl(el) {
  const camion = JSON.parse(el.getAttribute('data-camion').replace(/&quot;/g, '"'));
  seleccionarCamion(camion, el);
}

function toggleSelectorCamion() {
    const panel = document.getElementById('panel-selector-camion');
    if (!panel) return;
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
}

function reabrirSelectorCamion() {
    const searchInput = document.getElementById('camion-search-input');
    if (searchInput) { searchInput.value = ''; filtrarCamionesPorBusqueda(''); }
    jornadaSeleccionada = null;
    _horasPreparar('nj', false);
    const preview = document.getElementById('camion-seleccionado-preview');
    const btnSelector = document.getElementById('btn-abrir-selector-camion');
    const panel = document.getElementById('panel-selector-camion');
    if (preview) preview.style.display = 'none';
    if (btnSelector) btnSelector.style.display = '';
    if (panel) panel.style.display = 'block';
    // Reset check icons
    document.querySelectorAll('#lista-camiones-selector .camion-check-icon').forEach(i => i.textContent = '○');
}
// Variable global para almacenar el camión seleccionado

function seleccionarCamion(camion, el) {
  // Reset check icons
  document.querySelectorAll('#lista-camiones-selector .camion-check-icon').forEach(i => i.textContent = '○');
  document.querySelectorAll('#lista-camiones-selector > div').forEach(d => d.style.borderColor = 'var(--border)');

  // Marcar seleccionado
  el.style.borderColor = 'var(--amber)';
  el.querySelector('.camion-check-icon').textContent = '✅';
  jornadaSeleccionada = camion;

  // Mostrar preview y ocultar panel
  const preview = document.getElementById('camion-seleccionado-preview');
  const previewTxt = document.getElementById('camion-preview-texto');
  const btnSelector = document.getElementById('btn-abrir-selector-camion');
  const panel = document.getElementById('panel-selector-camion');
  if (previewTxt) previewTxt.textContent = camion.plate || 'Camión seleccionado';
  actualizarReferenciaCamionJornada('nj', camion);
  if (preview) preview.style.display = 'block';
  if (btnSelector) btnSelector.style.display = 'none';
  if (panel) panel.style.display = 'none';
  const searchInput = document.getElementById('camion-search-input');
  if (searchInput) searchInput.value = '';

  // Pre-llenar KM inicial
  const kmInput = document.getElementById('nj-km-inicio');
  if (kmInput && camion.current_km) kmInput.value = camion.current_km;
  horasIaInicio = null; horasOrigenInicio = null;
  _horasPreparar('nj', !!camion.registra_horas);
}

function procesarFotoJornada(input, statusId, iconId) {
  if (!input.files?.length) return;
  const file = input.files[0];
  const statusEl = document.getElementById(statusId);
  const iconEl   = document.getElementById(iconId);
  const boxEl    = input.closest('label')?.querySelector('.photo-upload');

  if (input.id === 'nj-foto-km') fotoKmInicio = file;
  if (input.id === 'cj-foto-km') fotoKmFinal  = file;

  if (iconEl)   iconEl.textContent   = '✅';
  if (statusEl) { statusEl.textContent = file.name; statusEl.style.color = 'var(--green)'; }
  if (boxEl)    { boxEl.style.borderColor = 'var(--green)'; boxEl.style.background = 'var(--green-lo)'; }
}

async function confirmarNuevaJornada() {
  console.log("📍 PASO 1: Botón clickeado. Iniciando validaciones...");

  const jornadaEnCurso = (_jornadasAbiertasCache || []).find(j => j?.log_id) || (_jornadaActivaLocal?.log_id ? _jornadaActivaLocal : null);
  if (jornadaEnCurso) {
    const msg = 'Ya existe una jornada en curso. Cerrala antes de iniciar otra.';
    _modalError('nj-error', msg);
    operationFeedback('Jornada en curso', msg, 'error', 2800);
    return;
  }

  // Guard Clauses
  if (!jornadaSeleccionada) {
    _modalError('nj-error', 'Seleccioná un camión de la lista'); return;
  }
  
  const kmInicioInput = document.getElementById('nj-km-inicio')?.value;
  const kmInicio = parseInt(kmInicioInput);

  console.log(`📍 PASO 2: Validaciones superadas. KM: ${kmInicio} | Foto lista: ${fotoKmInicio != null}`);

  if (!kmInicio || isNaN(kmInicio)) {
    _modalError('nj-error', 'Ingresá un KM inicial numérico válido'); return;
  }
  if (kmInicio < 0) {
    _modalError('nj-error', 'El odómetro no puede ser negativo'); return;
  }
  const kmRegistrado = parseInt(jornadaSeleccionada?.current_km) || 0;
  if (kmRegistrado > 0 && kmInicio < kmRegistrado) {
    _modalError('nj-error', `El KM ingresado (${kmInicio.toLocaleString('es-AR')}) es menor al último registrado (${kmRegistrado.toLocaleString('es-AR')}). Verificá el odómetro.`); return;
  }
  const MAX_SALTO_INICIO = 5000;
  if (kmRegistrado > 0 && (kmInicio - kmRegistrado) > MAX_SALTO_INICIO && !kmInicioExcepcion) {
    _modalError('nj-error', `El KM ingresado (${kmInicio.toLocaleString('es-AR')}) supera en más de ${MAX_SALTO_INICIO.toLocaleString('es-AR')} km al último registrado (${kmRegistrado.toLocaleString('es-AR')}). Revisá el odómetro o tocá de nuevo para confirmar la excepción.`);
    kmInicioExcepcion = true;
    return;
  }
  if (!fotoKmInicio) {
    _modalError('nj-error', 'Sacá la foto del tablero del camión');
    const box = document.getElementById('nj-foto-box');
    const status = document.getElementById('nj-foto-status');
    if (box) {
      box.style.borderColor = 'var(--red)';
      box.style.background  = 'var(--red-lo)';
      box.style.transition  = 'all 0.3s';
      setTimeout(() => { box.style.borderColor = ''; box.style.background = ''; if (status) status.textContent = 'Tomar o subir foto'; }, 2500);
    }
    if (status) { status.textContent = '⚠ Asegurate de cargar la foto del odómetro.'; status.style.color = 'var(--red)'; }
    return;
  }

  // Horas de motor: obligatorias en los camiones con horómetro
  const horasIni = _horasValidar('nj', 'nj-error');
  if (!horasIni.ok) return;

  const btn = document.querySelector('#modal-nueva-jornada .btn-primary');
  if (btn) { btn.textContent = 'Guardando...'; btn.style.pointerEvents = 'none'; }

  // Chequeo grilla vs. realidad: si el móvil/día no coincide con lo planificado,
  // pedimos el motivo al chofer (sin bloquear) antes de abrir la jornada.
  // Sin señal se saltea directo: la consulta a la grilla necesita red.
  if (!_grillaDesvioConfirmado && navigator.onLine) {
    const desvio = await _detectarDesvioGrillaChofer(jornadaSeleccionada.truck_id);
    if (desvio) {
      if (btn) { btn.textContent = 'Iniciar jornada'; btn.style.pointerEvents = 'auto'; }
      _abrirModalMotivoGrilla(desvio);
      return;
    }
  }

  // ── Sin señal → encolar la apertura en el outbox y seguir la UI normal ──
  if (!navigator.onLine && typeof obAdd === 'function') {
    try {
      const tempId = obTempId();
      const payloadOffline = {
        truckId:      jornadaSeleccionada.truck_id,
        patente:      jornadaSeleccionada.plate,
        kmInicio:     kmInicio,
        kmInicioIa:     kmIaInicio,
        kmInicioOrigen: _kmResolverOrigen(kmIaInicio, kmInicio, kmOrigenInicio),
        horasInicio:       horasIni.horas,
        horasInicioIa:     horasIni.ia,
        horasInicioOrigen: horasIni.origen,
        grillaMotivo: _grillaMotivoPendiente,
        marcaModelo:  [jornadaSeleccionada.brand, jornadaSeleccionada.model].filter(Boolean).join(' ') || null,
        // Fecha/hora del momento REAL de la apertura (no del sync).
        // createdAtDevice además es la clave de idempotencia del handler.
        logDate:         new Date().toISOString().slice(0, 10),
        horaInicio:      new Date().toTimeString().slice(0, 5),
        createdAtDevice: new Date().toISOString(),
      };
      let blobsOffline = null;
      if (typeof fotoKmInicio === 'string') {
        // Ya es una URL pública (se subió antes de perder la señal)
        payloadOffline.fotoKmInicio = fotoKmInicio;
      } else if (fotoKmInicio) {
        // File/Blob → queda guardado local y se sube al sincronizar
        blobsOffline = { foto_km_inicio: fotoKmInicio };
      }
      await obAdd({ tipo: 'jornada_abrir', payload: payloadOffline, blobs: blobsOffline, tempId });

      _jornadaActivaLocal = {
        log_id:       tempId,
        truck_id:     jornadaSeleccionada.truck_id,
        patente:      jornadaSeleccionada.plate,
        marca_modelo: payloadOffline.marcaModelo,
        km_inicio:    kmInicio,
        horas_inicio: horasIni.horas,
        log_date:     payloadOffline.logDate,
        hora_inicio:  payloadOffline.horaInicio,
      };
      try { localStorage.setItem('sigma_jornada_activa', JSON.stringify(_jornadaActivaLocal)); } catch (e) { /* no crítico */ }

      _grillaDesvioConfirmado = false;
      _grillaMotivoPendiente  = null;
      if (btn) { btn.textContent = 'Iniciar jornada'; btn.style.pointerEvents = 'auto'; }
      operationFeedback('Jornada iniciada', 'Quedó guardada en el teléfono y se sincronizará al recuperar conexión.', 'success', 2400);
      closeModal('modal-nueva-jornada');
      actualizarBotonFinalizar(true);
      try { actualizarEstadoBtnNuevoRemito(); } catch (_) {}
      return;
    } catch (err) {
      console.error('[offline] No se pudo encolar la apertura de jornada:', err);
      if (btn) { btn.textContent = 'Iniciar jornada'; btn.style.pointerEvents = 'auto'; }
      _modalError('nj-error', 'No se pudo guardar la jornada en el teléfono. Reintentá.');
      return;
    }
  }

  console.log("📍 PASO 3: Enviando datos a Supabase...", {
    truckId: jornadaSeleccionada.truck_id,
    kmInicio: kmInicio
  });

  // La foto no se había podido subir al sacarla: se sube ahora. Si tampoco se puede, la jornada se inicia igual.
  if (fotoKmInicio && typeof fotoKmInicio !== 'string') {
    try { fotoKmInicio = await _conLimite(subirFotoOdometro(fotoKmInicio, 'inicio', jornadaSeleccionada.truck_id), 20000); }
    catch (e) { console.warn('[Jornada] No se pudo subir la foto del odómetro:', e.message); }
  }

  const resultado = await iniciarJornada({
    truckId:      jornadaSeleccionada.truck_id,
    patente:      jornadaSeleccionada.plate,
    kmInicio:     kmInicio,
    kmInicioIa:     kmIaInicio,
    kmInicioOrigen: _kmResolverOrigen(kmIaInicio, kmInicio, kmOrigenInicio),
    horasInicio:       horasIni.horas,
    horasInicioIa:     horasIni.ia,
    horasInicioOrigen: horasIni.origen,
    fotoKmInicio: fotoKmInicio,
    grillaMotivo: _grillaMotivoPendiente,
    marcaModelo:  [jornadaSeleccionada.brand, jornadaSeleccionada.model].filter(Boolean).join(' ') || null,
  });

  _grillaDesvioConfirmado = false;
  _grillaMotivoPendiente  = null;

  console.log("📍 PASO 4: Supabase contestó:", resultado);

  if (btn) { btn.textContent = 'Iniciar jornada'; btn.style.pointerEvents = 'auto'; }

  if (resultado && resultado.success) {
    operationFeedback('Jornada iniciada', 'La jornada quedó abierta correctamente.', 'success', 2200);
    closeModal('modal-nueva-jornada');
    if (typeof actualizarPantallaJornadas === 'function') await actualizarPantallaJornadas();
  } else {
    const msg = resultado?.error || 'No se pudo iniciar la jornada.';
    _modalError('nj-error', msg);
    // Si el error es por camión duplicado, resaltar el selector
    if (msg.includes('camión') || msg.includes('jornada activa')) {
      const lista = document.getElementById('lista-camiones-selector');
      if (lista) {
        lista.style.outline = '2px solid var(--red)';
        lista.style.borderRadius = '8px';
        setTimeout(() => { lista.style.outline = ''; }, 2500);
      }
    }
  }
}


// ── Desvío grilla al abrir jornada (Opción C) ─────────────────
// Si el chofer abre jornada con un móvil distinto al planificado, la app
// le pide el motivo ahí mismo. No bloquea: puede abrir igual.
let _grillaDesvioConfirmado = false; // true tras "Abrir jornada igual"
let _grillaMotivoPendiente  = null;  // texto a guardar en daily_logs.grilla_motivo

// Devuelve { titulo, sub } si hay desvío contra la grilla de HOY, o null.
// Ante cualquier error, devuelve null (nunca rompe el inicio de jornada).
async function _detectarDesvioGrillaChofer(truckId) {
  try {
    const hoy = _gHoyIso();
    const { data: asigs, error } = await _db
      .from('asignaciones_grilla')
      .select('truck_id, driver_id, driver2_id, estado, trucks(numero_interno, plate)')
      .eq('fecha', hoy);
    if (error || !asigs || !asigs.length) return null; // grilla vacía → flujo normal

    const uid          = USUARIO_ACTUAL?.id;
    const propia       = asigs.find(a => a.estado === 'asignado' && [a.driver_id, a.driver2_id].some(d => d && String(d) === String(uid)));
    const filaDelTruck = asigs.find(a => String(a.truck_id) === String(truckId));
    const movilElegido = jornadaSeleccionada?.numero_interno || jornadaSeleccionada?.plate || truckId;

    // a) La grilla lo asigna a OTRO móvil
    if (propia && String(propia.truck_id) !== String(truckId)) {
      const movilGrilla = propia.trucks?.numero_interno || propia.trucks?.plate || propia.truck_id;
      return {
        titulo: '⚠ Este no es tu móvil de hoy',
        sub: `La grilla te asigna el móvil ${movilGrilla}. Estás abriendo con el ${movilElegido}. Contanos por qué:`,
      };
    }
    // b) Hoy no tiene ninguna asignación en la grilla
    if (!propia) {
      return {
        titulo: '⚠ Hoy figurás de franco',
        sub: `Hoy figurás de franco / sin asignación en la grilla. Contanos por qué abrís jornada:`,
      };
    }
    // c) El móvil elegido figura en taller
    if (filaDelTruck && filaDelTruck.estado === 'taller') {
      return {
        titulo: '⚠ Ese móvil figura en taller',
        sub: `El móvil ${movilElegido} figura en taller hoy. Contanos por qué lo estás usando:`,
      };
    }
    return null;
  } catch (err) {
    console.warn('[Grilla] No se pudo verificar desvío (se continúa igual):', err);
    return null;
  }
}

function _abrirModalMotivoGrilla(desvio) {
  const t = document.getElementById('mg-titulo');
  const s = document.getElementById('mg-sub');
  const m = document.getElementById('mg-motivo');
  if (t) t.textContent = desvio.titulo;
  if (s) s.textContent = desvio.sub;
  if (m) m.value = '';
  openModal('modal-motivo-grilla');
  if (m) setTimeout(() => m.focus(), 150);
}

// "Volver" → cierra y deja elegir otro móvil
function cancelarMotivoGrilla() {
  _grillaDesvioConfirmado = false;
  _grillaMotivoPendiente  = null;
  closeModal('modal-motivo-grilla');
}

// "Abrir jornada igual" → guarda el motivo (o uno por defecto) y sigue el flujo
function confirmarMotivoGrilla() {
  const texto = (document.getElementById('mg-motivo')?.value || '').trim();
  _grillaMotivoPendiente  = texto || 'Sin motivo indicado';
  _grillaDesvioConfirmado = true;
  closeModal('modal-motivo-grilla');
  confirmarNuevaJornada();
}

// ── Cerrar jornada ────────────────────────────
function abrirModalCerrarJornada(jornada) {
  if (!jornada || !jornada.log_id) {
    toast('Error: No hay una jornada activa registrada.', 'error');
    return;
  }

  // Setear variables de estado
  jornadaParaCerrar = jornada;
  fotoKmFinal = null;
  kmExcepcion = false;
  kmIaFinal = null; kmOrigenFinal = null;
  horasIaFinal = null; horasOrigenFinal = null;
  _horasPreparar('cj', _horasNecesitaCierre());
  _cargarHorasInicioCierre(jornada);

  // Limpiar inputs viejos
  ['cj-km-final'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });

  const kmCalc = document.getElementById('cj-km-calc');
  if (kmCalc) kmCalc.textContent = '';

  // Limpiar foto vieja
  const fotoStatus = document.getElementById('cj-foto-status');
  const fotoIcon = document.getElementById('cj-foto-icon');
  const fotoBox = document.getElementById('cj-foto-box');
  const inputFoto = document.getElementById('cj-foto-km');
  
  if (fotoStatus) { fotoStatus.textContent = 'Tomar o subir foto'; fotoStatus.style.color = ''; }
  const fotoHint=document.getElementById('cj-foto-hint');
  if(fotoHint) fotoHint.textContent='Que se vea el kilometraje completo.';
  if (fotoIcon) fotoIcon.textContent = '📷';
  if (fotoBox) {
    fotoBox.style.borderColor = '';
    fotoBox.style.background = '';
  }
  if (inputFoto) inputFoto.value = '';
  restablecerFotoOdometro('cj');

  const kmResult   = document.getElementById('cj-km-result');
  const fotoArea   = document.getElementById('cj-foto-area');
  const manualArea = document.getElementById('cj-km-manual-area');
  const excepcion  = document.getElementById('cj-excepcion-section');
  const excCheck   = document.getElementById('cj-excepcion-check');
  const btnCierre  = document.getElementById('btn-confirmar-cierre');

  if (kmResult)   { kmResult.style.display = 'none'; }
  if (fotoArea)   { fotoArea.style.display = 'block'; }
  if (manualArea) { manualArea.style.display = 'none'; }
  if (excepcion)  { excepcion.style.display = 'none'; }
  if (excCheck)   { excCheck.checked = false; }
  if (btnCierre)  { btnCierre.disabled = false; }

  // Llenar datos de la grúa
  const info = jornada.trucks;
  const camInfo = document.getElementById('cj-camion-info');
  if (camInfo) camInfo.textContent = info?.plate || 'Camión sin informar';
  actualizarReferenciaCamionJornada('cj', info);

  const kmDisp = document.getElementById('cj-km-inicio-display');
  if (kmDisp) kmDisp.textContent = (jornada.km_inicio || 0).toLocaleString('es-AR') + ' km';

  _modalError('cj-error', '');

  // Y finalmente... ¡Tu función nativa hace la magia!
  openModal('modal-cerrar-jornada');
}

/* Las listas de jornadas abiertas no traen las horas de inicio: se piden
   aparte (o salen de la jornada guardada en el teléfono si no hay señal). Si
   la jornada abrió con horas, el cierre las pide. */
async function _cargarHorasInicioCierre(jornada) {
  if (!jornada) return;
  if (jornada.horas_inicio === undefined && _jornadaActivaLocal && String(_jornadaActivaLocal.log_id) === String(jornada.log_id)) {
    jornada.horas_inicio = _jornadaActivaLocal.horas_inicio ?? null;
  }
  const real = jornada.log_id != null && !_logIdEsTemporal(jornada.log_id);
  if (real && navigator.onLine && typeof _db !== 'undefined') {
    try {
      const { data } = await _db.from('daily_logs').select('horas_inicio').eq('log_id', jornada.log_id).maybeSingle();
      if (data) jornada.horas_inicio = data.horas_inicio;
    } catch (e) { /* sin dato: queda lo que había */ }
  }
  if (jornadaParaCerrar !== jornada) return;
  const area = document.getElementById('cj-horas-area');
  const necesita = _horasNecesitaCierre();
  if (area && area.hidden === necesita) _horasPreparar('cj', necesita);
  if (necesita) {
    const fuente = document.getElementById('cj-horas-fuente');
    if (fuente && !document.getElementById('cj-horas')?.value) fuente.textContent = `Al iniciar: ${_fmtHoras(jornada.horas_inicio)} h. La IA las lee de la misma foto.`;
  }
}

// Decide el origen final del KM al confirmar la jornada:
// la IA leyó y el valor coincide → 'ia'; leyó y difiere → 'manual_editado';
// no leyó → queda el origen que marcó el flujo ('manual_ia_fallo'/'manual_offline').
function _kmResolverOrigen(kmIa, kmIngresado, origenActual) {
  if (origenActual === 'manual_offline') return 'manual_offline';
  if (kmIa != null) return parseInt(kmIngresado) === parseInt(kmIa) ? 'ia' : 'manual_editado';
  return origenActual;
}

function editarKmManual() {
  const kmResult   = document.getElementById('cj-km-result');
  const manualArea = document.getElementById('cj-km-manual-area');
  const input      = document.getElementById('cj-km-final');

  if (kmResult)   kmResult.style.display   = 'none';
  if (manualArea) manualArea.style.display = 'block';
  if (input) {
    const currentVal = input.value || document.getElementById('cj-km-number')?.textContent?.replace(/\./g,'') || '';
    input.placeholder = 'KM de inicio';
    input.value = currentVal;
    input.focus();
  }
}

function editarKmManualInicio() {
  const njResult  = document.getElementById('nj-km-result');
  const njManual  = document.getElementById('nj-km-manual-area');
  const input     = document.getElementById('nj-km-inicio');

  if (njResult) njResult.style.display = 'none';
  if (njManual) njManual.style.display = 'block';
  if (input) {
    const currentVal = input.value || document.getElementById('nj-km-number')?.textContent?.replace(/\./g, '') || '';
    input.value = currentVal;
    input.focus();
  }
}

function onKmManualInicioInput() {
  const input   = document.getElementById('nj-km-inicio');
  const calcEl  = document.getElementById('nj-km-calc');
  const btnConf = document.getElementById('btn-confirmar-inicio');

  const kmInicio  = parseInt(input?.value) || 0;
  const kmUltimo  = parseInt(jornadaSeleccionada?.current_km) || 0;

  if (kmInicio <= 0) {
    if (calcEl) calcEl.textContent = '';
    if (btnConf) btnConf.disabled = true;
    return;
  }

  const diff = kmInicio - kmUltimo;
  if (calcEl) {
    if (diff < 0) {
      calcEl.innerHTML = `<span style="color:var(--amber)">⚠ ${Math.abs(diff).toLocaleString('es-AR')} km menor al último cierre</span>`;
    } else {
      calcEl.innerHTML = `<span style="color:#10b981">+${diff.toLocaleString('es-AR')} km vs último cierre</span>`;
    }
  }

  if (btnConf) btnConf.disabled = false;
}

const MAX_KM_DIARIO = 1500;

function onKmManualInput() {
  const input      = document.getElementById('cj-km-final');
  const calcEl     = document.getElementById('cj-km-calc');
  const excSection = document.getElementById('cj-excepcion-section');
  const excCheck   = document.getElementById('cj-excepcion-check');
  const excMsg     = document.getElementById('cj-excepcion-msg');
  const excLabel   = document.getElementById('cj-excepcion-label');
  const btnCierre  = document.getElementById('btn-confirmar-cierre');

  const kmFinal  = parseInt(input?.value) || 0;
  const kmInicio = parseInt(jornadaParaCerrar?.km_inicio) || 0;

  if (kmFinal <= 0) {
    if (calcEl) { calcEl.textContent = ''; }
    if (btnCierre) btnCierre.disabled = true;
    return;
  }

  const diff = kmFinal - kmInicio;
  const esRetroceso  = diff < 0;
  const esSaltoGrande = diff > MAX_KM_DIARIO;
  const esAnomalía   = esRetroceso || esSaltoGrande;

  if (calcEl) {
    calcEl.textContent = esRetroceso
      ? '⚠ KM menor al inicio de jornada'
      : esSaltoGrande
        ? `⚠ +${diff.toLocaleString('es-AR')} km en una sola jornada — verificá el valor`
        : `+${diff.toLocaleString('es-AR')} km recorridos`;
    calcEl.style.color = esAnomalía ? 'var(--red)' : 'var(--green)';
  }

  if (excSection) excSection.style.display = esAnomalía ? 'block' : 'none';
  if (excMsg) {
    excMsg.innerHTML = esRetroceso
      ? 'El KM ingresado es <strong>menor al inicio de jornada</strong>. Editá el valor o confirmá la excepción.'
      : `El recorrido (+${diff.toLocaleString('es-AR')} km) supera el máximo razonable de una jornada (${MAX_KM_DIARIO.toLocaleString('es-AR')} km). Verificá el odómetro o confirmá la excepción.`;
  }
  if (excLabel) {
    excLabel.textContent = esRetroceso
      ? 'El odómetro dio la vuelta o fue reemplazado'
      : 'El recorrido es correcto (viaje extraordinario)';
  }
  if (!esAnomalía && excCheck) { excCheck.checked = false; kmExcepcion = false; }

  if (btnCierre) btnCierre.disabled = esAnomalía && !kmExcepcion;
}

function onExcepcionCheck(checkbox) {
  kmExcepcion = checkbox.checked;
  const btnCierre = document.getElementById('btn-confirmar-cierre');
  if (btnCierre) btnCierre.disabled = !kmExcepcion;
}

function validarKmInicioJornada() {
  const input   = document.getElementById('nj-km-inicio');
  const display = document.getElementById('nj-km-validacion');
  if (!input || !display || !jornadaSeleccionada) return;

  kmInicioExcepcion = false;

  const kmIngresado = parseInt(input.value) || 0;
  const kmRegistrado = parseInt(jornadaSeleccionada.current_km) || 0;

  if (kmIngresado === 0) { display.textContent = ''; display.style.display = 'none'; return; }
  display.style.display = '';

  if (kmRegistrado > 0) {
    display.textContent = `Último KM registrado para este camión: ${kmRegistrado.toLocaleString('es-AR')} km`;
    display.style.color = 'var(--muted)';
  }

  if (kmIngresado < kmRegistrado) {
    display.textContent = `⚠ El KM ingresado (${kmIngresado.toLocaleString('es-AR')}) es menor al último registrado (${kmRegistrado.toLocaleString('es-AR')}). Verificá el odómetro.`;
    display.style.color = 'var(--red)';
  } else if (kmRegistrado > 0 && (kmIngresado - kmRegistrado) > 5000) {
    display.textContent = `⚠ Salto de +${(kmIngresado - kmRegistrado).toLocaleString('es-AR')} km respecto al último registrado (${kmRegistrado.toLocaleString('es-AR')}). Verificá el odómetro.`;
    display.style.color = 'var(--red)';
  }
}

function calcularKmRecorridos() {
  const kmFinalInput = document.getElementById('cj-km-final');
  const diffDisplay  = document.getElementById('cj-km-calc');

  if (!kmFinalInput || !diffDisplay || !jornadaParaCerrar) return;

  const kmFinal  = parseInt(kmFinalInput.value) || 0;
  const kmInicio = parseInt(jornadaParaCerrar.km_inicio) || 0;

  if (kmFinal === 0) {
    diffDisplay.textContent = '';
    return;
  }

  const diff = kmFinal - kmInicio;

  diffDisplay.textContent = diff < 0
    ? '⚠ KM menor al inicio'
    : `+${diff.toLocaleString('es-AR')} km recorridos`;

  diffDisplay.style.color = diff < 0 ? 'var(--red)' : 'var(--green)';
}

async function confirmarCerrarJornada() {
  const kmFinal        = parseInt(document.getElementById('cj-km-final')?.value);

  // Guard Clauses
  if (!kmFinal || isNaN(kmFinal)) {
    _modalError('cj-error', 'Ingresá el KM final'); return;
  }
  if (kmFinal <= 0) {
    _modalError('cj-error', 'El KM final debe ser mayor a cero'); return;
  }
  if (kmFinal < jornadaParaCerrar.km_inicio && !kmExcepcion) {
    _modalError('cj-error', 'El KM final es menor al inicial. Editá el valor o confirmá la excepción de odómetro.'); return;
  }
  if ((kmFinal - jornadaParaCerrar.km_inicio) > MAX_KM_DIARIO && !kmExcepcion) {
    _modalError('cj-error', `El recorrido supera ${MAX_KM_DIARIO.toLocaleString('es-AR')} km en una sola jornada. Editá el valor o confirmá la excepción.`); return;
  }
  if (!fotoKmFinal) {
    _modalError('cj-error', 'Sacá la foto del odómetro final');
    const box = document.getElementById('cj-foto-box');
    const status = document.getElementById('cj-foto-status');
    if (box) {
      box.style.borderColor = 'var(--red)';
      box.style.background  = 'var(--red-lo)';
      box.style.transition  = 'all 0.3s';
      setTimeout(() => { box.style.borderColor = ''; box.style.background = ''; if (status) status.textContent = 'Tomar o subir foto'; }, 2500);
    }
    if (status) { status.textContent = '⚠ Asegurate de cargar la foto del odómetro.'; status.style.color = 'var(--red)'; }
    return;
  }
  const horasFin = _horasValidar('cj', 'cj-error');
  if (!horasFin.ok) return;
  _modalError('cj-error', '');

  // Bloquear botón mientras Supabase procesa (evita doble envío en redes lentas)
  const btn = document.querySelector('#modal-cerrar-jornada .btn-primary');

  // Chofer con cola de servicios: no deja cerrar si quedan servicios sin terminar
  if (btn) { btn.textContent = 'Revisando servicios...'; btn.style.pointerEvents = 'none'; }
  const pendientes = await _serviciosPendientesCierreJornada();
  if (pendientes.length) {
    if (btn) { btn.textContent = 'Finalizar jornada'; btn.style.pointerEvents = 'auto'; }
    _mostrarServiciosPendientesCierre(pendientes);
    return;
  }
  if (btn) {
    btn.textContent = 'Guardando...';
    btn.style.pointerEvents = 'none';
  }

  // Si la jornada se abrió offline el log_id es TMP-*: intentar resolverlo al real
  const logIdCierre = await _resolverLogIdLocal(jornadaParaCerrar.log_id);

  // ── Sin señal (o jornada offline sin sincronizar: log_id TMP-*) →
  //    encolar el cierre en el outbox y seguir la UI normal ──
  if ((!navigator.onLine || _logIdEsTemporal(logIdCierre)) && typeof obAdd === 'function') {
    try {
      const logId = logIdCierre;
      const payloadOffline = {
        logId:          logId,
        truckId:        jornadaParaCerrar.truck_id,
        kmInicio:       jornadaParaCerrar.km_inicio,
        kmFinal:        kmFinal,
        kmFinalIa:     kmIaFinal,
        kmFinalOrigen: _kmResolverOrigen(kmIaFinal, kmFinal, kmOrigenFinal),
        horasFinal:       horasFin.horas,
        horasFinalIa:     horasFin.ia,
        horasFinalOrigen: horasFin.origen,
        // El taller ya no se pregunta al cerrar: "En taller" sale de los arreglos de Mantenimiento.
        inWorkshop:     false,
        workshopDetail: null,
        kmExcepcion:    kmExcepcion,
        // Hora real del cierre — al sincronizar se guarda esta, no la del sync
        horaFin:        new Date().toTimeString().slice(0, 5),
      };
      let blobsOffline = null;
      if (typeof fotoKmFinal === 'string') {
        payloadOffline.fotoKmFinal = fotoKmFinal; // ya es URL pública
      } else if (fotoKmFinal) {
        blobsOffline = { foto_km_final: fotoKmFinal }; // File/Blob → se sube al sincronizar
      }
      await obAdd({
        tipo:      'jornada_cerrar',
        payload:   payloadOffline,
        blobs:     blobsOffline,
        dependeDe: String(logId).startsWith('TMP-') ? logId : null,
      });

      const logDate        = jornadaParaCerrar.log_date || new Date().toISOString().slice(0, 10);
      const truckIdCerrado = jornadaParaCerrar.truck_id;

      // Limpiar jornada activa local (mismo efecto que el cierre online)
      _jornadaActivaLocal = null;
      try { localStorage.removeItem('sigma_jornada_activa'); } catch (e) { /* no crítico */ }
      _jornadasAbiertasCache = [];

      if (btn) { btn.textContent = 'Finalizar jornada'; btn.style.pointerEvents = 'auto'; }
      toast('Jornada cerrada — se sincroniza cuando haya señal 📴', 'success');
      closeModal('modal-cerrar-jornada');
      actualizarBotonFinalizar(false);
      try { actualizarEstadoBtnNuevoRemito(); } catch (_) {}

      // Abrir rendición de efectivo como en el flujo online
      await abrirRendicion(logId, USUARIO_ACTUAL.id, truckIdCerrado, logDate);
      return;
    } catch (err) {
      console.error('[offline] No se pudo encolar el cierre de jornada:', err);
      if (btn) { btn.textContent = 'Finalizar jornada'; btn.style.pointerEvents = 'auto'; }
      _modalError('cj-error', 'No se pudo guardar el cierre en el teléfono. Reintentá.');
      return;
    }
  }

  const exito = await cerrarJornada(logIdCierre, {
    truckId:        jornadaParaCerrar.truck_id,
    kmInicio:       jornadaParaCerrar.km_inicio,
    kmFinal:        kmFinal,
    kmFinalIa:     kmIaFinal,
    kmFinalOrigen: _kmResolverOrigen(kmIaFinal, kmFinal, kmOrigenFinal),
    horasFinal:       horasFin.horas,
    horasFinalIa:     horasFin.ia,
    horasFinalOrigen: horasFin.origen,
    fotoKmFinal:    fotoKmFinal,
    inWorkshop:     false,
    workshopDetail: null,
    kmExcepcion:    kmExcepcion,
  });

  // Restaurar el botón
  if (btn) {
    btn.textContent = 'Finalizar jornada';
    btn.style.pointerEvents = 'auto';
  }

  if (exito) {
    toast('Jornada finalizada correctamente', 'success');
    closeModal('modal-cerrar-jornada');
    await actualizarPantallaJornadas();

    // Si el camión cerrado es el activo en la pantalla de camión,
    // actualizar KM en memoria y refrescar las barras de service
    if (_truckActual?.truck_id === jornadaParaCerrar.truck_id) {
      _truckActual.current_km = kmFinal;
      if (horasFin.horas != null) _truckActual.current_hours = Math.floor(horasFin.horas);
      await _refrescarPlanesCamion(kmFinal);
    }

    // Abrir rendición de efectivo
    await abrirRendicion(logIdCierre, USUARIO_ACTUAL.id, jornadaParaCerrar.truck_id, jornadaParaCerrar.log_date);
  } else {
    toast('Error: No se pudo cerrar la jornada.', 'error');
  }
}

// ── Servicios sin terminar al cerrar la jornada ──
// Solo para choferes con la cola de servicios (interruptor multi_service_v1).
// La cola del chofer ya trae únicamente los servicios cuyo remito no está firmado.
// Sin señal se usa la última cola cargada en el teléfono.
async function _serviciosPendientesCierreJornada() {
  if (PERFIL_USUARIO?.roles?.name !== 'chofer') return [];
  let cola = Array.isArray(window.AuxiliosPhase3?.queue) ? window.AuxiliosPhase3.queue : [];
  if (navigator.onLine && typeof _db !== 'undefined') {
    try {
      const { data, error } = await _db.rpc('get_driver_operator_queue_v4');
      if (!error && Array.isArray(data)) cola = data;
    } catch (_) { /* sin red: queda la cola cargada */ }
  }
  return cola.filter(s => s && s.multi_service && ['assigned', 'at_origin'].includes(s.status));
}

function _mostrarServiciosPendientesCierre(pendientes) {
  const tEl = document.getElementById('modal-validacion-titulo');
  const mEl = document.getElementById('modal-validacion-msg');
  if (tEl) tEl.textContent = '⚠ No podés cerrar la jornada';
  if (mEl) {
    const items = pendientes.map(s => {
      const nro = s.service_order_number || s.service_number || 'Servicio';
      const lugar = s.driver_queue_position ? `Nº ${s.driver_queue_position} · ` : '';
      const estado = (s.trip_started || s.trip_id || s.status === 'at_origin') ? 'En curso' : 'Sin empezar';
      return `<li><b>${_escHtml(lugar + nro)}</b> · ${_escHtml(estado)}</li>`;
    }).join('');
    const n = pendientes.length;
    mEl.innerHTML = `<div>Te ${n === 1 ? 'falta terminar 1 servicio' : `faltan terminar ${n} servicios`}:</div>`
      + `<ul class="cj-pendientes-lista" style="margin:8px 0;padding-left:18px">${items}</ul>`
      + '<div>Completá los remitos o pedile al operador que los reasigne.</div>';
  }
  openModal('modal-validacion');
}

// ── Rendición de efectivo ─────────────────────

let _rendicionLogId         = null;
let _rendicionFecha         = null;
let _rendicionEfEsperado    = 0;
let _rendicionGastosSistema = 0;

async function abrirRendicion(logId, driverId, truckId, fecha) {
  _rendicionLogId         = logId;
  _rendicionFecha         = fecha;
  _rendicionEfEsperado    = 0;
  _rendicionGastosSistema = 0;

  ['rend-gastos-extra', 'rend-motivo-extra'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const preview   = document.getElementById('rend-diferencia-preview');
  const motivoRow = document.getElementById('rend-motivo-row');
  if (preview)   preview.style.display   = 'none';
  if (motivoRow) motivoRow.classList.remove('has-expense');
  _modalError('rend-error', '');

  const lista = document.getElementById('rend-remitos-lista');
  if (lista) { lista.hidden = true; lista.innerHTML = '<div class="rend-services-empty">Cargando servicios...</div>'; }

  openModal('modal-rendicion-cierre');

  const { remitos, efectivoEsperado, gastosSistema } = await obtenerResumenRendicion(driverId, fecha, truckId);
  _rendicionEfEsperado    = efectivoEsperado;
  _rendicionGastosSistema = gastosSistema;

  if (lista) {
    if (remitos.length === 0) {
      lista.innerHTML = '<div style="color:var(--muted);font-size:12px;text-align:center;padding:8px">Sin servicios registrados hoy</div>';
    } else {
      lista.innerHTML = remitos.map(r => {
        const esEfectivo = metodo => String(metodo || '').trim().toLowerCase() === 'efectivo';
        const efectivo = (esEfectivo(r.pago_1_metodo) ? Number(r.pago_1_monto) || 0 : 0)
          + (esEfectivo(r.pago_2_metodo) ? Number(r.pago_2_monto) || 0 : 0);
        const servicio = _escHtml(r.nro_servicio || r.nro_remito || 'Sin número');
        const patente = _escHtml(r.patente || 'Sin patente');
        return `<div class="rend-service-row">
          <span class="rend-service-identification"><strong>N° ${servicio}</strong><span>${patente}</span></span>
          <span class="rend-service-cash">$${efectivo.toLocaleString('es-AR')}</span>
        </div>`;
      }).join('');
    }
  }
  const servicesToggle = document.getElementById('rend-services-toggle');
  if (servicesToggle) servicesToggle.textContent = `Ver ${remitos.length} ${remitos.length === 1 ? 'servicio' : 'servicios'}`;

  const espEl = document.getElementById('rend-efectivo-esperado');
  if (espEl) espEl.textContent = '$' + efectivoEsperado.toLocaleString('es-AR');

  const gastosVal = document.getElementById('rend-gastos-sistema-val');
  if (gastosVal) gastosVal.textContent = '$' + gastosSistema.toLocaleString('es-AR');
}

function rendToggleServicios() {
  const list = document.getElementById('rend-remitos-lista');
  const button = document.getElementById('rend-services-toggle');
  if (!list || !button) return;
  list.hidden = !list.hidden;
  button.classList.toggle('open', !list.hidden);
}

function rendActualizarDiferencia() {
  const declaradoEl   = document.getElementById('rend-efectivo-declarado');
  const gastosExtraEl = document.getElementById('rend-gastos-extra');
  const motivoRow     = document.getElementById('rend-motivo-row');
  const previewEl     = document.getElementById('rend-diferencia-preview');
  const valEl         = document.getElementById('rend-diferencia-val');
  const msgEl         = document.getElementById('rend-diferencia-msg');

  const declarado   = parseFloat(declaradoEl?.value) || 0;
  const gastosExtra = parseFloat(gastosExtraEl?.value) || 0;

  if (motivoRow) motivoRow.classList.toggle('has-expense', gastosExtra > 0);

  if (!declaradoEl?.value) {
    if (previewEl) previewEl.style.display = 'none';
    return;
  }

  const neto = _rendicionEfEsperado - _rendicionGastosSistema - gastosExtra;
  const diff = declarado - neto;
  const abs  = Math.abs(diff);

  if (previewEl) previewEl.style.display = '';
  if (valEl) {
    valEl.textContent = (diff >= 0 ? '+' : '-') + '$' + abs.toLocaleString('es-AR');
    valEl.style.color = abs < 500 ? 'var(--green)' : diff > 0 ? 'var(--amber)' : 'var(--red)';
  }
  if (msgEl) {
    msgEl.textContent = abs < 500 ? 'Dentro del margen — todo cuadra ✓'
                      : diff > 0  ? 'Tenés más efectivo del esperado'
                                  : 'Falta efectivo — se generará una alerta';
  }
  if (previewEl) {
    const color  = abs < 500 ? 'rgba(39,174,96,0.3)' : diff > 0 ? 'rgba(245,166,35,0.3)' : 'rgba(231,76,60,0.3)';
    const bg     = abs < 500 ? 'var(--green-lo)'      : diff > 0 ? 'rgba(245,166,35,0.08)' : 'var(--red-lo)';
    previewEl.style.background = bg;
    previewEl.style.border     = `1px solid ${color}`;
  }
}

async function confirmarRendicion() {
  // Cash handover is recorded monthly by Administration.
  const gastosExtra = parseFloat(document.getElementById('rend-gastos-extra')?.value) || 0;
  const motivoExtra = document.getElementById('rend-motivo-extra')?.value?.trim() || null;
  if (gastosExtra > 0 && !motivoExtra) {
    _modalError('rend-error', 'Ingresá el motivo del gasto extra'); return;
  }
  _modalError('rend-error', '');

  const btn = document.getElementById('btn-confirmar-rendicion');
  if (btn) { btn.textContent = 'Enviando...'; btn.style.pointerEvents = 'none'; }

  try {
    const payload = {
      log_id:             await _resolverLogIdLocal(_rendicionLogId),
      driver_id:          USUARIO_ACTUAL.id,
      fecha:              _rendicionFecha,
      cash_expenses_only: true,
      gastos_extra:       gastosExtra || null,
      motivo_extra:       motivoExtra,
      notas:              document.getElementById('rend-notas')?.value?.trim() || null,
    };

    // Sin señal (o jornada offline sin sincronizar: log_id TMP-*) →
    // encolar la rendición en el outbox y cerrar como si hubiera salido bien
    if ((!navigator.onLine || _logIdEsTemporal(payload.log_id)) && typeof obAdd === 'function') {
      await obAdd({
        tipo:      'rendicion',
        payload:   payload,
        dependeDe: _logIdEsTemporal(payload.log_id) ? payload.log_id : null,
      });
      closeModal('modal-rendicion-cierre');
      toast('Rendición guardada — se sincroniza cuando haya señal 📴', 'success');
      return;
    }

    const json = await _postRendicion(payload);

    closeModal('modal-rendicion-cierre');
    if (json.alerta_generada) {
      toast('Rendición registrada — se generó una alerta por diferencia de efectivo', 'warning');
    } else {
      toast('Rendición confirmada correctamente ✓', 'success');
    }
  } catch (err) {
    console.error('confirmarRendicion:', err);
    _modalError('rend-error', err.message || 'Error al enviar la rendición');
  } finally {
    if (btn) { btn.textContent = 'Guardar gastos'; btn.style.pointerEvents = 'auto'; }
  }
}

// POST a la edge function de rendición — compartido entre el flujo online
// y el handler del outbox (sync offline). Lanza Error si el server rechaza.
async function _postRendicion(payload) {
  if(payload.cash_expenses_only){
    const result=await _db.rpc('save_journey_cash_expenses',{p_log:payload.log_id,p_amount:payload.gastos_extra||0,p_reason:payload.motivo_extra,p_notes:payload.notas});
    if(result.error)throw result.error;return {success:true};
  }
  const accessToken = await obtenerAccessToken();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/check-integridad`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}` },
    body:    JSON.stringify(payload),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Error al enviar rendición');
  return json;
}

function omitirRendicion() {
  closeModal('modal-rendicion-cierre');
}

// ── Actualizar pantalla de jornadas ───────────
async function actualizarPantallaJornadas() {
  const jornadas = await cargarJornadasAbiertas();
  _jornadasAbiertasCache = jornadas;
  // Jornada abierta offline (aún sin sincronizar): log_id provisorio TMP-*
  const jornadaOfflinePendiente = String(_jornadaActivaLocal?.log_id || '').startsWith('TMP-');
  actualizarBotonFinalizar(jornadas.length > 0 || jornadaOfflinePendiente);
  try { actualizarEstadoBtnNuevoRemito(); } catch(_) {}

  // Sincronizar localStorage con lo que devuelve Supabase
  try {
    if (jornadas.length > 0) {
      const j = jornadas[0];
      _jornadaActivaLocal = {
        log_id:      j.log_id,
        truck_id:    j.truck_id,
        patente:     j.trucks?.plate || j.patente_camion || '',
        marca_modelo: [j.trucks?.brand, j.trucks?.model].filter(Boolean).join(' ') || null,
      };
      localStorage.setItem('sigma_jornada_activa', JSON.stringify(_jornadaActivaLocal));
    } else if (!jornadaOfflinePendiente) {
      // No borrar la jornada local si es una apertura offline que aún no sincronizó
      _jornadaActivaLocal = null;
      localStorage.removeItem('sigma_jornada_activa');
    }
  } catch (e) { /* no crítico */ }

  // Warning en topbar si hay jornadas abiertas
  const warning = document.getElementById('warning-jornada-abierta');
  const section = document.getElementById('section-jornadas-abiertas');
  const lista   = document.getElementById('lista-jornadas-abiertas');

  if (jornadas.length > 0) {
    if (warning) {
      warning.style.display = 'block';
      clearTimeout(window._warningJornadaTimer);
      window._warningJornadaTimer = setTimeout(() => { warning.style.display = 'none'; }, 5000);
    }
    if (section) section.style.display = 'block';
    if (lista) {
      lista.innerHTML = '';
      jornadas.forEach(j => {
        const info = j.trucks;
        const div  = document.createElement('div');
        div.className = 'reg-open-card';
        div.innerHTML = `
          <div class="reg-open-icon"><svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#truck"/></svg></div>
          <div class="reg-open-info">
            <div class="reg-open-plate">${info?.plate || '—'}</div>
            <div class="reg-open-meta">${info?.brand || ''} ${info?.model || ''} · N° ${info?.numero_interno || '—'}</div>
            <div class="reg-open-meta">Inicio <b>${j.hora_inicio || '—'}</b> · KM <b>${(j.km_inicio||0).toLocaleString('es-AR')}</b>${j.horas_inicio != null ? ` · Horas <b>${_fmtHoras(j.horas_inicio)}</b>` : ''}</div>
          </div>
          <button class="btn btn-primary reg-open-close"
            onclick="iniciarCierreJornada(${JSON.stringify(j).replace(/"/g,'&quot;')})">
            Cerrar jornada
          </button>`;
        lista.appendChild(div);
      });
    }
  } else {
    if (warning) warning.style.display = 'none';
    if (section) section.style.display = 'none';
  }

  // Recargar historial
  window.AuxiliosDriverKm?.updateOpen(jornadas);
  await cargarJornadas();
  await cargarResumenMesPantalla();
}

function scrollToJornadasAbiertas() {
  goTo('registro');
  setTimeout(() => {
    document.getElementById('section-jornadas-abiertas')?.scrollIntoView({ behavior: 'smooth' });
  }, 200);
}

// ── Habilitar/deshabilitar botón FINALIZAR ────
function actualizarBotonFinalizar(tieneJornadaAbierta) {
  const btn = document.getElementById('btn-finalizar-jornada');
  if (!btn) return;
  if (tieneJornadaAbierta) {
    btn.style.opacity        = '1';
    btn.style.pointerEvents  = 'auto';
    btn.disabled             = false;
  } else {
    btn.style.opacity        = '0.4';
    btn.style.pointerEvents  = 'none';
    btn.disabled             = true;
  }
}

// ── Diálogo taller antes de cerrar jornada ────
function iniciarCierreJornada(jornada) {
  abrirModalCerrarJornada(jornada);
}

function mostrarDialogoTaller() {
  // Fallback: jornada abierta offline (no está en la cache de Supabase)
  // → reconstruirla desde la copia local para poder cerrarla sin señal.
  const jornada = _jornadasAbiertasCache?.[0] || (_jornadaActivaLocal?.log_id ? {
    log_id:      _jornadaActivaLocal.log_id,
    truck_id:    _jornadaActivaLocal.truck_id,
    km_inicio:   _jornadaActivaLocal.km_inicio || 0,
    log_date:    _jornadaActivaLocal.log_date || new Date().toISOString().slice(0, 10),
    hora_inicio: _jornadaActivaLocal.hora_inicio || null,
    trucks: {
      plate: _jornadaActivaLocal.patente || '',
      brand: _jornadaActivaLocal.marca_modelo || '',
      model: '',
    },
  } : null);
  if (!jornada) {
    toast('No hay jornada activa para cerrar.', 'error');
    return;
  }
  abrirModalCerrarJornada(jornada);
}

function confirmarDialogoTaller(enTallerValue) {
  // Cerramos el primer modal (le sacamos la clase 'open')
  const modalPregunta = document.getElementById('modal-taller-pregunta');
  if (modalPregunta) {
    modalPregunta.classList.remove('open');
    // Restauramos el scroll por si openModal lo ocultó
    document.body.style.overflow = ''; 
  }
  
  if (!_jornadaPendienteCerrar) {
    toast('Error interno: jornada perdida.', 'error'); return;
  }
  
  // Pasamos al segundo paso
  abrirModalCerrarJornada(_jornadaPendienteCerrar, enTallerValue);
  _jornadaPendienteCerrar = null;
}
async function cargarResumenMesPantalla() {
  if (!USUARIO_ACTUAL?.id) return;
  if (PERFIL_USUARIO?.roles?.name === 'chofer' && window.AuxiliosDriverKm) return;
  const hoy  = new Date();
  const rol  = PERFIL_USUARIO?.roles?.name;
  const scopeUserId = (rol === 'administracion' || rol === 'supervision') ? null : USUARIO_ACTUAL.id;
  const data = await cargarResumenMes(scopeUserId, hoy.getFullYear(), hoy.getMonth() + 1);
  if (!data) return;

  const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  const titulo = document.getElementById('resumen-mes-titulo');
  if (titulo) titulo.textContent = `${meses[hoy.getMonth()]} ${hoy.getFullYear()}`;

  const elKm  = document.getElementById('kpi-km-mes');
  const elJor = document.getElementById('kpi-jornadas-mes');
  const elSrv = document.getElementById('kpi-servicios-mes');
  const elAnu = document.getElementById('kpi-anulados-mes');

  if (elKm)  elKm.textContent  = (data.total_km).toLocaleString('es-AR');
  if (elJor) elJor.textContent = data.total_jornadas;
  if (elSrv) elSrv.textContent = data.total_servicios;
  if (elAnu) elAnu.textContent = data.total_anulados > 0 ? `${data.total_anulados} anulado${data.total_anulados > 1 ? 's' : ''}` : '';
  // Horas de motor: sólo aparece si en el mes hubo jornadas con horómetro.
  const boxHs = document.getElementById('kpi-horas-mes-box');
  const elHs  = document.getElementById('kpi-horas-mes');
  if (boxHs) boxHs.hidden = !(Number(data.total_horas_motor) > 0);
  if (elHs)  elHs.textContent = _fmtHoras(Number(data.total_horas_motor) || 0);
}

// ── NAV AVATAR POPUP ────────────────────────────────────────────

function toggleNavAvatarMenu() {
  const popup = document.getElementById('nav-avatar-popup');
  if (!popup) return;
  const isOpen = popup.classList.toggle('open');
  if (isOpen) {
    const nameEl = document.getElementById('nav-avatar-popup-name');
    const roleEl = document.getElementById('nav-avatar-popup-role');
    if (nameEl && PERFIL_USUARIO?.full_name) nameEl.textContent = PERFIL_USUARIO.full_name;
    if (roleEl && PERFIL_USUARIO?.roles?.name) roleEl.textContent = PERFIL_USUARIO.roles.name;
    const closeOutside = (e) => {
      if (!popup.contains(e.target) && !e.target.closest('.nav-avatar')) {
        popup.classList.remove('open');
        document.removeEventListener('click', closeOutside);
      }
    };
    setTimeout(() => document.addEventListener('click', closeOutside), 0);
  }
}

// ── CONTROLADOR DEL HUB DE CONFIGURACIÓN ───────────────────────

async function openSettingsHub(tabId = 'tab-flota') {
  const esChofer = PERFIL_USUARIO?.roles?.name === 'chofer';

  if (esChofer) {
    _abrirPanelChofer();
    return;
  }

  const modal = document.getElementById('modal-settings');
  if (modal && modal.parentElement !== document.body) {
    document.body.appendChild(modal);
  }
  _renderPerfilAdminTab();
  // Cada herramienta se abre sola (sin el menú lateral de la versión inicial).
  modal?.classList.add('cfg-single');
  openModal('modal-settings');
  switchConfigTab(_cfgTabMeta[tabId] ? tabId : 'tab-flota');
}

function _renderPerfilAdminTab() {
  const cont = document.getElementById('tab-mi-cuenta');
  if (!cont) return;
  const nombre = PERFIL_USUARIO?.full_name || '—';
  const email  = PERFIL_USUARIO?.email     || USUARIO_ACTUAL?.email || '—';
  const rol    = PERFIL_USUARIO?.roles?.name || '—';
  cont.innerHTML = `
    <div class="cfg-ch-section-label">PERFIL</div>
    <div class="cfg-ch-card">
      <div class="cfg-ch-row"><span class="cfg-ch-key">Nombre</span><span class="cfg-ch-val">${nombre}</span></div>
      <div class="cfg-ch-row"><span class="cfg-ch-key">Email</span><span class="cfg-ch-val">${email}</span></div>
      <div class="cfg-ch-row"><span class="cfg-ch-key">Rol</span><span class="cfg-ch-val" style="text-transform:capitalize">${rol}</span></div>
    </div>

    <div class="cfg-ch-section-label">TEMA</div>
    <div class="cfg-ch-card cfg-ch-theme"><div class="cfg-ch-hint" style="margin-bottom:8px">Oscuro, Claro o el que use tu dispositivo (Sistema).</div>${window.AuxTheme ? window.AuxTheme.pickerHtml() : ''}</div>

    ${window.AuxSonidos?.panelHtml() ? `<div class="cfg-ch-section-label">SONIDOS</div><div class="cfg-ch-card">${window.AuxSonidos.panelHtml()}</div>` : ''}

    <div class="cfg-ch-section-label">SEGURIDAD</div>
    <div class="cfg-ch-card cfg-ch-card--action" onclick="_abrirCambioPasswordAdmin()">
      <span>🔑 Cambiar contraseña</span>
      <span class="cfg-ch-arrow">›</span>
    </div>
    <div id="cfg-admin-pass-form" style="display:none" class="cfg-ch-card">
      <input id="cfg-admin-pass-nueva" class="cfg-ch-input" type="password" placeholder="Nueva contraseña">
      <input id="cfg-admin-pass-confirm" class="cfg-ch-input" type="password" placeholder="Confirmar contraseña">
      <button class="cfg-ch-btn-primary" onclick="_guardarNuevaPasswordAdmin()">Guardar</button>
    </div>

    <div class="cfg-ch-section-label">SESIÓN</div>
    <div class="cfg-ch-card cfg-ch-card--action" onclick="_confirmarCerrarSesion()" style="color:var(--red)">
      <span>⏻ Cerrar sesión</span>
      <span class="cfg-ch-arrow">›</span>
    </div>
  `;
}

function _abrirCambioPasswordAdmin() {
  const form = document.getElementById('cfg-admin-pass-form');
  if (form) form.style.display = form.style.display === 'none' ? 'block' : 'none';
}

async function _guardarNuevaPasswordAdmin() {
  const nueva   = document.getElementById('cfg-admin-pass-nueva')?.value?.trim();
  const confirm = document.getElementById('cfg-admin-pass-confirm')?.value?.trim();
  if (!nueva || nueva.length < 6) { toast('La contraseña debe tener al menos 6 caracteres', 'error'); return; }
  if (nueva !== confirm)          { toast('Las contraseñas no coinciden', 'error'); return; }
  const { error } = await _db.auth.updateUser({ password: nueva });
  if (error) { toast('Error al cambiar contraseña: ' + error.message, 'error'); return; }
  toast('Contraseña actualizada correctamente', 'success');
  const form = document.getElementById('cfg-admin-pass-form');
  if (form) form.style.display = 'none';
  document.getElementById('cfg-admin-pass-nueva').value = '';
  document.getElementById('cfg-admin-pass-confirm').value = '';
}

function _abrirPanelChofer() {
  let panel = document.getElementById('panel-config-chofer');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'panel-config-chofer';
    document.body.appendChild(panel);
  }

  const nombre  = PERFIL_USUARIO?.full_name  || '—';
  const legajo  = PERFIL_USUARIO?.legajo      || '—';
  const dni     = PERFIL_USUARIO?.dni         || '—';
  const tieneJornada = (_jornadasAbiertasCache?.length > 0) || !!_jornadaActivaLocal?.log_id;

  panel.innerHTML = `
    <div class="cfg-ch-backdrop" onclick="if(event.target===this)_cerrarPanelChofer()">
      <div class="cfg-ch-box">
        <div class="cfg-ch-header">
          <div>
            <div class="cfg-ch-title">Mi cuenta</div>
            <div class="cfg-ch-sub">Sigma Remolques</div>
          </div>
          <button class="cfg-ch-close" onclick="_cerrarPanelChofer()">✕</button>
        </div>

        <div class="cfg-ch-section-label">MI PERFIL</div>
        <div class="cfg-ch-card">
          <div class="cfg-ch-row"><span class="cfg-ch-key">Nombre</span><span class="cfg-ch-val">${nombre}</span></div>
          <div class="cfg-ch-row"><span class="cfg-ch-key">Legajo</span><span class="cfg-ch-val">${legajo}</span></div>
          <div class="cfg-ch-row"><span class="cfg-ch-key">DNI</span><span class="cfg-ch-val">${dni}</span></div>
        </div>

        <div class="cfg-ch-section-label">CONFIGURACIÓN</div>
        <details class="aux-area cfg-ch-theme cfg-ch-theme-area">
          <summary><span class="aux-area-icon" aria-hidden="true">◐</span><h3>Tema</h3><p>Oscuro, Claro o el que use tu dispositivo.</p><span class="aux-area-open">Ver opciones <span aria-hidden="true">↓</span></span></summary>
          <div class="aux-area-links"><div class="aux-theme-area">${window.AuxTheme ? window.AuxTheme.pickerHtml() : ''}<p class="aux-area-note">Se guarda para vos en este dispositivo. Sistema sigue el modo del celular.</p></div></div>
        </details>
        <details class="aux-area cfg-ch-theme-area">
          <summary><span class="aux-area-icon" aria-hidden="true">♪</span><h3>Sonidos y avisos</h3><p>Cuando te asignan un servicio.</p><span class="aux-area-open">Ver opciones <span aria-hidden="true">↓</span></span></summary>
          <div class="aux-area-links"><div class="aux-theme-area">${window.AuxSonidos ? window.AuxSonidos.panelHtml() : ''}</div></div>
        </details>

        <div class="cfg-ch-section-label">SEGURIDAD</div>
        <div class="cfg-ch-card cfg-ch-card--action" onclick="_abrirCambioPassword()">
          <span>🔑 Cambiar contraseña</span>
          <span class="cfg-ch-arrow">›</span>
        </div>

        <div id="cfg-ch-pass-form" style="display:none" class="cfg-ch-card">
          <input id="cfg-ch-pass-nueva" class="cfg-ch-input" type="password" placeholder="Nueva contraseña">
          <input id="cfg-ch-pass-confirm" class="cfg-ch-input" type="password" placeholder="Confirmar contraseña">
          <button class="cfg-ch-btn-primary" onclick="_guardarNuevaPassword()">Guardar</button>
        </div>

        <div class="cfg-ch-section-label">SESIÓN</div>
        <div class="cfg-ch-card cfg-ch-card--action ${tieneJornada ? 'cfg-ch-card--disabled' : ''}"
             onclick="${tieneJornada ? '' : '_cambiarSesionChofer()'}">
          <div>
            <div>🔄 Cambiar de unidad/vehículo</div>
            ${tieneJornada ? '<div class="cfg-ch-hint">Cerrá tu jornada activa primero</div>' : ''}
          </div>
          <span class="cfg-ch-arrow">›</span>
        </div>
        <div class="cfg-ch-card cfg-ch-card--action" onclick="_confirmarCerrarSesion()" style="color:var(--red)">
          <span>⏻ Cerrar sesión</span>
          <span class="cfg-ch-arrow">›</span>
        </div>
      </div>
    </div>`;

  panel.style.display = 'block';
}

function _cerrarPanelChofer() {
  const panel = document.getElementById('panel-config-chofer');
  if (panel) panel.style.display = 'none';
}

function _abrirCambioPassword() {
  const form = document.getElementById('cfg-ch-pass-form');
  if (form) form.style.display = form.style.display === 'none' ? 'block' : 'none';
}

async function _guardarNuevaPassword() {
  const nueva    = document.getElementById('cfg-ch-pass-nueva')?.value?.trim();
  const confirm  = document.getElementById('cfg-ch-pass-confirm')?.value?.trim();
  if (!nueva || nueva.length < 6) { toast('La contraseña debe tener al menos 6 caracteres', 'error'); return; }
  if (nueva !== confirm)          { toast('Las contraseñas no coinciden', 'error'); return; }
  const { error } = await _db.auth.updateUser({ password: nueva });
  if (error) { toast('Error al cambiar contraseña: ' + error.message, 'error'); return; }
  toast('Contraseña actualizada correctamente', 'success');
  _cerrarPanelChofer();
}

function _cambiarSesionChofer() {
  const jornadaAbierta = (_jornadasAbiertasCache?.length > 0) || !!_jornadaActivaLocal?.log_id;
  if (jornadaAbierta) {
    const patente = _camionActual?.plate || _jornadaActivaLocal?.patente || '';
    toast(`No podés cambiar de camión: tenés una jornada activa${patente ? ' en ' + patente : ''}. Cerrá la jornada primero.`, 'warning', 5000);
    return;
  }
  _cerrarPanelChofer();
  _camionActual = null;
  mostrarPantallaSeleccionCamion();
}

function _confirmarCerrarSesion() {
  if (confirm('¿Seguro que querés cerrar sesión?')) logoutUsuario();
}
const _cfgTabMeta = {
  'tab-flota':       { title: 'Camiones', sub: 'Alta y administración de los vehículos de la flota.', action: 'openNuevoVehiculoModal()', importTipo: 'flota' },
  'tab-usuarios':    { title: 'Personal', sub: 'Alta y gestión de choferes, operadores y administración.', action: 'openNuevoUsuarioModal()', importTipo: 'usuarios' },
  'tab-planes':      { title: 'Planes de mantenimiento', sub: 'Catálogo de planes globales.', action: 'openAdminPlanModal()' },
  'tab-mantenimiento':{ title: 'Listas de mantenimiento', sub: 'Talleres, sistemas y trabajos que se eligen al cargar un arreglo.', action: null },
  'tab-mi-cuenta':   { title: 'Mi cuenta', sub: 'Datos de la cuenta actual.', action: null },
};

function switchConfigTab(tabId) {
  document.querySelectorAll('.config-section').forEach(el => el.style.display = 'none');
  document.getElementById(tabId).style.display = 'block';

  document.querySelectorAll('.cfg-nav-item').forEach(btn => btn.classList.remove('active'));
  const activeBtn = document.querySelector(`.cfg-nav-item[data-tab="${tabId}"]`);
  if (activeBtn) activeBtn.classList.add('active');

  const meta = _cfgTabMeta[tabId];
  const esSupervisor = PERFIL_USUARIO?.roles?.name === 'supervision';
  if (meta) {
    const titleEl = document.getElementById('cfg-tab-title');
    if (titleEl) titleEl.textContent = meta.title;
    const subEl = document.getElementById('cfg-tab-sub');
    if (subEl) subEl.textContent = meta.sub || '';
    const btnNew = document.getElementById('cfg-btn-new');
    if (btnNew) {
      if (meta.action && !esSupervisor) {
        btnNew.style.display = '';
        btnNew.setAttribute('onclick', meta.action);
      } else {
        btnNew.style.display = 'none';
      }
    }
    const btnImport = document.getElementById('cfg-btn-import');
    if (btnImport) {
      if (meta.importTipo && !esSupervisor) {
        btnImport.style.display = '';
        btnImport.onclick = () => openImportCSVModal(meta.importTipo);
      } else {
        btnImport.style.display = 'none';
      }
    }
  }

  if (tabId === 'tab-flota')        cargarTablaAdminFlota();
  else if (tabId === 'tab-usuarios') cargarTablaAdminUsuarios();
  else if (tabId === 'tab-planes')   cargarTablaAdminPlanes();
  else if (tabId === 'tab-mantenimiento') cargarMantenimientoTab();
  else if (tabId === 'tab-mi-cuenta')   _renderPerfilAdminTab();
}

// Ejemplo de cómo renderizar el catálogo de planes (la pestaña 3)
async function cargarTablaAdminPlanes() {
  window.AuxiliosPlanesBase?.recargar?.();   // Camión › Planes de mantenimiento, si está abierto
  window.AuxMantenimiento?.recargarPlanes?.(); // Mantenimiento › Planes y talleres
  const contenedor = document.getElementById('lista-admin-planes');
  if (!contenedor) return;
  contenedor.innerHTML = '⏳ Cargando catálogo...';

  const { data: planes, error } = await _db
    .from('master_service_plans')
    .select('id, name, trigger_type, interval_km, interval_hours, alert_before_km, activo')
    .order('name');

  if (error) {
    contenedor.innerHTML = `<div style="color:var(--red)">Error: ${error.message}</div>`;
    return;
  }
  if (!planes || planes.length === 0) {
    contenedor.innerHTML = '<div style="padding: 20px; text-align: center; border: 1px dashed var(--border); border-radius: 8px;">No hay planes globales creados.</div>';
    return;
  }

  window._planesCache = planes;

  contenedor.innerHTML = `<div class="cfg-item-list">${planes.slice().sort((a, b) => (a.activo ? 0 : 1) - (b.activo ? 0 : 1)).map(p => `
    <div class="cfg-item${!p.activo ? ' inactive' : ''}">
      <div class="cfg-item-main">
        <div class="cfg-item-name">${p.name}</div>
        <div class="cfg-item-sub">${p.interval_km ? `Cada ${p.interval_km.toLocaleString()} km` : `Cada ${p.interval_hours} hs`} · Alerta ${p.alert_before_km} km antes</div>
      </div>
      <div class="cfg-item-side">
        <span class="cfg-status ${p.activo ? 'on' : 'off'}">${p.activo ? 'Activo' : 'Inactivo'}</span>
      </div>
      <div class="cfg-item-actions">
        <button class="cfg-btn-a ghost" onclick="abrirEditarPlan('${p.id}')">Editar</button>
        <button class="cfg-btn-a ${p.activo ? 'danger' : 'go'}" onclick="toggleEstadoPlan('${p.id}', ${p.activo})">
          ${p.activo ? 'Dar de baja' : 'Reactivar'}
        </button>
      </div>
    </div>`).join('')}</div>`;
}

// ── Rendiciones (admin) ─────────────────────────
let _rendicionesCache = [];


function _renderRendicionesTabla() {
  const bodyEl  = document.getElementById('cfg-rend-body');
  const statsEl = document.getElementById('cfg-rend-stats');
  if (!bodyEl) return;

  const busq   = (document.getElementById('cfg-rend-buscar')?.value || '').trim().toLowerCase();
  const status = document.getElementById('cfg-rend-status')?.value || '';

  let list = _rendicionesCache.slice();
  if (busq)   list = list.filter(r => (r.chofer_nombre || '').toLowerCase().includes(busq));
  if (status) list = list.filter(r => (r.admin_status || 'pendiente') === status);

  // Fórmula canónica de arqueo: declarado + gastos − esperado (+ sobra, − falta)
  const _diffRend = (r) => (Number(r.efectivo_declarado)||0) + (Number(r.gastos_extra)||0) - (Number(r.efectivo_esperado)||0);

  // Stats
  if (statsEl) {
    const total       = _rendicionesCache.length;
    const pendientes  = _rendicionesCache.filter(r => (r.admin_status||'pendiente') === 'pendiente').length;
    const observadas  = _rendicionesCache.filter(r => r.admin_status === 'observada').length;
    const conDif      = _rendicionesCache.filter(r => Math.abs(_diffRend(r)) >= PAYROLL_TOLERANCIA_RENDICION).length;
    statsEl.innerHTML = `
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">Total</div><div class="cfg-rend-stat-val">${total}</div></div>
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">Pendientes</div><div class="cfg-rend-stat-val" style="color:var(--amber)">${pendientes}</div></div>
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">Con diferencia</div><div class="cfg-rend-stat-val" style="color:${conDif>0?'#ef4444':'var(--muted)'}">${conDif}</div></div>
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">Observadas</div><div class="cfg-rend-stat-val" style="color:${observadas>0?'#ef4444':'var(--muted)'}">${observadas}</div></div>
    `;
  }

  if (list.length === 0) {
    bodyEl.innerHTML = '<div class="cfg-rend-empty">No hay rendiciones que coincidan con los filtros.</div>';
    return;
  }

  // Resumen por chofer del rango filtrado — mismo cálculo neto + tolerancia que sueldos
  const porChofer = {};
  list.forEach(r => {
    const k = r.driver_id;
    if (!porChofer[k]) porChofer[k] = { nombre: r.chofer_nombre || '—', cant: 0, faltante: 0, sobrante: 0, neto: 0 };
    const d = _diffRend(r);
    porChofer[k].cant += 1;
    porChofer[k].neto += d;
    if (d < 0) porChofer[k].faltante += -d; else porChofer[k].sobrante += d;
  });
  const resumenRows = Object.values(porChofer)
    .map(c => ({ ...c, descuento: Math.max(0, -c.neto) >= PAYROLL_TOLERANCIA_RENDICION ? Math.max(0, -c.neto) : 0 }))
    .sort((a, b) => b.descuento - a.descuento || a.nombre.localeCompare(b.nombre))
    .map(c => {
      let balanceTxt, balanceColor;
      if (Math.abs(c.neto) < PAYROLL_TOLERANCIA_RENDICION) {
        balanceTxt = '✓ Cierra bien'; balanceColor = '#4ade80';
      } else if (c.neto < 0) {
        balanceTxt = `Faltan $${_AR(Math.abs(c.neto))}`; balanceColor = 'var(--red)';
      } else {
        balanceTxt = `Sobran $${_AR(c.neto)}`; balanceColor = 'var(--amber)';
      }
      const descTxt = c.descuento > 0
        ? `<span style="color:var(--red);font-weight:700">−$${_AR(c.descuento)}</span>`
        : '<span style="color:#4ade80">Sin descuento</span>';
      return `<tr onclick="_filtrarRendicionesPorChofer('${_escHtml(c.nombre).replace(/'/g, "\\'")}')" style="cursor:pointer" title="Click para ver solo las rendiciones de ${_escHtml(c.nombre)}">
        <td>${_escHtml(c.nombre)}</td>
        <td style="text-align:right">${c.cant}</td>
        <td style="text-align:right;font-weight:600;color:${balanceColor}">${balanceTxt}</td>
        <td style="text-align:right">${descTxt}</td>
      </tr>`;
    }).join('');

  const rows = list.map(r => {
    const declarado = r.efectivo_declarado || 0;
    const esperado  = r.efectivo_esperado || 0;
    const diff      = _diffRend(r);
    const diffAbs   = Math.abs(diff);
    // Texto humano: dentro de la tolerancia = OK (verde) / faltó = rojo / sobró = ámbar
    let diffColor, diffHumano;
    if (diffAbs < PAYROLL_TOLERANCIA_RENDICION) {
      diffColor = '#4ade80'; diffHumano = 'OK';
    } else if (diff < 0) {
      diffColor = 'var(--red)'; diffHumano = `faltan $${_AR(diffAbs)}`;
    } else {
      diffColor = 'var(--amber)'; diffHumano = `sobran $${_AR(diffAbs)}`;
    }
    const diffTxt   = diff === 0 ? '$0' : (diff > 0 ? '+$' : '−$') + _AR(diffAbs);
    const st = r.admin_status || 'pendiente';
    const pillCls = st === 'aprobada' ? 'ok' : st === 'observada' ? 'err' : 'warn';
    const pillTxt = st === 'aprobada' ? 'Aprobada' : st === 'observada' ? 'Observada' : 'Pendiente';
    const fecha = r.fecha ? r.fecha.slice(5).split('-').reverse().join('/') : '—';
    const acciones = st === 'pendiente'
      ? `<button class="cfg-rend-btn-mini primary" onclick="event.stopPropagation();aprobarRendicion('${r.rendicion_id}')">Aprobar</button>
         <button class="cfg-rend-btn-mini" onclick="event.stopPropagation();observarRendicion('${r.rendicion_id}')">Observar</button>`
      : `<button class="cfg-rend-btn-mini" onclick="event.stopPropagation();verDetalleRendicion('${r.rendicion_id}')">Ver</button>`;
    return `<tr onclick="verDetalleRendicion('${r.rendicion_id}')" style="cursor:pointer">
      <td>${fecha}</td>
      <td>${_escHtml(r.chofer_nombre)}</td>
      <td style="font-family:'DM Mono',monospace">$${_AR(declarado)}</td>
      <td style="font-family:'DM Mono',monospace">$${_AR(esperado)}</td>
      <td style="color:${diffColor};font-family:'DM Mono',monospace;font-weight:600">${diffTxt}<div style="font-size:10px;font-weight:400;font-family:inherit">${diffHumano}</div></td>
      <td><span class="pill ${pillCls}">${pillTxt}</span></td>
      <td onclick="event.stopPropagation()" style="text-align:right;white-space:nowrap">${acciones}</td>
    </tr>`;
  }).join('');

  bodyEl.innerHTML = `
    <details style="margin-bottom:14px;background:var(--bg-elev);border-radius:8px;padding:8px 12px">
      <summary style="cursor:pointer;color:var(--muted);font-size:12px;font-weight:600">❓ ¿Qué es una rendición?</summary>
      <div style="color:var(--muted);font-size:12px;line-height:1.6;margin-top:6px">
        Al cerrar cada jornada, el sistema calcula cuánto efectivo debería entregar el chofer
        (cobros en efectivo menos gastos pagados en efectivo) y el chofer declara cuánto entrega.
        <strong style="color:var(--red)">Rojo</strong> = faltó plata,
        <strong style="color:var(--amber)">ámbar</strong> = sobró,
        <strong style="color:#4ade80">verde</strong> = está OK (diferencia menor a $${_AR(PAYROLL_TOLERANCIA_RENDICION)}).
      </div>
    </details>
    <div style="margin-bottom:18px">
      <div style="color:var(--muted);font-size:11px;text-transform:uppercase;margin-bottom:2px;font-weight:600">Resumen por chofer (rango seleccionado)</div>
      <div style="color:var(--muted);font-size:11px;margin-bottom:8px">Los faltantes y sobrantes del rango se compensan; se descuenta solo si el faltante neto supera $${_AR(PAYROLL_TOLERANCIA_RENDICION)}.</div>
      <table class="cfg-rend-table">
        <thead><tr><th>Chofer</th><th style="text-align:right">Rendiciones</th><th style="text-align:right">¿Cierra la plata?</th><th style="text-align:right" data-ax-explica title="Los faltantes y sobrantes del rango se compensan; se descuenta solo si el faltante neto supera $${_AR(PAYROLL_TOLERANCIA_RENDICION)}">Descuento en sueldo</th></tr></thead>
        <tbody>${resumenRows}</tbody>
      </table>
    </div>
    ${(busq || status) ? `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
      <div style="color:var(--muted);font-size:11px;text-transform:uppercase;font-weight:600">Detalle por rendición${busq ? ` — ${_escHtml(busq)}` : ''}</div>
      <button class="cfg-rend-btn-mini" onclick="_filtrarRendicionesPorChofer('')">✕ Cerrar detalle</button>
    </div>
    <table class="cfg-rend-table">
      <thead>
        <tr><th>Fecha</th><th>Chofer</th><th>Entregó</th><th>Debería entregar</th><th>Diferencia</th><th>Estado</th><th></th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>` : `
    <div style="color:var(--muted);font-size:12px;padding:10px 12px;background:var(--bg-elev);border-radius:8px">
      👆 Hacé clic en un chofer del resumen (o usá el buscador/filtro) para ver el detalle de sus rendiciones.
    </div>`}`;
}

// ── Export PDF de rendición mensual ──
async function abrirModalExportRendicionMes() {
  const modal = document.getElementById('modal-export-rendicion-mes');
  if (!modal) { toast('Modal no encontrado', 'error'); return; }
  const chSel = document.getElementById('exprend-chofer');
  const mesSel = document.getElementById('exprend-mes');
  // Meses: últimos 12 en formato yyyymm
  const opts = [];
  const now = new Date();
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yyyymm = d.getFullYear() * 100 + (d.getMonth() + 1);
    const label = d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });
    opts.push(`<option value="${yyyymm}">${label.charAt(0).toUpperCase() + label.slice(1)}</option>`);
  }
  mesSel.innerHTML = opts.join('');
  // Escoger mes anterior por default (rendición del mes cerrado)
  if (mesSel.options.length > 1) mesSel.selectedIndex = 1;
  // Cargar lista fresca de choferes
  chSel.innerHTML = '<option value="">Cargando…</option>';
  openModal('modal-export-rendicion-mes');
  try {
    const choferes = await cargarPayrollSettingsFlota();
    if (Array.isArray(choferes) && choferes.length) {
      chSel.innerHTML = '<option value="">— seleccionar chofer —</option>' +
        choferes.map(c => `<option value="${c.user_id}">${_escHtml(c.full_name)}</option>`).join('');
    } else {
      chSel.innerHTML = '<option value="">Sin choferes</option>';
    }
  } catch (err) {
    console.error('abrirModalExportRendicionMes choferes:', err);
    chSel.innerHTML = '<option value="">Error al cargar</option>';
  }
}

async function _exportarRendicionMensualPDF() {
  const driverId = document.getElementById('exprend-chofer')?.value;
  const yyyymm   = parseInt(document.getElementById('exprend-mes')?.value, 10);
  if (!driverId) { toast('Elegí un chofer', 'error'); return; }
  if (!yyyymm)   { toast('Elegí un mes', 'error'); return; }
  const btn = document.getElementById('exprend-btn-generar');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Generando…'; }
  try {
    const data = await cargarRendicionMensualDetalle(driverId, yyyymm);
    if (!data) { toast('Sin datos', 'error'); return; }
    _abrirRendicionMensualPDF(data);
    closeModal('modal-export-rendicion-mes');
  } catch (err) {
    console.error('_exportarRendicionMensualPDF:', err);
    toast('Error al generar PDF', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '📄 Generar PDF'; }
  }
}

function _abrirRendicionMensualPDF({ chofer, servicios, gastos, totales, arqueo, periodo_yyyymm }) {
  const anio = Math.floor(periodo_yyyymm / 100);
  const mes  = periodo_yyyymm % 100;
  const mm   = String(mes).padStart(2, '0');
  const mesNombre = new Date(anio, mes - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  const rangoStr  = `01-${mm}-${anio} — ${String(new Date(anio, mes, 0).getDate()).padStart(2,'0')}-${mm}-${anio}`;
  const _p2 = (n) => String(n).padStart(2, '0');
  const ahora = new Date();
  const emitido = `${_p2(ahora.getDate())}/${_p2(ahora.getMonth()+1)}/${String(ahora.getFullYear()).slice(2)} ${_p2(ahora.getHours())}:${_p2(ahora.getMinutes())}`;
  const _dmy = (iso) => { const [y, m, d] = String(iso || '').slice(0, 10).split('-'); return y && m && d ? `${d}/${m}/${y.slice(2)}` : (iso || ''); };
  const _chip = {
    'Servicio': 'chip-servicio', 'Peaje': 'chip-peaje', 'Excedente': 'chip-excedente',
    'Otro': 'chip-otro', 'Combustible': 'chip-combustible', 'Gasto extra': 'chip-extra',
  };

  const filasServicios = (servicios || []).map(s => `<tr>
      <td>${_dmy(s.fecha)}</td>
      <td>${_escHtml(String(s.movil))}</td>
      <td>${_escHtml(String(s.nro_servicio))}</td>
      <td>${_escHtml(String(s.patente))}</td>
      <td><span class="chip ${_chip[s.concepto] || 'chip-otro'}">${_escHtml(s.concepto)}</span></td>
      <td class="right">$${_AR(s.importe)}</td>
    </tr>`).join('')
    || `<tr><td colspan="6" style="text-align:center;color:#888;padding:20px;font-weight:700;letter-spacing:1px">NO PRESENTA SERVICIOS EN EFECTIVO</td></tr>`;

  const filasGastos = (gastos || []).map(g => `<tr>
      <td>${_dmy(g.fecha)}</td>
      <td>${_escHtml(String(g.movil))}</td>
      <td><span class="chip ${_chip[g.tipo] || 'chip-otro'}">${_escHtml(g.tipo)}</span></td>
      <td>${_escHtml(g.obs)}</td>
      <td class="right">$${_AR(g.importe)}</td>
    </tr>`).join('')
    || `<tr><td colspan="5" style="text-align:center;color:#888;padding:20px;font-weight:700;letter-spacing:1px">NO PRESENTA GASTOS EN EFECTIVO</td></tr>`;

  const totalGastos = (totales.combustible || 0) + (totales.gastos_extra || 0);
  const diffArqueo  = arqueo?.diff || 0;
  const arqueoTxt = Math.abs(diffArqueo) < 0.01
    ? '<strong style="color:#067647">sin diferencia</strong>'
    : (diffArqueo < 0
        ? `<strong style="color:#b91c1c">faltante de $${_AR(Math.abs(diffArqueo))}</strong>`
        : `<strong style="color:#067647">sobrante de $${_AR(diffArqueo)}</strong>`);
  // Misma fórmula que la liquidación de sueldos: faltante neto + tolerancia
  const faltNetoPdf   = Math.max(0, -diffArqueo);
  const descuentoRecibo = faltNetoPdf >= PAYROLL_TOLERANCIA_RENDICION ? faltNetoPdf : 0;
  const descuentoTxt = descuentoRecibo > 0
    ? `<strong style="color:#b91c1c">$${_AR(descuentoRecibo)}</strong>`
    : `<strong style="color:#067647">$0</strong> (bajo tolerancia de $${_AR(PAYROLL_TOLERANCIA_RENDICION)})`;

  const html = `
    <html><head><title>Rendición mensual ${_escHtml(chofer.full_name)} — ${mesNombre}</title>
    <style>
      @page { size: A4; margin: 0; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1a1a1a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .page { min-height: 297mm; padding: 0 0 22mm 0; display: flex; flex-direction: column; }
      .band { background: #0f3460; color: #fff; padding: 18px 26px; display: flex; justify-content: space-between; align-items: center; border-bottom: 4px solid #d4a017; }
      .band .brand { font-size: 22px; font-weight: 800; letter-spacing: 1px; }
      .band .brand small { display: block; font-size: 10px; font-weight: 400; letter-spacing: 3px; opacity: 0.85; margin-top: 2px; }
      .band .doc { text-align: right; font-size: 11px; line-height: 1.5; }
      .band .doc .num { font-size: 15px; font-weight: 700; letter-spacing: 0.5px; }
      .content { flex: 1; padding: 20px 26px 0 26px; }
      .chofer-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 0; border: 1px solid #d6d6d6; border-radius: 6px; overflow: hidden; margin-bottom: 18px; }
      .chofer-grid .cell { padding: 10px 14px; border-right: 1px solid #eee; }
      .chofer-grid .cell:last-child { border-right: none; }
      .chofer-grid .lbl { font-size: 9px; letter-spacing: 1.5px; text-transform: uppercase; color: #888; font-weight: 600; margin-bottom: 2px; }
      .chofer-grid .val { font-size: 12.5px; color: #1a1a1a; font-weight: 500; }
      h2 { font-size: 11px; margin: 0 0 8px 0; padding: 7px 12px; background: #0f3460; color: #fff; text-transform: uppercase; letter-spacing: 2px; font-weight: 700; border-radius: 4px 4px 0 0; }
      table.detail { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 11px; border: 1px solid #e5e5e5; border-top: none; border-radius: 0 0 4px 4px; }
      table.detail th { background: #f5f5f5; padding: 8px 10px; text-align: left; font-weight: 700; font-size: 10px; letter-spacing: 0.5px; text-transform: uppercase; color: #555; border-bottom: 1px solid #ddd; }
      table.detail td { padding: 7px 10px; border-bottom: 1px solid #f0f0f0; vertical-align: middle; }
      table.detail tr:nth-child(even) td { background: #fafafa; }
      table.detail tr:last-child td { border-bottom: none; }
      .right { text-align: right; font-family: 'DM Mono', 'Courier New', monospace; white-space: nowrap; }
      .strong { font-weight: 700; }
      .neg { color: #b91c1c; }
      .chip { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 9px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; }
      .chip-peaje       { background: #e8f0fe; color: #1a56db; }
      .chip-excedente   { background: #fef3e2; color: #b45309; }
      .chip-otro        { background: #f3f4f6; color: #4b5563; }
      .chip-servicio    { background: #e7f7ee; color: #067647; }
      .chip-combustible { background: #fde8e8; color: #b91c1c; }
      .chip-extra       { background: #f3e8ff; color: #7e22ce; }
      table.detail tfoot td { background: #0f3460; color: #fff; font-weight: 800; font-size: 12px; padding: 12px 10px; letter-spacing: 0.4px; }
      table.detail tfoot .right { color: #fff; font-size: 13px; }
      .resumen { display: grid; grid-template-columns: 2fr 1fr; gap: 12px; margin: 8px 0 18px 0; }
      .resumen .box { padding: 12px 14px; border-radius: 6px; }
      .resumen .formula { background: #fafafa; border: 1px solid #e5e5e5; font-size: 11px; color: #555; line-height: 1.6; }
      .resumen .formula strong { color: #1a1a1a; }
      .resumen .neto { background: #0f3460; color: #fff; text-align: center; }
      .resumen .neto .lbl { font-size: 10px; letter-spacing: 2px; text-transform: uppercase; opacity: 0.85; }
      .resumen .neto .val { font-family: 'DM Mono', 'Courier New', monospace; font-size: 22px; font-weight: 800; margin-top: 4px; }
      .foot { padding: 0 26px; margin-top: auto; }
      .foot-inner { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; padding: 26px 0 12px 0; border-top: 1px solid #ddd; }
      .firma { text-align: center; padding-top: 30px; }
      .firma .line { border-top: 1px solid #333; margin-bottom: 6px; }
      .firma .rol { font-size: 10px; letter-spacing: 2px; text-transform: uppercase; color: #555; font-weight: 600; }
      .firma .name { font-size: 11px; color: #1a1a1a; margin-top: 3px; }
      .aviso { margin: 10px 26px 0 26px; padding: 8px 12px; font-size: 9px; color: #777; line-height: 1.5; text-align: justify; border-top: 1px dashed #ccc; padding-top: 10px; }
      .aviso strong { color: #555; }
    </style></head><body>
      <div class="page">
        <div class="band">
          <div class="brand">SIGMA REMOLQUES<small>SERVICIO DE AUXILIO 24 HS</small></div>
          <div class="doc">
            <div class="num">RENDICIÓN MENSUAL</div>
            <div>Emitido: ${emitido}</div>
          </div>
        </div>

        <div class="content">
          <div class="chofer-grid">
            <div class="cell">
              <div class="lbl">Chofer</div>
              <div class="val">${_escHtml(chofer.full_name)}${chofer.legajo ? ' · #' + _escHtml(chofer.legajo) : ''}</div>
            </div>
            <div class="cell">
              <div class="lbl">Período</div>
              <div class="val">${mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1)}</div>
            </div>
            <div class="cell">
              <div class="lbl">Rango</div>
              <div class="val">${rangoStr}</div>
            </div>
          </div>

          <h2>1 · Servicios con importe en efectivo</h2>
          <table class="detail">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Móvil</th>
                <th>N° Servicio</th>
                <th>Patente</th>
                <th>Concepto</th>
                <th style="text-align:right">Importe</th>
              </tr>
            </thead>
            <tbody>${filasServicios}</tbody>
            <tfoot>
              <tr>
                <td colspan="5">TOTAL EFECTIVO COBRADO</td>
                <td class="right">$${_AR(totales.efectivo)}</td>
              </tr>
            </tfoot>
          </table>

          <h2>2 · Gastos en efectivo</h2>
          <table class="detail">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Móvil</th>
                <th>Tipo de gasto</th>
                <th>Observaciones</th>
                <th style="text-align:right">Importe</th>
              </tr>
            </thead>
            <tbody>${filasGastos}</tbody>
            <tfoot>
              <tr>
                <td colspan="4">TOTAL GASTOS EN EFECTIVO</td>
                <td class="right">$${_AR(totalGastos)}</td>
              </tr>
            </tfoot>
          </table>

          <div class="resumen">
            <div class="box formula">
              <strong>Cálculo del neto a rendir:</strong><br>
              Efectivo cobrado en servicios ($${_AR(totales.efectivo)})<br>
              − Gastos en efectivo ($${_AR(totalGastos)})<br>
              <span style="display:block;margin-top:6px;padding-top:6px;border-top:1px dashed #ccc">
                <strong>Diferencia de arqueo del mes:</strong> declarado $${_AR(arqueo?.declarado || 0)} vs. esperado $${_AR(arqueo?.esperado || 0)} → ${arqueoTxt}<br>
                <strong>Descuento aplicable en recibo de sueldo:</strong> ${descuentoTxt}
              </span>
            </div>
            <div class="box neto">
              <div class="lbl">Neto a rendir</div>
              <div class="val">${totales.a_rendir < 0 ? '−$' : '$'}${_AR(Math.abs(totales.a_rendir))}</div>
              <div style="font-size:9px;letter-spacing:1px;text-transform:uppercase;opacity:0.8;margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.25)">Dif. arqueo: <strong>${diffArqueo < 0 ? '−' : ''}$${_AR(Math.abs(diffArqueo))}</strong></div>
            </div>
          </div>
        </div>

        <div class="foot">
          <div class="foot-inner">
            <div class="firma">
              <div class="line"></div>
              <div class="rol">Firma chofer</div>
              <div class="name">${_escHtml(chofer.full_name)}</div>
            </div>
            <div class="firma">
              <div class="line"></div>
              <div class="rol">Firma admin</div>
              <div class="name">Sigma Remolques</div>
            </div>
          </div>
          <div class="aviso">
            <strong>Aviso:</strong> Comprobante <strong>interno</strong> de rendición mensual generado automáticamente por el sistema a partir de remitos, cargas de combustible en efectivo y rendiciones diarias registradas por el chofer. Sirve como registro consolidado para el arqueo mensual entre empleador y empleado.
          </div>
        </div>
      </div>
    </body></html>`;
  const w = window.open('', '_blank');
  if (!w) { toast('Bloqueado por popup. Habilitá popups.', 'error'); return; }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
}

async function aprobarRendicion(rendId) {
  const rend = _rendicionesCache.find(r => r.rendicion_id === rendId);
  if (!rend) return;
  const diffAbs = Math.abs((Number(rend.efectivo_declarado)||0) + (Number(rend.gastos_extra)||0) - (Number(rend.efectivo_esperado)||0));
  if (diffAbs >= PAYROLL_TOLERANCIA_RENDICION) {
    if (!confirm(`Esta rendición tiene diferencia de $${_AR(diffAbs)}. ¿Aprobarla igualmente?`)) return;
  }
  const { error } = await actualizarAdminRendicion(rendId, { admin_status: 'aprobada' });
  if (error) { toast('Error al aprobar', 'error'); return; }
  rend.admin_status = 'aprobada';
  rend.admin_at = new Date().toISOString();
  toast('Rendición aprobada ✓', 'success');
  _renderRendicionesTabla();
}

function observarRendicion(rendId) {
  const rend = _rendicionesCache.find(r => r.rendicion_id === rendId);
  if (!rend) return;
  _rendicionObservarId = rendId;
  const modal = document.getElementById('modal-rendicion-observar');
  if (!modal) { toast('Modal no encontrado', 'error'); return; }
  document.getElementById('rend-obs-chofer').textContent = rend.chofer_nombre || '—';
  document.getElementById('rend-obs-fecha').textContent  = rend.fecha || '—';
  const diff = (rend.efectivo_declarado||0) - (rend.efectivo_esperado||0);
  const diffTxt = diff === 0 ? '$0' : (diff > 0 ? '+$' : '−$') + _AR(Math.abs(diff));
  document.getElementById('rend-obs-diff').textContent = diffTxt;
  document.getElementById('rend-obs-diff').style.color = Math.abs(diff) < 500 ? 'var(--muted)' : diff > 0 ? '#4ade80' : '#ef4444';
  document.getElementById('rend-obs-nota').value = '';
  openModal('modal-rendicion-observar');
}

let _rendicionObservarId = null;

async function confirmarObservarRendicion() {
  const nota = document.getElementById('rend-obs-nota')?.value?.trim();
  if (!nota) { toast('Escribí una nota para el chofer', 'error'); return; }
  const rendId = _rendicionObservarId;
  const { error } = await actualizarAdminRendicion(rendId, { admin_status: 'observada', admin_nota: nota });
  if (error) { toast('Error al guardar observación', 'error'); return; }
  const rend = _rendicionesCache.find(r => r.rendicion_id === rendId);
  if (rend) {
    rend.admin_status = 'observada';
    rend.admin_nota   = nota;
    rend.admin_at     = new Date().toISOString();
  }
  closeModal('modal-rendicion-observar');
  toast('Rendición marcada como observada', 'success');
  _renderRendicionesTabla();
}

function _filtrarRendicionesPorChofer(nombre) {
  const inp = document.getElementById('cfg-rend-buscar');
  if (!inp) return;
  // Toggle: si ya está filtrado por ese chofer, limpiar
  inp.value = inp.value === nombre ? '' : nombre;
  _renderRendicionesTabla();
}

async function verDetalleRendicion(rendId) {
  const rend = _rendicionesCache.find(r => r.rendicion_id === rendId);
  if (!rend) return;
  const modal = document.getElementById('modal-rendicion-detalle');
  if (!modal) { toast('Modal no encontrado', 'error'); return; }
  document.getElementById('rend-det-chofer').textContent = rend.chofer_nombre || '—';
  document.getElementById('rend-det-fecha').textContent  = rend.fecha || '—';
  document.getElementById('rend-det-declarado').textContent = '$' + _AR(rend.efectivo_declarado||0);
  document.getElementById('rend-det-esperado').textContent  = '$' + _AR(rend.efectivo_esperado||0);
  // Fórmula canónica: entregó + gastos declarados − debería entregar
  const diff = (Number(rend.efectivo_declarado)||0) + (Number(rend.gastos_extra)||0) - (Number(rend.efectivo_esperado)||0);
  const diffEl = document.getElementById('rend-det-diff');
  if (Math.abs(diff) < PAYROLL_TOLERANCIA_RENDICION) {
    diffEl.textContent = Math.abs(diff) < 0.01 ? 'OK' : `OK (${diff > 0 ? '+' : '−'}$${_AR(Math.abs(diff))})`;
    diffEl.style.color = '#4ade80';
  } else if (diff < 0) {
    diffEl.textContent = `faltan $${_AR(Math.abs(diff))}`;
    diffEl.style.color = 'var(--red)';
  } else {
    diffEl.textContent = `sobran $${_AR(diff)}`;
    diffEl.style.color = 'var(--amber)';
  }
  const notaChoferEl = document.getElementById('rend-det-nota-chofer');
  if (notaChoferEl) notaChoferEl.textContent = rend.notas || rend.motivo_extra || '—';
  const notaAdminEl = document.getElementById('rend-det-nota-admin-wrap');
  if (notaAdminEl) {
    if (rend.admin_nota) {
      notaAdminEl.style.display = '';
      document.getElementById('rend-det-nota-admin').textContent = rend.admin_nota;
    } else {
      notaAdminEl.style.display = 'none';
    }
  }
  const bodyEl = document.getElementById('rend-det-remitos');
  bodyEl.innerHTML = '<div style="color:var(--muted);font-size:12px;text-align:center;padding:12px">Cargando detalle...</div>';
  openModal('modal-rendicion-detalle');

  try {
    const { remitos, fuel } = await cargarDetalleRendicion(rend.log_id);
    const remsEfectivo = remitos.filter(r => r.pago_1_metodo==='efectivo' || r.pago_2_metodo==='efectivo');
    const fuelEfectivo = fuel.filter(f => f.payment_method === 'efectivo');
    let html = '';
    if (remsEfectivo.length === 0 && fuelEfectivo.length === 0) {
      html = '<div style="color:var(--muted);font-size:12px;text-align:center;padding:12px">Sin remitos/gastos efectivo asociados</div>';
    } else {
      if (remsEfectivo.length > 0) {
        html += '<div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin:8px 0 4px">Remitos cobrados en efectivo</div>';
        remsEfectivo.forEach(r => {
          const monto = (r.pago_1_metodo==='efectivo' ? (r.pago_1_monto||0) : 0) + (r.pago_2_metodo==='efectivo' ? (r.pago_2_monto||0) : 0);
          html += _mrow(`#${r.nro_remito||'—'} · ${_escHtml(r.origen||'')} → ${_escHtml(r.destino||'')}`, '+$' + _AR(monto));
        });
      }
      if (fuelEfectivo.length > 0) {
        html += '<div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin:12px 0 4px">Combustible en efectivo</div>';
        fuelEfectivo.forEach(f => {
          html += _mrow(`${_escHtml(f.gas_station||'estación')} · ${_L(f.liters)} L`, '−$' + _AR(f.total_cost||0));
        });
      }
      if (rend.gastos_extra > 0) {
        html += '<div style="font-size:10px;color:var(--muted);text-transform:uppercase;margin:12px 0 4px">Otros gastos</div>';
        html += _mrow(_escHtml(rend.motivo_extra||'Sin motivo'), '−$' + _AR(rend.gastos_extra));
      }
    }
    bodyEl.innerHTML = html;
  } catch (err) {
    console.error('verDetalleRendicion:', err);
    bodyEl.innerHTML = '<div style="color:var(--red);font-size:12px;text-align:center;padding:12px">Error al cargar detalle</div>';
  }
}

// ── MANTENIMIENTO FLOTA (admin/supervisor) ────────────────
let _mantCache = [];

async function cargarMantenimientoTab() {
  const body = document.getElementById('cfg-mant-body');
  const stats = document.getElementById('cfg-mant-stats');
  if (!body) return;
  // Mantenimiento v2: acá se editan las listas; los vencimientos se ven en la pantalla Mantenimiento.
  if (window.AuxMantenimiento?.renderConfig) {
    const filtros = document.querySelector('#tab-mantenimiento .cfg-rend-filtros');
    if (filtros) filtros.style.display = 'none';
    if (stats) stats.innerHTML = window.AuxMantenimiento.ver
      ? '<p style="margin:0;color:var(--ax-text-3);font-size:13px">Los planes de service y estas listas están juntos en <button type="button" class="ax-btn ax-btn-sm" onclick="window.AuxMantenimiento.ver(\'planes\')">Mantenimiento › Planes y talleres</button></p>'
      : '';
    return window.AuxMantenimiento.renderConfig(body);
  }
  body.innerHTML = '<div style="color:var(--muted);font-size:12px;text-align:center;padding:16px">Cargando…</div>';
  if (stats) stats.innerHTML = '';
  try {
    _mantCache = await cargarMantenimientoFlota();
    _renderMantenimientoTab();
  } catch (err) {
    console.error('mant tab:', err);
    body.innerHTML = '<div style="color:var(--red);font-size:12px;text-align:center;padding:16px">Error al cargar mantenimiento</div>';
  }
}

function _renderMantenimientoTab() {
  const body  = document.getElementById('cfg-mant-body');
  const stats = document.getElementById('cfg-mant-stats');
  const filt  = document.getElementById('cfg-mant-filtro')?.value || 'todos';
  const busq  = (document.getElementById('cfg-mant-buscar')?.value || '').trim().toLowerCase();
  if (!body) return;

  const vencidas = _mantCache.filter(x => x.estado === 'vencido').length;
  const proximas = _mantCache.filter(x => x.estado === 'proximo').length;
  if (stats) {
    stats.innerHTML = `
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">Vencidos</div><div class="cfg-rend-stat-val" style="color:#ef4444">${vencidas}</div></div>
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">Próximos</div><div class="cfg-rend-stat-val" style="color:var(--amber)">${proximas}</div></div>
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">Total</div><div class="cfg-rend-stat-val">${_mantCache.length}</div></div>`;
  }

  let list = _mantCache.slice();
  if (filt !== 'todos') list = list.filter(x => x.estado === filt);
  if (busq) list = list.filter(x => (x.plate || '').toLowerCase().includes(busq) || (x.plan_name || '').toLowerCase().includes(busq));

  if (!list.length) {
    body.innerHTML = '<div class="cfg-rend-empty">Sin services pendientes</div>';
    return;
  }

  body.innerHTML = `<table class="cfg-rend-table">
    <thead><tr><th>Unidad</th><th>Plan</th><th>Actual</th><th>Restante</th><th>Estado</th><th></th></tr></thead>
    <tbody>${list.map(x => {
      const cls = x.estado === 'vencido' ? 'err' : 'warn';
      const porHoras = x.manda === 'horas';
      const rest = porHoras ? x.horas_restantes : x.km_restantes;
      const unidad = porHoras ? ' h' : ' km';
      const restTxt = rest == null ? '—' : (rest < 0 ? '−' + Math.abs(rest).toLocaleString('es-AR') : rest.toLocaleString('es-AR')) + unidad;
      const restColor = rest == null ? 'var(--muted)' : rest < 0 ? '#ef4444' : x.estado === 'proximo' ? 'var(--amber)' : 'var(--text)';
      const actual = porHoras
        ? (x.current_hours != null ? x.current_hours.toLocaleString('es-AR') + ' h' : '—')
        : (x.current_km != null ? x.current_km.toLocaleString('es-AR') + ' km' : '—');
      return `<tr>
        <td>${_escHtml(x.plate)}${x.numero_interno ? ' <span style="color:var(--muted)">· ' + _escHtml(String(x.numero_interno)) + '</span>' : ''}</td>
        <td>${_escHtml(x.plan_name)}</td>
        <td style="font-family:'DM Mono'">${actual}</td>
        <td style="font-family:'DM Mono';color:${restColor}">${restTxt}</td>
        <td><span class="pill ${cls}">${x.estado === 'vencido' ? 'Vencido' : 'Próximo'}</span></td>
        <td><button class="cfg-rend-btn-mini" onclick="verTimelineCamion('${x.truck_id}')">Ver camión</button></td>
      </tr>`;
    }).join('')}</tbody></table>`;
}

// ── TIMELINE CAMIÓN (admin/supervisor) ────────────────────
let _tlTruckId = null;

async function verTimelineCamion(truckId) {
  _tlTruckId = truckId;
  const modal = document.getElementById('modal-camion-timeline');
  if (!modal) { toast('Modal no encontrado', 'error'); return; }
  document.getElementById('cam-tl-unidad').textContent = '⏳';
  document.getElementById('cam-tl-km').textContent = '—';
  document.getElementById('cam-tl-stats').innerHTML = '';
  document.getElementById('cam-tl-body').innerHTML = '<div style="color:var(--muted);font-size:12px;text-align:center;padding:16px">Cargando timeline…</div>';
  openModal('modal-camion-timeline');
  _reloadTimelineCamion();
}

async function _reloadTimelineCamion() {
  if (!_tlTruckId) return;
  const rango = document.getElementById('cam-tl-rango')?.value || '90';
  let desde = null;
  if (rango !== 'all') {
    const d = new Date();
    d.setDate(d.getDate() - Number(rango));
    desde = d.toISOString().slice(0, 10);
  }
  try {
    const { truck, eventos, stats } = await cargarTimelineCamion(_tlTruckId, { desde });
    if (!truck) {
      document.getElementById('cam-tl-body').innerHTML = '<div style="color:var(--red);font-size:12px;text-align:center;padding:16px">Camión no encontrado</div>';
      return;
    }
    document.getElementById('cam-tl-header').textContent = `Timeline · ${truck.plate}`;
    document.getElementById('cam-tl-unidad').textContent = `${truck.plate}${truck.numero_interno ? ' · Int ' + truck.numero_interno : ''}`;
    document.getElementById('cam-tl-km').textContent = (truck.current_km || 0).toLocaleString('es-AR') + ' km';

    document.getElementById('cam-tl-stats').innerHTML = `
      <div style="background:var(--bg);border:1px solid var(--border2);border-radius:8px;padding:6px 8px;text-align:center">
        <div style="font-size:9px;color:var(--muted);text-transform:uppercase">Jornadas</div>
        <div style="font-weight:800;color:var(--text);font-family:'DM Mono';font-size:13px">${stats.jornadas}</div>
      </div>
      <div style="background:var(--bg);border:1px solid var(--border2);border-radius:8px;padding:6px 8px;text-align:center">
        <div style="font-size:9px;color:var(--muted);text-transform:uppercase">Combustible</div>
        <div style="font-weight:800;color:var(--text);font-family:'DM Mono';font-size:13px">${stats.litros.toFixed(0)} L</div>
        <div style="font-size:10px;color:var(--muted);font-family:'DM Mono'">$${Math.round(stats.gastoFuel).toLocaleString('es-AR')}</div>
      </div>
      <div style="background:var(--bg);border:1px solid var(--border2);border-radius:8px;padding:6px 8px;text-align:center">
        <div style="font-size:9px;color:var(--muted);text-transform:uppercase">Services</div>
        <div style="font-weight:800;color:var(--text);font-family:'DM Mono';font-size:13px">${stats.services}</div>
        <div style="font-size:10px;color:var(--muted);font-family:'DM Mono'">$${Math.round(stats.gastoServ).toLocaleString('es-AR')}</div>
      </div>`;

    const body = document.getElementById('cam-tl-body');
    if (!eventos.length) {
      body.innerHTML = '<div style="color:var(--muted);font-size:12px;text-align:center;padding:16px">Sin eventos en el rango</div>';
      return;
    }
    const iconoTipo = { jornada: '🕒', combustible: '⛽', service: '🔧' };
    body.innerHTML = eventos.map(e => `
      <div style="display:flex;gap:10px;padding:10px 8px;border-bottom:1px solid var(--border2)">
        <div style="font-size:18px;line-height:1">${iconoTipo[e.tipo] || '•'}</div>
        <div style="flex:1;min-width:0">
          <div style="display:flex;justify-content:space-between;gap:8px">
            <div style="font-weight:700;color:var(--text);font-size:12px">${_escHtml(e.titulo)}</div>
            <div style="font-size:11px;color:var(--muted);font-family:'DM Mono'">${e.fecha || ''}</div>
          </div>
          <div style="color:var(--muted);font-size:11px;margin-top:2px">${_escHtml(e.detalle)}</div>
          ${e.valor ? `<div style="font-family:'DM Mono';font-size:12px;font-weight:700;margin-top:2px;color:${e.valorColor || 'var(--text)'}">${e.valor}</div>` : ''}
        </div>
      </div>`).join('');
  } catch (err) {
    console.error('timelineCamion:', err);
    document.getElementById('cam-tl-body').innerHTML = '<div style="color:var(--red);font-size:12px;text-align:center;padding:16px">Error al cargar timeline</div>';
  }
}

// ── 3. ACTUALIZACIÓN: APERTURA PARA "NUEVO" ───────────────
function openNuevoVehiculoModal() {
  vehiculoEditandoId = null;

  ['nv-patente', 'nv-marca', 'nv-modelo', 'nv-km', 'nv-anio', 'nv-interno', 'nv-horas'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const regHorasNv = document.getElementById('nv-registra-horas'); if (regHorasNv) regHorasNv.checked = false;
  const warnEl = document.getElementById('warn-patente-nv');
  if (warnEl) { warnEl.textContent = ''; warnEl.className = 'rem-warn-patente'; }
  _nvPrepararModal({
    titulo: 'Nuevo camión', sub: 'Cargá los datos del móvil para sumarlo a la flota.', boton: 'Registrar camión',
    km: 'Kilometraje inicial *', horas: 'Horas de motor iniciales', ayudaKm: false, tipo: 'grua'
  });
  openModal('modal-nuevo-vehiculo');
}

// Tipo de equipo: tarjetas que escriben en el input oculto #nv-tipo.
function _nvElegirTipo(tipo) {
  tipo = (window.AuxTiposMovil && AuxTiposMovil.code(tipo)) || tipo;
  const cont = document.getElementById('nv-tipos');
  if (cont && !cont.children.length && window.AuxTiposMovil) cont.innerHTML = AuxTiposMovil.tarjetas('_nvElegirTipo');
  const inp = document.getElementById('nv-tipo');
  if (inp) inp.value = tipo;
  document.querySelectorAll('#modal-nuevo-vehiculo [data-nv-tipo]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.nvTipo === tipo)));
}

function _nvPrepararModal({ titulo, sub, boton, km, horas, ayudaKm, tipo }) {
  const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  set('nv-title', titulo); set('nv-subtitle', sub); set('btn-guardar-vehiculo', boton);
  set('nv-km-label', km); set('nv-horas-label', horas);
  const ayuda = document.getElementById('nv-km-help'); if (ayuda) ayuda.hidden = !ayudaKm;
  const errEl = document.getElementById('nv-modal-error'); if (errEl) errEl.style.display = 'none';
  _nvElegirTipo(tipo || 'grua');
  const modal = document.getElementById('modal-nuevo-vehiculo');
  if (modal) { document.body.appendChild(modal); modal.style.zIndex = '10000000'; }
}

// ── 4. ACTUALIZACIÓN: GUARDADO INTELIGENTE ────────────────
async function guardarNuevoVehiculo() {
  const tipo = document.getElementById('nv-tipo').value; 
  const patente = document.getElementById('nv-patente').value.trim().toUpperCase();
  const marca = document.getElementById('nv-marca').value.trim();
  const modelo = document.getElementById('nv-modelo').value.trim();
  const km = parseInt(document.getElementById('nv-km').value);
  const horas = parseInt(document.getElementById('nv-horas').value) || 0;
  const registraHoras = !!document.getElementById('nv-registra-horas')?.checked;
  const anio = parseInt(document.getElementById('nv-anio').value) || null;
  const interno = document.getElementById('nv-interno').value.trim();

  const btn = document.getElementById('btn-guardar-vehiculo');

  if (!patente)      { showModalError('nv-modal-error', 'Completá la patente del camión'); return; }
  if (patente.replace(/\s/g,'').length < 6) { showModalError('nv-modal-error', 'La patente parece incompleta: tiene que tener al menos 6 caracteres'); return; }
  if (isNaN(km) || document.getElementById('nv-km').value === '') { showModalError('nv-modal-error', 'Completá el kilometraje'); return; }

  if (btn) { btn.textContent = 'Guardando...'; btn.style.pointerEvents = 'none'; }

  const payload = {
    plate: patente, brand: marca, model: modelo,
    year: anio, numero_interno: interno, current_km: km,
    current_hours: horas, tipo_equipo: tipo, registra_horas: registraHoras
  };

  let error_res;

  // LÓGICA BIFURCADA: ¿Insertamos o Actualizamos?
  if (vehiculoEditandoId) {
    // MODO EDICIÓN
    const { error } = await _db.rpc('admin_update_truck_v2', {
      p_truck_id: vehiculoEditandoId,
      p_payload: payload,
    });
    error_res = error;
  } else {
    // MODO CREACIÓN (Le agregamos status activo por defecto)
    payload.status = 'active';
    const { error } = await _db.from('trucks').insert(payload);
    error_res = error;
  }

  if (btn) { btn.textContent = vehiculoEditandoId ? 'Guardar cambios' : 'Registrar camión'; btn.style.pointerEvents = 'auto'; }

  if (error_res) {
    if (error_res.code === '23505') toast('Ya hay un camión con esa patente o ese N° interno.', 'error');
    else toast(`Error: ${error_res.message}`, 'error');
  } else {
    toast(vehiculoEditandoId ? 'Camión actualizado' : 'Camión registrado en la flota', 'success');
    closeModal('modal-nuevo-vehiculo');
    cargarTablaAdminFlota(); 
  }
}

// LECTURA DE VEHICULOS PARA EL SELECTOR DE JORNADA 

/**
 * Obtiene los vehículos de Supabase y los dibuja en la pestaña de Flota
 */
/**
 * Obtiene los vehículos de Supabase y los dibuja en la pestaña de Flota (UI Dark/Native)
 */
async function cargarTablaAdminFlota() {
    const contenedor = document.getElementById('lista-admin-vehiculos');
    if (!contenedor) return;
    contenedor.innerHTML = '⏳ Descargando flota desde la nube...';

    const { data: vehiculos, error } = await _db.from('trucks').select('*').order('numero_interno', { ascending: true });

    if (error) { contenedor.innerHTML = `<div style="color: var(--red);">Error al cargar: ${error.message}</div>`; return; }
    if (!vehiculos || vehiculos.length === 0) { contenedor.innerHTML = `<div style="padding: 30px; text-align: center;">No hay vehículos registrados.</div>`; return; }

    const tipoBadgeClass = (t) => (window.AuxTiposMovil ? AuxTiposMovil.badge(t) : 'cfg-badge-tipo');
    const tipoLabel = (t) => (window.AuxTiposMovil ? AuxTiposMovil.label(t) : (t || 'Vehiculo'));
    window._flotaCache = vehiculos;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const activos = vehiculos.filter(v => v.status === 'active').length;
    const filas = vehiculos.slice().sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1)).map(v => {
      const on = v.status === 'active';
      const medidor = (v.current_km != null ? `${Number(v.current_km).toLocaleString('es-AR')} km` : '')
        + (v.registra_horas && v.current_hours != null ? `<small>${Number(v.current_hours).toLocaleString('es-AR')} h de motor</small>` : '');
      return `<tr class="${on ? '' : 'is-off'}">
        <td data-label="Móvil"><b class="flt-movil">${esc(v.numero_interno || '—')}</b><small class="flt-plate">${esc(v.plate)}</small></td>
        <td data-label="Equipo"><span class="cfg-badge ${tipoBadgeClass(v.tipo_equipo)}">${esc(tipoLabel(v.tipo_equipo))}</span></td>
        <td data-label="Vehículo">${esc([v.brand, v.model].filter(Boolean).join(' ') || '—')}${v.year ? `<small>${v.year}</small>` : ''}</td>
        <td data-label="Medidores" class="flt-num">${medidor || '—'}</td>
        <td data-label="Estado"><span class="flt-state ${on ? 'on' : 'off'}">${on ? 'Operativo' : 'Dado de baja'}</span></td>
        <td data-label=""><div class="flt-actions">
          <button type="button" class="cfg-btn-a ghost" onclick="abrirEditarVehiculo('${v.truck_id}')">Editar</button>
          <button type="button" class="cfg-btn-a ${on ? 'danger' : 'go'}" onclick="toggleEstadoVehiculo('${v.truck_id}','${esc(v.status)}')">${on ? 'Dar de baja' : 'Reactivar'}</button>
        </div></td>
      </tr>`;
    }).join('');
    contenedor.innerHTML = `<div class="flt-summary"><span><b>${activos}</b> operativos</span>${vehiculos.length - activos ? `<span><b>${vehiculos.length - activos}</b> dados de baja</span>` : ''}</div>
      <div class="ax-table-wrap"><table class="ax-table ax-table-stack flt-table">
        <thead><tr><th>Móvil</th><th>Equipo</th><th>Vehículo</th><th>Medidores</th><th>Estado</th><th aria-label="Acciones"></th></tr></thead>
        <tbody>${filas}</tbody></table></div>`;
}

// Variable global para saber si estamos editando o creando
let vehiculoEditandoId = null;
let usuarioEditandoId = null;
let planEditandoId = null;

// ── 1. DAR DE BAJA / REACTIVAR (con modal) ─────────────────
let _bajaVehiculo = null;
async function toggleEstadoVehiculo(truckId, estadoActual) {
  const v = (window._flotaCache || []).find(x => String(x.truck_id) === String(truckId)) || { truck_id: truckId, status: estadoActual };
  const baja = estadoActual === 'active';
  const nombre = [v.numero_interno ? `Interno ${v.numero_interno}` : null, v.plate].filter(Boolean).join(' · ');
  const body = document.getElementById('nvb-body');
  const btn = document.getElementById('nvb-confirm');
  document.getElementById('nvb-title').textContent = baja ? 'Dar de baja el camión' : 'Reactivar el camión';
  document.getElementById('nvb-subtitle').textContent = nombre;
  btn.textContent = baja ? 'Dar de baja' : 'Reactivar';
  btn.className = baja ? 'btn btn-danger' : 'btn btn-primary';
  btn.disabled = true;
  body.innerHTML = '<p class="nvb-loading">Revisando el camión…</p>';
  _bajaVehiculo = { truckId, nuevoEstado: baja ? 'inactive' : 'active' };
  const modal = document.getElementById('modal-baja-vehiculo');
  if (modal) { document.body.appendChild(modal); modal.style.zIndex = '10000000'; }
  openModal('modal-baja-vehiculo');

  if (!baja) {
    body.innerHTML = `<ul class="nvb-list">
      <li><b>Vuelve a estar disponible</b><span>Los choferes lo pueden elegir al iniciar la jornada y aparece en la grilla.</span></li>
      <li><b>Conserva todo</b><span>Historial, documentación y planes de service quedan como estaban.</span></li></ul>`;
    btn.disabled = false;
    return;
  }

  const hoy = typeof _gHoyIso === 'function' ? _gHoyIso() : new Date().toISOString().slice(0, 10);
  const [rLog, rGrilla] = await Promise.all([
    _db.from('daily_logs').select('log_id, users:users!driver_id(full_name)').eq('truck_id', truckId).eq('status', 'open').maybeSingle(),
    _db.from('asignaciones_grilla').select('asignacion_id', { count: 'exact', head: true }).eq('truck_id', truckId).gte('fecha', hoy),
  ]);
  if (!_bajaVehiculo || _bajaVehiculo.truckId !== truckId) return;
  if (rLog?.data) {
    const chofer = rLog.data.users?.full_name;
    body.innerHTML = `<div class="nvb-alert"><b>Tiene una jornada abierta</b><span>${chofer ? `${chofer} está trabajando con este camión. ` : ''}Cerrá la jornada antes de darlo de baja.</span></div>`;
    btn.disabled = true;
    return;
  }
  const turnos = Number(rGrilla?.count) || 0;
  body.innerHTML = `<ul class="nvb-list">
      <li><b>Deja de estar disponible</b><span>No aparece para iniciar jornadas ni en la grilla.</span></li>
      <li><b>No se borra nada</b><span>Historial, documentación y planes de service se conservan.</span></li>
      <li><b>Se puede deshacer</b><span>Lo reactivás cuando quieras desde esta misma lista.</span></li></ul>
    ${turnos ? `<div class="nvb-alert warn"><b>Tiene ${turnos} ${turnos === 1 ? 'turno asignado' : 'turnos asignados'} en la grilla desde hoy</b><span>Reasignalos a otro móvil para que no queden choferes sin camión.</span></div>` : ''}`;
  btn.disabled = false;
}

async function confirmarEstadoVehiculo() {
  if (!_bajaVehiculo) return;
  const { truckId, nuevoEstado } = _bajaVehiculo;
  const btn = document.getElementById('nvb-confirm');
  btn.disabled = true;
  const { error } = await _db.from('trucks').update({ status: nuevoEstado }).eq('truck_id', truckId);
  btn.disabled = false;
  if (error) { toast(`Error: ${error.message}`, 'error'); return; }
  _bajaVehiculo = null;
  closeModal('modal-baja-vehiculo');
  toast(nuevoEstado === 'active' ? 'Camión reactivado' : 'Camión dado de baja', 'success');
  cargarTablaAdminFlota();
}

// ── 2. FUNCIÓN ABRIR EDICIÓN ─────────────────────────────
async function abrirEditarVehiculo(truckId) {
    vehiculoEditandoId = truckId; // Le avisamos al sistema que entramos en modo edición
    
    // 1. Buscamos los datos actuales de ese camión en la BD
    const { data, error } = await _db.from('trucks').select('*').eq('truck_id', truckId).single();
    
    if (error || !data) { toast('No se pudo cargar la información', 'error'); return; }

    // 2. Rellenamos tu formulario HTML con los datos que trajimos
    document.getElementById('nv-patente').value = data.plate || '';
    document.getElementById('nv-marca').value = data.brand || '';
    document.getElementById('nv-modelo').value = data.model || '';
    document.getElementById('nv-anio').value = data.year || '';
    document.getElementById('nv-interno').value = data.numero_interno || '';
    document.getElementById('nv-km').value = data.current_km || '';
    document.getElementById('nv-horas').value = data.current_hours || '';
    const regHoras = document.getElementById('nv-registra-horas'); if (regHoras) regHoras.checked = !!data.registra_horas;
    const warnEl = document.getElementById('warn-patente-nv');
    if (warnEl) { warnEl.textContent = ''; warnEl.className = 'rem-warn-patente'; }
    _nvPrepararModal({
      titulo: 'Editar camión', sub: [data.numero_interno ? `Interno ${data.numero_interno}` : null, data.plate].filter(Boolean).join(' · '),
      boton: 'Guardar cambios', km: 'Kilometraje actual *', horas: 'Horas de motor actuales', ayudaKm: true, tipo: data.tipo_equipo
    });
    openModal('modal-nuevo-vehiculo');
}


// ── GESTIÓN DE PERSONAL ───────────────────────

// ── 2. APERTURA DE ALTA PERSONAL ───────────────────────
// Prefijo del legajo según el rol; el número sigue al último usado con ese prefijo.
const _LEGAJO_PREFIJO = { chofer: 'CHO', operador: 'OPE', supervision: 'SUP', administracion: 'ADM' };
async function _siguienteLegajo(rol) {
  const pref = _LEGAJO_PREFIJO[rol] || 'USR';
  const { data, error } = await _db.from('users').select('legajo');
  if (error) throw error;
  const re = new RegExp('^' + pref + '[-.]?(\\d+)$', 'i');
  const max = (data || []).reduce((m, r) => { const k = re.exec(String(r.legajo || '').trim()); return k ? Math.max(m, Number(k[1])) : m; }, 0);
  return `${pref}-${String(max + 1).padStart(3, '0')}`;
}

function _elegirRolUsuario(rol) {
  const inp = document.getElementById('nu-rol');
  if (inp) inp.value = rol;
  document.querySelectorAll('#modal-nuevo-usuario [data-rol]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.rol === rol)));
}

function _prepararModalUsuario(titulo, boton, info) {
  const modal = document.getElementById('modal-nuevo-usuario');
  if (modal) { document.body.appendChild(modal); modal.style.zIndex = '10000000'; }
  const t = document.querySelector('#modal-nuevo-usuario .modal-head-title'); if (t) t.textContent = titulo;
  const btn = document.getElementById('btn-guardar-usuario'); if (btn) btn.textContent = boton;
  const i = document.getElementById('nu-legajo-info'); if (i) i.textContent = info;
  const err = document.getElementById('nu-modal-error'); if (err) err.style.display = 'none';
  // El email se puede cambiar también al editar (lo actualiza el backend administrativo).
  const emailEl = document.getElementById('nu-email'); if (emailEl) emailEl.disabled = false;
}

function openNuevoUsuarioModal() {
  usuarioEditandoId = null;
  ['nu-nombre', 'nu-email', 'nu-telefono', 'nu-dni'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  _elegirRolUsuario('chofer');
  const hint = document.getElementById('nu-invite-hint'); if (hint) hint.hidden = false;
  _prepararModalUsuario('Alta de personal', 'Crear usuario', 'El legajo se asigna automáticamente al crear.');
  openModal('modal-nuevo-usuario');
}

// ── 3. FUNCIÓN ABRIR EDICIÓN PERSONAL ───────────────────────
function abrirEditarUsuario(userId) {
  const u = (window._usuariosCache || []).find(x => String(x.user_id) === String(userId));
  if (!u) { toast('No se encontró el usuario', 'error'); return; }
  usuarioEditandoId = userId;
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
  set('nu-nombre', u.full_name);
  set('nu-telefono', u.phone);
  set('nu-dni', u.dni);
  set('nu-email', u.email);
  _elegirRolUsuario(u.roles?.name || u.role || 'chofer');
  const hint = document.getElementById('nu-invite-hint'); if (hint) hint.hidden = true;
  _prepararModalUsuario('Editar personal', 'Guardar cambios', u.legajo ? `Legajo ${u.legajo}` : 'Sin legajo');
  openModal('modal-nuevo-usuario');
}

// ── 4. FUNCIÓN SUSPENDER / ACTIVAR PERSONAL ──────────────────
async function toggleEstadoUsuario(userId, isActive) {
  if (isActive) {
    if (!confirm('¿Dar de baja a este usuario?')) return;
    const { data } = await _db
      .from('daily_logs')
      .select('log_id')
      .eq('driver_id', userId)
      .eq('status', 'open')
      .maybeSingle();
    if (data) {
      alert('Este chofer tiene una jornada abierta. Cerrá la jornada antes de darlo de baja.');
      return;
    }
  }
  const { error } = await _db.from('users').update({ is_active: !isActive }).eq('user_id', userId);
  if (error) { console.error('[toggleEstadoUsuario] Supabase error:', error); toast(`Error: ${error.message}`, 'error'); return; }
  toast(!isActive ? 'Personal reactivado' : 'Personal dado de baja', 'success');
  cargarTablaAdminUsuarios();
}

async function guardarNuevoUsuario() {
  const nombre  = document.getElementById('nu-nombre').value.trim();
  const email   = document.getElementById('nu-email').value.trim();
  const tel     = document.getElementById('nu-telefono').value.trim();
  const dni     = document.getElementById('nu-dni').value.trim();
  const rol     = document.getElementById('nu-rol').value;

  if (!nombre)  { showModalError('nu-modal-error', 'Para guardar completá Nombre Completo'); return; }
  if (!email)   { showModalError('nu-modal-error', 'Para guardar completá Email'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showModalError('nu-modal-error', 'El email no tiene formato válido — revisá que tenga @ y dominio'); return; }
  if (!dni)     { showModalError('nu-modal-error', 'Para guardar completá DNI'); return; }
  if (!/^\d{7,8}$/.test(dni)) { showModalError('nu-modal-error', 'El DNI debe tener 7 u 8 números'); return; }
  const telDigitos = tel.replace(/\D/g, '');
  if (tel && (telDigitos.length < 8 || telDigitos.length > 15)) { showModalError('nu-modal-error', 'El teléfono debe tener entre 8 y 15 números'); return; }

  const btn = document.getElementById('btn-guardar-usuario');
  if (btn) { btn.textContent = 'Guardando...'; btn.style.pointerEvents = 'none'; }

  if (usuarioEditandoId) {
    // La licencia no se edita acá (la carga el chofer en Documentos): se conserva la que tenga.
    const actual      = (window._usuariosCache || []).find(x => String(x.user_id) === String(usuarioEditandoId)) || {};
    const licencia    = actual.license_number || null;
    const vencimiento = actual.license_expiry ? String(actual.license_expiry).substring(0, 10) : null;
    let resp, data;
    try {
      resp = await fetch(`${ENV.ADMIN_API_BASE_URL}/api/update-user`, {
        method: 'POST',
        headers: await apiAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ user_id: usuarioEditandoId, full_name: nombre, email, role_name: rol, phone: tel || null, dni: dni || null, license_number: licencia, license_expiry: vencimiento })
      });
      data = await resp.json().catch(() => ({ error: 'El servicio de usuarios devolvió una respuesta inválida.' }));
    } catch (e) { data = { error: e.message?.includes('Sesión expirada') ? e.message : 'No se pudo conectar con el servicio de usuarios.' }; }
    if (btn) { btn.textContent = 'Guardar cambios'; btn.style.pointerEvents = 'auto'; }
    if (!resp?.ok || data?.error) { showModalError('nu-modal-error', data?.error || 'No se pudo actualizar el usuario'); return; }
    usuarioEditandoId = null;
    toast('Usuario actualizado', 'success');
    closeModal('modal-nuevo-usuario');
    cargarTablaAdminUsuarios();
    return;
  }

  // El email ya pertenece a otro usuario (también si está suspendido): se avisa quién es antes de invitar.
  const mismoEmail = (globalThis._usuariosCache || []).find(x => String(x.email || '').trim().toLowerCase() === email.toLowerCase());
  if (mismoEmail) {
    if (btn) { btn.textContent = 'Crear usuario'; btn.style.pointerEvents = 'auto'; }
    const quien = mismoEmail.full_name || 'otro usuario';
    showModalError('nu-modal-error', mismoEmail.is_active === false
      ? `Ese email ya es de ${quien}, que está suspendido. Si es la misma persona, reactivalo desde la lista; si no, usá otro email.`
      : `Ese email ya es de ${quien}. Usá otro email o editá ese usuario.`);
    return;
  }

  let resp, data, legajo;
  try {
    legajo = await _siguienteLegajo(rol);
  } catch (e) {
    if (btn) { btn.textContent = 'Crear usuario'; btn.style.pointerEvents = 'auto'; }
    showModalError('nu-modal-error', 'No se pudo asignar el legajo. Probá de nuevo.'); return;
  }
  try {
    resp = await fetch(`${ENV.ADMIN_API_BASE_URL}/api/create-user`, {
      method: 'POST',
      headers: await apiAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ full_name: nombre, email, legajo, role_name: rol, phone: tel || null, dni: dni || null }),
    });
    data = await resp.json().catch(() => ({ error: 'El servicio de usuarios devolvió una respuesta inválida. Intentá nuevamente.' }));
  } catch (e) {
    data = { error: e.message?.includes('Sesión expirada') ? e.message : 'No se pudo conectar con el servicio de usuarios. Tus datos siguen en el formulario.' };
  }

  if (btn) { btn.textContent = 'Crear usuario'; btn.style.pointerEvents = 'auto'; }

  if (!resp?.ok || data?.error) {
    const msg = data?.error === 'No se pudo invitar al usuario'
      ? 'No se pudo enviar la invitación: ese email ya está registrado en el sistema. Usá otro email o pedí que lo revisemos.'
      : (data?.error || 'Error desconocido al crear el usuario');
    showModalError('nu-modal-error', msg);
  } else {
    toast(`Usuario creado con legajo ${legajo}. Recibirá un correo para definir su contraseña.`, 'success');
    closeModal('modal-nuevo-usuario');
    cargarTablaAdminUsuarios();
  }
}

// Esta es la consulta que pedías para visualizar al personal
async function cargarTablaAdminUsuarios() {
  const contenedor = document.getElementById('lista-admin-usuarios');
  contenedor.innerHTML = 'Cargando personal...';

  const { data: usuarios, error } = await _db
    .from('users')
    .select('*, roles(name)')
    .order('full_name', { ascending: true });

  if (usuarios) window._usuariosCache = usuarios;

  if (error) {
    contenedor.innerHTML = `<div style="color:var(--red)">Error: ${error.message}</div>`;
    return;
  }

  // Último acceso (auth): solo informativo; si falla, la lista se muestra igual.
  // Última actividad = uso real de la app (no sólo el ingreso con contraseña).
  let lastAccess = {};
  try {
    let la = await _db.rpc('get_users_last_access_v2');
    if (la.error) {
      la = await _db.rpc('get_users_last_access_v1');
      if (!la.error) (la.data || []).forEach(r => { lastAccess[r.user_id] = { last_seen_at: r.last_sign_in_at, last_sign_in_at: r.last_sign_in_at }; });
    } else (la.data || []).forEach(r => { lastAccess[r.user_id] = r; });
  } catch (e) { /* sin último acceso */ }

  const roleLabel = (rol) => ({ administracion: 'Admin', operador: 'Operador', supervision: 'Supervisor', chofer: 'Chofer' }[rol] || rol || 'Sin rol');
  const hace = (iso) => {
    if (!iso) return 'Nunca';
    const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (min < 5) return 'ahora';
    if (min < 60) return `hace ${min} min`;
    const h = Math.round(min / 60);
    if (h < 24) return `hace ${h} h`;
    return `hace ${Math.round(h / 24)} d`;
  };
  const PANTALLAS = { dashboard: 'Panel', registro: 'Km', camion: 'Camión', documentos: 'Docs', remitos: 'Remitos', operaciones: 'Servicios', sueldos: 'Sueldos', 'jornadas-admin': 'Jornadas', grilla: 'Grilla', facturacion: 'Facturación' };
  const fechaHora = (iso) => iso ? new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nunca';
  const actividad = (a) => {
    if (!a) return '<span class="usr-seen">Nunca</span>';
    const donde = [a.device === 'movil' ? 'Celular' : a.device === 'escritorio' ? 'Computadora' : '', PANTALLAS[a.screen] || ''].filter(Boolean).join(' · ');
    const tip = _escHtml(`Último ingreso con contraseña: ${fechaHora(a.last_sign_in_at)}`);
    if (a.online) return `<span class="usr-seen on" data-ax-explica title="${tip}"><i aria-hidden="true"></i>En línea${donde ? `<small>${_escHtml(donde)}</small>` : ''}</span>`;
    return `<span class="usr-seen" data-ax-explica title="${tip}">${_escHtml(hace(a.last_seen_at))}${donde ? `<small>${_escHtml(donde)}</small>` : ''}</span>`;
  };
  const iniciales = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
  const ic = (n) => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  const yo = (typeof USUARIO_ACTUAL !== 'undefined' && USUARIO_ACTUAL?.id) || PERFIL_USUARIO?.user_id || null;

  // Suspendidos al final; dentro de cada grupo, por nombre (como viene de la base).
  const filas = usuarios.slice().sort((a, b) => (a.is_active === false ? 1 : 0) - (b.is_active === false ? 1 : 0)).map(u => {
    const rol = u.roles?.name || u.role || '';
    const activo = u.is_active !== false;
    const id = _escHtml(u.user_id || '');
    const nombre = _escHtml(u.full_name || '');
    const esYo = yo && String(u.user_id) === String(yo);
    const acciones = esYo
      ? '<span class="usr-noedit">No editable</span>'
      : `<button class="usr-ic" title="Editar" aria-label="Editar ${nombre}" onclick="abrirEditarUsuario('${id}')">${ic('pencil')}</button>` +
        (activo ? `<button class="usr-ic" title="Recuperar acceso" aria-label="Recuperar acceso de ${nombre}" data-user-name="${nombre}" onclick="abrirResetPassword('${id}',this.dataset.userName)">${ic('key')}</button>` : '') +
        `<button class="usr-ic${activo ? ' danger' : ''}" title="${activo ? 'Suspender' : 'Reactivar'}" aria-label="${activo ? 'Suspender' : 'Reactivar'} a ${nombre}" onclick="toggleEstadoUsuario('${id}',${activo})">${ic(activo ? 'ban' : 'rotate-ccw')}</button>`;
    return `<tr class="${esYo ? 'is-me' : ''}${activo ? '' : ' is-off'}">
      <td class="usr-who" data-label="Usuario"><span class="usr-avatar">${_escHtml(iniciales(u.full_name))}</span><span class="usr-id"><b>${nombre}${esYo ? ' <em class="usr-tu">Tú</em>' : ''}</b><small>${_escHtml(u.email || '—')}</small></span></td>
      <td data-label="Rol"><span class="usr-role usr-role-${_escHtml(rol)}">${_escHtml(roleLabel(rol))}</span></td>
      <td class="usr-mono" data-label="Legajo">${_escHtml(u.legajo || '—')}</td>
      <td data-label="Última actividad">${actividad(lastAccess[u.user_id])}</td>
      <td data-label="Estado"><span class="usr-state ${activo ? 'on' : 'off'}">${activo ? 'Activo' : 'Suspendido'}</span></td>
      <td class="usr-actions">${acciones}</td>
    </tr>`;
  }).join('');
  const enLinea = Object.values(lastAccess).filter(a => a && a.online).length;
  contenedor.innerHTML = `<p class="usr-online-count"><i aria-hidden="true"></i>${enLinea ? `${enLinea} en línea ahora` : 'Nadie en línea ahora'}</p><div class="usr-table-wrap"><table class="usr-table">
    <thead><tr><th>Usuario</th><th>Rol</th><th>Legajo</th><th>Última actividad</th><th>Estado</th><th></th></tr></thead>
    <tbody>${filas}</tbody></table></div>`;
}

function abrirResetPassword(userId, nombre) {
  const existing = document.getElementById('modal-reset-pass');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'modal-reset-pass';
  modal.className = 'modal-backdrop';
  modal.style.display = 'flex';
  modal.innerHTML = `
    <div class="modal-box" style="max-width:380px">
      <div class="modal-head">
        <span class="modal-head-title"></span>
        <button class="modal-close" onclick="document.getElementById('modal-reset-pass').remove()">×</button>
      </div>
      <div class="modal-body">
        <p style="font-size:13px;line-height:1.5;color:var(--muted);margin:0">
          Se generará un enlace temporal para que la persona defina una nueva contraseña.
          Administración podrá copiarlo, pero no verá ni elegirá la contraseña.
        </p>
        <div id="rp-error" style="display:none;margin-top:10px;color:var(--red);font-size:12px"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="document.getElementById('modal-reset-pass').remove()">Cancelar</button>
        <button class="btn btn-primary" id="rp-btn-confirmar" onclick="confirmarResetPassword('${userId}')">Generar enlace</button>
      </div>
    </div>`;
  modal.style.zIndex = '10000001';
  document.body.appendChild(modal);
  const titleEl = modal.querySelector('.modal-head-title');
  if (titleEl) titleEl.textContent = `🔑 Recuperar acceso — ${nombre}`;
}

async function confirmarResetPassword(userId) {
  const errorEl   = document.getElementById('rp-error');
  const btn       = document.getElementById('rp-btn-confirmar');
  if (errorEl) errorEl.style.display = 'none';
  if (btn) { btn.textContent = 'Enviando...'; btn.disabled = true; }

  try {
    const res = await adminApiFetch(`${ENV.ADMIN_API_BASE_URL}/api/send-password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || 'No se pudo enviar el enlace. Intentá nuevamente.');
    if (!data.action_link) throw new Error('El servidor no devolvió un enlace válido.');
    const body = document.querySelector('#modal-reset-pass .modal-body');
    const footer = document.querySelector('#modal-reset-pass .modal-footer');
    if (body) {
      body.innerHTML = `
        <p style="font-size:13px;line-height:1.5;color:var(--muted);margin:0 0 12px">
          Compartí este enlace únicamente con la persona indicada. Es temporal y permite definir una contraseña nueva.
        </p>
        <label class="form-label" for="rp-action-link">Enlace de recuperación</label>
        <input class="form-input" id="rp-action-link" type="text" readonly>
        <div id="rp-copy-status" style="min-height:18px;margin-top:8px;color:var(--green);font-size:12px"></div>`;
      const linkInput = document.getElementById('rp-action-link');
      if (linkInput) linkInput.value = data.action_link;
    }
    if (footer) {
      footer.innerHTML = `
        <button class="btn btn-ghost" onclick="document.getElementById('modal-reset-pass').remove()">Cerrar</button>
        <button class="btn btn-primary" onclick="copiarLinkRecuperacion()">Copiar enlace</button>`;
    }
    toast('Enlace de recuperación generado ✓', 'success');
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = err instanceof TypeError
        ? 'No se pudo confirmar el envío. Revisá la conexión y el correo antes de intentarlo nuevamente.'
        : err.message;
      errorEl.style.display = 'block';
    }
    if (btn) { btn.textContent = 'Generar enlace'; btn.disabled = false; }
  }
}

async function copiarLinkRecuperacion() {
  const input = document.getElementById('rp-action-link');
  const status = document.getElementById('rp-copy-status');
  if (!input?.value) return;
  try {
    await navigator.clipboard.writeText(input.value);
    if (status) status.textContent = 'Enlace copiado al portapapeles.';
  } catch (_) {
    input.focus();
    input.select();
    if (status) status.textContent = 'Seleccionado. Presioná Ctrl+C para copiar.';
  }
}


// ── CONTROL DE VISIBILIDAD DE CAMPOS DE LICENCIA ─────────────────
/**
 * Controla la visibilidad de los campos de licencia en el alta de personal
 * Basado en el ID: nu-licencia-section
 */
function toggleLicenciaSection() {
    const rolSelect = document.getElementById('nu-rol');
    const licenciaSection = document.getElementById('nu-licencia-section');

    if (!rolSelect || !licenciaSection) return;

    // Si es chofer, mostramos la sección; si es admin, la ocultamos
    if (rolSelect.value === 'chofer') {
        licenciaSection.style.display = 'block';
    } else {
        licenciaSection.style.display = 'none';
    }
}


// Helper para detectar licencias vencidas
function esVencida(fecha) {
  if (!fecha) return false;
  return new Date(fecha) < new Date();
}

//
//GESTIÓN DE JORNADAS CÓDIGOS DE INTERACCIÓN Y VALIDACIÓN --> 
//
/**
 * Muestra notificaciones flotantes en pantalla
 * @param {string} mensaje - El texto a mostrar
 * @param {string} tipo - 'success' (verde) o 'error' (rojo)
 */
function toast(mensaje, tipo = 'success', duration = 3000) {
    // 1. Buscamos si ya existe el contenedor de notificaciones, si no, lo creamos
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        // Lo fijamos abajo a la derecha, por encima de todo (incluso del panel de admin)
        container.style.cssText = 'position: fixed; bottom: 20px; right: 20px; z-index: 99999999; display: flex; flex-direction: column; gap: 10px;';
        document.body.appendChild(container);
    }

    // 2. Creamos la notificación
    const el = document.createElement('div');
    const bgColor = tipo === 'success' ? '#10b981' : '#ef4444'; // Verde o Rojo
    
    el.style.cssText = `
        background: ${bgColor}; 
        color: white; 
        padding: 12px 24px; 
        border-radius: 6px; 
        font-family: system-ui, sans-serif;
        font-size: 14px; 
        box-shadow: 0 4px 12px rgba(0,0,0,0.15); 
        opacity: 0; 
        transform: translateY(20px);
        transition: all 0.3s ease;
    `;
    el.textContent = tipo === 'success' ? `✅ ${mensaje}` : `🚨 ${mensaje}`;

    // 3. Lo agregamos a la pantalla y lo animamos
    container.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '1';
        el.style.transform = 'translateY(0)';
    }, 10);

    // 4. Lo destruimos después de 3.5 segundos para no llenar la memoria
    setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 300);
    }, Math.min(3000, Math.max(800, Number(duration) || 3000)));
}
//Nota: El código anterior es un ejemplo de cómo implementar un sistema de notificaciones tipo "toast" en tu aplicación. Puedes personalizar los estilos, la posición y la duración según tus necesidades. La función `toast` se puede llamar desde cualquier parte de tu código para mostrar mensajes de éxito o error al usuario.



/// MODULO INTELIGENCIA ARTIFICIAL - OCR PARA ODOMETRO  ///

// ============================================================================
// MOTOR OCR (SIMULADO) - PASO 1 (Foto del odómetro) y PASO 2 (Validación de datos) 
// ============================================================================

async function procesarFotoConIA(event, contexto) {
    const archivo = event.target.files[0];
    if (!archivo) return;

    // 1. Identificamos si estamos abriendo o cerrando el turno
    const isInicio = contexto === 'inicio';
    const prefix = isInicio ? 'nj' : 'cj'; 
    
    const inputKmReal = document.getElementById(isInicio ? 'nj-km-inicio' : 'cj-km-final');
    const msgStatus = document.getElementById(isInicio ? 'nj-km-validacion' : 'cj-km-calc');
    const fotoBox = document.getElementById(`${prefix}-foto-box`);
    const fotoIcon = document.getElementById(`${prefix}-foto-icon`);
    const fotoStatusTxt = document.getElementById(`${prefix}-foto-status`);
    const btnConfirmar = document.getElementById(isInicio ? 'btn-confirmar-inicio' : 'btn-confirmar-cierre');

    if (isInicio && !jornadaSeleccionada) {
        toast('🚨 Primero seleccioná un camión de la lista.', 'error');
        event.target.value = '';
        return;
    }

    if (isInicio) fotoKmInicio=archivo; else fotoKmFinal=archivo;

    // Sin conexión: no se puede subir la foto ni usar la IA. La foto queda
    // guardada en el teléfono (se sube al sincronizar) y los KM van a mano.
    if (!navigator.onLine) {
        if (isInicio) { fotoKmInicio = archivo; } else { fotoKmFinal = archivo; }
        if (isInicio) { kmIaInicio = null; kmOrigenInicio = 'manual_offline'; horasIaInicio = null; horasOrigenInicio = 'manual_offline'; }
        else          { kmIaFinal  = null; kmOrigenFinal  = 'manual_offline'; horasIaFinal = null; horasOrigenFinal = 'manual_offline'; }
        const fuenteOff = document.getElementById(prefix + '-horas-fuente');
        if (fuenteOff) { fuenteOff.textContent = 'Sin conexión: escribí las horas de motor a mano'; fuenteOff.className = 'jh-fuente is-manual'; }
        const manualArea = document.getElementById(isInicio ? 'nj-km-manual-area' : 'cj-km-manual-area');
        if (manualArea) manualArea.style.display = 'block';
        if (msgStatus) msgStatus.innerHTML = '<span style="color: var(--amber);">📴 Sin conexión: la foto quedó guardada en el teléfono. Ingresá los KM a mano.</span>';
        if (fotoBox) fotoBox.style.borderColor = 'var(--amber)';
        if (fotoIcon) fotoIcon.textContent = '📴';
        if (fotoStatusTxt) { fotoStatusTxt.textContent = 'Foto guardada en el teléfono'; fotoStatusTxt.style.color = 'var(--amber)'; }
        if (btnConfirmar) btnConfirmar.disabled = false;
        toast('Modo offline: ingresá los KM a mano 📴', 'info');
        return;
    }

    // Buscamos contra qué número validar
    let kmBaseReferencia = 0;
    if (isInicio) {
        kmBaseReferencia = jornadaSeleccionada.current_km;
    } else {
        kmBaseReferencia = jornadaParaCerrar?.km_inicio || 0;
    }

    // 2. EFECTO VISUAL: "La IA está pensando..."
    inputKmReal.value = '';
    inputKmReal.style.color = 'var(--text)';
    inputKmReal.placeholder = isInicio ? 'KM de inicio' : 'KM final';
    msgStatus.innerHTML = '<span style="color: var(--amber);">⏳ Extrayendo datos con IA...</span>';
    fotoBox.style.borderColor = 'var(--amber)';
    fotoIcon.textContent = '🔄';
    fotoStatusTxt.textContent = 'Procesando...';
    fotoStatusTxt.style.color = '';
    const fotoHint=document.getElementById(prefix+'-foto-hint');
    if(fotoHint) fotoHint.textContent='Que se vea el kilometraje completo.';
    if(btnConfirmar) btnConfirmar.disabled = true;

    try {

      msgStatus.innerHTML = '<span style="color: var(--amber);">⬆ Subiendo evidencia a la nube...</span>';
        // Con mala señal no se espera más de 20 s: los KM van a mano y la foto se sube al confirmar.
        const urlPublica = await _conLimite(subirFotoOdometro(archivo, contexto), 20000);
        if(isInicio) fotoKmInicio=urlPublica; else fotoKmFinal=urlPublica;
        // 3. LLAMAMOS A LA IA REAL (Edge Function)
        const leerHoras = isInicio ? _horasNecesitaInicio() : _horasNecesitaCierre();
        const resultadoIA = await llamarIA_Real(urlPublica, contexto, kmBaseReferencia, leerHoras ? { horasReferencia: _horasReferencia(prefix) } : null);
        if (leerHoras && resultadoIA.success) _horasDesdeIA(prefix, resultadoIA.horas_extraidas);

        if (!resultadoIA.success) throw new Error('La IA no encontró números claros.');

        const kmDetectado = resultadoIA.km_extraido;

        const esCierre = !isInicio;
        const esAnomalía = esCierre && kmDetectado < kmBaseReferencia;

        // Para inicio: display gigante (siempre verde, diff informativo)
        if (isInicio) {
            fotoKmInicio = urlPublica;
            kmIaInicio = parseInt(kmDetectado); kmOrigenInicio = 'ia';

            const njFotoArea = document.getElementById('nj-foto-area');
            const njManual   = document.getElementById('nj-km-manual-area');
            const njResult   = document.getElementById('nj-km-result');
            const njNumber   = document.getElementById('nj-km-number');
            const njDiff     = document.getElementById('nj-km-diff');

            if (njFotoArea) njFotoArea.style.display = 'none';
            if (njManual)   njManual.style.display   = 'none';
            if (njResult)   njResult.style.display   = 'block';

            if (njNumber) { njNumber.textContent = kmDetectado.toLocaleString('es-AR'); }

            if (njDiff) {
                const diff = kmDetectado - kmBaseReferencia;
                if (diff < 0) {
                    njDiff.innerHTML = `<span style="color:var(--amber)">⚠ ${Math.abs(diff).toLocaleString('es-AR')} km menor al último cierre</span>`;
                } else {
                    njDiff.innerHTML = `<span style="color:#10b981">+${diff.toLocaleString('es-AR')} km vs último cierre</span>`;
                }
            }

            // Actualizar input (fuente de verdad para confirmarNuevaJornada)
            if (inputKmReal) inputKmReal.value = kmDetectado;

            if (btnConfirmar) btnConfirmar.disabled = false;
            return;
        }

        // Para cierre: display gigante
        fotoKmFinal = urlPublica;
        kmIaFinal = parseInt(kmDetectado); kmOrigenFinal = 'ia';
        kmExcepcion = false;

        const kmResult    = document.getElementById('cj-km-result');
        const fotoArea    = document.getElementById('cj-foto-area');
        const manualArea  = document.getElementById('cj-km-manual-area');
        const excSection  = document.getElementById('cj-excepcion-section');
        const excCheck    = document.getElementById('cj-excepcion-check');
        const kmNumber    = document.getElementById('cj-km-number');
        const kmStatusLbl = document.getElementById('cj-km-status-label');
        const kmDiffEl    = document.getElementById('cj-km-diff');
        const btnCierre   = document.getElementById('btn-confirmar-cierre');

        if (fotoArea)   fotoArea.style.display   = 'none';
        if (manualArea) manualArea.style.display  = 'none';
        if (kmResult)   kmResult.style.display    = 'block';

        if (esAnomalía) {
            kmResult.style.background   = 'rgba(239,68,68,0.08)';
            kmResult.style.border       = '2px solid rgba(239,68,68,0.4)';
            kmResult.style.borderRadius = '10px';
            if (kmStatusLbl) { kmStatusLbl.textContent = '⚠ Revisá el kilometraje'; kmStatusLbl.style.color = '#ef4444'; }
            if (kmNumber)    { kmNumber.textContent = kmDetectado.toLocaleString('es-AR'); kmNumber.style.color = '#ef4444'; }
            const diff = kmDetectado - kmBaseReferencia;
            if (kmDiffEl)    { kmDiffEl.textContent = `KM inicio: ${kmBaseReferencia.toLocaleString('es-AR')} · Diferencia: ${diff.toLocaleString('es-AR')} km`; kmDiffEl.style.color = '#ef4444'; }
            if (excSection)  excSection.style.display = 'block';
            if (excCheck)    excCheck.checked = false;
            if (btnCierre)   btnCierre.disabled = true;
        } else {
            const difKm = kmDetectado - kmBaseReferencia;
            kmResult.style.background   = 'rgba(16,185,129,0.08)';
            kmResult.style.border       = '2px solid rgba(16,185,129,0.4)';
            kmResult.style.borderRadius = '10px';
            if (kmStatusLbl) { kmStatusLbl.textContent = '✓ Leído de tu foto'; kmStatusLbl.style.color = '#10b981'; }
            if (kmNumber)    { kmNumber.textContent = kmDetectado.toLocaleString('es-AR'); kmNumber.style.color = '#10b981'; }
            if (kmDiffEl)    { kmDiffEl.textContent = `+${difKm.toLocaleString('es-AR')} km recorridos hoy`; kmDiffEl.style.color = '#10b981'; }
            if (excSection)  excSection.style.display = 'none';
            if (btnCierre)   btnCierre.disabled = false;
        }

        if (inputKmReal) inputKmReal.value = kmDetectado;

        // Sin aviso flotante: el resultado ya está a la vista y el aviso tapaba el botón.

    } catch (error) {
        // 5. ERROR: Manejo visual
        if (isInicio) { kmIaInicio = null; kmOrigenInicio = 'manual_ia_fallo'; horasIaInicio = null; horasOrigenInicio = 'manual_ia_fallo'; }
        else          { kmIaFinal  = null; kmOrigenFinal  = 'manual_ia_fallo'; horasIaFinal = null; horasOrigenFinal = 'manual_ia_fallo'; }
        if (isInicio ? _horasNecesitaInicio() : _horasNecesitaCierre()) _horasDesdeIA(prefix, null);
        const manualAreaErr = document.getElementById(isInicio ? 'nj-km-manual-area' : 'cj-km-manual-area');
        if (manualAreaErr) manualAreaErr.style.display = 'block';
        msgStatus.textContent = isInicio ? 'Ingresá el kilometraje manualmente. La foto se guardará para auditoría.' : '';
        inputKmReal.placeholder = 'Ingresá el kilometraje';
        const result=document.getElementById(prefix+'-km-result'); if(result) result.style.display='none';
        const photoArea=document.getElementById(prefix+'-foto-area'); if(photoArea) photoArea.style.display='block';
        const hint=document.getElementById(prefix+'-foto-hint');
        if(hint) hint.textContent='Ingresá el kilometraje manualmente. La foto se guardará para auditoría.';
        fotoBox.style.borderColor = 'var(--amber)';
        fotoIcon.textContent = '⚠';
        fotoStatusTxt.textContent = 'No se pudo analizar la foto';
        fotoStatusTxt.style.color = 'var(--amber)';
        if (btnConfirmar) btnConfirmar.disabled = false;
    }
}

/**
 * Llama a la Edge Function de Supabase para leer el odómetro con IA real
 */
async function llamarIA_Real(urlPublica, contexto, kmReferencia, horas = null) {
    const EDGE_FUNCTION_URL = `${SUPABASE_URL}/functions/v1/procesar-odometro`;
    const accessToken = await obtenerAccessToken();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 40000);

    let response;
    try {
        response = await fetch(EDGE_FUNCTION_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
                url_foto: urlPublica,
                contexto: contexto,
                km_referencia: kmReferencia,
                // Camiones con horómetro: la misma foto trae las horas de motor
                ...(horas ? { leer_horas: true, horas_referencia: horas.horasReferencia } : {}),
            }),
            signal: controller.signal,
        });
    } finally {
        clearTimeout(timeoutId);
    }

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Error del servidor: ${response.status}`);
    }

    return await response.json();
}

/**
 * Sube una imagen al Storage de Supabase y devuelve la URL pública
 * @param {File|Blob} archivo - El archivo de la imagen (File o Blob del outbox)
 * @param {string} contexto - 'inicio' o 'cierre'
 * @param {string|null} truckIdOverride - truck_id explícito (usado por el sync offline,
 *   donde los globales de jornada pueden no estar seteados)
 * @returns {Promise<string>} URL de la imagen subida
 */
async function subirFotoOdometro(archivo, contexto, truckIdOverride = null) {
    try {
        const truckId = truckIdOverride || jornadaSeleccionada?.truck_id || jornadaParaCerrar?.truck_id || _truckActual?.truck_id;
        if (!truckId) throw new Error('No hay camión activo para subir la foto.');
        const extension = (archivo.name && archivo.name.includes('.')) ? archivo.name.split('.').pop() : 'jpg';
        const nombreArchivo = `${contexto}/${truckId}_${Date.now()}.${extension}`;

        const { data, error } = await _db.storage
            .from('odometros')
            .upload(nombreArchivo, archivo, {
                cacheControl: '3600',
                upsert: false
            });

        if (error) throw error;

        // Obtenemos la URL pública para que la IA la pueda ver
        const { data: urlData } = _db.storage
            .from('odometros')
            .getPublicUrl(nombreArchivo);

        return urlData.publicUrl;

    } catch (error) {
        console.error("Error en Storage:", error);
        throw new Error("No se pudo subir la foto al servidor.");
    }
}

// ── MÓDULO DOCUMENTACIÓN ─────────────────────────────────────────────
// Helper: escapa caracteres especiales HTML para uso en atributos e innerHTML
function _escHtml(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

/**
 * Abre un documento usando el visor nativo del dispositivo.
 * Traduce rutas internas de Supabase a URLs públicas automáticamente.
 */
function abrirDocumentoChofer(pathOrUrl) {
  // 1. Si no hay nada, cortamos acá
  if (!pathOrUrl || pathOrUrl === 'null' || pathOrUrl === 'undefined') {
    alert('El archivo no está disponible o la ruta está vacía.');
    return;
  }

  let linkFinal = pathOrUrl;

  // 2. Si la ruta NO empieza con "http", es una ruta interna. Le pedimos a Supabase el link público.
  if (!pathOrUrl.startsWith('http')) {
    
    // OJO ACÁ: Asegurate de que tu bucket se llame 'docs'. Si se llama distinto (ej: 'documentos'), cambialo.
    const { data } = supabase.storage.from('docs').getPublicUrl(pathOrUrl);
    linkFinal = data.publicUrl;
  }

  // 3. LA PRUEBA DE FUEGO: Te muestro el link en pantalla antes de abrirlo
  const confirmacion = confirm("El sistema generó este link:\n\n" + linkFinal + "\n\n¿Querés intentar abrirlo?");
  
  if (confirmacion) {
    window.open(linkFinal, '_blank', 'noopener,noreferrer');
  }
}

// Ícono del sprite por tipo de documento (los emojis de DOC_*_META quedan para los selects)
const DOC_ICONOS = {
  VTV: 'clipboard-check', SEGURO_POLIZA: 'shield-check', PAGO_SEGURO: 'receipt', HABILITACION_RUTA: 'route',
  PERMISO_ESPECIAL: 'flag', CEDULA_VERDE: 'credit-card', CEDULA_AZUL: 'credit-card', MATAFUEGOS: 'circle-alert',
  LIBRETA_PORTE: 'file-text', licencia_particular: 'credit-card', licencia_linti: 'credit-card',
  psicofisico: 'clipboard-check', art_credencial: 'shield-check', art_cnr: 'shield-check', curso_cargas: 'file-check', otro: 'file',
};
const _docIcon = name => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${name}"/></svg>`;
const _docFecha = iso => iso ? `${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(2,4)}` : '';

// Días hasta el vencimiento (UTC en ambos extremos: evita ±1 día por cambio de horario)
function _docDias(doc) {
  return doc.expiry_date
    ? Math.round((new Date(doc.expiry_date + 'T00:00:00Z') - new Date(new Date().toISOString().slice(0,10) + 'T00:00:00Z')) / 86400000)
    : null;
}
// Estado que se muestra: siempre por vigencia (el "sin archivo" va aparte)
function _docEstado(doc) {
  const dias = _docDias(doc);
  if (dias === null) return 'sin_vencimiento';
  if (dias < 0) return 'vencido';
  if (dias <= 30) return 'proximo';
  return 'vigente';
}

function crearDocCard(doc, meta) {
  const esAdmin = ['administracion', 'supervision'].includes(PERFIL_USUARIO?.roles?.name);
  const dias = _docDias(doc);
  const estado = _docEstado(doc);
  const sinArchivo = !doc.file_url;
  const pill = {
    vigente: 'Vigente',
    proximo: dias === 0 ? 'Vence hoy' : `Vence en ${dias} ${dias === 1 ? 'día' : 'días'}`,
    vencido: 'Vencido',
    sin_vencimiento: 'Sin vencimiento',
  }[estado];

  // Bloque central: días que faltan (o hace cuánto venció) y la fecha
  let cuerpo;
  if (dias === null) {
    const periodo = doc.periodo ? `${doc.periodo.slice(5,7)}/${doc.periodo.slice(0,4)}` : '';
    cuerpo = `<div class="dcv-days none"><b>—</b><span>${periodo ? `Período ${periodo}` : 'No vence'}</span></div>`;
  } else {
    const abs = Math.abs(dias);
    const txt = dias < 0 ? `${abs === 1 ? 'día' : 'días'} vencido` : dias === 0 ? 'vence hoy' : `${abs === 1 ? 'día' : 'días'} restantes`;
    cuerpo = `<div class="dcv-days"><b>${abs}</b><span>${txt}</span></div><div class="dcv-date"><small>${dias < 0 ? 'Venció el' : 'Vence el'}</small><b>${_docFecha(doc.expiry_date)}</b></div>`;
  }
  // Barra: cuánto queda del último año de vigencia
  const barra = dias === null ? '' : `<div class="dcv-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, Math.round((dias / 365) * 100)))}%"></i></div>`;

  const onclickUpd = meta.isChofer
    ? `abrirUpdateDriverDoc('${_escHtml(doc.doc_type || '')}')`
    : `abrirUploadTruckDoc('${_escHtml(doc.internal_code || '')}')`;
  const puedeActualizar = meta.isChofer || esAdmin;
  const docIdField = meta.isChofer ? doc.driver_doc_id : doc.doc_id;
  const btnEliminar = esAdmin
    ? `<button class="btn-eliminar-doc dcv-icon danger" onclick="eliminarDoc(${docIdField}, ${meta.isChofer ? 'true' : 'false'}, event)" title="Eliminar documento" aria-label="Eliminar documento">${_docIcon('trash-2')}</button>`
    : '';

  let acciones;
  if (doc.file_url) {
    let linkReal = doc.file_url;
    if (!linkReal.startsWith('http')) linkReal = _db.storage.from('docs').getPublicUrl(doc.file_url).data.publicUrl;
    const safePath  = _escHtml(linkReal);
    const safeTitle = _escHtml(meta.name || doc.doc_type || '');
    acciones = `<a href="${safePath}" target="_blank" rel="noopener noreferrer" class="dcv-btn primary">${_docIcon('eye')}Abrir</a>
      <button class="dcv-btn btn-compartir" onclick="compartirDoc('${safePath}', '${safeTitle}', event)">${_docIcon('share-2')}Compartir</button>
      <span class="dcv-gap"></span>
      ${puedeActualizar ? `<button class="btn-actualizar dcv-icon" onclick="${onclickUpd}" title="Reemplazar archivo" aria-label="Reemplazar archivo">${_docIcon('refresh-cw')}</button>` : ''}${btnEliminar}`;
  } else if (doc.is_obligatorio && puedeActualizar) {
    acciones = `<span class="dcv-missing">${_docIcon('file-warning')}Falta el archivo</span><span class="dcv-gap"></span>
      <button class="btn-subir-ahora dcv-btn warn" onclick="${onclickUpd}">${_docIcon('upload')}Subir ahora</button>${btnEliminar}`;
  } else {
    acciones = `<span class="dcv-missing muted">${_docIcon('file-x')}Sin archivo</span><span class="dcv-gap"></span>${btnEliminar}`;
  }

  const safeDocName = _escHtml(meta.name || doc.doc_type || '');
  const safeDocNum  = doc.doc_number ? _escHtml('Nº ' + doc.doc_number) : 'Sin número';
  const icono = DOC_ICONOS[meta.isChofer ? doc.doc_type : doc.internal_code] || 'file-text';

  return `
    <article class="doc-card-v dcv dcv-${estado}${sinArchivo ? ' dcv-nofile' : ''}">
      <div class="dcv-head">
        <span class="dcv-ic">${_docIcon(icono)}</span>
        <div class="dcv-title"><div class="doc-name">${safeDocName}</div><div class="doc-meta">${safeDocNum}</div></div>
        <span class="dcv-pill">${pill}</span>
      </div>
      <div class="dcv-body">${cuerpo}</div>
      ${barra}
      <div class="doc-file-row dcv-foot">${acciones}</div>
    </article>`;
}

async function eliminarDoc(docId, isChofer, event) {
  if (event) event.stopPropagation();
  const _conf = window.AuxiliosBillingParametersV4?.confirm;
  const ok = typeof _conf === 'function'
    ? await _conf({ title: 'Eliminar documento', html: '<p class="bp4-confirm-text">Se borra el documento y su archivo. <b>Esta acción no se puede deshacer.</b></p>', confirmLabel: 'Sí, eliminar', danger: true })
    : confirm('¿Eliminar este documento? Esta acción no se puede deshacer.');
  if (!ok) return;
  try {
    if (isChofer) {
      await eliminarDriverDoc(docId);
      _allDriverDocs = await cargarAllDriverDocs();
      if (_adminChoferSeleccionado) {
        _docsChofer = _allDriverDocs.filter(d => d.driver_id === _adminChoferSeleccionado.user_id);
      } else {
        _docsChofer = _allDriverDocs.filter(d => d.driver_id === PERFIL_USUARIO?.user_id);
      }
      renderDocsChofer(_docsChofer);
    } else {
      await eliminarTruckDoc(docId);
      _allTruckDocs = await cargarAllTruckDocs();
      if (_adminTruckSeleccionado) {
        _docsCamion = _allTruckDocs.filter(d => d.truck_id === _adminTruckSeleccionado.truck_id);
      }
      renderDocsCamion(_docsCamion);
    }
    actualizarBannerAlertasDocs(_docsCamion, _docsChofer);
    toast('Documento eliminado', 'success');
  } catch (err) {
    console.error('eliminarDoc:', err);
    toast('Error al eliminar el documento', 'error');
  }
}

const DOC_CAMION_META = {
  VTV:               { icon: '🔍', name: 'VTV', fields: ['vencimiento'] },
  SEGURO_POLIZA:     { icon: '🛡', name: 'Póliza de Seguro', fields: ['vencimiento'] },
 PAGO_SEGURO:       { icon: '📄', name: 'Comprobante de pago', fields: ['periodo'] },
  HABILITACION_RUTA: { icon: '📋', name: 'Habilitación RUTA', fields: ['vencimiento'] },
  PERMISO_ESPECIAL:  { icon: '🚧', name: 'Permiso Especial', fields: ['vencimiento', 'observaciones'] },
  CEDULA_VERDE:      { icon: '🪪', name: 'Cédula Verde' },
  CEDULA_AZUL:       { icon: '🪪', name: 'Cédula Azul' },
  MATAFUEGOS:        { icon: '🧯', name: 'Matafuegos' },
  LIBRETA_PORTE:     { icon: '⚖', name: 'Libreta de Porte' },
};

// Conteos de un legajo: total, vencidos (o sin archivo obligatorio), por vencer y al día
function _docConteos(docs) {
  const venc = docs.filter(d => d.status === 'vencido' || d.status === 'falta_archivo').length;
  const prox = docs.filter(d => d.status === 'proximo').length;
  const sinArchivo = docs.filter(d => !d.file_url).length;
  return { total: docs.length, venc, prox, sinArchivo, ok: Math.max(docs.length - venc - prox, 0) };
}
function _docTono(c) { return !c.total ? 'none' : c.venc ? 'bad' : c.prox ? 'warn' : 'ok'; }
function _docSelectorCard({ onclick, icon, avatar, titulo, sub, extra, docs }) {
  const c = _docConteos(docs), tono = _docTono(c);
  const pill = { none: 'Sin documentos', bad: `${c.venc} vencido${c.venc > 1 ? 's' : ''}`, warn: `${c.prox} por vencer`, ok: 'Al día' }[tono];
  const pct = c.total ? Math.round((c.ok / c.total) * 100) : 0;
  const lead = avatar ? `<span class="dsc-av">${avatar}</span>` : `<span class="dsc-ic">${_docIcon(icon)}</span>`;
  return `<div class="truck-select-card dsc dsc-${tono}" role="button" tabindex="0" onclick="${onclick}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();${onclick}}">
    <div class="dsc-top">${lead}<div class="dsc-id"><b>${titulo}</b>${sub ? `<small>${sub}</small>` : ''}</div><span class="dsc-pill">${pill}</span></div>
    ${extra ? `<div class="dsc-extra">${extra}</div>` : ''}
    <div class="dsc-bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
    <div class="dsc-foot"><div class="dsc-counts"><span>${c.total} documento${c.total === 1 ? '' : 's'}</span>${c.venc ? `<span class="bad">${c.venc} vencido${c.venc > 1 ? 's' : ''}</span>` : ''}${c.prox ? `<span class="warn">${c.prox} por vencer</span>` : ''}${c.sinArchivo ? `<span>${c.sinArchivo} sin archivo</span>` : ''}</div><span class="dsc-go">${_docIcon('chevron-right')}</span></div>
  </div>`;
}
function _docResumenSelector(contId, grupos) {
  const cont = document.getElementById(contId);
  if (!cont) return;
  const t = { ok: 0, warn: 0, bad: 0, none: 0 };
  grupos.forEach(docs => { t[_docTono(_docConteos(docs))]++; });
  const item = (n, txt, cls) => n ? `<span class="doc-sum-item ${cls}"><b>${n}</b> ${txt}</span>` : '';
  cont.innerHTML = item(t.ok, 'al día', 'ok') + item(t.warn, 'por vencer', 'warn') + item(t.bad, 'con vencidos', 'bad') + item(t.none, 'sin documentos', '');
}

function _badgeDocsCamion(docs) {
  if (!docs.length) return { cls: 'badge-muted', txt: 'Sin docs' };
  const venc = docs.filter(d => d.status === 'vencido' || d.status === 'falta_archivo').length;
  const prox = docs.filter(d => d.status === 'proximo').length;
  if (venc > 0) return { cls: 'badge-bad',  txt: `✗ ${venc} vencido${venc > 1 ? 's' : ''}` };
  if (prox > 0) return { cls: 'badge-warn', txt: `⚠ ${prox} por vencer` };
  return { cls: 'badge-ok', txt: '✓ Al día' };
}

function _renderSelectorCamiones() {
  const selEl  = document.getElementById('doc-camion-selector');
  const docsEl = document.getElementById('doc-camion-docs');
  if (selEl)  selEl.style.display  = 'block';
  if (docsEl) docsEl.style.display = 'none';

  const grid = document.getElementById('doc-grid-trucks');
  if (!grid) return;

  if (!_listaCamiones.length) {
    grid.innerHTML = '<div style="grid-column:1/-1;color:var(--muted);font-size:12px;padding:12px">Sin camiones activos.</div>';
    return;
  }

  grid.innerHTML = _listaCamiones.map(truck => {
    const docsTruck = _allTruckDocs.filter(d => d.truck_id === truck.truck_id);
    const num   = String(truck.numero_interno || '?').padStart(2, '0');
    return _docSelectorCard({
      onclick: `seleccionarCamionAdmin(${truck.truck_id})`, icon: 'truck',
      titulo: `Móvil ${_escHtml(num)}`, sub: _escHtml(truck.plate || ''),
      extra: _escHtml(`${truck.brand || ''} ${truck.model || ''}`.trim()), docs: docsTruck,
    });
  }).join('');
  _docResumenSelector('doc-sum-trucks', _listaCamiones.map(t => _allTruckDocs.filter(d => d.truck_id === t.truck_id)));

  const fab = document.getElementById('doc-fab');
  if (fab) fab.style.display = 'none';
}

function seleccionarCamionAdmin(truckId) {
  const truck = _listaCamiones.find(t => t.truck_id === truckId);
  if (!truck) return;
  _adminTruckSeleccionado = truck;
  _docsCamion = _allTruckDocs.filter(d => d.truck_id === truckId);

  const selEl  = document.getElementById('doc-camion-selector');
  const docsEl = document.getElementById('doc-camion-docs');
  const backBtn = document.getElementById('doc-camion-back-btn');
  if (selEl)   selEl.style.display   = 'none';
  if (docsEl)  docsEl.style.display  = 'block';
  if (backBtn) backBtn.style.display = 'inline-flex';

  const titulo = document.getElementById('doc-camion-docs-titulo');
  if (titulo) {
    const num = String(truck.numero_interno || '?').padStart(2, '0');
    titulo.innerHTML = `<span class="dv-ic">${_docIcon('truck')}</span><div><div class="dv-num">Móvil ${_escHtml(num)}</div>
      <div class="dv-plate">${_escHtml(truck.plate || '')} · ${_escHtml(`${truck.brand || ''} ${truck.model || ''}`.trim())}</div></div>`;
  }

  renderDocsCamion(_docsCamion);
  actualizarBannerAlertasDocs(_docsCamion, _docsChofer);

  const fab = document.getElementById('doc-fab');
  if (fab) fab.style.display = 'flex';
}

function volverSelectorCamiones() {
  _adminTruckSeleccionado = null;
  _docsCamion = [];
  _renderSelectorCamiones();
  actualizarBannerAlertasDocs([], _docsChofer);
}

function _renderSelectorChoferes() {
  const selEl  = document.getElementById('doc-chofer-selector');
  const docsEl = document.getElementById('doc-chofer-docs');
  if (selEl)  selEl.style.display  = 'block';
  if (docsEl) docsEl.style.display = 'none';

  const grid = document.getElementById('doc-grid-choferes');
  if (!grid) return;

  if (!_listaChoferes.length) {
    grid.innerHTML = '<div style="grid-column:1/-1;color:var(--muted);font-size:12px;padding:12px">Sin choferes registrados.</div>';
    return;
  }

  grid.innerHTML = _listaChoferes.map(chofer => {
    const docsChofer = _allDriverDocs.filter(d => d.driver_id === chofer.user_id);
    const ini = String(chofer.full_name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
    return _docSelectorCard({
      onclick: `seleccionarChoferAdmin('${chofer.user_id}')`, avatar: _escHtml(ini || '?'),
      titulo: _escHtml(chofer.full_name || ''), sub: 'Chofer', docs: docsChofer,
    });
  }).join('');
  _docResumenSelector('doc-sum-choferes', _listaChoferes.map(c => _allDriverDocs.filter(d => d.driver_id === c.user_id)));
}

function seleccionarChoferAdmin(driverId) {
  const chofer = _listaChoferes.find(c => c.user_id === driverId);
  if (!chofer) return;
  _adminChoferSeleccionado = chofer;
  _docsChofer = _allDriverDocs.filter(d => d.driver_id === driverId);

  const selEl  = document.getElementById('doc-chofer-selector');
  const docsEl = document.getElementById('doc-chofer-docs');
  const backBtn = document.getElementById('doc-chofer-back-btn');
  if (selEl)   selEl.style.display   = 'none';
  if (docsEl)  docsEl.style.display  = 'block';
  if (backBtn) backBtn.style.display = 'inline-flex';

  const titulo = document.getElementById('doc-chofer-docs-titulo');
  if (titulo) {
    const ini = String(chofer.full_name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
    titulo.innerHTML = `<span class="dv-av">${_escHtml(ini)}</span><div><div class="dv-num">${_escHtml(chofer.full_name || '')}</div><div class="dv-plate">Legajo del chofer</div></div>`;
  }

  renderDocsChofer(_docsChofer);
  actualizarBannerAlertasDocs(_docsCamion, _docsChofer);
}

function volverSelectorChoferes() {
  _adminChoferSeleccionado = null;
  _docsChofer = [];
  _renderSelectorChoferes();
  actualizarBannerAlertasDocs(_docsCamion, []);
}

function _mostrarDocsCamionChofer(truckId) {
  const selCamion  = document.getElementById('doc-camion-selector');
  const docsCamion = document.getElementById('doc-camion-docs');
  const backCamion = document.getElementById('doc-camion-back-btn');
  const uploadBtn  = document.getElementById('doc-camion-upload-btn');
  if (selCamion)  selCamion.style.display  = 'none';
  if (docsCamion) docsCamion.style.display = 'block';
  if (backCamion) backCamion.style.display = 'none';
  if (uploadBtn)  uploadBtn.style.display  = 'none';

  const titulo = document.getElementById('doc-camion-docs-titulo');
  if (titulo) {
    if (truckId) {
      titulo.innerHTML = '<div class="dv-num">Mi Camión</div>';
    } else {
      titulo.innerHTML = '<div class="dv-num" style="color:var(--muted);font-size:12px">Sin camión asignado</div>';
    }
  }

  const selChofer  = document.getElementById('doc-chofer-selector');
  const docsChofer = document.getElementById('doc-chofer-docs');
  const backChofer = document.getElementById('doc-chofer-back-btn');
  if (selChofer)  selChofer.style.display  = 'none';
  if (docsChofer) docsChofer.style.display = 'block';
  if (backChofer) backChofer.style.display = 'none';

  const tituloChofer = document.getElementById('doc-chofer-docs-titulo');
  if (tituloChofer) {
    tituloChofer.innerHTML = '<div class="dv-num">Mis Documentos</div>';
  }

  renderDocsCamion(_docsCamion);
  renderDocsChofer(_docsChofer);
  actualizarBannerAlertasDocs(_docsCamion, _docsChofer);
}

function _aplicarFiltroDocs(docs, filtro) {
  if (filtro === 'vencidos')  return docs.filter(d => d.status === 'vencido' || d.status === 'falta_archivo');
  if (filtro === 'proximos')  return docs.filter(d => d.status === 'proximo');
  return docs;
}

// Chips de resumen arriba del legajo y conteos en los filtros
function _docResumenLegajo(contId, filtroId, docs) {
  const c = _docConteos(docs);
  const cont = document.getElementById(contId);
  if (cont) {
    const item = (n, txt, cls = '') => `<span class="doc-sum-item ${cls}"><b>${n}</b> ${txt}</span>`;
    cont.innerHTML = docs.length
      ? item(c.total, c.total === 1 ? 'documento' : 'documentos') + item(c.ok, 'al día', 'ok')
        + (c.prox ? item(c.prox, 'por vencer', 'warn') : '') + (c.venc ? item(c.venc, c.venc === 1 ? 'vencido' : 'vencidos', 'bad') : '')
        + (c.sinArchivo ? item(c.sinArchivo, 'sin archivo', 'warn') : '')
      : '';
  }
  const labels = [['Todos', c.total], ['Por vencer', c.prox], ['Vencidos', c.venc]];
  document.querySelectorAll(`#${filtroId} .doc-ftab`).forEach((b, i) => { if (labels[i]) b.innerHTML = `${labels[i][0]} <b>${labels[i][1]}</b>`; });
}

function renderDocsCamion(docs) {
  const grid = document.getElementById('doc-grid-camion');
  if (!grid) return;
  _docResumenLegajo('doc-resumen-camion', 'doc-filter-camion', docs);

  const filtrados = _aplicarFiltroDocs(docs, _docFiltro.camion);

  if (docs.length === 0) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted);font-size:12px">
      No hay documentos del camión cargados.</div>`;
    return;
  }
  if (filtrados.length === 0) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted);font-size:12px">
      Sin documentos en esta categoría.</div>`;
    return;
  }

  grid.innerHTML = filtrados.map(doc => {
    const meta = { ...(DOC_CAMION_META[doc.internal_code] || { icon: '📄', name: doc.doc_type }), isChofer: false };
    return crearDocCard(doc, meta);
  }).join('');

  // Detectar comprobante de pago faltante o desactualizado
  const pagoDoc    = docs.find(d => d.internal_code === 'PAGO_SEGURO');
  const mesActual  = new Date().toISOString().slice(0, 7); // YYYY-MM
  const bannerPago = document.getElementById('doc-banner-pago');
  if (bannerPago) {
    if (!pagoDoc || !pagoDoc.periodo || pagoDoc.periodo < mesActual) {
      const mesNombre = new Date().toLocaleString('es-AR', { month: 'long', year: 'numeric' });
      bannerPago.innerHTML = `${_docIcon('triangle-alert')}<span>Falta el comprobante de pago de <b>${mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1)}</b></span>`;
      bannerPago.style.display = 'flex';
    } else {
      bannerPago.style.display = 'none';
    }
  }
}

const DOC_CHOFER_META = {
  licencia_particular: { icon: '🪪', name: 'Licencia Particular' },
  licencia_linti:      { icon: '🪪', name: 'Licencia Prof. (LINTI)' },
  psicofisico:         { icon: '🏥', name: 'Psicofísico' },
  art_credencial:      { icon: '🦺', name: 'ART — Credencial' },
  art_cnr:             { icon: '🦺', name: 'ART — Cert. c/ CNR' },
  curso_cargas:        { icon: '📚', name: 'Curso Cargas Gral.' },
  otro:                { icon: '📄', name: 'Otro' },
};

function renderDocsChofer(docs) {
  const grid = document.getElementById('doc-grid-chofer');
  if (!grid) return;
  _docResumenLegajo('doc-resumen-chofer', 'doc-filter-chofer', docs);

  const filtrados = _aplicarFiltroDocs(docs, _docFiltro.chofer);

  if (docs.length === 0) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted);font-size:12px">
      No tenés documentos cargados aún. Usá el botón ＋ para subir el primero.</div>`;
    return;
  }
  if (filtrados.length === 0) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted);font-size:12px">
      Sin documentos en esta categoría.</div>`;
    return;
  }

  grid.innerHTML = filtrados.map(doc => {
    const meta = { ...(DOC_CHOFER_META[doc.doc_type] || { icon: '📄', name: doc.doc_type }), isChofer: true };
    return crearDocCard(doc, meta);
  }).join('');
}

async function cargarDocumentos() {
  const esAdmin = ['administracion', 'supervision'].includes(PERFIL_USUARIO?.roles?.name);
  const driverId = PERFIL_USUARIO?.user_id;

  if (!driverId) {
    console.error('cargarDocumentos: No hay sesión de usuario activa');
    mostrarErrorDocs();
    return;
  }

  mostrarSkeletonDocs();

  try {
    if (esAdmin) {
      const [camiones, choferes, allTruck, allDriver] = await Promise.all([
        cargarCamiones(),
        cargarTodosLosChoferes(),
        cargarAllTruckDocs(),
        cargarAllDriverDocs(),
      ]);
      _listaCamiones         = camiones;
      _listaChoferes         = choferes;
      _allTruckDocs          = allTruck;
      _allDriverDocs         = allDriver;
      _docsCamion            = [];
      _docsChofer            = [];
      _adminTruckSeleccionado  = null;
      _adminChoferSeleccionado = null;
      _renderSelectorCamiones();
      _renderSelectorChoferes();
    } else {
      const fnOnline = async () => {
        const truckId = _camionActual?.truck_id || _truckActual?.truck_id || await obtenerTruckAsignado().catch(() => null);
        const [truckDocs, driverDocs] = await Promise.all([
          truckId ? cargarTruckDocs(truckId) : Promise.resolve([]),
          cargarDriverDocs(driverId),
        ]);
        return { truckId, truckDocs, driverDocs };
      };

      const lectura = typeof obLecturaConCache === 'function'
        ? await obLecturaConCache('docs_chofer_' + driverId, fnOnline)
        : { data: await fnOnline(), deCache: false, guardadoAt: null };

      if (!lectura.data) {
        // Offline sin caché: mensaje amable, nunca pantalla rota
        _docsCamion = [];
        _docsChofer = [];
        _mostrarDocsCamionChofer(null);
        _mostrarDocsOfflineSinCache();
      } else {
        _docsCamion = lectura.data.truckDocs || [];
        _docsChofer = lectura.data.driverDocs || [];
        _mostrarDocsCamionChofer(lectura.data.truckId);
        if (lectura.deCache) mostrarBannerOffline('screen-documentos', lectura.guardadoAt);
        else quitarBannerOffline('screen-documentos');
      }
    }

    docSwitchTab(_docTabActivo || 'camion');

    const offlineBanner = document.getElementById('doc-banner-offline');
    if (offlineBanner) offlineBanner.style.display = 'none';

  } catch (err) {
    console.error('Error crítico en cargarDocumentos:', err);
    mostrarErrorDocs();
  }
}

// Offline sin caché de documentos: mensaje amable en las grillas
function _mostrarDocsOfflineSinCache() {
  const html = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted)">
    <div style="font-size:28px;margin-bottom:8px">📴</div>
    <div style="font-size:13px">Sin conexión y sin datos guardados de esta pantalla</div>
  </div>`;
  const gridC  = document.getElementById('doc-grid-camion');
  const gridCh = document.getElementById('doc-grid-chofer');
  if (gridC)  gridC.innerHTML  = html;
  if (gridCh) gridCh.innerHTML = html;
  mostrarBannerOffline('screen-documentos', null);
}

function actualizarInterfazDocs() {
  const esAdmin = ['administracion', 'supervision'].includes(PERFIL_USUARIO?.roles?.name);
  renderDocsCamion(_docsCamion);
  renderDocsChofer(_docsChofer);
  actualizarBannerAlertasDocs(_docsCamion, _docsChofer);

  const fab = document.getElementById('doc-fab');
  if (fab) {
    const puedeSubir = (_docTabActivo === 'chofer') || (_docTabActivo === 'camion' && esAdmin);
    fab.style.display = puedeSubir ? 'flex' : 'none';
  }

  const fabHeader = document.getElementById('btn-doc-header-cargar');
  if (fabHeader) fabHeader.style.display = esAdmin ? 'inline-flex' : 'none';

  const offlineBanner = document.getElementById('doc-banner-offline');
  if (offlineBanner) offlineBanner.style.display = 'none';
}

function docSwitchTab(tab) {
  _docTabActivo = tab;
  const esAdmin = PERFIL_USUARIO?.roles?.name === 'administracion';

  ['camion','chofer'].forEach(t => {
    const panel = document.getElementById(`doc-panel-${t}`);
    const tabEl = document.getElementById(`doc-tab-${t}`);
    if (panel) panel.style.display = t === tab ? 'block' : 'none';
    if (tabEl) tabEl.classList.toggle('active', t === tab);
  });

  const fab = document.getElementById('doc-fab');
  if (fab) {
    const showFab = (tab === 'chofer') || (tab === 'camion' && esAdmin);
    fab.style.display = showFab ? 'flex' : 'none';
  }

  _fabContexto = tab === 'camion' ? 'camion' : tab === 'chofer' ? 'chofer' : null;
}

function filtrarDocsCamion(filtro, btn) {
  _docFiltro.camion = filtro;
  btn.closest('.doc-filter-bar').querySelectorAll('.doc-ftab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderDocsCamion(_docsCamion);
}

function filtrarDocsChofer(filtro, btn) {
  _docFiltro.chofer = filtro;
  btn.closest('.doc-filter-bar').querySelectorAll('.doc-ftab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderDocsChofer(_docsChofer);
}

function abrirUpdateDriverDoc(docType) {
  _modalError('udd-error', '');
  const sel = document.getElementById('udd-tipo');
  if (sel && docType) {
    const opt = sel.querySelector(`option[value="${docType}"]`);
    if (opt) sel.value = docType;
  }
  openModal('modal-upload-driver-doc');
}

function abrirSubirDocChofer() {
  _modalError('udd-error', '');
  ['udd-tipo', 'udd-nro', 'udd-notes'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const venc = document.getElementById('udd-vencimiento');
  if (venc) venc.value = '';
  const box = document.getElementById('udd-file-box');
  if (box) box.textContent = '📎 Tocar para seleccionar archivo';

  const esAdmin = ['administracion', 'supervision'].includes(PERFIL_USUARIO?.roles?.name);
  const driverGroup = document.getElementById('udd-driver-group');
  if (driverGroup) driverGroup.style.display = esAdmin ? 'block' : 'none';

  if (esAdmin) {
    const selDriver = document.getElementById('udd-driver-id');
    if (selDriver) {
      selDriver.innerHTML = '<option value="">— Seleccioná un chofer —</option>';
      _listaChoferes.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.user_id;
        opt.textContent = c.full_name;
        if (_adminChoferSeleccionado?.user_id === c.user_id) opt.selected = true;
        selDriver.appendChild(opt);
      });
    }
  }

  openModal('modal-upload-driver-doc');
}

function mostrarSkeletonDocs() {
  const skelHtml = Array(4).fill('<div class="skeleton-card"></div>').join('');
  const gridC  = document.getElementById('doc-grid-camion');
  const gridCh = document.getElementById('doc-grid-chofer');
  if (gridC)  gridC.innerHTML  = skelHtml;
  if (gridCh) gridCh.innerHTML = skelHtml;
}

function mostrarErrorDocs() {
  const html = `<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--muted)">
    <div style="font-size:28px;margin-bottom:8px">⚠</div>
    <div style="font-size:13px;margin-bottom:12px">No se pudieron cargar los documentos</div>
    <button class="btn btn-ghost" onclick="cargarDocumentos()" style="font-size:11px">Reintentar</button>
  </div>`;
  const gridC  = document.getElementById('doc-grid-camion');
  const gridCh = document.getElementById('doc-grid-chofer');
  if (gridC)  gridC.innerHTML  = html;
  if (gridCh) gridCh.innerHTML = html;
}

function actualizarBannerAlertasDocs(camion, chofer) {
  const banner = document.getElementById('doc-banner-alertas');
  if (!banner) return;
  const criticos = [...camion, ...chofer].filter(d => d.status === 'vencido' || d.status === 'falta_archivo');
  if (criticos.length > 0) {
    banner.innerHTML = `${_docIcon('triangle-alert')}<span><strong>${criticos.length} documento${criticos.length > 1 ? 's' : ''} requiere${criticos.length === 1 ? '' : 'n'} atención</strong> · vencidos o sin el archivo obligatorio</span>`;
    banner.style.display = 'flex';
  } else {
    banner.style.display = 'none';
  }
}

// ─── Task 8: FAB, Upload Modals, Share ───────────────────────────────────────

function abrirFab() {
  if (_fabContexto === 'camion') {
    abrirUploadTruckDoc('');
  } else {
    abrirSubirDocChofer();
  }
}

/**
 * Abre el modal para subir documentos de camión.
 * @param {string} internalCode - Si viene vacío, permite elegir; si no, bloquea el tipo.
 */
function abrirUploadTruckDoc(internalCode = '') {
  _modalError('utd-error', '');

  // 1. Referencia al selector
  const sel = document.getElementById('utd-tipo');
  if (sel) {
    // Poblamos el select dinámicamente desde tu objeto DOC_CAMION_META
    // Esto garantiza que la lista "se despliegue" con datos actualizados
    sel.innerHTML = '<option value="" disabled selected>Seleccione tipo de documento...</option>';
    
    Object.entries(DOC_CAMION_META).forEach(([key, info]) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = `${info.icon} ${info.name}`;
      sel.appendChild(opt);
    });

    // 2. Lógica de selección
    if (internalCode) {
      sel.value = internalCode;
      sel.disabled = true; // Si viene de una card, no dejamos cambiar el tipo
    } else {
      sel.value = '';
      sel.disabled = false; // Si viene del botón "+", dejamos elegir
    }
  }

  // 3. Resetear el estado global y los inputs
  _utdInternalCode = internalCode; 
  _utdFile = null; // IMPORTANTE: Resetea el archivo anterior para evitar subidas duplicadas

  const campos = ['utd-nro', 'utd-observaciones', 'utd-vencimiento', 'utd-periodo'];
  campos.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });

  const box = document.getElementById('utd-file-box');
  if (box) box.textContent = '📎 Tocar para seleccionar archivo';

  // 4. Actualizar visibilidad de campos (Vencimiento vs Periodo)
  utdOnTipoChange();

  // 5. Selector de camión (solo admin)
  const esAdmin = ['administracion', 'supervision'].includes(PERFIL_USUARIO?.roles?.name);
  const truckGroup = document.getElementById('utd-truck-group');
  if (truckGroup) truckGroup.style.display = esAdmin ? 'block' : 'none';

  if (esAdmin) {
    const selTruck = document.getElementById('utd-truck-id');
    if (selTruck) {
      selTruck.innerHTML = '<option value="">— Seleccioná un móvil —</option>';
      _listaCamiones.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t.truck_id;
        const num = String(t.numero_interno || '?').padStart(2, '0');
        opt.textContent = `#${num} — ${t.plate} (${t.brand})`;
        if (_adminTruckSeleccionado?.truck_id === t.truck_id) opt.selected = true;
        selTruck.appendChild(opt);
      });
    }
  }

  // 6. Mostrar el modal
  openModal('modal-upload-truck-doc');
}

function utdOnTipoChange() {
  const sel = document.getElementById('utd-tipo');
  if (!sel) return;

  const tipoSeleccionado = sel.value;
  _utdInternalCode = tipoSeleccionado;

  // Obtenemos la configuración del documento o una por defecto
  const config = DOC_CAMION_META[tipoSeleccionado] || { fields: [] };
  const fields = config.fields || [];

  // Elementos de la UI
  const ui = {
    periodo: document.getElementById('utd-periodo-group'),
    venc:    document.getElementById('utd-venc-group'),
    obs:     document.getElementById('utd-obs-group')
  };

  // Lógica de visibilidad basada en el array 'fields'
  if (ui.periodo) ui.periodo.style.display = fields.includes('periodo') ? 'block' : 'none';
  if (ui.venc)    ui.venc.style.display    = fields.includes('vencimiento') ? 'block' : 'none';
  if (ui.obs)     ui.obs.style.display     = fields.includes('observaciones') ? 'block' : 'none';
}

function utdOnFileChange() {
  const input = document.getElementById('utd-file');
  const box   = document.getElementById('utd-file-box');
  if (input?.files[0] && box) box.textContent = `✅ ${input.files[0].name}`;
}

function uddOnFileChange() {
  const input = document.getElementById('udd-file');
  const box   = document.getElementById('udd-file-box');
  if (input?.files[0] && box) box.textContent = `✅ ${input.files[0].name}`;
}

async function subirDocCamion() {
  const esAdmin = ['administracion', 'supervision'].includes(PERFIL_USUARIO?.roles?.name);
  if (!esAdmin) { toast('Solo el admin puede cargar documentos del camión', 'error'); return; }

  const tipo    = document.getElementById('utd-tipo')?.value;
  const nro     = document.getElementById('utd-nro')?.value || null;
  const periodo = document.getElementById('utd-periodo')?.value || null;
  const obs     = document.getElementById('utd-observaciones')?.value || null;
  const file    = document.getElementById('utd-file')?.files?.[0] || null;

  const vencGroup    = document.getElementById('utd-venc-group');
  const vencRequerido = vencGroup && vencGroup.style.display !== 'none';
  const venc         = document.getElementById('utd-vencimiento')?.value || null;

  if (!tipo)             { _modalError('utd-error', 'Seleccioná el tipo de documento'); return; }
  if (!_utdInternalCode) { _modalError('utd-error', 'Tipo inválido'); return; }
  if (vencRequerido && !venc) { _modalError('utd-error', 'Seleccioná la fecha de vencimiento'); return; }
  if (!file)             { _modalError('utd-error', 'Seleccioná un archivo'); return; }

  const selTruck = document.getElementById('utd-truck-id');
  const truckId  = selTruck ? parseInt(selTruck.value) : null;
  if (!truckId)  { _modalError('utd-error', 'Seleccioná un móvil'); return; }

  const docType = _utdInternalCode || 'otro';

  try {
    let fileUrl = null;
    if (file) {
      const nameParts = file.name.split('.');
      const ext  = nameParts.length > 1 ? nameParts.pop() : 'bin';
      const path = `truck-${truckId}/${_utdInternalCode}-${Date.now()}.${ext}`;
      fileUrl    = await subirArchivoDoc(path, file);
    }

    await insertarTruckDoc({
      truck_id:      truckId,
      doc_type:      docType,
      internal_code: _utdInternalCode,
      doc_number:    nro,
      expiry_date:   venc || null,
      file_url:      fileUrl,
      periodo:       periodo,
      observaciones: obs,
      is_obligatorio: ['VTV','SEGURO_POLIZA','HABILITACION_RUTA','CEDULA_VERDE','MATAFUEGOS'].includes(_utdInternalCode),
      alert_days:    30,
    });

    closeModal('modal-upload-truck-doc');
    confirmarSubida(file.name, 'Documento guardado');

    _allTruckDocs = await cargarAllTruckDocs();
    if (_adminTruckSeleccionado?.truck_id === truckId) {
      _docsCamion = _allTruckDocs.filter(d => d.truck_id === truckId);
      renderDocsCamion(_docsCamion);
      actualizarBannerAlertasDocs(_docsCamion, _docsChofer);
    }
  } catch (err) {
    console.error('subirDocCamion:', err);
    _modalError('utd-error', 'Error al guardar: ' + err.message);
  }
}

async function subirDocChofer() {
  const esAdmin = ['administracion', 'supervision'].includes(PERFIL_USUARIO?.roles?.name);

  const tipo  = document.getElementById('udd-tipo')?.value;
  const nro   = document.getElementById('udd-nro')?.value   || null;
  const venc  = document.getElementById('udd-vencimiento')?.value || null;
  const notes = document.getElementById('udd-notes')?.value || null;
  const file  = document.getElementById('udd-file')?.files?.[0] || null;

  if (!tipo) { _modalError('udd-error', 'Seleccioná el tipo de documento'); return; }
  if (!file) { _modalError('udd-error', 'Seleccioná un archivo'); return; }

  let driverId;
  if (esAdmin) {
    const selDriver = document.getElementById('udd-driver-id');
    driverId = selDriver ? parseInt(selDriver.value) : null;
    if (!driverId) { _modalError('udd-error', 'Seleccioná un chofer'); return; }
  } else {
    driverId = PERFIL_USUARIO?.user_id;
    if (!driverId) { _modalError('udd-error', 'No se pudo identificar el chofer'); return; }
  }

  try {
    let fileUrl = null;
    if (file) {
      const nameParts = file.name.split('.');
      const ext  = nameParts.length > 1 ? nameParts.pop() : 'bin';
      const path = `driver-${driverId}/${tipo}-${Date.now()}.${ext}`;
      fileUrl    = await subirArchivoDoc(path, file);
    }

    await insertarDriverDoc({
      driver_id:   driverId,
      doc_type:    tipo,
      doc_number:  nro,
      expiry_date: venc || null,
      file_url:    fileUrl,
      notes:       notes,
      uploaded_by: PERFIL_USUARIO?.user_id,
    });

    closeModal('modal-upload-driver-doc');
    confirmarSubida(file.name, 'Documento guardado');

    _allDriverDocs = await cargarAllDriverDocs();
    if (esAdmin && _adminChoferSeleccionado?.user_id === driverId) {
      _docsChofer = _allDriverDocs.filter(d => d.driver_id === driverId);
      renderDocsChofer(_docsChofer);
      actualizarBannerAlertasDocs(_docsCamion, _docsChofer);
    } else if (!esAdmin) {
      _docsChofer = _allDriverDocs.filter(d => d.driver_id === driverId);
      renderDocsChofer(_docsChofer);
      actualizarBannerAlertasDocs(_docsCamion, _docsChofer);
    }
  } catch (err) {
    console.error('subirDocChofer:', err);
    _modalError('udd-error', 'Error al guardar: ' + err.message);
  }
}

async function compartirDoc(storagePath, titulo, event) {
  if (event) event.stopPropagation();
  try {
    toast('Generando link seguro...', 'info');
    const signedUrl = await obtenerSignedUrl(storagePath);

    if (navigator.share) {
      await navigator.share({ title: titulo, url: signedUrl });
    } else {
      // Fallback: bottom sheet
      const sheet = document.createElement('div');
      sheet.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:999;display:flex;align-items:flex-end;justify-content:center';
      const safeTitle  = _escHtml(titulo);
      const waUrl      = 'https://wa.me/?text=' + encodeURIComponent(signedUrl);
      const safeSignedUrl = _escHtml(signedUrl);
      sheet.innerHTML = `
        <div style="background:var(--card);border-radius:14px 14px 0 0;padding:20px;width:100%;max-width:480px">
          <div style="font-size:13px;font-weight:700;margin-bottom:16px;text-align:center">${safeTitle}</div>
          <a href="${_escHtml(waUrl)}" target="_blank"
             style="display:flex;align-items:center;gap:12px;padding:14px;background:rgba(37,211,102,0.1);border-radius:8px;text-decoration:none;color:var(--text);margin-bottom:8px">
            <span style="font-size:22px">📱</span>
            <div><div style="font-weight:700;font-size:13px">WhatsApp</div><div style="font-size:11px;color:var(--muted)">Enviar por WhatsApp</div></div>
          </a>
          <a href="${safeSignedUrl}" target="_blank"
             style="display:flex;align-items:center;gap:12px;padding:14px;background:var(--bg);border-radius:8px;text-decoration:none;color:var(--text);margin-bottom:16px">
            <span style="font-size:22px">🔗</span>
            <div><div style="font-weight:700;font-size:13px">Ver archivo</div><div style="font-size:11px;color:var(--muted)">Abrir en pantalla completa</div></div>
          </a>
          <button onclick="this.closest('[style*=fixed]').remove()"
            class="btn btn-ghost" style="width:100%;font-size:13px">Cancelar</button>
        </div>`;
      document.body.appendChild(sheet);
      sheet.addEventListener('click', e => { if (e.target === sheet) sheet.remove(); });
    }
  } catch (err) {
    console.error('compartirDoc:', err);
    toast('Error al generar el link', 'error');
  }
}

/**
 * Abre un documento usando el visor nativo del dispositivo.
 * @param {string} url - La URL pública del archivo en Supabase Storage
 */
function abrirDocumentoChofer(url) {
  if (!url || url === 'null' || url === 'undefined') {
    toast('El archivo físico no está disponible para este documento.', 'error');
    return;
  }
  
  // El '_blank' fuerza al navegador móvil a abrir su visor nativo o una nueva pestaña
  window.open(url, '_blank', 'noopener,noreferrer');
}

function abrirModalTotalGenerado() {
  const _esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const remitos = _rendRemitosActuales || [];

  const montoR = r => (r.pago_1_monto||0) + (r.pago_2_monto||0);
  const totalGen = remitos.reduce((s,r)=>s+montoR(r),0);

  const acc = { efectivo:0, transferencia:0, tarjeta:0, app:0 };
  const cnt = { efectivo:0, transferencia:0, tarjeta:0, app:0 };
  remitos.forEach(r => {
    ['1','2'].forEach(i => {
      const m = r['pago_'+i+'_metodo'];
      const v = r['pago_'+i+'_monto'] || 0;
      if (m && acc.hasOwnProperty(m)) { acc[m] += v; if (v>0) cnt[m]++; }
    });
  });

  const tituloEl = document.getElementById('modal-desglose-titulo');
  if (tituloEl) tituloEl.textContent = `💰 Total generado · $${_AR(totalGen)}`;

  const body = document.getElementById('modal-desglose-body');
  if (!body) return;

  const pctBar = (label, monto, count, color) => {
    const pct = totalGen>0 ? Math.round(monto/totalGen*100) : 0;
    return `<div style="margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px">
        <span style="color:var(--text)">${label} <span style="color:var(--muted);font-size:10px">(${count})</span></span>
        <span style="font-family:'DM Mono';color:${color};font-weight:600">$${_AR(monto)} <span style="color:var(--muted);font-weight:400">(${pct}%)</span></span>
      </div>
      <div style="height:5px;background:var(--border);border-radius:3px;overflow:hidden">
        <div style="width:${pct}%;height:100%;background:${color}"></div>
      </div>
    </div>`;
  };

  const sorted = [...remitos].sort((a,b)=>montoR(b)-montoR(a));
  const rowsRem = sorted.length === 0
    ? '<div style="color:var(--muted);text-align:center;padding:16px;font-size:12px">No hay servicios registrados en el período</div>'
    : sorted.map(r => {
        const fecha = (r.created_at_device||'').slice(5,10).replace('-','/');
        return '<div class="modal-desglose-row" style="grid-template-columns:60px 1fr 90px">'
          + '<span style="color:var(--muted);font-size:11px">' + fecha + '</span>'
          + '<span style="color:var(--amber);font-weight:600;font-size:11px">' + _esc(r.nro_remito||'—') + '</span>'
          + '<span style="color:var(--green);font-weight:600;font-size:11px;text-align:right">$' + _AR(montoR(r)) + '</span>'
          + '</div>';
      }).join('');

  body.innerHTML = `
    <div style="background:var(--card);border:1px solid var(--amber);border-radius:8px;padding:12px;margin-bottom:14px;text-align:center">
      <div style="color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px">Total facturado</div>
      <div style="color:var(--amber);font-weight:700;font-size:22px;font-family:'Bebas Neue'">$${_AR(totalGen)}</div>
      <div style="color:var(--muted);font-size:10px;margin-top:2px">${remitos.length} servicios</div>
    </div>

    <div style="margin-bottom:6px;font-size:11px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Desglose por método</div>
    <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:12px;margin-bottom:14px">
      ${pctBar('💵 Efectivo',       acc.efectivo,      cnt.efectivo,      'var(--green)')}
      ${pctBar('📲 Transferencia',  acc.transferencia, cnt.transferencia, 'var(--blue)')}
      ${pctBar('💳 Tarjeta',        acc.tarjeta,       cnt.tarjeta,       'var(--purple)')}
      ${pctBar('📱 App',            acc.app,           cnt.app,           'var(--amber)')}
    </div>

    <div style="margin-bottom:6px;font-size:11px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Servicios ordenados por monto (${remitos.length})</div>
    <div style="border:1px solid var(--border);border-radius:7px;overflow:hidden">${rowsRem}</div>
  `;

  openModal('modal-desglose-pago');
}

// Estado del historial del modal Km: plegado al abrir, semanas abiertas al desplegar
let _kmHistExpandido = false;
let _kmSemAbiertas = new Set();

function _kmFilaJornadaHTML(j, srvPorLog) {
  const _esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const km = Math.max(0, (j.km_final||0) - (j.km_inicio||0));
  const abierta = j.km_final == null;
  const fecha = j.log_date || '—';
  const plate = j.trucks?.plate || (j.truck_id ? '#'+j.truck_id : '—');
  const srvs = srvPorLog[j.log_id] || 0;
  return '<div class="modal-desglose-row" style="grid-template-columns:76px 1fr 60px 90px">'
    + '<span style="color:var(--muted);font-size:11px">' + _esc(fecha) + '</span>'
    + '<span style="color:var(--amber);font-weight:600;font-size:11px">' + _esc(plate) + (abierta?' <span style="color:var(--amber);font-size:9px">(abierta)</span>':'') + '</span>'
    + '<span style="color:var(--muted);font-size:11px;text-align:right">' + (srvs ? srvs + ' srv' : '—') + '</span>'
    + '<span style="color:var(--text);font-weight:600;font-size:11px;text-align:right">' + (abierta?'—':km.toLocaleString('es-AR')+' km') + '</span>'
    + '</div>';
}

function _kmToggleSemana(clave) {
  if (_kmSemAbiertas.has(clave)) _kmSemAbiertas.delete(clave);
  else _kmSemAbiertas.add(clave);
  _kmRenderModal();
}

function _kmVerHistorial() {
  _kmHistExpandido = true;
  _kmRenderModal();
}

function _kmRenderModal() {
  const logs = _rendLogsActuales || [];
  const remitos = _rendRemitosActuales || [];

  // Servicios por jornada (remitos no anulados vinculados al log)
  const srvPorLog = {};
  remitos.forEach(r => {
    if (!r.log_id || r.status === 'anulado') return;
    srvPorLog[r.log_id] = (srvPorLog[r.log_id] || 0) + 1;
  });

  const totalKm = logs.reduce((s,j)=>s+Math.max(0,(j.km_final||0)-(j.km_inicio||0)),0);
  const totalServicios = remitos.filter(r => r.status !== 'anulado').length;

  const tituloEl = document.getElementById('modal-desglose-titulo');
  if (tituloEl) tituloEl.textContent = `🚛 Km recorridos · ${totalKm.toLocaleString('es-AR')} km`;

  const body = document.getElementById('modal-desglose-body');
  if (!body) return;

  const sorted = [...logs].sort((a,b)=>(b.log_date||'').localeCompare(a.log_date||''));

  let listaHTML = '';
  let botonHTML = '';

  if (!sorted.length) {
    listaHTML = '<div style="color:var(--muted);text-align:center;padding:16px;font-size:12px">No hay jornadas registradas en el período</div>';
  } else if (!_kmHistExpandido) {
    // ── Vista compacta: últimas 7 jornadas ──
    const VISIBLES = 7;
    listaHTML = sorted.slice(0, VISIBLES).map(j => _kmFilaJornadaHTML(j, srvPorLog)).join('');
    const restantes = sorted.length - VISIBLES;
    if (restantes > 0) {
      botonHTML = `<button onclick="_kmVerHistorial()" style="display:block;width:100%;margin-top:12px;padding:11px;background:var(--amber-lo);border:1px solid rgba(245,166,35,0.35);color:var(--amber);border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;text-align:center;font-family:inherit">📜 Ver historial completo (${restantes} jornada${restantes === 1 ? '' : 's'} más)</button>`;
    }
  } else {
    // ── Historial completo: agrupado por semana (Lun-Dom) con subtotales ──
    const semanas = new Map(); // lunes ISO -> jornadas
    sorted.forEach(j => {
      const lunes = j.log_date ? _gLunesDe(j.log_date) : 'sin-fecha';
      if (!semanas.has(lunes)) semanas.set(lunes, []);
      semanas.get(lunes).push(j);
    });
    // La semana más reciente arranca abierta la primera vez
    if (!_kmSemAbiertas.size && semanas.size) _kmSemAbiertas.add([...semanas.keys()][0]);

    listaHTML = [...semanas.entries()].map(([lunes, js]) => {
      const abierta = _kmSemAbiertas.has(lunes);
      const kmSem = js.reduce((s,j)=>s+Math.max(0,(j.km_final||0)-(j.km_inicio||0)),0);
      const srvSem = js.reduce((s,j)=>s+(srvPorLog[j.log_id]||0),0);
      const rango = lunes === 'sin-fecha' ? 'Sin fecha' : `Semana ${_gDDbarraMM(lunes)} – ${_gDDbarraMM(_gSumarDias(lunes, 6))}`;
      const head = `<div onclick="_kmToggleSemana('${lunes}')" style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:var(--bg-darker);font-size:10px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.8px;border-bottom:1px solid var(--border);cursor:pointer">
        <span><span style="color:var(--muted2);margin-right:6px">${abierta ? '▾' : '▸'}</span>${rango} · ${js.length} jornada${js.length === 1 ? '' : 's'}${srvSem ? ` · ${srvSem} srv` : ''}</span>
        <span style="color:var(--amber);font-size:11px;letter-spacing:0">${kmSem.toLocaleString('es-AR')} km</span>
      </div>`;
      return head + (abierta ? js.map(j => _kmFilaJornadaHTML(j, srvPorLog)).join('') : '');
    }).join('');
  }

  body.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px">
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Jornadas</div>
        <div style="color:var(--amber);font-weight:700;font-size:14px">${logs.length}</div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Kilómetros</div>
        <div style="color:var(--text);font-weight:700;font-size:14px">${totalKm.toLocaleString('es-AR')}</div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Servicios</div>
        <div style="color:var(--green);font-weight:700;font-size:14px">${totalServicios.toLocaleString('es-AR')}</div>
      </div>
    </div>
    <div style="margin-bottom:6px;font-size:11px;color:var(--muted);font-weight:600">${_kmHistExpandido ? `Historial completo (${logs.length})` : 'Últimas jornadas'}</div>
    <div style="border:1px solid var(--border);border-radius:7px;overflow:hidden">${listaHTML}</div>
    ${botonHTML}
  `;
}

function abrirModalKmRecorridos() {
  _kmHistExpandido = false;
  _kmSemAbiertas = new Set();
  _kmRenderModal();
  openModal('modal-desglose-pago');
}

function abrirModalPendienteRendir() {
  const _esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const remitos   = _rendRemitosActuales || [];
  const rendicion = _rendRendicionActuales || [];

  const getEf = r => (r.pago_1_metodo==='efectivo'?(r.pago_1_monto||0):0) + (r.pago_2_metodo==='efectivo'?(r.pago_2_monto||0):0);
  const cobradosEf = remitos.filter(r => r.pago_1_metodo === 'efectivo' || r.pago_2_metodo === 'efectivo');
  const totalCobrado = cobradosEf.reduce((s,r)=>s+getEf(r),0);
  const totalRendido = rendicion.reduce((s,r)=>s+(r.efectivo_declarado||0),0);
  const pendiente = Math.max(0, totalCobrado - totalRendido);

  const tituloEl = document.getElementById('modal-desglose-titulo');
  if (tituloEl) tituloEl.textContent = `⚠ Pendiente de rendir · $${_AR(pendiente)}`;

  const body = document.getElementById('modal-desglose-body');
  if (!body) return;

  const rowsCobrado = cobradosEf.length === 0
    ? '<div style="color:var(--muted);text-align:center;padding:12px;font-size:11px">No hay cobros en efectivo</div>'
    : [...cobradosEf].sort((a,b)=>(b.created_at_device||'').localeCompare(a.created_at_device||'')).map(r => {
        const fecha = (r.created_at_device||'').slice(5,10).replace('-','/');
        return '<div class="modal-desglose-row" style="grid-template-columns:60px 1fr 90px">'
          + '<span style="color:var(--muted);font-size:11px">' + fecha + '</span>'
          + '<span style="color:var(--amber);font-weight:600;font-size:11px">' + _esc(r.nro_remito||'—') + '</span>'
          + '<span style="color:var(--green);font-weight:600;font-size:11px;text-align:right">+$' + _AR(getEf(r)) + '</span>'
          + '</div>';
      }).join('');

  const rowsRend = rendicion.length === 0
    ? '<div style="color:var(--muted);text-align:center;padding:12px;font-size:11px">No hay rendiciones registradas</div>'
    : [...rendicion].sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||'')).map(r => {
        const fecha = (r.fecha||'').slice(5,10).replace('-','/');
        return '<div class="modal-desglose-row" style="grid-template-columns:60px 1fr 90px">'
          + '<span style="color:var(--muted);font-size:11px">' + fecha + '</span>'
          + '<span style="color:var(--text);font-size:11px">Rendición</span>'
          + '<span style="color:var(--blue);font-weight:600;font-size:11px;text-align:right">−$' + _AR(r.efectivo_declarado||0) + '</span>'
          + '</div>';
      }).join('');

  body.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px">
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Cobrado ef.</div>
        <div style="color:var(--green);font-weight:700;font-size:14px">+$${_AR(totalCobrado)}</div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Rendido</div>
        <div style="color:var(--blue);font-weight:700;font-size:14px">−$${_AR(totalRendido)}</div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Pendiente</div>
        <div style="color:${pendiente>0?'var(--red)':'var(--green)'};font-weight:700;font-size:14px">$${_AR(pendiente)}</div>
      </div>
    </div>

    <div style="background:var(--card);border:1px solid ${pendiente>0?'var(--red)':'var(--green)'};border-radius:8px;padding:12px;margin-bottom:14px;text-align:center">
      <div style="color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px">= Pendiente de rendir</div>
      <div style="color:${pendiente>0?'var(--red)':'var(--green)'};font-weight:700;font-size:22px;font-family:'Bebas Neue'">$${_AR(pendiente)}</div>
    </div>

    <div style="margin-bottom:6px;font-size:11px;color:var(--green);font-weight:600">+ Cobrado en efectivo (${cobradosEf.length})</div>
    <div style="border:1px solid var(--border);border-radius:7px;overflow:hidden;margin-bottom:14px">${rowsCobrado}</div>

    <div style="margin-bottom:6px;font-size:11px;color:var(--blue);font-weight:600">− Rendiciones (${rendicion.length})</div>
    <div style="border:1px solid var(--border);border-radius:7px;overflow:hidden">${rowsRend}</div>
  `;

  openModal('modal-desglose-pago');
}

function _cashCollectionLines(r, addons) {
  const cash=[1,2].reduce((sum,n)=>sum+(r['pago_'+n+'_metodo']==='efectivo'?Number(r['pago_'+n+'_monto'])||0:0),0);
  const lines=[];
  for(const [key,label] of [['tolls','Peaje'],['excesses','Excedente']]) {
    for(const item of addons?.[key] || []) if(['cash','efectivo'].includes(item.customer_payment_method) && Number(item.total_amount)>0) lines.push({type:label,amount:Number(item.total_amount)});
  }
  if(!lines.length && addons && !(addons.tolls?.length || addons.excesses?.length)) {
    const otherPayment=[1,2].some(n=>r['pago_'+n+'_metodo'] && r['pago_'+n+'_metodo']!=='efectivo' && Number(r['pago_'+n+'_monto'])>0);
    if(!otherPayment) for(const [key,type] of [['imp_peaje','Peaje'],['imp_excedente','Excedente']]) if(Number(r[key])>0) lines.push({type,amount:Number(r[key])});
  }
  const allocated=lines.reduce((sum,line)=>sum+line.amount,0);
  // Nunca atribuir arbitrariamente un pago mixto histórico a un concepto.
  if(allocated>cash+0.01) return [{type:'Sin desglose histórico',amount:cash}];
  if(cash>allocated+0.01) lines.push({type:addons?'Sin desglose histórico':'Detalle no disponible',amount:cash-allocated});
  return lines;
}
let _cashDetailRequest=0;
async function _loadCashCollectionRows(remitos) {
  const request=++_cashDetailRequest;
  const results=[];
  for(let offset=0;offset<remitos.length;offset+=6) {
    results.push(...await Promise.all(remitos.slice(offset,offset+6).map(async r=>{
      try { const {data,error}=await _db.rpc('get_driver_remito_addons_v2',{p_remito_id:Number(r.remito_id)}); return {r,addons:error?null:data}; }
      catch { return {r,addons:null}; }
    })));
  }
  if(request!==_cashDetailRequest) return;
  const host=document.getElementById('cash-collection-rows'); if(!host) return;
  const esc=value=>String(value??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  host.innerHTML=results.flatMap(({r,addons})=>_cashCollectionLines(r,addons).map(line=>
    '<div class="cash-collection-row"><span>'+esc(_jhistFecha(_rendFechaLocal(r.created_at_device)))+'</span><span>'+esc(r.daily_logs?.trucks?.plate||'—')+'</span><span>'+esc(line.type)+'</span><strong>+$'+_AR(line.amount)+'</strong></div>'
  )).join('') || '<div class="cash-collection-row">Sin cobros en efectivo</div>';
}

function abrirModalDesgloseEfectivo() {
  const _esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const remitos   = _rendRemitosActuales || [];
  const fuel      = _rendFuelActuales || [];
  const rendicion = _rendRendicionActuales || [];

  const cobradosEf = remitos.filter(r => r.pago_1_metodo === 'efectivo' || r.pago_2_metodo === 'efectivo');
  const getEf = r => (r.pago_1_metodo==='efectivo'?(r.pago_1_monto||0):0) + (r.pago_2_metodo==='efectivo'?(r.pago_2_monto||0):0);
  const totalCobrado = cobradosEf.reduce((s,r)=>s+getEf(r),0);

  const truckIds = _rendTruckIdsActuales || new Set();
  const fuelEfectivo = fuel.filter(f =>
    f.payment_method === 'efectivo' && (truckIds.size === 0 || truckIds.has(f.truck_id))
  );
  const totalCombustible = fuelEfectivo.reduce((s,f)=>s+(f.total_cost||0),0);
  const cargasFuel = [...fuelEfectivo].sort((a,b)=>(b.fuel_date||'').localeCompare(a.fuel_date||''));

  const gastosExtra = rendicion.filter(r => (r.gastos_extra||0) > 0);
  const totalGastosExtra = gastosExtra.reduce((s,r)=>s+(r.gastos_extra||0),0);

  const neto = Math.max(0, totalCobrado - totalCombustible - totalGastosExtra);

  const tituloEl = document.getElementById('modal-desglose-titulo');
  if (tituloEl) tituloEl.textContent = `💵 Efectivo en mano · $${_AR(neto)}`;

  const body = document.getElementById('modal-desglose-body');
  if (!body) return;

  const rowsCobrado = '<div id="cash-collection-rows" aria-live="polite"><div class="cash-collection-row">Cargando cobros…</div></div>';

  const rowsFuel = cargasFuel.length === 0
    ? '<div style="color:var(--muted);text-align:center;padding:12px;font-size:11px">Sin cargas de combustible</div>'
    : cargasFuel.map(f => {
        const fecha = (f.fuel_date||'').slice(5,10).replace('-','/');
        return '<div class="modal-desglose-row" style="grid-template-columns:60px 1fr 90px">'
          + '<span style="color:var(--muted);font-size:11px">' + fecha + '</span>'
          + '<span style="color:var(--text);font-size:11px">⛽ ' + _L(f.liters) + ' L</span>'
          + '<span style="color:var(--red);font-weight:600;font-size:11px;text-align:right">−$' + _AR(f.total_cost||0) + '</span>'
          + '</div>';
      }).join('');

  const rowsExtra = gastosExtra.length === 0
    ? '<div style="color:var(--muted);text-align:center;padding:12px;font-size:11px">Sin gastos extra registrados</div>'
    : gastosExtra.map(r => {
        const fecha = (r.fecha||'').slice(5,10).replace('-','/');
        return '<div class="modal-desglose-row" style="grid-template-columns:60px 1fr 90px">'
          + '<span style="color:var(--muted);font-size:11px">' + fecha + '</span>'
          + '<span style="color:var(--text);font-size:11px">' + _esc(r.motivo_extra || 'Sin motivo') + '</span>'
          + '<span style="color:var(--red);font-weight:600;font-size:11px;text-align:right">−$' + _AR(r.gastos_extra||0) + '</span>'
          + '</div>';
      }).join('');

  body.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px">
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Cobrado</div>
        <div style="color:var(--green);font-weight:700;font-size:14px">+$${_AR(totalCobrado)}</div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Comb. efectivo</div>
        <div style="color:var(--red);font-weight:700;font-size:14px">−$${_AR(totalCombustible)}</div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Gastos extra</div>
        <div style="color:var(--red);font-weight:700;font-size:14px">−$${_AR(totalGastosExtra)}</div>
      </div>
    </div>

    <div style="background:var(--card);border:1px solid ${neto>=0?'var(--green)':'var(--red)'};border-radius:8px;padding:12px;margin-bottom:14px;text-align:center">
      <div style="color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:4px">= Efectivo en mano</div>
      <div style="color:${neto>=0?'var(--green)':'var(--red)'};font-weight:700;font-size:22px;font-family:'Bebas Neue'">$${_AR(neto)}</div>
    </div>

    <div style="margin-bottom:6px;font-size:11px;color:var(--green);font-weight:600">+ Cobrado en efectivo (${cobradosEf.length})</div>
    <div style="border:1px solid var(--border);border-radius:7px;overflow:hidden;margin-bottom:14px">${rowsCobrado}</div>

    <div style="margin-bottom:6px;font-size:11px;color:var(--red);font-weight:600">− Combustible en efectivo (${cargasFuel.length})</div>
    <div style="border:1px solid var(--border);border-radius:7px;overflow:hidden;margin-bottom:14px">${rowsFuel}</div>

    <div style="margin-bottom:6px;font-size:11px;color:var(--red);font-weight:600">− Gastos extra (${gastosExtra.length})</div>
    <div style="border:1px solid var(--border);border-radius:7px;overflow:hidden">${rowsExtra}</div>
  `;

  openModal('modal-desglose-pago');
  _loadCashCollectionRows([...cobradosEf].sort((a,b)=>(b.created_at_device||'').localeCompare(a.created_at_device||'')));
}

function abrirModalDesglosePago(tipo) {
  const _esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const remitos  = _rendRemitosActuales || [];
  const filtrados = remitos.filter(r => r.pago_1_metodo === tipo || r.pago_2_metodo === tipo);
  const getMonto  = r => (r.pago_1_metodo===tipo ? (r.pago_1_monto||0) : 0) +
                         (r.pago_2_metodo===tipo ? (r.pago_2_monto||0) : 0);

  const totalMonto    = filtrados.reduce((s, r) => s + getMonto(r), 0);
  const totalPeajes   = filtrados.reduce((s, r) => s + (r.imp_peaje||0), 0);
  const totalExcedente= filtrados.reduce((s, r) => s + (r.imp_excedente||0), 0);
  const totalOtros    = filtrados.reduce((s, r) => s + (r.imp_otros||0), 0);
  const totalServBase = Math.max(0, totalMonto - totalPeajes - totalExcedente - totalOtros);

  const icono = tipo === 'efectivo' ? '💵' : '📲';
  const label = tipo === 'efectivo' ? 'Efectivo en mano' : 'Transferencias';
  const color = tipo === 'efectivo' ? 'var(--green)' : 'var(--blue)';

  const tituloEl = document.getElementById('modal-desglose-titulo');
  if (tituloEl) tituloEl.textContent = `${icono} ${label} · $${_AR(totalMonto)}`;

  const body = document.getElementById('modal-desglose-body');
  if (!body) return;

  const rowsHtml = filtrados.length === 0
    ? '<div style="color:var(--muted);text-align:center;padding:16px;font-size:12px">Sin cobros en este período</div>'
    : filtrados.map(r => {
        const fecha = (r.created_at_device||'').slice(5,10).replace('-','/');
        const monto = getMonto(r);
        return '<div class="modal-desglose-row">'
          + '<span style="color:var(--muted);font-size:11px">' + fecha + '</span>'
          + '<span style="color:var(--amber);font-weight:600;font-size:11px">' + _esc(r.nro_remito||'—') + '</span>'
          + '<span style="color:var(--text);font-size:11px;font-family:\'DM Mono\'">' + _esc(r.patente||'—') + '</span>'
          + '<span class="desktop-only" style="color:var(--muted);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + _esc(r.origen||'—') + '</span>'
          + '<span class="desktop-only" style="color:var(--muted);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + _esc(r.destino||'—') + '</span>'
          + '<span style="color:' + color + ';font-weight:600;font-size:11px">$' + _AR(monto) + '</span>'
          + '</div>';
      }).join('');

  body.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:14px">
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Servicio</div>
        <div style="color:${color};font-weight:700;font-size:14px">$${_AR(totalServBase)}</div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Peajes</div>
        <div style="color:var(--amber);font-weight:700;font-size:14px">$${_AR(totalPeajes)}</div>
      </div>
      <div style="background:var(--card);border:1px solid var(--border);border-radius:7px;padding:10px;text-align:center">
        <div style="color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px">Excedente</div>
        <div style="color:var(--amber);font-weight:700;font-size:14px">$${_AR(totalExcedente)}</div>
      </div>
    </div>
    <div style="border:1px solid var(--border);border-radius:7px;overflow:hidden">
      <div class="modal-desglose-header">
        <span>Fecha</span>
        <span>N° Servicio</span>
        <span>Patente</span>
        <span class="desktop-only">Origen</span>
        <span class="desktop-only">Destino</span>
        <span>Monto</span>
      </div>
      ${rowsHtml}
    </div>
    <div style="color:var(--muted2);font-size:10px;text-align:right;margin-top:8px">${filtrados.length} servicios · período activo</div>
  `;

  openModal('modal-desglose-pago');
}



















// --- PWA OFFLINE BANNER ---
function _pwaBanner(msg, tipo) {
  let el = document.getElementById('_pwa_banner');
  if (!el) {
    el = document.createElement('div');
    el.id = '_pwa_banner';
    el.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;padding:10px 16px;font-size:13px;font-weight:700;text-align:center;transition:opacity 0.4s';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.background = tipo === 'ok' ? '#4ade80' : '#f97316';
  el.style.color = '#000';
  el.style.opacity = '1';
  clearTimeout(el._t);
  if (tipo === 'ok') el._t = setTimeout(() => { el.style.opacity = '0'; }, 3000);
}
window.addEventListener('offline', () => _pwaBanner('Sin conexión — los datos no se actualizarán hasta recuperar señal.', 'warn'));
window.addEventListener('online',  () => _pwaBanner('Conexión recuperada.', 'ok'));

// ═══════════════════════════════════════════════════════════════
//  REPORTE DE INCIDENTES (chofer + admin)
// ═══════════════════════════════════════════════════════════════

const _INC_TIPO_INFO = {
  accidente: { ico: '💥', label: 'Accidente' },
  averia:    { ico: '🔧', label: 'Avería' },
  multa:     { ico: '📄', label: 'Multa' },
  robo:      { ico: '🚨', label: 'Robo' },
  otro:      { ico: '❓', label: 'Otro' },
};

let _incTipoSel   = null;   // 'accidente' | 'averia' | 'multa' | 'robo' | 'otro'
let _incSevSel    = null;   // 'leve' | 'moderado' | 'grave'
let _incFotos     = [];     // File[] nuevas (hasta 3 en total junto con las existentes)
let _incFotosExist = [];    // string[] URLs ya subidas (solo en modo edición)
let _incEditId    = null;   // incident_id en edición (null = creación)
let _incLogId     = null;   // log_id vinculado (puede ser TMP-* o null)
let _incDriverId  = null;   // chofer al que se le carga el incidente
let _incDesdeAdmin = false; // abierto desde el detalle de jornada del admin

// Abre el modal. Sin args → chofer (usa su jornada activa si hay).
// Con logId/driverId → admin cargando un incidente sobre una jornada puntual.
// Con incidente (fila de incidents) → admin editando un incidente existente.
function abrirModalIncidente(opts = {}) {
  const { logId = null, driverId = null, contexto = null, incidente = null } = opts;

  // Reset del estado y la UI
  _incTipoSel = null;
  _incSevSel  = null;
  _incFotos   = [];
  _incFotosExist = [];
  _incEditId  = null;
  document.querySelectorAll('#inc-tipos .inc-tipo').forEach(el => el.classList.remove('sel'));
  document.querySelectorAll('#inc-sev .inc-sev-op').forEach(el => el.classList.remove('sel'));
  const desc = document.getElementById('inc-descripcion');
  const ubic = document.getElementById('inc-ubicacion');
  const finp = document.getElementById('inc-foto-input');
  if (desc) desc.value = '';
  if (ubic) ubic.value = '';
  if (finp) finp.value = '';
  _modalError('inc-error', '');
  const btn = document.getElementById('inc-btn-enviar');
  if (btn) { btn.textContent = 'Enviar reporte'; btn.disabled = false; btn.style.opacity = '1'; }
  const titulo = document.querySelector('#modal-incidente h3');
  if (titulo) titulo.textContent = '⚠ Reportar incidente';

  const sub = document.getElementById('inc-sub');
  const ctx = document.getElementById('inc-ctx');

  if (incidente) {
    // ── Admin: edición de un incidente existente ──
    _incDesdeAdmin = true;
    _incEditId     = incidente.incident_id;
    _incLogId      = logId || _jadminIncCtx?.logId || null;
    _incDriverId   = driverId || null;
    _incTipoSel    = incidente.type || null;
    _incSevSel     = incidente.severity || null;
    _incFotosExist = Array.isArray(incidente.photo_urls) ? [...incidente.photo_urls] : [];
    if (desc) desc.value = incidente.description || '';
    if (ubic) ubic.value = incidente.location || '';
    if (_incTipoSel) document.querySelector(`#inc-tipos .inc-tipo[data-tipo="${_incTipoSel}"]`)?.classList.add('sel');
    if (_incSevSel)  document.querySelector(`#inc-sev .inc-sev-op[data-sev="${_incSevSel}"]`)?.classList.add('sel');
    if (titulo) titulo.textContent = '✏ Editar incidente';
    if (btn) btn.textContent = 'Guardar cambios';
    if (sub) sub.textContent = contexto || _jadminIncCtx?.contexto || 'Incidente registrado';
    if (ctx) ctx.innerHTML = `Estás <strong>editando</strong> un incidente ya registrado. Los cambios se guardan al confirmar.`;
    _incRenderFotos();
    openModal('modal-incidente');
    return;
  }

  _incRenderFotos();

  if (logId) {
    // ── Admin: jornada y chofer prefijados ──
    _incDesdeAdmin = true;
    _incLogId      = logId;
    _incDriverId   = driverId || null;
    if (sub) sub.textContent = contexto || 'Jornada seleccionada';
    if (ctx) ctx.innerHTML = `Se va a registrar en la <strong>jornada seleccionada</strong>, a nombre del <strong>chofer de esa jornada</strong>.`;
  } else {
    // ── Chofer: usa su jornada activa si hay (puede ser TMP-* offline) ──
    _incDesdeAdmin = false;
    _incDriverId   = USUARIO_ACTUAL?.id || null;
    const j = _jornadasAbiertasCache?.[0] || (_jornadaActivaLocal?.log_id ? _jornadaActivaLocal : null);
    _incLogId = j?.log_id || null;
    const patente = j?.trucks?.plate || j?.patente || '';
    const movil   = j?.trucks?.numero_interno ? `Móvil ${j.trucks.numero_interno}` : (patente || '');
    if (sub) {
      sub.textContent = j
        ? [movil, 'Jornada de hoy', PERFIL_USUARIO?.full_name].filter(Boolean).join(' · ')
        : 'Sin jornada abierta';
    }
    if (ctx) {
      ctx.innerHTML = j
        ? `Se va a registrar con ${movil ? `el <strong>${_escHtml(movil.toLowerCase())}</strong> y ` : ''}tu <strong>jornada de hoy</strong>.`
        : `No tenés jornada abierta: se registra igual, <strong>sin vínculo</strong> a una jornada.`;
    }
  }

  openModal('modal-incidente');
}

function incElegirTipo(tipo, el) {
  _incTipoSel = tipo;
  document.querySelectorAll('#inc-tipos .inc-tipo').forEach(e => e.classList.remove('sel'));
  if (el) el.classList.add('sel');
  _modalError('inc-error', '');
}

function incElegirSev(sev, el) {
  _incSevSel = sev;
  document.querySelectorAll('#inc-sev .inc-sev-op').forEach(e => e.classList.remove('sel'));
  if (el) el.classList.add('sel');
  _modalError('inc-error', '');
}

function incAgregarFoto(input) {
  const file = input?.files?.[0];
  if (!file) return;
  if (_incFotosExist.length + _incFotos.length >= 3) { toast('Máximo 3 fotos por incidente', 'error'); input.value = ''; return; }
  _incFotos.push(file);
  input.value = '';
  _incRenderFotos();
}

function incQuitarFoto(i) {
  _incFotos.splice(i, 1);
  _incRenderFotos();
}

// Quita una foto YA subida (modo edición) — se descarta del array final al guardar
function incQuitarFotoExist(i) {
  _incFotosExist.splice(i, 1);
  _incRenderFotos();
}

function _incRenderFotos() {
  const mini = document.getElementById('inc-foto-mini');
  const add  = document.getElementById('inc-foto-add');
  if (!mini) return;
  const total = _incFotosExist.length + _incFotos.length;
  if (!total) {
    mini.style.display = 'none';
    mini.innerHTML = '';
  } else {
    mini.style.display = 'flex';
    const existentes = _incFotosExist.map((url, i) => `
      <div class="inc-mini">
        <img src="${_escHtml(url)}" alt="Foto ${i + 1}">
        <button type="button" onclick="incQuitarFotoExist(${i})" title="Quitar foto">×</button>
      </div>`).join('');
    const nuevas = _incFotos.map((f, i) => `
      <div class="inc-mini">
        <img src="${URL.createObjectURL(f)}" alt="Foto nueva ${i + 1}">
        <button type="button" onclick="incQuitarFoto(${i})" title="Quitar foto">×</button>
      </div>`).join('');
    mini.innerHTML = existentes + nuevas;
  }
  if (add) add.style.display = total >= 3 ? 'none' : '';
}

// Insert online compartido: sube las fotos al bucket 'remitos' y hace el
// insert en incidents. El handler del outbox usa el mismo shape de payload
// (las fotos viajan como blobs foto_0..foto_2 y se suben recién al sincronizar).
async function _insertarIncidente(payload, fotos = []) {
  const incidente = { ...payload };
  const urls = [];
  for (let i = 0; i < fotos.length; i++) {
    const nombre = `incidente_${Date.now()}_${i}.jpg`;
    const { error: ue } = await _db.storage.from('remitos').upload(nombre, fotos[i], { upsert: true });
    if (ue) throw new Error('No se pudo subir una foto: ' + ue.message);
    urls.push(_db.storage.from('remitos').getPublicUrl(nombre).data.publicUrl);
  }
  if (urls.length) incidente.photo_urls = urls;
  const { error } = await _db.from('incidents').insert(incidente);
  if (error) throw new Error(error.message);
}

async function guardarIncidente() {
  if (!_incTipoSel)  { _modalError('inc-error', 'Elegí qué pasó (tipo de incidente).'); return; }
  if (!_incSevSel)   { _modalError('inc-error', 'Elegí la gravedad.'); return; }
  const descripcion = (document.getElementById('inc-descripcion')?.value || '').trim();
  if (!descripcion)  { _modalError('inc-error', 'Contanos qué pasó — la descripción es obligatoria.'); return; }
  // ── Modo edición (solo admin, online-only): UPDATE por incident_id ──
  if (_incEditId) {
    _modalError('inc-error', '');
    const ubicacionEd = (document.getElementById('inc-ubicacion')?.value || '').trim();
    const btnEd = document.getElementById('inc-btn-enviar');
    if (btnEd) { btnEd.textContent = 'Guardando…'; btnEd.disabled = true; btnEd.style.opacity = '0.6'; }
    try {
      // Subir fotos nuevas al bucket 'remitos' (mismo naming que la creación)
      const urlsNuevas = [];
      for (let i = 0; i < _incFotos.length; i++) {
        const nombre = `incidente_${Date.now()}_${i}.jpg`;
        const { error: ue } = await _db.storage.from('remitos').upload(nombre, _incFotos[i], { upsert: true });
        if (ue) throw new Error('No se pudo subir una foto: ' + ue.message);
        urlsNuevas.push(_db.storage.from('remitos').getPublicUrl(nombre).data.publicUrl);
      }
      const urlsFinales = [..._incFotosExist, ...urlsNuevas];
      const { error } = await _db.from('incidents').update({
        type:        _incTipoSel,
        severity:    _incSevSel,
        description: descripcion,
        location:    ubicacionEd || null,
        photo_urls:  urlsFinales.length ? urlsFinales : null,
      }).eq('incident_id', _incEditId);
      if (error) throw new Error(error.message);
      toast('Incidente actualizado', 'success');
      closeModal('modal-incidente');
      if (_incLogId && typeof abrirDetalleJornadaAdmin === 'function') abrirDetalleJornadaAdmin(_incLogId);
      if (typeof _alxRefrescar === 'function') _alxRefrescar();
    } catch (e) {
      console.error('[incidente] error actualizando:', e);
      _modalError('inc-error', 'No se pudo guardar: ' + (e.message || 'error desconocido'));
    } finally {
      if (btnEd) { btnEd.textContent = 'Guardar cambios'; btnEd.disabled = false; btnEd.style.opacity = '1'; }
    }
    return;
  }

  const driverId = _incDriverId || USUARIO_ACTUAL?.id;
  if (!driverId)     { _modalError('inc-error', 'No se pudo identificar al chofer.'); return; }
  _modalError('inc-error', '');

  const ubicacion = (document.getElementById('inc-ubicacion')?.value || '').trim();
  const logId = await _resolverLogIdLocal(_incLogId);

  const payload = {
    log_id:            logId || null,
    driver_id:         driverId,
    type:              _incTipoSel,
    severity:          _incSevSel,
    description:       descripcion,
    location:          ubicacion || null,
    created_at_device: new Date().toISOString(), // clave de idempotencia del outbox
  };

  const btn = document.getElementById('inc-btn-enviar');
  if (btn) { btn.textContent = 'Enviando…'; btn.disabled = true; btn.style.opacity = '0.6'; }

  // Sin señal, o jornada abierta offline aún sin sincronizar (log_id TMP-*):
  // encolar en el outbox unificado con las fotos como blobs
  if ((!navigator.onLine || _logIdEsTemporal(payload.log_id)) && typeof obAdd === 'function') {
    try {
      const blobs = {};
      _incFotos.forEach((f, i) => { blobs['foto_' + i] = f; });
      await obAdd({
        tipo: 'incidente',
        payload,
        blobs: Object.keys(blobs).length ? blobs : null,
        dependeDe: _logIdEsTemporal(payload.log_id) ? payload.log_id : null,
      });
      toast('📴 Sin señal — incidente guardado. Se sincroniza solo.', 'warning');
      closeModal('modal-incidente');
    } catch (e) {
      console.error('[incidente] error encolando offline:', e);
      toast('No se pudo guardar el incidente', 'error');
    } finally {
      if (btn) { btn.textContent = 'Enviar reporte'; btn.disabled = false; btn.style.opacity = '1'; }
    }
    return;
  }

  try {
    await _insertarIncidente(payload, _incFotos);
    toast('Incidente reportado', 'success');
    closeModal('modal-incidente');
    window.dispatchEvent(new Event('auxilios:truck-report-saved'));
    // Si el admin lo cargó desde el detalle de una jornada, refrescar ese detalle
    if (_incDesdeAdmin && payload.log_id && typeof abrirDetalleJornadaAdmin === 'function') {
      abrirDetalleJornadaAdmin(payload.log_id);
    }
    // Refrescar el Centro de Alertas (badges + vista si está abierta)
    if (typeof _alxRefrescar === 'function') _alxRefrescar();
  } catch (e) {
    console.error('[incidente] error guardando:', e);
    toast('No se pudo guardar el incidente: ' + (e.message || 'error desconocido'), 'error');
  } finally {
    if (btn) { btn.textContent = 'Enviar reporte'; btn.disabled = false; btn.style.opacity = '1'; }
  }
}

// ── Admin: "+ Cargar incidente" desde el detalle de una jornada ──
let _jadminIncCtx = null; // { logId, driverId, contexto } de la jornada abierta en el detalle

function abrirIncidenteDesdeJornadaAdmin() {
  if (!_jadminIncCtx?.logId) { toast('No hay una jornada seleccionada', 'error'); return; }
  abrirModalIncidente(_jadminIncCtx);
}

// ── Admin: menú ⋮ por incidente en el detalle de jornada ──
let _jadminIncCache = []; // incidentes de la jornada abierta en el detalle

function _jadminToggleIncMenu(incidentId) {
  const menu = document.getElementById(`inc-menu-${incidentId}`);
  if (!menu) return;
  const estabaAbierto = menu.classList.contains('open');
  document.querySelectorAll('.kebab-menu.open').forEach(m => m.classList.remove('open'));
  if (!estabaAbierto) menu.classList.add('open');
}

function _jadminEditarIncidente(incidentId) {
  document.querySelectorAll('.kebab-menu.open').forEach(m => m.classList.remove('open'));
  const fila = _jadminIncCache.find(i => String(i.incident_id) === String(incidentId));
  if (!fila) { toast('No se encontró el incidente', 'error'); return; }
  abrirModalIncidente({
    incidente: fila,
    logId:     _jadminIncCtx?.logId || null,
    contexto:  _jadminIncCtx?.contexto || null,
  });
}

async function _jadminEliminarIncidente(incidentId) {
  document.querySelectorAll('.kebab-menu.open').forEach(m => m.classList.remove('open'));
  const ok = confirm('¿Eliminar este incidente? Esta acción no se puede deshacer y puede afectar el presentismo del chofer.');
  if (!ok) return;
  try {
    const { error } = await _db.from('incidents').delete().eq('incident_id', incidentId);
    if (error) throw new Error(error.message);
    toast('Incidente eliminado', 'success');
    if (_jadminIncCtx?.logId && typeof abrirDetalleJornadaAdmin === 'function') {
      abrirDetalleJornadaAdmin(_jadminIncCtx.logId);
    }
    if (typeof _alxRefrescar === 'function') _alxRefrescar();
  } catch (e) {
    console.error('[incidente] error eliminando:', e);
    toast('No se pudo eliminar el incidente: ' + (e.message || 'error desconocido'), 'error');
  }
}

// La card "Incidentes recientes" del dashboard se movió al Centro de Alertas
// del Panel (ver _alxFetchIncidentes, al final de este archivo).

// Fecha corta para la card: "hoy 14:32" o "28-06-2026 14:32"
function _incFmtFecha(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const hoy = new Date();
  const esHoy = d.getFullYear() === hoy.getFullYear() && d.getMonth() === hoy.getMonth() && d.getDate() === hoy.getDate();
  if (esHoy) return `hoy ${hm}`;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${String(d.getFullYear()).slice(2)} ${hm}`;
}

// ── Exportar remitos filtrados a Excel ─────────────
async function exportarRemitosExcel() {
  if (typeof XLSX === 'undefined') { toast('Librería XLSX no cargó — refrescá la página', 'error'); return; }
  if (typeof fetchRemitosFiltrados !== 'function') { toast('Servicio de remitos no disponible', 'error'); return; }

  const btn = document.getElementById('btn-export-remitos');
  const originalTxt = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Exportando…'; }

  try {
    const filtros = window._remitosFiltros ?? _leerFiltrosRemitosUI();
    const all = await fetchRemitosFiltrados({ filtros, max: 5000 });

    if (!all.length) { toast('No hay remitos que exportar con los filtros actuales', 'warn'); return; }
    _rmxExportarFilas(all, 'remitos', all.length >= 5000 ? ' (límite 5000 aplicado)' : '');
  } catch (e) {
    console.error('exportarRemitosExcel:', e);
    toast('Error al exportar', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = originalTxt || '⇩ Exportar'; }
  }
}

function _rmxExportarFilas(all, prefijo, nota = '') {
  if (typeof XLSX === 'undefined') { toast('Librería XLSX no cargó — refrescá la página', 'error'); return; }
  const headers = [
    'Nº Servicio','Nº Remito','Fecha','Chofer','Patente','Marca/Modelo',
    'Cliente','CUIT','Teléfono','Origen','Destino','KM','Tipo Servicio',
    'Peaje','Excedente','Otros','Extras Total','Pago','Estado','Observaciones'
  ];

  const rowsAoA = [headers, ...all.map(d => {
    const peaje = parseInt(d.peaje) || 0;
    const excedente = parseInt(d.excedente) || 0;
    const otros = parseInt(d.otros) || 0;
    return [
      d.srvOrden || d.nroSrv || '', d.nro, d.fecha, d.chofer || '', d.patente || '', d.marca || '',
      d.cliente || '', d.cuit || '', d.telefono || '', d.origen || '', d.destino || '',
      d.km || '', d.tipoReal || 'Sin clasificar',
      peaje, excedente, otros, peaje + excedente + otros,
      d.pago || '', d.estado || '', d.observaciones || ''
    ];
  })];

  const ws = XLSX.utils.aoa_to_sheet(rowsAoA);
  ws['!cols'] = headers.map((h, i) => ({ wch: [12,11,12,22,10,16,24,13,15,22,22,7,18,10,11,10,12,14,11,30][i] || 14 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Remitos');

  const stamp = new Date().toISOString().slice(0,10);
  XLSX.writeFile(wb, `${prefijo}_${stamp}.xlsx`);
  confirmarDescarga(`${prefijo}_${stamp}.xlsx`, `${all.length} remito${all.length !== 1 ? 's' : ''} exportado${all.length !== 1 ? 's' : ''}${nota}`);
}

// ── REMITO PDF desde modal ─────────────────────
document.addEventListener('click', e => {
  if (e.target.closest('.btn-pdf-modal')) {
    if (_currentRemitoEl) descargarRemitoPDF(_currentRemitoEl);
  }
});

// ─────────────────────────────────────────────────────────
// IMPORTACIÓN CSV — Flota y Personal
// ─────────────────────────────────────────────────────────
const _CSV_SCHEMA = {
  flota: {
    title: '📥 Importar Flota desde CSV',
    help: 'Subí un .csv o .xlsx con: <b>plate</b>, numero_interno, brand, model, year, <b>current_km</b>, current_hours, tipo_equipo (grua, pickup, pesado o uml).',
    required: ['plate', 'current_km'],
    columns: ['plate','numero_interno','brand','model','year','current_km','current_hours','tipo_equipo'],
    template: [
      ['plate','numero_interno','brand','model','year','current_km','current_hours','tipo_equipo'],
      ['AB123CD','101','Scania','R450','2022','180000','5200','tractor'],
      ['XY999ZZ','202','Volvo','FH16','2021','220000','0','tractor']
    ]
  },
  usuarios: {
    title: '📥 Importar Personal desde CSV',
    help: 'Subí un .csv o .xlsx con: <b>legajo</b>, <b>email</b>, <b>full_name</b>, dni, phone, <b>rol</b> (chofer / operador / supervision / administracion).',
    required: ['legajo','email','full_name','rol'],
    columns: ['legajo','email','full_name','dni','phone','rol'],
    template: [
      ['legajo','email','full_name','dni','phone','rol'],
      ['CH-100','juan@example.com','Juan Pérez','30111222','11-5555-1111','chofer'],
      ['SUP-10','ana@example.com','Ana López','27333444','11-5555-2222','supervision']
    ]
  }
};

let _csvCtx = { tipo: null, validRows: [], invalidRows: [], existingPlates: new Set(), existingEmails: new Set(), existingLegajos: new Set() };

async function openImportCSVModal(tipo) {
  if (!_CSV_SCHEMA[tipo]) return;
  if (typeof XLSX === 'undefined') { toast('Librería XLSX no cargó aún — recargá la página', 'error'); return; }

  _csvCtx = { tipo, validRows: [], invalidRows: [], existingPlates: new Set(), existingEmails: new Set(), existingLegajos: new Set() };

  const sc = _CSV_SCHEMA[tipo];
  document.getElementById('csv-modal-title').textContent = sc.title;
  document.getElementById('csv-help-text').innerHTML = sc.help;
  document.getElementById('csv-step-pick').style.display = '';
  document.getElementById('csv-step-preview').style.display = 'none';
  document.getElementById('csv-step-result').style.display = 'none';
  document.getElementById('csv-btn-confirm').style.display = 'none';
  document.getElementById('csv-modal-error').style.display = 'none';
  const fi = document.getElementById('csv-file-input'); if (fi) fi.value = '';

  try {
    if (tipo === 'flota') {
      const { data } = await _db.from('trucks').select('plate');
      (data || []).forEach(r => r.plate && _csvCtx.existingPlates.add(String(r.plate).toUpperCase()));
    } else {
      const { data } = await _db.from('users').select('email, legajo');
      (data || []).forEach(r => {
        if (r.email) _csvCtx.existingEmails.add(String(r.email).toLowerCase());
        if (r.legajo) _csvCtx.existingLegajos.add(String(r.legajo).toUpperCase());
      });
    }
  } catch (e) { console.warn('CSV: no se pudo precargar duplicados', e); }

  const modal = document.getElementById('modal-import-csv');
  if (modal) { document.body.appendChild(modal); modal.style.zIndex = '10000000'; }
  openModal('modal-import-csv');
  _csvWireDropzone();
}

function _csvWireDropzone() {
  const dz = document.getElementById('csv-dropzone');
  if (!dz || dz._wired) return;
  dz._wired = true;
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', e => {
    e.preventDefault(); dz.classList.remove('dragover');
    const f = e.dataTransfer?.files?.[0];
    if (f) _csvParseFile(f);
  });
}

function _csvFileChanged(ev) {
  const f = ev.target?.files?.[0];
  if (f) _csvParseFile(f);
}

function _csvParseFile(file) {
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
      _csvRenderPreview(rows);
    } catch (err) {
      showModalError('csv-modal-error', 'No se pudo leer el archivo. ¿Está bien formateado?');
    }
  };
  reader.onerror = () => showModalError('csv-modal-error', 'Error leyendo el archivo');
  reader.readAsArrayBuffer(file);
}

function _csvNormalizeHeader(h) {
  return String(h || '').trim().toLowerCase().replace(/\s+/g, '_').replace(/[áàä]/g,'a').replace(/[éèë]/g,'e').replace(/[íìï]/g,'i').replace(/[óòö]/g,'o').replace(/[úùü]/g,'u');
}

function _csvRenderPreview(rows) {
  const tipo = _csvCtx.tipo;
  const sc = _CSV_SCHEMA[tipo];
  if (!rows || rows.length < 2) {
    showModalError('csv-modal-error', 'El archivo está vacío o solo tiene encabezados');
    return;
  }
  document.getElementById('csv-modal-error').style.display = 'none';

  const headers = rows[0].map(_csvNormalizeHeader);
  const missing = sc.required.filter(r => !headers.includes(r));
  if (missing.length) {
    showModalError('csv-modal-error', `Faltan columnas obligatorias: ${missing.join(', ')}`);
    return;
  }

  const seenInFile = { plate: new Set(), email: new Set(), legajo: new Set() };
  const valid = [], invalid = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every(v => String(v).trim() === '')) continue;
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = String(r[idx] ?? '').trim(); });

    const errors = [];
    if (tipo === 'flota') {
      if (!obj.plate) errors.push('plate vacío');
      else {
        obj.plate = obj.plate.toUpperCase();
        if (obj.plate.replace(/\s/g,'').length < 6) errors.push('plate muy corto');
        if (_csvCtx.existingPlates.has(obj.plate)) errors.push('plate ya existe en flota');
        if (seenInFile.plate.has(obj.plate)) errors.push('plate duplicado en archivo');
        seenInFile.plate.add(obj.plate);
      }
      const km = parseInt(obj.current_km);
      if (isNaN(km)) errors.push('current_km inválido'); else obj.current_km = km;
      obj.current_hours = parseInt(obj.current_hours) || 0;
      obj.year = parseInt(obj.year) || null;
      if (obj.tipo_equipo && !['tractor','semi','utilitario','otro'].includes(obj.tipo_equipo.toLowerCase())) {
        obj.tipo_equipo = obj.tipo_equipo;
      }
    } else {
      if (!obj.legajo) errors.push('legajo vacío');
      else {
        obj.legajo = obj.legajo.toUpperCase();
        if (_csvCtx.existingLegajos.has(obj.legajo)) errors.push('legajo ya existe');
        if (seenInFile.legajo.has(obj.legajo)) errors.push('legajo duplicado en archivo');
        seenInFile.legajo.add(obj.legajo);
      }
      if (!obj.email) errors.push('email vacío');
      else {
        obj.email = obj.email.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(obj.email)) errors.push('email inválido');
        if (_csvCtx.existingEmails.has(obj.email)) errors.push('email ya existe');
        if (seenInFile.email.has(obj.email)) errors.push('email duplicado en archivo');
        seenInFile.email.add(obj.email);
      }
      if (!obj.full_name) errors.push('full_name vacío');
      const rolN = (obj.rol || '').toLowerCase();
      if (!['chofer','operador','supervision','administracion'].includes(rolN)) errors.push('rol inválido (chofer/operador/supervision/administracion)');
      else obj.rol = rolN;
    }

    if (errors.length) invalid.push({ rowNum: i + 1, obj, errors });
    else valid.push(obj);
  }

  _csvCtx.validRows = valid;
  _csvCtx.invalidRows = invalid;

  document.getElementById('csv-preview-summary').innerHTML =
    `<span style="color:#22c55e">✓ ${valid.length} válidas</span> · <span style="color:#f87171">✗ ${invalid.length} con error</span> · Total: ${valid.length + invalid.length}`;

  const cols = sc.columns;
  let html = `<table class="csv-preview-tbl"><thead><tr><th>#</th>${cols.map(c => `<th>${c}</th>`).join('')}<th>Estado</th></tr></thead><tbody>`;
  const allRows = [
    ...valid.map((o, i) => ({ rowNum: i + 2, obj: o, errors: [] })),
    ...invalid
  ].sort((a,b) => a.rowNum - b.rowNum);

  allRows.forEach(r => {
    const cls = r.errors.length ? 'csv-bad' : 'csv-ok';
    html += `<tr class="${cls}"><td>${r.rowNum}</td>`;
    cols.forEach(c => { html += `<td>${(r.obj[c] ?? '').toString().replace(/[<>]/g,'')}</td>`; });
    html += `<td>${r.errors.length ? '⚠ ' + r.errors.join('; ') : '✓'}</td></tr>`;
  });
  html += '</tbody></table>';

  document.getElementById('csv-preview-table').innerHTML = html;
  document.getElementById('csv-step-pick').style.display = 'none';
  document.getElementById('csv-step-preview').style.display = '';
  document.getElementById('csv-step-result').style.display = 'none';

  const btn = document.getElementById('csv-btn-confirm');
  btn.style.display = valid.length ? '' : 'none';
  btn.textContent = `✓ Importar ${valid.length} válidas`;
}

function _csvVolverPick() {
  document.getElementById('csv-step-pick').style.display = '';
  document.getElementById('csv-step-preview').style.display = 'none';
  document.getElementById('csv-step-result').style.display = 'none';
  document.getElementById('csv-btn-confirm').style.display = 'none';
  document.getElementById('csv-modal-error').style.display = 'none';
  const fi = document.getElementById('csv-file-input'); if (fi) fi.value = '';
}

function _csvDescargarPlantilla() {
  const tipo = _csvCtx.tipo || 'flota';
  const sc = _CSV_SCHEMA[tipo];
  if (typeof XLSX === 'undefined') { toast('Librería XLSX no cargó — refrescá la página', 'error'); return; }

  const ws = XLSX.utils.aoa_to_sheet(sc.template);
  ws['!cols'] = sc.template[0].map(h => ({ wch: Math.max(12, String(h).length + 4) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, tipo === 'flota' ? 'Flota' : 'Personal');
  XLSX.writeFile(wb, `plantilla_${tipo}.xlsx`);
  confirmarDescarga(`plantilla_${tipo}.xlsx`, 'Completala y volvé a subirla acá.');
}

async function _csvImportarConfirm() {
  const tipo = _csvCtx.tipo;
  const valid = _csvCtx.validRows;
  if (!valid.length) return;

  const btn = document.getElementById('csv-btn-confirm');
  btn.disabled = true; btn.textContent = 'Importando…';

  const results = { ok: 0, fail: 0, errors: [] };

  if (tipo === 'flota') {
    const payload = valid.map(o => ({
      plate: o.plate, brand: o.brand || '', model: o.model || '',
      year: o.year, numero_interno: o.numero_interno || '',
      current_km: o.current_km, current_hours: o.current_hours || 0,
      tipo_equipo: (window.AuxTiposMovil && AuxTiposMovil.code(o.tipo_equipo)) || o.tipo_equipo || 'grua', status: 'active'
    }));
    const CHUNK = 50;
    for (let i = 0; i < payload.length; i += CHUNK) {
      const slice = payload.slice(i, i + CHUNK);
      const { error } = await _db.from('trucks').insert(slice);
      if (error) {
        for (const row of slice) {
          const { error: e2 } = await _db.from('trucks').insert(row);
          if (e2) { results.fail++; results.errors.push(`${row.plate}: ${e2.message}`); }
          else results.ok++;
        }
      } else {
        results.ok += slice.length;
      }
    }
    try { cargarTablaAdminFlota(); } catch(_){}
  } else {
    for (let i = 0; i < valid.length; i++) {
      const o = valid[i];
      btn.textContent = `Importando… ${i + 1}/${valid.length}`;
      try {
        const resp = await fetch(`${ENV.ADMIN_API_BASE_URL}/api/create-user`, {
          method: 'POST',
          headers: await apiAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            full_name: o.full_name, email: o.email, legajo: o.legajo,
            role_name: o.rol, phone: o.phone || null, dni: o.dni || null
          })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.error) { results.fail++; results.errors.push(`${o.legajo}: ${data?.error || 'error HTTP ' + resp.status}`); }
        else results.ok++;
      } catch (e) {
        results.fail++; results.errors.push(`${o.legajo}: red caída`);
      }
    }
    try { cargarTablaAdminUsuarios(); } catch(_){}
  }

  document.getElementById('csv-step-preview').style.display = 'none';
  document.getElementById('csv-step-result').style.display = '';
  const body = document.getElementById('csv-result-body');
  body.innerHTML = `
    <div style="padding:18px;text-align:center">
      <div style="font-size:32px;margin-bottom:8px">${results.fail ? '⚠' : '✅'}</div>
      <div style="font-size:15px;font-weight:600;margin-bottom:10px">Importación finalizada</div>
      <div style="color:#22c55e">✓ ${results.ok} ${tipo === 'flota' ? 'vehículos creados' : 'usuarios creados'}</div>
      ${results.fail ? `<div style="color:#f87171;margin-top:6px">✗ ${results.fail} fallaron</div>` : ''}
      ${results.errors.length ? `<details style="margin-top:14px;text-align:left"><summary style="cursor:pointer;font-size:12px;color:var(--muted)">Ver errores</summary><pre style="font-size:11px;background:#0008;padding:10px;border-radius:4px;max-height:200px;overflow:auto">${results.errors.map(e => e.replace(/[<>]/g,'')).join('\n')}</pre></details>` : ''}
      ${tipo === 'usuarios' && results.ok ? `<div style="margin-top:14px;font-size:12px;color:var(--muted)">Cada usuario recibirá un correo para definir su contraseña.</div>` : ''}
    </div>`;
  btn.disabled = false;
  btn.style.display = 'none';
}

// ============================================================
// SUELDOS (Payroll) — Fase 2: Objetivos + Esquema salarial UI
// ============================================================

let _objetivosCache = [];
let _esquemaCache   = [];
let _esquemaSelected = new Set();
let _commissionCatalog = [];
let _commissionConcepts = [];
let _commissionEditId = null;
let _objetivoEditId = null;
let _esquemaEditDriverId = null;
let _sueldosSubActual = 'mes';

function _sueldosSwitchSub(sub, btnEl) {
  _sueldosSubActual = sub;
  const scope = document.getElementById('screen-sueldos');
  if (scope) {
    scope.querySelectorAll('.ftab').forEach(b => b.classList.toggle('active', b.dataset.sub === sub));
    scope.querySelectorAll('.sueldos-sub').forEach(el => el.style.display = 'none');
  }
  const target = document.getElementById('sueldos-sub-' + sub);
  if (target) target.style.display = 'block';

  if (sub === 'objetivos')     _cargarObjetivosTab();
  else if (sub === 'esquema')  _cargarEsquemaTab();
}

async function cargarSueldosTab() {
  // Entrada por defecto: renderiza sub actual
  _sueldosSwitchSub(_sueldosSubActual || 'mes');
}

// ── Objetivos ──
async function _cargarObjetivosTab() {
  // Pestaña "Comisiones": los bonos por objetivos se reemplazaron por las comisiones por concepto.
  const commissionEl = document.getElementById('cfg-commission-body');
  if (!commissionEl) return;
  commissionEl.innerHTML = '<p class="pm-help">Cargando comisiones...</p>';
  try {
    const commissionData = await cargarPayrollCommissionData();
    _commissionCatalog = commissionData.rules || [];
    PayrollMatrix.setCommissionCatalog(_commissionCatalog);
    _renderCommissionCatalog();
  } catch (err) {
    console.error('_cargarObjetivosTab:', err);
    commissionEl.innerHTML = '<p class="pm-help" style="color:var(--red)">Error al cargar comisiones</p>';
  }
}

function _renderCommissionCatalog() {
  const el = document.getElementById('cfg-commission-body');
  if (!el) return;
  if (!_commissionCatalog.length) { el.innerHTML = '<p class="pm-help">Todavía no hay comisiones. Usá + Nueva comisión.</p>'; return; }
  const rows = _commissionCatalog.slice().sort((a, b) => (a.active ? 0 : 1) - (b.active ? 0 : 1)).map(c => { // inactivas al final
    const assigned = c.assigned_driver_ids?.length || 0;
    return `<tr class="${c.active ? '' : 'is-inactive'}">
      <td data-label="Comisión"><b>${_escHtml(c.name)}</b></td>
      <td data-label="Origen">${_escHtml(PayrollMatrix.commissionSourceLabel(c.source))}</td>
      <td data-label="Cálculo">${_escHtml(PayrollMatrix.commissionFormula(c))}</td>
      <td data-label="Choferes">${assigned} chofer${assigned===1?'':'es'}</td>
      <td data-label="Estado"><span class="pill ${c.active ? 'ok' : 'warn'}">${c.active ? 'Activa' : 'Inactiva'}</span></td>
      <td class="esq-actions"><button class="cfg-rend-btn-mini" onclick="_abrirComisionGeneral('${c.commission_id}')">Editar</button></td>
    </tr>`;
  }).join('');
  el.innerHTML = `<div class="esq-table-wrap"><table class="cfg-rend-table payroll-commission-table">
    <thead><tr><th>Comisión</th><th>Origen</th><th>Cálculo</th><th>Choferes</th><th>Estado</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function _renderObjetivosTabla() {
  const el = document.getElementById('cfg-obj-body');
  if (!el) return;
  if (!_objetivosCache.length) {
    el.innerHTML = '<div class="cfg-rend-empty">No hay objetivos cargados. Usá + Nuevo objetivo.</div>';
    return;
  }
  const rows = _objetivosCache.map(o => {
    const valorTxt = o.tipo === 'porcentaje' ? (Number(o.valor)||0) + ' %' : '$' + _AR(Number(o.valor)||0);
    const pillCls = o.activo ? 'ok' : 'warn';
    const pillTxt = o.activo ? 'Activo' : 'Inactivo';
    return `<tr>
      <td>${_escHtml(o.nombre)}</td>
      <td>${o.tipo === 'porcentaje' ? '% sobre total' : 'Fijo por unidad'}</td>
      <td style="font-family:'DM Mono',monospace">${valorTxt}</td>
      <td style="color:var(--muted);font-size:12px">${_escHtml(o.descripcion || '—')}</td>
      <td><span class="pill ${pillCls}">${pillTxt}</span></td>
      <td style="text-align:right;white-space:nowrap">
        <button class="cfg-rend-btn-mini" onclick="_abrirObjetivoModal('${o.objetivo_id}')">Editar</button>
        <button class="cfg-rend-btn-mini" onclick="_toggleObjetivo('${o.objetivo_id}', ${!o.activo})">${o.activo ? 'Desactivar' : 'Activar'}</button>
      </td>
    </tr>`;
  }).join('');
  el.innerHTML = `
    <table class="cfg-rend-table">
      <thead><tr><th>Nombre</th><th>Tipo</th><th>Valor</th><th>Descripción</th><th>Estado</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function _abrirObjetivoModal(objetivoId = null) {
  _objetivoEditId = objetivoId;
  const modal = document.getElementById('modal-objetivo-edit');
  if (!modal) { toast('Modal no encontrado', 'error'); return; }
  if (modal.parentElement !== document.body) document.body.appendChild(modal);
  document.getElementById('obj-modal-title').textContent = objetivoId ? 'Editar objetivo' : 'Nuevo objetivo';
  if (objetivoId) {
    const o = _objetivosCache.find(x => x.objetivo_id === objetivoId);
    if (!o) return;
    document.getElementById('obj-nombre').value = o.nombre || '';
    document.getElementById('obj-tipo').value   = o.tipo   || 'fijo';
    document.getElementById('obj-valor').value  = o.valor  ?? 0;
    document.getElementById('obj-desc').value   = o.descripcion || '';
    document.getElementById('obj-activo').checked = !!o.activo;
  } else {
    document.getElementById('obj-nombre').value = '';
    document.getElementById('obj-tipo').value   = 'fijo';
    document.getElementById('obj-valor').value  = '';
    document.getElementById('obj-desc').value   = '';
    document.getElementById('obj-activo').checked = true;
  }
  _actualizarHintObjetivo();
  document.getElementById('obj-tipo').onchange = _actualizarHintObjetivo;
  openModal('modal-objetivo-edit');
}

function _actualizarHintObjetivo() {
  const tipo = document.getElementById('obj-tipo')?.value;
  const lbl  = document.getElementById('obj-valor-lbl');
  const hint = document.getElementById('obj-valor-hint');
  if (tipo === 'porcentaje') {
    if (lbl)  lbl.innerHTML  = 'Valor (%) <span style="color:var(--red)">*</span>';
    if (hint) hint.textContent = 'Se pagará este porcentaje del total del remito/objetivo.';
  } else {
    if (lbl)  lbl.innerHTML  = 'Valor ($) <span style="color:var(--red)">*</span>';
    if (hint) hint.textContent = 'Se pagará este monto por cada unidad cumplida.';
  }
}

async function _guardarObjetivo() {
  const nombre = document.getElementById('obj-nombre').value.trim();
  const tipo   = document.getElementById('obj-tipo').value;
  const valor  = Number(document.getElementById('obj-valor').value);
  const desc   = document.getElementById('obj-desc').value.trim() || null;
  const activo = document.getElementById('obj-activo').checked;
  if (!nombre)                 { toast('Falta el nombre', 'error'); return; }
  if (!(valor >= 0))           { toast('Valor inválido', 'error'); return; }
  if (tipo === 'porcentaje' && valor > 100) { toast('El porcentaje no puede superar 100', 'error'); return; }

  const payload = { nombre, tipo, valor, descripcion: desc, activo };
  const res = _objetivoEditId
    ? await actualizarObjetivo(_objetivoEditId, payload)
    : await crearObjetivo(payload);
  if (!res.ok) { toast('Error al guardar objetivo', 'error'); return; }
  closeModal('modal-objetivo-edit');
  toast(_objetivoEditId ? 'Objetivo actualizado ✓' : 'Objetivo creado ✓', 'success');
  _cargarObjetivosTab();
}

async function _toggleObjetivo(objetivoId, nuevoActivo) {
  const res = await toggleObjetivoActivo(objetivoId, nuevoActivo);
  if (!res.ok) { toast('Error al cambiar estado', 'error'); return; }
  toast(nuevoActivo ? 'Objetivo activado' : 'Objetivo desactivado', 'success');
  _cargarObjetivosTab();
}

// ── Esquema salarial ──
async function _cargarEsquemaTab() {
  const el = document.getElementById('cfg-esq-body');
  if (!el) return;
  el.innerHTML = '<div class="cfg-rend-empty">Cargando esquema salarial...</div>';
  try {
    const commissionData = await cargarPayrollCommissionData();
    _commissionCatalog = commissionData.rules || [];
    PayrollMatrix.setCommissionCatalog(_commissionCatalog);
    _esquemaCache = await cargarPayrollSettingsFlota(commissionData);
    const validIds = new Set(_esquemaCache.map(u => u.user_id));
    _esquemaSelected = new Set([..._esquemaSelected].filter(id => validIds.has(id)));
    _renderEsquemaTabla();
  } catch (err) {
    console.error('_cargarEsquemaTab:', err);
    el.innerHTML = '<div class="cfg-rend-empty" style="color:var(--red)">Error al cargar esquema salarial</div>';
  }
}

function _renderEsquemaTabla() {
  const el = document.getElementById('cfg-esq-body');
  if (!el) return;
  if (!_esquemaCache.length) {
    el.innerHTML = '<div class="cfg-rend-empty">No hay choferes activos.</div>';
    return;
  }
  const missing = _esquemaCache.filter(u => !u.settings);
  _pintarAvisoEsquemas(missing.length);
  const money = n => '$' + _AR(Number(n) || 0);
  const off = '<span class="esq-off">No paga</span>';
  const rows = _esquemaCache.map(u => {
    const hasSet = !!u.settings;
    const m = u.settings?.compensation_matrix || {};
    const type = hasSet ? PayrollMatrix.payType(m, u.sueldo_basico) : null;
    const paySrv = hasSet && type !== 'fixed' && m.pay_services !== false;
    const payKm = hasSet && type !== 'fixed' && m.pay_km !== false;
    const commissionCount = m.commissions?.length || 0;
    const bonusCount = m.bonuses?.length || 0;
    const extras = [
      hasSet && m.pay_presentismo !== false ? 'Presentismo' : '',
      bonusCount ? `${bonusCount} bono${bonusCount===1?'':'s'}` : '',
      commissionCount ? `${commissionCount} comisi${commissionCount===1?'ón':'ones'}` : '',
    ].filter(Boolean).join(' · ') || '—';
    const selected = _esquemaSelected.has(u.user_id);
    const name = _escHtml(u.full_name || 'chofer');
    return `<tr class="${selected ? 'is-selected' : ''}">
      <td class="esq-check"><input type="checkbox" aria-label="Seleccionar ${name}" ${selected ? 'checked' : ''} onchange="_toggleEsquemaDriver('${u.user_id}',this.checked)"></td>
      <td class="esq-name" data-label="Chofer"><b>${name}</b>${u.legajo ? `<small>#${_escHtml(u.legajo)}</small>` : ''}</td>
      <td data-label="Tipo">${hasSet ? `<span class="esq-type esq-type-${type}">${PayrollMatrix.PAY_TYPE_LABELS[type]}</span>` : '<span class="pill warn">Sin esquema</span>'}</td>
      <td class="esq-num" data-label="Sueldo fijo">${hasSet ? (type === 'variable' ? off : money(u.sueldo_basico)) : '—'}</td>
      <td class="esq-num" data-label="Por servicio">${hasSet ? (paySrv ? money(u.valor_servicio) : off) : '—'}</td>
      <td class="esq-num" data-label="Por km">${hasSet ? (payKm ? `${money(u.valor_km)}<small>${m.km_basis === 'billed' ? 'facturados' : 'reales'}</small>` : off) : '—'}</td>
      <td class="esq-extras" data-label="Bonos y comisiones">${extras}</td>
      <td class="esq-actions"><button class="cfg-rend-btn-mini primary" onclick="_abrirEsquemaModal('${u.user_id}')">Editar</button></td>
    </tr>`;
  }).join('');
  el.innerHTML = `
    ${missing.length ? `<div class="payroll-scheme-alert"><strong>${missing.length} chofer${missing.length===1?'':'es'} sin esquema.</strong> No se incluirán al generar liquidaciones hasta configurarlos.</div>` : ''}
    <div class="esq-table-wrap"><table class="cfg-rend-table esq-table">
      <thead><tr><th class="esq-check"><input type="checkbox" aria-label="Seleccionar todos" ${_esquemaSelected.size===_esquemaCache.length?'checked':''} onchange="_toggleTodosEsquema(this.checked)"></th><th>Chofer</th><th>Tipo</th><th class="esq-num">Sueldo fijo</th><th class="esq-num">Por servicio</th><th class="esq-num">Por km</th><th>Bonos y comisiones</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  _actualizarSeleccionEsquema();
}

// Aviso de choferes sin esquema de pago: en la pestaña Esquemas y en "Sueldos" del menú.
function _pintarAvisoEsquemas(missing) {
  const n = Number(missing) || 0;
  const label = n ? `${n} chofer${n===1?'':'es'} sin esquema de pago` : '';
  const tab = document.getElementById('esq-tab-alert');
  if (tab) { tab.hidden = !n; tab.textContent = n ? String(n) : ''; tab.title = label; }
  const nav = document.getElementById('nav-sueldos');
  if (nav) {
    let badge = nav.querySelector('.ax-nav-alert');
    if (!badge && n) { badge = document.createElement('span'); badge.className = 'ax-nav-alert'; nav.appendChild(badge); }
    if (badge) { badge.hidden = !n; badge.textContent = n ? String(n) : ''; badge.title = label; badge.setAttribute('aria-label', label); }
  }
}
async function actualizarAvisoEsquemas() {
  try {
    const [users, settings] = await Promise.all([
      _db.from('users').select('user_id').eq('role_id', 3).eq('is_active', true),
      _db.from('payroll_settings').select('user_id'),
    ]);
    if (users.error || settings.error) return;
    const configured = new Set((settings.data || []).map(r => r.user_id));
    _pintarAvisoEsquemas((users.data || []).filter(u => !configured.has(u.user_id)).length);
  } catch (err) { console.warn('actualizarAvisoEsquemas:', err); }
}
window.actualizarAvisoEsquemas = actualizarAvisoEsquemas;

function _toggleEsquemaDriver(driverId, checked) {
  if (checked) _esquemaSelected.add(driverId); else _esquemaSelected.delete(driverId);
  _renderEsquemaTabla();
}
function _toggleTodosEsquema(checked) {
  _esquemaSelected = checked ? new Set(_esquemaCache.map(u => u.user_id)) : new Set();
  _renderEsquemaTabla();
}
function _actualizarSeleccionEsquema() {
  const btn = document.getElementById('btn-esquema-masivo');
  if (!btn) return;
  btn.disabled = _esquemaSelected.size === 0;
  btn.textContent = `Aplicar cambios · ${_esquemaSelected.size} seleccionado${_esquemaSelected.size===1?'':'s'}`;
}

function _abrirEsquemaModal(driverId) {
  const u = _esquemaCache.find(x => x.user_id === driverId);
  if (!u) return;
  // Defensa: si el modal quedó anidado dentro de otro screen (HTML mal cerrado),
  // lo movemos a body para que no herede display:none del padre.
  const modal = document.getElementById('modal-esquema-edit');
  if (modal && modal.parentElement !== document.body) document.body.appendChild(modal);
  _esquemaEditDriverId = driverId;
  document.getElementById('esq-chofer').textContent = u.full_name + (u.legajo ? ' · #' + u.legajo : '');
  openModal('modal-esquema-edit');
  document.getElementById('esq-cbu').value = u.settings?.cbu || '';
  document.getElementById('esq-alias').value = u.settings?.alias_cbu || '';
  PayrollMatrix.setCommissionCatalog(_commissionCatalog);
  PayrollMatrix.open(u.settings?.compensation_matrix, {
    sueldo_basico: u.sueldo_basico, valor_km: u.valor_km,
    valor_servicio: u.valor_servicio, bono_presentismo: u.bono_presentismo,
  }).catch(error=>toast(error.message,'error'));
}

async function _abrirComisionGeneral(commissionId = null) {
  _commissionEditId = commissionId;
  const current = _commissionCatalog.find(c => c.commission_id === commissionId) || {};
  const modal = document.getElementById('modal-comision-payroll');
  if (!modal) return;
  if (modal.parentElement !== document.body) document.body.appendChild(modal);
  document.getElementById('pc-title').textContent = commissionId ? 'Editar comisión general' : 'Nueva comisión general';
  document.getElementById('pc-name').value = current.name || '';
  document.getElementById('pc-source').value = current.source || 'extras';
  document.getElementById('pc-mode').value = current.mode || 'percent';
  document.getElementById('pc-value').value = current.value ?? '';
  document.getElementById('pc-active').checked = current.active !== false;
  const concept = document.getElementById('pc-concept');
  concept.innerHTML = '<option value="">Cargando conceptos...</option>';
  _syncComisionOrigen();
  document.getElementById('pc-source').onchange = _syncComisionOrigen;
  openModal('modal-comision-payroll');
  const { data, error } = await _db.rpc('list_service_types_config', { p_include_inactive: true });
  if (error) { toast('No se pudieron cargar los conceptos', 'error'); return; }
  _commissionConcepts = data || [];
  concept.innerHTML = '<option value="">Seleccionar concepto...</option>' + _commissionConcepts.map(item =>
    `<option value="${_escHtml(item.concept_id)}">${_escHtml(item.name)}</option>`).join('');
  concept.value = current.concept_id || '';
}

// Captación: el chofer consiguió un servicio particular. No depende de un
// concepto; se paga fijo por servicio o un % de lo cobrado al cliente.
function _syncComisionOrigen() {
  const captacion = document.getElementById('pc-source')?.value === 'captacion';
  const group = document.getElementById('pc-concept')?.closest('.form-group');
  if (group) group.hidden = captacion;
  const mode = document.getElementById('pc-mode');
  if (mode) {
    mode.options[0].textContent = captacion ? 'Porcentaje de lo cobrado' : 'Porcentaje del importe';
    mode.options[1].textContent = captacion ? 'Importe fijo por servicio' : 'Importe fijo por unidad';
  }
}

async function _guardarComisionGeneral() {
  const captacion = document.getElementById('pc-source').value === 'captacion';
  const conceptId = captacion ? null : document.getElementById('pc-concept').value;
  const selectedConcept = _commissionConcepts.find(c => c.concept_id === conceptId);
  const payload = {
    commission_id: _commissionEditId,
    name: document.getElementById('pc-name').value.trim() || selectedConcept?.name || (captacion ? 'Captación de particular' : ''),
    concept_id: conceptId,
    source: document.getElementById('pc-source').value,
    mode: document.getElementById('pc-mode').value,
    value: document.getElementById('pc-value').value,
    active: document.getElementById('pc-active').checked,
  };
  const res = await guardarPayrollCommissionRule(payload);
  if (!res.ok) { toast(res.error?.message || 'No se pudo guardar la comisión', 'error'); return; }
  closeModal('modal-comision-payroll');
  toast(_commissionEditId ? 'Comisión actualizada ✓' : 'Comisión creada ✓', 'success');
  _cargarObjetivosTab();
}

function _abrirEsquemaMasivoModal() {
  if (!_esquemaSelected.size) { toast('Seleccioná al menos un chofer', 'warning'); return; }
  const modal = document.getElementById('modal-esquema-masivo');
  if (!modal) { toast('Modal no encontrado', 'error'); return; }
  if (modal.parentElement !== document.body) document.body.appendChild(modal);
  ['esqm-basico','esqm-valor-km','esqm-valor-serv','esqm-bono-pres','esqm-pay-type','esqm-pay-services','esqm-pay-km','esqm-km-basis','esqm-pay-presentismo'].forEach(id => {
    const inp = document.getElementById(id); if (inp) inp.value = '';
  });
  const tri = id => `<div class="ax-seg pm-seg" role="group" data-bulk-commission="${id}"><button type="button" data-v="" aria-pressed="true">No cambiar</button><button type="button" data-v="add" aria-pressed="false">Asignar</button><button type="button" data-v="remove" aria-pressed="false">Quitar</button></div>`;
  document.getElementById('esqm-commission-list').innerHTML = _commissionCatalog.filter(c => c.active).map(c =>
    `<div class="pm-bulk-row"><span class="pm-switch-text"><b>${_escHtml(c.name)}</b><small>${_escHtml(PayrollMatrix.commissionFormula(c))}</small></span>${tri(c.commission_id)}</div>`).join('') || '<p class="pm-help">No hay comisiones activas.</p>';
  modal.querySelectorAll('.pm-seg').forEach(seg => seg.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === 0))));
  modal.querySelectorAll('[data-bulk-type]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.bulkType === '')));
  if (!modal.dataset.bulkWired) {
    modal.dataset.bulkWired = '1';
    modal.addEventListener('click', e => {
      const typeBtn = e.target.closest('[data-bulk-type]');
      if (typeBtn) {
        document.getElementById('esqm-pay-type').value = typeBtn.dataset.bulkType;
        modal.querySelectorAll('[data-bulk-type]').forEach(b => b.setAttribute('aria-checked', String(b === typeBtn)));
        _actualizarPreviewEsquemaMasivo(); return;
      }
      const btn = e.target.closest('.pm-seg button');
      if (!btn) return;
      const seg = btn.parentElement;
      seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      if (seg.dataset.bulkTarget) document.getElementById(seg.dataset.bulkTarget).value = btn.dataset.v;
      else seg.dataset.value = btn.dataset.v;
      _actualizarPreviewEsquemaMasivo();
    });
    modal.addEventListener('input', _actualizarPreviewEsquemaMasivo);
  }
  modal.querySelectorAll('[data-bulk-commission]').forEach(seg => { seg.dataset.value = ''; });
  const selected = _esquemaCache.filter(c => _esquemaSelected.has(c.user_id));
  document.getElementById('esqm-selected-list').innerHTML = `<strong>${selected.length} chofer${selected.length===1?'':'es'}:</strong> ${selected.map(c=>_escHtml(c.full_name)).join(', ')}`;
  _actualizarPreviewEsquemaMasivo();
  openModal('modal-esquema-masivo');
}

function _leerEsquemaMasivo() {
  const parseOptional = id => {
    const v = document.getElementById(id)?.value;
    return v === '' || v == null ? null : Number(v);
  };
  const patch = {
    sueldo_basico:    parseOptional('esqm-basico'),
    valor_km:         parseOptional('esqm-valor-km'),
    valor_servicio:   parseOptional('esqm-valor-serv'),
    bono_presentismo: parseOptional('esqm-bono-pres'),
  };
  const matrix = {};
  const boolValue = id => { const v=document.getElementById(id)?.value; return v===''||v==null?null:v==='true'; };
  const payType = document.getElementById('esqm-pay-type')?.value;
  const payServices=boolValue('esqm-pay-services'), payKm=boolValue('esqm-pay-km'), payPresentismo=boolValue('esqm-pay-presentismo');
  const kmBasis=document.getElementById('esqm-km-basis')?.value;
  if(payType) matrix.pay_type=payType;
  if(payServices!==null) matrix.pay_services=payServices;
  if(payKm!==null) matrix.pay_km=payKm;
  if(payPresentismo!==null) matrix.pay_presentismo=payPresentismo;
  if(kmBasis) matrix.km_basis=kmBasis;
  if(Object.keys(matrix).length) patch.compensation_matrix=matrix;
  const segs = [...document.querySelectorAll('#esqm-commission-list [data-bulk-commission]')];
  const add = segs.filter(s => s.dataset.value === 'add').map(s => s.dataset.bulkCommission);
  const remove = segs.filter(s => s.dataset.value === 'remove').map(s => s.dataset.bulkCommission);
  if (add.length || remove.length) patch.commission_changes = { add, remove };
  return patch;
}

function _actualizarPreviewEsquemaMasivo() {
  const target = _esquemaSelected.size;
  const previewEl = document.getElementById('esqm-preview');
  if (!previewEl) return;
  const p = _leerEsquemaMasivo();
  const m = p.compensation_matrix || {};
  const yes = v => v ? 'sí' : 'no';
  const items = [
    m.pay_type && `Tipo: ${PayrollMatrix.PAY_TYPE_LABELS[m.pay_type]}`,
    p.sueldo_basico != null && `Sueldo fijo $${_AR(p.sueldo_basico)}`,
    m.pay_services != null && `Pago por servicio: ${yes(m.pay_services)}`,
    p.valor_servicio != null && `Valor por servicio $${_AR(p.valor_servicio)}`,
    m.pay_km != null && `Pago por km: ${yes(m.pay_km)}`,
    p.valor_km != null && `Valor por km $${_AR(p.valor_km)}`,
    m.km_basis && `KM ${m.km_basis === 'billed' ? 'facturados' : 'reales'}`,
    m.pay_presentismo != null && `Presentismo: ${yes(m.pay_presentismo)}`,
    p.bono_presentismo != null && `Presentismo $${_AR(p.bono_presentismo)}`,
    p.commission_changes?.add.length && `Asignar ${p.commission_changes.add.length} comisi${p.commission_changes.add.length===1?'ón':'ones'}`,
    p.commission_changes?.remove.length && `Quitar ${p.commission_changes.remove.length} comisi${p.commission_changes.remove.length===1?'ón':'ones'}`,
  ].filter(Boolean);
  previewEl.innerHTML = items.length
    ? `<b>Se aplicará a ${target} chofer${target===1?'':'es'}:</b> ${items.map(_escHtml).join(' · ')}`
    : 'Todavía no cambiaste nada.';
}

async function _guardarEsquemaMasivo() {
  const patch = _leerEsquemaMasivo();
  const algo = Object.values(patch).some(v => v != null);
  if (!algo) { toast('Cambiá al menos un dato', 'error'); return; }
  if (['sueldo_basico','valor_km','valor_servicio','bono_presentismo'].some(k => patch[k] != null && !(patch[k] >= 0))) { toast('Los valores no pueden ser negativos', 'error'); return; }
  const driverIds = [..._esquemaSelected];
  const totalTarget = driverIds.length;
  if (totalTarget === 0) { toast('No hay choferes destino', 'error'); return; }
  if (!confirm(`¿Aplicar estos cambios a ${totalTarget} chofer${totalTarget===1?'':'es'}?`)) return;

  const res = await guardarPayrollSettingsMasivo(patch, { driverIds });
  if (!res.ok) { toast(res.error?.message || 'Error al aplicar cambios', 'error'); return; }
  closeModal('modal-esquema-masivo');
  toast(`Cambios aplicados a ${res.total} chofer${res.total===1?'':'es'} ✓`, 'success');
  _cargarEsquemaTab();
}

// CBU/CVU: 22 dígitos con sus dos dígitos verificadores. Alias: 6 a 20 letras, números, punto o guion.
function _cbuValido(cbu) {
  if (!/^\d{22}$/.test(cbu)) return false;
  const dv = (digits, weights) => (10 - digits.split('').reduce((s, d, i) => s + Number(d) * weights[i], 0) % 10) % 10;
  return dv(cbu.slice(0, 7), [7,1,3,9,7,1,3]) === Number(cbu[7]) && dv(cbu.slice(8, 21), [3,9,7,1,3,9,7,1,3,9,7,1,3]) === Number(cbu[21]);
}
function _leerDatosPagoEsquema() {
  const cbu = String(document.getElementById('esq-cbu')?.value || '').replace(/[\s.-]/g, '');
  const alias = String(document.getElementById('esq-alias')?.value || '').trim().toLowerCase();
  if (cbu && !_cbuValido(cbu)) throw new Error('El CBU/CVU no es válido: tienen que ser 22 números. Revisalo.');
  if (alias && !/^[a-z0-9.-]{6,20}$/.test(alias)) throw new Error('El alias tiene que tener entre 6 y 20 letras, números, puntos o guiones.');
  return { cbu: cbu || null, alias_cbu: alias || null };
}
async function _guardarEsquema() {
  const driverId = _esquemaEditDriverId;
  if (!driverId) { toast('Falta chofer', 'error'); return; }
  let matrix;
  try { matrix = PayrollMatrix.read(); } catch(error) { toast(error.message,'error'); return; }
  const payload = {
    sueldo_basico:    Number(document.getElementById('esq-basico').value)     || 0,
    valor_km:         Number(document.getElementById('esq-valor-km').value)   || 0,
    valor_servicio:   Number(document.getElementById('esq-valor-serv').value) || 0,
    bono_presentismo: Number(document.getElementById('esq-bono-pres').value)  || 0,
    compensation_matrix: matrix,
  };
  try { Object.assign(payload, _leerDatosPagoEsquema()); } catch (error) { toast(error.message, 'error'); return; }
  if ([payload.sueldo_basico, payload.valor_km, payload.valor_servicio, payload.bono_presentismo].some(n => n < 0)) {
    toast('Los valores no pueden ser negativos', 'error'); return;
  }
  // "Por servicios y km" no lleva sueldo fijo.
  if (matrix.pay_type === 'variable') payload.sueldo_basico = 0;
  if (matrix.pay_type !== 'variable' && !(payload.sueldo_basico > 0)) { toast('Ingresá el sueldo fijo mensual', 'error'); return; }
  const res = await guardarPayrollSettings(driverId, payload);
  if (!res.ok) {
    const msg = res.error?.message || res.error?.hint || res.error?.details || 'desconocido';
    console.error('[_guardarEsquema] falla:', res.error);
    toast('Error al guardar esquema: ' + msg, 'error');
    return;
  }
  closeModal('modal-esquema-edit');
  toast('Esquema guardado ✓', 'success');
  _cargarEsquemaTab();
}

// ============================================================
// SUELDOS (Payroll) — Fase 3: Mes actual + Recibo + Historial
// ============================================================

let _liquidacionesMesCache = [];
let _liquidacionesHistCache = [];
let _reciboActual = null;                // objeto liquidación
let _reciboCumplCache = [];
let _reciboEfectivosCache = [];
let _cumpModalContexto = null;           // { driverId, yyyymm, liquidacionId }

// ── Helpers ──
function _yyyymmToPeriodo(yyyymm) {
  const s = String(yyyymm);
  return `${s.slice(4,6)}/${s.slice(0,4)}`;
}
function _mesInputToYyyymm(mesStr) {
  // "2026-07" → 202607
  if (!mesStr) return null;
  const [y, m] = mesStr.split('-');
  return parseInt(y, 10) * 100 + parseInt(m, 10);
}
function _yyyymmToMesInput(yyyymm) {
  const s = String(yyyymm);
  return `${s.slice(0,4)}-${s.slice(4,6)}`;
}
function _mesActualInputVal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}
function _pillEstadoLiq(estado) {
  const cls = estado === 'pagada' ? 'ok' : estado === 'aprobada' ? 'warn' : 'err';
  const txt = estado === 'pagada' ? 'Pagada' : estado === 'aprobada' ? 'Aprobada' : 'Pendiente';
  return `<span class="pill ${cls}">${txt}</span>`;
}

// ── Extender _sueldosSwitchSub para cargar historial/mes on-demand ──
const __origSueldosSwitchSub = _sueldosSwitchSub;
_sueldosSwitchSub = function(sub, btnEl) {
  __origSueldosSwitchSub(sub, btnEl);
  if (sub === 'mes') {
    const inp = document.getElementById('pl-mes-periodo');
    if (inp && !inp.value) inp.value = _mesActualInputVal();
    _cargarLiquidacionesMes();
  } else if (sub === 'historial') {
    _initHistorialFiltros();
  }
};

// ── Mes actual ──
async function _cargarLiquidacionesMes() {
  const bodyEl  = document.getElementById('pl-mes-body');
  const statsEl = document.getElementById('pl-mes-stats');
  const inp     = document.getElementById('pl-mes-periodo');
  if (!bodyEl) return;
  if (inp && !inp.value) inp.value = _mesActualInputVal();
  const yyyymm = _mesInputToYyyymm(inp?.value);
  if (!yyyymm) { bodyEl.innerHTML = '<div class="cfg-rend-empty">Elegí un período.</div>'; return; }
  bodyEl.innerHTML = '<div class="cfg-rend-empty">Cargando liquidaciones...</div>';
  if (statsEl) statsEl.innerHTML = '';
  try {
    _liquidacionesMesCache = await cargarLiquidacionesMes(yyyymm);
    _renderLiquidacionesMes();
  } catch (err) {
    console.error('_cargarLiquidacionesMes:', err);
    bodyEl.innerHTML = '<div class="cfg-rend-empty" style="color:var(--red)">Error al cargar</div>';
  }
}

function _renderLiquidacionesMes() { PayrollView.render(_liquidacionesMesCache); }

async function _generarLiquidacionesMes() {
  const inp = document.getElementById('pl-mes-periodo');
  const yyyymm = _mesInputToYyyymm(inp?.value);
  if (!yyyymm) { toast('Elegí un período', 'error'); return; }
  let drivers;
  try { drivers = await cargarPayrollSettingsFlota(); } catch (_) { toast('No se pudieron validar los esquemas salariales', 'error'); return; }
  const configured = drivers.filter(d => d.settings);
  const missing = drivers.filter(d => !d.settings);
  if (!configured.length) { toast('No hay choferes con esquema salarial. Configuralos antes de generar.', 'error', 7000); return; }
  const omitted = missing.length ? `\n\nSe omitirán ${missing.length} sin esquema: ${missing.map(d=>d.full_name).join(', ')}.` : '';
  if (missing.length) toast(`${missing.length} chofer${missing.length===1?'':'es'} sin esquema serán omitidos`, 'warning', 7000);
  if (!confirm(`Se generarán/actualizarán ${configured.length} liquidaciones. Las aprobadas o pagadas no se modifican.${omitted}\n\n¿Continuar?`)) return;
  toast('Generando liquidaciones...', 'warning');
  const res = await generarLiquidacionesMes(yyyymm);
  if (!res.ok) { toast('Error al generar', 'error'); return; }
  const msg = `Creadas: ${res.creadas} · Actualizadas: ${res.actualizadas} · Saltadas: ${res.saltadas}`;
  const errores = (res.detalle || []).filter(d=>d.error);
  toast(msg + (errores.length ? ' · Errores: '+errores.length : ''), errores.length ? 'warning' : 'success', 5000);
  if(errores.length) toast(errores.map(d=>d.motivo || 'No se pudo calcular un chofer').join(' · '), 'error', 10000);
  if (res.nota) toast(res.nota, 'warning', 5000);
  await _cargarLiquidacionesMes();
}

async function _cambiarEstadoLiq(liquidacionId, nuevoEstado, extras = {}) {
  const res = await actualizarEstadoLiquidacion(liquidacionId, { estado: nuevoEstado, ...extras });
  if (!res.ok) { toast('Error al actualizar estado', 'error'); return; }
  toast('Estado actualizado ✓', 'success');
  await _cargarLiquidacionesMes();
  // Si el recibo está abierto sobre esta liquidación, refrescar
  if (_reciboActual?.liquidacion_id === liquidacionId) {
    const upd = _liquidacionesMesCache.find(l => l.liquidacion_id === liquidacionId);
    if (upd) { _reciboActual = upd; _renderReciboHeader(); }
  }
}

async function _marcarPagada(liquidacionId) {
  const metodo = prompt('Método de pago (efectivo / transferencia / mixto):', 'transferencia');
  if (!metodo) return;
  await _cambiarEstadoLiq(liquidacionId, 'pagada', { pagada_metodo: metodo });
}

// ── Recibo modal ──
async function _abrirReciboPayroll(liquidacionId) {
  const liq = _liquidacionesMesCache.find(l => l.liquidacion_id === liquidacionId)
           || _liquidacionesHistCache.find(l => l.liquidacion_id === liquidacionId);
  if (!liq) { toast('Liquidación no encontrada', 'error'); return; }
  _reciboActual = liq;
  const modal = document.getElementById('modal-recibo-payroll');
  if (modal && modal.parentElement !== document.body) document.body.appendChild(modal);
  openModal('modal-recibo-payroll');
  _renderReciboHeader();
  _reciboSwitch('resumen');
  // Cargar datos secundarios en paralelo
  try {
    const [cumpl, efect] = await Promise.all([
      cargarCumplimientos(liq.driver_id, liq.periodo_yyyymm),
      cargarEfectivosValidacion(liq.driver_id, liq.periodo_yyyymm),
    ]);
    _reciboCumplCache = cumpl;
    _reciboEfectivosCache = efect;
    _renderReciboObjetivos();
    _renderReciboEfectivos();
    _renderReciboJornadas();
  } catch (err) {
    console.error('_abrirReciboPayroll:', err);
  }
}

function _renderReciboHeader() {
  const liq = _reciboActual;
  if (!liq) return;
  document.getElementById('rec-chofer').textContent  = (liq.chofer_nombre || '—') + (liq.chofer_legajo ? ` · #${liq.chofer_legajo}` : '');
  document.getElementById('rec-periodo').textContent = _yyyymmToPeriodo(liq.periodo_yyyymm);
  document.getElementById('rec-estado').innerHTML    = _pillEstadoLiq(liq.estado);
  document.getElementById('rec-total').textContent   = '$' + _AR(liq.total);

  // Acciones de estado
  const accEl = document.getElementById('rec-acciones-estado');
  if (accEl) {
    const acc = [];
    if (liq.estado === 'pendiente') acc.push(`<button class="btn btn-primary" onclick="_cambiarEstadoLiq('${liq.liquidacion_id}','aprobada')" style="font-size:12px">✓ Aprobar</button>`);
    if (liq.estado === 'aprobada')  acc.push(`<button class="btn btn-primary" onclick="_marcarPagada('${liq.liquidacion_id}')" style="font-size:12px">💵 Marcar pagada</button>`);
    if (liq.estado === 'aprobada')  acc.push(`<button class="btn btn-ghost" onclick="_cambiarEstadoLiq('${liq.liquidacion_id}','pendiente')" style="font-size:12px">↺ Volver a pendiente</button>`);
    accEl.innerHTML = acc.join('');
  }
}

function _reciboSwitch(sub) {
  document.querySelectorAll('#modal-recibo-payroll .ftab').forEach(t => t.classList.toggle('active', t.dataset.recsub === sub));
  document.querySelectorAll('#modal-recibo-payroll .rec-sub').forEach(el => el.style.display = 'none');
  const target = document.getElementById('rec-sub-' + sub);
  if (target) target.style.display = 'block';
  if (sub === 'resumen') _renderReciboResumen();
  else if (sub === 'rendiciones') _renderReciboRendiciones();
}

// Utilidades reusadas por resumen y PDF
function _reciboMeta(liq) {
  const s = String(liq.periodo_yyyymm);
  const anio = parseInt(s.slice(0, 4), 10);
  const mes  = parseInt(s.slice(4, 6), 10);
  const ultDia = new Date(anio, mes, 0).getDate();
  const rangoStr = `01/${String(mes).padStart(2,'0')}/${anio} al ${String(ultDia).padStart(2,'0')}/${String(mes).padStart(2,'0')}/${anio}`;
  // ID legible: últimos 8 chars del UUID en mayúsculas.
  const idCorto = (liq.liquidacion_id || '').slice(-8).toUpperCase();
  // Snapshot con fallback derivado (registros previos a la migración de trazabilidad).
  const km = Number(liq.km_total) || 0;
  const serv = Number(liq.servicios) || 0;
  const valorKm    = Number(liq.valor_km_snapshot)         || (km   > 0 ? (Number(liq.adic_km)   || 0) / km   : 0);
  const valorServ  = Number(liq.valor_servicio_snapshot)   || (serv > 0 ? (Number(liq.adic_serv) || 0) / serv : 0);
  const bonoPresConf = Number(liq.bono_presentismo_snapshot) || Number(liq.bono_presentismo) || 0;
  return { anio, mes, rangoStr, idCorto, valorKm, valorServ, bonoPresConf };
}

function _renderReciboResumen() {
  const liq = _reciboActual;
  if (!liq) return;
  const el = document.getElementById('rec-sub-resumen');
  if (!el) return;
  const row = (label, val, opts = {}) => `
    <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);${opts.strong?'font-weight:700;font-size:15px':''}">
      <span style="color:${opts.strong?'var(--fg)':'var(--muted)'};font-size:${opts.strong?'14px':'12px'};max-width:70%">${label}</span>
      <span style="font-family:'DM Mono',monospace;color:${opts.color||'var(--fg)'}">${val}</span>
    </div>`;
  const meta = _reciboMeta(liq);
  const presMostrado = liq.presentismo_paga ? Number(liq.bono_presentismo)||0 : 0;
  const ajusteRend   = Number(liq.ajuste_rendiciones) || 0;
  const bruto = (Number(liq.sueldo_basico)||0) + (Number(liq.adic_km)||0) + (Number(liq.adic_serv)||0) + presMostrado + (Number(liq.bonos_objetivos)||0) + (Number(liq.bonus_monthly)||0) + (Number(liq.commission_total)||0);
  const snapLock = (liq.estado === 'aprobada' || liq.estado === 'pagada') ? ' 🔒' : '';

  // Fórmulas legibles para km / servicios.
  const kmDetalle   = meta.valorKm   > 0 ? `<span style="color:var(--muted);font-size:11px;display:block;margin-top:2px">${_AR(liq.km_total)} km × $${_AR(meta.valorKm)}/km</span>` : '';
  const servDetalle = meta.valorServ > 0 ? `<span style="color:var(--muted);font-size:11px;display:block;margin-top:2px">${liq.servicios} × $${_AR(meta.valorServ)}/servicio</span>` : '';

  // Presentismo siempre visible con criterio.
  const presLabel = liq.presentismo_paga
    ? `Presentismo ✓ <span style="color:var(--muted);font-size:11px;display:block;margin-top:2px">Bono configurado ($${_AR(meta.bonoPresConf)}) · sin incidentes en el período</span>`
    : `Presentismo ✗ <span style="color:var(--muted);font-size:11px;display:block;margin-top:2px">Bono configurado ($${_AR(meta.bonoPresConf)}) · no se paga: hubo incidente(s) en el período o sin jornadas</span>`;

  // Ajuste rendiciones siempre visible con criterio.
  const ajusteLabel = ajusteRend > 0
    ? `Descuentos por rendición${snapLock} <span style="color:var(--muted);font-size:11px;display:block;margin-top:2px">Faltante neto del mes ≥ $500 (sobrantes compensan)</span>`
    : `Descuentos por rendición${snapLock} <span style="color:var(--muted);font-size:11px;display:block;margin-top:2px">Sin faltante neto por sobre la tolerancia de $500</span>`;
  const ajusteVal = ajusteRend > 0 ? `- $${_AR(ajusteRend)}` : '$0';

  el.innerHTML = `
    <div style="padding:10px 12px;background:var(--bg-elev);border-radius:8px;margin-bottom:14px;font-size:11px;color:var(--muted);line-height:1.6">
      <div><strong style="color:var(--fg)">Recibo N° ${meta.idCorto}</strong> · Período ${meta.rangoStr}</div>
      ${liq.generada_at ? `<div>Emitido: ${new Date(liq.generada_at).toLocaleString('es-AR')}</div>` : ''}
      ${liq.aprobada_at ? `<div>Aprobado: ${new Date(liq.aprobada_at).toLocaleString('es-AR')}${liq.aprobador_nombre ? ' por ' + _escHtml(liq.aprobador_nombre) : ''}</div>` : ''}
      ${liq.pagada_at   ? `<div>Pagado${liq.pagada_metodo ? ': ' + _escHtml(liq.pagada_metodo) : ''}</div>` : ''}
    </div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px">
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">Jornadas</div><div class="cfg-rend-stat-val">${liq.jornadas}</div></div>
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">KM totales</div><div class="cfg-rend-stat-val" style="font-family:'DM Mono',monospace">${_AR(liq.km_total)}</div></div>
      <div class="cfg-rend-stat"><div class="cfg-rend-stat-lbl">Servicios</div><div class="cfg-rend-stat-val">${liq.servicios}</div></div>
    </div>
    ${row('Sueldo básico',                      '$' + _AR(liq.sueldo_basico))}
    ${row('Adicional por km' + kmDetalle,       '$' + _AR(liq.adic_km))}
    ${row('Adicional por servicios' + servDetalle, '$' + _AR(liq.adic_serv))}
    ${row(presLabel,                            '$' + _AR(presMostrado), { color: liq.presentismo_paga?'#4ade80':'var(--muted)' })}
    ${row('Bonos mensuales', '$' + _AR(liq.bonus_monthly || 0))}
    ${row('Comisiones por concepto', '$' + _AR(liq.commission_total || 0))}
    ${PayrollMatrix.receiptHtml(liq)}
    ${Number(liq.bonos_objetivos) ? row('Bonos por objetivos (histórico)', '$' + _AR(liq.bonos_objetivos)) : ''}
    ${row('Subtotal bruto',                     '$' + _AR(bruto), { color:'var(--muted)' })}
    ${row(ajusteLabel,                          ajusteVal, { color: ajusteRend > 0 ? 'var(--red)' : 'var(--muted)' })}
    ${row('TOTAL',                              '$' + _AR(liq.total), { strong:true, color:'var(--amber)' })}
    ${liq.notas ? `<div style="margin-top:14px;padding:10px 12px;background:var(--bg-elev);border-radius:8px;font-size:12px;color:var(--muted)"><strong>Notas:</strong> ${_escHtml(liq.notas)}</div>` : ''}
  `;
}

async function _renderReciboJornadas() {
  const liq = _reciboActual;
  if (!liq) return;
  const el = document.getElementById('rec-sub-jornadas');
  if (!el) return;
  el.innerHTML = '<div class="cfg-rend-empty">Cargando jornadas...</div>';

  // Fetch jornadas del período + remitos para contar servicios/día
  const s = String(liq.periodo_yyyymm);
  const anio = parseInt(s.slice(0,4), 10);
  const mes  = parseInt(s.slice(4,6), 10);
  const desde = `${anio}-${String(mes).padStart(2,'0')}-01`;
  const ult   = new Date(anio, mes, 0).getDate();
  const hasta = `${anio}-${String(mes).padStart(2,'0')}-${String(ult).padStart(2,'0')}`;

  try {
    const [jornRes, remRes] = await Promise.all([
      _db.from('daily_logs')
        .select('log_id, log_date, km_inicio, km_final, status, plate:trucks(plate)')
        .eq('driver_id', liq.driver_id)
        .eq('status', 'closed')
        .gte('log_date', desde)
        .lte('log_date', hasta)
        .order('log_date', { ascending: true }),
      _db.from('remitos')
        .select('remito_id, created_at_device')
        .eq('driver_id', liq.driver_id)
        .eq('status', 'firmado')
        .gte('created_at_device', desde + 'T00:00:00-03:00')
        .lte('created_at_device', hasta + 'T23:59:59-03:00'),
    ]);
    const jorn = jornRes.data || [];
    const rem  = remRes.data  || [];
    // Contar remitos por día
    const remPorDia = {};
    rem.forEach(r => {
      const d = (r.created_at_device || '').slice(0, 10);
      remPorDia[d] = (remPorDia[d] || 0) + 1;
    });
    if (!jorn.length) {
      el.innerHTML = '<div class="cfg-rend-empty">Sin jornadas cerradas en el período.</div>';
      return;
    }
    const rows = jorn.map(j => {
      const km = Math.max(0, (Number(j.km_final)||0) - (Number(j.km_inicio)||0));
      const servs = remPorDia[j.log_date] || 0;
      const plate = j.plate?.plate || '—';
      return `<tr>
        <td>${j.log_date}</td>
        <td>${_escHtml(plate)}</td>
        <td style="text-align:right;font-family:'DM Mono',monospace">${_AR(km)}</td>
        <td style="text-align:right">${servs}</td>
      </tr>`;
    }).join('');
    el.innerHTML = `<table class="cfg-rend-table"><thead><tr><th>Fecha</th><th>Camión</th><th>KM</th><th>Servicios</th></tr></thead><tbody>${rows}</tbody></table>`;
  } catch (err) {
    console.error('_renderReciboJornadas:', err);
    el.innerHTML = '<div class="cfg-rend-empty" style="color:var(--red)">Error al cargar jornadas</div>';
  }
}

function _renderReciboObjetivos() {
  const liq = _reciboActual;
  if (!liq) return;
  const el = document.getElementById('rec-sub-objetivos');
  if (!el) return;
  const cargar = `<button class="btn btn-primary" onclick="_abrirCumplimientoModal('${liq.driver_id}', ${liq.periodo_yyyymm}, '${liq.liquidacion_id}')" style="font-size:12px;padding:7px 13px">+ Cargar cumplimiento</button>`;

  if (!_reciboCumplCache.length) {
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div style="color:var(--muted);font-size:12px">Sin cumplimientos cargados aún.</div>
        ${cargar}
      </div>`;
    return;
  }
  const rows = _reciboCumplCache.map(c => `
    <tr>
      <td>${c.fecha}</td>
      <td>${_escHtml(c.payroll_objetivos?.nombre || '—')}</td>
      <td style="text-align:right;font-family:'DM Mono',monospace">${_AR(c.cantidad)}</td>
      <td style="text-align:right;font-family:'DM Mono',monospace">$${_AR(c.bonus_calculado)}</td>
      <td style="color:var(--muted);font-size:11px">${c.ref_tipo}${c.ref_id?': '+_escHtml(c.ref_id):''}</td>
      <td style="text-align:right"><button class="cfg-rend-btn-mini" onclick="_borrarCumplimiento('${c.cumplimiento_id}')">🗑</button></td>
    </tr>`).join('');
  const total = _reciboCumplCache.reduce((s,c) => s + (Number(c.bonus_calculado)||0), 0);
  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <div style="color:var(--muted);font-size:12px">Cumplimientos del período · Total bonos: <strong style="color:var(--amber);font-family:'DM Mono',monospace">$${_AR(total)}</strong></div>
      ${cargar}
    </div>
    <table class="cfg-rend-table"><thead><tr><th>Fecha</th><th>Objetivo</th><th>Cantidad</th><th>Bono</th><th>Ref.</th><th></th></tr></thead><tbody>${rows}</tbody></table>
  `;
}

function _renderReciboEfectivos() {
  const el = document.getElementById('rec-sub-efectivos');
  if (!el) return;
  if (!_reciboEfectivosCache.length) {
    el.innerHTML = '<div class="cfg-rend-empty">Sin cobros en efectivo registrados en el período. Nada que validar.</div>';
    return;
  }
  const rows = _reciboEfectivosCache.map(e => {
    const semaforo = e.estado === 'ok' ? '<span style="color:#22c55e">●</span>' : e.estado === 'warn' ? '<span style="color:#f59e0b">●</span>' : '<span style="color:var(--red)">●</span>';
    const declaradoTxt = e.declarado === null ? '<span style="color:var(--red)">— (sin rendir)</span>' : ('$' + _AR(e.declarado));
    const deltaColor = Math.abs(e.delta) < 50 ? 'var(--muted)' : e.delta < 0 ? '#ef4444' : '#4ade80';
    const deltaTxt = e.delta === 0 ? '$0' : (e.delta > 0 ? '+$' : '−$') + _AR(Math.abs(e.delta));
    return `<tr>
      <td>${semaforo}</td>
      <td>${e.fecha}</td>
      <td>${_escHtml(e.concepto)}</td>
      <td style="text-align:right;font-family:'DM Mono',monospace">$${_AR(e.calculado)}</td>
      <td style="text-align:right;font-family:'DM Mono',monospace">${declaradoTxt}</td>
      <td style="text-align:right;font-family:'DM Mono',monospace;color:${deltaColor};font-weight:600">${deltaTxt}</td>
    </tr>`;
  }).join('');
  const problemas = _reciboEfectivosCache.filter(e => e.estado !== 'ok').length;
  el.innerHTML = `
    <div style="margin-bottom:10px;color:var(--muted);font-size:12px">
      Compara día por día el efectivo que el chofer debería haber entregado (según sus remitos) con lo que entregó en la rendición.
      ${problemas>0?`<span style="color:#ef4444;font-weight:600"> · ${problemas} día(s) con diferencias.</span>`:''}
    </div>
    <table class="cfg-rend-table"><thead><tr><th></th><th>Fecha</th><th>Concepto</th><th>Debería entregar</th><th>Entregó</th><th>Diferencia</th></tr></thead><tbody>${rows}</tbody></table>
  `;
}

// ── Cumplimientos ──
function _abrirCumplimientoModal(driverId, yyyymm, liquidacionId) {
  _cumpModalContexto = { driverId, yyyymm, liquidacionId, refs: null };
  const modal = document.getElementById('modal-cumplimiento-nuevo');
  if (!modal) { toast('Modal no encontrado', 'error'); return; }
  if (modal.parentElement !== document.body) document.body.appendChild(modal);
  const chofer = _reciboActual?.chofer_nombre || '—';
  document.getElementById('cump-chofer-per').textContent = `${chofer} · ${_yyyymmToPeriodo(yyyymm)}`;
  document.getElementById('cump-cantidad').value = '';
  document.getElementById('cump-ref').value = '';
  document.getElementById('cump-ref-tipo').value = 'patente';
  document.getElementById('cump-fecha').value = new Date().toISOString().slice(0,10);
  // Cargar objetivos activos en el select
  const sel = document.getElementById('cump-objetivo');
  cargarObjetivos().then(objs => {
    sel.innerHTML = objs.map(o => `<option value="${o.objetivo_id}" data-tipo="${o.tipo}" data-valor="${o.valor}">${_escHtml(o.nombre)} — ${o.tipo==='porcentaje'?o.valor+'%':'$'+_AR(o.valor)}</option>`).join('');
    _cumpActualizarPreview();
  });
  // Cargar referencias posibles (patentes/socios/servicios) del chofer en el período
  cargarRefsCumplimiento(driverId, yyyymm).then(refs => {
    _cumpModalContexto.refs = refs;
    _cumpActualizarDatalist();
  });
  sel.onchange = _cumpActualizarPreview;
  document.getElementById('cump-cantidad').oninput = _cumpActualizarPreview;
  document.getElementById('cump-ref-tipo').onchange = _cumpActualizarDatalist;
  openModal('modal-cumplimiento-nuevo');
}

function _cumpActualizarDatalist() {
  const refs = _cumpModalContexto?.refs;
  const tipo = document.getElementById('cump-ref-tipo').value;
  const dl = document.getElementById('cump-ref-opts');
  const inp = document.getElementById('cump-ref');
  const hint = document.getElementById('cump-ref-hint');
  if (!dl || !refs) return;
  const list = tipo === 'patente' ? refs.patentes
             : tipo === 'socio'   ? refs.socios
             : refs.servicios;
  dl.innerHTML = list.map(v => `<option value="${_escHtml(v)}">`).join('');
  if (inp) inp.value = '';
  const label = tipo === 'patente' ? 'patente' : tipo === 'socio' ? 'razón social' : 'nro de servicio';
  if (hint) {
    hint.innerHTML = list.length
      ? `Elegí una <strong>${label}</strong> de las ${list.length} opciones del chofer en el período.`
      : `<span style="color:#f59e0b">⚠ El chofer no tiene remitos con ${label} en este período.</span>`;
  }
}

function _cumpActualizarPreview() {
  const sel = document.getElementById('cump-objetivo');
  const opt = sel?.selectedOptions?.[0];
  const tipo  = opt?.dataset?.tipo;
  const valor = Number(opt?.dataset?.valor) || 0;
  const cant  = Number(document.getElementById('cump-cantidad').value) || 0;
  const hint = document.getElementById('cump-cant-hint');
  const lbl  = document.getElementById('cump-cant-lbl');
  let bono = 0;
  if (tipo === 'fijo') {
    bono = cant * valor;
    if (lbl)  lbl.innerHTML = 'Cantidad de unidades <span style="color:var(--red)">*</span>';
    if (hint) hint.textContent = `Bono = cantidad × $${_AR(valor)} por unidad.`;
  } else if (tipo === 'porcentaje') {
    bono = (cant * valor) / 100;
    if (lbl)  lbl.innerHTML = 'Monto base ($) <span style="color:var(--red)">*</span>';
    if (hint) hint.textContent = `Bono = ${valor}% del monto base.`;
  }
  document.getElementById('cump-bono-preview').textContent = '$' + _AR(bono);
}

async function _guardarCumplimiento() {
  const ctx = _cumpModalContexto;
  if (!ctx) return;
  const sel = document.getElementById('cump-objetivo');
  const opt = sel?.selectedOptions?.[0];
  const objetivo_id = sel.value;
  if (!objetivo_id) { toast('Elegí un objetivo', 'error'); return; }
  const cant = Number(document.getElementById('cump-cantidad').value);
  if (!(cant > 0)) { toast('Cantidad inválida', 'error'); return; }
  const tipo  = opt?.dataset?.tipo;
  const valor = Number(opt?.dataset?.valor) || 0;
  const bono  = tipo === 'porcentaje' ? (cant * valor) / 100 : cant * valor;
  const fecha = document.getElementById('cump-fecha').value || new Date().toISOString().slice(0,10);
  const refTipo = document.getElementById('cump-ref-tipo')?.value || 'patente';
  const ref     = document.getElementById('cump-ref').value.trim();
  if (!ref) { toast('La referencia es obligatoria', 'error'); return; }
  const refs = ctx.refs;
  const listaVal = refs
    ? (refTipo === 'patente' ? refs.patentes
      : refTipo === 'socio'   ? refs.socios
      : refs.servicios)
    : [];
  if (!listaVal.some(v => String(v).toLowerCase() === ref.toLowerCase())) {
    toast('La referencia no coincide con ninguna del período', 'error', 4500);
    return;
  }

  const res = await crearCumplimiento({
    objetivo_id,
    driver_id: ctx.driverId,
    periodo_yyyymm: ctx.yyyymm,
    fecha,
    cantidad: cant,
    bonus_calculado: bono,
    ref_tipo: refTipo,
    ref_id: ref,
  });
  if (!res.ok) { toast('Error al guardar cumplimiento', 'error'); return; }
  closeModal('modal-cumplimiento-nuevo');
  toast('Cumplimiento cargado ✓ · Regenerá el mes para actualizar totales', 'success', 5000);
  // Recargar cumplimientos del recibo abierto
  if (_reciboActual?.driver_id === ctx.driverId && _reciboActual?.periodo_yyyymm === ctx.yyyymm) {
    _reciboCumplCache = await cargarCumplimientos(ctx.driverId, ctx.yyyymm);
    _renderReciboObjetivos();
  }
}

async function _borrarCumplimiento(cumplimientoId) {
  if (!confirm('¿Borrar este cumplimiento? Regenerá el mes para actualizar el total.')) return;
  const res = await borrarCumplimiento(cumplimientoId);
  if (!res.ok) { toast('Error al borrar', 'error'); return; }
  toast('Cumplimiento borrado ✓', 'success');
  if (_reciboActual) {
    _reciboCumplCache = await cargarCumplimientos(_reciboActual.driver_id, _reciboActual.periodo_yyyymm);
    _renderReciboObjetivos();
  }
}

// ── Export PDF (usa window.print sobre un div temporal) ──
// Genera un data-URL PNG con el QR del liquidacion_id, o null si la librería no está.
function _qrDataUrl(payload) {
  try {
    if (typeof qrcode !== 'function') return null;
    const q = qrcode(0, 'M');
    q.addData(payload);
    q.make();
    return q.createDataURL(4, 0);
  } catch (err) {
    console.warn('_qrDataUrl:', err);
    return null;
  }
}

function _exportarReciboPDF(liquidacion = null) {
  const liq = liquidacion || _reciboActual;
  if (!liq) return;
  const meta = _reciboMeta(liq);
  const presMostrado = liq.presentismo_paga ? Number(liq.bono_presentismo) || 0 : 0;
  const ajusteRend   = Number(liq.ajuste_rendiciones) || 0;
  // Novedades del mes (etapa 2): las carga el panel de sueldos en liq.novedades.
  const _novSuma = ['bono','horas_extra','viatico'];
  const novHaberes = (liq.novedades || []).filter(n => _novSuma.includes(n.tipo));
  const novDescuentos = (liq.novedades || []).filter(n => !_novSuma.includes(n.tipo));
  const _novRow = (n, signo) => `<tr class="${signo ? 'desc-row' : ''}"><td>${_escHtml(n.concepto)}${n.nota ? `<div class="muted">${_escHtml(n.nota)}</div>` : ''}</td><td class="right">${signo}$${_AR(n.importe)}</td></tr>`;
  const bruto = (Number(liq.sueldo_basico)||0) + (Number(liq.adic_km)||0) + (Number(liq.adic_serv)||0) + presMostrado + (Number(liq.bonos_objetivos)||0) + (Number(liq.bonus_monthly)||0) + (Number(liq.commission_total)||0) + novHaberes.reduce((t, n) => t + (Number(n.importe)||0), 0);
  const emitidoStr  = liq.generada_at ? new Date(liq.generada_at).toLocaleString('es-AR') : new Date().toLocaleString('es-AR');
  const aprobadoStr = liq.aprobada_at ? `${new Date(liq.aprobada_at).toLocaleString('es-AR')}${liq.aprobador_nombre ? ' · ' + _escHtml(liq.aprobador_nombre) : ''}` : null;
  const pagadoStr   = liq.pagada_at   ? (liq.pagada_metodo ? _escHtml(liq.pagada_metodo) : '—') : null;

  const kmFormula   = meta.valorKm   > 0 ? `${_AR(liq.km_total)} km × $${_AR(meta.valorKm)}/km` : '—';
  const servFormula = meta.valorServ > 0 ? `${liq.servicios} × $${_AR(meta.valorServ)}` : '—';

  const presDetalle = liq.presentismo_paga
    ? `Bono $${_AR(meta.bonoPresConf)} · Criterio: sin incidentes en el período`
    : `Bono configurado $${_AR(meta.bonoPresConf)} · No se paga: hubo incidente(s) o sin jornadas`;

  const ajusteDetalle = liq.cash_snapshot
    ? (liq.cash_snapshot.presented===null?'Pendiente de rendición mensual · sin descuento':'Esperado menos gastos en efectivo, comparado con el total presentado por Administración')
    : 'Importe histórico guardado en el recibo';

  const qrPayload = `liq:${liq.liquidacion_id}`;
  const qrImg = _qrDataUrl(qrPayload);

  const html = `
    <html><head><title>Recibo ${_escHtml(liq.chofer_nombre)} ${_yyyymmToPeriodo(liq.periodo_yyyymm)}</title>
    <style>
      @page { size: A4; margin: 0; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #1a1a1a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .page { min-height: 297mm; padding: 0 0 22mm 0; display: flex; flex-direction: column; }
      .band { background: #0f3460; color: #fff; padding: 18px 26px; display: flex; justify-content: space-between; align-items: center; border-bottom: 4px solid #d4a017; }
      .band .brand { font-size: 22px; font-weight: 800; letter-spacing: 1px; }
      .band .brand small { display: block; font-size: 10px; font-weight: 400; letter-spacing: 3px; opacity: 0.85; margin-top: 2px; }
      .band .doc { text-align: right; font-size: 11px; line-height: 1.5; }
      .band .doc .num { font-size: 15px; font-weight: 700; letter-spacing: 0.5px; }
      .content { flex: 1; padding: 20px 26px 0 26px; }
      .chofer-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0; border: 1px solid #d6d6d6; border-radius: 6px; overflow: hidden; margin-bottom: 20px; }
      .chofer-grid .cell { padding: 10px 14px; border-bottom: 1px solid #eee; border-right: 1px solid #eee; }
      .chofer-grid .cell:nth-child(2n) { border-right: none; }
      .chofer-grid .cell:nth-last-child(-n+2) { border-bottom: none; }
      .chofer-grid .lbl { font-size: 9px; letter-spacing: 1.5px; text-transform: uppercase; color: #888; font-weight: 600; margin-bottom: 2px; }
      .chofer-grid .val { font-size: 12.5px; color: #1a1a1a; font-weight: 500; }
      .chofer-grid .full { grid-column: 1 / -1; }
      h2 { font-size: 11px; margin: 0 0 8px 0; padding: 7px 12px; background: #0f3460; color: #fff; text-transform: uppercase; letter-spacing: 2px; font-weight: 700; border-radius: 4px 4px 0 0; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 12px; border: 1px solid #e5e5e5; border-top: none; border-radius: 0 0 4px 4px; }
      td, th { padding: 8px 12px; border-bottom: 1px solid #f0f0f0; text-align: left; vertical-align: top; }
      tr:last-child td { border-bottom: none; }
      .right { text-align: right; font-family: 'DM Mono', 'Courier New', monospace; white-space: nowrap; font-weight: 500; }
      .muted { color: #7a7a7a; font-size: 10.5px; margin-top: 2px; }
      .subtotal-row td { color: #555; background: #fafafa; font-weight: 600; border-top: 1px solid #e5e5e5; }
      .total-row td { font-weight: 800; font-size: 16px; background: #0f3460; color: #fff; padding: 14px 12px; letter-spacing: 0.5px; border-bottom: none; }
      .total-row .right { color: #fff; font-size: 18px; }
      .desc-row .right { color: #b91c1c; }
      .foot { padding: 0 26px; margin-top: auto; }
      .foot-inner { display: grid; grid-template-columns: 1fr 1fr auto; gap: 24px; align-items: end; padding: 18px 0 12px 0; border-top: 1px solid #ddd; }
      .firma { text-align: center; padding-top: 30px; }
      .firma .line { border-top: 1px solid #333; margin-bottom: 6px; }
      .firma .rol { font-size: 10px; letter-spacing: 2px; text-transform: uppercase; color: #555; font-weight: 600; }
      .firma .name { font-size: 11px; color: #1a1a1a; margin-top: 3px; }
      .verif { text-align: center; padding: 8px 10px; border: 1px solid #d6d6d6; border-radius: 6px; background: #fafafa; }
      .verif img { width: 78px; height: 78px; display: block; margin: 0 auto 4px; }
      .verif .lbl { font-size: 8px; letter-spacing: 1.5px; text-transform: uppercase; color: #666; font-weight: 600; }
      .verif .id { font-family: 'DM Mono', 'Courier New', monospace; font-size: 9px; color: #333; margin-top: 2px; }
      .aviso { margin: 10px 26px 0 26px; padding: 8px 12px; font-size: 9px; color: #777; line-height: 1.5; text-align: justify; border-top: 1px dashed #ccc; padding-top: 10px; }
      .aviso strong { color: #555; }
    </style></head><body>
      <div class="page">
        <div class="band">
          <div class="brand">SIGMA REMOLQUES<small>SERVICIO DE AUXILIO 24 HS</small></div>
          <div class="doc">
            <div class="num">RECIBO N° ${meta.idCorto}</div>
            <div>Emitido: ${emitidoStr}</div>
          </div>
        </div>

        <div class="content">
          <div class="chofer-grid">
            <div class="cell full">
              <div class="lbl">Chofer</div>
              <div class="val">${_escHtml(liq.chofer_nombre)}${liq.chofer_legajo ? ' · Legajo #' + _escHtml(liq.chofer_legajo) : ''}</div>
            </div>
            <div class="cell">
              <div class="lbl">Período</div>
              <div class="val">${_yyyymmToPeriodo(liq.periodo_yyyymm)}</div>
            </div>
            <div class="cell">
              <div class="lbl">Rango</div>
              <div class="val">${meta.rangoStr}</div>
            </div>
            <div class="cell">
              <div class="lbl">Estado</div>
              <div class="val">${_escHtml(liq.estado)}</div>
            </div>
            <div class="cell">
              <div class="lbl">${liq.estado === 'pagada' ? 'Pagado' : (liq.estado === 'aprobada' ? 'Aprobado' : 'Trazabilidad')}</div>
              <div class="val" style="font-size:11px">${pagadoStr || aprobadoStr || '—'}</div>
            </div>
          </div>

          <h2>Producción del mes</h2>
          <table>
            <tr><td>Jornadas trabajadas</td><td class="right">${liq.jornadas}</td></tr>
            <tr><td>KM totales</td><td class="right">${_AR(liq.km_total)}</td></tr>
            <tr><td>Servicios (remitos firmados)</td><td class="right">${liq.servicios}</td></tr>
          </table>

          <h2>Liquidación</h2>
          <table>
            <tr><td>Sueldo básico</td><td class="right">$${_AR(liq.sueldo_basico)}</td></tr>
            <tr><td>Adicional por km<div class="muted">${kmFormula}</div></td><td class="right">$${_AR(liq.adic_km)}</td></tr>
            <tr><td>Adicional por servicios<div class="muted">${servFormula}</div></td><td class="right">$${_AR(liq.adic_serv)}</td></tr>
            <tr><td>Presentismo ${liq.presentismo_paga ? '✓' : '✗'}<div class="muted">${presDetalle}</div></td><td class="right">$${_AR(presMostrado)}</td></tr>
            <tr><td>Bonos mensuales</td><td class="right">$${_AR(liq.bonus_monthly || 0)}</td></tr><tr><td>Comisiones por concepto</td><td class="right">$${_AR(liq.commission_total || 0)}</td></tr><tr><td colspan="2">${PayrollMatrix.receiptHtml(liq)}</td></tr>${Number(liq.bonos_objetivos)?`<tr><td>Bonos por objetivos (histórico)</td><td class="right">$${_AR(liq.bonos_objetivos)}</td></tr>`:''}
            ${novHaberes.map(n => _novRow(n, '')).join('')}
            <tr class="subtotal-row"><td>Subtotal bruto</td><td class="right">$${_AR(bruto)}</td></tr>
            <tr class="desc-row"><td>Descuentos por rendición<div class="muted">${ajusteDetalle}</div></td><td class="right">${ajusteRend > 0 ? '- $' + _AR(ajusteRend) : '$0'}</td></tr>
            ${novDescuentos.map(n => _novRow(n, '- ')).join('')}
            <tr class="total-row"><td>TOTAL A COBRAR</td><td class="right">$${_AR(liq.total)}</td></tr>
          </table>
        </div>

        <div class="foot">
          <div class="foot-inner">
            <div class="firma">
              <div class="line"></div>
              <div class="rol">Firma empleador</div>
              <div class="name">Sigma Remolques</div>
            </div>
            <div class="firma">
              <div class="line"></div>
              <div class="rol">Firma chofer</div>
              <div class="name">${_escHtml(liq.chofer_nombre)}</div>
            </div>
            <div class="verif">
              ${qrImg ? `<img src="${qrImg}" alt="QR verificación" />` : ''}
              <div class="lbl">Verificación</div>
              <div class="id">${meta.idCorto}</div>
            </div>
          </div>
          <div class="aviso">
            <strong>Aviso:</strong> Comprobante <strong>interno</strong> de liquidación emitido por el sistema. No constituye recibo de sueldo con validez fiscal ni legal en los términos de la Ley de Contrato de Trabajo. Sirve exclusivamente como registro de cálculo y control entre empleador y empleado. Cualquier discrepancia debe comunicarse dentro del período de pago.
          </div>
        </div>
      </div>
    </body></html>`;
  const w = window.open('', '_blank');
  if (!w) { toast('Bloqueado por popup. Habilitá popups.', 'error'); return; }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
}

// ── Historial ──
function _initHistorialFiltros() {
  const anioSel = document.getElementById('pl-hist-anio');
  if (anioSel && !anioSel.options.length) {
    const cur = new Date().getFullYear();
    const opts = ['<option value="">Todos los años</option>'];
    for (let y = cur; y >= cur - 4; y--) opts.push(`<option value="${y}">${y}</option>`);
    anioSel.innerHTML = opts.join('');
    anioSel.value = String(cur);
  }
  const chSel = document.getElementById('pl-hist-chofer');
  if (chSel && chSel.options.length === 1 && Array.isArray(_esquemaCache) && _esquemaCache.length) {
    chSel.innerHTML = '<option value="">Todos los choferes</option>' + _esquemaCache.map(c => `<option value="${c.user_id}">${_escHtml(c.full_name)}</option>`).join('');
  } else if (chSel && chSel.options.length === 1) {
    // Cargar bajo demanda
    cargarPayrollSettingsFlota().then(list => {
      _esquemaCache = list;
      chSel.innerHTML = '<option value="">Todos los choferes</option>' + list.map(c => `<option value="${c.user_id}">${_escHtml(c.full_name)}</option>`).join('');
    });
  }
  _cargarHistorialLiquidaciones();
}

async function _cargarHistorialLiquidaciones() {
  const bodyEl = document.getElementById('pl-hist-body');
  if (!bodyEl) return;
  bodyEl.innerHTML = '<div class="cfg-rend-empty">Cargando historial...</div>';
  const anio = parseInt(document.getElementById('pl-hist-anio')?.value, 10) || null;
  const chof = document.getElementById('pl-hist-chofer')?.value || null;
  try {
    _liquidacionesHistCache = await cargarLiquidacionHistorial({ anio, driverId: chof });
    _renderHistorialTabla();
  } catch (err) {
    console.error('_cargarHistorialLiquidaciones:', err);
    bodyEl.innerHTML = '<div class="cfg-rend-empty" style="color:var(--red)">Error al cargar</div>';
  }
}

function _renderHistorialTabla() {
  const bodyEl = document.getElementById('pl-hist-body');
  if (!bodyEl) return;
  const estadoFiltro = document.getElementById('pl-hist-estado')?.value || '';
  let list = _liquidacionesHistCache.slice();
  if (estadoFiltro) list = list.filter(l => l.estado === estadoFiltro);
  if (!list.length) {
    bodyEl.innerHTML = '<div class="cfg-rend-empty">Sin resultados.</div>';
    return;
  }
  const rows = list.map(l => `
    <tr onclick="_abrirReciboPayroll('${l.liquidacion_id}')" style="cursor:pointer">
      <td>${_yyyymmToPeriodo(l.periodo_yyyymm)}</td>
      <td>${_escHtml(l.chofer_nombre)}</td>
      <td style="text-align:right;font-family:'DM Mono',monospace;font-weight:600">$${_AR(l.total)}</td>
      <td>${_pillEstadoLiq(l.estado)}</td>
      <td style="color:var(--muted);font-size:11px">${l.pagada_at ? new Date(l.pagada_at).toLocaleDateString('es-AR') : l.aprobada_at ? new Date(l.aprobada_at).toLocaleDateString('es-AR') : new Date(l.created_at).toLocaleDateString('es-AR')}</td>
    </tr>`).join('');
  bodyEl.innerHTML = `<table class="cfg-rend-table"><thead><tr><th>Período</th><th>Chofer</th><th>Total</th><th>Estado</th><th>Última acción</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ── Sub-vista Rendiciones dentro del modal-recibo ──
async function _renderReciboRendiciones() {
  const liq = _reciboActual;
  if (!liq) return;
  const el = document.getElementById('rec-sub-rendiciones');
  if (!el) return;
  el.innerHTML = '<div class="cfg-rend-empty">Cargando rendiciones del período...</div>';
  try {
    const { rendiciones } = await cargarRendicionesPeriodo(liq.periodo_yyyymm, liq.driver_id);
    const ajusteGuardado = Number(liq.ajuste_rendiciones) || 0;
    // Faltante NETO del mes (sobrantes compensan) + tolerancia — misma fórmula que la liquidación
    const diffMes  = rendiciones.reduce((s, r) => s + r._diff, 0);
    const faltNeto = Math.max(0, -diffMes);
    const faltCalc = faltNeto >= PAYROLL_TOLERANCIA_RENDICION ? faltNeto : 0;
    const congelado = liq.estado === 'aprobada' || liq.estado === 'pagada';

    if (!rendiciones.length) {
      el.innerHTML = `
        <div style="padding:14px;background:var(--bg-elev);border-radius:8px;color:var(--muted);font-size:13px;text-align:center">
          Sin rendiciones en el período.
        </div>
        <div style="margin-top:12px;padding:10px 12px;background:var(--bg-elev);border-radius:8px;font-size:12px">
          <span style="color:var(--muted)">Descuento aplicado en este recibo:</span>
          <span style="font-family:'DM Mono',monospace;font-weight:600;color:${ajusteGuardado>0?'var(--red)':'var(--fg)'}">$${_AR(ajusteGuardado)}</span>
          ${congelado ? '<span style="color:var(--muted);margin-left:8px">🔒 fijado</span>' : ''}
        </div>`;
      return;
    }

    const rows = rendiciones.map(r => {
      const sem = r._faltante > 0 ? '<span style="color:var(--red)">●</span>' : r._sobrante > 0 ? '<span style="color:#f59e0b">●</span>' : '<span style="color:#22c55e">●</span>';
      const diffTxt = r._faltante > 0
        ? `<span style="color:var(--red);font-weight:600">-$${_AR(r._faltante)}</span>`
        : r._sobrante > 0
        ? `<span style="color:#f59e0b">+$${_AR(r._sobrante)}</span>`
        : `<span style="color:var(--muted)">$0</span>`;
      return `<tr>
        <td>${new Date(r.fecha + 'T00:00:00').toLocaleDateString('es-AR')}</td>
        <td style="text-align:right;font-family:'DM Mono',monospace">$${_AR(r.efectivo_declarado)}</td>
        <td style="text-align:right;font-family:'DM Mono',monospace">$${_AR(r.efectivo_esperado)}</td>
        <td style="text-align:right;font-family:'DM Mono',monospace;color:var(--muted)">$${_AR(r.gastos_extra)}</td>
        <td style="text-align:right">${diffTxt}</td>
        <td style="text-align:center;font-size:16px">${sem}</td>
      </tr>`;
    }).join('');

    const desfase = Math.abs(faltCalc - ajusteGuardado) > 0.01;
    el.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:14px">
        <div class="cfg-rend-stat">
          <div class="cfg-rend-stat-lbl">Descuento aplicado en este recibo ${congelado ? '🔒' : ''}</div>
          <div class="cfg-rend-stat-val" style="color:${ajusteGuardado>0?'var(--red)':'var(--fg)'};font-family:'DM Mono',monospace">$${_AR(ajusteGuardado)}</div>
        </div>
        <div class="cfg-rend-stat">
          <div class="cfg-rend-stat-lbl">Descuento según datos de hoy</div>
          <div class="cfg-rend-stat-val" style="font-family:'DM Mono',monospace">$${_AR(faltCalc)}</div>
        </div>
      </div>
      ${desfase && !congelado ? `<div style="padding:8px 12px;background:rgba(245,158,11,0.1);border-left:3px solid #f59e0b;color:#f59e0b;font-size:12px;margin-bottom:12px">⚠ El ajuste guardado difiere del calculado actual. Presioná "⚡ Generar liquidaciones" para actualizar.</div>` : ''}
      ${congelado ? `<div style="padding:8px 12px;background:rgba(148,163,184,0.1);border-left:3px solid var(--muted);color:var(--muted);font-size:12px;margin-bottom:12px">🔒 Liquidación ${liq.estado}. El descuento quedó fijado al aprobarse y ya no se recalcula.</div>` : ''}
      <table class="cfg-rend-table">
        <thead><tr><th>Fecha</th><th style="text-align:right">Entregó</th><th style="text-align:right">Debería entregar</th><th style="text-align:right">Gastos</th><th style="text-align:right">Diferencia</th><th style="text-align:center">Sem.</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  } catch (err) {
    console.error('_renderReciboRendiciones:', err);
    el.innerHTML = '<div class="cfg-rend-empty" style="color:var(--red)">Error al cargar rendiciones</div>';
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  JORNADAS · VISTA ADMIN  (Tasks 50 & 51)
//  Listing screen (#screen-jornadas-admin) + detalle modal (#modal-jornada-detalle)
// ═══════════════════════════════════════════════════════════════════════════

let _jadminState = {
  // Filtros / paginación
  desde: null,          // 'YYYY-MM-DD'
  hasta: null,          // 'YYYY-MM-DD'
  driverIds: [],
  truckIds: [],
  estado: '',           // '' | 'open' | 'closed'
  q: '',                // búsqueda libre client-side
  offset: 0,
  limit: 20,
  orderBy: 'log_date',  // 'log_date' | 'km_recorridos' | 'horas'
  orderAsc: false,

  // Estado interno
  chip: 'todas',        // chip activo
  clientFilter: null,   // 'taller' | 'incidentes' | 'rendicion' | null
  lastPage: [],         // última página traída del backend (rows)
  lastTotal: 0,
  choferes: [],
  camiones: [],
  ready: false,         // handlers wired
  loading: false,
  searchTimer: null,
  modoTodo: false,      // true: se trajo todo el período (hasta el tope) y se filtra, ordena y pagina acá
  totalVisible: 0,      // jornadas que cumplen los filtros (en modoTodo, las de todo el período)
  verServicios: false,  // abrir el detalle ya parado en los servicios de la jornada
  multiChofer: null,
  multiCamion: null,
};

// Filtros que dependen de datos calculados acá (alertas, texto) y órdenes que el servidor no sabe hacer:
// en esos casos se trae todo el período (hasta el tope) y se filtra, ordena y pagina en pantalla,
// para que valga sobre todas las jornadas y no sólo sobre la página que se estaba viendo.
const _JADMIN_TOPE_TODO = 500;
const _JADMIN_TOPE_EXPORT = 5000;
const _JADMIN_HORAS_ABIERTA_LARGA = 12;
const _JADMIN_ALERTAS = ['taller', 'incidentes', 'rendicion', 'abierta_larga', 'sin_control', 'consumo_alto'];
const _JADMIN_ORDENES = [
  { key: 'log_date',      label: 'Fecha',                  asc: 'más vieja primero',    desc: 'más nueva primero' },
  { key: 'km_recorridos', label: 'Km recorridos',          asc: 'menor primero',        desc: 'mayor primero' },
  { key: 'horas',         label: 'Horas',                  asc: 'menor primero',        desc: 'mayor primero' },
  { key: 'servicios',     label: 'Servicios',              asc: 'menos primero',        desc: 'más primero' },
  { key: 'kml',           label: 'Km/l',                   asc: 'menor primero',        desc: 'mayor primero' },
  { key: 'rendicion',     label: 'Diferencia de rendición', asc: 'faltantes primero',   desc: 'sobrantes primero' },
];
const _JADMIN_ORDEN_DE_COLUMNA = { km: 'km_recorridos', horas: 'horas', servicios: 'servicios', kml: 'kml' };

// Si llega un cambio de filtro mientras ya hay un pedido en vuelo, la
// recarga anterior se descarta silenciosamente (ver guard de abajo) y el
// filtro nuevo queda seleccionado en pantalla pero sin datos que lo
// reflejen. Esta bandera encola un único pedido más para cuando el que
// está en curso termine, así el último estado de los filtros siempre
// termina reflejado sin disparar una carrera de pedidos superpuestos.
let _jadminReloadPending = false;

// ─── Utilidades locales ───────────────────────────────────────────
function _jadminFmtFecha(iso) {
  if (!iso) return '—';
  const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
  if (isNaN(d)) return _escHtml(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(2);
  return `${dd}/${mm}/${yy}`;
}
function _jadminDiaSemana(iso) {
  if (!iso) return '';
  const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
  if (isNaN(d)) return '';
  return d.toLocaleDateString('es-AR', { weekday: 'long' });
}
function _jadminFmtDT(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return _escHtml(iso);
  return d.toLocaleString('es-AR', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' });
}
function _jadminFmtHora(hhmmss) {
  if (!hhmmss) return '—';
  return String(hhmmss).slice(0, 5);
}
function _jadminHoy() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
function _jadminPrimerDiaMes() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}
function _jadminLunesSemana() {
  const d = new Date();
  const dow = (d.getDay() + 6) % 7; // 0=lun ... 6=dom
  d.setDate(d.getDate() - dow);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
// Formato argentino para horas: coma decimal, un decimal fijo ("11,9").
function _jadminFmtHoras(n) {
  const v = Number(n);
  if (!isFinite(v)) return '0';
  return v.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
function _jadminMoney(n) {
  const v = Number(n) || 0;
  const sign = v < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(v)).toLocaleString('es-AR')}`;
}
function _jadminMoneySigned(n) {
  const v = Number(n) || 0;
  if (v === 0) return '$0';
  const sign = v > 0 ? '+' : '-';
  return `${sign}$${Math.abs(Math.round(v)).toLocaleString('es-AR')}`;
}
function _jadminAvatarClass(nombre, legajo) {
  const key = String(legajo || nombre || '');
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  const mod = h % 5;
  return ['', 'c2', 'c3', 'c4', 'c5'][mod];
}
function _jadminIniciales(nombre) {
  if (!nombre) return '?';
  const parts = String(nombre).trim().split(/\s+/);
  const a = parts[0]?.[0] || '';
  const b = parts[1]?.[0] || '';
  return (a + b).toUpperCase() || '?';
}

// ─── Inicialización ───────────────────────────────────────────────
async function initJornadasAdmin() {
  // Setear defaults (primera vez)
  if (!_jadminState.desde) _jadminState.desde = _jadminPrimerDiaMes();
  if (!_jadminState.hasta) _jadminState.hasta = _jadminHoy();

  // Poblar inputs desde estado
  const $ = (id) => document.getElementById(id);
  if ($('jadmin-f-desde')) $('jadmin-f-desde').value = _jadminState.desde;
  if ($('jadmin-f-hasta')) $('jadmin-f-hasta').value = _jadminState.hasta;
  if ($('jadmin-f-estado')) $('jadmin-f-estado').value = _jadminState.estado;
  if ($('jadmin-f-q')) $('jadmin-f-q').value = _jadminState.q;
  if ($('jadmin-per-page')) $('jadmin-per-page').value = String(_jadminState.limit);

  // Cargar dropdowns una sola vez
  if (!_jadminState.ready) {
    try {
      const [chofs, cams] = await Promise.all([
        (typeof cargarChoferesFlotaAdmin === 'function' ? cargarChoferesFlotaAdmin() : Promise.resolve([])),
        (typeof cargarCamiones === 'function' ? cargarCamiones() : Promise.resolve([])),
      ]);
      _jadminState.choferes = chofs || [];
      _jadminState.camiones = cams || [];
      _jadminPopularDropdowns();
    } catch (e) {
      console.warn('[jadmin] no se pudieron cargar dropdowns:', e);
    }
    _jadminWireHandlers();
    _jadminState.ready = true;
  }

  _jadminPopularOrden();
  _jadminSyncPicker('chofer');
  _jadminSyncPicker('camion');
  _jadminSyncPeriodLabel();
  _jadminSyncEstadoChip();

  // Cargar datos
  await _jadminReload();
}

function _jadminPopularDropdowns() {
  const crear = (id, opciones, clave, placeholder, nombre) => {
    const caja = document.getElementById(id);
    if (!caja || !window.AxUI?.multi) return null;
    const m = window.AxUI.multi(caja, {
      options: opciones, value: _jadminState[clave], placeholder,
      onChange: valores => { _jadminState[clave] = valores; _jadminState.offset = 0; _jadminReload(); }
    });
    caja.querySelector('.ax-multi-btn')?.setAttribute('aria-label', nombre);
    return m;
  };
  _jadminState.multiChofer = crear('jadmin-f-chofer',
    _jadminState.choferes.map(c => ({ value: String(c.user_id), label: c.full_name || 'Sin nombre' })),
    'driverIds', 'Todos los choferes', 'Choferes');
  _jadminState.multiCamion = crear('jadmin-f-camion',
    _jadminState.camiones.map(t => ({ value: String(t.truck_id), label: `${t.plate}${t.numero_interno ? ` · #${t.numero_interno}` : ''}` })),
    'truckIds', 'Todos los móviles', 'Móviles');
}

function _jadminSyncPicker(kind) {
  const isDriver = kind === 'chofer';
  const m = isDriver ? _jadminState.multiChofer : _jadminState.multiCamion;
  if (m) m.set(isDriver ? _jadminState.driverIds : _jadminState.truckIds);
}

/* Período y Estado con los filtros compartidos (auxilios-filters-v1): mismo
   aspecto que el Panel, fechas DD/MM/AA. Si el módulo no cargó, queda el
   rótulo de texto de antes. */
function _jadminRenderAuxFilters() {
  const F = window.AuxFilters;
  const per = document.getElementById('jadmin-f-periodo-host');
  const est = document.getElementById('jadmin-f-estado-host');
  if (!F || !per || !est) return false;
  const d = _jadminState.desde, h = _jadminState.hasta;
  const mes = d && /-01$/.test(d) && h && h.slice(0, 7) === d.slice(0, 7) && (h === F.rangoDeMes(d.slice(0, 7))?.hasta || h === _jadminHoy()) ? d.slice(0, 7) : null;
  const value = _jadminState.quick ? { mode: 'rango', desde: d, hasta: h, quick: _jadminState.quick }
    : mes ? { mode: 'mes', mes } : (d || h ? { mode: 'rango', desde: d, hasta: h } : { mode: 'all' });
  // Un solo Período (rápidos, meses y personalizado) y un solo Estado (estados y alertas).
  per.innerHTML = F.period({ id: 'jadmin-periodo', value, allowAll: false, quick: true });
  est.innerHTML = F.select({ id: 'jadmin-estado', label: 'Estado', value: _jadminState.clientFilter || _jadminState.estado || '', allLabel: 'Todas',
    options: [{ value: 'open', label: 'Abiertas' }, { value: 'closed', label: 'Cerradas' }, { group: 'Alertas' },
      { value: 'abierta_larga', label: `Abierta hace más de ${_JADMIN_HORAS_ABIERTA_LARGA} h` }, { value: 'sin_control', label: 'Sin control de neumáticos' },
      { value: 'consumo_alto', label: 'Consumo alto de combustible' },
      { value: 'taller', label: 'En taller' }, { value: 'incidentes', label: 'Con incidentes' }, { value: 'rendicion', label: 'Faltantes de rendición' }] });
  const root = document.querySelector('#screen-jornadas-admin .jadmin-bar');
  F.bind(root, (id, v) => {
    if (id === 'jadmin-periodo') {
      const b = F.periodBounds(v);
      _jadminState.desde = b.start; _jadminState.hasta = v.mode === 'mes' && b.end > _jadminHoy() ? _jadminHoy() : b.end;
      _jadminState.quick = v.quick || null;
      _jadminState.chip = null;
      document.querySelectorAll('#screen-jornadas-admin .chip-group:first-child .chip').forEach(c => c.classList.remove('active'));
    }
    if (id === 'jadmin-estado') {
      const alerta = _JADMIN_ALERTAS.includes(v);
      _jadminState.estado = alerta ? '' : (v || '');
      _jadminState.clientFilter = alerta ? v : null;
    }
    _jadminState.offset = 0;
    _jadminSyncPeriodLabel();
    _jadminSyncEstadoChip();
    _jadminReload();
  }, () => _jadminResetFiltros());
  return true;
}

function _jadminSyncPeriodLabel() {
  if (_jadminRenderAuxFilters()) return;
  const label = document.getElementById('jadmin-f-periodo-label');
  if (!label) return;
  const parts = value => (value ? String(value).split('-') : null); // [yyyy, mm, dd]
  const full  = p => (p ? `${p[2]}/${p[1]}/${p[0].slice(2)}` : '—');
  const short = p => (p ? `${p[2]}/${p[1]}` : '—');
  const d = parts(_jadminState.desde);
  const h = parts(_jadminState.hasta);
  // "01/09 – 17/09/2026" entra en una línea; si el rango cruza de año, se
  // muestran las dos fechas completas.
  const desdeTxt = (d && h && d[0] === h[0]) ? short(d) : full(d);
  label.textContent = `${desdeTxt} – ${full(h)}`;
}

// "Abiertas ahora" y Estado = Abierta aplican exactamente el mismo filtro,
// así que se marcan y se desmarcan juntos. Ninguno de los dos desaparece.
function _jadminSyncEstadoChip() {
  const chip = document.querySelector('#screen-jornadas-admin .chip[data-chip="abiertas"]');
  if (chip) chip.classList.toggle('active', _jadminState.estado === 'open');
}

function _jadminWireHandlers() {
  const $ = (id) => document.getElementById(id);

  // Búsqueda (debounce 300ms)
  const inpQ = $('jadmin-f-q');
  if (inpQ) {
    inpQ.addEventListener('input', () => {
      clearTimeout(_jadminState.searchTimer);
      _jadminState.searchTimer = setTimeout(() => {
        _jadminState.q = inpQ.value.trim();
        _jadminState.offset = 0;
        _jadminRefrescar();
      }, 300);
    });
  }

  // Estado
  const selEst = $('jadmin-f-estado');
  if (selEst) selEst.addEventListener('change', () => {
    _jadminState.estado = selEst.value || '';
    _jadminState.offset = 0;
    _jadminSyncEstadoChip();
    _jadminReload();
  });

  // Desde / Hasta
  const inpD = $('jadmin-f-desde');
  if (inpD) inpD.addEventListener('change', () => {
    _jadminState.desde = inpD.value || null;
    _jadminSyncPeriodLabel();
    _jadminState.offset = 0;
    _jadminReload();
  });
  const inpH = $('jadmin-f-hasta');
  if (inpH) inpH.addEventListener('change', () => {
    _jadminState.hasta = inpH.value || null;
    _jadminSyncPeriodLabel();
    _jadminState.offset = 0;
    _jadminReload();
  });

  // Limpiar
  const btnClr = $('jadmin-f-clear');
  if (btnClr) btnClr.addEventListener('click', () => _jadminResetFiltros());

  // Chips
  document.querySelectorAll('#screen-jornadas-admin .chip[data-chip]').forEach(chip => {
    chip.addEventListener('click', () => _jadminAplicarChip(chip.getAttribute('data-chip')));
  });

  // Orden: encabezados de la tabla y selector "Ordenar por" (el único en el celular)
  document.querySelectorAll('#screen-jornadas-admin thead th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const key = _JADMIN_ORDEN_DE_COLUMNA[th.getAttribute('data-sort')] || 'log_date';
      if (_jadminState.orderBy === key) {
        _jadminState.orderAsc = !_jadminState.orderAsc;
      } else {
        _jadminState.orderBy = key;
        _jadminState.orderAsc = key === 'kml';   // en km/l lo que importa es lo que menos rinde
      }
      _jadminState.offset = 0;
      _jadminActualizarClasesSort();
      _jadminRefrescar();
    });
  });
  const selOrden = $('jadmin-sort');
  if (selOrden) selOrden.addEventListener('change', () => {
    const [key, dir] = selOrden.value.split(':');
    _jadminState.orderBy = key;
    _jadminState.orderAsc = dir === 'asc';
    _jadminState.offset = 0;
    _jadminActualizarClasesSort();
    _jadminRefrescar();
  });
  const btnExp = $('jadmin-export');
  if (btnExp) btnExp.addEventListener('click', () => _jadminExportarExcel());

  // Per-page
  const selPP = $('jadmin-per-page');
  if (selPP) selPP.addEventListener('change', () => {
    _jadminState.limit = parseInt(selPP.value, 10) || 20;
    _jadminState.offset = 0;
    _jadminIrAPagina();
  });

  // Pager
  const btnPrev = $('jadmin-prev');
  if (btnPrev) btnPrev.addEventListener('click', () => {
    if (_jadminState.offset <= 0) return;
    _jadminState.offset = Math.max(0, _jadminState.offset - _jadminState.limit);
    _jadminIrAPagina();
  });
  const btnNext = $('jadmin-next');
  if (btnNext) btnNext.addEventListener('click', () => {
    const next = _jadminState.offset + _jadminState.limit;
    if (next >= _jadminState.totalVisible) return;
    _jadminState.offset = next;
    _jadminIrAPagina();
  });

  // La tabla puede pasar de entrar a no entrar al cambiar el ancho de ventana.
  if (typeof ResizeObserver === 'function') {
    const sc = document.querySelector('#screen-jornadas-admin .table-scroll');
    if (sc) new ResizeObserver(_jadminMarcarScrollX).observe(sc);
  } else {
    window.addEventListener('resize', _jadminMarcarScrollX);
  }

  // Row click (event delegation)
  const tbody = $('jadmin-tbody');
  if (tbody) tbody.addEventListener('click', (ev) => {
    const tr = ev.target.closest('tr[data-log-id]');
    if (!tr) return;
    const id = tr.getAttribute('data-log-id');
    // El número de Servicios abre el detalle ya parado en los servicios de esa jornada.
    _jadminState.verServicios = !!ev.target.closest('.jadmin-srv');
    if (id) abrirDetalleJornadaAdmin(id);
  });
}

function _jadminActualizarClasesSort() {
  document.querySelectorAll('#screen-jornadas-admin thead th[data-sort]').forEach(th => {
    th.classList.remove('sort-asc', 'sort-desc');
    const key = _JADMIN_ORDEN_DE_COLUMNA[th.getAttribute('data-sort')] || 'log_date';
    if (key === _jadminState.orderBy) {
      th.classList.add(_jadminState.orderAsc ? 'sort-asc' : 'sort-desc');
    }
  });
  const sel = document.getElementById('jadmin-sort');
  if (sel) sel.value = `${_jadminState.orderBy}:${_jadminState.orderAsc ? 'asc' : 'desc'}`;
}

// Opciones de "Ordenar por": cada orden en sus dos sentidos.
function _jadminPopularOrden() {
  const sel = document.getElementById('jadmin-sort');
  if (!sel || sel.options.length) return;
  sel.innerHTML = _JADMIN_ORDENES.flatMap(o => [
    `<option value="${o.key}:${o.key === 'kml' || o.key === 'rendicion' ? 'asc' : 'desc'}">${o.label} · ${o.key === 'kml' || o.key === 'rendicion' ? o.asc : o.desc}</option>`,
    `<option value="${o.key}:${o.key === 'kml' || o.key === 'rendicion' ? 'desc' : 'asc'}">${o.label} · ${o.key === 'kml' || o.key === 'rendicion' ? o.desc : o.asc}</option>`,
  ]).join('');
  _jadminActualizarClasesSort();
}

// Si ya se trajo todo el período, filtrar u ordenar es sólo repintar; si no, hay que pedirlo al servidor.
function _jadminRefrescar() {
  if (_jadminNecesitaTodo() && _jadminState.modoTodo) _jadminRenderTabla();
  else _jadminReload();
}
function _jadminIrAPagina() {
  if (_jadminState.modoTodo) _jadminRenderTabla();
  else _jadminReload();
}

function _jadminResetFiltros() {
  _jadminState.desde = _jadminPrimerDiaMes();
  _jadminState.hasta = _jadminHoy();
  _jadminState.driverIds = [];
  _jadminState.truckIds = [];
  _jadminState.estado = '';
  _jadminState.q = '';
  _jadminState.offset = 0;
  _jadminState.orderBy = 'log_date';
  _jadminState.orderAsc = false;
  _jadminState.chip = 'todas';
  _jadminState.clientFilter = null;
  _jadminState.quick = null;

  const $ = (id) => document.getElementById(id);
  if ($('jadmin-f-desde')) $('jadmin-f-desde').value = _jadminState.desde;
  if ($('jadmin-f-hasta')) $('jadmin-f-hasta').value = _jadminState.hasta;
  _jadminSyncPicker('chofer');
  _jadminSyncPicker('camion');
  _jadminSyncPeriodLabel();
  if ($('jadmin-f-estado')) $('jadmin-f-estado').value = '';
  if ($('jadmin-f-q')) $('jadmin-f-q').value = '';

  document.querySelectorAll('#screen-jornadas-admin .chip').forEach(c => c.classList.remove('active'));
  const chipTodas = document.querySelector('#screen-jornadas-admin .chip[data-chip="todas"]');
  if (chipTodas) chipTodas.classList.add('active');
  _jadminSyncEstadoChip();
  _jadminActualizarClasesSort();
  _jadminReload();
}

function _jadminAplicarChip(nombre) {
  _jadminState.chip = nombre;
  _jadminState.clientFilter = null;
  _jadminState.offset = 0;

  const hoy = _jadminHoy();
  switch (nombre) {
    case 'todas':
      _jadminState.desde = _jadminPrimerDiaMes();
      _jadminState.hasta = hoy;
      _jadminState.estado = '';
      break;
    case 'hoy':
      _jadminState.desde = hoy;
      _jadminState.hasta = hoy;
      _jadminState.estado = '';
      break;
    case 'semana':
      _jadminState.desde = _jadminLunesSemana();
      _jadminState.hasta = hoy;
      _jadminState.estado = '';
      break;
    case 'mes':
      _jadminState.desde = _jadminPrimerDiaMes();
      _jadminState.hasta = hoy;
      _jadminState.estado = '';
      break;
    case 'abiertas':
      _jadminState.estado = 'open';
      break;
    case 'taller':
      _jadminState.estado = '';
      _jadminState.clientFilter = 'taller';
      break;
    case 'incidentes':
      _jadminState.estado = '';
      _jadminState.clientFilter = 'incidentes';
      break;
    case 'rendicion':
      _jadminState.estado = '';
      _jadminState.clientFilter = 'rendicion';
      break;
  }

  // Reflejar UI
  document.querySelectorAll('#screen-jornadas-admin .chip').forEach(c => c.classList.remove('active'));
  const chipEl = document.querySelector(`#screen-jornadas-admin .chip[data-chip="${nombre}"]`);
  if (chipEl) chipEl.classList.add('active');

  const $ = (id) => document.getElementById(id);
  if ($('jadmin-f-desde')) $('jadmin-f-desde').value = _jadminState.desde || '';
  if ($('jadmin-f-hasta')) $('jadmin-f-hasta').value = _jadminState.hasta || '';
  if ($('jadmin-f-estado')) $('jadmin-f-estado').value = _jadminState.estado || '';
  _jadminSyncPeriodLabel();
  _jadminSyncEstadoChip();

  _jadminReload();
}

// Muestra/oculta el círculo de carga, acotado al espacio de los datos
// (tarjetas de KPI y filas de la tabla). Los filtros y los chips nunca se
// cubren: siguen respondiendo al toque mientras se espera la respuesta.
function _jadminSetCargando(on) {
  const kpiOverlay = document.getElementById('jadmin-kpis-loading');
  const tablaOverlay = document.getElementById('jadmin-table-loading');
  if (kpiOverlay) kpiOverlay.classList.toggle('show', on);
  if (tablaOverlay) tablaOverlay.classList.toggle('show', on);
}

// ─── Data loading ─────────────────────────────────────────────────
async function _jadminReload() {
  if (_jadminState.loading) {
    // Ya hay un pedido en curso: no se dispara uno en paralelo, pero se
    // deja marcado que hace falta uno más apenas termine, para no perder
    // el filtro que se acaba de tocar.
    _jadminReloadPending = true;
    return;
  }
  _jadminState.loading = true;
  _jadminSetCargando(true);
  try {
    const tbody = document.getElementById('jadmin-tbody');
    if (tbody && !tbody.innerHTML) {
      tbody.innerHTML = `<tr><td colspan="11" style="padding:24px;text-align:center;color:var(--muted2)">Cargando…</td></tr>`;
    }

    // KPIs (rango + filtros de chofer/camión, no depende de estado/q)
    const kpiFiltros = {
      desde: _jadminState.desde,
      hasta: _jadminState.hasta,
      driverIds: _jadminState.driverIds,
      truckIds: _jadminState.truckIds,
    };

    // Tabla
    const todo = _jadminNecesitaTodo();
    const listaFiltros = {
      ...kpiFiltros,
      estado: _jadminState.estado || null,
      offset: todo ? 0 : _jadminState.offset,
      limit: todo ? _JADMIN_TOPE_TODO : _jadminState.limit,
      orderBy: todo ? 'log_date' : _jadminState.orderBy,
      orderAsc: todo ? false : _jadminState.orderAsc,
    };

    const [kpis, resp] = await Promise.all([
      (typeof cargarKpisJornadasAdmin === 'function' ? cargarKpisJornadasAdmin(kpiFiltros) : Promise.resolve(null)),
      (typeof cargarJornadasAdmin === 'function' ? cargarJornadasAdmin(listaFiltros) : Promise.resolve({ data: [], total: 0 })),
    ]);

    _jadminState.lastPage = resp?.data || [];
    _jadminState.lastTotal = resp?.total || 0;
    _jadminState.modoTodo = todo;

    _jadminRenderKpis(kpis);
    _jadminActualizarClasesSort();
    _jadminRenderTabla();
  } catch (e) {
    console.error('[jadmin] error al cargar:', e);
    const tbody = document.getElementById('jadmin-tbody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="11" style="padding:24px;text-align:center;color:var(--red)">Error al cargar datos</td></tr>`;
  } finally {
    _jadminState.loading = false;
    if (_jadminReloadPending) {
      // Se pidió otra recarga mientras esta corría: se encadena de una,
      // sin apagar el spinner en el medio, para no mostrar un parpadeo con
      // datos que ya quedaron viejos antes de mostrar los correctos.
      _jadminReloadPending = false;
      _jadminReload();
    } else {
      _jadminSetCargando(false);
    }
  }
}

function _jadminRenderKpis(k) {
  const $ = (id) => document.getElementById(id);
  if (!k) return;
  const abiertas = Number(k.abiertasAhora) || 0;
  const choferes = Number(k.choferesActivos) || 0;

  if ($('jadmin-kpi-abiertas'))     $('jadmin-kpi-abiertas').textContent     = abiertas;
  // El subtexto conecta los dos números en vez de repetir un total suelto.
  if ($('jadmin-kpi-abiertas-sub')) $('jadmin-kpi-abiertas-sub').textContent = choferes
    ? `${abiertas} de ${choferes} choferes en ruta`
    : (k.abiertasContexto || 'Sin choferes activos');
  if ($('jadmin-kpi-jornadas'))     $('jadmin-kpi-jornadas').textContent     = (k.jornadasPeriodo ?? 0).toLocaleString('es-AR');
  if ($('jadmin-kpi-jornadas-sub')) $('jadmin-kpi-jornadas-sub').textContent = 'en el período';
  if ($('jadmin-kpi-km'))           $('jadmin-kpi-km').textContent           = (k.kmTotalPeriodo ?? 0).toLocaleString('es-AR');
  // Con camiones con horómetro, las horas de motor del período van en un renglón propio debajo de los km.
  if ($('jadmin-kpi-km-sub'))       $('jadmin-kpi-km-sub').innerHTML         = _escHtml(`prom. ${(k.promKmJornada ?? 0).toLocaleString('es-AR')} km/jornada`)
    + (Number(k.horasMotorPeriodo) > 0 ? `<br>${_escHtml(`${_fmtHoras(k.horasMotorPeriodo)} h de motor`)}` : '');
  // El título de la card ya dice "Horas prom. / jornada": el subtexto aporta el total.
  if ($('jadmin-kpi-horas'))        $('jadmin-kpi-horas').textContent        = `${_jadminFmtHoras(k.promHorasJornada ?? 0)} h`;
  if ($('jadmin-kpi-horas-sub'))    $('jadmin-kpi-horas-sub').textContent    = `${_jadminFmtHoras(k.horasTotalPeriodo ?? 0)} h en el período`;
  if ($('jadmin-kpi-servicios'))     $('jadmin-kpi-servicios').textContent    = (k.serviciosPeriodo ?? 0).toLocaleString('es-AR');
  if ($('jadmin-kpi-servicios-sub')) $('jadmin-kpi-servicios-sub').textContent = 'en el período';

  _jadminRenderChipCounts(k);
}

// Contadores de los chips de vista rápida. Solo se muestra el que se puede
// afirmar con datos ya cargados: "Abiertas ahora" viene del mismo KPI, que
// cuenta todas las jornadas abiertas y no solo la página en pantalla. Los
// demás dependerían de consultas que esta pantalla no hace, así que su
// contador queda oculto en vez de mostrar un guion o un número de la página.
function _jadminRenderChipCounts(k) {
  const chip = document.querySelector('#screen-jornadas-admin .chip[data-chip="abiertas"] .cnt');
  if (!chip) return;
  const abiertas = Number(k?.abiertasAhora);
  chip.textContent = Number.isFinite(abiertas) ? String(abiertas) : '';
}

// Horas que lleva abierta una jornada (null si no está abierta). La hora de inicio es la local de la jornada.
function _jadminHorasAbierta(r) {
  if (r.status !== 'open') return null;
  const ini = new Date(`${r.log_date}T${r.hora_inicio || '00:00:00'}`);
  const h = (Date.now() - ini.getTime()) / 36e5;
  return Number.isFinite(h) && h >= 0 ? h : null;
}
// Sin control de neumáticos y frenos: sólo cuenta cuando la jornada ya cerró o es de un día anterior.
function _jadminSinControl(r) {
  return !r.revision && (r.status === 'closed' || String(r.log_date) < _jadminHoy());
}

function _jadminNecesitaTodo() {
  const o = _jadminState.orderBy;
  return !!(_jadminState.q || _jadminState.clientFilter || ['horas', 'servicios', 'kml', 'rendicion'].includes(o));
}

function _jadminOrdenarClientSide(rows) {
  const valor = {
    log_date:      r => `${r.log_date || ''} ${r.hora_inicio || ''}`,
    km_recorridos: r => (r.km_recorridos == null ? null : Number(r.km_recorridos)),
    horas:         r => (r.hora_fin ? Number(r.horas) || 0 : null),
    servicios:     r => Number(r.servicios) || 0,
    kml:           r => (r.rendimiento?.estado === 'ok' ? r.rendimiento.kml : null),
    rendicion:     r => (r.rendicion ? Number(r.rendicion.diff) || 0 : null),
  }[_jadminState.orderBy] || (r => `${r.log_date || ''} ${r.hora_inicio || ''}`);
  const dir = _jadminState.orderAsc ? 1 : -1;
  // Sin dato va siempre al final, en el sentido que sea.
  return [...rows].sort((a, b) => {
    const va = valor(a), vb = valor(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va < vb ? -1 : va > vb ? 1 : 0) * dir;
  });
}

function _jadminAplicarFiltrosClientSide(rows, { ordenar = _jadminState.modoTodo } = {}) {
  let out = rows;

  // Filtro por texto libre (q) sobre chofer/patente
  if (_jadminState.q) {
    const q = _jadminState.q.toLowerCase();
    out = out.filter(r =>
      String(r.chofer_nombre || '').toLowerCase().includes(q) ||
      String(r.truck_plate   || '').toLowerCase().includes(q) ||
      String(r.chofer_legajo || '').toLowerCase().includes(q)
    );
  }

  // Alertas (se calculan acá con los datos de cada jornada)
  switch (_jadminState.clientFilter) {
    case 'taller':        out = out.filter(r => r.in_workshop); break;
    case 'incidentes':    out = out.filter(r => (r.incidentes || 0) > 0); break;
    case 'rendicion':     out = out.filter(r => r.rendicion && r.rendicion.estado === 'faltante'); break;
    case 'abierta_larga': out = out.filter(r => (_jadminHorasAbierta(r) || 0) > _JADMIN_HORAS_ABIERTA_LARGA); break;
    case 'sin_control':   out = out.filter(_jadminSinControl); break;
    case 'consumo_alto':  out = out.filter(r => r.rendimiento?.bajo); break;
  }

  return ordenar ? _jadminOrdenarClientSide(out) : out;
}

// Lo que se ve en la página actual y cuántas jornadas cumplen los filtros.
function _jadminFilasVisibles() {
  const todas = _jadminAplicarFiltrosClientSide(_jadminState.lastPage || []);
  if (!_jadminState.modoTodo) return { rows: todas, total: _jadminState.lastTotal };
  const desde = _jadminState.offset;
  return { rows: todas.slice(desde, desde + _jadminState.limit), total: todas.length };
}

// La columna Estado queda anclada a la derecha. La sombra que la despega del
// resto solo tiene sentido cuando hay algo escondido, así que se marca el
// contenedor cuando la tabla efectivamente no entra.
function _jadminMarcarScrollX() {
  const sc = document.querySelector('#screen-jornadas-admin .table-scroll');
  if (!sc) return;
  sc.classList.toggle('has-x', sc.scrollWidth > sc.clientWidth + 1);
}

function _jadminRenderTabla() {
  const tbody = document.getElementById('jadmin-tbody');
  if (!tbody) return;

  const { rows, total } = _jadminFilasVisibles();
  _jadminState.totalVisible = total;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="11" style="padding:32px;text-align:center;color:var(--muted2)">No hay jornadas para los filtros seleccionados.</td></tr>`;
  } else {
    tbody.innerHTML = rows.map(r => _jadminRenderFila(r)).join('');
  }

  // Contadores
  const shown = rows.length;
  const elS = document.getElementById('jadmin-count-shown');
  const elT = document.getElementById('jadmin-count-total');
  if (elS) elS.textContent = shown;
  if (elT) elT.textContent = total;

  // Pager
  const perPage = _jadminState.limit;
  const pagina = Math.floor(_jadminState.offset / perPage) + 1;
  const totalPags = Math.max(1, Math.ceil(total / perPage));
  const info = document.getElementById('jadmin-pager-info');
  if (info) info.textContent = `Página ${pagina} de ${totalPags}`;
  const prev = document.getElementById('jadmin-prev');
  const next = document.getElementById('jadmin-next');
  if (prev) prev.disabled = _jadminState.offset <= 0;
  if (next) next.disabled = (_jadminState.offset + perPage) >= total;

  // Si el período tiene más jornadas que el tope, se avisa que el resto no está en esta lista.
  const nota = document.getElementById('jadmin-cap-note');
  if (nota) {
    const corto = _jadminState.modoTodo && _jadminState.lastTotal > (_jadminState.lastPage || []).length;
    nota.hidden = !corto;
    nota.textContent = corto ? ` · se muestran las primeras ${(_jadminState.lastPage || []).length} jornadas del período; acotá el período para ver el resto` : '';
  }

  _jadminMarcarScrollX();
}

function _jadminRenderFila(r) {
  const fecha = _jadminFmtFecha(r.log_date);
  const dia = _jadminDiaSemana(r.log_date);
  const avClass = _jadminAvatarClass(r.chofer_nombre, r.chofer_legajo);
  const iniciales = _jadminIniciales(r.chofer_nombre);
  // El legajo salió de la celda: no aportaba ancho ni alto y competía con el
  // nombre. Sigue siendo buscable y ahora se lee al pasar el mouse.
  const legajoTitle = r.chofer_legajo
    ? ` title="${_escHtml(r.chofer_nombre || '')} · Legajo ${_escHtml(r.chofer_legajo)}"`
    : '';

  // KM — "—" cuando todavía no hay dato (jornada abierta), "0" cuando es cero.
  const kmSinDato = r.km_recorridos === null || r.km_recorridos === undefined;
  const km = Number(r.km_recorridos) || 0;
  const kmCls = kmSinDato || km === 0 ? 'km-cell zero' : 'km-cell';
  const kmTxt = kmSinDato ? '—' : km.toLocaleString('es-AR');

  // Horas — sin hora de fin no hay jornada medida todavía.
  const horasTxt = r.hora_fin ? _jadminFmtHoras(Number(r.horas) || 0) : '—';
  const horasCls = r.hora_fin ? 'mono' : 'mono cell-empty';

  // Servicios
  const srv = Number(r.servicios) || 0;
  const srvCls = srv ? 'mono' : 'mono cell-empty';

  // Km/l: lo que rindió la jornada (km desde la carga anterior sobre los litros). Sin dato confiable, "—" con el motivo.
  const efi = r.rendimiento;
  let kmlTxt = '—', kmlCls = 'kml-cell cell-empty', kmlTitle = efi?.mensaje || 'Sin dato';
  if (efi?.estado === 'ok') {
    kmlTxt = efi.kml.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    kmlCls = efi.bajo ? 'kml-cell is-low' : 'kml-cell';
    kmlTitle = `${efi.km.toLocaleString('es-AR')} km con ${efi.litros.toLocaleString('es-AR', { maximumFractionDigits: 1 })} L`
      + (efi.parcial ? ` · ${efi.validas} de ${efi.cargas} cargas con dato` : (efi.cargas > 1 ? ` · ${efi.cargas} cargas` : ''))
      + (efi.bajo ? ` · consumo alto: el promedio del móvil es ${efi.promedio.toLocaleString('es-AR', { minimumFractionDigits: 1 })} km/l` : '');
  }

  // Caja: lo que debería entregar y lo que gastó. El veredicto de la rendición
  // (entregó vs. debería) vive en el detalle; acá solo queda el aviso en rojo
  // cuando esa rendición cerró en faltante, para no perder la señal de la lista.
  const rend = r.rendicion;
  const faltante = rend?.estado === 'faltante';
  const efvoTxt = rend ? _jadminMoney(rend.esperado) : '—';
  const efvoCls = !rend ? 'money-cell zero' : faltante ? 'money-cell faltante' : 'money-cell';
  const efvoTitle = faltante
    ? ` data-ax-explica title="La rendición de esta fecha cerró en faltante: ${_escHtml(_jadminMoneySigned(rend.diff))}"`
    : '';
  const gastosTxt = rend ? _jadminMoney(rend.gastos) : '—';
  const gastosCls = rend && Number(rend.gastos) ? 'money-cell' : 'money-cell zero';

  // Incidentes y Taller comparten criterio: "0" es un cero real, "—" es
  // ausencia de dato, y ambos se ven igual de apagados cuando no hay nada.
  const incidentes = Number(r.incidentes);
  let incCls = 'inc-cell zero';
  let incTxt = Number.isFinite(incidentes) ? '0' : '—';
  if (incidentes > 0) {
    incCls = 'inc-cell some';
    incTxt = r.inc_grave ? `⚠ ${incidentes}` : String(incidentes);
  }

  // Estado (open/closed/anulado). Taller ya no es columna: viaja acá.
  // "Cerrada" es el estado normal y va en gris neutro: el ámbar queda
  // reservado para las jornadas que siguen abiertas.
  let estadoHtml;
  if (r.status === 'open') {
    const hAb = _jadminHorasAbierta(r);
    const larga = hAb != null && hAb > _JADMIN_HORAS_ABIERTA_LARGA;
    estadoHtml = `<span class="pill pill-amber"${larga ? ` data-ax-explica title="Abierta hace ${Math.floor(hAb)} horas"` : ''}><span class="dot a"></span>Abierta${larga ? ` · ${Math.floor(hAb)} h` : ''}</span>`;
  } else if (r.status === 'closed') {
    estadoHtml = `<span class="pill pill-muted"><span class="dot n"></span>Cerrada</span>`;
  } else {
    estadoHtml = `<span class="pill pill-muted">${_escHtml(r.status || '—')}</span>`;
  }
  if (r.in_workshop) {
    estadoHtml += `<span class="taller-mark" data-ax-explica title="La unidad ingresó a taller durante esta jornada">🔧</span>`;
  }

  const movil = r.truck_movil ? `#${_escHtml(r.truck_movil)}` : '';

  // Origen del KM: peor caso entre inicio y final
  const _orgs = [r.km_inicio_origen, r.km_final_origen];
  let origenBadge = '';
  if (_orgs.includes('manual_ia_fallo') || _orgs.includes('manual_editado')) {
    origenBadge = '<span class="km-origen manual">A MANO</span>';
  } else if (_orgs.includes('manual_offline')) {
    origenBadge = '<span class="km-origen offline" data-ax-explica title="Cargado sin conexión">OFFLINE</span>';
  }

  // Horas de motor: sólo en los camiones con horómetro, debajo de los km.
  let motorHtml = '';
  if (r.horas_motor_inicio != null) {
    const aMano = [r.horas_motor_inicio_origen, r.horas_motor_final_origen].some(o => o === 'manual_ia_fallo' || o === 'manual_editado');
    const motorTitle = `Horas de motor: ${_fmtHoras(r.horas_motor_inicio)} → ${r.horas_motor_final != null ? _fmtHoras(r.horas_motor_final) : 'sin cerrar'}${aMano ? ' · cargadas a mano' : ''}`;
    motorHtml = `<div class="jadmin-motor${aMano ? ' is-manual' : ''}" data-ax-explica title="${_escHtml(motorTitle)}">${_escHtml(_horasMotorTexto(r.horas_motor_inicio, r.horas_motor_final))}</div>`;
  }

  return `
    <tr data-log-id="${_escHtml(r.log_id)}" style="cursor:pointer">
      <td data-label="Fecha">
        <div class="fecha-cell">
          <b>${_escHtml(fecha)}</b>
          <div class="dia">${_escHtml(dia)}</div>
        </div>
      </td>
      <td data-label="Chofer">
        <div class="chofer-cell"${legajoTitle}>
          <div class="avatar ${avClass}">${_escHtml(iniciales)}</div>
          <div class="name">
            <b>${_escHtml(r.chofer_nombre || '—')}</b>
          </div>
        </div>
      </td>
      <td data-label="Móvil">
        <div class="camion-cell">
          <span class="pat">${_escHtml(r.truck_plate || '—')}</span>
          <span class="mov">${movil}</span>
        </div>
      </td>
      <td class="right" data-label="Km"><span class="${kmCls}">${kmTxt}</span>${origenBadge}${motorHtml}</td>
      <td class="right ${horasCls}" data-label="Horas">${horasTxt}</td>
      <td class="right ${srvCls}" data-label="Servicios">${srv ? `<button type="button" class="jadmin-srv" title="Ver los servicios de esta jornada">${srv}</button>` : srv}</td>
      <td class="right" data-label="Km/l"><span class="${kmlCls}" data-ax-explica title="${_escHtml(kmlTitle)}">${kmlTxt}</span></td>
      <td class="right" data-label="Efectivo esp."><span class="${efvoCls}"${efvoTitle}>${efvoTxt}</span></td>
      <td class="right" data-label="Gastos"><span class="${gastosCls}">${gastosTxt}</span></td>
      <td class="center" data-label="Incidentes"><span class="${incCls}">${incTxt}</span></td>
      <td class="center" data-label="Estado"><span class="estado-cell">${estadoHtml}</span></td>
    </tr>
  `;
}

// ═══════════════════════════════════════════════════════════════════════════
//  TASK 51 — MODAL DETALLE JORNADA ADMIN
// ═══════════════════════════════════════════════════════════════════════════

async function abrirDetalleJornadaAdmin(logId) {
  if (!logId) return;
  const $ = (id) => document.getElementById(id);
  if ($('jd-title')) $('jd-title').textContent = 'Jornada · —';
  if ($('jd-sub'))   $('jd-sub').textContent   = '—';
  if ($('jd-traza')) $('jd-traza').textContent = 'Cargando…';
  if ($('jd-content')) $('jd-content').innerHTML = `<div class="jd-empty is-center">Cargando detalle…</div>`;

  openModal('modal-jornada-detalle');

  try {
    const det = (typeof cargarDetalleJornadaAdmin === 'function')
      ? await cargarDetalleJornadaAdmin(logId)
      : null;
    if (!det) {
      if ($('jd-content')) $('jd-content').innerHTML = `<div class="jd-empty is-center is-bad">No se pudo cargar el detalle.</div>`;
      if ($('jd-traza')) $('jd-traza').textContent = '—';
      return;
    }
    _jadminRenderDetalle(det);
  } catch (e) {
    console.error('[jadmin] abrirDetalleJornadaAdmin:', e);
    if ($('jd-content')) $('jd-content').innerHTML = `<div class="jd-empty is-center is-bad">Error al cargar el detalle.</div>`;
    if ($('jd-traza')) $('jd-traza').textContent = '—';
  }
}

function _jadminRenderDetalle(det) {
  const $ = (id) => document.getElementById(id);
  const { log, trips, incidents, fuel_records, tire_check, rendicion } = det;

  const fecha = _jadminFmtFecha(log.log_date);
  const chNombre = log.chofer?.full_name || '—';
  const chLegajo = log.chofer?.legajo || null;
  const truckPlate = log.truck?.plate || '—';
  const truckMovil = log.truck?.numero_interno || null;
  const truckMarca = [log.truck?.brand, log.truck?.model].filter(Boolean).join(' ') || null;

  // Contexto para "+ Cargar incidente": el incidente se registra a nombre del
  // CHOFER de la jornada (no del admin que lo carga).
  _jadminIncCtx = {
    logId:    log.log_id,
    driverId: log.driver_id,
    contexto: `${truckPlate}${truckMovil ? ' #' + truckMovil : ''} · ${fecha} · ${chNombre}`,
  };

  if ($('jd-title')) $('jd-title').textContent = `Jornada · ${fecha}`;
  if ($('jd-sub')) {
    const sub = `${chNombre}${chLegajo ? ' (Leg. ' + chLegajo + ')' : ''} · ${truckPlate}${truckMovil ? ' #' + truckMovil : ''}`;
    $('jd-sub').textContent = sub;
  }
  if ($('jd-traza')) {
    const created = log.created_at_device ? _jadminFmtDT(log.created_at_device) : '—';
    const statusTxt = log.in_workshop ? 'en taller'
                    : log.status === 'open' ? 'abierta'
                    : log.status === 'closed' ? 'cerrada'
                    : (log.status || '—');
    $('jd-traza').textContent = `Creado: ${created} · Estado: ${statusTxt}`;
  }

  const horas = (typeof _horasEntre === 'function') ? _horasEntre(log.hora_inicio, log.hora_fin) : 0;
  const horasTxt = horas ? Number(horas).toFixed(1) + ' h' : '—';
  const kmIni = Number(log.km_inicio) || 0;
  const kmFin = Number(log.km_final) || 0;
  const kmRec = Number(log.km_recorridos) || 0;

  const ic = (n) => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  const dato = (k, v, cls = '') => `<div><div class="k">${k}</div><div class="v${cls ? ' ' + cls : ''}">${v}</div></div>`;
  const apagado = (t) => `<span class="jd-dim">${t}</span>`;

  // ── Columna IZQ ────────────────────────
  const resumenCard = `
    <section class="jd-card">
      <h4>Resumen</h4>
      <div class="jd-info">
        ${dato('Fecha', _escHtml(fecha))}
        ${dato('Chofer', `${_escHtml(chNombre)}${chLegajo ? ' ' + apagado('Leg. ' + _escHtml(chLegajo)) : ''}`)}
        ${dato('Camión', `${_escHtml(truckPlate)}${truckMovil ? ' ' + apagado('#' + _escHtml(truckMovil)) : ''}${truckMarca ? `<br>${apagado(_escHtml(truckMarca))}` : ''}`)}
        ${dato('Horas', `${_escHtml(_jadminFmtHora(log.hora_inicio))} → ${_escHtml(_jadminFmtHora(log.hora_fin))}<br>${apagado(_escHtml(horasTxt))}`)}
        ${dato('KM inicio', kmIni.toLocaleString('es-AR'))}
        ${dato('KM final', kmFin.toLocaleString('es-AR'))}
        ${dato('KM recorridos', kmRec.toLocaleString('es-AR'))}
        ${log.horas_inicio != null ? dato('Horas de motor', `${_escHtml(_fmtHoras(log.horas_inicio))} → ${log.horas_final != null ? _escHtml(_fmtHoras(log.horas_final)) : '—'} h${_horasMotorUsadas(log.horas_inicio, log.horas_final) != null ? `<br>${apagado(_escHtml('+' + _fmtHoras(_horasMotorUsadas(log.horas_inicio, log.horas_final)) + ' h usadas'))}` : ''}`) : ''}
        ${dato('Notas', _escHtml(log.notas || '—'), 'jd-v-plain')}
      </div>
    </section>
  `;

  const foto = (url, etiqueta) => url
    ? `<a class="jd-foto" href="${_escHtml(url)}" target="_blank" rel="noopener"><img src="${_escHtml(url)}" alt="${etiqueta}"><small>${etiqueta}</small></a>`
    : `<div class="jd-foto is-empty"><div class="jd-foto-ph">${ic('camera')}<span>Sin foto</span></div><small>${etiqueta}</small></div>`;
  const fotoIni = foto(log.foto_km_inicio, 'KM inicio');
  const fotoFin = foto(log.foto_km_final, 'KM final');

  // Mismo cuadro para los km y para las horas de motor (salen de la misma foto).
  const _kmCmpBloque = (extremo, origen, kmIa, kmChofer, unidad = 'km') => {
    if (!origen || origen === 'ia') return '';
    const enHoras = unidad === 'h';
    const lbl = enHoras
      ? (extremo === 'inicio' ? 'Horas de motor al inicio' : 'Horas de motor al final')
      : (extremo === 'inicio' ? 'KM inicio' : 'KM final');
    const fmt = (n) => enHoras ? _fmtHoras(n) + ' h' : Number(n).toLocaleString('es-AR') + ' km';
    const esOffline = origen === 'manual_offline';
    const iaTxt = kmIa != null
      ? fmt(kmIa)
      : (esOffline ? '— sin conexión al momento de la carga' : '— no pudo leer la foto');
    const diff = (kmIa != null && kmChofer != null) ? Math.round((kmChofer - kmIa) * 10) / 10 : null;
    const titulo = esOffline
      ? `${ic('wifi-off')} ${lbl} ${enHoras ? 'cargadas' : 'cargado'} a mano por falta de señal`
      : `${ic('triangle-alert')} ${lbl} ${enHoras ? 'modificadas' : 'modificado'} manualmente`;
    return `
      <div class="jd-note${esOffline ? ' is-offline' : ''}">
        <div class="jd-note-title">${titulo}</div>
        <div class="jd-line"><span>Resultado generado por IA</span><b>${iaTxt}</b></div>
        <div class="jd-line"><span>Resultado generado por chofer</span><b>${kmChofer != null ? fmt(kmChofer) : '—'}</b></div>
        ${diff != null ? `<div class="jd-line"><span>Diferencia</span><b class="${esOffline ? '' : 'is-warn'}">${diff > 0 ? '+' : ''}${fmt(diff)}</b></div>` : ''}
      </div>`;
  };
  const kmCmpHtml = _kmCmpBloque('inicio', log.km_inicio_origen, log.km_inicio_ia, log.km_inicio)
                  + _kmCmpBloque('final',  log.km_final_origen,  log.km_final_ia,  log.km_final)
                  + _kmCmpBloque('inicio', log.horas_inicio_origen, log.horas_inicio_ia, log.horas_inicio, 'h')
                  + _kmCmpBloque('final',  log.horas_final_origen,  log.horas_final_ia,  log.horas_final, 'h');

  const odomCard = `
    <section class="jd-card">
      <h4>Odómetro</h4>
      <div class="jd-fotos">${fotoIni}${fotoFin}</div>${kmCmpHtml}
    </section>
  `;

  const _payLbl  = (m) => m === 'efectivo' ? 'Efectivo' : m === 'transferencia' ? 'Transf.' : m === 'tarjeta' ? 'Tarjeta' : m === 'app' ? 'App' : '—';

  const serviciosCard = `
    <section class="jd-card" data-card="servicios">
      <h4>Servicios ${apagado(`(${trips.length})`)}</h4>
      ${trips.length ? `<div class="jd-list">${trips.map((t, index) => {
        const nro     = t.nro_servicio ? `#${_escHtml(t.nro_servicio)}` : (t.nro_remito ? `#${_escHtml(t.nro_remito)}` : '');
        const origen  = _escHtml(t.origin || '—');
        const destino = _escHtml(t.destination || '—');
        const km      = Number(t.km_traveled) || 0;
        const patente = _escHtml(t.patente || '');
        const peaje   = Number(t.imp_peaje) || 0;
        const excede  = Number(t.imp_excedente) || 0;
        const p1metodo = t.pago_1_metodo ? _payLbl(t.pago_1_metodo) : '';
        const p2metodo = t.pago_2_metodo ? _payLbl(t.pago_2_metodo) : '';
        const metodos  = [p1metodo, p2metodo].filter(Boolean).join(' / ') || '—';

        const stCls = t.no_remito || t.status === 'firmado' ? 'b-ok' : t.status === 'anulado' ? 'b-grave' : 'b-medio';
        const stLbl = t.no_remito ? (t.document_status==='exception_approved'?'Finalizado · excepción aprobada':'Finalizado · sin remito') : t.status === 'firmado' ? 'Firmado' : t.status === 'anulado' ? 'Anulado' : 'Pendiente';

        return `
          <div class="jd-item jd-service">
            <span class="jd-service-seq" aria-label="Servicio ${index + 1}">${index + 1}</span>
            <div class="jd-service-main">
              <div class="jd-service-nro"><b>${nro}</b>${patente ? ` ${apagado('· ' + patente)}` : ''}</div>
              <div class="jd-dim">${origen} → ${destino}</div>
            </div>
            <div class="jd-service-side">
              ${(peaje>0||excede>0) ? `<div>Peaje $${_AR(peaje)} · Exc. $${_AR(excede)}</div>` : `<div>Sin extras</div>`}
              <div>${metodos}</div>
              <div class="jd-service-km">${km.toLocaleString('es-AR')} km</div>
            </div>
            <div class="jd-service-st"><span class="jd-badge ${stCls}">${stLbl}</span></div>
          </div>
        `;
      }).join('')}</div>` : `<div class="jd-empty">Sin servicios registrados.</div>`}
    </section>
  `;

  // Card de taller (solo si ingresó al taller)
  let tallerCard = '';
  if (log.in_workshop) {
    const detalle = log.workshop_detail || '';
    let tipo = '', desc = detalle;
    const m = detalle.match(/^([^:]+):\s*(.*)$/);
    if (m) { tipo = m[1].trim(); desc = m[2].trim(); }
    tallerCard = `
      <section class="jd-card">
        <h4>${ic('wrench')} Ingreso al taller</h4>
        <div class="jd-info">
          ${tipo ? dato('Tipo de trabajo', _escHtml(tipo)) : ''}
          ${dato('Detalle', _escHtml(desc || '—'), 'jd-v-plain')}
        </div>
      </section>
    `;
  }

  // Solo administración puede editar/eliminar incidentes (supervisión y chofer no)
  const esAdminIncidentes = PERFIL_USUARIO?.roles?.name === 'administracion';
  _jadminIncCache = incidents || [];

  const incidentesCard = `
    <section class="jd-card">
      <h4 class="jd-h-row">
        <span>Incidentes ${apagado(`(${incidents.length})`)}</span>
        <button type="button" class="ax-btn ax-btn-sm" onclick="abrirIncidenteDesdeJornadaAdmin()">${ic('plus')} Cargar incidente</button>
      </h4>
      ${incidents.length ? `<div class="jd-list">${incidents.map(i => {
        const sev = String(i.severity || '').toLowerCase();
        const badgeCls = sev === 'grave' ? 'b-grave' : sev === 'medio' ? 'b-medio' : 'b-leve';
        const fotos = Array.isArray(i.photo_urls) ? i.photo_urls : [];
        const thumbsHtml = fotos.length ? `
          <div class="inc-menu-thumbs">${fotos.map((u, n) => `
            <a class="inc-menu-thumb" href="${_escHtml(u)}" target="_blank" rel="noopener" title="Ver foto ${n + 1}">
              <img src="${_escHtml(u)}" alt="Foto ${n + 1}">
            </a>`).join('')}
          </div>` : '';
        const kebabHtml = esAdminIncidentes ? `
          <div class="kebab-wrap">
            <button class="kebab-btn" onclick="event.stopPropagation();_jadminToggleIncMenu('${_escHtml(i.incident_id)}')" aria-label="Acciones del incidente">${ic('ellipsis')}</button>
            <div class="kebab-menu" id="inc-menu-${_escHtml(i.incident_id)}">
              <button class="kebab-item" onclick="event.stopPropagation();_jadminEditarIncidente('${_escHtml(i.incident_id)}')">${ic('pencil')} Editar</button>
              <button class="kebab-item danger" onclick="event.stopPropagation();_jadminEliminarIncidente('${_escHtml(i.incident_id)}')">${ic('trash-2')} Eliminar</button>
            </div>
          </div>` : '';
        return `
          <div class="jd-item">
            <div class="lft">
              <div><b>${_escHtml(i.type || 'Incidente')}</b> <span class="jd-badge ${badgeCls}">${_escHtml(i.severity || '—')}</span></div>
              <div class="jd-dim">${_escHtml(i.description || '—')}</div>
              ${i.location ? `<div class="jd-dim jd-loc">${ic('map-pin')} ${_escHtml(i.location)}</div>` : ''}
              ${thumbsHtml}
            </div>
            ${kebabHtml}
          </div>
        `;
      }).join('')}</div>` : `<div class="jd-empty">Sin incidentes.</div>`}
    </section>
  `;

  // ── Columna DER ────────────────────────
  let tireCard = '';
  if (tire_check) {
    // Por condición: bueno = verde, regular = ámbar, malo = rojo
    const _condPill = (v) => {
      const map = {
        bueno:   ['Bueno',   'is-ok',   'circle-check'],
        regular: ['Regular', 'is-warn', 'triangle-alert'],
        malo:    ['Malo',    'is-bad',  'circle-x'],
      };
      const [label, cls, icono] = map[v] || ['Sin dato', '', 'info'];
      return `<span class="jd-cond ${cls}">${ic(icono)} ${label}</span>`;
    };
    const peor = [tire_check.tire_condition, tire_check.brake_condition].includes('malo') ? 'malo'
               : [tire_check.tire_condition, tire_check.brake_condition].includes('regular') ? 'regular' : 'bueno';
    tireCard = `
      <section class="jd-card jd-card--${peor}">
        <h4>${ic('disc')} Neumáticos y frenos</h4>
        <div class="jd-conds">
          <div class="jd-cond-box"><div class="k">Neumáticos</div>${_condPill(tire_check.tire_condition)}</div>
          <div class="jd-cond-box"><div class="k">Frenos</div>${_condPill(tire_check.brake_condition)}</div>
        </div>
        <div class="jd-line">
          <span>Presión: <b>${tire_check.pressure_psi != null ? _escHtml(tire_check.pressure_psi) + ' PSI' : '—'}</b></span>
          <span>${_escHtml(_jadminFmtDT(tire_check.check_date))}</span>
        </div>
        ${tire_check.notes ? `<div class="jd-note-text">${_escHtml(tire_check.notes)}</div>` : ''}
      </section>
    `;
  } else {
    tireCard = `
      <section class="jd-card jd-card--malo">
        <h4>${ic('disc')} Neumáticos y frenos</h4>
        <div class="jd-empty is-bad">El chofer no cargó el control este día.</div>
      </section>
    `;
  }

  let fuelCard;
  // Administración puede agregar una carga dentro de la jornada (fuel-tickets-v1.js)
  const fuelNuevoBtn = PERFIL_USUARIO?.roles?.name === 'administracion' && window.AuxFuelTickets && log.status !== 'voided'
    ? `<button type="button" class="ax-btn ax-btn-ghost ax-btn-sm jd-fuel-add" onclick="AuxFuelTickets.openNew(${Number(log.log_id)}, { label: ${_escHtml(JSON.stringify([chNombre, fecha, truckPlate !== '—' ? truckPlate + (truckMovil ? ' #' + truckMovil : '') : ''].filter(Boolean).join(' · ')))}, date: '${_escHtml(log.log_date || '')}' })">${ic('plus')} Cargar combustible</button>`
    : '';
  if (fuel_records && fuel_records.length) {
    const totalLitros = fuel_records.reduce((s, f) => s + (Number(f.liters) || 0), 0);
    const totalCosto  = fuel_records.reduce((s, f) => s + (Number(f.total_cost) || 0), 0);
    const costoEfectivo = fuel_records
      .filter(f => f.payment_method === 'efectivo')
      .reduce((s, f) => s + (Number(f.total_cost) || 0), 0);
    const costoCredito = totalCosto - costoEfectivo;
    fuelCard = `
      <section class="jd-card">
        <h4>${ic('fuel')} Combustible ${apagado(`(${fuel_records.length} carga${fuel_records.length===1?'':'s'})`)}${fuelNuevoBtn}</h4>
        <div class="jd-info">
          ${dato('Litros totales', totalLitros.toLocaleString('es-AR', {maximumFractionDigits: 1}) + ' L')}
          ${dato('Costo total', _jadminMoney(totalCosto))}
          ${costoEfectivo > 0 ? dato('Efectivo', _jadminMoney(costoEfectivo)) : ''}
          ${costoCredito > 0 ? dato('A crédito (15 días)', _jadminMoney(costoCredito)) : ''}
        </div>
        <div class="jd-list">
          ${fuel_records.map(f => {
            const esCredito = f.payment_method !== 'efectivo';
            const badge = esCredito
              ? `<span class="jd-badge b-medio">Crédito</span>`
              : `<span class="jd-badge b-leve">Efectivo</span>`;
            return `
            <div class="jd-item">
              <div class="lft">
                <div><b>${(Number(f.liters)||0).toLocaleString('es-AR', {maximumFractionDigits: 1})} L</b> ${apagado(_escHtml(f.gas_station || ''))} ${badge}</div>
                <div class="jd-dim">${_escHtml(f.payment_method || '')}${f.payment_app ? ' · ' + _escHtml(f.payment_app) : ''}</div>
              </div>
              <div class="rgt">${_jadminMoney(f.total_cost)}${window.AuxFuelTickets ? AuxFuelTickets.buttonHtml(f, { logId: log.log_id, truckId: log.truck_id }) : ''}${PERFIL_USUARIO?.roles?.name === 'administracion' ? `<button type="button" class="ax-btn ax-btn-ghost ax-btn-sm" onclick="editarCargaCombustibleAdmin(${Number(f.fuel_id)})">${ic('pencil')} Editar</button>` : ''}</div>
            </div>
          `}).join('')}
        </div>
      </section>
    `;
  } else {
    fuelCard = `
      <section class="jd-card">
        <h4>${ic('fuel')} Combustible${fuelNuevoBtn}</h4>
        <div class="jd-empty">Sin cargas.</div>
      </section>
    `;
  }

  let rendCard;
  if (rendicion) {
    const estado = rendicion.estado;
    const diff = Number(rendicion.diff) || 0;
    const declarado = Number(rendicion.efectivo_declarado) || 0;
    const esperado  = Number(rendicion.efectivo_esperado)  || 0;
    const gastos    = Number(rendicion.gastos_extra)       || 0;
    const cls = estado === 'ok' ? 'ok' : estado === 'faltante' ? 'bad' : 'warn';
    const lbl = estado === 'ok' ? 'OK' : estado === 'faltante' ? 'Faltante' : 'Sobrante';
    rendCard = `
      <section class="jd-card">
        <h4>${ic('wallet')} Rendición</h4>
        <div class="jd-rend-linea"><span>Entregó</span><span class="v">${_jadminMoney(declarado)}</span></div>
        <div class="jd-rend-linea"><span>Debería entregar</span><span class="v">${_jadminMoney(esperado)}</span></div>
        <div class="jd-rend-linea"><span>Gastos</span><span class="v">${_jadminMoney(gastos)}</span></div>
        <div class="jd-rend-linea jd-rend-total">
          <span>Diferencia <span class="jd-badge ${cls === 'ok' ? 'b-ok' : cls === 'bad' ? 'b-grave' : 'b-medio'}">${lbl}</span></span>
          <span class="v jd-rend-diff ${cls}">${_jadminMoneySigned(diff)}</span>
        </div>
      </section>
    `;
  } else {
    rendCard = `
      <section class="jd-card">
        <h4>${ic('wallet')} Rendición</h4>
        <div class="jd-empty">Sin rendición registrada para esta fecha.</div>
      </section>
    `;
  }

  const html = `
    <div class="jd-grid">
      <div class="jd-col-l">
        ${resumenCard}
        ${odomCard}
        ${serviciosCard}
        ${incidentesCard}
      </div>
      <div class="jd-col-r">
        ${tallerCard}
        ${tireCard}
        ${fuelCard}
        ${rendCard}
      </div>
    </div>
  `;

  if ($('jd-content')) $('jd-content').innerHTML = html;

  // Venía del número de Servicios de la lista: se baja a esa tarjeta y se la marca un momento.
  if (_jadminState.verServicios) {
    _jadminState.verServicios = false;
    const tarjeta = document.querySelector('#jd-content [data-card="servicios"]');
    if (tarjeta) {
      tarjeta.scrollIntoView({ block: 'start', behavior: 'smooth' });
      window.AxUI?.flash?.(tarjeta);
    }
  }
}

// ── Exportar la lista de Jornadas a Excel ─────────────────────────────────
async function _jadminExportarExcel() {
  const btn = document.getElementById('jadmin-export');
  if (!window.AuxiliosExcelExport) { toast('El exportador Excel todavía no está disponible. Recargá la página.', 'error'); return; }
  if (btn) btn.disabled = true;
  try {
    // Con los mismos filtros de la pantalla, pero todo el período (no sólo la página que se ve).
    const resp = await cargarJornadasAdmin({
      desde: _jadminState.desde, hasta: _jadminState.hasta,
      driverIds: _jadminState.driverIds, truckIds: _jadminState.truckIds,
      estado: _jadminState.estado || null,
      offset: 0, limit: _JADMIN_TOPE_EXPORT, orderBy: 'log_date', orderAsc: false,
    });
    const rows = _jadminAplicarFiltrosClientSide(resp?.data || [], { ordenar: true });
    if (!rows.length) { toast('No hay jornadas para exportar con estos filtros', 'warn'); return; }

    const dia = iso => ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][new Date(`${iso}T12:00:00`).getDay()];
    const hora = h => (h ? String(h).slice(0, 5) : '');
    const si = v => (v ? 'Sí' : 'No');
    // Las columnas de horas de motor sólo aparecen si algún camión del listado las carga.
    const conHorasMotor = rows.some(r => r.horas_motor_inicio != null);
    const columnas = [
      { header: 'Fecha', width: 12, value: r => _jadminFmtFecha(r.log_date) },
      { header: 'Día', width: 11, value: r => dia(r.log_date) },
      { header: 'Chofer', width: 24, value: r => r.chofer_nombre },
      { header: 'Legajo', width: 10, value: r => r.chofer_legajo || '' },
      { header: 'Patente', width: 12, value: r => r.truck_plate },
      { header: 'N° móvil', width: 10, value: r => r.truck_movil || '' },
      { header: 'Hora inicio', width: 11, value: r => hora(r.hora_inicio) },
      { header: 'Hora fin', width: 10, value: r => hora(r.hora_fin) },
      { header: 'Horas', width: 8, type: 'number', value: r => (r.hora_fin ? Math.round((Number(r.horas) || 0) * 10) / 10 : null) },
      { header: 'KM inicio', width: 11, type: 'number', value: r => r.km_inicio },
      { header: 'KM final', width: 11, type: 'number', value: r => r.km_final },
      { header: 'KM recorridos', width: 14, type: 'number', value: r => r.km_recorridos },
      { header: 'Origen del KM', width: 14, value: r => ([r.km_inicio_origen, r.km_final_origen].some(o => o === 'manual_ia_fallo' || o === 'manual_editado') ? 'A mano' : [r.km_inicio_origen, r.km_final_origen].includes('manual_offline') ? 'Sin conexión' : 'IA') },
      ...(conHorasMotor ? [
        { header: 'Horas de motor inicio', width: 20, type: 'number', value: r => r.horas_motor_inicio },
        { header: 'Horas de motor final', width: 19, type: 'number', value: r => r.horas_motor_final },
        { header: 'Horas de motor usadas', width: 20, type: 'number', value: r => _horasMotorUsadas(r.horas_motor_inicio, r.horas_motor_final) },
      ] : []),
      { header: 'Servicios del día', width: 16, type: 'number', value: r => r.servicios },
      { header: 'Cargas de combustible', width: 20, type: 'number', value: r => r.combustible },
      { header: 'Litros', width: 9, type: 'number', value: r => (r.litros ? Math.round(r.litros * 10) / 10 : 0) },
      { header: 'Km/l', width: 8, type: 'number', value: r => (r.rendimiento?.estado === 'ok' ? r.rendimiento.kml : null) },
      { header: 'Km/l: observación', width: 40, value: r => (r.rendimiento?.estado === 'ok' ? [r.rendimiento.parcial ? `${r.rendimiento.validas} de ${r.rendimiento.cargas} cargas con dato` : '', r.rendimiento.bajo ? 'Consumo alto (menos del 75 % del promedio del móvil)' : ''].filter(Boolean).join(' · ') : (r.rendimiento?.mensaje || '')) },
      { header: 'Gasto en combustible', width: 20, type: 'number', value: r => r.gasto_fuel },
      { header: 'Efectivo esperado', width: 17, type: 'number', value: r => r.rendicion?.esperado },
      { header: 'Entregó', width: 11, type: 'number', value: r => r.rendicion?.declarado },
      { header: 'Gastos', width: 10, type: 'number', value: r => r.rendicion?.gastos },
      { header: 'Diferencia de rendición', width: 22, type: 'number', value: r => r.rendicion?.diff },
      { header: 'Rendición', width: 11, value: r => (r.rendicion ? ({ ok: 'OK', faltante: 'Faltante', sobrante: 'Sobrante' }[r.rendicion.estado] || '') : 'Sin rendición') },
      { header: 'Incidentes', width: 11, type: 'number', value: r => r.incidentes },
      { header: 'En taller', width: 10, value: r => si(r.in_workshop) },
      { header: 'Control de neumáticos', width: 21, value: r => si(r.revision) },
      { header: 'Estado', width: 10, value: r => (r.status === 'open' ? 'Abierta' : r.status === 'closed' ? 'Cerrada' : (r.status || '')) },
    ];
    const suma = campo => rows.reduce((t, r) => t + (Number(campo(r)) || 0), 0);
    const filtros = [
      _jadminState.driverIds.length ? `${_jadminState.driverIds.length} chofer${_jadminState.driverIds.length === 1 ? '' : 'es'}` : 'Todos los choferes',
      _jadminState.truckIds.length ? `${_jadminState.truckIds.length} móvil${_jadminState.truckIds.length === 1 ? '' : 'es'}` : 'Todos los móviles',
      _jadminState.estado === 'open' ? 'Abiertas' : _jadminState.estado === 'closed' ? 'Cerradas' : '',
      { taller: 'En taller', incidentes: 'Con incidentes', rendicion: 'Faltantes de rendición', abierta_larga: `Abiertas hace más de ${_JADMIN_HORAS_ABIERTA_LARGA} h`, sin_control: 'Sin control de neumáticos', consumo_alto: 'Consumo alto' }[_jadminState.clientFilter] || '',
      _jadminState.q ? `Búsqueda: ${_jadminState.q}` : '',
    ].filter(Boolean).join(' · ');
    const resumen = [
      { label: 'Período', value: `${_jadminFmtFecha(_jadminState.desde)} al ${_jadminFmtFecha(_jadminState.hasta)}` },
      { label: 'Filtros', value: filtros },
      { label: 'Jornadas', value: rows.length },
      { label: 'KM recorridos', value: suma(r => r.km_recorridos) },
      ...(conHorasMotor ? [{ label: 'Horas de motor usadas', value: Math.round(suma(r => _horasMotorUsadas(r.horas_motor_inicio, r.horas_motor_final)) * 10) / 10 }] : []),
      { label: 'Servicios', value: suma(r => r.servicios) },
      { label: 'Litros cargados', value: Math.round(suma(r => r.litros) * 10) / 10 },
    ];
    const desdeTxt = String(_jadminState.desde || '').replace(/-/g, ''), hastaTxt = String(_jadminState.hasta || '').replace(/-/g, '');
    const archivo = {
      filename: `Jornadas_${desdeTxt}_${hastaTxt}`,
      summaryRows: resumen,
      sheetName: 'Jornadas',
      rows,
      detalle: `${rows.length} jornada${rows.length === 1 ? '' : 's'} exportada${rows.length === 1 ? '' : 's'}`,
    };
    // Elegir qué columnas, en qué orden y si va en Excel o CSV (se recuerda en este navegador).
    if (window.AuxiliosExportPicker) {
      columnas.forEach(c => { c.id = c.id || c.header.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_'); });
      const eleccion = await window.AuxiliosExportPicker.open({ key: 'jornadas', title: 'Jornadas', subtitle: `${rows.length} jornada${rows.length === 1 ? '' : 's'} · ${resumen[0].value}`, columns: columnas });
      if (!eleccion) return;
      window.AuxiliosExportPicker.download(eleccion, archivo);
    } else {
      AuxiliosExcelExport.download({ filename: archivo.filename, summaryRows: resumen, sheets: [{ name: 'Jornadas', columns: columnas, rows }], detalle: archivo.detalle });
    }
    if ((resp?.total || 0) > (resp?.data || []).length) {
      toast(`Se exportaron las primeras ${resp.data.length} de ${resp.total} jornadas. Acotá el período para el resto.`, 'warn');
    }
  } catch (e) {
    console.error('[jadmin] exportar Excel:', e);
    toast(`No se pudo exportar: ${e?.message || e}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}


// ═══════════════════════════════════════════════════════════════
// GRILLA MENSUAL — asignaciones chofer × móvil
// ═══════════════════════════════════════════════════════════════

let _grillaMesKey       = null;   // 'YYYY-MM' del mes visible
let _grillaSemanas      = [];     // array de semanas; cada una = 7 fechas ISO
let _grillaSemanaIdx    = 0;      // tab de semana activo
let _grillaAsig         = {};     // 'fecha|truck_id' -> fila de asignaciones_grilla
let _grillaFeriados     = {};     // 'fecha' -> nombre
let _grillaTrucks       = [];     // móviles activos
let _grillaChoferes     = [];     // usuarios rol chofer
let _grillaFiltroChofer = '';     // user_id o ''
let _grillaFiltroMovil  = '';     // truck_id (string) o ''
let _grillaCeldaEdit    = null;   // { fecha, truckId } de la celda en edición
let _grillaSeleccion    = null;   // opción elegida en el modal
let _grillaAutoSemana   = true;   // al entrar o cambiar de mes, posicionarse en la semana de hoy
let _grillaConflictos   = {};     // 'fecha|truck_id' -> texto del conflicto grilla vs. realidad
let _grillaDiaIdx       = null;   // día seleccionado en la vista mobile (0-6); null = recalcular (hoy o primer día)
let _grillaListaTs      = 0;      // timestamp de la última carga exitosa (para esperar desde el dashboard)

let _grillaDobles       = {};     // 'fecha|truck_id' -> texto: el chofer figura en dos móviles el mismo día
let _grillaSelFilas     = new Set(); // truck_id (string) de las filas tildadas para vaciar en bloque
let _grillaJornadas     = {};     // 'fecha|truck_id' -> jornadas reales (daily_logs) de ese móvil ese día
let _grillaBusca        = '';     // texto del buscador (móvil, patente o chofer)
let _grillaHabitual     = {};     // truck_id -> horario más repetido de la semana visible ('07–19'); en la celda solo se muestra si es distinto

function _grillaEsAdmin()  { return PERFIL_USUARIO?.roles?.name === 'administracion'; }
function _grillaEsChofer() { return PERFIL_USUARIO?.roles?.name === 'chofer'; }
function _grillaEsc(v)     { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function _grillaNorm(v)    { return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
function _grillaHora(v)    { return v ? String(v).slice(0, 5) : ''; }
// '07:00'–'15:00' → '07–15'; con minutos, '07:30–15'. Sin horario, ''.
function _grillaRango(d, h) {
  const c = v => { const x = _grillaHora(v); return x.endsWith(':00') ? x.slice(0, 2) : x; };
  if (!d && !h) return '';
  return `${d ? c(d) : '…'}–${h ? c(h) : '…'}`;
}
function _grillaPila(nombre) { return String(nombre || 'Chofer').split(' ')[0]; }
// Choferes de una fila 'asignado': [{ id, nombre, desde, hasta }] (1 o 2)
function _grillaChoferesDe(a) {
  if (!a || a.estado !== 'asignado') return [];
  const out = [{ id: a.driver_id, nombre: a.users?.full_name || 'Chofer', desde: a.hora_desde, hasta: a.hora_hasta }];
  if (a.driver2_id) out.push({ id: a.driver2_id, nombre: a.chofer2?.full_name || _grillaChoferes.find(c => c.user_id === a.driver2_id)?.full_name || 'Chofer', desde: a.hora_desde2, hasta: a.hora_hasta2 });
  return out;
}
// Cambio del día: la fila trae cómo estaba antes del cambio hecho el mismo día (o después).
function _grillaCambioTxt(a) {
  const c = a?.cambio_previo;
  if (!c) return '';
  let antes;
  if (!c.estado) antes = 'vacío';
  else if (c.estado === 'franco') antes = 'franco';
  else if (c.estado === 'taller') antes = 'taller';
  else antes = [c.nombre, c.nombre2].filter(Boolean).map(_grillaPila).join(' + ') || 'otro chofer';
  const hora = c.at ? new Date(c.at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' }) : '';
  return `Cambio del día${hora ? ` (${hora})` : ''}: antes estaba ${antes}`;
}

// ── Helpers de fechas (siempre a mediodía para evitar líos de zona horaria) ──
function _gDate(iso)      { return new Date(iso + 'T12:00:00'); }
function _gIso(d)         { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function _gHoyIso()       { return _gIso(new Date()); }
function _gSumarDias(iso, n) { const d = _gDate(iso); d.setDate(d.getDate() + n); return _gIso(d); }
function _gDDMM(iso)      { return `${iso.slice(8,10)}-${iso.slice(5,7)}`; }
function _gDDbarraMM(iso) { return `${iso.slice(8,10)}/${iso.slice(5,7)}`; }

// Lunes de la semana que contiene la fecha dada
function _gLunesDe(iso) {
  const d = _gDate(iso);
  const dif = (d.getDay() + 6) % 7; // 0 = lunes
  d.setDate(d.getDate() - dif);
  return _gIso(d);
}

// Semanas (Lun→Dom) que cubren el mes 'YYYY-MM'
function _gSemanasDelMes(mesKey) {
  const [y, m] = mesKey.split('-').map(Number);
  const primerDia  = `${mesKey}-01`;
  const ultimoDia  = _gIso(new Date(y, m, 0, 12));
  let cursor = _gLunesDe(primerDia);
  const finGrilla = _gSumarDias(_gLunesDe(ultimoDia), 6);
  const semanas = [];
  while (cursor <= finGrilla) {
    const dias = [];
    for (let i = 0; i < 7; i++) dias.push(_gSumarDias(cursor, i));
    semanas.push(dias);
    cursor = _gSumarDias(cursor, 7);
  }
  return semanas;
}

// ── Inicio de pantalla ──────────────────────────────────────────
async function initGrilla() {
  const hoy = new Date();
  if (!_grillaMesKey) _grillaMesKey = `${hoy.getFullYear()}-${String(hoy.getMonth()+1).padStart(2,'0')}`;

  // Selector de mes: últimos 3 + actual + próximos 3
  const sel = document.getElementById('grilla-mes-select');
  if (sel) {
    const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
    let html = '';
    for (let off = -3; off <= 3; off++) {
      const d = new Date(hoy.getFullYear(), hoy.getMonth() + off, 1, 12);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
      html += `<option value="${key}" ${key === _grillaMesKey ? 'selected' : ''}>${meses[d.getMonth()]} ${d.getFullYear()}</option>`;
    }
    sel.innerHTML = html;
    sel.value = _grillaMesKey;
  }

  // Botones copiar semana / generar mes: solo admin
  const btnCopiar = document.getElementById('grilla-btn-copiar');
  if (btnCopiar) btnCopiar.style.display = _grillaEsAdmin() ? '' : 'none';
  const btnCopiarMes = document.getElementById('grilla-btn-copiar-mes');
  if (btnCopiarMes) btnCopiarMes.style.display = _grillaEsAdmin() ? '' : 'none';

  const btnCargaRapida = document.getElementById('grilla-btn-carga-rapida');
  if (btnCargaRapida) btnCargaRapida.style.display = _grillaEsAdmin() ? '' : 'none';
  const menuCarga = document.getElementById('grilla-menu-carga');
  if (menuCarga) menuCarga.style.display = _grillaEsAdmin() ? '' : 'none';
  const btnNotas = document.getElementById('grilla-btn-notas');
  if (btnNotas) btnNotas.style.display = '';

  // Filtros ocultos por defecto en el HTML; solo se muestran a admin/supervisión.
  // (El chofer nunca filtra: ve únicamente sus móviles de la semana.)
  const filtrosEl = document.getElementById('grilla-filtros');
  if (filtrosEl) filtrosEl.style.display = _grillaEsChofer() ? 'none' : 'flex';

  _grillaAutoSemana = true;
  _grillaDiaIdx = null;
  await cargarGrilla();
}

// Flechas ‹ › del mes: se mueven dentro de las opciones del selector (3 meses atrás a 3 adelante).
function moverMesGrilla(delta) {
  const sel = document.getElementById('grilla-mes-select');
  if (!sel) return;
  const opts = [...sel.options].map(o => o.value);
  const idx = opts.indexOf(_grillaMesKey) + delta;
  if (idx < 0 || idx >= opts.length) return;
  sel.value = opts[idx];
  cambiarMesGrilla(opts[idx]);
}
function _grillaSyncMesNav() {
  const sel = document.getElementById('grilla-mes-select');
  if (!sel) return;
  const opts = [...sel.options].map(o => o.value);
  const idx = opts.indexOf(_grillaMesKey);
  const prev = document.getElementById('grilla-mes-prev'), next = document.getElementById('grilla-mes-next');
  if (prev) prev.disabled = idx <= 0;
  if (next) next.disabled = idx < 0 || idx >= opts.length - 1;
  const hoyIso = _gHoyIso();
  const semana = _grillaSemanas[_grillaSemanaIdx] || [];
  const btnHoy = document.getElementById('grilla-btn-hoy');
  if (btnHoy) btnHoy.disabled = semana.includes(hoyIso);
}
async function irHoyGrilla() {
  const hoy = new Date();
  const key = `${hoy.getFullYear()}-${String(hoy.getMonth()+1).padStart(2,'0')}`;
  const sel = document.getElementById('grilla-mes-select');
  if (sel) sel.value = key;
  if (key !== _grillaMesKey) { await cambiarMesGrilla(key); return; }
  const idx = _grillaSemanas.findIndex(sem => sem.includes(_gHoyIso()));
  if (idx >= 0) setSemanaGrilla(idx);
}

// Color estable por chofer (solo para reconocerlo de un vistazo en la grilla)
// Color por chofer, tomado de una sola paleta de tonos fríos (azules, índigos,
// verdes agua y violetas) con la misma saturación y luz: se distinguen sin
// marear. Rojo, naranja y ámbar quedan para alertas, cambios y taller.
// Se reparte en orden alfabético para que dos choferes seguidos no repitan tono.
const _GRILLA_TONOS = [212, 262, 178, 236, 290, 158, 196, 276, 142, 250];
function _grillaHue(id) {
  const i = _grillaChoferes.findIndex(c => String(c.user_id) === String(id));
  if (i >= 0) return _GRILLA_TONOS[i % _GRILLA_TONOS.length];
  let h = 0;
  for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return _GRILLA_TONOS[h % _GRILLA_TONOS.length];
}
function _grillaAvatar(id, nombre, extra = '') {
  return `<i class="gc-av${extra}" style="--gc-h:${_grillaHue(id)}" aria-hidden="true">${_grillaIniciales(nombre)}</i>`;
}
function _grillaIniciales(nombre) {
  return String(nombre || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
}

async function cambiarMesGrilla(mesKey) {
  _grillaMesKey = mesKey;
  _grillaSemanaIdx = 0;
  _grillaAutoSemana = true;
  _grillaDiaIdx = null;
  await cargarGrilla();
}

// ── Carga de datos ──────────────────────────────────────────────
async function cargarGrilla() {
  _grillaSemanas = _gSemanasDelMes(_grillaMesKey);
  if (_grillaSemanaIdx >= _grillaSemanas.length) _grillaSemanaIdx = 0;

  // Si el mes visible es el actual, arrancar en la semana de hoy (solo al entrar o cambiar de mes)
  const hoyIso = _gHoyIso();
  if (_grillaAutoSemana && hoyIso.slice(0, 7) === _grillaMesKey) {
    const idx = _grillaSemanas.findIndex(sem => sem.includes(hoyIso));
    if (idx >= 0) _grillaSemanaIdx = idx;
  }
  _grillaAutoSemana = false;

  const desde = _grillaSemanas[0][0];
  const hasta = _grillaSemanas[_grillaSemanas.length - 1][6];

  const tbody = document.getElementById('grilla-tbody');
  if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="grilla-cargando">Cargando grilla…</td></tr>`;
  const diaView = document.getElementById('grilla-dia-view');
  if (diaView) diaView.innerHTML = `<div class="grilla-cargando">Cargando grilla…</div>`;

  try {
    // Jornadas reales del rango visible, solo hasta hoy (para marcar conflictos grilla vs. realidad)
    const hastaLogs = hasta < hoyIso ? hasta : hoyIso;
    const pLogs = desde <= hoyIso
      ? _db.from('daily_logs')
           .select('log_id, driver_id, truck_id, log_date, hora_inicio, status, users:users!driver_id(full_name), trucks(numero_interno, plate)')
           .gte('log_date', desde).lte('log_date', hastaLogs)
      : Promise.resolve({ data: [] });

    let rTrucks, rChoferes, rAsig, rFeriados, rLogs;
    if (_grillaEsChofer()) {
      [rTrucks, rChoferes, rAsig, rFeriados, rLogs] = await Promise.all([
        _db.from('trucks').select('truck_id, plate, numero_interno').in('status', ['active', 'activo']).order('numero_interno'),
        _db.from('users').select('user_id, full_name').eq('role_id', 3).order('full_name'),
        _db.from('asignaciones_grilla')
           .select('asignacion_id, fecha, truck_id, driver_id, driver2_id, estado, hora_desde, hora_hasta, hora_desde2, hora_hasta2, nota, users(full_name), trucks(numero_interno, plate)')
           .gte('fecha', desde).lte('fecha', hasta),
        _db.from('feriados').select('fecha, nombre').gte('fecha', desde).lte('fecha', hasta),
        pLogs,
      ]);
    } else {
      // Administración, supervisión y operadores: todo en un pedido, con nombres (el operador no lee users).
      const { data, error } = await _db.rpc('grilla_rango_v1', { p_desde: desde, p_hasta: hasta });
      if (error) {
        // Base sin la migración de la grilla v2: se carga como antes (sin notas, horarios ni 2.º chofer).
        if (!['PGRST202', '42883'].includes(error.code)) throw error;
        console.warn('[Grilla] grilla_rango_v1 no está en la base; se usa la carga anterior.');
        [rTrucks, rChoferes, rAsig, rFeriados, rLogs] = await Promise.all([
          _db.from('trucks').select('truck_id, plate, numero_interno').in('status', ['active', 'activo']).order('numero_interno'),
          _db.from('users').select('user_id, full_name').eq('role_id', 3).order('full_name'),
          _db.from('asignaciones_grilla')
             .select('asignacion_id, fecha, truck_id, driver_id, estado, users(full_name), trucks(numero_interno, plate)')
             .gte('fecha', desde).lte('fecha', hasta),
          _db.from('feriados').select('fecha, nombre').gte('fecha', desde).lte('fecha', hasta),
          pLogs,
        ]);
      } else {
      rTrucks = { data: data?.trucks }; rChoferes = { data: data?.choferes }; rAsig = { data: data?.asignaciones };
      rFeriados = { data: data?.feriados }; rLogs = { data: data?.logs };
      }
    }

    _grillaTrucks   = rTrucks.data   || [];
    _grillaChoferes = rChoferes.data || [];
    const trucksVisibles = new Set(_grillaTrucks.map(t => String(t.truck_id)));
    _grillaSelFilas = new Set([..._grillaSelFilas].filter(id => trucksVisibles.has(id)));

    _grillaAsig = {};
    (rAsig.data || []).forEach(a => { _grillaAsig[`${a.fecha}|${a.truck_id}`] = a; });

    _grillaFeriados = {};
    (rFeriados.data || []).forEach(f => { _grillaFeriados[f.fecha] = f.nombre; });

    // ── Jornadas reales por móvil y día: se muestran donde la grilla está vacía y sirven para completarla ──
    _grillaJornadas = {};
    (rLogs.data || []).forEach(l => {
      if (!l.truck_id || !l.log_date || l.status === 'voided') return;
      const k = `${l.log_date}|${l.truck_id}`;
      (_grillaJornadas[k] = _grillaJornadas[k] || []).push(l);
    });

    // ── Conflictos grilla vs. realidad (fechas <= hoy) ──
    _grillaConflictos = {};
    const logsPorFecha = {};
    (rLogs.data || []).forEach(l => { (logsPorFecha[l.log_date] = logsPorFecha[l.log_date] || []).push(l); });
    const asigPorFecha = {};
    (rAsig.data || []).forEach(a => { (asigPorFecha[a.fecha] = asigPorFecha[a.fecha] || []).push(a); });
    Object.keys(logsPorFecha).forEach(f => {
      _grillaDetectarConflictosDia(f, logsPorFecha[f], asigPorFecha[f] || []).forEach(al => {
        (al.celdas || []).forEach(c => {
          const k = `${c.fecha}|${c.truckId}`;
          _grillaConflictos[k] = _grillaConflictos[k] ? `${_grillaConflictos[k]} · ${c.msg}` : c.msg;
        });
      });
    });

    // ── Chofer en dos móviles el mismo día ──
    _grillaDobles = {};
    Object.keys(asigPorFecha).forEach(f => {
      const porChofer = {};
      asigPorFecha[f].forEach(a => _grillaChoferesDe(a).forEach(c => { (porChofer[c.id] = porChofer[c.id] || []).push({ a, c }); }));
      Object.values(porChofer).forEach(lista => {
        if (lista.length < 2) return;
        const moviles = lista.map(x => x.a.trucks?.numero_interno || x.a.trucks?.plate || x.a.truck_id);
        lista.forEach(x => {
          const k = `${f}|${x.a.truck_id}`;
          const msg = `${_grillaPila(x.c.nombre)} figura en dos móviles el mismo día (${moviles.join(' y ')})`;
          _grillaDobles[k] = _grillaDobles[k] ? `${_grillaDobles[k]} · ${msg}` : msg;
        });
      });
    });

    _grillaPoblarFiltros();
    renderGrillaTabs();
    renderGrillaTabla();
    _grillaListaTs = Date.now();
  } catch (err) {
    console.error('Error cargando grilla:', err);
    if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="grilla-cargando">No se pudo cargar la grilla. Probá de nuevo.</td></tr>`;
    if (diaView) diaView.innerHTML = `<div class="grilla-cargando">No se pudo cargar la grilla. Probá de nuevo.</div>`;
  }
}

function _grillaPoblarFiltros() {
  if (_grillaFiltroChofer && !_grillaChoferes.some(c => String(c.user_id) === String(_grillaFiltroChofer))) _grillaFiltroChofer = '';
  if (_grillaFiltroMovil && !_grillaTrucks.some(t => String(t.truck_id) === String(_grillaFiltroMovil))) _grillaFiltroMovil = '';
  const host = document.getElementById('grilla-filtros');
  const F = window.AuxFilters;
  if (!host || !F) return;
  const ico = n => `<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#${n}"/></svg>`;
  host.innerHTML = F.search({ id: 'grilla-q', value: _grillaBusca, placeholder: 'Buscar móvil o chofer' })
    + F.select({ id: 'chofer', label: 'Chofer', icon: ico('user'), value: _grillaFiltroChofer, allLabel: 'Todos',
        options: _grillaChoferes.map(c => ({ value: c.user_id, label: c.full_name })) })
    + F.select({ id: 'movil', label: 'Móvil', icon: ico('truck'), value: _grillaFiltroMovil ? String(_grillaFiltroMovil) : '', allLabel: 'Todos',
        options: _grillaTrucks.map(t => ({ value: String(t.truck_id), label: t.numero_interno || t.plate || String(t.truck_id), hint: t.numero_interno && t.plate ? t.plate : '' })) })
    + F.clear({ count: _grillaCantFiltros() });
  F.bind(host, (id, v) => {
    if (id === 'chofer') _grillaFiltroChofer = v || '';
    if (id === 'movil') _grillaFiltroMovil = v || '';
    _grillaPoblarFiltros();
    renderGrillaTabla();
  }, limpiarFiltrosGrilla);
  document.getElementById('grilla-q')?.addEventListener('input', e => {
    _grillaBusca = e.target.value;
    renderGrillaTabla();
    _grillaSyncLimpiar();
  });
}

function _grillaCantFiltros() { return [_grillaBusca.trim(), _grillaFiltroChofer, _grillaFiltroMovil].filter(Boolean).length; }
// Solo el botón «Limpiar filtros» (sin rearmar el buscador mientras se escribe).
function _grillaSyncLimpiar() {
  const host = document.getElementById('grilla-filtros');
  if (!host || !window.AuxFilters) return;
  host.querySelector('[data-auxf-clear]')?.remove();
  host.insertAdjacentHTML('beforeend', window.AuxFilters.clear({ count: _grillaCantFiltros() }));
}

// Choferes que hicieron jornada en un móvil un día (sin repetir, en orden de inicio).
function _grillaChoferesJornada(logs) {
  const vistos = new Map();
  [...(logs || [])].sort((x, y) => String(x.hora_inicio || '').localeCompare(String(y.hora_inicio || ''))).forEach(l => {
    if (!l.driver_id || vistos.has(l.driver_id)) return;
    vistos.set(l.driver_id, { id: l.driver_id, nombre: l.users?.full_name || _grillaChoferes.find(c => c.user_id === l.driver_id)?.full_name || 'Chofer', hora: _grillaHora(l.hora_inicio) });
  });
  return [...vistos.values()];
}

// Qué poner en una celda vacía: lo que pasó (jornada real) o, para días que no llegaron,
// lo mismo que el mismo día de la semana anterior. Devuelve null si no hay de dónde sacarlo.
function _grillaSugerencia(iso, truckId) {
  const hoyIso = _gHoyIso();
  if (iso <= hoyIso) {
    const chs = _grillaChoferesJornada(_grillaJornadas[`${iso}|${truckId}`]);
    if (!chs.length) return null;
    return { estado: 'asignado', driver_id: chs[0].id, driver2_id: chs[1]?.id || null, origen: 'jornada',
      txt: `Completado con la jornada de ${chs.map(c => _grillaPila(c.nombre) + (c.hora ? ` (inicio ${c.hora})` : '')).join(' y ')}.` };
  }
  const antes = _gSumarDias(iso, -7);
  const a = _grillaAsig[`${antes}|${truckId}`];
  if (a) return { estado: a.estado, driver_id: a.driver_id || null, driver2_id: a.driver2_id || null, hora_desde: a.hora_desde, hora_hasta: a.hora_hasta, hora_desde2: a.hora_desde2, hora_hasta2: a.hora_hasta2, origen: 'patron', txt: 'Completado igual que el mismo día de la semana pasada.' };
  if (antes <= hoyIso) {
    const chs = _grillaChoferesJornada(_grillaJornadas[`${antes}|${truckId}`]);
    if (chs.length) return { estado: 'asignado', driver_id: chs[0].id, driver2_id: chs[1]?.id || null, origen: 'patron', txt: `Completado con quien manejó el mismo día de la semana pasada (${chs.map(c => _grillaPila(c.nombre)).join(' y ')}).` };
  }
  return null;
}

// ── Render ──────────────────────────────────────────────────────
function renderGrillaTabs() {
  const cont = document.getElementById('grilla-semana-tabs');
  if (!cont) return;
  // En mobile el chofer navega con las flechas ‹ › de "MI SEMANA"; los tabs se ocultan por CSS
  cont.classList.toggle('gsem-ocultar-mobile', _grillaEsChofer());
  cont.innerHTML = _grillaSemanas.map((sem, i) => {
    const ini = sem[0], fin = sem[6];
    const rango = ini.slice(5,7) === fin.slice(5,7)
      ? `${ini.slice(8,10)} – ${_gDDbarraMM(fin)}`
      : `${_gDDbarraMM(ini)} – ${_gDDbarraMM(fin)}`;
    const tieneHoy = sem.includes(_gHoyIso());
    return `<div class="grilla-semana-tab ${i === _grillaSemanaIdx ? 'active' : ''} ${tieneHoy ? 'tiene-hoy' : ''}" role="tab" tabindex="0" title="Semana ${i+1}: ${rango}" aria-selected="${i === _grillaSemanaIdx}" onclick="setSemanaGrilla(${i})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();setSemanaGrilla(${i})}"><b>Sem. ${i+1}</b><small>${rango}</small></div>`;
  }).join('');
}

function setSemanaGrilla(idx) {
  _grillaSemanaIdx = idx;
  _grillaDiaIdx = null; // recalcular día visible (hoy si está en la semana, si no el primero)
  renderGrillaTabs();
  renderGrillaTabla();
}

// ── Helpers compartidos tabla / vista día ───────────────────────
// Móviles visibles según rol (chofer ve solo los suyos) y filtros activos
function _grillaTrucksVisibles(semana) {
  const miUserId = PERFIL_USUARIO?.user_id;

  // El chofer ve solo los móviles donde está asignado al menos un día de la
  // SEMANA VISIBLE (incluye a sus compañeros de esos móviles). Si una semana
  // estuvo en 3 móviles ve 3 esa semana; las demás, solo el que le toca.
  let misMoviles = null;
  if (_grillaEsChofer()) {
    misMoviles = new Set();
    (semana || []).forEach(iso => {
      _grillaTrucks.forEach(t => {
        const a = _grillaAsig[`${iso}|${t.truck_id}`];
        if (a && a.driver_id === miUserId) misMoviles.add(String(t.truck_id));
      });
    });
  }

  const trucks = _grillaTrucks.filter(t => {
    if (misMoviles && !misMoviles.has(String(t.truck_id))) return false;

    // Filtro por móvil
    if (_grillaFiltroMovil && String(t.truck_id) !== String(_grillaFiltroMovil)) return false;

    // Filtro por chofer: ocultar el móvil si el chofer no aparece ningún día de la semana visible
    // (en la grilla, como primero o segundo chofer, o en una jornada donde la grilla está vacía).
    const choferesDia = iso => {
      const a = _grillaAsig[`${iso}|${t.truck_id}`];
      return a ? _grillaChoferesDe(a) : _grillaChoferesJornada(_grillaJornadas[`${iso}|${t.truck_id}`]);
    };
    if (_grillaFiltroChofer && !semana.some(iso => choferesDia(iso).some(c => c.id === _grillaFiltroChofer))) return false;

    // Buscador: número de móvil, patente o nombre de un chofer de la semana.
    const q = _grillaNorm(_grillaBusca);
    if (q && !_grillaNorm(`${t.numero_interno || ''} ${t.plate || ''}`).includes(q)
        && !semana.some(iso => choferesDia(iso).some(c => _grillaNorm(c.nombre).includes(q)))) return false;
    return true;
  });

  return { trucks, misMoviles };
}

// Chip de asignación para (fecha, móvil). Devuelve { chip, conflicto, marcas }.
// clickCelda: atributo onclick a incrustar en el chip ('' si el click va en otro lado).
// marcas: lista de textos (nota, cambio del día, alertas) para mostrarlos aparte en el celular.
function _grillaChipHtml(iso, t, clickCelda) {
  const hoyIso   = _gHoyIso();
  const esAdmin  = _grillaEsAdmin();
  const miUserId = PERFIL_USUARIO?.user_id;
  const a = _grillaAsig[`${iso}|${t.truck_id}`];
  const marcas = [];

  const nota    = a?.nota ? String(a.nota) : '';
  const cambio  = _grillaCambioTxt(a);
  const conflicto = iso <= hoyIso ? _grillaConflictos[`${iso}|${t.truck_id}`] : null;
  const doble   = _grillaDobles[`${iso}|${t.truck_id}`] || null;
  const alerta  = [conflicto, doble].filter(Boolean).join(' · ');

  let chip = '';
  let clases = ['grilla-chip'];
  let cuerpo = '';
  let titulo = [];
  const jornadas = !a && iso <= hoyIso ? _grillaChoferesJornada(_grillaJornadas[`${iso}|${t.truck_id}`]) : [];
  if (!a && jornadas.length) {
    // Sin grilla, pero ya hubo jornada: se muestra quién manejó (punteado) para completarla de un toque.
    clases.push('grilla-chip-chofer', 'g2-jornada');
    if (_grillaFiltroChofer) clases.push(jornadas.some(c => c.id === _grillaFiltroChofer) ? 'grilla-chip-resaltada' : 'grilla-chip-atenuada');
    const avs = jornadas.slice(0, 2).map((c, i) => _grillaAvatar(c.id, c.nombre, i ? ' gc-av2' : '')).join('');
    cuerpo = `<span class="gc-avs">${avs}</span><span class="gc-txt"><span class="gc-nm">${jornadas.slice(0, 2).map(c => _grillaEsc(_grillaPila(c.nombre))).join(' + ')}</span>${jornadas[0].hora ? `<span class="gc-hr">inició ${jornadas[0].hora}</span>` : ''}</span>`;
    titulo.push(`Sin grilla cargada. Hizo la jornada: ${jornadas.map(c => c.nombre + (c.hora ? ` (inicio ${c.hora})` : '')).join(' y ')}`);
    if (esAdmin) titulo.push('Tocá para pasarla a la grilla');
  } else if (!a) {
    clases.push('grilla-chip-vacia');
    cuerpo = esAdmin ? '<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#plus"/></svg>' : '—';
    if (esAdmin) titulo.push('Asignar');
  } else if (a.estado === 'taller') {
    clases.push('grilla-chip-taller');
    cuerpo = '<svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#wrench"/></svg><span class="gc-nm">Taller</span>';
    titulo.push('Móvil en taller');
  } else if (a.estado === 'franco') {
    clases.push('grilla-chip-franco');
    cuerpo = '<span class="gc-nm">Franco</span>';
    titulo.push('Franco');
  } else {
    const chs = _grillaChoferesDe(a);
    clases.push('grilla-chip-chofer');
    if (chs.length > 1) clases.push('g2-dos');
    if (_grillaEsChofer() && chs.some(c => c.id === miUserId)) clases.push('grilla-chip-mia');
    if (_grillaFiltroChofer) clases.push(chs.some(c => c.id === _grillaFiltroChofer) ? 'grilla-chip-resaltada' : 'grilla-chip-atenuada');
    const avs = chs.map((c, i) => _grillaAvatar(c.id, c.nombre, i ? ' gc-av2' : '')).join('');
    const nombres = chs.map(c => _grillaEsc(_grillaPila(c.nombre))).join(' + ');
    // El horario habitual del móvil va en la fila; en la celda solo el distinto.
    const horas = chs.map(c => _grillaRango(c.desde, c.hasta)).filter(h => h && (chs.length > 1 || h !== _grillaHabitual[t.truck_id]));
    cuerpo = `<span class="gc-avs">${avs}</span><span class="gc-txt"><span class="gc-nm">${nombres}</span>${horas.length ? `<span class="gc-hr">${horas.join(' · ')}</span>` : ''}</span>`;
    titulo.push(chs.map(c => `${c.nombre}${_grillaRango(c.desde, c.hasta) ? ` (${_grillaRango(c.desde, c.hasta)} h)` : ''}`).join(' y '));
    if (chs.length > 1) marcas.push({ cls: 'dos', txt: `Dos choferes: ${chs.map(c => _grillaPila(c.nombre) + (_grillaRango(c.desde, c.hasta) ? ` ${_grillaRango(c.desde, c.hasta)} h` : '')).join(' y ')}` });
  }

  // Atenuar también francos/taller/vacías cuando hay filtro por chofer
  if (_grillaFiltroChofer && !jornadas.length && (!a || a.estado !== 'asignado')) clases.push('grilla-chip-atenuada');

  let indicadores = '';
  if (nota)   { indicadores += '<i class="g2-ind g2-ind-nota" aria-hidden="true"><svg class="ax-icon"><use href="/ui/icons.svg#message-circle"/></svg></i>'; titulo.push(`Nota: ${nota}`); marcas.push({ cls: 'nota', txt: nota }); }
  if (cambio) { indicadores += '<i class="g2-ind g2-ind-cambio" aria-hidden="true"></i>'; clases.push('g2-cambio'); titulo.push(cambio); marcas.push({ cls: 'cambio', txt: cambio }); }
  if (alerta) { clases.push('grilla-chip-alerta'); titulo.push(`⚠ ${alerta}`); marcas.push({ cls: 'alerta', txt: alerta }); }
  if (indicadores) cuerpo += `<span class="g2-inds">${indicadores}</span>`;

  const explica = (nota || cambio || alerta || (a && a.driver2_id)) ? 'data-ax-explica ' : '';
  const title = titulo.length ? `${explica}title="${_grillaEsc(titulo.join('\n'))}"` : '';
  chip = `<span class="${clases.join(' ')}" ${clickCelda} ${title}>${cuerpo}</span>`;

  return { chip, conflicto: alerta || null, marcas };
}

// Horario más repetido por móvil en la semana (solo turnos de un chofer con horario cargado).
function _grillaCalcHabitual(semana) {
  _grillaHabitual = {};
  _grillaTrucks.forEach(t => {
    const n = {};
    semana.forEach(iso => {
      const a = _grillaAsig[`${iso}|${t.truck_id}`];
      if (a?.estado !== 'asignado' || a.driver2_id) return;
      const r = _grillaRango(a.hora_desde, a.hora_hasta);
      if (r) n[r] = (n[r] || 0) + 1;
    });
    const top = Object.entries(n).sort((x, y) => y[1] - x[1])[0];
    if (top && top[1] >= 2) _grillaHabitual[t.truck_id] = top[0];
  });
}

function renderGrillaTabla() {
  const thead = document.getElementById('grilla-thead');
  const tbody = document.getElementById('grilla-tbody');
  if (!thead || !tbody) return;

  const semana  = _grillaSemanas[_grillaSemanaIdx] || [];
  const hoyIso  = _gHoyIso();
  const esAdmin = _grillaEsAdmin();
  const diasNom = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];

  const { trucks, misMoviles } = _grillaTrucksVisibles(semana);
  const nCols = 8;
  _grillaCalcHabitual(semana);

  // ── Encabezado ──
  const todasSel = esAdmin && trucks.length && trucks.every(t => _grillaSelFilas.has(String(t.truck_id)));
  const chkTodas = esAdmin ? `<input type="checkbox" class="g2-chk" ${todasSel ? 'checked' : ''} onclick="event.stopPropagation();seleccionarTodasFilasGrilla(this.checked)" aria-label="Seleccionar todos los móviles visibles">` : '';
  let ths = `<tr><th class="g2-th-movil">${chkTodas}<span>Móvil</span></th>`;
  semana.forEach((iso, i) => {
    const esHoy     = iso === hoyIso;
    const feriado   = _grillaFeriados[iso];
    const clases    = [esHoy ? 'grilla-hoy' : '', feriado ? 'grilla-feriado' : ''].filter(Boolean).join(' ');
    const click     = esAdmin ? `onclick="toggleFeriadoGrilla('${iso}')" style="cursor:pointer"` : '';
    const tooltip   = feriado ? `data-ax-explica title="${feriado.replace(/"/g, '&quot;')}"` : (esAdmin ? 'data-ax-explica title="Clic para marcar/desmarcar feriado"' : '');
    const finde = i >= 5 ? ' grilla-finde' : '';
    ths += `<th class="${clases}${finde}" ${click} ${tooltip}><span class="grilla-th-dn">${diasNom[i]}${esHoy ? ' · Hoy' : ''}</span><span class="grilla-th-fecha">${parseInt(iso.slice(8,10), 10)}<small>/${iso.slice(5,7)}</small></span>${feriado ? `<span class="grilla-th-feriado">${feriado}</span>` : ''}</th>`;
  });
  ths += '</tr>';
  thead.innerHTML = ths;

  // ── Filas por móvil ──
  let filas = '';

  trucks.forEach(t => {
    const sel = _grillaSelFilas.has(String(t.truck_id));
    const chk = esAdmin ? `<input type="checkbox" class="g2-chk" ${sel ? 'checked' : ''} onclick="toggleFilaGrilla('${t.truck_id}', this.checked)" aria-label="Seleccionar móvil ${_grillaEsc(t.numero_interno || t.plate)}">` : '';
    let tds = `<td class="grilla-movil">${chk}<span class="g2-movil-txt" ${t.plate ? `title="Patente ${_grillaEsc(t.plate)}"` : ''}><b>${_grillaEsc(t.numero_interno || t.plate || '—')}</b>${_grillaHabitual[t.truck_id] ? `<small class="g2-hab" title="Horario habitual de la semana">${_grillaHabitual[t.truck_id]}</small>` : ''}</span></td>`;

    semana.forEach((iso, i) => {
      const esHoy = iso === hoyIso;
      const clickCelda = esAdmin ? `onclick="abrirGrillaCelda('${iso}', ${t.truck_id})"` : '';
      const { chip } = _grillaChipHtml(iso, t, clickCelda);
      const clases = [esHoy ? 'grilla-hoy-celda' : '', i >= 5 ? 'grilla-finde' : '', _grillaFeriados[iso] ? 'grilla-feriado-celda' : ''].filter(Boolean).join(' ');
      tds += `<td class="${clases}">${chip}</td>`;
    });

    filas += `<tr class="${sel ? 'g2-fila-sel' : ''}">${tds}</tr>`;
  });

  if (!trucks.length) {
    filas = misMoviles
      ? `<tr><td colspan="${nCols}" class="grilla-cargando">Todavía no estás asignado en la grilla de este mes.</td></tr>`
      : `<tr><td colspan="${nCols}" class="grilla-cargando">No hay móviles para mostrar con estos filtros.</td></tr>`;
  }
  tbody.innerHTML = filas;
  tbody.classList.toggle('grilla-admin', esAdmin);
  _grillaRenderVacia(semana, trucks);
  _grillaSyncSelBar();
  _grillaRenderResumen(semana, trucks);
  _grillaRenderNotas(semana, trucks);
  _grillaSyncMesNav();

  // Vista día (mobile) desde el mismo estado
  renderGrillaDia();
}

// Semana sin nada cargado: lo dice arriba de la grilla y, a Administración, le ofrece completarla.
function _grillaRenderVacia(semana, trucks) {
  const box = document.getElementById('grilla-vacia');
  if (!box) return;
  const vacia = trucks.length && !_grillaEsChofer() && !semana.some(iso => trucks.some(t => _grillaAsig[`${iso}|${t.truck_id}`]));
  box.hidden = !vacia;
  if (!vacia) { box.innerHTML = ''; return; }
  const hoyIso = _gHoyIso();
  let jornadas = 0;
  semana.forEach(iso => trucks.forEach(t => { if (iso <= hoyIso && _grillaJornadas[`${iso}|${t.truck_id}`]?.length) jornadas++; }));
  const pasaron = semana[0] <= hoyIso;
  const txt = jornadas
    ? `Esta semana no tiene grilla cargada. Las <b>${jornadas}</b> ${jornadas === 1 ? 'jornada que ya se hizo se ve' : 'jornadas que ya se hicieron se ven'} con borde punteado.`
    : pasaron ? 'Esta semana no tiene grilla cargada ni jornadas registradas todavía.'
    : 'Esta semana todavía no tiene grilla cargada.';
  const acciones = _grillaEsAdmin()
    ? `<div class="g2-vacia-acc"><button class="btn btn-primary" type="button" onclick="completarGrillaConJornadas()"><svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#history"/></svg>Completar con jornadas</button><button class="btn" type="button" onclick="abrirModalCargaRapida()"><svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#list-checks"/></svg>Carga rápida</button></div>`
    : '';
  const ayuda = _grillaEsAdmin()
    ? `<small>${pasaron ? 'Los días que pasaron se completan con quien hizo la jornada; los que faltan, con quien suele manejar ese día. Lo revisás antes de guardar.' : 'Se completa con quien suele manejar cada móvil ese día de la semana. Lo revisás antes de guardar.'}</small>`
    : '';
  box.innerHTML = `<svg class="ax-icon g2-vacia-ico" aria-hidden="true"><use href="/ui/icons.svg#calendar"/></svg><div class="g2-vacia-txt"><p>${txt}</p>${ayuda}</div>${acciones}`;
}

// Resumen de la semana visible: cuántos turnos asignados, francos, taller y sin asignar
function _grillaRenderResumen(semana, trucks) {
  const cont = document.getElementById('grilla-resumen');
  if (!cont) return;
  if (_grillaEsChofer() || !trucks.length) { cont.innerHTML = ''; return; }
  let alertas = 0, cambios = 0, dobles = 0, sinGrilla = 0;
  const hoyIso = _gHoyIso();
  trucks.forEach(t => semana.forEach(iso => {
    const a = _grillaAsig[`${iso}|${t.truck_id}`];
    if (!a && iso <= hoyIso && _grillaJornadas[`${iso}|${t.truck_id}`]?.length) sinGrilla++;
    if (a?.cambio_previo) cambios++;
    if (_grillaDobles[`${iso}|${t.truck_id}`]) dobles++;
    if (iso <= hoyIso && _grillaConflictos[`${iso}|${t.truck_id}`]) alertas++;
  }));
  const nAlertas = alertas + dobles;
  const chip = (n, txt, cls, tit) => `<span class="g2-res-chip ${cls}" data-ax-explica title="${tit}">${n} ${txt}</span>`;
  const vacia = !semana.some(iso => trucks.some(t => _grillaAsig[`${iso}|${t.truck_id}`]));
  cont.innerHTML = (sinGrilla && !vacia ? chip(sinGrilla, sinGrilla === 1 ? 'jornada sin grilla' : 'jornadas sin grilla', 'info', 'Días con jornada hecha y la celda de la grilla vacía (borde punteado)') : '')
    + (cambios ? chip(cambios, cambios === 1 ? 'cambio del día' : 'cambios del día', 'warn', 'Días que ya llegaron y a los que se les cambió el chofer') : '')
    + (nAlertas ? chip(nAlertas, nAlertas === 1 ? 'alerta' : 'alertas', 'bad', 'No coincide con la jornada o el chofer está en dos móviles') : '');
}

// Notas de la semana visible, en una lista debajo de la grilla (tocar una abre la celda).
// Notas del mes visible: el botón «Ver notas» muestra cuántas hay y abre el panel lateral.
function _grillaNotasMes() {
  const dias = [...new Set(_grillaSemanas.flat().filter(iso => iso.slice(0, 7) === _grillaMesKey))].sort();
  const { trucks } = _grillaTrucksVisibles(dias);
  const out = [];
  dias.forEach(iso => trucks.forEach(t => {
    const a = _grillaAsig[`${iso}|${t.truck_id}`];
    if (a?.nota) out.push({ iso, t, a });
  }));
  return out;
}

function _grillaRenderNotas() {
  const btn = document.getElementById('grilla-btn-notas');
  if (!btn) return;
  btn.style.display = '';
  const n = document.getElementById('grilla-notas-n');
  if (n) n.textContent = _grillaNotasMes().length || '';
  if (!document.getElementById('grilla-notas-drawer')?.hidden) _grillaRenderPanelNotas();
}

function abrirNotasGrilla() {
  const dr = document.getElementById('grilla-notas-drawer');
  const fondo = document.getElementById('grilla-notas-fondo');
  if (!dr) return;
  _grillaRenderPanelNotas();
  dr.hidden = false;
  if (fondo) fondo.hidden = false;
  document.getElementById('grilla-notas-cerrar')?.focus();
}

function cerrarNotasGrilla() {
  const dr = document.getElementById('grilla-notas-drawer');
  const fondo = document.getElementById('grilla-notas-fondo');
  if (dr) dr.hidden = true;
  if (fondo) fondo.hidden = true;
}

function _grillaRenderPanelNotas() {
  const body = document.getElementById('grilla-notas-body');
  const sub = document.getElementById('grilla-notas-sub');
  if (!body) return;
  const esAdmin = _grillaEsAdmin();
  const hoyIso = _gHoyIso();
  const notas = _grillaNotasMes();
  const [y, m] = (_grillaMesKey || '').split('-').map(Number);
  const mes = y ? new Date(y, m - 1, 15).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }) : '';
  if (sub) sub.textContent = `${notas.length} ${notas.length === 1 ? 'nota' : 'notas'} · ${mes}`;
  if (!notas.length) {
    body.innerHTML = `<p class="g2-drawer-vacio">No hay notas este mes.${esAdmin ? ' Para agregar una, tocá una celda de la grilla y escribila en «Nota».' : ''}</p>`;
    return;
  }
  const dn = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  let html = '', semActual = -1;
  notas.forEach(({ iso, t, a }) => {
    const si = _grillaSemanas.findIndex(s => s.includes(iso));
    if (si !== semActual) {
      semActual = si;
      const s = _grillaSemanas[si] || [];
      html += `<div class="g2-drawer-sem">Semana ${si + 1}${s.length ? ` · ${_gDDbarraMM(s[0])} al ${_gDDbarraMM(s[s.length - 1])}` : ''}</div>`;
    }
    let quien;
    if (a.estado === 'asignado') {
      quien = _grillaChoferesDe(a).map(c => `${_grillaAvatar(c.id, c.nombre)}<span>${_grillaEsc(c.nombre)}${_grillaRango(c.desde, c.hasta) ? ` <span class="g2-estado">${_grillaRango(c.desde, c.hasta)} h</span>` : ''}</span>`).join('<span class="g2-estado">y</span>');
    } else quien = `<span class="g2-estado">${a.estado === 'taller' ? 'Móvil en taller' : 'Franco'}</span>`;
    const d = _gDate(iso);
    const cab = `<div class="g2-nota-cab"><span class="g2-nf">${dn[d.getDay()]} ${d.getDate()}/${String(d.getMonth() + 1).padStart(2, '0')}</span>${iso === hoyIso ? '<span>· hoy</span>' : ''}<span class="g2-nm">Móvil ${_grillaEsc(t.numero_interno || t.plate || '—')}</span></div>`;
    const cuerpo = `${cab}<div class="g2-nota-quien">${quien}</div><div class="g2-nota-texto">${_grillaEsc(a.nota)}</div>`;
    const cls = `g2-nota-item ${esAdmin ? 'clic' : ''} ${iso === hoyIso ? 'hoy' : ''}`;
    html += esAdmin
      ? `<button type="button" class="${cls}" onclick="cerrarNotasGrilla();abrirGrillaCelda('${iso}', ${t.truck_id})" title="Editar la nota">${cuerpo}</button>`
      : `<div class="${cls}">${cuerpo}</div>`;
  });
  body.innerHTML = html;
}

// Menú «Cargar grilla»: carga rápida, copiar semana y generar mes siguiente.
function toggleMenuCargaGrilla(forzar) {
  const btn = document.getElementById('grilla-btn-cargar');
  const lista = document.getElementById('grilla-menu-lista');
  if (!btn || !lista) return;
  const abrir = typeof forzar === 'boolean' ? forzar : lista.hidden;
  if (lista.hidden === !abrir) return;
  lista.hidden = !abrir;
  btn.setAttribute('aria-expanded', String(abrir));
  if (abrir) lista.querySelector('button')?.focus();
}

function _grillaMenuCarga(accion) {
  toggleMenuCargaGrilla(false);
  if (accion === 'rapida') abrirModalCargaRapida();
  else if (accion === 'semana') copiarSemanaGrilla();
  else if (accion === 'mes') copiarMesGrilla();
}

document.addEventListener('click', e => {
  const menu = document.getElementById('grilla-menu-carga');
  if (menu && !menu.contains(e.target)) toggleMenuCargaGrilla(false);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  toggleMenuCargaGrilla(false);
  if (document.getElementById('grilla-notas-drawer')?.hidden === false) cerrarNotasGrilla();
});

// ── Vista día (mobile ≤767px) ───────────────────────────────────
function setDiaGrilla(idx) {
  _grillaDiaIdx = idx;
  renderGrillaDia();
}

function renderGrillaDia() {
  const cont = document.getElementById('grilla-dia-view');
  if (!cont) return;
  _grillaHabitual = {}; // en la vista por día (celular) el horario va en cada tarjeta

  const semana = _grillaSemanas[_grillaSemanaIdx] || [];
  if (!semana.length) { cont.innerHTML = ''; return; }

  // Bifurcación por rol: el chofer ve "MI SEMANA" (filas con pill de estado);
  // admin/supervisión ven la vista por día pulida.
  cont.innerHTML = _grillaEsChofer() ? _grillaHtmlMiSemana(semana) : _grillaHtmlDiaAdmin(semana);
}

// ── Vista "MI SEMANA" del chofer (mobile) ───────────────────────
function _grillaHtmlMiSemana(semana) {
  const hoyIso   = _gHoyIso();
  const miUserId = PERFIL_USUARIO?.user_id;
  const diasNomLargo = ['Lunes','Martes','Miérc.','Jueves','Viernes','Sábado','Domingo'];

  const rango  = `${_gDDbarraMM(semana[0])} – ${_gDDbarraMM(semana[6])}`;
  const nombre = PERFIL_USUARIO?.full_name || '';
  const nTot   = _grillaSemanas.length;
  const prevOk = _grillaSemanaIdx > 0;
  const nextOk = _grillaSemanaIdx < nTot - 1;

  const head = `
    <div class="gsem-titulo">MI SEMANA</div>
    <div class="gsem-sub">${nombre ? `${nombre} · ` : ''}${rango}</div>
    <div class="gsem-nav">
      <span class="gsem-fl ${prevOk ? '' : 'off'}" ${prevOk ? `onclick="setSemanaGrilla(${_grillaSemanaIdx - 1})"` : ''}>‹</span>
      <span>Semana <b>${_grillaSemanaIdx + 1} de ${nTot}</b></span>
      <span class="gsem-fl ${nextOk ? '' : 'off'}" ${nextOk ? `onclick="setSemanaGrilla(${_grillaSemanaIdx + 1})"` : ''}>›</span>
    </div>`;

  // Móviles del chofer en la semana visible (incluye días de compañeros)
  const { trucks } = _grillaTrucksVisibles(semana);
  if (!trucks.length) {
    return head + `<div class="gsem-vacio">Todavía no estás asignado en la grilla de este mes.</div>`;
  }

  let filas = '';
  semana.forEach((iso, i) => {
    const esHoy   = iso === hoyIso;
    const feriado = _grillaFeriados[iso];

    // Buscar en sus móviles de la semana qué pasa ese día
    let propia = null, taller = null, comp = null;
    trucks.forEach(t => {
      const a = _grillaAsig[`${iso}|${t.truck_id}`];
      if (!a) return;
      const esMio = a.driver_id === miUserId || a.driver2_id === miUserId;
      if (a.estado === 'asignado' && esMio && !propia) propia = { a, t };
      else if (a.estado === 'taller' && !taller) taller = { a, t };
      else if (a.estado === 'asignado' && !esMio && !comp) comp = { a, t };
    });

    const notaHoy = esHoy ? '<div class="gsem-nota">HOY</div>' : '';
    let asig = '', pills = '';
    if (propia) {
      const num = propia.t.numero_interno || propia.t.plate || '—';
      const soy2 = propia.a.driver2_id === miUserId;
      const hr  = soy2 ? _grillaRango(propia.a.hora_desde2, propia.a.hora_hasta2) : _grillaRango(propia.a.hora_desde, propia.a.hora_hasta);
      const otro = soy2 ? propia.a.users?.full_name : (propia.a.driver2_id ? (_grillaChoferes.find(c => c.user_id === propia.a.driver2_id)?.full_name || 'otro chofer') : '');
      asig  = `<span class="gsem-mv">🚚 ${_grillaEsc(num)}${hr ? ` <small class="g2-sem-hr">${hr} h</small>` : ''}</span>${notaHoy}`
        + (otro ? `<div class="gsem-nota">Comparte el móvil con ${otro === 'otro chofer' ? 'otro chofer' : _grillaEsc(_grillaPila(otro))}</div>` : '')
        + (propia.a.nota ? `<div class="gsem-nota g2-sem-nota">${_grillaEsc(propia.a.nota)}</div>` : '');
      pills = `<span class="gsem-pill p-trabaja">Trabajás</span>`;
    } else if (taller) {
      const num = taller.t.numero_interno || taller.t.plate || '—';
      asig  = `<span class="gsem-mv off">${num}</span><div class="gsem-nota">tu móvil entra a taller</div>`;
      pills = `<span class="gsem-pill p-taller">🔧 Taller</span>`;
    } else if (comp) {
      const num   = comp.t.numero_interno || comp.t.plate || '—';
      const quien = (comp.a.users?.full_name || 'otro chofer').split(' ')[0];
      asig  = `<span class="gsem-mv off">—</span><div class="gsem-nota">El ${num} lo lleva ${quien}</div>`;
      pills = `<span class="gsem-pill p-franco">😴 Franco</span>`;
    } else {
      asig  = `<span class="gsem-mv off">—</span>${notaHoy}`;
      pills = `<span class="gsem-pill p-franco">😴 Franco</span>`;
    }
    // Nombre completo del feriado como nota truncada; la pill queda corta
    // para no romper el layout de la fila con nombres largos.
    if (feriado) {
      pills += `<span class="gsem-pill p-feriado" data-ax-explica title="${feriado.replace(/"/g, '&quot;')}">🎌 Feriado</span>`;
      asig  += `<div class="gsem-nota gsem-nota-feriado">${feriado}</div>`;
    }

    filas += `
      <div class="gsem-row ${esHoy ? 'hoy' : ''}">
        <div class="gsem-d"><b>${diasNomLargo[i]}</b><small>${_gDDMM(iso)}</small></div>
        <div class="gsem-asig">${asig}</div>
        <div class="gsem-est">${pills}</div>
      </div>`;
  });

  return head + `<div class="gsem-card">${filas}</div>`;
}

// ── Vista por día para admin/supervisión (mobile) ───────────────
function _grillaHtmlDiaAdmin(semana) {
  const hoyIso  = _gHoyIso();
  const esAdmin = _grillaEsAdmin();
  const diasNom = ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
  const diasNomLargo = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];

  // Día seleccionado: hoy si está en la semana visible, si no el primero
  if (_grillaDiaIdx === null || _grillaDiaIdx < 0 || _grillaDiaIdx > 6) {
    const idxHoy = semana.indexOf(hoyIso);
    _grillaDiaIdx = idxHoy >= 0 ? idxHoy : 0;
  }

  // ── Chips de día (altos: abreviatura + número grande) ──
  let chips = '';
  semana.forEach((iso, i) => {
    const clases = [
      'grilla-dia-chip',
      i === _grillaDiaIdx ? 'active' : '',
      iso === hoyIso ? 'hoy' : '',
    ].filter(Boolean).join(' ');
    chips += `<div class="${clases}" onclick="setDiaGrilla(${i})"><span class="gd-dn">${diasNom[i]}</span><span class="gd-nu">${parseInt(iso.slice(8,10), 10)}</span>${_grillaFeriados[iso] ? '<span class="grilla-dia-fdot"></span>' : ''}</div>`;
  });

  // ── Encabezado del día ──
  const iso     = semana[_grillaDiaIdx];
  const feriado = _grillaFeriados[iso];
  const esHoy   = iso === hoyIso;
  const clickHead = esAdmin ? `onclick="toggleFeriadoGrilla('${iso}')" data-ax-explica title="Tocá para marcar/desmarcar feriado"` : '';
  const head = `
    <div class="grilla-dia-head ${esHoy ? 'hoy' : ''} ${esAdmin ? 'admin' : ''}" ${clickHead}>
      <span class="grilla-dia-head-fecha">${diasNomLargo[_grillaDiaIdx]} ${_gDDMM(iso)}${esHoy ? ' · HOY' : ''}</span>
      ${feriado ? `<span class="grilla-dia-head-feriado">${feriado}</span>` : ''}
    </div>`;

  // ── Cards por móvil ──
  const { trucks } = _grillaTrucksVisibles(semana);

  let cards = '';
  trucks.forEach(t => {
    const clickCard = esAdmin ? `onclick="abrirGrillaCelda('${iso}', ${t.truck_id})"` : '';
    const { chip, marcas } = _grillaChipHtml(iso, t, '');
    const lineas = marcas.filter(m => m.cls !== 'dos').map(m => `<div class="g2-dia-marca g2-m-${m.cls}">${m.cls === 'alerta' ? '⚠ ' : ''}${_grillaEsc(m.txt)}</div>`).join('');
    cards += `
      <div class="grilla-dia-card ${esAdmin ? 'grilla-admin' : ''}" ${clickCard}>
        <div class="grilla-dia-movil">${_grillaEsc(t.numero_interno || t.plate || '—')}<small>${t.numero_interno && t.plate ? _grillaEsc(t.plate) : 'MÓVIL'}</small></div>
        <div class="grilla-dia-der">
          ${chip}
          ${lineas}
        </div>
      </div>`;
  });

  if (!trucks.length) {
    cards = `<div class="grilla-cargando">No hay móviles para mostrar con estos filtros.</div>`;
  }

  return `<div class="grilla-dia-chips">${chips}</div>${head}<div class="grilla-dia-lista">${cards}</div>`;
}

// ── Filtros ─────────────────────────────────────────────────────
function setFiltroChoferGrilla(v) { _grillaFiltroChofer = v; _grillaPoblarFiltros(); renderGrillaTabla(); }
function setFiltroMovilGrilla(v)  { _grillaFiltroMovil = v; _grillaPoblarFiltros(); renderGrillaTabla(); }
function limpiarFiltrosGrilla() {
  _grillaFiltroChofer = '';
  _grillaFiltroMovil = '';
  _grillaBusca = '';
  _grillaPoblarFiltros();
  renderGrillaTabla();
}

// ── Edición de celda (solo admin) ───────────────────────────────
function abrirGrillaCelda(fecha, truckId) {
  if (!_grillaEsAdmin()) return;
  _grillaCeldaEdit = { fecha, truckId };

  const guardada = _grillaAsig[`${fecha}|${truckId}`];
  const sug = guardada ? null : _grillaSugerencia(fecha, truckId);
  const actual = guardada || sug;
  _grillaSeleccion = actual
    ? (actual.estado === 'asignado' ? `chofer:${actual.driver_id}` : actual.estado)
    : null;
  const aviso = document.getElementById('gc-sugerencia');
  if (aviso) { aviso.hidden = !sug; aviso.textContent = sug ? `${sug.txt} Revisalo y guardá.` : ''; }

  const truck = _grillaTrucks.find(t => String(t.truck_id) === String(truckId));
  const diasLargos = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
  const d = _gDate(fecha);
  const sub = document.getElementById('grilla-celda-sub');
  if (sub) sub.textContent = `Móvil ${truck?.numero_interno || truck?.plate || truckId} · ${diasLargos[d.getDay()]} ${_gDDMM(fecha)}-${fecha.slice(0,4)}`;

  // Horarios, segundo chofer y nota
  const val = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
  val('gc-hora-desde',  _grillaHora(actual?.hora_desde));
  val('gc-hora-hasta',  _grillaHora(actual?.hora_hasta));
  val('gc-hora-desde2', _grillaHora(actual?.hora_desde2));
  val('gc-hora-hasta2', _grillaHora(actual?.hora_hasta2));
  val('gc-nota', guardada?.nota || '');
  _grillaChofer2Actual = actual?.driver2_id || '';
  const cambio = document.getElementById('gc-cambio');
  if (cambio) { const txt = _grillaCambioTxt(guardada); cambio.hidden = !txt; cambio.textContent = txt; }
  const vaciar = document.getElementById('gc-btn-vaciar');
  if (vaciar) vaciar.hidden = !guardada;

  _grillaRenderOpciones();
  openModal('modal-grilla-celda');
}

let _grillaChofer2Actual = '';
// Segundo chofer: lista sin el chofer principal; muestra su horario solo si hay uno elegido.
function _grillaRenderChofer2() {
  const sel = document.getElementById('gc-chofer2');
  if (!sel) return;
  const principal = _grillaSeleccion?.startsWith('chofer:') ? _grillaSeleccion.slice(7) : '';
  if (_grillaChofer2Actual === principal) _grillaChofer2Actual = '';
  sel.innerHTML = '<option value="">Nadie más</option>' + _grillaChoferes
    .filter(c => c.user_id !== principal)
    .map(c => `<option value="${c.user_id}">${_grillaEsc(c.full_name)}</option>`).join('');
  sel.value = _grillaChofer2Actual;
  _grillaSyncChofer2();
}
function _grillaSyncChofer2() {
  const sel = document.getElementById('gc-chofer2');
  _grillaChofer2Actual = sel?.value || '';
  const hr = document.getElementById('gc-chofer2-horario');
  if (hr) hr.hidden = !_grillaChofer2Actual;
}

function _grillaRenderOpciones() {
  const cont = document.getElementById('grilla-celda-opts');
  if (!cont) return;
  let html = _grillaChoferes.map(c => {
    const val = `chofer:${c.user_id}`;
    const sel = _grillaSeleccion === val;
    return `<div class="grilla-opt ${sel ? 'sel' : ''}" onclick="seleccionarGrillaOpcion('${val}')"><i class="gc-av" style="--gc-h:${_grillaHue(c.user_id)}" aria-hidden="true">${_grillaIniciales(c.full_name)}</i><b class="grilla-opt-nm">${c.full_name}</b><span>${sel ? '✓' : ''}</span></div>`;
  }).join('');
  html += `<div class="grilla-opt-sep">Sin chofer</div>`;
  html += `<div class="grilla-opt ${_grillaSeleccion === 'franco' ? 'sel' : ''}" onclick="seleccionarGrillaOpcion('franco')"><i class="gc-av gc-av-franco" aria-hidden="true">F</i><b class="grilla-opt-nm">Franco <small>descanso, sin asignación</small></b><span>${_grillaSeleccion === 'franco' ? '✓' : ''}</span></div>`;
  html += `<div class="grilla-opt ${_grillaSeleccion === 'taller' ? 'sel' : ''}" onclick="seleccionarGrillaOpcion('taller')"><i class="gc-av gc-av-taller" aria-hidden="true"><svg class="ax-icon" aria-hidden="true"><use href="/ui/icons.svg#wrench"/></svg></i><b class="grilla-opt-nm">Taller <small>el móvil está en mantenimiento</small></b><span>${_grillaSeleccion === 'taller' ? '✓' : ''}</span></div>`;
  cont.innerHTML = html;
  const extra = document.getElementById('grilla-celda-chofer-extra');
  if (extra) extra.hidden = !_grillaSeleccion?.startsWith('chofer:');
  _grillaRenderChofer2();
}

function seleccionarGrillaOpcion(val) {
  _grillaSeleccion = val;
  _grillaRenderOpciones();
}

async function guardarGrillaCelda() {
  if (!_grillaCeldaEdit) return;
  if (!_grillaSeleccion) { toast('Elegí un chofer, Franco o Taller', 'error'); return; }

  const { fecha, truckId } = _grillaCeldaEdit;
  const v = id => (document.getElementById(id)?.value || '').trim() || null;
  const fila = { fecha, truck_id: truckId, nota: v('gc-nota'),
    driver2_id: null, hora_desde: null, hora_hasta: null, hora_desde2: null, hora_hasta2: null };
  if (_grillaSeleccion.startsWith('chofer:')) {
    fila.estado = 'asignado';
    fila.driver_id = _grillaSeleccion.slice(7);
    fila.hora_desde = v('gc-hora-desde');
    fila.hora_hasta = v('gc-hora-hasta');
    fila.driver2_id = _grillaChofer2Actual && _grillaChofer2Actual !== fila.driver_id ? _grillaChofer2Actual : null;
    if (fila.driver2_id) { fila.hora_desde2 = v('gc-hora-desde2'); fila.hora_hasta2 = v('gc-hora-hasta2'); }
  } else {
    fila.estado = _grillaSeleccion; // 'franco' | 'taller'
    fila.driver_id = null;
  }

  const { error } = await _db.from('asignaciones_grilla')
    .upsert(fila, { onConflict: 'fecha,truck_id' });

  if (error) {
    console.error('Error guardando asignación:', error);
    toast('No se pudo guardar la asignación', 'error');
    return;
  }

  closeModal('modal-grilla-celda');
  toast('Asignación guardada');
  await cargarGrilla();
}

// Vacía la celda abierta (borra la asignación de ese móvil ese día).
async function vaciarGrillaCelda() {
  if (!_grillaEsAdmin() || !_grillaCeldaEdit) return;
  const { fecha, truckId } = _grillaCeldaEdit;
  const { error } = await _db.from('asignaciones_grilla').delete().eq('fecha', fecha).eq('truck_id', truckId);
  if (error) { console.error('Error vaciando celda:', error); toast('No se pudo vaciar la celda', 'error'); return; }
  closeModal('modal-grilla-celda');
  toast('Celda vaciada');
  await cargarGrilla();
}

// ── Vaciar filas en bloque (solo admin) ─────────────────────────
function toggleFilaGrilla(truckId, on) {
  if (on) _grillaSelFilas.add(String(truckId)); else _grillaSelFilas.delete(String(truckId));
  renderGrillaTabla();
}
function seleccionarTodasFilasGrilla(on) {
  const { trucks } = _grillaTrucksVisibles(_grillaSemanas[_grillaSemanaIdx] || []);
  trucks.forEach(t => on ? _grillaSelFilas.add(String(t.truck_id)) : _grillaSelFilas.delete(String(t.truck_id)));
  renderGrillaTabla();
}
function limpiarSeleccionGrilla() { _grillaSelFilas.clear(); renderGrillaTabla(); }
function _grillaSyncSelBar() {
  const bar = document.getElementById('grilla-selbar');
  if (!bar) return;
  const n = _grillaEsAdmin() ? _grillaSelFilas.size : 0;
  bar.hidden = !n;
  const txt = document.getElementById('grilla-selbar-txt');
  if (txt) txt.innerHTML = `<b>${n}</b> ${n === 1 ? 'móvil seleccionado' : 'móviles seleccionados'}`;
}
async function vaciarFilasGrilla(alcance) {
  if (!_grillaEsAdmin() || !_grillaSelFilas.size) return;
  const ids = [..._grillaSelFilas].map(Number);
  const semana = _grillaSemanas[_grillaSemanaIdx] || [];
  let desde, hasta, txtRango;
  if (alcance === 'mes') {
    const [y, m] = _grillaMesKey.split('-').map(Number);
    desde = `${_grillaMesKey}-01`; hasta = _gIso(new Date(y, m, 0, 12));
    txtRango = `todo ${['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][m - 1]}`;
  } else {
    desde = semana[0]; hasta = semana[6];
    txtRango = `la semana del ${_gDDbarraMM(desde)} al ${_gDDbarraMM(hasta)}`;
  }
  const nombres = _grillaTrucks.filter(t => _grillaSelFilas.has(String(t.truck_id))).map(t => t.numero_interno || t.plate);
  const celdas = Object.values(_grillaAsig).filter(a => ids.includes(Number(a.truck_id)) && a.fecha >= desde && a.fecha <= hasta).length;
  if (!celdas) { toast('Esas filas ya están vacías en ese rango', 'info'); return; }
  if (!confirm(`Se van a borrar ${celdas} ${celdas === 1 ? 'asignación' : 'asignaciones'} de ${nombres.length === 1 ? 'el móvil' : 'los móviles'} ${nombres.join(', ')} en ${txtRango} (también notas y horarios). ¿Continuar?`)) return;
  const { error } = await _db.from('asignaciones_grilla').delete().in('truck_id', ids).gte('fecha', desde).lte('fecha', hasta);
  if (error) { console.error('Error vaciando filas:', error); toast('No se pudieron vaciar las filas', 'error'); return; }
  _grillaSelFilas.clear();
  toast(`${celdas} ${celdas === 1 ? 'asignación borrada' : 'asignaciones borradas'}`);
  await cargarGrilla();
}

// ── Feriados (solo admin, clic en el header del día) ────────────
async function toggleFeriadoGrilla(fecha) {
  if (!_grillaEsAdmin()) return;

  const existente = _grillaFeriados[fecha];
  if (existente) {
    if (!confirm(`¿Sacar el feriado "${existente}" del ${_gDDMM(fecha)}?`)) return;
    const { error } = await _db.from('feriados').delete().eq('fecha', fecha);
    if (error) { console.error(error); toast('No se pudo sacar el feriado', 'error'); return; }
    toast('Feriado eliminado');
  } else {
    const nombre = prompt(`Nombre del feriado para el ${_gDDMM(fecha)}:`, 'Feriado');
    if (nombre === null) return;
    const { error } = await _db.from('feriados').insert({ fecha, nombre: nombre.trim() || 'Feriado' });
    if (error) { console.error(error); toast('No se pudo marcar el feriado', 'error'); return; }
    toast('Feriado marcado');
  }
  await cargarGrilla();
}

// Segundo chofer y horarios se copian; notas y marcas de cambio no.
function _grillaCopiaExtra(a) {
  const asig = a.estado === 'asignado';
  return {
    driver2_id:  asig ? (a.driver2_id || null) : null,
    hora_desde:  asig ? (_grillaHora(a.hora_desde) || null) : null,
    hora_hasta:  asig ? (_grillaHora(a.hora_hasta) || null) : null,
    hora_desde2: asig && a.driver2_id ? (_grillaHora(a.hora_desde2) || null) : null,
    hora_hasta2: asig && a.driver2_id ? (_grillaHora(a.hora_hasta2) || null) : null,
    nota: null,
  };
}

// ── Copiar semana visible a la siguiente (solo admin) ───────────
async function copiarSemanaGrilla() {
  if (!_grillaEsAdmin()) return;
  const semana = _grillaSemanas[_grillaSemanaIdx];
  if (!semana) return;

  const filas = [];
  semana.forEach(iso => {
    _grillaTrucks.forEach(t => {
      const a = _grillaAsig[`${iso}|${t.truck_id}`];
      if (!a) return;
      filas.push({
        fecha: _gSumarDias(iso, 7),
        truck_id: t.truck_id,
        driver_id: a.estado === 'asignado' ? a.driver_id : null,
        estado: a.estado,
        ..._grillaCopiaExtra(a),
      });
    });
  });

  if (!filas.length) { toast('La semana visible no tiene asignaciones para copiar', 'info'); return; }

  const destino = `${_gDDbarraMM(_gSumarDias(semana[0], 7))} – ${_gDDbarraMM(_gSumarDias(semana[6], 7))}`;
  if (!confirm(`Se van a copiar ${filas.length} asignaciones a la semana del ${destino}. Si esa semana ya tiene datos, se pisan. ¿Continuar?`)) return;

  const { error } = await _db.from('asignaciones_grilla')
    .upsert(filas, { onConflict: 'fecha,truck_id' });

  if (error) {
    console.error('Error copiando semana:', error);
    toast('No se pudo copiar la semana', 'error');
    return;
  }

  toast('Semana copiada');
  await cargarGrilla();
}

// Copia todo el patrón del mes visible al mes siguiente, semana a semana
// (semana 1 → semana 1, etc.), preservando alternancias entre choferes.
async function copiarMesGrilla() {
  if (!_grillaEsAdmin()) return;

  const [y, m] = _grillaMesKey.split('-').map(Number);
  const dNext = new Date(y, m, 1, 12);
  const nextKey = `${dNext.getFullYear()}-${String(dNext.getMonth() + 1).padStart(2, '0')}`;
  const meses = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const nombreDestino = `${meses[dNext.getMonth()]} ${dNext.getFullYear()}`;

  const semanasDestino = _gSemanasDelMes(nextKey);
  const filas = [];
  semanasDestino.forEach((semDest, i) => {
    const semOrig = _grillaSemanas[i % _grillaSemanas.length];
    semDest.forEach((isoDest, dia) => {
      if (isoDest.slice(0, 7) !== nextKey) return; // solo días del mes destino
      const isoOrig = semOrig[dia];
      _grillaTrucks.forEach(t => {
        const a = _grillaAsig[`${isoOrig}|${t.truck_id}`];
        if (!a) return;
        filas.push({
          fecha: isoDest,
          truck_id: t.truck_id,
          driver_id: a.estado === 'asignado' ? a.driver_id : null,
          estado: a.estado,
          ..._grillaCopiaExtra(a),
        });
      });
    });
  });

  if (!filas.length) { toast('Este mes no tiene asignaciones para copiar', 'info'); return; }
  if (!confirm(`Se van a generar ${filas.length} asignaciones para ${nombreDestino}, repitiendo el patrón de este mes. Si ${nombreDestino} ya tiene datos, se pisan. ¿Continuar?`)) return;

  const { error } = await _db.from('asignaciones_grilla')
    .upsert(filas, { onConflict: 'fecha,truck_id' });

  if (error) {
    console.error('Error copiando mes:', error);
    toast('No se pudo generar el mes siguiente', 'error');
    return;
  }

  toast(`${nombreDestino.charAt(0).toUpperCase() + nombreDestino.slice(1)} generado ✓`);
  const sel = document.getElementById('grilla-mes-select');
  if (sel && [...sel.options].some(o => o.value === nextKey)) sel.value = nextKey;
  await cambiarMesGrilla(nextKey);
}

// ── Carga rápida: pintar la semana o el mes ─────────────────────
// Pantalla completa con todos los móviles y días. Se elige un «pincel»
// (un chofer, franco, taller o vaciar) y se tocan las celdas. Con mouse se
// puede arrastrar; tocar el número de móvil pinta toda la fila. Nada se
// guarda hasta «Guardar». Solo admin.

let _cr = null; // { vista, semIdx, pincel, pend: Map, hist: [], trazo, modoTrazo, busca }

function _crClave(iso, truckId) { return `${iso}|${truckId}`; }

// Días visibles en la carga rápida: la semana elegida o los días del mes visible.
function _crDias() {
  if (!_cr) return [];
  if (_cr.vista === 'mes') return _grillaSemanas.flat().filter(iso => iso.slice(0, 7) === _grillaMesKey);
  return _grillaSemanas[_cr.semIdx] || [];
}

// Abre la carga rápida y la completa con las jornadas (lo propuesto queda sin guardar, para revisarlo).
async function completarGrillaConJornadas() {
  if (!_grillaEsAdmin()) return;
  if (!_cr) abrirModalCargaRapida();
  await _crCompletarJornadas();
}

// Completa las celdas vacías de los días visibles:
//  · días que ya pasaron (y hoy): con quien hizo la jornada en ese móvil;
//  · días que faltan: con quien más manejó ese móvil ese día de la semana en las últimas 4 semanas (2 veces o más).
// Todo queda como cambio pendiente (punteado), con deshacer.
async function _crCompletarJornadas() {
  if (!_cr) return;
  const dias = _crDias();
  if (!dias.length) return;
  const hoyIso = _gHoyIso();
  const btn = document.getElementById('cr-btn-jornadas');
  if (btn) { btn.disabled = true; btn.dataset.txt = btn.dataset.txt || btn.innerHTML; btn.textContent = 'Buscando jornadas…'; }
  const desde = _gSumarDias(dias[0] < hoyIso ? dias[0] : hoyIso, -28);
  const hasta = dias[dias.length - 1] < hoyIso ? dias[dias.length - 1] : hoyIso;
  let logs = [];
  try {
    const { data, error } = await _db.from('daily_logs')
      .select('log_id, driver_id, truck_id, log_date, hora_inicio, status, users:users!driver_id(full_name)')
      .gte('log_date', desde).lte('log_date', hasta);
    if (error) throw error;
    logs = (data || []).filter(l => l.status !== 'voided' && l.truck_id && l.driver_id);
  } catch (err) {
    console.error('[Grilla] No se pudieron leer las jornadas:', err);
    toast('No se pudieron leer las jornadas. Probá de nuevo.', 'error');
    if (btn) { btn.disabled = false; btn.innerHTML = btn.dataset.txt; }
    return;
  }
  if (btn) { btn.disabled = false; btn.innerHTML = btn.dataset.txt; }

  const porCelda = {};
  logs.forEach(l => { const k = `${l.log_date}|${l.truck_id}`; (porCelda[k] = porCelda[k] || []).push(l); });
  // Patrón: móvil + día de la semana → chofer más repetido en las 4 semanas antes de hoy.
  const desdePatron = _gSumarDias(hoyIso, -28);
  const patron = {};
  logs.forEach(l => {
    if (l.log_date < desdePatron || l.log_date >= hoyIso) return;
    const k = `${l.truck_id}|${_gDate(l.log_date).getDay()}`;
    const p = patron[k] = patron[k] || {};
    p[l.driver_id] = (p[l.driver_id] || 0) + 1;
  });
  const masRepetido = (truckId, iso) => {
    const p = patron[`${truckId}|${_gDate(iso).getDay()}`];
    const top = p && Object.entries(p).sort((x, y) => y[1] - x[1])[0];
    return top && top[1] >= 2 ? top[0] : null;
  };

  const trazo = new Map();
  let reales = 0, patrones = 0;
  dias.forEach(iso => _grillaTrucks.forEach(t => {
    const k = _crClave(iso, t.truck_id);
    if (_grillaAsig[k] || _cr.pend.has(k)) return; // solo lo vacío
    let v = null;
    if (iso <= hoyIso) {
      const chs = _grillaChoferesJornada(porCelda[k]);
      if (chs.length) { v = { estado: 'asignado', driver_id: chs[0].id, driver2_id: chs[1]?.id || null, origen: 'jornada' }; reales++; }
    } else {
      const id = masRepetido(t.truck_id, iso);
      if (id) { v = { estado: 'asignado', driver_id: id, driver2_id: null, origen: 'patron' }; patrones++; }
    }
    if (!v) return;
    trazo.set(k, undefined);
    _cr.pend.set(k, v);
  }));
  if (trazo.size) _cr.hist.push(trazo);
  _crActualizarCeldas();
  const n = reales + patrones;
  toast(n
    ? `Se completaron ${n} ${n === 1 ? 'día' : 'días'}${reales ? `: ${reales} con jornadas hechas` : ''}${patrones ? `${reales ? ' y' : ':'} ${patrones} con quien suele manejar ese día` : ''}. Revisalos y guardá.`
    : 'No hay jornadas para completar los días vacíos que se ven.', n ? 'success' : 'info');
}

// Valor efectivo de una celda: el pendiente si lo hay, si no lo guardado.
// Devuelve null (vacía) o { estado, driver_id }.
function _crValor(iso, truckId) {
  const k = _crClave(iso, truckId);
  if (_cr?.pend.has(k)) { const p = _cr.pend.get(k); return p.borrar ? null : p; }
  const a = _grillaAsig[k];
  return a ? { estado: a.estado, driver_id: a.driver_id || null } : null;
}

function _crPincelValor() {
  const p = _cr?.pincel;
  if (!p) return null;
  if (p.tipo === 'chofer') return { estado: 'asignado', driver_id: p.id };
  if (p.tipo === 'franco') return { estado: 'franco', driver_id: null };
  if (p.tipo === 'taller') return { estado: 'taller', driver_id: null };
  return { borrar: true };
}

function _crIgual(a, b) {
  if (!a || a.borrar) return !b || !!b.borrar;
  if (!b || b.borrar) return false;
  return a.estado === b.estado && (a.driver_id || null) === (b.driver_id || null);
}

function abrirModalCargaRapida() {
  if (!_grillaEsAdmin()) return;
  _cr = { vista: 'semana', semIdx: _grillaSemanaIdx, pincel: null, pend: new Map(), hist: [], trazo: null, modoTrazo: null, busca: '' };
  ['cr-hora-desde', 'cr-hora-hasta'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const busca = document.getElementById('cr-busca');
  if (busca) busca.value = '';
  _crRender();
  openModal('modal-carga-rapida');
}

function cerrarCargaRapida() {
  if (_cr?.pend.size && !confirm(`Hay ${_cr.pend.size} ${_cr.pend.size === 1 ? 'cambio' : 'cambios'} sin guardar. ¿Los descartás?`)) return;
  closeModal('modal-carga-rapida');
  _cr = null;
}

function _crVista(v) {
  if (!_cr) return;
  _cr.vista = v;
  _crRender();
}

function _crMover(delta) {
  if (!_cr || _cr.vista !== 'semana') return;
  _cr.semIdx = Math.max(0, Math.min(_grillaSemanas.length - 1, _cr.semIdx + delta));
  _crRender();
}

function _crElegirPincel(tipo, id) {
  if (!_cr) return;
  const actual = _cr.pincel;
  _cr.pincel = (actual && actual.tipo === tipo && (actual.id || '') === (id || '')) ? null : { tipo, id: id || '' };
  _crRender();
}

function _crBuscar(txt) {
  if (!_cr) return;
  _cr.busca = String(txt || '').trim().toLowerCase();
  _crRenderPinceles();
}

// Aplica el pincel (o la vuelta atrás) a una celda dentro del trazo actual.
function _crAplicar(iso, truckId) {
  if (!_cr || !_cr.pincel || !_cr.trazo) return false;
  const k = _crClave(iso, truckId);
  if (_cr.trazo.has(k)) return false;
  const previo = _cr.pend.has(k) ? _cr.pend.get(k) : undefined;
  _cr.trazo.set(k, previo);

  const guardado = _grillaAsig[k] ? { estado: _grillaAsig[k].estado, driver_id: _grillaAsig[k].driver_id || null } : null;
  let nuevo;
  if (_cr.modoTrazo === 'volver') nuevo = undefined; // vuelve a lo guardado
  else {
    nuevo = _crPincelValor();
    if (!nuevo.borrar) {
      const hd = document.getElementById('cr-hora-desde')?.value || null;
      const hh = document.getElementById('cr-hora-hasta')?.value || null;
      nuevo = { ...nuevo, hora_desde: nuevo.estado === 'asignado' ? hd : null, hora_hasta: nuevo.estado === 'asignado' ? hh : null };
    }
  }
  const sinCambio = nuevo === undefined
    || (_crIgual(nuevo, guardado) && (nuevo.borrar || nuevo.estado !== 'asignado' || (!nuevo.hora_desde && !nuevo.hora_hasta)));
  if (sinCambio) _cr.pend.delete(k); else _cr.pend.set(k, nuevo);
  return true;
}

function _crEmpezar(iso, truckId) {
  if (!_cr) return;
  if (!_cr.pincel) { toast('Primero elegí un chofer, franco, taller o vaciar.', 'info'); return; }
  _cr.trazo = new Map();
  // Si la celda ya tiene un cambio igual al pincel, el trazo deshace en vez de pintar.
  const k = _crClave(iso, truckId);
  _cr.modoTrazo = (_cr.pend.has(k) && _crIgual(_cr.pend.get(k), _crPincelValor())) ? 'volver' : 'pintar';
  _crAplicar(iso, truckId);
  _crActualizarCeldas();
}

function _crTerminar() {
  if (!_cr?.trazo) return;
  if (_cr.trazo.size) _cr.hist.push(_cr.trazo);
  _cr.trazo = null;
  _crRenderPie();
}

function _crFila(truckId) {
  if (!_cr) return;
  if (!_cr.pincel) { toast('Primero elegí un chofer, franco, taller o vaciar.', 'info'); return; }
  const dias = _crDias();
  _cr.trazo = new Map();
  const todas = dias.every(iso => { const k = _crClave(iso, truckId); return _cr.pend.has(k) && _crIgual(_cr.pend.get(k), _crPincelValor()); });
  _cr.modoTrazo = todas ? 'volver' : 'pintar';
  dias.forEach(iso => _crAplicar(iso, truckId));
  _crTerminar();
  _crActualizarCeldas();
}

function _crDeshacer() {
  if (!_cr?.hist.length) return;
  const trazo = _cr.hist.pop();
  trazo.forEach((previo, k) => { if (previo === undefined) _cr.pend.delete(k); else _cr.pend.set(k, previo); });
  _crActualizarCeldas();
}

// Chofer en dos móviles el mismo día, contando lo pendiente.
function _crDobles(dias) {
  const out = new Set();
  dias.forEach(iso => {
    const porChofer = {};
    _grillaTrucks.forEach(t => {
      const v = _crValor(iso, t.truck_id);
      if (v?.estado === 'asignado' && v.driver_id) (porChofer[v.driver_id] = porChofer[v.driver_id] || []).push(t.truck_id);
    });
    Object.values(porChofer).forEach(ts => { if (ts.length > 1) ts.forEach(tid => out.add(_crClave(iso, tid))); });
  });
  return out;
}

function _crRender() {
  if (!_cr) return;
  const bS = document.getElementById('cr-v-semana'), bM = document.getElementById('cr-v-mes');
  if (bS) { bS.classList.toggle('on', _cr.vista === 'semana'); bS.setAttribute('aria-pressed', _cr.vista === 'semana'); }
  if (bM) { bM.classList.toggle('on', _cr.vista === 'mes'); bM.setAttribute('aria-pressed', _cr.vista === 'mes'); }
  const dias = _crDias();
  const rango = document.getElementById('cr-rango');
  if (rango) {
    const [y, m] = (_grillaMesKey || '').split('-').map(Number);
    const mes = y ? new Date(y, m - 1, 15).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }) : '';
    rango.textContent = _cr.vista === 'mes' ? mes.charAt(0).toUpperCase() + mes.slice(1)
      : (dias.length ? `Semana ${_cr.semIdx + 1} · ${_gDDbarraMM(dias[0])} al ${_gDDbarraMM(dias[dias.length - 1])}` : '');
  }
  const nav = document.getElementById('cr-nav');
  if (nav) nav.classList.toggle('g2-cr-nav-off', _cr.vista === 'mes');
  const ant = document.getElementById('cr-ant'), sig = document.getElementById('cr-sig');
  if (ant) ant.disabled = _cr.semIdx <= 0;
  if (sig) sig.disabled = _cr.semIdx >= _grillaSemanas.length - 1;
  _crRenderPinceles();
  _crRenderGrid();
}

function _crRenderPinceles() {
  const cont = document.getElementById('cr-pinceles');
  if (!cont || !_cr) return;
  const dias = _crDias();
  const p = _cr.pincel;
  const cuenta = id => { let n = 0; dias.forEach(iso => _grillaTrucks.forEach(t => { const v = _crValor(iso, t.truck_id); if (v?.estado === 'asignado' && v.driver_id === id) n++; })); return n; };
  const btn = (tipo, id, nombre, extra, cls = '') => {
    const on = p && p.tipo === tipo && (p.id || '') === (id || '');
    const av = tipo === 'chofer' ? _grillaAvatar(id, nombre) : '';
    return `<button type="button" class="g2-cr-pincel ${cls} ${on ? 'on' : ''}" aria-pressed="${on}" onclick="_crElegirPincel('${tipo}', '${_grillaEsc(id || '')}')">${av}<span class="g2-cr-pn">${nombre}</span>${extra}</button>`;
  };
  const choferes = _grillaChoferes.filter(c => !_cr.busca || String(c.full_name || '').toLowerCase().includes(_cr.busca));
  cont.innerHTML =
    `<div class="g2-cr-pgrupo">${choferes.map(c => { const n = cuenta(c.user_id); return btn('chofer', c.user_id, _grillaEsc(c.full_name), `<small>${n ? n + (n === 1 ? ' día' : ' días') : ''}</small>`); }).join('') || '<p class="g2-cr-vacio">Ningún chofer coincide.</p>'}</div>`
    + `<div class="g2-cr-pgrupo g2-cr-potros">${btn('franco', '', 'Franco', '', 'franco')}${btn('taller', '', 'Taller', '', 'taller')}${btn('borrar', '', 'Vaciar', '', 'borrar')}</div>`;
  const sub = document.getElementById('cr-sub');
  if (sub) {
    const nom = !p ? '' : p.tipo === 'chofer' ? (_grillaChoferes.find(c => c.user_id === p.id)?.full_name || 'Chofer') : p.tipo === 'franco' ? 'Franco' : p.tipo === 'taller' ? 'Taller' : 'Vaciar';
    sub.innerHTML = p ? `Pintando <b>${_grillaEsc(nom)}</b>: tocá las celdas${window.matchMedia?.('(pointer:fine)').matches ? ' o arrastrá' : ''}. El número de móvil pinta toda la fila.` : 'Elegí un chofer y tocá los días que trabaja.';
  }
}

// Clases, texto y título de una celda de la carga rápida.
function _crCelda(iso, truckId, dobles) {
  const k = _crClave(iso, truckId);
  const v = _crValor(iso, truckId);
  const mes = _cr.vista === 'mes';
  const p = _cr.pincel;
  const cls = ['g2-cr-c'];
  let txt = '', titulo = '';
  if (!v) cls.push('vacia');
  else if (v.estado === 'franco') { cls.push('franco'); txt = mes ? 'F' : 'Franco'; titulo = 'Franco'; }
  else if (v.estado === 'taller') { cls.push('taller'); txt = mes ? 'T' : 'Taller'; titulo = 'Taller'; }
  else {
    const nom = _grillaChoferes.find(c => c.user_id === v.driver_id)?.full_name || _grillaAsig[k]?.users?.full_name || 'Chofer';
    txt = _grillaEsc(mes ? _grillaPila(nom).slice(0, 3) : _grillaPila(nom)); titulo = nom;
    if (p?.tipo === 'chofer' && v.driver_id === p.id) cls.push('mio');
  }
  if (_cr.pend.has(k)) cls.push('pend');
  if (_cr.pend.get(k)?.origen) { cls.push('sug'); titulo += _cr.pend.get(k).origen === 'jornada' ? ' · según la jornada hecha' : ' · quien suele manejar ese día'; }
  if (dobles.has(k)) { cls.push('doble'); titulo += ' · está en dos móviles este día'; }
  if (iso === _gHoyIso()) cls.push('hoy');
  if (_grillaFeriados[iso]) cls.push('feriado');
  return { cls: cls.join(' '), txt, titulo };
}

// Actualiza las celdas en el lugar (sin rearmar la tabla, para no cortar el toque o el arrastre).
function _crActualizarCeldas() {
  const tabla = document.getElementById('cr-grid');
  if (!tabla || !_cr) return;
  const dobles = _crDobles(_crDias());
  tabla.querySelectorAll('td.g2-cr-c').forEach(td => {
    const c = _crCelda(td.dataset.f, Number(td.dataset.t), dobles);
    if (td.className !== c.cls) td.className = c.cls;
    if (td.innerHTML !== c.txt) td.innerHTML = c.txt;
    if (c.titulo) td.title = c.titulo; else td.removeAttribute('title');
  });
  _crRenderPie(dobles);
}

function _crRenderGrid() {
  const tabla = document.getElementById('cr-grid');
  if (!tabla || !_cr) return;
  const dias = _crDias();
  const hoyIso = _gHoyIso();
  const dn = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const mes = _cr.vista === 'mes';
  const p = _cr.pincel;
  const dobles = _crDobles(dias);
  tabla.classList.toggle('g2-cr-mes', mes);

  let html = '<thead><tr><th class="g2-cr-mv">Móvil</th>';
  dias.forEach(iso => {
    const d = _gDate(iso);
    const cls = [iso === hoyIso ? 'hoy' : '', (d.getDay() === 0 || d.getDay() === 6) ? 'finde' : '', _grillaFeriados[iso] ? 'feriado' : ''].filter(Boolean).join(' ');
    html += `<th class="${cls}" ${_grillaFeriados[iso] ? `title="${_grillaEsc(_grillaFeriados[iso])}"` : ''}><span>${dn[d.getDay()]}</span><b>${d.getDate()}</b></th>`;
  });
  html += '</tr></thead><tbody>';
  _grillaTrucks.forEach(t => {
    html += `<tr><th class="g2-cr-mv" role="button" tabindex="0" title="Pintar toda la fila del ${_grillaEsc(t.numero_interno || t.plate)}" onclick="_crFila(${t.truck_id})">${_grillaEsc(t.numero_interno || t.plate || '—')}</th>`;
    dias.forEach(iso => {
      const c = _crCelda(iso, t.truck_id, dobles);
      html += `<td class="${c.cls}" data-f="${iso}" data-t="${t.truck_id}" ${c.titulo ? `title="${_grillaEsc(c.titulo)}"` : ''}>${c.txt}</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody>';
  tabla.innerHTML = html;
  tabla.classList.toggle('g2-cr-con-pincel', !!p);
  if (!tabla.dataset.listo) {
    tabla.dataset.listo = '1';
    const celda = e => e.target.closest?.('td.g2-cr-c');
    tabla.addEventListener('pointerdown', e => {
      const td = celda(e);
      if (!td || e.button > 0) return;
      if (e.pointerType === 'mouse') e.preventDefault();
      _cr.arrastra = e.pointerType === 'mouse';
      _crEmpezar(td.dataset.f, Number(td.dataset.t));
    });
    tabla.addEventListener('pointerover', e => {
      if (!_cr?.trazo || !_cr.arrastra) return;
      const td = celda(e);
      if (td && _crAplicar(td.dataset.f, Number(td.dataset.t))) _crActualizarCeldas();
    });
    document.addEventListener('pointerup', () => _crTerminar());
    document.addEventListener('pointercancel', () => _crTerminar());
  }
  _crRenderPie(dobles);
}

function _crRenderPie(dobles) {
  if (!_cr) return;
  const n = _cr.pend.size;
  const box = document.getElementById('cr-preview');
  const btn = document.getElementById('cr-btn-confirmar');
  const des = document.getElementById('cr-btn-deshacer');
  const nd = dobles ? dobles.size : _crDobles(_crDias()).size;
  if (box) box.innerHTML = n
    ? `<b>${n}</b> ${n === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}${nd ? ` · <span class="g2-cr-aviso">un chofer quedó en dos móviles el mismo día</span>` : ''}`
    : (nd ? '<span class="g2-cr-aviso">Hay choferes en dos móviles el mismo día</span>' : 'Sin cambios');
  if (btn) { btn.disabled = !n; btn.textContent = n ? `Guardar ${n}` : 'Guardar'; }
  if (des) des.disabled = !_cr.hist.length;
  _crRenderPincelesCuenta();
}

// Actualiza solo los contadores de días por chofer (sin rearmar los botones).
function _crRenderPincelesCuenta() {
  if (!_cr || _cr.trazo) return;
  _crRenderPinceles();
}

// Filas a guardar: upserts y borrados.
function _cargaRapidaFilas() {
  if (!_cr) return { filas: [], borrar: [] };
  const filas = [], borrar = [];
  _cr.pend.forEach((v, k) => {
    const [fecha, truck] = k.split('|');
    if (v.borrar) { if (_grillaAsig[k]) borrar.push({ fecha, truck_id: parseInt(truck) }); return; }
    const esFranco = v.estado !== 'asignado';
    filas.push({
      fecha, truck_id: parseInt(truck),
      estado: v.estado,
      driver_id: esFranco ? null : v.driver_id,
      driver2_id: esFranco ? null : (v.driver2_id || null),
      hora_desde: esFranco ? null : (v.hora_desde || null),
      hora_hasta: esFranco ? null : (v.hora_hasta || null),
      hora_desde2: null,
      hora_hasta2: null,
    });
  });
  return { filas, borrar };
}

function _cargaRapidaPreview() { _crRenderPie(); }

async function guardarCargaRapida() {
  if (!_grillaEsAdmin() || !_cr?.pend.size) return;
  const { filas, borrar } = _cargaRapidaFilas();
  const btn = document.getElementById('cr-btn-confirmar');
  btn.disabled = true;
  btn.textContent = 'Guardando…';

  let error = null;
  if (filas.length) ({ error } = await _db.from('asignaciones_grilla').upsert(filas, { onConflict: 'fecha,truck_id' }));
  if (!error && borrar.length) {
    const porMovil = {};
    borrar.forEach(b => (porMovil[b.truck_id] = porMovil[b.truck_id] || []).push(b.fecha));
    for (const [truckId, fechas] of Object.entries(porMovil)) {
      ({ error } = await _db.from('asignaciones_grilla').delete().eq('truck_id', parseInt(truckId)).in('fecha', fechas));
      if (error) break;
    }
  }

  if (error) {
    console.error('Error en carga rápida:', error);
    toast('No se pudo guardar: ' + error.message, 'error');
    _crRenderPie();
    return;
  }

  const total = filas.length + borrar.length;
  toast(`${total} ${total === 1 ? 'día guardado' : 'días guardados'} ✓`);
  _cr.pend.clear();
  closeModal('modal-carga-rapida');
  _cr = null;
  await cargarGrilla();
}

// ═══════════════════════════════════════════════════════════════
// ALERTAS "GRILLA VS. REALIDAD" — dashboard admin + marcas en grilla
// ═══════════════════════════════════════════════════════════════

let _alertasGrillaActuales = [];  // alertas del día vigentes (sin las vistas)

// Detecta conflictos entre las jornadas reales de un día y la grilla de ese día.
// Devuelve alertas { id, tipo, sev, ico, fecha, driverId, truckId, texto, sub, celdas:[{fecha,truckId,msg}] }.
// Si la grilla del día está vacía, no alerta nada.
function _grillaDetectarConflictosDia(fecha, logsDia, asigsDia) {
  const alertas = [];
  if (!asigsDia || !asigsDia.length) return alertas;

  const asigPorTruck  = {};
  const asigPorDriver = {};
  asigsDia.forEach(a => {
    asigPorTruck[a.truck_id] = a;
    if (a.estado === 'asignado' && a.driver_id) asigPorDriver[a.driver_id] = a;
    if (a.estado === 'asignado' && a.driver2_id && !asigPorDriver[a.driver2_id]) asigPorDriver[a.driver2_id] = a;
  });

  const idsUsados = new Set();
  const push = (al) => {
    al.id = `${al.fecha}|${al.driverId}|${al.truckId}|${al.tipo}`;
    if (idsUsados.has(al.id)) return; // no repetir la misma combinación
    idsUsados.add(al.id);
    alertas.push(al);
  };

  (logsDia || []).forEach(l => {
    const nombre    = l.users?.full_name || 'Chofer';
    const nombrePila = nombre.split(' ')[0];
    const movilReal = l.trucks?.numero_interno || l.trucks?.plate || l.truck_id;
    const hora      = (l.hora_inicio || '').slice(0, 5) || '—';
    const motivo    = l.grilla_motivo || null;
    const g         = asigPorTruck[l.truck_id];                       // fila de grilla del móvil real
    const esperada  = l.driver_id ? asigPorDriver[l.driver_id] : null; // dónde lo asignaba la grilla

    // taller_en_uso (ámbar)
    if (g && g.estado === 'taller') {
      push({
        tipo: 'taller_en_uso', sev: 'warn', ico: '🔧', motivo,
        fecha, driverId: l.driver_id, truckId: l.truck_id,
        texto: `El <strong>móvil ${movilReal}</strong> figura en <strong>taller</strong>, pero <strong>${nombre}</strong> abrió jornada con él.`,
        sub: `Jornada abierta ${hora}`,
        celdas: [{ fecha, truckId: l.truck_id, msg: `Figura en taller, pero ${nombre} abrió jornada con este móvil` }],
      });
    }

    if (esperada && String(esperada.truck_id) !== String(l.truck_id)) {
      // movil_distinto (roja)
      const movilGrilla = esperada.trucks?.numero_interno || esperada.trucks?.plate || esperada.truck_id;
      let estadoReal;
      if (!g)                          estadoReal = 'sin asignar';
      else if (g.estado === 'franco')  estadoReal = 'de franco';
      else if (g.estado === 'taller')  estadoReal = 'en taller';
      else                             estadoReal = `asignado a ${(g.users?.full_name || 'otro chofer').split(' ')[0]}`;
      push({
        tipo: 'movil_distinto', sev: 'rojo', ico: '🚚', motivo,
        fecha, driverId: l.driver_id, truckId: l.truck_id,
        texto: `<strong>${nombre}</strong> abrió jornada con el <strong>móvil ${movilReal}</strong>, pero la grilla lo asignaba al <strong>${movilGrilla}</strong>.`,
        sub: `Jornada abierta ${hora} · el ${movilReal} estaba ${estadoReal}`,
        celdas: [
          { fecha, truckId: l.truck_id,       msg: `${nombre} abrió jornada con este móvil, pero la grilla lo asignaba al ${movilGrilla}` },
          { fecha, truckId: esperada.truck_id, msg: `La grilla dice ${nombrePila}, pero la jornada real la abrió con el ${movilReal}` },
        ],
      });
    } else if (!esperada && !(g && g.estado === 'taller')) {
      // franco_trabajado (ámbar) — sin fila 'asignado' en toda la grilla del día
      push({
        tipo: 'franco_trabajado', sev: 'warn', ico: '😴', motivo,
        fecha, driverId: l.driver_id, truckId: l.truck_id,
        texto: `<strong>${nombre}</strong> abrió jornada, pero hoy figuraba de <strong>franco/sin asignación</strong>.`,
        sub: `Jornada abierta ${hora} con el móvil ${movilReal}`,
        celdas: [{ fecha, truckId: l.truck_id, msg: `${nombre} abrió jornada con este móvil, pero figuraba de franco/sin asignación` }],
      });
    }
  });

  return alertas;
}

// ── Vistos (localStorage) ───────────────────────────────────────
function _alertasGrillaVistas() {
  try { return JSON.parse(localStorage.getItem('grillaAlertasVistas') || '[]'); }
  catch (e) { return []; }
}

function marcarAlertaGrillaVista(id) {
  const hoy = _gHoyIso();
  // Guardar el visto y limpiar entradas de días anteriores
  const vistas = _alertasGrillaVistas().filter(v => v.startsWith(hoy + '|'));
  if (!vistas.includes(id)) vistas.push(id);
  localStorage.setItem('grillaAlertasVistas', JSON.stringify(vistas));
  _alertasGrillaActuales = _alertasGrillaActuales.filter(a => a.id !== id);
  _renderAlertasGrilla();
}

// ── Fuente de datos del grupo "Jornadas/Grilla" del Centro de Alertas ──
// (la card #dash-alertas-grilla del dashboard se movió a la vista Alertas del Panel)
async function cargarAlertasGrilla() {
  const hoy = _gHoyIso();
  const [rLogs, rAsig] = await Promise.all([
    _db.from('daily_logs')
       .select('log_id, driver_id, truck_id, log_date, hora_inicio, status, grilla_motivo, users:users!driver_id(full_name), trucks(numero_interno, plate)')
       .eq('log_date', hoy),
    _db.from('asignaciones_grilla')
       .select('fecha, truck_id, driver_id, driver2_id, estado, users(full_name), trucks(numero_interno, plate)')
       .eq('fecha', hoy),
  ]);

  const asigs = rAsig.data || [];
  if (!asigs.length) { _alertasGrillaActuales = []; return _alertasGrillaActuales; } // grilla del día vacía → nada

  const vistas = _alertasGrillaVistas().filter(v => v.startsWith(hoy + '|'));
  localStorage.setItem('grillaAlertasVistas', JSON.stringify(vistas)); // limpia días anteriores

  _alertasGrillaActuales = _grillaDetectarConflictosDia(hoy, rLogs.data || [], asigs)
    .filter(a => !vistas.includes(a.id));
  return _alertasGrillaActuales;
}

// Re-renderiza el grupo de grilla dentro del Centro de Alertas
function _renderAlertasGrilla() {
  if (typeof _alxSyncGrilla === 'function') _alxSyncGrilla();
}

// Navega a la grilla y abre la celda del móvil real usado, esperando a que cargue
async function corregirGrillaDesdeAlerta(fecha, truckId) {
  _grillaMesKey = fecha.slice(0, 7);
  _grillaAutoSemana = true;
  const antes = _grillaListaTs;
  goTo('grilla'); // dispara initGrilla() → cargarGrilla()
  for (let i = 0; i < 50 && _grillaListaTs === antes; i++) {
    await new Promise(r => setTimeout(r, 100));
  }
  abrirGrillaCelda(fecha, truckId);
}


// ═══════════════════════════════════════════════════════════════
// CENTRO DE ALERTAS — vista del Panel (admin/supervisión)
// ═══════════════════════════════════════════════════════════════

const ALX_CATS = [
  { key: 'efectivo',      lbl: '💵 Efectivo',        titulo: '💵 Efectivo faltante' },
  { key: 'incidentes',    lbl: '⚠ Incidentes',      titulo: '⚠ Incidentes' },
  { key: 'grilla',        lbl: '🗓 Jornadas/Grilla', titulo: '🗓 Jornadas / Grilla' },
  { key: 'km_manual',     lbl: '✏ KM a mano',       titulo: '✏ KM cargados a mano' },
  { key: 'documentos',    lbl: '📄 Documentos',      titulo: '📄 Documentos' },
  { key: 'mantenimiento', lbl: '🔧 Mantenimiento',   titulo: '🔧 Mantenimiento' },
];

let _alxItems = [];      // alertas vigentes (sin las vistas), todas las categorías
let _alxPendCount = 0;   // rendiciones esperando aprobación (línea superior, no descartable)
let _alxFiltro = 'todas';
let _alxCargado = false;
let _alxEnCurso = null;  // promesa en vuelo para no duplicar cargas

function _alxEsAdminOSup() {
  const r = PERFIL_USUARIO?.roles?.name;
  return r === 'administracion' || r === 'supervision';
}

// 'YYYY-MM-DD' → 'DD-MM-AAAA'
function _alxFecha(iso) {
  if (!iso || iso.length < 10) return iso || '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
}

// ── Vistos (localStorage 'alertasVistas', purga > 30 días) ─────
function _alxVistasRaw() {
  try {
    const arr = JSON.parse(localStorage.getItem('alertasVistas') || '[]');
    return Array.isArray(arr) ? arr.filter(v => v && v.id) : [];
  } catch (e) { return []; }
}

function _alxVistas() {
  const lim = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const raw = _alxVistasRaw();
  const limpio = raw.filter(v => (v.ts || 0) >= lim);
  if (limpio.length !== raw.length) localStorage.setItem('alertasVistas', JSON.stringify(limpio));
  return new Set(limpio.map(v => v.id));
}

function _alxGuardarVisto(id) {
  const arr = _alxVistasRaw();
  if (!arr.some(v => v.id === id)) arr.push({ id, ts: Date.now() });
  localStorage.setItem('alertasVistas', JSON.stringify(arr));
}

// ── Navegación desde las alertas ───────────────────────────────
function alxIrRendiciones() {
  // La rendición mensual se registra en el detalle de cada chofer (Liquidaciones del mes).
  _sueldosSubActual = 'mes';
  goTo('sueldos');
}

function alxIrMantenimiento() {
  // Los services vencidos se ven arriba de la pantalla Mantenimiento.
  if (document.getElementById('screen-mantenimiento')) return goTo('mantenimiento');
  openSettingsHub('tab-mantenimiento'); // dispara cargarMantenimientoTab()
}

function alxBellClick() {
  if (!_alxEsAdminOSup()) {
    const assigned = (window.AuxiliosPhase3?.queue || []).filter(s => ['assigned','at_origin'].includes(s.status)).length;
    if (assigned > 0) { goTo('remitos'); return; }
    toast('No tenés notificaciones pendientes', 'info');
    return;
  }
  /* Antes navegaba al panel para activar la pestaña Alertas. Ahora el panel es
     lateral y se abre donde estés: la campanita vive en la barra de arriba y te
     sacaba de la pantalla en la que estabas trabajando. */
  alxAbrirPanel();
}

// ── Fuentes de datos (una por categoría) ───────────────────────

// Línea superior: rendiciones esperando aprobación (no descartable)
async function _alxFetchPendientes() {
  const { count, error } = await _db.from('rendicion_cierre')
    .select('rendicion_id', { count: 'exact', head: true })
    .or('admin_status.eq.pendiente,admin_status.is.null')
    .neq('estado', 'rechazado');
  if (error) throw error;
  return count || 0;
}

// 1. Efectivo: faltantes diarios (últimos 7 días) + faltante neto del mes por chofer
async function _alxFetchEfectivo() {
  const items = [];
  const hoy = new Date();
  const d7 = new Date(hoy); d7.setDate(d7.getDate() - 7);
  const desde7 = d7.toISOString().slice(0, 10);
  const yyyymm = hoy.getFullYear() * 100 + (hoy.getMonth() + 1);

  const [rend7Res, mesRes] = await Promise.all([
    _db.from('rendicion_cierre')
       .select('rendicion_id, driver_id, fecha, efectivo_declarado, efectivo_esperado, gastos_extra, users(full_name)')
       .neq('estado', 'rechazado')
       .gte('fecha', desde7)
       .order('fecha', { ascending: false }),
    cargarRendicionesPeriodo(yyyymm), // misma agregación que sueldos (neto + tolerancia)
  ]);

  // (a) Faltante diario > $500 — fórmula canónica: declarado + gastos − esperado (negativa = falta)
  if (!rend7Res.error) {
    (rend7Res.data || []).forEach(r => {
      const declarado = Number(r.efectivo_declarado) || 0;
      const esperado  = Number(r.efectivo_esperado)  || 0;
      const gastos    = Number(r.gastos_extra)       || 0;
      const diff = declarado + gastos - esperado;
      if (diff >= -PAYROLL_TOLERANCIA_RENDICION) return;
      const nombre = _escHtml(r.users?.full_name || 'Chofer');
      items.push({
        id: `efectivo|rend|${r.rendicion_id}`,
        cat: 'efectivo', sev: 'roja', ico: '💵', orden: r.fecha,
        texto: `<strong>${nombre}</strong> — faltante de <strong>$${_AR(-diff)}</strong> en la rendición del ${_alxFecha(r.fecha)}.`,
        sub: `Declaró $${_AR(declarado)}${gastos ? ` · gastos extra $${_AR(gastos)}` : ''} · debería entregar $${_AR(esperado)}`,
        acciones: [{ lbl: '→ Ver rendición', fn: 'alxIrRendiciones()' }],
      });
    });
  }

  // (b) Faltante NETO del mes en curso > $500 por chofer
  const mesKey = `${hoy.getFullYear()}${String(hoy.getMonth() + 1).padStart(2, '0')}`;
  Object.values(mesRes?.porChofer || {}).forEach(c => {
    const faltNeto = Math.max(0, -(c.neto || 0));
    if (faltNeto <= PAYROLL_TOLERANCIA_RENDICION) return;
    const nombre = _escHtml(c.chofer_nombre || 'Chofer');
    items.push({
      id: `efectivo|mes|${c.driver_id}|${mesKey}`,
      cat: 'efectivo', sev: 'ambar', ico: '💵', orden: '9999-99-99', // arriba dentro de su tipo
      texto: `<strong>${nombre}</strong> — el faltante neto del mes llegó a <strong>$${_AR(faltNeto)}</strong> (supera la tolerancia, hoy se descontaría en el recibo).`,
      sub: `Acumulado del mes en curso · ${c.cant} ${c.cant === 1 ? 'rendición' : 'rendiciones'}`,
      acciones: [{ lbl: '→ Ver arqueo', fn: 'alxIrRendiciones()' }],
    });
  });

  // Más reciente arriba (los acumulados del mes quedan primeros)
  items.sort((a, b) => (b.orden || '').localeCompare(a.orden || ''));
  return items;
}

// 2. Incidentes de los últimos 7 días (lógica movida de la card del dashboard)
async function _alxFetchIncidentes() {
  const desde = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: incs, error } = await _db
    .from('incidents')
    .select('incident_id, driver_id, log_id, type, severity, description, location, photo_urls, created_at_device')
    .gte('created_at_device', desde)
    .order('created_at_device', { ascending: false })
    .limit(20);
  if (error) throw error;
  if (!incs || !incs.length) return [];

  const driverIds = [...new Set(incs.map(i => i.driver_id).filter(Boolean))];
  const logIds    = [...new Set(incs.map(i => i.log_id).filter(Boolean))];
  const [uRes, lRes] = await Promise.all([
    driverIds.length
      ? _db.from('users').select('user_id, full_name').in('user_id', driverIds)
      : Promise.resolve({ data: [] }),
    logIds.length
      ? _db.from('daily_logs').select('log_id, trucks(numero_interno, plate)').in('log_id', logIds)
      : Promise.resolve({ data: [] }),
  ]);
  const nombres = {};
  (uRes.data || []).forEach(u => { nombres[u.user_id] = u.full_name; });
  const moviles = {};
  (lRes.data || []).forEach(l => {
    moviles[l.log_id] = l.trucks?.numero_interno
      ? `móvil ${l.trucks.numero_interno}`
      : (l.trucks?.plate || '');
  });

  return incs.map(i => {
    const info  = _INC_TIPO_INFO[i.type] || _INC_TIPO_INFO.otro;
    const sev   = ['leve', 'moderado', 'grave'].includes(i.severity) ? i.severity : 'leve';
    const quien = nombres[i.driver_id] || 'Chofer';
    const movil = i.log_id ? moviles[i.log_id] : '';
    const descCorta = (i.description || '').length > 90
      ? i.description.slice(0, 90) + '…'
      : (i.description || '');
    const nFotos = Array.isArray(i.photo_urls) ? i.photo_urls.length : 0;
    const detalle = [
      descCorta ? `"${_escHtml(descCorta)}"` : '',
      i.location ? _escHtml(i.location) : '',
      _incFmtFecha(i.created_at_device),
      nFotos ? `${nFotos} foto${nFotos === 1 ? '' : 's'}` : '',
    ].filter(Boolean).join(' · ');
    return {
      id: `incidentes|${i.incident_id}`,
      cat: 'incidentes',
      sev: sev === 'grave' ? 'roja' : (sev === 'moderado' ? 'ambar' : 'azul'),
      ico: info.ico,
      texto: `<strong>${_escHtml(quien)}</strong> reportó <strong>${_escHtml(info.label.toLowerCase())} ${_escHtml(sev)}</strong>${movil ? ` en el ${_escHtml(movil)}` : ''}.`,
      sub: detalle,
      acciones: i.log_id ? [{ lbl: '→ Ver incidente', fn: `abrirDetalleJornadaAdmin(${Number(i.log_id)})` }] : [],
    };
  });
}

// 3. Jornadas/Grilla: reusa cargarAlertasGrilla() (con su propio visto por localStorage)
function _alxItemsGrilla() {
  return (_alertasGrillaActuales || []).map(a => ({
    id: `grilla|${a.id}`,
    grillaId: a.id,
    cat: 'grilla',
    sev: a.sev === 'warn' ? 'ambar' : 'azul',
    ico: a.ico,
    texto: a.texto,
    sub: a.sub,
    motivo: a.motivo || null,
    acciones: [{ lbl: '✏ Corregir grilla', fn: `corregirGrillaDesdeAlerta('${a.fecha}', ${a.truckId})` }],
    vistoFn: `marcarAlertaGrillaVista('${a.id}')`,
  }));
}

async function _alxFetchGrilla() {
  await cargarAlertasGrilla(); // llena _alertasGrillaActuales (ya sin las vistas)
  return _alxItemsGrilla();
}

// El visto de grilla re-renderiza el Centro de Alertas
function _alxSyncGrilla() {
  _alxItems = _alxItems.filter(i => i.cat !== 'grilla').concat(_alxItemsGrilla());
  _alxRender();
  _alxPintarBadges();
}

// 3bis. KM cargados a mano (IA vs chofer) — se resuelven con Aprobar/Rechazar + nota
async function _alxFetchKmManual() {
  const alertas = await cargarAlertasKmManual();
  return (alertas || []).map(a => ({
    id: `km_manual|${a.alerta_id}`,
    cat: 'km_manual',
    sev: 'ambar',
    ico: '✏',
    html: _alxCardKmManual(a), // tarjeta propia (no usa el layout genérico ni el "Visto")
  }));
}

function _alxCardKmManual(a) {
  const kmIaTxt = a.km_ia != null
    ? `la IA leyó <span style="font-family:'DM Mono',monospace">${Number(a.km_ia).toLocaleString('es-AR')}</span>`
    : 'la IA <strong>no pudo leer la foto</strong>';
  const diffTxt = (a.km_ia != null && a.km_chofer != null)
    ? ` (<span style="color:var(--amber)">${a.km_chofer - a.km_ia > 0 ? '+' : ''}${(a.km_chofer - a.km_ia).toLocaleString('es-AR')} km</span>)` : '';
  const lbl = a.extremo === 'inicio' ? 'KM inicio' : 'KM final';
  return `
    <div style="background:var(--panel);border:1px solid rgba(245,166,35,0.4);border-left:4px solid var(--amber);border-radius:10px;padding:12px 14px;margin-bottom:10px" id="alx-km-${a.alerta_id}">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span style="font-size:12px;font-weight:700;color:var(--amber)">✏ KM cargado a mano</span>
        <span style="font-size:11px;color:var(--muted2)">${_alxFecha(a.fecha)}</span>
      </div>
      <div style="font-size:12.5px;line-height:1.5;margin:6px 0 10px">
        <strong>${_escHtml(a.chofer_nombre)}</strong> · ${_escHtml(a.patente)}${a.movil ? ' #' + _escHtml(String(a.movil)) : ''}<br>
        ${lbl}: ${kmIaTxt} y el chofer cargó <span style="font-family:'DM Mono',monospace">${a.km_chofer != null ? Number(a.km_chofer).toLocaleString('es-AR') : '—'}</span>${diffTxt}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-ghost" style="font-size:11.5px" onclick="abrirDetalleJornadaAdmin(${Number(a.log_id)})">Ver jornada</button>
        <button class="btn" style="font-size:11.5px;background:rgba(39,196,122,0.12);color:var(--green);border:1px solid rgba(39,196,122,0.4)" onclick="_alxResolverKm('${a.alerta_id}','aprobado')">✓ Aprobar</button>
        <button class="btn" style="font-size:11.5px;background:rgba(226,80,74,0.12);color:var(--red);border:1px solid rgba(226,80,74,0.4)" onclick="_alxResolverKm('${a.alerta_id}','rechazado')">✕ Rechazar</button>
      </div>
      <div style="margin-top:10px">
        <input id="alx-km-nota-${a.alerta_id}" placeholder="Nota de revisión (obligatoria)…"
          style="width:100%;background:var(--bg);border:1px solid var(--border2);border-radius:7px;padding:8px 10px;color:var(--text);font-size:12px;font-family:inherit">
      </div>
    </div>`;
}

async function _alxResolverKm(alertaId, estado) {
  const nota = document.getElementById(`alx-km-nota-${alertaId}`)?.value?.trim();
  if (!nota) { toast('Escribí la nota de revisión antes de resolver', 'error'); return; }
  const ok = await resolverAlertaKmManual(alertaId, estado, nota);
  if (!ok) { toast('No se pudo guardar la resolución', 'error'); return; }
  toast(estado === 'aprobado' ? 'Alerta aprobada ✓' : 'Alerta rechazada', 'success');
  document.getElementById(`alx-km-${alertaId}`)?.remove();
  _alxItems = _alxItems.filter(i => i.id !== `km_manual|${alertaId}`);
  _alxPintarBadges();
}

// 4. Documentos del camión vencidos o dentro de alert_days
const _ALX_DOC_LBL = {
  VTV: 'VTV', seguro: 'póliza de seguro', habilitacion: 'habilitación CNRT',
  libreta_porte: 'libreta de porte', matafuegos: 'carga de matafuegos',
  ruta: 'permiso de ruta', otro: 'documento',
};

async function _alxFetchDocumentos() {
  const { data, error } = await _db.from('truck_docs')
    .select('doc_id, doc_type, doc_number, expiry_date, alert_days, trucks(numero_interno, plate, status)')
    .not('expiry_date', 'is', null);
  if (error) throw error;

  const hoy0 = new Date(); hoy0.setHours(0, 0, 0, 0);
  const items = [];
  (data || []).forEach(d => {
    const t = d.trucks;
    if (!t || (t.status !== 'active' && t.status !== 'activo')) return;
    const [y, m, dd] = d.expiry_date.split('-').map(Number);
    const venc = new Date(y, m - 1, dd);
    const dias = Math.round((venc - hoy0) / 86400000);
    const alertDays = d.alert_days ?? 30;
    if (dias > alertDays) return;

    const movil = t.numero_interno ? `móvil ${t.numero_interno}` : (t.plate || '');
    const doc   = _ALX_DOC_LBL[d.doc_type] || d.doc_type || 'documento';
    const fechaTxt = _alxFecha(d.expiry_date);
    let texto;
    if (dias < 0)        texto = `La <strong>${doc} del ${_escHtml(movil)}</strong> venció hace <strong>${-dias} ${dias === -1 ? 'día' : 'días'}</strong> (${fechaTxt}).`;
    else if (dias === 0) texto = `La <strong>${doc} del ${_escHtml(movil)}</strong> vence <strong>hoy</strong> (${fechaTxt}).`;
    else                 texto = `La <strong>${doc} del ${_escHtml(movil)}</strong> vence en <strong>${dias} ${dias === 1 ? 'día' : 'días'}</strong> (${fechaTxt}).`;

    items.push({
      id: `documentos|${d.doc_id}|${d.expiry_date}`,
      cat: 'documentos',
      sev: dias < 0 ? 'roja' : 'ambar',
      ico: '📄',
      _dias: dias,
      texto,
      sub: `${d.doc_number ? _escHtml(d.doc_number) + ' · ' : ''}alerta configurada a ${alertDays} días`,
      acciones: [{ lbl: '→ Ver documento', fn: "goTo('documentos')" }],
    });
  });

  items.sort((a, b) => a._dias - b._dias); // lo más urgente arriba
  return items;
}

// 5. Mantenimiento: planes vencidos/próximos de móviles activos (lógica existente)
async function _alxFetchMantenimiento() {
  const lista = await cargarMantenimientoFlota(); // ya ordena vencido → próximo
  return (lista || []).map(x => {
    const movil = x.numero_interno ? `móvil ${x.numero_interno}` : (x.plate || '');
    const kmAct  = x.current_km != null ? x.current_km.toLocaleString('es-AR') : '—';
    const kmDue  = x.next_due_km != null ? x.next_due_km.toLocaleString('es-AR') : '—';
    // En km o en horas de motor, según lo que vence primero
    const porHoras = x.manda === 'horas';
    const cuanto = `${Math.abs((porHoras ? x.horas_restantes : x.km_restantes) || 0).toLocaleString('es-AR')} ${porHoras ? 'h de motor' : 'km'}`;
    const texto = x.estado === 'vencido'
      ? `El <strong>${_escHtml(movil)}</strong> pasó el service <strong>${_escHtml(x.plan_name)}</strong> hace <strong>${cuanto}</strong>.`
      : `El <strong>${_escHtml(movil)}</strong> está a <strong>${cuanto}</strong> del próximo service (<strong>${_escHtml(x.plan_name)}</strong>).`;
    return {
      id: `mantenimiento|${x.truck_id}|${x.plan_name}|${x.next_due_km}`,
      cat: 'mantenimiento',
      sev: x.estado === 'vencido' ? 'roja' : 'violeta',
      ico: '🔧',
      texto,
      sub: `KM actual ${kmAct} · service a los ${kmDue}`,
      acciones: [{ lbl: '→ Ver plan', fn: 'alxIrMantenimiento()' }],
    };
  });
}

// ── Carga (Promise.all con try/catch por categoría) ────────────
function _alxCargarDatos() {
  if (_alxEnCurso) return _alxEnCurso;
  _alxEnCurso = (async () => {
    const vistas = _alxVistas();
    const [pend, efectivo, incidentes, grilla, kmManual, documentos, mantenimiento] = await Promise.all([
      _alxFetchPendientes().catch(e => { console.error('[alertas] rendiciones pendientes:', e); return 0; }),
      _alxFetchEfectivo().catch(e => { console.error('[alertas] efectivo:', e); return []; }),
      _alxFetchIncidentes().catch(e => { console.error('[alertas] incidentes:', e); return []; }),
      _alxFetchGrilla().catch(e => { console.error('[alertas] grilla:', e); return []; }),
      _alxFetchKmManual().catch(e => { console.error('[alertas] km manual:', e); return []; }),
      _alxFetchDocumentos().catch(e => { console.error('[alertas] documentos:', e); return []; }),
      _alxFetchMantenimiento().catch(e => { console.error('[alertas] mantenimiento:', e); return []; }),
    ]);
    _alxPendCount = pend;
    _alxItems = [...efectivo, ...incidentes, ...grilla, ...kmManual, ...documentos, ...mantenimiento]
      .filter(it => (it.vistoFn || it.cat === 'km_manual') ? true : !vistas.has(it.id)); // grilla filtra por su visto; km_manual se resuelve en DB
    _alxCargado = true;
  })().finally(() => { _alxEnCurso = null; });
  return _alxEnCurso;
}

// Entrada a la pestaña (carga lazy, siempre refresca)
async function cargarCentroAlertas() {
  const body = document.getElementById('alx-body');
  if (!body || !_alxEsAdminOSup()) return;
  body.innerHTML = '<div style="color:var(--muted);font-size:12px;text-align:center;padding:24px">Cargando alertas...</div>';
  await _alxCargarDatos();
  _alxRender();
  _alxPintarBadges();
}

// Refresco silencioso (ej.: después de cargar un incidente)
async function _alxRefrescar() {
  if (!_alxEsAdminOSup()) return;
  await _alxCargarDatos();
  if (alxPanelAbierto()) _alxRender();
  _alxPintarBadges();
}

// ── Render ─────────────────────────────────────────────────────
function _alxRender() {
  const body  = document.getElementById('alx-body');
  const chips = document.getElementById('alx-chips');
  const pend  = document.getElementById('alx-pendientes');
  if (!body) return;

  // Línea superior: rendiciones esperando aprobación
  if (pend) {
    pend.innerHTML = _alxPendCount > 0 ? `
      <div class="alx-pend">
        <span style="font-size:20px">📥</span>
        <div style="flex:1">Tenés <strong>${_alxPendCount}</strong> ${_alxPendCount === 1 ? 'rendición esperando' : 'rendiciones esperando'} aprobación</div>
        <button class="alx-btn ir" onclick="alxIrRendiciones()">→ Ir a Rendiciones</button>
      </div>` : '';
  }

  // Chips (Todas + solo categorías con alertas)
  const counts = {};
  _alxItems.forEach(i => { counts[i.cat] = (counts[i.cat] || 0) + 1; });
  const total = _alxItems.length;
  if (_alxFiltro !== 'todas' && !counts[_alxFiltro]) _alxFiltro = 'todas';
  if (chips) {
    let h = `<div class="alx-cat ${_alxFiltro === 'todas' ? 'active' : ''}" onclick="alxFiltrar('todas')">Todas <span class="alx-n">${total}</span></div>`;
    ALX_CATS.forEach(c => {
      if (!counts[c.key]) return;
      h += `<div class="alx-cat ${_alxFiltro === c.key ? 'active' : ''}" onclick="alxFiltrar('${c.key}')">${c.lbl} <span class="alx-n">${counts[c.key]}</span></div>`;
    });
    chips.innerHTML = h;
  }

  if (!total) {
    body.innerHTML = '<div class="alx-vacio">✓ No hay alertas pendientes — todo en orden</div>';
    return;
  }

  let html = '';
  ALX_CATS.forEach(c => {
    if (_alxFiltro !== 'todas' && _alxFiltro !== c.key) return;
    const items = _alxItems.filter(i => i.cat === c.key);
    if (!items.length) return;
    html += `
      <div class="alx-grupo">
        <div class="alx-grupo-titulo">${c.titulo} <span class="alx-linea"></span></div>
        ${items.map(_alxItemHtml).join('')}
      </div>`;
  });
  body.innerHTML = html || '<div class="alx-vacio">✓ No hay alertas pendientes — todo en orden</div>';
}

function _alxItemHtml(it) {
  if (it.html) return it.html; // tarjetas con layout propio (ej. km_manual)
  const botones = (it.acciones || [])
    .map(a => `<button class="alx-btn ir" onclick="${a.fn}">${a.lbl}</button>`)
    .concat(`<button class="alx-btn ok" onclick="${it.vistoFn || `alxMarcarVista('${it.id}')`}">✓ Visto</button>`)
    .join('');
  const motivo = it.motivo ? `
    <div class="agr-motivo">
      <span class="agr-motivo-k">Motivo del chofer</span>
      "${_escHtml(it.motivo)}"
    </div>` : '';
  return `
    <div class="alx-alerta ${it.sev}">
      <span class="alx-ico">${it.ico}</span>
      <div class="alx-txt">${it.texto}${it.sub ? `<small>${it.sub}</small>` : ''}${motivo}</div>
      <div class="alx-acc">${botones}</div>
    </div>`;
}

function alxFiltrar(cat) {
  _alxFiltro = cat;
  _alxRender();
}

// ── Vistos ─────────────────────────────────────────────────────
function alxMarcarVista(id) {
  _alxGuardarVisto(id);
  _alxItems = _alxItems.filter(i => i.id !== id);
  _alxRender();
  _alxPintarBadges();
}

function alxMarcarTodasVistas() {
  if (!_alxItems.length) return;
  const hoy = _gHoyIso();
  const vistasG = _alertasGrillaVistas().filter(v => v.startsWith(hoy + '|'));
  _alxItems.forEach(it => {
    if (it.cat === 'grilla') {
      if (it.grillaId && !vistasG.includes(it.grillaId)) vistasG.push(it.grillaId);
    } else {
      _alxGuardarVisto(it.id);
    }
  });
  localStorage.setItem('grillaAlertasVistas', JSON.stringify(vistasG));
  _alertasGrillaActuales = [];
  _alxItems = [];
  _alxRender();
  _alxPintarBadges();
  if (typeof toast === 'function') toast('Todas las alertas quedaron marcadas como vistas');
}

// ── Badges (pestaña del Panel + campanita) ─────────────────────
function _alxPintarBadges() {
  const esAdmin = _alxEsAdminOSup();
  const n = _alxItems.length; // no cuenta la línea de rendiciones pendientes
  const txt = n > 99 ? '99+' : String(n);
  ['alx-bell-badge'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = txt;
    el.style.display = (esAdmin && n > 0) ? 'flex' : 'none';
  });
}

// Carga en segundo plano para tener el número apenas se entra al Panel
async function _alxActualizarBadges() {
  if (!_alxEsAdminOSup()) { _alxItems = []; _alxPintarBadges(); return; }
  if (_alxCargado) _alxPintarBadges();
  try {
    await _alxCargarDatos();
    _alxPintarBadges();
  } catch (e) {
    console.error('[alertas] badges:', e);
  }
}
