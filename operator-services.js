/* AuxiliOS · Servicios · mesa operativa canónica */
(()=>{'use strict';
const O=window.OperatorServices=window.OperatorServices||{};
const COLUMN_KEYS=['code','datetime','arrival','finish','provider','base','type','origin','destination','client','km','driver','delay','mobile','status','amount_due','actions'];
/* Vista por defecto del listado: todas las columnas visibles. Cada usuario la personaliza desde «Personalizar columnas». */
const DEFAULT_CONFIG={column_order:['datetime','provider','base','type','code','arrival','finish','origin','destination','client','km','driver','delay','mobile','status','amount_due','actions'],column_visibility:{code:true,datetime:true,arrival:true,finish:true,provider:true,base:true,type:true,origin:true,destination:true,client:true,km:true,driver:true,delay:true,mobile:true,status:true,amount_due:true,actions:true},location_detail:{address:true,locality:true,province:false},field_modes:{estimated_arrival:'optional',estimated_finish:'optional',granted_delay:'optional',customer_name:'optional',customer_document:'optional',customer_phone:'optional',customer_email:'hidden',vehicle_plate:'optional',vehicle_make_model:'optional',assigned_resources:'optional',secondary_items:'optional',planned_km:'optional',operator_notes:'optional'},workflow:{show_cancelled_in_history:true,allow_personal_column_overrides:true}};
const COLUMN_LABELS={code:'Código',datetime:'Fecha/Hora',arrival:'Arribo',finish:'Fin',provider:'Prestadora',base:'Base',type:'Tipo',origin:'Origen',destination:'Destino',client:'Cliente',km:'Km',driver:'Chofer',delay:'Demora',mobile:'Móvil',status:'Estado',amount_due:'Por Cobrar',actions:'Acciones'};
const LOCATION_LABELS={address:'Dirección',locality:'Localidad',province:'Provincia'};
const PAYMENT_METHOD_LABELS={cash:'Efectivo',transfer:'Transferencia',card:'Tarjeta',mercado_pago:'Mercado Pago',other:'Otro',not_collected:'No cobrado',to_define:'A definir'};
const DOCUMENT_LABELS={not_started:'Remito pendiente',draft:'Remito en borrador',submitted:'Remito en revisión',observed:'Remito requiere correcciones',approved:'Remito aprobado',exception_requested:'Excepción solicitada',exception_approved:'Excepción aprobada',exception_rejected:'Excepción rechazada'};
const PERSONAL_VIEW_KEY='operator_services_table_v2';
/* El Historial arranca en el mes en curso (hora de Argentina): es lo que se mira a diario y lo que se factura. */
function defaultHistoryPeriod(){const ym=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit'}).format(new Date()).slice(0,7);return{mode:'mes',mes:ym};}
const isDefaultPeriod=p=>JSON.stringify(p||{})===JSON.stringify(defaultHistoryPeriod());
const S=O.S={services:[],intakes:[],companies:[],drivers:[],trucks:[],concepts:[],selected:null,selectedIntakeId:null,loading:false,referencesLoaded:false,settingsLoaded:false,moduleConfig:JSON.parse(JSON.stringify(DEFAULT_CONFIG)),timer:null,wizard:null,query:'',status:'all',company:'all',driverFilter:'',truckFilter:'',viaFilter:'',servicesLoaded:false,detailIds:[],periodSel:defaultHistoryPeriod(),view:'active',historyRows:new Map(),historyKey:null,historyLoading:false,menuServiceId:null,personalDraft:null,personalPreference:null,personalPreferenceLoaded:false};
/* en_route/loaded/at_destination se leen sólo durante la ventana de compatibilidad con Producción vieja. */
const ACTIVE=new Set(['pending','assigned','en_route','at_origin','loaded','at_destination']);
const normalizedStatus=value=>({en_route:'assigned',loaded:'at_origin',at_destination:'at_origin'})[value]||value;
/* Programado: sin empezar y para dentro de más de 2 h (igual que en la app del chofer). Sigue siendo Asignado o Sin asignar. */
const PROGRAMMED_AHEAD_MS=2*60*60*1000;
function isProgrammedService(s){const t=s&&s.scheduled_for?new Date(s.scheduled_for).getTime():NaN;return Number.isFinite(t)&&t-Date.now()>PROGRAMMED_AHEAD_MS&&['pending','assigned'].includes(normalizedStatus(s.status))&&!s.trip_id&&!isDriverActivated(s)}
function programmedWhen(s){const d=new Date(s.scheduled_for),tz='America/Argentina/Buenos_Aires',key=x=>new Intl.DateTimeFormat('en-CA',{timeZone:tz}).format(x),hm=d.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:tz});if(key(d)===key(new Date()))return`hoy ${hm}`;if(key(d)===key(new Date(Date.now()+864e5)))return`mañana ${hm}`;const wd=d.toLocaleDateString('es-AR',{weekday:'short',timeZone:tz}).replace('.',''),dm=d.toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',timeZone:tz});return`${wd} ${dm} ${hm}`}
const statusMeta={pending:{label:'Sin asignar',tone:'amber',icon:'○'},assigned:{label:'Asignado',tone:'blue',icon:'●'},at_origin:{label:'Arribado',tone:'violet',icon:'⌖'},completed:{label:'Finalizado',tone:'green',icon:'✓'},cancelled:{label:'Anulado',tone:'red',icon:'×'}};
const role=()=>String(typeof PERFIL_USUARIO==='undefined'?'':(PERFIL_USUARIO?.roles?.name||PERFIL_USUARIO?.role||PERFIL_USUARIO?.role_name||'')).toLowerCase();
const canRead=()=>['administracion','operador','supervision','facturacion'].includes(role());
const canManage=()=>['administracion','operador'].includes(role());
function canEditHistoryService(s){return canManage()&&s?.status==='completed'&&['not_ready','pending','reviewed'].includes(s.billing_status||'pending');}
const canTransitionState=()=>['administracion','operador'].includes(role());
const canReviewDocuments=()=>['administracion','operador'].includes(role());
const hasSignedRemito=s=>!!s?.remito_id&&s?.remito_status==='firmado';
const pendingRemitoReview=s=>hasSignedRemito(s)&&s.status!=='cancelled'&&s.document_status!=='approved';
/* ACTIVADO es una columna desde la migración servicio_activado_facturable_v1.
   El regex sobre texto libre queda sólo de respaldo: era el único criterio y
   bastaba cambiar la redacción del motivo para vaciar la pestaña en silencio. */
const isDriverActivated=s=>s?.driver_activated===true||(s?.status==='cancelled'&&/^ACTIVADO\b/i.test(String(s?.cancellation_reason||s?.cancellation_reason_detail||'')));

/* Íconos Lucide del sistema visual (ui/icons.svg). */
const ico=(name,cls='')=>`<svg class="ax-icon${cls?' '+cls:''}" aria-hidden="true"><use href="/ui/icons.svg#${name}"/></svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot',"'":'&#39;'}[c]));
const num=v=>Number(String(v??'').replace(',','.'))||0;
const notify=(m,t='info',d)=>typeof toast==='function'?toast(m,t,d):console[t==='error'?'error':'log'](m);
const company=id=>S.companies.find(x=>String(x.company_id)===String(id));
const driver=id=>S.drivers.find(x=>String(x.user_id)===String(id));
const truck=id=>S.trucks.find(x=>String(x.truck_id)===String(id));
const concept=id=>S.concepts.find(x=>String(x.concept_id)===String(id));
const service=id=>S.services.find(x=>String(x.service_id)===String(id));
async function openSignedRemito(id){
  const svc=service(id);
  if(svc?.status==='completed'&&!svc.remito_id)return viewService(id);
  /* Particular: su formulario no muestra el remito. Se abre el remito firmado; el cierre se hace desde Estado. */
  if(svc?.remito_id&&!['completed','cancelled'].includes(svc.status)&&(svc.quoted_total!=null||svc.client_kind==='particular'||window.AuxiliosParticulares?.esCuentaParticular?.({company_id:svc.company_id,trade_name:svc.company_name,client_kind:svc.client_kind}))&&window.RemitoPanel?.open)return window.RemitoPanel.open(Number(svc.remito_id));
  if(canManage()&&!['completed','cancelled'].includes(svc?.status)&&typeof window.editarServicioOperador==='function')return window.editarServicioOperador(id);
  /* Remito ya aprobado (servicio finalizado, Historial): se abre el remito de verdad (detalle, encuesta, cambios, PDF y WhatsApp) y no la pantalla de "Revisión y cierre", que es para decidir. */
  if(svc?.status==='completed'&&svc.remito_id&&window.RemitoPanel?.open)return window.RemitoPanel.open(Number(svc.remito_id));
  const cerrado=svc?.status==='completed';
  try{
    if(!window.AuxiliosRemitoReviewV2?.open){
      if(typeof window.loadAuxiliosModule!=='function')throw new Error('El cargador del visor no está disponible');
      await window.loadAuxiliosModule('auxilios-operator-remito-review-v2','/operator-remito-review-v2.js');
    }
    if(!window.AuxiliosRemitoReviewV2?.open)throw new Error('El visor del remito no pudo iniciarse');
    return await window.AuxiliosRemitoReviewV2.open(id,{readOnly:cerrado});
  }catch(error){
    console.error('[Servicios] No se pudo abrir el remito firmado:',error);
    notify(error?.message||'No se pudo abrir el remito firmado','error');
  }
}
function dateParts(v){if(!v)return{day:'—',time:'—'};const d=new Date(v),parts=new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d),g=t=>parts.find(p=>p.type===t)?.value||'';return{day:`${g('day')}/${g('month')}/${g('year')}`,time:`${g('hour')}:${g('minute')}`};}
const fmtDay=v=>dateParts(v).day,fmtTime=v=>dateParts(v).time;
const fmtMoney=v=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2}).format(num(v));
const activeServices=()=>S.services.filter(x=>isDriverActivated(x)?!['completed','cancelled'].includes(x.status):ACTIVE.has(x.status)||pendingRemitoReview(x));
const historyServices=()=>S.services.filter(x=>(x.status==='completed'&&(isDriverActivated(x)||!pendingRemitoReview(x)))||(x.status==='cancelled'&&S.moduleConfig.workflow.show_cancelled_in_history!==false));
function normalizedOrder(value){if(!Array.isArray(value)||!value.length||value.some(k=>!COLUMN_KEYS.includes(k)))return DEFAULT_CONFIG.column_order.slice();const unique=[...new Set(value)];return unique.concat(COLUMN_KEYS.filter(k=>!unique.includes(k)));}
function normalizeConfig(data){const x=data||{},fieldModes={};for(const key of Object.keys(DEFAULT_CONFIG.field_modes)){const mode=x.field_modes?.[key];fieldModes[key]=['required','optional','hidden'].includes(mode)?mode:DEFAULT_CONFIG.field_modes[key];}return{column_order:normalizedOrder(x.column_order),column_visibility:Object.fromEntries(COLUMN_KEYS.map(k=>[k,typeof x.column_visibility?.[k]==='boolean'?x.column_visibility[k]:DEFAULT_CONFIG.column_visibility[k]])),location_detail:{address:typeof x.location_detail?.address==='boolean'?x.location_detail.address:DEFAULT_CONFIG.location_detail.address,locality:typeof x.location_detail?.locality==='boolean'?x.location_detail.locality:DEFAULT_CONFIG.location_detail.locality,province:typeof x.location_detail?.province==='boolean'?x.location_detail.province:DEFAULT_CONFIG.location_detail.province},field_modes:fieldModes,workflow:{...DEFAULT_CONFIG.workflow,...(x.workflow||{})}};}
async function loadModuleConfig(){if(S.settingsLoaded)return;const module=window.AuxiliosServiceModuleConfiguration;if(module?.load)await module.load();if(module?.get)S.moduleConfig=normalizeConfig(module.get());S.settingsLoaded=true;}
function currentUserId(){return typeof PERFIL_USUARIO!=='undefined'&&PERFIL_USUARIO?.user_id?PERFIL_USUARIO.user_id:(typeof USUARIO_ACTUAL!=='undefined'?USUARIO_ACTUAL?.id:null)||null;}
function personalKey(){return`auxilios.services.columns.${currentUserId()||'local'}`;}
function normalizePersonalPreference(raw){if(!raw||!Array.isArray(raw.column_order)||raw.column_order.some(k=>!COLUMN_KEYS.includes(k)))return null;return{column_order:normalizedOrder(raw.column_order),column_visibility:Object.fromEntries(COLUMN_KEYS.map(k=>[k,typeof raw.column_visibility?.[k]==='boolean'?raw.column_visibility[k]:DEFAULT_CONFIG.column_visibility[k]])),location_detail:{address:typeof raw.location_detail?.address==='boolean'?raw.location_detail.address:DEFAULT_CONFIG.location_detail.address,locality:typeof raw.location_detail?.locality==='boolean'?raw.location_detail.locality:DEFAULT_CONFIG.location_detail.locality,province:typeof raw.location_detail?.province==='boolean'?raw.location_detail.province:DEFAULT_CONFIG.location_detail.province},density:raw.density==='wide'?'wide':'compact'};}
function readPersonalCache(){try{return normalizePersonalPreference(JSON.parse(localStorage.getItem(personalKey())||'null'));}catch{return null;}}
function writePersonalCache(pref){try{if(pref)localStorage.setItem(personalKey(),JSON.stringify(pref));else localStorage.removeItem(personalKey());}catch{/* caché local no crítica */}}
async function loadPersonalPreference(){if(S.personalPreferenceLoaded)return S.personalPreference;const uid=currentUserId();if(!uid||typeof _db==='undefined')return null;const cached=readPersonalCache();try{const {data,error}=await _db.from('user_view_preferences').select('preferences').eq('user_id',uid).eq('view_key',PERSONAL_VIEW_KEY).maybeSingle();if(error)throw error;const remote=normalizePersonalPreference(data?.preferences);if(remote){S.personalPreference=remote;writePersonalCache(remote);}else if(cached){const {error:syncError}=await _db.from('user_view_preferences').upsert({user_id:uid,view_key:PERSONAL_VIEW_KEY,preferences:cached,updated_at:new Date().toISOString()},{onConflict:'user_id,view_key'});if(syncError)throw syncError;S.personalPreference=cached;}else S.personalPreference=null;}catch(error){S.personalPreference=cached;console.warn('[Servicios] No se pudo sincronizar la preferencia de columnas:',error?.message||error);}S.personalPreferenceLoaded=true;return S.personalPreference;}
function personalConfig(){return S.personalPreference||readPersonalCache();}
/* El listado ya no se configura por empresa: sin vista propia se ven todas las columnas. */
function effectiveColumns(){const p=personalConfig(),base=DEFAULT_CONFIG,visibility={...base.column_visibility,...(p?.column_visibility||{})};return{column_order:p?.column_order||base.column_order,column_visibility:visibility,location_detail:{...base.location_detail,...(p?.location_detail||{})},density:p?.density==='wide'?'wide':'compact'};}
function registerScreenMetadata(){if(typeof SCREENS!=='undefined'){SCREENS.operaciones={title:'Servicios',sub:'Gestión operativa de servicios'};if(S.view==='history'){SCREENS.operaciones.title='Historial de servicios';SCREENS.operaciones.sub='Servicios finalizados y anulados';}};}
function inject(){if(document.getElementById('screen-operaciones'))return;registerScreenMetadata();const css=document.createElement('link');css.id='operator-services-css';css.rel='stylesheet';css.href='/operator-services.css';document.head.appendChild(css);const bottom=document.querySelector('.sidenav .nav-bottom');bottom?.insertAdjacentHTML('beforebegin','<div class="nav-item" id="nav-operaciones" onclick="goTo(\'operaciones\')" style="display:none"><span class="nav-icon"><svg viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="6.2" cy="13.8" r="1.6" fill="currentColor"/><path d="M6.2 10.4a3.4 3.4 0 0 1 3.4 3.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M6.2 7a6.8 6.8 0 0 1 6.8 6.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M6.2 3.6a10.2 10.2 0 0 1 10.2 10.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span><span class="nav-label">Servicios</span></div>');document.querySelector('.content')?.insertAdjacentHTML('beforeend',`<div class="screen" id="screen-operaciones"><div id="os-history-heading" hidden><h2>Historial de servicios</h2></div><section class="os-commandbar"><button id="os-view-active" class="os-back-btn" hidden type="button" onclick="cambiarVistaServicios('active')" title="Volver a los servicios activos">${ico('arrow-left')}Servicios activos</button><div class="os-filters auxf-bar"><label class="auxf-search" title="Buscar servicios (/)"><span aria-hidden="true">${ico('search')}</span><input id="os-q" type="search" autocomplete="off" placeholder="Código, patente, dirección o prestadora"></label><div id="os-filter-slots" class="auxf-bar"></div></div><div class="os-actions" role="group" aria-label="Acciones"><button id="os-view-history" class="os-icon-btn os-history-btn" hidden type="button" onclick="cambiarVistaServicios('history')" title="Historial de servicios" aria-label="Historial de servicios">${ico('history')}<span class="os-history-badge" id="os-history-badge" hidden></span></button><button class="os-icon-btn" id="os-customize" hidden type="button" onclick="personalizarVistaServicios()" title="Personalizar columnas" aria-label="Personalizar columnas" data-ax-tip="Personalizar columnas">${ico('sliders-horizontal')}</button><button class="os-icon-btn" id="os-refresh" type="button" onclick="cargarServiciosOperador()" title="Actualizar" aria-label="Actualizar">${ico('refresh-cw')}</button><button class="btn btn-primary os-manage" type="button" onclick="abrirNuevoServicio()">${ico('plus')}Nuevo servicio</button></div></section><section id="os-inbound-orders" class="pe-panel" aria-label="Lectura de los portales" hidden></section><div class="sv-tabs-line"><nav class="os-status-tabs" id="os-status-tabs" aria-label="Estados de servicios"></nav><button type="button" id="os-orphan-remitos" class="sv-orphan" aria-haspopup="dialog" aria-expanded="false" onclick="abrirRemitosSinServicio()" hidden></button></div><section id="sv-auto" class="sv-auto" aria-label="Carga automática" hidden></section><div class="os-table-wrap"><table class="os-table"><thead><tr id="os-table-head"></tr></thead><tbody id="os-table-body"></tbody></table><div class="os-empty" id="os-empty" hidden></div></div></div>`);document.body.insertAdjacentHTML('beforeend',`<div class="modal-backdrop os-modal" id="modal-operador-wizard"><div class="os-wizard-shell" id="os-wizard-shell"></div></div><div id="os-row-menu" class="os-row-menu" hidden></div><div class="modal-backdrop os-modal" id="os-intake-link" hidden><div class="os-view-dialog"><header><div><b>Remito sin servicio asignado</b><small id="os-intake-link-sub">El chofer hizo el remito sin servicio asignado. Elegí cómo registrarlo.</small></div><button type="button" class="os-dialog-close" aria-label="Cerrar" onclick="cerrarVinculoIngresoChofer()">${ico('x')}</button></header><div id="os-intake-link-body"></div><footer><button class="btn btn-ghost" onclick="cerrarVinculoIngresoChofer()">Cancelar</button><button class="btn btn-primary" id="os-intake-link-primary" onclick="confirmarModalIngresoChofer()">Asociar remito</button></footer></div></div><div class="modal-backdrop os-modal" id="os-intake-annul" hidden role="dialog" aria-modal="true" aria-labelledby="os-intake-annul-title"><div class="os-view-dialog"><header><div><b id="os-intake-annul-title">Anular ingreso del chofer</b><small>Usalo si se cargó repetido, por error o el cliente canceló.</small></div><button type="button" class="os-dialog-close" aria-label="Cerrar" onclick="cerrarAnularIngreso()">${ico('x')}</button></header><div id="os-intake-annul-body"></div><footer><button class="btn btn-ghost" onclick="cerrarAnularIngreso()">Volver</button><button class="btn btn-danger" id="os-intake-annul-confirm" disabled onclick="confirmarAnularIngreso()">Anular ingreso</button></footer></div></div><div class="modal-backdrop os-modal" id="os-view-settings" hidden><div class="os-view-dialog"><header><div><b>Personalizar vista</b><small>Elegí qué columnas ver, en qué orden, y el detalle de Origen y Destino. Se guarda sólo para vos.</small></div><button type="button" class="os-dialog-close" aria-label="Cerrar" onclick="cerrarPersonalizacionServicios()">${ico('x')}</button></header><div id="os-view-settings-body"></div><footer><button class="btn btn-ghost" onclick="restaurarVistaServicios()">Mostrar todas las columnas</button><button class="btn btn-primary" onclick="guardarVistaServicios()">Guardar para mí</button></footer></div></div>`);document.getElementById('os-q')?.addEventListener('input',e=>{S.query=e.target.value;renderServices();});document.querySelector('#screen-operaciones .os-table-wrap')?.addEventListener('scroll',e=>e.currentTarget.classList.toggle('is-scrolled',e.currentTarget.scrollLeft>0),{passive:true});document.getElementById('os-company')?.addEventListener('change',e=>{S.company=e.target.value;renderServices();});document.addEventListener('click',event=>{if(!event.target.closest('#os-row-menu,.os-more'))closeRowMenu();});document.addEventListener('keydown',event=>{const menu=document.getElementById('os-row-menu');if(!menu||menu.hidden)return;const items=[...menu.querySelectorAll('button')],i=items.indexOf(document.activeElement);if(event.key==='Escape'){const opener=document.querySelector('#screen-operaciones .os-more[aria-expanded="true"]');closeRowMenu();opener?.focus();}else if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();const n=items[(i+(event.key==='ArrowDown'?1:-1)+items.length)%items.length]||items[0];n?.focus();}});}
function applyRole(){const nav=document.getElementById('nav-operaciones');if(nav)nav.style.display=canRead()?'':'none';syncViewChrome();/* El historial es de Servicios, no de la pantalla de auditoría: el toggle nacía oculto porque se entraba desde allá. */}
function syncViewChrome(){const h=S.view==='history';document.querySelectorAll('.os-manage').forEach(x=>x.hidden=!canManage()||h);const hist=document.getElementById('os-view-history'),back=document.getElementById('os-view-active');if(hist)hist.hidden=!canRead()||h;if(back)back.hidden=!canRead()||!h;const custom=document.getElementById('os-customize');if(custom)custom.hidden=false;registerScreenMetadata();document.getElementById('screen-operaciones')?.classList.toggle('os-is-history',h);if(document.getElementById('screen-operaciones')?.classList.contains('active')){const t=document.getElementById('topbar-title'),b=document.getElementById('topbar-sub');if(t)t.textContent=h?'Historial de servicios':'Servicios';if(b)b.textContent=h?'Servicios finalizados y anulados':'Gestión operativa de servicios';}fitHistoryWrap();}
/* La tabla (Activos e Historial) ocupa el alto que queda y scrollea por dentro: los títulos de columna quedan fijos. */
/* Mide la pantalla: una sola vez por cuadro, aunque varias funciones lo pidan en el mismo redibujo. */
let fitFrame=0;
function fitHistoryWrap(){if(typeof requestAnimationFrame!=='function')return measureHistoryWrap();if(!fitFrame)fitFrame=requestAnimationFrame(()=>{fitFrame=0;measureHistoryWrap();});}
function measureHistoryWrap(){const wrap=document.querySelector('#screen-operaciones .os-table-wrap');if(!wrap)return;if(window.innerWidth<=720||document.getElementById('screen-operaciones')?.classList.contains('os-map-mode')){wrap.style.maxHeight='';return;}const top=wrap.getBoundingClientRect().top,pager=document.getElementById('os-history-pager'),below=pager&&!pager.hidden?pager.offsetHeight+10:0;const max=Math.max(260,window.innerHeight-top-below-14)+'px';if(wrap.style.maxHeight!==max)wrap.style.maxHeight=max;}
window.addEventListener?.('resize',()=>fitHistoryWrap());
async function loadReferences(){if(!canRead()||typeof _db==='undefined')return false;const {data,error}=await _db.rpc('get_operator_service_reference_data');if(error)throw error;/* La cuenta interna "Particulares" no es una prestadora: no va en ninguna lista de prestadoras. */S.companies=(Array.isArray(data?.companies)?data.companies:[]).filter(c=>!(c&&(c.client_kind==='particular'||/^particulares$/i.test(String(c.trade_name||c.name||c.legal_name||'').trim()))));S.drivers=Array.isArray(data?.drivers)?data.drivers:[];S.trucks=Array.isArray(data?.trucks)?data.trucks:[];S.concepts=Array.isArray(data?.concepts)?data.concepts:[];S.referencesLoaded=true;if(S.company!=='all'&&!S.companies.some(x=>String(x.company_id)===String(S.company)))S.company='all';renderFilterBar();return true;}
/* Filtros de la mesa con el aspecto del selector de período del Panel. El
   buscador queda fijo en el DOM para no perder el foco al escribir; el resto
   se repinta en #os-filter-slots. El período solo aplica al Historial. */
const serviceDriverId=s=>s.assigned_driver_id||s.activation_driver_id||s.responsible_driver_id||'';
const serviceTruckId=s=>s.assigned_truck_id||s.activation_truck_id||s.responsible_truck_id||'';
/* Al cerrarse un servicio assigned_* queda vacío y el listado sólo trae el NOMBRE del chofer y del móvil (los que muestra la tabla). Los filtros comparan por id y, si el servicio no trae id, por ese nombre. */
const sameText=(a,b)=>{const x=String(a??'').trim().toLowerCase(),y=String(b??'').trim().toLowerCase();return !!x&&x===y;};
const driverMatches=(s,id)=>{if(!id)return true;const sid=serviceDriverId(s);if(sid)return String(sid)===String(id);const d=driver(id);return sameText(s.driver_name,d?.full_name||d?.name);};
const truckMatches=(s,id)=>{if(!id)return true;const sid=serviceTruckId(s);if(sid)return String(sid)===String(id);const t=truck(id);return !!t&&[t.numero_interno,t.plate,[t.numero_interno,t.plate].filter(Boolean).join(' · ')].some(v=>sameText(s.truck_label,v));};
/* La pestaña de Activos no es un filtro: tiene su propio lugar a la vista. */
function filterCount(){return[S.view==='history'&&S.status!=='all',S.query.trim(),S.company!=='all',S.driverFilter,S.truckFilter,viaActive(),S.view==='history'&&!isDefaultPeriod(S.periodSel)].filter(Boolean).length;}
function renderFilterBar(){const host=document.getElementById('os-filter-slots'),F=window.AuxFilters;if(!host||!F)return;/* Opciones en cascada: cada desplegable sólo ofrece lo que existe en los servicios que dejan pasar los OTROS filtros (y el estado), con su cantidad. Lo ya elegido se conserva siempre. */
const rowsFor=skip=>filtered(false,skip);
const cRows=rowsFor('company'),dRows=rowsFor('driver'),tRows=rowsFor('truck');
const keep=(list,count,sel,idOf,label)=>list.map(x=>({value:String(idOf(x)),label:label(x),n:count(x)})).filter(o=>o.n>0||o.value===String(sel)).map(o=>({value:o.value,label:o.label,hint:String(o.n)}));
const companies=keep(S.companies,x=>cRows.filter(r=>String(r.company_id)===String(x.company_id)).length,S.company==='all'?'':S.company,x=>x.company_id,x=>x.trade_name||x.legal_name);const drivers=keep(S.drivers,x=>dRows.filter(r=>driverMatches(r,String(x.user_id))).length,S.driverFilter,x=>x.user_id,x=>x.full_name||x.name||String(x.user_id));const trucks=keep(S.trucks,x=>tRows.filter(r=>truckMatches(r,String(x.truck_id))).length,S.truckFilter,x=>x.truck_id,x=>[x.numero_interno,x.plate].filter(Boolean).join(' · ')||String(x.truck_id));host.innerHTML=(S.view==='history'?F.period({id:'period',value:S.periodSel,allLabel:'Todas las fechas'}):'')+F.select({id:'company',label:'Prestadora',icon:ico('building-2'),value:S.company==='all'?'':S.company,options:companies,allLabel:'Todas'})+F.select({id:'driver',label:'Chofer',icon:ico('user'),value:S.driverFilter,options:drivers,allLabel:'Todos'})+F.select({id:'truck',label:'Móvil',icon:ico('truck'),value:S.truckFilter,options:trucks,allLabel:'Todos'})+(viaOptions().length>1||viaActive()?F.select({id:'via',label:'Vía',icon:ico('download'),value:viaActive(),options:viaOptions(),allLabel:'Todas'}):'')+F.clear({count:filterCount()});F.bind(host.closest('.os-filters')||host,onFilterChange,clearFilters);}
function onFilterChange(id,value){if(id==='period'){S.periodSel=value;void loadHistory();}if(id==='company')S.company=value||'all';if(id==='driver')S.driverFilter=value||'';if(id==='truck')S.truckFilter=value||'';if(id==='via')S.viaFilter=value||'';renderServices();}
function clearFilters(){Object.assign(S,{status:S.view==='history'?'all':S.status,query:'',company:'all',driverFilter:'',truckFilter:'',viaFilter:'',periodSel:defaultHistoryPeriod()});const q=document.getElementById('os-q');if(q)q.value='';renderServices();if(S.view==='history')void loadHistory();}
/* La consulta administrativa histórica no incluye el nombre del tercerizado.
   Se completa en lote con una proyección que no solicita costos ni importes. */
async function enrichOutsourcedNames(rows){const missing=rows.filter(s=>s.logistics_type==='third_party'&&!s.outsourced_provider_name);if(!missing.length||role()!=='administracion')return;const ids=[...new Set(missing.map(s=>s.service_id))];try{const {data,error}=await _db.from('outsourced_service_costs').select('service_id,provider:outsourced_providers(display_name)').in('service_id',ids);if(error)throw error;const names=new Map((data||[]).map(row=>[String(row.service_id),(Array.isArray(row.provider)?row.provider[0]:row.provider)?.display_name]));for(const s of missing){const name=names.get(String(s.service_id));if(name)s.outsourced_provider_name=name;}}catch(error){for(const s of missing)s._outsourcedNameUnavailable=true;console.warn('[Servicios] No se pudo cargar el nombre del tercerizado:',error.message||error);}}
async function loadServices(){if(!canRead()||S.loading||typeof _db==='undefined')return;S.loading=true;void refreshHistoryBadge();window.AuxiliosKmRounding?.load();document.getElementById('os-refresh')?.setAttribute('data-state','loading');try{await Promise.all([loadReferences(),S.settingsLoaded?Promise.resolve():loadModuleConfig(),loadPersonalPreference(),window.AuxServiciosColumnas?.cargar()]);const intakeRequest=['administracion','operador','supervision'].includes(role())?_db.rpc('list_driver_service_intakes_v2',{p_limit:200}):Promise.resolve({data:[],error:null});const [{data,error},{data:intakes,error:intakeError},{data:activated,error:activatedError}]=await Promise.all([fetchActiveServices(),intakeRequest,_db.rpc('list_driver_activated_services_v1',{p_limit:200})]);if(error)throw error;if(intakeError)throw intakeError;if(activatedError&&!/function.*does not exist|schema cache/i.test(activatedError.message||''))console.warn('[Servicios] No se pudieron cargar ACTIVADO:',activatedError.message);const serviceById=new Map((Array.isArray(data)?data:[]).map(x=>[String(x.service_id),x]));for(const row of Array.isArray(activated)?activated:[])serviceById.set(String(row.service_id),{...(serviceById.get(String(row.service_id))||{}),...row});{const ids=[...serviceById.keys()],res=await fetchDocuments(ids);if(res.error)throw res.error;storeDocuments(ids,Array.isArray(res.data)?res.data:[]);S.documentsLoaded=Array.isArray(res.data);}const documentByService=S.documentByService;const previous=new Map(S.services.map(x=>[String(x.service_id),x]));S.services=[...serviceById.values()].map(x=>withHistoryExtras({...x,...(documentByService.get(String(x.service_id))||{}),_documentConnectionLoaded:!!S.documentsLoaded},previous));mergeHistoryRows();await enrichOutsourcedNames(S.services);if(S.view==='history')void loadHistory();S.intakes=Array.isArray(intakes)?intakes:[];S.servicesLoaded=true;renderServices();applyRole();}catch(error){notify(error.message||'No se pudieron cargar los servicios','error');}finally{S.loading=false;document.getElementById('os-refresh')?.removeAttribute('data-state');}}
const loadBase=loadReferences;
function needsAttention(s){const key=normalizedStatus(s.status),missing=!serviceDriverId(s)||!serviceTruckId(s),overdue=['pending','assigned'].includes(key)&&s.scheduled_for&&new Date(s.scheduled_for).getTime()<Date.now(),documentAttention=['observed','exception_requested','exception_rejected'].includes(s.document_status)||['pending','correction_required','rejected'].includes(s.administrative_review_status)||(key==='at_origin'&&s.document_status==='submitted');return pendingRemitoReview(s)||missing||overdue||documentAttention;}
/* Alertas de la fila (sólo servicios activos): cuánto hace que arribó, llegada atrasada y sin asignar con la hora ya pasada.
   Arribado pasa a ámbar a los 30 min en el lugar y a rojo a los 60. Se recalcula con cada refresco de la lista (30 s). */
const ALERT_ARRIVED_WARN_MIN=30,ALERT_ARRIVED_DANGER_MIN=60,ALERT_LATE_DANGER_MIN=30;
function minutesSince(v){const t=v?new Date(v).getTime():NaN;return Number.isFinite(t)?Math.floor((Date.now()-t)/60000):null;}
function fmtSpan(m){if(m<60)return`${m} min`;const h=Math.floor(m/60),r=m%60;return`${h} h${r?` ${r} min`:''}`;}
function serviceAlert(s,siempre){
  if(!s||(S.view==='history'&&!siempre)||isDriverActivated(s)||isProgrammedService(s))return null;
  const key=normalizedStatus(s.status);
  if(key==='at_origin'){const m=minutesSince(s.arrived_at);if(m==null)return{kind:'arrived',level:'info',text:'Arribado',title:'El chofer ya está en el lugar'};const level=m>=ALERT_ARRIVED_DANGER_MIN?'danger':m>=ALERT_ARRIVED_WARN_MIN?'warn':'info';return{kind:'arrived',level,text:m<1?'Arribó recién':`Arribó hace ${fmtSpan(m)}`,title:`Arribó a las ${fmtTime(s.arrived_at)}`+(level==='info'?'':` · lleva más de ${level==='danger'?ALERT_ARRIVED_DANGER_MIN:ALERT_ARRIVED_WARN_MIN} min en el lugar`)};}
  if(key==='pending'){const m=minutesSince(s.scheduled_for);if(m!=null&&m>=1)return{kind:'unassigned',level:'warn',text:`${fmtSpan(m)} tarde`,title:`Era para las ${fmtTime(s.scheduled_for)} y todavía no tiene chofer`};return null;}
  if(key==='assigned'){const delay=num(s.granted_delay_minutes),promesa=window.AuxPedidosEntrantes?.promesaDe?.(s),due=(promesa&&new Date(promesa.vence).toISOString())||s.estimated_arrival_at||(delay>0&&s.scheduled_for?new Date(new Date(s.scheduled_for).getTime()+delay*60000).toISOString():null),m=minutesSince(due);if(m!=null&&m>=1)return{kind:'late',level:m>=ALERT_LATE_DANGER_MIN?'danger':'warn',text:`Atrasado ${fmtSpan(m)}`,title:`Tenía que llegar a las ${fmtTime(due)} y todavía no arribó`};}
  return null;
}
function alertMarkup(s){const a=serviceAlert(s);if(!a||(a.kind==='arrived'&&a.text==='Arribado'))return'';return`<small class="os-alert-time is-${a.level}" data-alert="${a.kind}" data-ax-explica title="${esc(a.title)}">${ico(a.kind==='arrived'?'clock':'triangle-alert')}<span>${esc(a.text)}</span></small>`;}
function sourceRows(){return S.view==='history'?historyServices():activeServices();}
function normalizeServiceSearch(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();}
function serviceMatchesSearch(s,terms){
  if(!terms.length)return true;
  const assignedDriver=driver(serviceDriverId(s)),assignedTruck=truck(serviceTruckId(s));
  const text=normalizeServiceSearch([s.service_number,s.service_order_number,s.vehicle_plate,s.remito_vehicle_plate,s.vehicle_make_model,s.customer_name,s.customer_document,s.origin,s.destination,s.origin_formatted_address,s.destination_formatted_address,s.company_name,company(s.company_id)?.trade_name,s.driver_name,s.assigned_driver_name,assignedDriver?.full_name,assignedDriver?.name,s.truck_label,s.truck_plate,s.numero_interno,assignedTruck?.numero_interno,assignedTruck?.plate].filter(Boolean).join(' '));
  return terms.every(term=>text.includes(term));
}
/* Estados sueltos (accesos del Inicio y selector del mapa). Las pestañas de la mesa activa agrupan por intención: servicios-vista-v1.js. */
const DETAIL_STATUS={attention:needsAttention,remito_review:pendingRemitoReview,activated:isDriverActivated,programmed:isProgrammedService,chained:s=>Boolean(window.AuxEngancheClip?.isChained(s.service_id))};
const view=()=>S.view==='active'?window.AuxServiciosVista||null:null;
function matchesStatus(s,status){if(status==='all')return true;if(status==='inbound')return false;if(view()?.esPestana(status))return view().enPestana(s,status);if(DETAIL_STATUS[status])return DETAIL_STATUS[status](s);return(S.view==='history'||!isDriverActivated(s))&&normalizedStatus(s.status)===status;}
function filtered(ignoreStatus=false,skip=''){const terms=normalizeServiceSearch(S.query).split(/\s+/).filter(Boolean);return sourceRows().filter(s=>(ignoreStatus||matchesStatus(s,S.status))&&(skip==='company'||S.company==='all'||String(s.company_id)===String(S.company))&&(skip==='driver'||driverMatches(s,S.driverFilter))&&(skip==='truck'||truckMatches(s,S.truckFilter))&&(S.view!=='history'||!window.AuxFilters||window.AuxFilters.inPeriod(S.periodSel,s.scheduled_for))&&(!viaActive()||window.AuxPedidosEntrantes.viaDe(s)===viaActive())&&serviceMatchesSearch(s,terms));}
/* Pedidos del portal (pedidos-entrantes-v1.js): van en la misma tabla, primeros y del que más espera al más nuevo, pero no son servicios
   todavía. Por eso no entran en filtered(), que alimenta el mapa, los totales y las acciones. */
const viaActive=()=>S.view==='active'&&window.AuxPedidosEntrantes?.viaDe?S.viaFilter||'':'';
const viaOptions=()=>S.view==='active'&&window.AuxPedidosEntrantes?.viasDisponibles?.(activeServices())||[];
function inboundOrders(ignoreStatus=false){const P=window.AuxPedidosEntrantes;if(!P?.lista||S.view!=='active'||S.driverFilter||S.truckFilter||!view())return[];const terms=normalizeServiceSearch(S.query).split(/\s+/).filter(Boolean);const list=P.lista().filter(p=>(S.company==='all'||String(p.company_id)===String(S.company))&&(!viaActive()||p.portal===viaActive())&&(!terms.length||terms.every(t=>normalizeServiceSearch(P.textoBusqueda(p)).includes(t))));return ignoreStatus?list:view().pedidosDe(list,S.status);}
/* Historial: pestañas por estado. En la mesa activa, las cinco de servicios-vista-v1.js. */
const STATUS_TABS={active:[['all','Todos'],['attention','Atención'],['remito_review','Remitos a revisar'],['activated','Activados'],['programmed','Programados'],['pending','Sin asignar'],['assigned','Asignados'],['at_origin','Arribados'],['chained','Enganchados']],history:[['all','Todos'],['completed','Finalizados'],['cancelled','Anulados'],['chained','Enganchados']]};
function statusOptions(){const rows=filtered(true),groups=view()?.contar(rows,[]).filter(x=>!['all','inbound'].includes(x.key))||[],taken=new Set(groups.map(x=>x.key));const detail=STATUS_TABS[S.view==='history'?'history':'active'].filter(([k])=>!taken.has(k)).filter(([k])=>k!=='cancelled'||S.moduleConfig.workflow.show_cancelled_in_history!==false).map(([key,label])=>({key,label,n:rows.filter(s=>matchesStatus(s,key)).length})).filter(x=>x.key!=='chained'||x.n||S.status==='chained');return[detail[0],...groups,...detail.slice(1)];}
/* Mismas pestañas con otro número o elegida: se cambian en el lugar, sin rehacerlas ni perder el foco. */
function patchTabs(el,html){const now=[...el.querySelectorAll('[data-os-tab]')];if(!now.length||typeof document.createElement!=='function')return false;const t=document.createElement('template');t.innerHTML=html;const next=[...(t.content?.children||[])];if(next.length!==now.length||next.some((b,i)=>b.dataset.osTab!==now[i].dataset.osTab))return false;next.forEach((b,i)=>{const a=now[i];if(a.className!==b.className)a.className=b.className;if(b.hasAttribute('aria-current'))a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');if(a.innerHTML!==b.innerHTML)a.innerHTML=b.innerHTML;});el.__html=html;return true;}
function renderTabs(){const el=document.getElementById('os-status-tabs');if(el){const html=view()?view().pestanas(filtered(true),inboundOrders(true),S.status):statusOptions().map(({key,label,n})=>`<button type="button" data-os-tab="${key}" class="${S.status===key?'active':''}" onclick="filtrarEstadoServicios('${key}')"><span>${esc(label)}</span><b>${n}</b></button>`).join('');if(el.__html!==html&&!patchTabs(el,html)){const focus=el.contains(document.activeElement)?document.activeElement.dataset.osTab:'';el.innerHTML=html;el.__html=html;if(focus)el.querySelector(`[data-os-tab="${focus}"]`)?.focus({preventScroll:true});}}syncViewChrome();}
/* Lo editado en el servicio manda (esté o no firmado el remito); lo del remito sólo completa lo que el servicio no tiene.
   Lo que cargó el chofer se sigue viendo en «Remito firmado · Ver». */
const svcFirst=(...v)=>{for(const x of v)if(x!=null&&String(x).trim()!=='')return x;return'';};
/* Km como los factura la prestadora: con «Kilómetros enteros» en Parámetros, asfalto y ripio redondeados por separado (km-rounding-v1.js). */
function serviceKm(s){const base=num(svcFirst(num(s.estimated_distance_km)||null,s.remito_km_reales)),R=window.AuxiliosKmRounding;if(!R||R.modeFor(s.company_id,s.scheduled_for)!=='nearest_integer')return base;return R.apply('nearest_integer',s.estimated_asphalt_km,s.estimated_gravel_km,base).total;}
/* Calle, localidad y provincia salen del mismo separador que el Excel (address-parts-v1.js). */
function locationParts(s,kind){const remitoKey=kind==='origin'?'remito_origin':kind==='destination'?'remito_destination':null,raw=String(svcFirst(s[`${kind}_formatted_address`],s[kind],remitoKey&&s[remitoKey])).trim(),parsed=window.AuxiliosAddress?.parse(raw)||{street:raw,locality:'',province:''},address=String(s[`${kind}_address`]||parsed.street||'').trim();let locality=String(s[`${kind}_city`]||s[`${kind}_locality`]||parsed.locality||'').trim(),province=String(s[`${kind}_province`]||parsed.province||'').trim();if(locality&&province&&locality.toLowerCase()===province.toLowerCase()&&province!=='CABA')province='';return{address:address||'—',locality:locality||'—',province:province||'—',raw};}
function locationCell(s,kind){const detail=effectiveColumns().location_detail,p=locationParts(s,kind),rows=[];if(detail.address)rows.push(`<b title="${esc(p.raw||p.address)}">${esc(p.address)}</b>`);if(detail.locality)rows.push(`<small class="os-location-locality">${esc(p.locality)}</small>`);if(detail.province)rows.push(`<small class="os-location-province">${esc(p.province)}</small>`);return rows.length?`<div class="os-location-cell">${rows.join('')}</div>`:`<b>${esc(p.locality!=='—'?p.locality:p.address)}</b>`;}
/* Remito en la columna Estado: un emoji (monocromático, como el resto de la app) al lado del estado,
   con tres estados concretos (pendiente, en borrador, creado) y las excepciones. El nombre va en el
   globo y para lectores de pantalla; en el celular también se ve escrito. */
const REMITO_CHIP={not_started:['Remito pendiente','pending','⏳'],draft:['Remito en borrador','draft','📝'],submitted:['Remito creado','review','🧾'],approved:['Remito creado','ok','🧾'],observed:['Remito observado','review','⚠'],exception_requested:['Excepción solicitada','draft','❔'],exception_approved:['Excepción aprobada','ok','✔'],exception_rejected:['Excepción rechazada','review','✖']};
const REMITO_CHIP_HINT={not_started:'Todavía no hay remito',draft:'El chofer empezó el remito y todavía no lo firmó',submitted:'Firmado, falta revisarlo',approved:'Firmado y aprobado',observed:'Firmado, requiere correcciones'};
/* El remito del servicio en un ícono: lo usan la tabla activa y el Historial. */
function remitoChip(s){
  // Operador no recibe document_status en list_operator_services. La bandeja documental
  // completa y exitosa sí permite distinguir ausencia de remito de datos aún no cargados.
  const documentLabel=DOCUMENT_LABELS[s.document_status]||(!s.document_status&&s.remito_status==='borrador'?DOCUMENT_LABELS.draft:'')||(!s.document_status&&!s.remito_id&&s._documentConnectionLoaded?DOCUMENT_LABELS.not_started:'');
  const signed=hasSignedRemito(s),pending=pendingRemitoReview(s),preparing=window.AuxiliosServiceImprovements?.remitoNotice(s)||'';
  const docKey=signed?(s.document_status==='observed'?'observed':pending?'submitted':REMITO_CHIP[s.document_status]&&s.document_status!=='draft'&&s.document_status!=='not_started'?s.document_status:'approved'):DOCUMENT_LABELS[s.document_status]?s.document_status:documentLabel===DOCUMENT_LABELS.draft?'draft':documentLabel?'not_started':'';
  const [chipLabel,chipTone,chipEmoji]=REMITO_CHIP[docKey]||[documentLabel||'Remito creado','ok','🧾'],chipTitle=[chipLabel,REMITO_CHIP_HINT[docKey]].filter(Boolean).join(' · ');
  const chipInner=`<span class="os-remito-emoji" aria-hidden="true">${chipEmoji}</span><span class="os-remito-text">${esc(chipLabel)}</span>`;
  return signed?`<button type="button" class="os-document-state os-remito-ico is-action is-${chipTone} ${pending?'awaiting-review':''}" data-remito-state="${docKey}" data-ax-explica title="${esc(chipTitle)} · Abrir el remito firmado" aria-label="${esc(chipTitle)} · Abrir el remito firmado" onclick="event.stopPropagation();abrirRemitoFirmadoOperador('${s.service_id}')">${chipInner}</button>`:preparing?preparing:documentLabel?`<span class="os-document-state os-remito-ico is-${chipTone}" role="img" data-remito-state="${docKey||''}" data-ax-explica title="${esc(chipTitle)}" aria-label="${esc(chipTitle)}">${chipInner}</span>`:'';
}
function statusCell(s){
  if(isDriverActivated(s)&&!['completed','cancelled'].includes(s.status))return`<span class="os-status amber">Activado</span><small class="os-document-status">Pendiente de cierre administrativo</small><small class="os-activation-reason" data-ax-explica title="${esc(s.cancellation_reason_detail||s.cancellation_reason||'')}">${esc(({absent_or_not_towable:'Socio ausente / vehículo no apto',provider:'Baja de la Prestadora',us:'Baja informada por nosotros',other:'Otro motivo'})[s.cancellation_reason_code]||s.cancellation_reason||'Abrí el servicio para revisar la salida')}</small>`;
  const meta=statusMeta[normalizedStatus(s.status)]||statusMeta.pending;
  if(isProgrammedService(s))return`<span class="os-status programmed" data-ax-explica title="Para más adelante: el chofer lo ve en Programados">Programado</span><small class="os-document-status os-programmed-when">${meta.label} · ${esc(programmedWhen(s))}</small>`;
  const remito=remitoChip(s);
  return`<span class="os-status-line"><span class="os-status ${meta.tone}">${meta.label}</span>${remito}</span>${alertMarkup(s)}${isDriverActivated(s)?'<small class="os-document-status">Activado · '+(s.activation_billing==='non_billable'?'No facturable · Historial':s.activation_billing==='billable'?'Facturable · Facturación':'Sin decisión')+'</small>':''}`;
}
function customerCell(s){const plate=svcFirst(s.vehicle_plate,s.remito_vehicle_plate),model=svcFirst(s.vehicle_make_model,s.remito_vehicle_make_model),doc=svcFirst(s.customer_document,s.remito_customer_document),phone=svcFirst(s.customer_phone,s.remito_customer_phone),meta=[doc&&`DNI/CUIT ${doc}`,phone&&`Tel. ${phone}`].filter(Boolean).join(' · ');return`<b>${esc(plate||'Sin patente')}</b><small>${esc(model||'Sin marca / modelo')}</small>${meta?`<small class="os-remito-driver-data">${esc(meta)}</small>`:''}`;}
function amountDueCell(s){const hasPlanned=Object.prototype.hasOwnProperty.call(s,'customer_amount_due'),value=num(s.customer_amount_due),methods=Array.isArray(s.customer_payment_methods)?[...new Set(s.customer_payment_methods.filter(Boolean))]:[],paymentLabel=methods.map(method=>PAYMENT_METHOD_LABELS[method]||method).join(' · ');const reported=[['Peajes',s.remito_toll_count,s.remito_toll_total,s.remito_toll_payment_methods],['Excedentes',s.remito_excess_count,s.remito_excess_total,s.remito_excess_payment_methods]].filter(([,count,total])=>num(count)>0||num(total)>0).map(([label,,total,payments])=>`<small class="os-reported-charge"><span>${label} ${fmtMoney(total)}</span><span>${esc((Array.isArray(payments)?payments:[]).map(method=>PAYMENT_METHOD_LABELS[method]||method).join(' · ')||'Medio sin informar')}</span></small>`).join('');return`${hasPlanned?`<b class="${value>0?'os-amount-due':''}">${fmtMoney(value)}</b><small class="os-payment-method">${esc(paymentLabel||'Planificado')}</small>`:'<b class="os-muted-value">—</b>'}${reported?`<div class="os-reported-charges"><small>Informado por chofer</small>${reported}</div>`:''}`;}
/* Cola del chofer (varios servicios a la vez). Solo para choferes con el interruptor multi_service_v1. */
const driverDone=s=>s.remito_status==='firmado'||['submitted','approved','exception_approved'].includes(s.document_status);
const queueStarted=s=>Boolean(s.trip_started||s.trip_id)||['en_route','at_origin','loaded','at_destination'].includes(s.status);
function driverQueue(driverId){return S.services.filter(x=>x.driver_multi_service&&String(x.assigned_driver_id)===String(driverId)&&['assigned','en_route','at_origin','loaded','at_destination'].includes(x.status)&&!driverDone(x)).sort((a,b)=>(num(a.driver_queue_position)||1e9)-(num(b.driver_queue_position)||1e9)||String(a.scheduled_for||'').localeCompare(String(b.scheduled_for||'')));}
function queueInfo(s){if(!s?.driver_multi_service||!s.assigned_driver_id||driverDone(s)||!['assigned','en_route','at_origin','loaded','at_destination'].includes(s.status))return null;const q=driverQueue(s.assigned_driver_id);const i=q.findIndex(x=>String(x.service_id)===String(s.service_id));if(i<0||q.length<2)return null;const started=queueStarted(s),next=!started&&q.slice(0,i).every(queueStarted);return{pos:i+1,total:q.length,started,next,first:i===0||!q[i-1]||queueStarted(q[i-1]),last:i===q.length-1};}
function queueMarkup(s){const q=queueInfo(s);if(!q)return'';if(q.started)return`<div class="os-queue"><span class="os-queue-chip is-current">En curso · ${q.pos}º de ${q.total}</span></div>`;const up=q.first?'':`<button type="button" class="os-queue-move is-up" onclick="event.stopPropagation();moverColaServicio('${s.service_id}',-1)" aria-label="Subir en la cola" title="Subir en la cola">${ico('chevron-down')}</button>`;const down=q.last?'':`<button type="button" class="os-queue-move" onclick="event.stopPropagation();moverColaServicio('${s.service_id}',1)" aria-label="Bajar en la cola" title="Bajar en la cola">${ico('chevron-down')}</button>`;return`<div class="os-queue"><span class="os-queue-chip${q.next?' is-next':''}">En cola · ${q.pos}º${q.next?' · siguiente':''}</span>${up||down?`<span class="os-queue-moves">${up}${down}</span>`:''}</div>`;}
function driverQueueCount(s){if(!s?.driver_multi_service||!s.assigned_driver_id)return'';const n=driverQueue(s.assigned_driver_id).length;return n>1?`<small class="os-queue-count">${n} servicios</small>`:'';}
async function moveQueue(serviceId,direction){if(!['administracion','operador'].includes(role())||typeof _db==='undefined')return;const {data,error}=await _db.rpc('move_operator_service_queue_v1',{p_service_id:serviceId,p_direction:direction});if(error)return notify(error.message||'No se pudo cambiar el orden','error');if(data&&data.moved===false)return;await loadServices();}
/* Tercerizada: en Chofer y Móvil va el tercerizado (sólo el nombre; el operador no ve precios). */
function outsourcedCrewCell(s){const name=s.outsourced_provider_name;return`<b class="os-terc-name${name?'':' os-unassigned'}">${esc(name||(s._outsourcedNameUnavailable?'Nombre no disponible':'Sin elegir'))}</b><small class="os-terc-tag">Tercerizado</small>`;}
function crewValue(s,kind){
  const id=kind==='driver'?serviceDriverId(s):serviceTruckId(s);
  const name=kind==='driver'?svcFirst(s.driver_name,s.assigned_driver_name,driver(id)?.full_name):svcFirst(s.truck_label,truck(id)?.numero_interno,truck(id)?.plate);
  return {missing:!id&&!name,label:String(name||(id?(kind==='driver'?'Chofer asignado':'Móvil asignado'):(kind==='driver'?'Sin chofer':'Sin móvil')))};
}
function crewCell(s){
  if(s.logistics_type==='third_party')return outsourcedCrewCell(s);
  const d=crewValue(s,'driver'),m=crewValue(s,'mobile');
  return `${groupShows('driver')?`<b class="${d.missing?'os-unassigned':''}">${esc(d.label)}</b>${driverQueueCount(s)}`:''}${groupShows('mobile')?`<small class="os-crew-mobile${m.missing?' os-unassigned':''}">${esc(m.missing||/^m[oó]vil\b/i.test(m.label)?m.label:'Móvil '+m.label)}</small>`:''}`;
}
const routeContexts=new Map(),routeJobs=[];let routeReaders=0;
function routeContextKey(s){
  const date=new Date(s.scheduled_for),valid=Number.isFinite(date.getTime());
  if(!s.company_id||!s.scheduled_for||!valid)return '';
  return JSON.stringify([currentUserId()||role(),s.company_id,new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires'}).format(date)]);
}
function prepareRouteContext(s){
  const key=routeContextKey(s);if(!key)return {state:'error',message:'Falta la prestadora o la fecha del servicio.'};
  const existing=routeContexts.get(key);if(existing&&(existing.state==='pending'||Date.now()-existing.at<60000))return existing;
  if(typeof _db==='undefined')return {state:'error',message:'No se pudo consultar el recorrido.'};
  const entry={state:'pending',at:Date.now()};routeContexts.set(key,entry);
  routeJobs.push({key,entry,companyId:s.company_id,scheduledFor:new Date(s.scheduled_for).toISOString()});drainRouteJobs();
  return entry;
}
function drainRouteJobs(){
  while(routeReaders<3&&routeJobs.length){
    const job=routeJobs.shift();routeReaders++;
    Promise.resolve().then(()=>_db.rpc('get_operator_service_context_v1',{p_company_id:job.companyId,p_scheduled_for:job.scheduledFor})).then(({data,error})=>{
      if(error)throw error;
      // Retain routing fields only, not prices, customer data or the editor state.
      Object.assign(job.entry,{state:'ready',data:{billing:{route_mode:data?.billing?.route_mode},bases:(data?.bases||[]).map(b=>({base_id:b.base_id,address:b.address,latitude:b.latitude,longitude:b.longitude})),services:(data?.services||[]).map(c=>({concept_id:c.concept_id,single_address:c.single_address}))}});
    }).catch(()=>Object.assign(job.entry,{state:'error',message:'No se pudo consultar el método de facturación. Actualizá la lista para reintentar.'})).finally(()=>{
      job.entry.at=Date.now();routeReaders--;refreshRouteControls();drainRouteJobs();
      if(routeContexts.size>300)for(const [key,value] of routeContexts){if(value.state!=='pending'){routeContexts.delete(key);break;}}
    });
  }
}
function routeCoordinate(lat,lng){
  const present=x=>x!==null&&x!==undefined&&String(x).trim()!=='';
  return present(lat)&&present(lng)&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lng))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lng))<=180?`${Number(lat)},${Number(lng)}`:'';
}
function billingRoute(s,context){
  const mode=context?.billing?.route_mode,labels={base_origin_destination_base:'Base → Origen → Destino → Base',base_origin:'Base → Origen',origin_destination:'Origen → Destino'};
  if(!labels[mode])return {message:mode==='manual'?'Kilometraje manual: no hay un recorrido automático de facturación.':'La prestadora no tiene un método de recorrido configurado.'};
  const point=kind=>{const p=locationParts(s,kind),value=routeCoordinate(s[`${kind}_lat`],s[`${kind}_lng`])||String(p.raw||p.address||'').trim();return value==='—'?'':value;};
  const origin=point('origin'),single=context.services?.find(c=>String(c.concept_id)===String(s.primary_concept_id||s.category_id))?.single_address===true,destination=single?origin:point('destination');
  const b=context.bases?.find(b=>String(b.base_id)===String(s.billing_base_id||s.branch_id)),base=b?(routeCoordinate(b.latitude,b.longitude)||String(b.address||'').trim()):'';
  let points=mode==='base_origin'?[base,origin]:mode==='origin_destination'?[origin,destination]:[base,origin,destination,base];
  if(points.some(p=>!p))return {message:'Falta una ubicación necesaria para el recorrido de facturación. Revisá la base, el origen y el destino.'};
  const url=new URL('https://www.google.com/maps/dir/');url.searchParams.set('api','1');url.searchParams.set('origin',points[0]);url.searchParams.set('destination',points.at(-1));url.searchParams.set('travelmode','driving');
  if(points.length>2)url.searchParams.set('waypoints',points.slice(1,-1).join('|'));
  return url.href.length<=2048?{href:url.href,label:labels[mode]}:{message:'Las direcciones son demasiado largas para abrir el recorrido.'};
}
function routeControl(s,menu=false){
  const context=prepareRouteContext(s),route=context.state==='ready'?billingRoute(s,context.data):{message:context.state==='pending'?'Consultando el recorrido de facturación…':context.message};
  const common=`data-os-route-service="${esc(s.service_id)}" data-os-route-menu="${menu?'1':'0'}"`,label='Ver recorrido';
  if(route.href)return `<a ${common} ${menu?'role="menuitem"':'class="os-map-link"'} href="${esc(route.href)}" target="_blank" rel="noopener noreferrer" title="${esc(label+' · '+route.label)}" aria-label="${label}" onclick="event.stopPropagation();if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();abrirRecorridoServicio(this.dataset.osRouteService,this);}">${ico('map')}${menu?label:''}</a>`;
  return menu?`<button ${common} type="button" role="menuitem" disabled data-ax-explica title="${esc(route.message)}">${ico('map')}${label}</button>`:`<span ${common} class="os-map-link is-unavailable" role="img" aria-label="${esc(route.message)}" data-ax-explica title="${esc(route.message)}">${ico('map')}</span>`;
}
function refreshRouteControls(){
  for(const el of document.querySelectorAll('[data-os-route-service]')){const s=service(el.dataset.osRouteService);if(s){const html=routeControl(s,el.dataset.osRouteMenu==='1');if(el.outerHTML!==html)el.outerHTML=html;}}
}
let nativeRouteModuleJob=null;
async function openNativeRoute(id,opener){
  if(!canRead())return;closeRowMenu();
  try{
    if(!nativeRouteModuleJob){
      const version=src=>typeof versionedAuxiliosAsset==='function'?versionedAuxiliosAsset(src):src;
      const styleJob=new Promise((resolve,reject)=>{let link=document.getElementById('service-route-map-css');if(link?.sheet)return resolve();if(!link){link=document.createElement('link');link.id='service-route-map-css';link.rel='stylesheet';link.href=version('/service-route-map.css');document.head.appendChild(link);}link.onload=resolve;link.onerror=()=>{link.remove();reject(Error('No se pudo cargar el visor de recorrido.'));};});
      const scriptJob=window.ServiceRouteMap?Promise.resolve():loadAuxiliosModule('service-route-map-js','/service-route-map.js');
      nativeRouteModuleJob=Promise.all([styleJob,scriptJob]).catch(error=>{nativeRouteModuleJob=null;throw error;});
    }
    await nativeRouteModuleJob;await window.ServiceRouteMap.open(id,opener);
  }catch{notify('No se pudo cargar el visor. Reintentá; también podés abrir el enlace en otra pestaña.','error');}
}
window.abrirRecorridoServicio=openNativeRoute;
function routeCell(s){
  const detail=effectiveColumns().location_detail;
  const places=['origin','destination'].filter(groupShows).map(kind=>{
    const p=locationParts(s,kind),label=kind==='origin'?'Origen':'Destino';
    const parts=[detail.address&&p.address!=='—'&&p.address,detail.locality&&p.locality!=='—'&&p.locality,detail.province&&p.province!=='—'&&p.province].filter(Boolean);
    const text=[...new Set(parts)].join(' · ')||'Sin detalle visible';
    return {kind,label,text,full:detail.address?(p.raw||p.address):text};
  });
  const lines=places.map(p=>`<div class="os-route-line"><span class="os-hist-place ${p.kind==='origin'?'from':'to'}" title="${esc(p.full)}"><i aria-hidden="true"></i><span class="os-route-text">${esc(p.text)}</span></span></div>`).join('');
  return `<div class="os-compact-route"><div class="os-hist-route">${lines}${groupShows('km')?`<small>${serviceKm(s).toLocaleString('es-AR')} km</small>`:''}</div>${routeControl(s)}</div>`;
}
function serviceActionsCell(s){
  const reference=s.service_order_number||s.service_number||'';
  return `<button type="button" class="os-more" data-os-menu="${s.service_id}" aria-label="Más acciones ${esc(reference)}" aria-haspopup="menu" aria-expanded="false" onclick="abrirMenuServicio(event,'${s.service_id}')">${ico('ellipsis')}</button>`;
}
function cell(key,s){if(key==='code')return`<b class="os-service-code">${esc(s.service_order_number||s.service_number||'—')}</b>`;if(key==='datetime')return`<b>${fmtDay(s.scheduled_for)}</b><small class="os-scheduled-time">${fmtTime(s.scheduled_for)}</small>`;if(key==='arrival')return`<b>${fmtTime(s.arrived_at||s.estimated_arrival_at)}</b>`;if(key==='finish')return`<b>${fmtTime(s.completed_at||s.estimated_finish_at)}</b>`;if(key==='provider')return`<b>${esc(s.company_name||company(s.company_id)?.trade_name||company(s.company_id)?.legal_name||'—')}</b>`;if(key==='base')return`<b>${esc(s.billing_base_name||'—')}</b>`;if(key==='type'){const name=s.concept_name||concept(s.primary_concept_id)?.name;return name?`<span class="os-type-pill" title="${esc(name)} · Abrir el servicio">${esc(name)}</span>`:'<b class="os-muted-value">—</b>';}if(key==='origin')return locationCell(s,'origin');if(key==='destination')return locationCell(s,'destination');if(key==='client')return customerCell(s);if(key==='km')return`<b>${serviceKm(s).toLocaleString('es-AR')} km</b>`;if((key==='driver'||key==='mobile')&&s.logistics_type==='third_party')return outsourcedCrewCell(s);if(key==='driver')return`<b class="${s.driver_name||s.assigned_driver_id?'':'os-unassigned'}">${esc(s.driver_name||driver(s.assigned_driver_id)?.full_name||'Sin asignar')}</b>`+driverQueueCount(s);if(key==='delay')return`<b>${num(s.granted_delay_minutes)>0?`${num(s.granted_delay_minutes)} min`:'—'}</b>`;if(key==='mobile')return`<b class="${s.truck_label||s.assigned_truck_id?'':'os-unassigned'}">${esc(s.truck_label||truck(s.assigned_truck_id)?.numero_interno||truck(s.assigned_truck_id)?.plate||'Sin asignar')}</b>`;if(key==='status')return statusCell(s)+queueMarkup(s);if(key==='amount_due')return amountDueCell(s);if(key==='actions')return`<button type="button" class="os-more" data-os-menu="${s.service_id}" aria-label="Más acciones" aria-haspopup="menu" aria-expanded="false" onclick="abrirMenuServicio(event,'${s.service_id}')">${ico('ellipsis')}</button>`;return'';}
/* Historial: columnas compactas. Cada grupo junta columnas que se leen juntas (Fecha + Arribo + Fin, Prestadora + Base,
   Origen + Destino + Km, Chofer + Móvil) y aparece donde iba la primera visible del grupo. Se respeta lo que cada uno
   eligió mostrar en Personalizar columnas: si un dato está oculto, no aparece dentro del grupo. */
const HISTORY_GROUPS={when:['datetime','arrival','finish'],company:['provider','base'],route:['origin','destination','km'],crew:['driver','mobile']};
const HISTORY_GROUP_OF=Object.fromEntries(Object.entries(HISTORY_GROUPS).flatMap(([g,keys])=>keys.map(k=>[k,g])));
const HISTORY_LABELS={when:'Fecha',company:'Prestadora',route:'Recorrido',crew:'Chofer / Móvil'};
function baseColumns(){const c=effectiveColumns();return c.column_order.filter(k=>c.column_visibility[k]);}
/* Vista Compacta (por defecto): agrupa columnas. Vista Amplia: una columna por dato. Se elige en Personalizar columnas. */
function columns(){
  const base=baseColumns();
  if(S.view==='history'){const at=base.includes('base')?base.indexOf('base'):base.includes('provider')?base.indexOf('provider'):base.indexOf('code');base.splice(at<0?0:at+1,0,'history_tolls');}
  // Derived display column: keep persisted company/user column schemas unchanged.
  if(effectiveColumns().density==='wide'){const index=base.indexOf('actions');base.splice(index<0?base.length:index,0,'maps');return base;}
  const out=[];for(const k of base){const g=HISTORY_GROUP_OF[k];if(!g){out.push(k);continue;}if(!out.includes(g))out.push(g);}
  if(!out.includes('route')){const index=out.indexOf('actions');out.splice(index<0?out.length:index,0,'maps');}
  return out;
}
function groupShows(k){return baseColumns().includes(k);}
/* Grouping does not make an individually hidden column visible again. */
function historyCell(g,s){
  const show=groupShows;
  if(g==='when'){const arr=s.arrived_at||s.estimated_arrival_at,fin=s.completed_at||s.estimated_finish_at,times=[show('arrival')&&arr&&`Arribo ${fmtTime(arr)}`,show('finish')&&fin&&`Fin ${fmtTime(fin)}`].filter(Boolean).join(' · ');return`${show('datetime')?`<b>${fmtDay(s.scheduled_for)}</b><small class="os-scheduled-time">${fmtTime(s.scheduled_for)}</small>`:''}${times?`<small class="os-hist-times">${esc(times)}</small>`:''}`;}
  if(g==='company')return`${show('provider')?cell('provider',s):''}${show('base')&&s.billing_base_name&&s.billing_base_name!=='—'?`<small>${esc(s.billing_base_name)}</small>`:''}`;
  if(g==='route')return routeCell(s);
  if(g==='crew')return crewCell(s);
  return '';
}
const columnLabel=k=>k==='history_tolls'?'Peajes':k==='maps'?'Recorrido':HISTORY_LABELS[k]||COLUMN_LABELS[k]||k;
const columnCell=(k,s)=>{
  if(k==='history_tolls')return s.historyTolls===undefined?'<span class="os-muted os-tolls-loading">Cargando peajes…</span>':window.AuxiliosHistoryTolls?.render(s.historyTolls,{compact:true})||'<span class="os-muted">Peajes no disponibles</span>';
  if(k==='actions')return serviceActionsCell(s);
  if(k==='maps')return routeControl(s);
  if(['driver','mobile'].includes(k)&&s.logistics_type!=='third_party'){const v=crewValue(s,k);return `<b class="${v.missing?'os-unassigned':''}">${esc(v.label)}</b>`+(k==='driver'?driverQueueCount(s):'');}
  return HISTORY_GROUPS[k]?historyCell(k,s):cell(k,s);
};
/* Orden por columna (ui/table-sort-v1.js): tocar el título ordena; por defecto, fecha del más reciente al más viejo.
   Cada columna —o grupo de columnas del Historial— ordena por un dato. Activos e Historial recuerdan su orden por separado. */
const STATUS_STEP={pending:1,assigned:2,at_origin:3,completed:4,cancelled:5};
const sortPlace=(s,kind)=>{const p=locationParts(s,kind);return[p.locality,p.address].filter(v=>v&&v!=='—').join(' ')||null;};
const sortCrew=(s,kind)=>{if(s.logistics_type==='third_party')return s.outsourced_provider_name||null;const v=crewValue(s,kind);return v.missing?null:v.label;};
const SORT_FIELDS={
  priority:{label:'Prioridad',type:'number',words:{asc:'lo urgente primero',desc:'lo urgente al final'},get:s=>window.AuxServiciosVista?.prioridad(s)},
  date:{label:'Fecha',type:'date',get:s=>s.scheduled_for},
  due:{label:'Demora restante',type:'number',words:{asc:'lo que vence antes primero',desc:'lo que vence después primero'},get:s=>window.AuxServiciosVista?.relojDe(s)||null},
  code:{label:'Código',type:'text',get:s=>s.service_order_number||s.service_number},
  arrival:{label:'Arribo',type:'date',get:s=>s.arrived_at||s.estimated_arrival_at},
  finish:{label:'Fin',type:'date',get:s=>s.completed_at||s.estimated_finish_at},
  provider:{label:'Prestadora',type:'text',get:s=>s.company_name||company(s.company_id)?.trade_name||company(s.company_id)?.legal_name},
  base:{label:'Base',type:'text',get:s=>s.billing_base_name},
  type:{label:'Tipo',type:'text',get:s=>s.concept_name||concept(s.primary_concept_id)?.name},
  origin:{label:'Origen',type:'text',get:s=>sortPlace(s,'origin')},
  destination:{label:'Destino',type:'text',get:s=>sortPlace(s,'destination')},
  /* La columna Cliente muestra la patente y el vehículo: ordena por lo que se ve. */
  client:{label:'Cliente (patente)',type:'text',get:s=>svcFirst(s.vehicle_plate,s.remito_vehicle_plate)},
  customer:{label:'Cliente',type:'text',get:s=>svcFirst(s.customer_name,s.remito_customer_name)},
  vehicle:{label:'Vehículo',type:'text',get:s=>svcFirst(s.vehicle_make_model,s.remito_vehicle_make_model)},
  km:{label:'Km',type:'number',get:s=>serviceKm(s)||null},
  driver:{label:'Chofer',type:'text',get:s=>sortCrew(s,'driver')},
  mobile:{label:'Móvil',type:'text',get:s=>sortCrew(s,'mobile')},
  delay:{label:'Demora',type:'number',get:s=>num(s.granted_delay_minutes)||null},
  status:{label:'Estado',type:'number',words:{asc:'por etapa (sin asignar primero)',desc:'por etapa (finalizados primero)'},get:s=>isDriverActivated(s)&&!['completed','cancelled'].includes(s.status)?3.5:STATUS_STEP[normalizedStatus(s.status)]},
  amount_due:{label:'Por cobrar',type:'number',get:s=>Object.prototype.hasOwnProperty.call(s,'customer_amount_due')?num(s.customer_amount_due):null}
};
/* Columna (o grupo) → dato por el que ordena. Recorrido ordena por km si se muestran, si no por origen. Peajes, Mapa y Acciones no ordenan. */
const SORT_FIELD_OF={code:'code',datetime:'date',when:'date',arrival:'arrival',finish:'finish',provider:'provider',company:'provider',base:'base',type:'type',origin:'origin',destination:'destination',client:'client',km:'km',route:'km',driver:'driver',crew:'driver',mobile:'mobile',delay:'delay',status:'status',amount_due:'amount_due'};
const sortFieldOf=k=>k==='route'?(groupShows('km')?'km':'origin'):SORT_FIELD_OF[k];
const SORTERS={};
function sorter(){const T=window.AuxiliosTableSort;if(!T)return null;const V=view(),id=S.view==='history'?'servicios.historial':V?'servicios.mesa':'servicios.activos';return SORTERS[id]||(SORTERS[id]=T.create({id,fields:SORT_FIELDS,defaultKey:V?'priority':'date',defaultDir:V?'asc':'desc',defaultLabel:V?'por prioridad':'por fecha',onChange:()=>{S.historyPage=1;renderServices();}}));}
const sortServices=rows=>sorter()?.apply(rows)||rows;
function renderTableHeader(){const h=document.getElementById('os-table-head');if(!h)return;const so=sorter();const table=h.closest('table'),cls=view()?view().claseTabla():'os-table';if(table.className!==cls)table.className=cls;window.AuxServiciosAnchos?.aplicar(!!view());const html=view()?view().encabezado(so):columns().map(k=>{const cls=`col-${k} ${k==='actions'?'actions':''}`.trim(),field=sortFieldOf(k);return so&&field?so.th(field,columnLabel(k),{className:cls}):`<th class="${cls}">${esc(columnLabel(k))}</th>`;}).join('');if(h.__html===html&&h.firstElementChild===h.__first)return;h.innerHTML=html;h.__html=html;h.__first=h.firstElementChild;}
function renderSortMobile(){const slot=document.getElementById('os-sort-slot'),so=sorter();if(!slot)return;const html=so?so.mobile({keys:view()?view().camposOrden():columns().map(sortFieldOf).filter(Boolean)}):'';if(slot.dataset.html!==html){slot.dataset.html=html;slot.innerHTML=html;}}
function row(s){return`<tr data-service-id="${s.service_id}" class="${[pendingRemitoReview(s)&&'os-remito-awaiting-review',(a=>a&&`os-alert-${a.kind} os-alert-${a.level}`)(serviceAlert(s))].filter(Boolean).join(' ')}" onclick="${S.view==='history'&&window.AuxiliosHistoryDetail?`abrirDetalleHistorial('${s.service_id}')`:`verServicioOperador('${s.service_id}')`}">${columns().map(k=>`<td class="col-${k} ${k==='actions'?'actions':''}" data-label="${esc(columnLabel(k))}">${columnCell(k,s)}</td>`).join('')}</tr>`;}
function intakeLocation(i,kind){return i[`${kind}_formatted_address`]||i[kind]||'—'}
function intakeState(i){if(i.driver_activated)return{kind:'Activado',label:'Activado sin servicio',tone:'ready',ready:true};if(i.document_status==='submitted')return{kind:i.client_kind==='particular'?'Particular':'Prestadora',label:'Remito firmado',tone:'ready',ready:true};return{kind:i.client_kind==='particular'?'Particular':i.client_kind==='prestadora'?'Prestadora':'Sin definir',label:'Esperando firma',tone:'waiting',ready:false};}
const intakeMoney=v=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0}).format(num(v));
function intakeCharges(i){const tolls=num(i.toll_total),extras=num(i.excess_total),parts=[num(i.toll_count)?`${num(i.toll_count)} peaje${num(i.toll_count)===1?'':'s'}`:'',num(i.excess_count)?`${num(i.excess_count)} excedente${num(i.excess_count)===1?'':'s'}`:''].filter(Boolean);if(i.client_kind==='particular'&&num(i.agreed_amount))return`<b>${esc(intakeMoney(i.agreed_amount))}</b><small>Acordado${parts.length?' · '+esc(parts.join(' · ')):''}</small>`;if(tolls+extras>0)return`<b>${esc(intakeMoney(tolls+extras))}</b><small>${esc(parts.join(' · '))}</small>`;return'<small>Sin cargos</small>';}
/* Servicios con los que se puede asociar un ingreso: los del mismo chofer y móvil sin remito, y los Pendientes sin chofer
   (al vincular se le asignan al chofer y móvil del ingreso). Lo usan la fila de la cola y la ventana de asociar. */
function intakeCandidates(intake){const assigned=S.services.filter(s=>['assigned','at_origin'].includes(s.status)&&!s.remito_id&&String(s.assigned_driver_id)===String(intake.driver_id)&&String(s.assigned_truck_id)===String(intake.truck_id));const pending=S.services.filter(s=>s.status==='pending'&&!s.remito_id&&!s.assigned_driver_id).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));return{assigned,pending,candidates:[...assigned,...pending]};}
/* El mejor servicio posible para el ingreso (2 o más criterios coinciden), o null. */
function intakeBestMatch(intake){if(intake.driver_activated||!window.AuxiliosIntakeMatch)return null;const {candidates}=intakeCandidates(intake);if(!candidates.length)return null;return window.AuxiliosIntakeMatch.rank(intake,candidates).find(r=>r.recommended)||null;}
/* «hace 5 min», «hace 3 h», «hace 1 d 4 h». Pasadas 24 h se marca como demorado. */
const INTAKE_LATE_MS=24*60*60*1000;
function intakeAge(i,now=Date.now()){const t=new Date(i.received_at||i.created_at).getTime();if(!Number.isFinite(t))return{label:'',late:false,ms:0};const ms=Math.max(0,now-t),min=Math.floor(ms/60000),h=Math.floor(min/60),d=Math.floor(h/24);const label=min<1?'recién':min<60?`hace ${min} min`:h<24?`hace ${h} h`:`hace ${d} d${h%24?' '+(h%24)+' h':''}`;return{label,late:ms>=INTAKE_LATE_MS,ms};}
/* Recorrido corto: la localidad de la dirección de Google (o lo que anotó el chofer). La dirección completa va en el title. */
function intakePlace(i,kind){const full=intakeLocation(i,kind);if(full==='—')return{short:'Sin dato',full:''};const p=window.AuxiliosAddress?.parse?.(full)||{};const short=p.locality&&p.locality!=='CABA'?p.locality:p.locality==='CABA'?(p.street?p.street.split(',')[0]+', CABA':'CABA'):(i[kind]&&String(i[kind]).length<=40?i[kind]:full);return{short:String(short||full),full};}
/* Cola: primero los que se pueden resolver, del que más espera al más nuevo; abajo los que esperan la firma del chofer. */
function intakeQueue(intakes){const byAge=(a,b)=>String(a.received_at||a.created_at||'').localeCompare(String(b.received_at||b.created_at||''));const ready=intakes.filter(i=>intakeState(i).ready).sort(byAge),waiting=intakes.filter(i=>!intakeState(i).ready).sort(byAge);return{ready,waiting};}
/* Historial por páginas: 25 servicios por página. Se vuelve a la 1 al cambiar filtros, búsqueda o pestaña. */
const HISTORY_PAGE_SIZE=25;
function serviceListFilters(){
  const result=[];
  if(S.status!=='all'&&!view()?.esPestana(S.status))result.push({key:'status',label:'Estado: '+({attention:'Atención',remito_review:'Remitos a revisar',activated:'Activados',programmed:'Programados',chained:'Enganchados'}[S.status]||statusMeta[S.status]?.label||S.status)});
  if(S.query.trim())result.push({key:'query',label:'Búsqueda: '+S.query.trim()});
  if(S.company!=='all')result.push({key:'company',label:'Prestadora: '+(company(S.company)?.trade_name||company(S.company)?.legal_name||'Seleccionada')});
  if(S.driverFilter)result.push({key:'driver',label:'Chofer: '+(driver(S.driverFilter)?.full_name||driver(S.driverFilter)?.name||'Seleccionado')});
  if(S.truckFilter){const t=truck(S.truckFilter);result.push({key:'truck',label:'Móvil: '+([t?.numero_interno,t?.plate].filter(Boolean).join(' · ')||'Seleccionado')});}
  if(viaActive())result.push({key:'via',label:'Vía: '+window.AuxPedidosEntrantes.viaTexto(viaActive())});
  if(S.view==='history'&&!isDefaultPeriod(S.periodSel))result.push({key:'period',label:'Período: '+(window.AuxFilters?.describePeriod(S.periodSel,'Todas las fechas')?.titulo||S.periodSel.mes||'Personalizado')});
  return result;
}
function removeServiceListFilter(key){
  if(key==='all'){S.status='all';clearFilters();}
  else if(key==='filters')clearFilters();
  else if(key==='status'){S.status='all';renderServices();}
  else if(key==='query'){S.query='';const q=document.getElementById('os-q');if(q)q.value='';renderServices();}
  else if(['company','driver','truck','via','period'].includes(key))onFilterChange(key,key==='period'?defaultHistoryPeriod():'');
  else return;
  const focus=key==='status'?document.querySelector('#os-status-tabs button.active'):document.querySelector('#os-filter-slots [data-auxf="'+key+'"] [data-auxf-open]');
  (focus||document.getElementById('os-q'))?.focus({preventScroll:true});
}
function renderServiceResults(total,shown){
  const wrap=document.querySelector('#screen-operaciones .os-table-wrap');if(!wrap)return;
  let summary=document.getElementById('os-results-summary');
  if(!summary){
    summary=document.createElement('section');summary.id='os-results-summary';summary.className='os-results-summary';summary.setAttribute('aria-label','Resultado de la búsqueda y filtros aplicados');
    summary.innerHTML='<div class="os-results-line"><p class="os-results-count" role="status" aria-live="polite" aria-atomic="true"></p></div><div class="os-filter-chips" role="group" aria-label="Filtros aplicados"></div><div id="os-sort-slot" class="os-sort-slot"></div>';
    wrap.before(summary);
    summary.addEventListener('click',event=>{const button=event.target.closest('[data-os-remove-filter]');if(button)removeServiceListFilter(button.dataset.osRemoveFilter);});
  }
  const filters=serviceListFilters();
  const first=total?((S.view==='history'?(S.historyPage||1)-1:0)*HISTORY_PAGE_SIZE)+1:0;
  const label=shown<total?`${first}–${first+shown-1} de ${total} resultados`:`${total} ${total===1?'servicio':'servicios'}`;
  const count=summary.querySelector('.os-results-count'),text=label;
  if(count.textContent!==text)count.textContent=text;
  
  const chips=summary.querySelector('.os-filter-chips'),html=filters.map(f=>`<button type="button" class="os-filter-chip" data-os-remove-filter="${f.key}" aria-label="${esc('Quitar filtro '+f.label)}"><span>${esc(f.label)}</span>${ico('x')}</button>`).join('')+(filters.length>1?'<button type="button" class="os-filter-chip is-todos" data-os-remove-filter="filters"><span>Limpiar todo</span></button>':'');
  const filterKey=JSON.stringify(filters);
  if(chips.dataset.filters!==filterKey){chips.dataset.filters=filterKey;chips.innerHTML=html;}
  chips.hidden=!filters.length;
  const empty=document.getElementById('os-empty');
  if(empty&&!total){
    const other=S.status!=='all'&&view()?.esPestana(S.status)?view().vacio(S.status,filtered(true).length+inboundOrders(true).length,filters.length>0):null;
    empty.innerHTML=other&&(other.boton||!filters.length)?`<div class="os-empty-help">${ico(other.boton?'search':'circle-check')}<h3>${esc(other.titulo)}</h3><p>${esc(other.texto)}</p>${other.boton?`<button type="button" class="btn btn-ghost" onclick="filtrarEstadoServicios('all')">${esc(other.boton)}</button>`:''}</div>`:filters.length?`<div class="os-empty-help">${ico('search')}<h3>No encontramos servicios con estos filtros</h3><p>Probá otra búsqueda o limpiá los filtros para ver todos los servicios.</p><button type="button" class="btn btn-ghost" data-os-empty-reset>Limpiar filtros</button></div>`:S.view==='history'&&S.historyLoading?`<div class="os-empty-help"><h3>Cargando historial…</h3></div>`:`<div class="os-empty-help">${ico('check')}<h3>${S.view==='history'?'No hay servicios cerrados en '+esc(window.AuxFilters?.describePeriod(S.periodSel,'Todas las fechas')?.titulo||'este período'):'No hay servicios activos'}</h3><p>${S.view==='history'?'Elegí otro mes en Período para ver servicios anteriores.':'Los nuevos servicios aparecerán en esta lista.'}</p></div>`;
    empty.querySelector('[data-os-empty-reset]')?.addEventListener('click',()=>removeServiceListFilter('all'));
  }
}
function historyPageKey(){const so=sorter()?.state;return[S.view,S.status,S.query,S.company,S.driverFilter,S.truckFilter,JSON.stringify(S.periodSel||{}),so?so.key+':'+so.dir:''].join('|');}
function renderPager(total){const wrap=document.querySelector('#screen-operaciones .os-table-wrap');if(!wrap)return;let pager=document.getElementById('os-history-pager');if(S.view!=='history'||total<=HISTORY_PAGE_SIZE){if(pager)pager.hidden=true;return;}if(!pager){pager=document.createElement('nav');pager.id='os-history-pager';pager.className='os-pager';pager.setAttribute('aria-label','Páginas del historial');wrap.after(pager);pager.addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(!b||b.disabled)return;S.historyPage=Number(b.dataset.page);renderServices();document.querySelector('#screen-operaciones .os-table-wrap')?.scrollIntoView({block:'start',behavior:'smooth'});});}const pages=Math.ceil(total/HISTORY_PAGE_SIZE),cur=S.historyPage,from=(cur-1)*HISTORY_PAGE_SIZE+1,to=Math.min(total,cur*HISTORY_PAGE_SIZE);const nums=[...new Set([1,cur-1,cur,cur+1,pages])].filter(n=>n>=1&&n<=pages).sort((a,b)=>a-b);let last=0,btns='';for(const n of nums){if(n-last>1)btns+='<span class="os-pager-gap">…</span>';btns+=`<button type="button" data-page="${n}" class="${n===cur?'is-current':''}" ${n===cur?'aria-current="page"':''}>${n}</button>`;last=n;}pager.hidden=false;pager.innerHTML=`<span class="os-pager-info">${from}–${to} de ${total}</span><div class="os-pager-pages"><button type="button" data-page="${cur-1}" ${cur<=1?'disabled':''} aria-label="Página anterior">${ico('chevron-left')}</button>${btns}<button type="button" data-page="${cur+1}" ${cur>=pages?'disabled':''} aria-label="Página siguiente">${ico('chevron-right')}</button></div>`;}
/* Historial completo: list_operator_services trae como mucho los últimos 500/1000 servicios para la mesa activa.
   Los cerrados del período elegido se piden aparte (list_operator_service_history_v1, por tandas de 500) y se suman a
   S.services, así el detalle, los menús y los filtros siguen funcionando igual. Lo ya traído queda en S.historyRows. */
const HISTORY_CHUNK=500;
function withHistoryExtras(x,previous){const old=previous?.get(String(x.service_id));if(old&&old.historyTolls!==undefined&&x.historyTolls===undefined)x.historyTolls=old.historyTolls;return x;}
function mergeHistoryRows(){if(!S.historyRows.size)return;const ids=new Set(S.services.map(x=>String(x.service_id)));const docs=S.documentByService||new Map();for(const [id,x] of S.historyRows)if(!ids.has(id))S.services.push({...x,...(docs.get(id)||{}),_documentConnectionLoaded:!!S.documentsLoaded});}
/* Contador del ícono Historial: servicios cerrados del mes en curso (una consulta de 1 fila, como mucho una por minuto). */
async function refreshHistoryBadge(){
  const now=Date.now();if(!canRead()||S.badgeAt&&now-S.badgeAt<60000)return;S.badgeAt=now;
  const b=window.AuxFilters?.periodBounds?.(defaultHistoryPeriod());if(!b)return;
  try{const {data,error}=await _db.rpc('list_operator_service_history_v1',{p_from:b.start||null,p_to:b.end||null,p_limit:1,p_offset:0});if(error)return;const total=Number(data?.total);const el=document.getElementById('os-history-badge');if(!el||!Number.isFinite(total))return;el.textContent=total>999?'999+':String(total);el.hidden=false;const btn=document.getElementById('os-view-history');btn?.setAttribute('title',`Historial de servicios (${total} cerrados este mes)`);}catch(_){}
}
function historyRange(){const b=window.AuxFilters?.periodBounds(S.periodSel)||{start:null,end:null};return{from:b.start||null,to:b.end||null};}
/* Un rango ya traído cubre a otro si lo contiene ('' = sin límite). */
function historyCovered(r){return(S.historyRanges||[]).some(x=>(!x.from||(r.from&&r.from>=x.from))&&(!x.to||(r.to&&r.to<=x.to)));}
/* Lista liviana de Activos y remitos por ids: antes cada refresco bajaba 500 servicios y todos los remitos (~6 MB) para mostrar unos pocos.
   Si las funciones nuevas no están en la base, se usan las anteriores. */
const missingFn=e=>/function|schema cache|PGRST202/i.test(String(e?.message||e?.code||''));
async function fetchActiveServices(){
  const r=await _db.rpc('list_operator_active_services_v1',{p_limit:500});
  if(r.error&&missingFn(r.error)){S.lightLists=false;return _db.rpc('list_operator_services',{p_limit:500});}
  S.lightLists=true;return r;
}
async function fetchDocuments(ids){
  if(S.lightLists===false)return _db.rpc('list_operator_service_document_connections_v2');
  const out=[];
  for(let i=0;i<ids.length;i+=500){
    const r=await _db.rpc('list_operator_service_document_connections_v3',{p_service_ids:ids.slice(i,i+500)});
    if(r.error&&missingFn(r.error)){S.lightLists=false;return _db.rpc('list_operator_service_document_connections_v2');}
    if(r.error)return r;
    out.push(...(Array.isArray(r.data)?r.data:[]));
  }
  return{data:out,error:null};
}
function storeDocuments(ids,docs){
  const m=S.documentByService instanceof Map?S.documentByService:(S.documentByService=new Map());
  if(S.lightLists!==false)for(const id of ids)m.delete(String(id));
  for(const d of docs)m.set(String(d.service_id),d);
}
async function fetchHistory(range){
  const rows=[];
  for(let offset=0;;offset+=HISTORY_CHUNK){
    const {data,error}=await _db.rpc('list_operator_service_history_v1',{p_from:range.from,p_to:range.to,p_limit:HISTORY_CHUNK,p_offset:offset});
    if(error){
      /* Si la función todavía no está en la base, alcanza con el tope máximo de la lista general. */
      if(offset===0&&/function|schema cache|PGRST202/i.test(String(error.message||error.code||''))){const r=await _db.rpc('list_operator_services',{p_limit:1000});if(r.error)throw r.error;return(Array.isArray(r.data)?r.data:[]).filter(x=>['completed','cancelled'].includes(x.status));}
      throw error;
    }
    const items=Array.isArray(data?.items)?data.items:[];rows.push(...items);
    if(!data?.has_more||!items.length)break;
  }
  return rows;
}
async function loadHistory(){
  if(!canRead()||typeof _db==='undefined'||S.view!=='history')return;
  const range=historyRange(),key=`${range.from||''}|${range.to||''}`;
  if(historyCovered(range)||S.historyLoading===key)return;
  S.historyLoading=key;renderServices();
  try{
    const rows=await fetchHistory(range);{const ids=rows.map(r=>String(r.service_id)),res=await fetchDocuments(ids);if(res.error)throw res.error;storeDocuments(ids,Array.isArray(res.data)?res.data:[]);S.documentsLoaded=true;}const docs=S.documentByService||new Map(),previous=new Map(S.services.map(x=>[String(x.service_id),x]));
    for(const r of rows){const id=String(r.service_id),x=withHistoryExtras({...r,...(docs.get(id)||{}),_documentConnectionLoaded:!!S.documentsLoaded},previous);S.historyRows.set(id,x);const i=S.services.findIndex(y=>String(y.service_id)===id);if(i<0)S.services.push(x);else if(S.services[i].status===x.status)S.services[i]={...x,...S.services[i]};}
    await enrichOutsourcedNames(S.services);
    S.historyRanges=[...(S.historyRanges||[]),range];
  }catch(error){notify(error.message||'No se pudo cargar el historial','error');}
  finally{if(S.historyLoading===key)S.historyLoading=false;renderServices();}
}
/* Peajes sólo de la página que se ve (antes se pedían los de todos los servicios cerrados en cada recarga). */
let tollsJob=null;
async function loadPageTolls(rows){
  const missing=rows.filter(x=>x.historyTolls===undefined&&['completed','cancelled'].includes(x.status));
  if(!missing.length||tollsJob||!window.AuxiliosHistoryTolls?.enrichServices)return;
  tollsJob=window.AuxiliosHistoryTolls.enrichServices(missing,_db);
  try{await tollsJob;}finally{tollsJob=null;}
  if(S.view==='history')renderServices();
}
/* Línea de resumen del período: cuántos, cuántos finalizados/anulados y km. */
function renderHistoryStats(all){
  /* El resumen del período (cantidad, finalizados, anulados, km) se quitó: los conteos ya están en las pestañas y la paginación abajo. */
  const el=document.getElementById('os-history-stats');if(el)el.hidden=true;
  fitHistoryWrap();
}
/* El refresco de cada 30 s redibuja la tabla: quien la recorre con el teclado sigue parado en la misma fila. */
/* Preguntarle la posición a la tabla obliga a medir toda la pantalla: se anota cuando se mueve. */
function scrollMemory(table){if(!table)return null;if(!table.__scroll){table.__scroll={top:table.scrollTop,left:table.scrollLeft};table.addEventListener?.('scroll',()=>{table.__scroll={top:table.scrollTop,left:table.scrollLeft};},{passive:true});}return table.__scroll;}
function paintBody(body,html){if(body.__html===html&&body.firstElementChild&&body.firstElementChild===body.__first)return;const active=document.activeElement,tr=body.contains(active)?active.closest('tr'):null,key=tr&&(tr.dataset.inboundId?`[data-inbound-id="${CSS.escape(tr.dataset.inboundId)}"]`:tr.dataset.serviceId?`[data-service-id="${CSS.escape(tr.dataset.serviceId)}"]`:'');const table=body.closest?.('.os-table-wrap'),position=scrollMemory(table);body.innerHTML=html;if(position&&(position.top||position.left)){table.scrollTop=position.top;table.scrollLeft=position.left;}body.__html=html;body.__first=body.firstElementChild;if(key)body.querySelector('tr'+key)?.focus({preventScroll:true});}
function renderServices(){
  if(!canRead())return;
  renderFilterBar();window.AuxPedidosEntrantes?.render();window.AuxCargaAutomatica?.render();window.AuxRemitosSinServicio?.boton();renderTabs();renderTableHeader();void window.AuxEngancheClip?.warm?.(S.services.map(x=>x.service_id));
  const all=sortServices(filtered()),inbound=inboundOrders(),mesa=view()?.mezclar(all,inbound,sorter()?.state.key==='priority',sorter()?.state.key==='due'?sorter().state.dir:S.status==='demorados'&&sorter()?.state.key==='priority'?'asc':'')||null,body=document.getElementById('os-table-body'),empty=document.getElementById('os-empty');if(!body||!empty)return;
  let rows=all;if(S.view==='history'){const key=historyPageKey();if(S.historyPageKey!==key){S.historyPageKey=key;S.historyPage=1;}const pages=Math.max(1,Math.ceil(all.length/HISTORY_PAGE_SIZE));S.historyPage=Math.min(Math.max(1,S.historyPage||1),pages);rows=all.slice((S.historyPage-1)*HISTORY_PAGE_SIZE,S.historyPage*HISTORY_PAGE_SIZE);}
  S.visibleRows=rows;S.historyIds=S.view==='history'?all.map(x=>String(x.service_id)):[];S.detailIds=(mesa||[]).map(x=>x.pedido?'pedido:'+x.pedido.order_id:String(x.servicio.service_id));
  renderPager(all.length);closeRowMenu();paintBody(body,mesa?view().filas(mesa):rows.map(row).join(''));empty.hidden=all.length+inbound.length>0;renderServiceResults(all.length+inbound.length,rows.length+inbound.length);renderSortMobile();renderHistoryStats(all);document.getElementById('screen-operaciones')?.classList.toggle('os-is-history',S.view==='history');if(S.view==='history')void loadPageTolls(rows);window.AuxiliosHistoryDetail?.refresh();
  body.dispatchEvent(new CustomEvent('auxilios:services-rendered',{bubbles:true}));
}

async function openIntakeLink(id){const intake=S.intakes.find(x=>String(x.intake_id)===String(id));if(!intake)return;if(intake.driver_activated)return window.abrirNuevoServicio?.(id);S.selectedIntakeId=id;const {assigned,pending,candidates}=intakeCandidates(intake);/* Sin un servicio compatible no hay nada que elegir: se abre directo el alta con los datos del chofer. */if(!candidates.length)return createServiceFromIntake();const match=window.AuxiliosIntakeMatch;const ranked=match.rank(intake,candidates);S.intakeScores=new Map(ranked.map(r=>[String(r.service.service_id),r]));const recommended=ranked.filter(r=>r.recommended),best=recommended[0]||null;const body=document.getElementById('os-intake-link-body'),modal=document.getElementById('os-intake-link');if(!body||!modal)return;const driverName=intake.driver_name||'El chofer',truck=intake.truck_label?` (Móvil ${esc(intake.truck_label)})`:'';const sub=document.getElementById('os-intake-link-sub');if(sub)sub.innerHTML=`${esc(driverName)}${truck} cargó este remito sin servicio. Elegí cómo registrarlo.`;const code=intake.service_code||intake.service_reference||intake.intake_number;const recIds=new Set(recommended.map(r=>String(r.service.service_id)));const rest=r=>!recIds.has(String(r.service.service_id));const group=(label,rows)=>rows.length?`<optgroup label="${esc(label)}">${rows.map(r=>intakeOption(r.service,r)).join('')}</optgroup>`:'';const assignedRows=ranked.filter(r=>rest(r)&&assigned.includes(r.service)),pendingRows=ranked.filter(r=>rest(r)&&pending.includes(r.service));body.innerHTML=`<section class="os-intake-summary os-il-remito"><span class="os-il-label">Remito del chofer</span><b>${esc(code)} · ${esc(intake.vehicle_plate||'Sin patente')}${intake.customer_document?' · DNI/CUIT '+esc(intake.customer_document):''}</b><small>${esc(intakeLocation(intake,'origin'))} → ${esc(intakeLocation(intake,'destination'))}</small></section><div class="os-il-opt" id="os-il-opt-link" data-on="false"><label class="os-il-head"><input type="radio" name="os-il-mode" value="link" onchange="elegirModoVinculoIngresoChofer('link')"><span><b>Asociar a un servicio que ya existe${best?'<em class="os-il-badge">Recomendado</em>':''}</b><small>${best?'Encontramos un servicio que coincide con este remito.':'Usalo si sabés que el servicio ya estaba cargado.'}${pending.length?' Si elegís uno sin asignar, se le asigna a '+esc(intake.driver_name||'este chofer')+' con el móvil '+esc(intake.truck_label||'—')+'.':''}</small></span></label><div class="os-il-panel"><label class="os-intake-select"><span>Servicio</span><select id="os-intake-service-select">${best?'':'<option value="">Elegí un servicio…</option>'}${group('Recomendados',recommended)}${group('Asignados a '+(intake.driver_name||'este chofer'),assignedRows)}${group('Sin asignar',pendingRows)}</select></label><p class="os-il-match" id="os-il-match" hidden></p><section id="os-intake-link-comparison" class="os-il-compare"></section></div></div><div class="os-il-opt" id="os-il-opt-create" data-on="false"><label class="os-il-head"><input type="radio" name="os-il-mode" value="create" onchange="elegirModoVinculoIngresoChofer('create')"><span><b>Crear un servicio nuevo con los datos del remito</b><small>${best?'Usalo si es un servicio distinto a los que ya existen.':'No encontramos servicios que coincidan con este remito.'}</small></span></label></div>`;modal.hidden=false;modal.classList.add('open');S.intakeLinkReady=null;document.getElementById('os-intake-service-select')?.addEventListener('change',previewIntakeLink);setIntakeLinkMode(best?'link':'create');}

function intakeOption(s,r){const when=s.created_at?dateParts(s.created_at):null,hit=r?.matches?.length?' · '+r.matches.length+(r.matches.length===1?' coincidencia':' coincidencias'):'';return`<option value="${s.service_id}">${esc(s.service_order_number||s.service_number)} · ${esc(s.company_name||'Prestadora')}${s.vehicle_plate?' · '+esc(s.vehicle_plate):''}${when?' · '+esc(when.day):''}${esc(hit)}</option>`;}
/* Anular un ingreso del chofer (repetido, error de carga, cliente canceló). Lo pueden hacer Administración y Operador. */
const INTAKE_ANNUL_REASONS=[['duplicate','Cargado repetido','Ya existe otro ingreso o servicio igual'],['entry_error','Error de carga','El chofer lo cargó mal'],['customer_cancelled','El cliente canceló','No se hizo el servicio'],['other','Otro motivo','Contá qué pasó']];
function canAnnulIntake(){return['administracion','operador'].includes(role());}
function openIntakeAnnul(id){const intake=S.intakes.find(x=>String(x.intake_id)===String(id));if(!intake)return notify('El ingreso ya no está disponible','warning');S.annulIntakeId=id;const modal=document.getElementById('os-intake-annul'),body=document.getElementById('os-intake-annul-body');if(!modal||!body)return;body.innerHTML=`<section class="os-annul-summary"><b>${esc(intake.service_code||intake.intake_number)} · ${esc(intake.vehicle_plate||'Sin patente')}</b><small>${esc(intakeLocation(intake,'origin'))} → ${esc(intakeLocation(intake,'destination'))}</small><small>${esc(intake.driver_name||'Chofer')} · Móvil ${esc(intake.truck_label||'—')}</small></section><fieldset class="os-annul-reasons"><legend>Motivo</legend>${INTAKE_ANNUL_REASONS.map(([v,l,h])=>`<label class="os-annul-reason"><input type="radio" name="os-annul-reason" value="${v}"><span><b>${l}</b><small>${h}</small></span></label>`).join('')}</fieldset><div class="os-annul-detail" id="os-annul-detail" data-open="false"><label><span>Detalle</span><textarea id="os-annul-detail-text" rows="2" maxlength="200" placeholder="Contá brevemente qué pasó"></textarea></label></div><p class="os-annul-note">${ico('triangle-alert')}<span>El remito queda anulado y el ingreso sale de esta lista. No se puede deshacer.</span></p>`;const btn=document.getElementById('os-intake-annul-confirm'),detail=document.getElementById('os-annul-detail'),text=document.getElementById('os-annul-detail-text');const sync=()=>{const reason=body.querySelector('input[name="os-annul-reason"]:checked')?.value,other=reason==='other';detail.dataset.open=String(other);btn.disabled=!reason||(other&&!text.value.trim());};body.querySelector('.os-annul-reasons').addEventListener('change',e=>{sync();if(e.target.value==='other')text.focus({preventScroll:true});});text.addEventListener('input',sync);sync();S.annulReturnFocus=document.activeElement;modal.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();closeIntakeAnnul();}};modal.hidden=false;modal.classList.add('open');body.querySelector('input[name="os-annul-reason"]')?.focus({preventScroll:true});}
function closeIntakeAnnul(){const modal=document.getElementById('os-intake-annul');if(modal){modal.hidden=true;modal.classList.remove('open');}S.annulIntakeId=null;const back=S.annulReturnFocus;S.annulReturnFocus=null;if(back?.isConnected)back.focus({preventScroll:true});}
async function confirmIntakeAnnul(){const id=S.annulIntakeId,reason=document.querySelector('input[name="os-annul-reason"]:checked')?.value,detail=document.getElementById('os-annul-detail-text')?.value.trim()||null,btn=document.getElementById('os-intake-annul-confirm');if(!id||!reason||S.annulBusy)return;if(reason==='other'&&!detail)return notify('Contá brevemente qué pasó','warning');S.annulBusy=true;if(btn){btn.disabled=true;btn.setAttribute('aria-busy','true');btn.textContent='Anulando…';}try{const {data,error}=await _db.rpc('annul_driver_service_intake_v1',{p_intake_id:id,p_reason_code:reason,p_reason_detail:detail});if(error)throw error;closeIntakeAnnul();const done=()=>{S.intakes=S.intakes.filter(x=>String(x.intake_id)!==String(id));renderServices();};if(window.AuxRemitosSinServicio)window.AuxRemitosSinServicio.quitar(id,done);else done();notify(`Ingreso ${data?.intake_number||''} anulado`.replace('  ',' '),'success');}catch(e){notify(e.message||'No se pudo anular el ingreso','error');}finally{S.annulBusy=false;if(btn){btn.removeAttribute('aria-busy');btn.textContent='Anular ingreso';}}}
const HANDOFF_FIELDS={service_order_number:'N.º servicio',customer_name:'Socio',customer_document:'DNI / CUIT',customer_phone:'Teléfono',vehicle_plate:'Patente',origin:'Origen',destination:'Destino'};
function intakeDifferences(administrative,reported){return Object.entries(HANDOFF_FIELDS).flatMap(([key,label])=>{const a=String(administrative?.[key]??'').trim(),r=String(reported?.[key]??'').trim();return a&&r&&a!==r?[{key,label,administrative:a,reported:r}]:[];});}
const COMPARE_ROWS=[['service_order_number','N.º servicio','number'],['vehicle_plate','Patente','plate'],['customer_document','DNI / CUIT','document'],['origin','Origen','origin'],['destination','Destino','destination']];
/* Una fila por dato: lo que queda en el servicio, lo que anotó el chofer y si coinciden (✓ igual, ≈ parecido, ≠ distinto). */
function intakeComparison(administrative,reported){const m=window.AuxiliosIntakeMatch,levelOf={number:(a,b)=>m.matchNumber(a,b),plate:(a,b)=>m.matchPlate(a,b),document:(a,b)=>m.matchDocument(a,b),origin:(a,b)=>m.matchPlace(a,b),destination:(a,b)=>m.matchPlace(a,b)};const rows=COMPARE_ROWS.flatMap(([key,label,kind])=>{const a=String(administrative?.[key]??'').trim(),r=String(reported?.[key]??'').trim();if(!a&&!r)return[];const state=!a?'fill':!r?'empty':a===r?'exact':levelOf[kind](a,r)||'different';return[{key,label,administrative:a,reported:r,state}];});const extra=intakeDifferences(administrative,reported).filter(d=>!COMPARE_ROWS.some(([k])=>k===d.key)).map(d=>({...d,state:'different'}));return rows.concat(extra);}
const COMPARE_MARK={exact:['✓','igual'],partial:['≈','parecido'],different:['≠','distinto'],fill:['+','se completa'],empty:['—','sin dato']};
function compareValue(v){return v?`<span title="${esc(v)}">${esc(v)}</span>`:'<span class="os-il-empty">—</span>';}
async function previewIntakeLink(){const intakeId=S.selectedIntakeId,serviceId=document.getElementById('os-intake-service-select')?.value,area=document.getElementById('os-intake-link-comparison'),matchLine=document.getElementById('os-il-match');if(!intakeId||!area)return;S.intakeLinkReady=null;if(!serviceId){area.innerHTML='';if(matchLine)matchLine.hidden=true;return;}const hit=S.intakeScores?.get(String(serviceId));if(matchLine){matchLine.hidden=!hit?.matches?.length;if(hit?.matches?.length){matchLine.dataset.level=hit.recommended?'exact':'partial';matchLine.textContent='✓ Coincide en '+window.AuxiliosIntakeMatch.describe(hit.matches);}}area.textContent='Comparando los datos vigentes…';try{const [intake,current]=await Promise.all([_db.rpc('get_driver_service_intake_context_v1',{p_intake_id:intakeId}),_db.rpc('get_operator_service_handoff_context_v1',{p_service_id:serviceId})]);if(intake.error)throw intake.error;if(current.error)throw current.error;if(S.selectedIntakeId!==intakeId||document.getElementById('os-intake-service-select')?.value!==serviceId)return;const rows=intakeComparison(current.data?.service,intake.data?.service);const warn=rows.filter(r=>r.state==='different'&&(r.key==='vehicle_plate'||r.key==='service_order_number')).map(r=>r.key==='vehicle_plate'?'La patente no coincide.':'El N.º de servicio no coincide.');area.innerHTML=(warn.length?`<p class="os-il-warn" role="alert">${ico('triangle-alert')}<span>${warn.join(' ')} Revisá que sea el servicio correcto.</span></p>`:'')+`<table class="os-il-table"><thead><tr><th>Dato</th><th>Queda en el servicio</th><th>Remito del chofer</th><th><span class="os-il-sr">Coincidencia</span></th></tr></thead><tbody>${rows.map(r=>{const [mark,word]=COMPARE_MARK[r.state];return`<tr data-state="${r.state}"><td>${esc(r.label)}</td><td>${r.administrative?compareValue(r.administrative):(r.reported?'<span class="os-il-fill" title="'+esc(r.reported)+'">'+esc(r.reported)+' <em>(del remito)</em></span>':compareValue(''))}</td><td>${compareValue(r.reported)}</td><td class="os-il-mark" data-ax-explica title="${word}" aria-label="${word}">${mark}</td></tr>`;}).join('')}</tbody></table><p class="os-il-note">Se mantienen los datos del servicio. Del remito solo se usan los campos que estén vacíos. La firma del remito queda adjunta al servicio.</p>`;S.intakeLinkReady=intakeId+'|'+serviceId;}catch(error){area.textContent=error.message||'No se pudo comparar el ingreso';}}

function setIntakeLinkMode(mode){S.intakeLinkMode=mode;const modal=document.getElementById('os-intake-link');if(!modal)return;modal.querySelectorAll('input[name="os-il-mode"]').forEach(i=>{i.checked=i.value===mode;});document.getElementById('os-il-opt-link')?.setAttribute('data-on',String(mode==='link'));document.getElementById('os-il-opt-create')?.setAttribute('data-on',String(mode==='create'));const btn=document.getElementById('os-intake-link-primary');if(btn)btn.textContent=mode==='link'?'Asociar remito':'Crear servicio';if(mode==='link')previewIntakeLink();}
function confirmIntakeModal(){return S.intakeLinkMode==='create'?createServiceFromIntake():confirmIntakeLink();}
function closeIntakeLink(){const modal=document.getElementById('os-intake-link');if(modal){modal.hidden=true;modal.classList.remove('open');}S.selectedIntakeId=null;}
async function confirmIntakeLink(){const serviceId=document.getElementById('os-intake-service-select')?.value;if(!S.selectedIntakeId)return;if(!serviceId)return notify('Elegí con qué servicio asociar el remito','warning');if(S.intakeLinkReady!==S.selectedIntakeId+'|'+serviceId||S.intakeLinkBusy)return notify('Esperá a que termine la comparación del ingreso','warning');S.intakeLinkBusy=true;try{const {error}=await _db.rpc('link_driver_service_intake_v1',{p_intake_id:S.selectedIntakeId,p_service_id:serviceId});if(error)return notify(error.message||'No se pudo vincular el ingreso','error');closeIntakeLink();notify('Ingreso vinculado al servicio','success');await loadServices();}finally{S.intakeLinkBusy=false;}}
function createFromIntake(id){S.selectedIntakeId=id;return createServiceFromIntake();}
function createServiceFromIntake(){const intake=S.intakes.find(x=>String(x.intake_id)===String(S.selectedIntakeId));if(!intake)return notify('El ingreso ya no está disponible','warning');const intakeId=String(intake.intake_id);const modal=document.getElementById('os-intake-link');if(modal){modal.hidden=true;modal.classList.remove('open');}window.OperatorServices?.openWizard?.(intakeId);}
function filterStatus(status){S.status=status||'all';renderServices();}
function setView(view){const next=view==='history'?'history':'active',changed=next!==S.view;S.view=next;S.status='all';if(changed)window.AuxiliosHistoryDetail?.close();if(S.view==='history')void loadHistory();const title=document.getElementById('os-history-heading');if(title)title.hidden=S.view!=='history';document.querySelector('#screen-operaciones .os-view-switch')?.classList.toggle('is-history',S.view==='history');renderServices();if(changed)for(const el of document.querySelectorAll('#screen-operaciones .os-status-tabs,#screen-operaciones .os-table-wrap')){el.classList.remove('os-view-enter');void el.offsetWidth;el.classList.add('os-view-enter');}}
/* El mismo menú flotante sirve para un servicio y para un pedido de portal. */
function showRowMenu(button,html){
  const menu=document.getElementById('os-row-menu');if(!menu)return;const rect=button.getBoundingClientRect();
  menu.onclick=null;menu.setAttribute('role','menu');menu.innerHTML=html;
  menu.onkeydown=event=>{if(!['ArrowUp','ArrowDown','Home','End','Escape'].includes(event.key))return;event.preventDefault();event.stopPropagation();const items=[...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')],index=items.indexOf(document.activeElement);if(event.key==='Escape'){closeRowMenu();button.focus();return;}const next=event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowUp'?-1:1)+items.length)%items.length;items[next]?.focus();};
  document.querySelectorAll('#screen-operaciones .os-more[aria-expanded="true"]').forEach(b=>b.setAttribute('aria-expanded','false'));button.setAttribute?.('aria-expanded','true');menu.hidden=false;
  const width=menu.offsetWidth,height=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(window.innerWidth-width-8,rect.right-width))+'px';
  menu.style.top=Math.max(8,Math.min(window.innerHeight-height-8,rect.bottom+5))+'px';
  menu.querySelector('button')?.focus({preventScroll:true});
}
function rowMenuHtml(s){
  const id=s.service_id,closed=['completed','cancelled'].includes(s.status),legacy=['en_route','loaded','at_destination'].includes(s.status);
  let entries=[['view','Ver servicio']];if(canManage()&&!closed)entries.push(['edit','Editar']);else if(canEditHistoryService(s))entries.push(['edit-closed','Editar']);
  if(canTransitionState()&&!closed&&!legacy){if(['assigned','at_origin'].includes(s.status)||(s.status==='pending'&&s.logistics_type==='third_party'))entries.push(['finalize','Finalizar']);entries.push(['annul','Anular']);}
  if(closed&&window.OperatorServiceLifecycleV2?.canReopen?.(s))entries.push(['reopen',s.status==='cancelled'?'Quitar anulado':'Quitar finalizado']);
  const q=queueInfo(s);if(q&&!q.started&&canTransitionState()){if(!q.first)entries.push(['queue-up','Subir en la cola']);if(!q.last)entries.push(['queue-down','Bajar en la cola']);}
  const MENU_ICON={'queue-up':'chevron-down','queue-down':'chevron-down',view:'eye',edit:'pencil','edit-closed':'pencil',finalize:'circle-check',annul:'circle-x',reopen:'rotate-ccw'};
  const annulIndex=entries.findIndex(([key])=>key==='annul');entries.splice(annulIndex<0?entries.length:annulIndex,0,['route','Ver recorrido']);
  return entries.map(([action,label])=>action==='route'?routeControl(s,true):`${action==='annul'?'<hr>':''}<button type="button" role="menuitem" ${action==='annul'?'class="danger"':''} onclick="accionMenuServicio('${action}','${id}')">${ico(MENU_ICON[action]||'chevron-right')}${label}</button>`).join('');
}
function openRowMenu(event,id){
  event?.preventDefault?.();event?.stopPropagation?.();
  const s=service(id),menu=document.getElementById('os-row-menu'),button=event?.currentTarget||event?.target;if(!s||!menu||!button||!canRead())return;
  S.menuServiceId=id;showRowMenu(button,(button.closest?.('.sv-table')&&window.AuxServiciosVista?.primeroDelMenu?.(s)||'')+rowMenuHtml(s));
}
function closeRowMenu(){const menu=document.getElementById('os-row-menu');if(menu)menu.hidden=true;S.menuServiceId=null;document.querySelectorAll('#screen-operaciones .os-more[aria-expanded="true"]').forEach(b=>b.setAttribute('aria-expanded','false'));}
async function resolveDocument(action,id){if(!canReviewDocuments()||typeof _db==='undefined')return;const exception=action==='approve-document-exception',ask=window.OperatorServiceLifecycleV2?.confirmAction;if(!ask)return notify('No se pudo abrir la confirmación dentro de AuxiliOS','error');const confirmed=await ask({title:exception?'Aprobar excepción sin remito':'Aprobar remito',subtitle:exception?'El servicio podrá pasar a Facturación sin documento del chofer.':'El remito firmado quedará aceptado para Facturación.',message:exception?'Usá esta excepción únicamente cuando el chofer no completó el remito. La decisión quedará auditada.':'¿Confirmás que revisaste y aprobás el remito recibido?',confirmLabel:exception?'Aprobar excepción':'Aprobar remito'});if(!confirmed)return;const {error}=await _db.rpc('resolve_operator_service_document_v1',{p_service_id:id,p_action:exception?'approve_missing_remito_exception':'approve'});if(error)return notify(error.message||'No se pudo resolver la recepción documental','error');notify(exception?'Excepción aprobada':'Remito aprobado','success');if(exception)await warnJourneyMatch(id);await loadServices();}
/* Sin remito ni viaje, el servicio se pega a la jornada del chofer de ese día; si no hay una sola, se avisa ahora. */
async function warnJourneyMatch(id){try{const {data,error}=await _db.rpc('service_journey_match_v1',{p_service_id:id});if(error||!data)return;const day=data.fecha?String(data.fecha).split('-').reverse().join('/'):'ese día';if(data.match==='none')notify(`Ojo: el chofer no tuvo jornada el ${day}. El servicio cuenta para el sueldo, pero va a aparecer como «sin jornada» en el detalle.`,'warning',9000);else if(data.match==='ambiguous')notify(`Ojo: el chofer tuvo ${data.jornadas} jornadas el ${day}. El servicio va a aparecer como «sin jornada» en el detalle.`,'warning',9000);}catch(_){}}
async function menuAction(action,id){closeRowMenu();if(action==='view')return window.verServicioOperador?.(id);if(action==='edit')return window.editarServicioOperador?.(id);if(action==='edit-closed')return window.editarServicioFacturacion?.(id);if(action==='assign')return window.asignarServicioRapido?.(id);if(action==='review-document')return openSignedRemito(id);if(action==='approve-document-exception')return resolveDocument(action,id);if(action==='arrive')return window.marcarArribadoManual?.(id);if(action==='finalize')return window.finalizarServicioOperador?.(id);if(action==='annul')return window.anularServicioOperador?.(id);if(action==='queue-up')return moveQueue(id,-1);if(action==='queue-down')return moveQueue(id,1);if(action==='reopen')return window.OperatorServiceLifecycleV2?.openReopen?.(id);}
/* Ficha de solo lectura del Historial (ui/history-detail-panel-v1.js). Importes y estado de facturación: sólo Administración/Facturación. */
const canSeeBilling=()=>['administracion','facturacion'].includes(role());
const BILLING_LABELS={not_ready:'Sin preparar',pending:'Pendiente de facturar',reviewed:'Revisado',invoiced:'Facturado',excluded:'Excluido'};
const PAY_LABELS={cash:'Efectivo',transfer:'Transferencia',card:'Tarjeta',mercado_pago:'Mercado Pago',other:'Otro'};
function durationLabel(a,b,suffix=''){const m=Math.round((new Date(b)-new Date(a))/60000);if(!(m>0))return'';const h=Math.floor(m/60);return(h?`${h} h ${String(m%60).padStart(2,'0')} min`:`${m} min`)+suffix;}
const money0=v=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:0,maximumFractionDigits:Number.isInteger(num(v))?0:2}).format(num(v));
function historyDetailModel(id){
  const s=service(id);if(!s)return null;
  if(s.historyTolls===undefined&&['completed','cancelled'].includes(s.status))void loadPageTolls([s]);
  const meta=statusMeta[normalizedStatus(s.status)]||{label:s.status,tone:'amber'},fmt=v=>v?`${fmtDay(v)} ${fmtTime(v)}`:'',ev=[];
  const add=(at,label,note,tone)=>{if(at)ev.push({at:new Date(at).getTime(),time:fmt(at),label,note,tone});};
  const done=['completed','cancelled'].includes(s.status),billing=canSeeBilling();
  add(s.created_at,'Creado');add(s.scheduled_for,'Programado');
  const eta=s.estimated_arrival_at,arr=s.arrived_at||s.driver_arrived_at;
  if(arr){const late=eta?Math.round((new Date(arr)-new Date(eta))/60000):null;add(arr,'Arribo al origen',late==null?'':late>5?`${late} min después de lo estimado`:late<-5?`${-late} min antes de lo estimado`:'a horario',late>5?'warn':'');}
  else add(eta,'Arribo estimado');
  if(s.status==='cancelled')add(s.cancelled_at,'Anulado','', 'bad');else add(s.completed_at,'Finalizado',arr&&s.completed_at?durationLabel(arr,s.completed_at,' en el lugar'):'');
  ev.sort((a,b)=>a.at-b.at);
  const o=locationParts(s,'origin'),d=locationParts(s,'destination'),km=serviceKm(s),ll=(a,b)=>a!=null&&b!=null&&a!==''&&b!==''?`${a},${b}`:'';
  const SRM=window.ServiceRouteMap,pt=(a,b)=>{const p=SRM?.coordinate?SRM.coordinate(a,b):(a!=null&&b!=null&&a!==''&&b!==''&&isFinite(a)&&isFinite(b)?{lat:Number(a),lng:Number(b)}:null);return p||null;};
  const origin=pt(s.origin_lat,s.origin_lng),dest=pt(s.destination_lat,s.destination_lng),from=ll(s.origin_lat,s.origin_lng),to=ll(s.destination_lat,s.destination_lng);
  const place=p=>[p.address!=='—'&&p.address,p.locality!=='—'&&p.locality].filter(Boolean).join(' · ')||p.raw||'—';
  const asph=num(s.estimated_asphalt_km),grav=num(s.estimated_gravel_km);
  const docs=[];
  if(s.remito_id){docs.push(['Remito',s.remito_number?`N° ${s.remito_number}`:'Cargado']);docs.push(['Estado',s.remito_status==='firmado'?'Firmado':s.remito_status==='borrador'?'Borrador':String(s.remito_status||'—')]);if(s.remito_signed_at)docs.push(['Firmado',fmt(s.remito_signed_at)]);docs.push(['Revisión',DOCUMENT_LABELS[s.document_status]||'—']);if(s.remito_evidence_count)docs.push(['Fotos',`${s.remito_evidence_count}`]);}
  if(s.service_order_number)docs.push(['N° de orden',String(s.service_order_number)]);
  if(s.purchase_order_number)docs.push(['Orden de compra',String(s.purchase_order_number)]);
  const pay=[];
  if(s.customer_payment_primary)pay.push(['Medio de pago',PAY_LABELS[s.customer_payment_primary]||String(s.customer_payment_primary)]);
  if(num(s.customer_amount_due)>0)pay.push(['Excedente a cargo',fmtMoney(s.customer_amount_due)]);
  const notes=[['Notas del operador',s.operator_notes],['Indicaciones al chofer',s.driver_instructions],['Notas del chofer',s.driver_notes]].filter(([,v])=>v&&String(v).trim()).map(([label,text])=>({label,text:String(text).trim()}));
  const tolls=s.historyTolls&&!s.historyTolls.load_error?s.historyTolls:null,tollTotal=tolls?num(tolls.accepted_toll_total)||(Array.isArray(tolls.history_tolls)?tolls.history_tolls.reduce((n,x)=>n+num(x.total_amount),0):0):null;
  const inPlace=arr&&s.completed_at?durationLabel(arr,s.completed_at):'';
  const chips=[];
  if(billing)chips.push({label:BILLING_LABELS[s.billing_status||'pending']||String(s.billing_status||'—'),tone:'bill'});
  if(s.remito_id&&s.document_status&&s.document_status!=='approved'&&DOCUMENT_LABELS[s.document_status])chips.push({label:DOCUMENT_LABELS[s.document_status],tone:s.document_status==='approved'?'soft':'warn'});
  if(s.driver_activated)chips.push({label:'Activado',tone:'soft'});
  if(s.chained_to_service_id)chips.push({label:'Enganchado',tone:'soft'});
  if(window.AuxEngancheClip?.isRelay?.(id))chips.push({label:'Con relevo',tone:'soft'});
  const kpis=[{label:'Distancia',value:km>0?`${km.toLocaleString('es-AR',{maximumFractionDigits:1})} km`:'—',hint:asph||grav?`${asph.toLocaleString('es-AR')} asfalto · ${grav.toLocaleString('es-AR')} ripio`:''},{label:'En el lugar',value:inPlace||'—'}];
  if(billing&&done)kpis.push({label:'Km facturables',value:'…',id:'kpi-km'});
  const ids=S.historyIds||[],pos=ids.indexOf(String(id));
  return{id:String(id),number:String(s.service_number||'—'),provider:String(svcFirst(s.company_name,'—')),type:s.concept_name||'',statusLabel:meta.label,statusTone:meta.tone,chips,
    base:String(svcFirst(s.billing_base_name,s.branch_name,'')),timeline:ev,kpis,
    coords:{origin,destination:dest,polyline:s.route_polyline||'',mapsUrl:from&&to?`https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}`:''},
    route:{origin:place(o),destination:place(d)},
    customer:{name:String(svcFirst(s.customer_name,s.remito_customer_name,'')),phone:String(svcFirst(s.customer_phone,s.remito_customer_phone,'')),document:String(svcFirst(s.customer_document,s.remito_customer_document,''))},
    vehicle:{plate:String(svcFirst(s.vehicle_plate,s.remito_vehicle_plate,'')),model:String(svcFirst(s.vehicle_make_model,s.remito_vehicle_make_model,''))},
    crew:{driver:crewValue(s,'driver').label,truck:crewValue(s,'truck').label,logistics:s.logistics_type==='third_party'?`Tercerizado${s.outsourced_provider_name?` · ${s.outsourced_provider_name}`:''}`:''},
    tollsHtml:s.historyTolls===undefined?'<span class="hd-muted">Cargando peajes…</span>':window.AuxiliosHistoryTolls?.render(s.historyTolls)||'<span class="hd-muted">Peajes no disponibles</span>',
    docs,payment:pay,notes,showBilling:billing&&done,cancelReason:s.status==='cancelled'?String(svcFirst(s.cancellation_reason_detail,s.cancellation_reason,'')):'',
    canEdit:canEditHistoryService(s),canReopen:!!window.OperatorServiceLifecycleV2?.canReopen?.(s),reopenLabel:s.status==='cancelled'?'Quitar anulado':'Quitar finalizado',position:pos>=0?{index:pos+1,total:ids.length}:null};
}
function historyDetailSummary(id){const m=historyDetailModel(id);if(!m)return'';const dist=m.kpis.find(k=>k.label==='Distancia');return[`Servicio ${m.number} · ${m.provider}${m.type?` · ${m.type}`:''}`,`${m.statusLabel} · ${m.timeline[0]?.time||''}`,m.base&&`Base: ${m.base}`,`Origen: ${m.route.origin}`,`Destino: ${m.route.destination}`,dist&&dist.value!=='—'&&`Distancia: ${dist.value}`,m.customer.name&&`Cliente: ${m.customer.name}`,`Chofer: ${m.crew.driver} · Móvil: ${m.crew.truck}`,m.vehicle.plate&&`Patente: ${m.vehicle.plate}`].filter(Boolean).join('\n');}
async function historyDetailBilling(id){
  let r=await _db.rpc('get_operator_billing_service_detail_v5_km_v1',{p_service_id:id});
  if(r.error&&/does not exist|Could not find|schema cache/i.test(r.error.message||''))r=await _db.rpc('get_operator_billing_service_detail_v4_km_v1',{p_service_id:id});
  if(r.error)throw r.error;return r.data;
}
const CHANGE_EVENTS={created:['Servicio creado','add'],arrived:['Llegó al origen','pin'],finalized:['Servicio finalizado','ok'],finish_time_set:['Hora de fin registrada','clock'],remito_approved_and_service_finalized:['Remito aprobado y servicio finalizado','ok'],driver_completion:['El chofer completó los datos del servicio','doc'],remito_submitted:['Remito firmado enviado a revisión','doc'],service_edit:['Se editó el servicio','edit'],remito_review_pending:['Revisión del remito guardada','doc'],administrative_remito_correction:['Corrección administrativa del remito','edit'],status_change:['Cambio de estado','state'],remito_addons_reconciled:['Adicionales del remito conciliados','doc'],billing_service_edit:['Corrección administrativa posterior a finalizar','edit'],service_activated:['Servicio activado','state'],activation_finalized:['Activación finalizada','ok'],unassign:['Asignación retirada','user'],queue_order:['Cambió el orden en la cola del chofer','state'],driver_intake_linked:['Ingreso del chofer vinculado al servicio','doc'],driver_intake_unlinked:['Vínculo con el ingreso del chofer deshecho','doc'],manual_document_exception:['Cierre manual sin remito firmado','warn'],annulled:['Servicio anulado','bad'],billing_invoiced:['Incorporado a una factura','bill'],billing_toll_invoiced:['Peaje incorporado a una factura','bill'],unarrive:['Arribo revertido','state'],outsourced_assigned:['Asignado a un tercerizado','user'],relay_set:['Relevo agregado','pin'],relay_removed:['Relevo quitado','pin'],relay_handover:['Entrega del vehículo en el punto de intercambio (relevo)','user'],relay_delivered:['Entrega del vehículo en destino (relevo)','ok'],remito_replacement_requested:['Remito reemplazado, se pidió uno nuevo','doc'],activation_reverted:['Activación revertida','state'],service_reopened:['Se quitó el finalizado o la anulación: volvió a Servicios activos','state'],chain_linked:['Enganchado al servicio anterior','state'],chain_unlinked:['Desenganchado del servicio anterior','state'],chain_next_linked:['Se le enganchó otro servicio','state'],chain_next_unlinked:['Se le desenganchó un servicio','state'],remito_linked:['Remito vinculado al servicio','doc']};
const FIELD_LABELS={vehicle_plate:'patente',operator_notes:'notas del operador',driver_instructions:'indicaciones al chofer',estimated_asphalt_km:'km de asfalto',estimated_gravel_km:'km de ripio',items:'conceptos y adicionales',assigned_driver_id:'chofer',assigned_truck_id:'móvil',tolls:'peajes',customer_phone:'teléfono del cliente',customer_name:'nombre del cliente',vehicle_make_model:'marca y modelo',origin:'origen',destination:'destino',primary_concept_id:'tipo de servicio',scheduled_for:'fecha y hora',service_order_number:'N° de orden',purchase_order_number:'orden de compra',customer_document:'documento del cliente',company_id:'prestadora',billing_base_id:'base'};
/* Las notas de auditoría vienen en lenguaje de sistema («Campos: assigned_driver_id · Motivo: …»): se traducen. */
function changeNote(e,fmt){
  const raw=String(e.notes||'').trim(),type=e.event_type;
  if(type==='finish_time_set')return e.details?.completed_at?`Fin: ${fmt(e.details.completed_at)}`:'';
  if(type==='service_edit'||type==='billing_service_edit'){
    const m=raw.match(/^Campos:\s*(.*?)(?:\s*·\s*Motivo:\s*(.*))?$/);
    if(m){const f=m[1].split(',').map(x=>x.trim()).filter(Boolean).map(x=>FIELD_LABELS[x]||x.replace(/_/g,' '));const motivo=/^Cambios revisados y confirmados por el operador/i.test(m[2]||'')?'':(m[2]||'');return[f.length?`Cambió: ${f.join(', ')}`:'',motivo&&`Motivo: ${motivo}`].filter(Boolean).join(' · ');}
    return type==='billing_service_edit'?'':raw;
  }
  if(['created','arrived','finalized','driver_completion','remito_submitted','remito_review_pending','remito_approved_and_service_finalized','status_change','queue_order','remito_addons_reconciled','administrative_remito_correction','remito_linked'].includes(type))return'';
  return raw.replace(/^Anulación administrativa:\s*/i,'Motivo: ').replace(/^ACTIVADO · /,'');
}
async function historyDetailChanges(id){
  const {data,error}=await _db.rpc('get_operator_service_history_v2',{p_service_id:id});if(error)throw error;
  const fmt=v=>v?`${fmtDay(v)} ${fmtTime(v)}`:'',st=k=>k?(statusMeta[normalizedStatus(k)]||{}).label||k:'',items=[];
  const push=(at,who,label,note,kind)=>{if(!at)return;const t=new Date(at);items.push({at:t.getTime(),day:fmtDay(at),clock:fmtTime(at),who:who||'',label,note:note||'',kind:kind||'state'});};
  for(const e of Array.isArray(data?.events)?data.events:[]){
    if(e.event_type==='assignment'||e.event_type==='reassigned')continue;
    const def=CHANGE_EVENTS[e.event_type]||[String(e.event_type||'Cambio').replace(/_/g,' '),'state'],sc=e.event_type==='status_change'&&e.from_status&&e.to_status;
    push(e.created_at,e.created_by_name||'Sistema',sc?`Estado: ${st(e.from_status)} → ${st(e.to_status)}`:def[0],changeNote(e,fmt),def[1]);
  }
  for(const a of Array.isArray(data?.assignments)?data.assignments:[]){
    push(a.assigned_at,a.assigned_by_name||'Sistema',`Asignado a ${a.driver_name||'un chofer'} · ${a.truck_label||'móvil'}`,'','user');
    if(a.released_at)push(a.released_at,a.released_by_name||'Sistema',`Se liberó a ${a.driver_name||'el chofer'}`,a.release_notes||'','user');
  }
  return items.sort((x,y)=>(x.at||0)-(y.at||0));
}
let historyDetailReady=false;
function openHistoryDetail(id){const D=window.AuxiliosHistoryDetail;if(!D)return viewService(id);if(!historyDetailReady){historyDetailReady=true;D.init(historyDetailHost);}window.AuxRemitosSinServicio?.cerrar();D.open(String(id));}
const historyDetailHost={model:id=>S.view==='active'&&window.AuxServiciosDetalle?window.AuxServiciosDetalle.modelo(id,historyDetailModel):historyDetailModel(id),ids:()=>(S.view==='active'?S.detailIds:S.historyIds)||[],action:(what,id,button)=>window.AuxServiciosDetalle?.accion(what,id,button),summary:historyDetailSummary,notify,openFull:viewService,edit:id=>window.editarServicioFacturacion?.(id),reopen:id=>window.OperatorServiceLifecycleV2?.openReopen?.(id),billing:historyDetailBilling,changes:historyDetailChanges,openRoute:id=>window.ServiceRouteMap?.open?window.ServiceRouteMap.open(id,undefined,{full:true}):notify('El mapa todavía se está cargando','warning'),onNav:id=>{const i=(S.historyIds||[]).indexOf(String(id));if(i<0)return;const page=Math.floor(i/HISTORY_PAGE_SIZE)+1;if(page!==S.historyPage){S.historyPage=page;renderServices();}}};
function viewService(id){S.selected=id;if(typeof window.verServicioWorkspace==='function')return window.verServicioWorkspace(id);notify('El workspace de Servicios todavía se está cargando','warning');}
/* La tabla activa tiene su propia vista (servicios-columnas-v1.js); esta es la del Historial. */
const mesaColumnas=()=>window.AuxServiciosColumnas;
function openPersonalizer(){if(view()&&mesaColumnas())return mesaColumnas().abrir();const current=effectiveColumns();S.personalDraft={column_order:current.column_order.slice(),column_visibility:{...current.column_visibility},location_detail:{...current.location_detail},density:current.density};renderPersonalizer();const modal=document.getElementById('os-view-settings');if(modal){modal.hidden=false;modal.classList.add('open');}}
function renderPersonalizer(){const root=document.getElementById('os-view-settings-body');if(!root||!S.personalDraft)return;const cols=S.personalDraft.column_order.map((key,i)=>`<div class="os-view-row" data-drag-key="${key}">${window.AxDragSort?window.AxDragSort.grip:''}<div><b>${esc(COLUMN_LABELS[key])}</b><small>${S.personalDraft.column_visibility[key]?'Visible':'Oculta'}</small></div><label class="ax-switch" aria-label="Mostrar ${esc(COLUMN_LABELS[key])}"><input type="checkbox" ${S.personalDraft.column_visibility[key]?'checked':''} onchange="cambiarColumnaPersonalServicio('${key}',this.checked)"></label><span><button type="button" class="os-move os-move-up" aria-label="Subir ${esc(COLUMN_LABELS[key])}" ${i===0?'disabled':''} onclick="moverColumnaPersonalServicio('${key}',-1)">${ico('chevron-down')}</button><button type="button" class="os-move" aria-label="Bajar ${esc(COLUMN_LABELS[key])}" ${i===S.personalDraft.column_order.length-1?'disabled':''} onclick="moverColumnaPersonalServicio('${key}',1)">${ico('chevron-down')}</button></span></div>`).join('');const location=`<section class="os-location-settings"><div><b>Detalle de Origen / Destino</b><small>Se muestra en orden descendente dentro de cada celda.</small></div>${Object.keys(LOCATION_LABELS).map(key=>`<label class="ax-switch"><input type="checkbox" ${S.personalDraft.location_detail[key]?'checked':''} onchange="cambiarDetalleUbicacionPersonalServicio('${key}',this.checked)"><span>${LOCATION_LABELS[key]}</span></label>`).join('')}</section>`;const density=`<section class="os-density-settings"><div><b>Vista</b><small>${S.personalDraft.density==='wide'?'Amplia: una columna por dato.':'Compacta: Fecha con arribo y fin, Prestadora con base, Recorrido con km y Chofer con móvil.'}</small></div><div class="ax-seg" role="radiogroup" aria-label="Vista">${[['compact','Compacta'],['wide','Amplia']].map(([v,l])=>`<button type="button" role="radio" aria-checked="${S.personalDraft.density===v}" aria-pressed="${S.personalDraft.density===v}" class="${S.personalDraft.density===v?'active is-active':''}" onclick="cambiarDensidadPersonalServicio('${v}')">${l}</button>`).join('')}</div></section>`;root.innerHTML=density+location+cols;/* Arrastrar para ordenar, además de las flechas. */window.AxDragSort?.attach(root,{onMove:(key,to)=>{if(!S.personalDraft)return;window.AxDragSort.reorder(S.personalDraft.column_order,key,to);renderPersonalizer();}});}
function personalDensity(v){if(!S.personalDraft)return;S.personalDraft.density=v==='wide'?'wide':'compact';renderPersonalizer();}
function closePersonalizer(){if(mesaColumnas()?.abierta())return mesaColumnas().cerrar();const modal=document.getElementById('os-view-settings');if(modal){modal.hidden=true;modal.classList.remove('open');}S.personalDraft=null;}
function personalVisibility(key,on){if(!S.personalDraft||!COLUMN_KEYS.includes(key))return;S.personalDraft.column_visibility[key]=!!on;renderPersonalizer();}
function personalLocationDetail(key,on){if(!S.personalDraft||!Object.hasOwn(LOCATION_LABELS,key))return;S.personalDraft.location_detail[key]=!!on;renderPersonalizer();}
function movePersonal(key,delta){if(!S.personalDraft)return;const a=S.personalDraft.column_order,i=a.indexOf(key),j=i+Number(delta);if(i<0||j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];renderPersonalizer();}
async function savePersonal(){if(mesaColumnas()?.abierta())return mesaColumnas().guardar();if(!S.personalDraft)return;const pref=normalizePersonalPreference(S.personalDraft),uid=currentUserId();if(!pref||!uid)return notify('No se pudo identificar la preferencia del usuario','error');S.personalPreference=pref;S.personalPreferenceLoaded=true;writePersonalCache(pref);closePersonalizer();renderServices();try{const {error}=await _db.from('user_view_preferences').upsert({user_id:uid,view_key:PERSONAL_VIEW_KEY,preferences:pref,updated_at:new Date().toISOString()},{onConflict:'user_id,view_key'});if(error)throw error;notify('Vista personal guardada','success');}catch(error){console.error('[Servicios] No se pudo guardar la preferencia de columnas:',error);notify('La vista quedó guardada en este dispositivo, pero no se pudo sincronizar con tu usuario','warning');}}
async function resetPersonal(){if(mesaColumnas()?.abierta())return mesaColumnas().restaurar();const uid=currentUserId();S.personalPreference=null;S.personalPreferenceLoaded=true;writePersonalCache(null);closePersonalizer();renderServices();if(uid&&typeof _db!=='undefined'){const {error}=await _db.from('user_view_preferences').delete().eq('user_id',uid).eq('view_key',PERSONAL_VIEW_KEY);if(error){console.error('[Servicios] No se pudo borrar la preferencia remota:',error);return notify('Se restauró la vista local, pero no se pudo sincronizar el cambio','warning');}}notify('Se restauró la vista con todas las columnas','success');}
/* Cuando llega la regla de redondeo de km de las prestadoras, la tabla se vuelve a dibujar con esos km. */
document.addEventListener('auxilios:chain-modes-ready',()=>{if(S.services.length&&document.getElementById('os-table-body'))renderServices();});
window.addEventListener?.('auxilios:km-rounding-ready',()=>{if(S.services.length&&document.getElementById('os-table-body'))renderServices();});

function hookNavigation(){
  if(window.__osNavHook||typeof window.goTo!=='function')return false;
  const base=window.goTo;let position={top:0,left:0};
  window.goTo=(name,...args)=>{
    if(name==='operaciones'&&!canRead())return notify('Sin permiso para acceder a Servicios','error');
    const screen=document.getElementById('screen-operaciones'),table=screen?.querySelector('.os-table-wrap');
    if(screen?.classList.contains('active')&&table)position={top:table.scrollTop,left:table.scrollLeft};
    if(name==='operaciones')registerScreenMetadata();
    const result=base(name,...args);
    if(name==='operaciones'){if(table){table.scrollTop=position.top;table.scrollLeft=position.left;}/* Al volver a Servicios (por ejemplo después de corregir un servicio cerrado desde Facturación) el historial se pide de nuevo: así no queda una copia vieja de un servicio fuera de la lista general. */S.historyRanges=[];S.historyRows.clear();loadServices();}
    return result;
  };
  window.__osNavHook=true;return true;
}
function init(){inject();applyRole();let attempts=0;const boot=setInterval(()=>{applyRole();hookNavigation();if(canRead()&&typeof _db!=='undefined'){clearInterval(boot);loadServices();}else if(++attempts>120)clearInterval(boot);},100);S.timer=setInterval(()=>{if(canRead()&&document.visibilityState==='visible'&&document.getElementById('screen-operaciones')?.classList.contains('active'))loadServices();},30000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&canRead()&&document.getElementById('screen-operaciones')?.classList.contains('active'))loadServices()});}
Object.assign(O,{serviceAlert,pendingRemitoReview,isDriverActivated,programmedWhen,locationParts,serviceKm,crewValue,svcFirst,fmtDay,fmtTime,fmtMoney,notify,statusOptions,showRowMenu,serviceActionsCell,intakes:{state:intakeState,age:intakeAge,place:intakePlace,charges:intakeCharges,queue:intakeQueue,bestMatch:intakeBestMatch,candidates:intakeCandidates,canAnnul:canAnnulIntake,create:createFromIntake},driverQueue,queueInfo,driverDone,serviceDriverId,serviceTruckId,isProgrammedService,role,canRead,canManage,canEditHistoryService,canTransitionState,canReviewDocuments,hasSignedRemito,openSignedRemito,esc,num,statusMeta,normalizedStatus,activeServices,historyServices,filtered,company,driver,truck,concept,service,loadBase,loadReferences,loadServices,loadModuleConfig,loadPersonalPreference,renderServices,viewService});
document.addEventListener('click',event=>{if(event.target.closest?.('#os-refresh')){routeContexts.clear();/* Actualizar también vuelve a pedir el historial del período. */S.historyRanges=[];S.historyRows.clear();}},true);
Object.assign(window,{abrirDetalleHistorial:openHistoryDetail,moverColaServicio:moveQueue,abrirHistorialServicios:()=>{if(!canRead())return;goTo('operaciones');setView('history');},cargarServiciosOperador:loadServices,renderServiciosOperador:renderServices,filtrarEstadoServicios:filterStatus,cambiarVistaServicios:setView,abrirMenuServicio:openRowMenu,cambiarDensidadPersonalServicio:personalDensity,cerrarMenuServicio:closeRowMenu,accionMenuServicio:menuAction,verServicioOperador:viewService,abrirRemitoFirmadoOperador:openSignedRemito,abrirVinculoIngresoChofer:openIntakeLink,cerrarVinculoIngresoChofer:closeIntakeLink,confirmarVinculoIngresoChofer:confirmIntakeLink,confirmarModalIngresoChofer:confirmIntakeModal,elegirModoVinculoIngresoChofer:setIntakeLinkMode,crearServicioDesdeIngresoChofer:createServiceFromIntake,abrirAnularIngreso:openIntakeAnnul,cerrarAnularIngreso:closeIntakeAnnul,confirmarAnularIngreso:confirmIntakeAnnul,personalizarVistaServicios:openPersonalizer,cerrarPersonalizacionServicios:closePersonalizer,cambiarColumnaPersonalServicio:personalVisibility,cambiarDetalleUbicacionPersonalServicio:personalLocationDetail,moverColumnaPersonalServicio:movePersonal,guardarVistaServicios:savePersonal,restaurarVistaServicios:resetPersonal});
document.readyState==='loading'?document.addEventListener('DOMContentLoaded',init,{once:true}):init();
})();
