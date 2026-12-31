/* AuxiliOS · Remitos · panel lateral de Administración v1
   Reemplaza el modal de detalle con edición por grupos.

   Qué se puede tocar y dónde:
   · Datos administrativos (cliente, CUIT, teléfono, email, patente, marca,
     N° de servicio, observaciones) → "Corregir datos": un solo formulario, con
     motivo obligatorio y registro en historial_ediciones.
   · Lo que firmó el cliente (importes, km, conformidades, firma) → bloqueado.
     Las diferencias de cargos se resuelven con "Revisar cargos" (revisión v2
     del Servicio), que guarda el valor aprobado sin pisar el firmado.
   · Datos del Servicio (tipo, recorrido, prestadora) → se editan en el Servicio.
   · Anular: solo remitos sin Servicio (los vinculados siguen al Servicio), con
     motivo y confirmación. No hay eliminación definitiva. */
(()=>{'use strict';
if(window.RemitoPanel)return;

const P={remito:null,servicio:null,editing:false,annulling:false,tab:'detalle',busy:false,openSeq:0};
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const role=()=>{try{return PERFIL_USUARIO?.roles?.name||''}catch(_){return''}};
const isAdmin=()=>role()==='administracion';
const money=n=>'$ '+(Number(n)||0).toLocaleString('es-AR');
const fecha=v=>v?(typeof formatearFecha==='function'?formatearFecha(v):String(v)):'—';
const notify=(m,t)=>{if(typeof toast==='function')toast(m,t)};

const CORREGIBLES=[
  {col:'razon_social',label:'Cliente',grupo:'cliente'},
  {col:'cuit',label:'CUIT / DNI',grupo:'cliente'},
  {col:'telefono',label:'Teléfono',grupo:'cliente',tipo:'tel'},
  {col:'email_cliente',label:'Email',grupo:'cliente',tipo:'email'},
  {col:'patente',label:'Patente',grupo:'vehiculo',upper:true},
  {col:'marca_modelo',label:'Marca / modelo',grupo:'vehiculo'},
  {col:'nro_servicio',label:'N° de servicio',grupo:'servicio',vinculado:'Viene del Servicio'},
  {col:'observaciones',label:'Observaciones',grupo:'obs',textarea:true},
];
const CONFORMIDADES=[['conformidad_servicio','Conformidad del servicio'],['conformidad_cargos','Conformidad de cargos'],['sin_danos','Sin daños'],['conformidad_arrastre','Conformidad de arrastre']];

function estado(r){
  if(r.status==='anulado')return['is-void','Anulado'];
  if(r.status==='cerrado_admin')return['is-ok','Cerrado por admin'];
  if(r.status==='firmado'){
    if(r.addons_version===2&&r.addons_review_status==='approved')return['is-ok','Aprobado'];
    if(r.addons_version===2&&r.addons_review_status==='adjusted')return['is-ok','Ajustado'];
    if(r.addons_version===2)return['is-review','Por revisar'];
    return['is-ok','Firmado'];
  }
  return['is-pending','Pendiente'];
}
const porRevisar=r=>r?.status==='firmado'&&r.addons_version===2&&!['approved','adjusted'].includes(r.addons_review_status);
const corregible=(c,r)=>!(c.vinculado&&r.operator_service_id);

function ensure(){
  if($('rmp-panel'))return;
  const root=document.createElement('div');
  root.innerHTML=`<div class="rmp-backdrop" id="rmp-backdrop" hidden></div>
  <aside class="rmp-panel" id="rmp-panel" role="dialog" aria-modal="true" aria-labelledby="rmp-title" hidden>
    <header class="rmp-head"><div class="rmp-head-main"><h2 id="rmp-title">Remito</h2><div class="rmp-sub" id="rmp-sub"></div></div>
      <button class="rmp-close" type="button" aria-label="Cerrar" onclick="RemitoPanel.close()">×</button></header>
    <nav class="rmp-tabs" id="rmp-tabs"></nav>
    <div class="rmp-body" id="rmp-body"></div>
    <footer class="rmp-foot" id="rmp-foot"></footer>
  </aside>`;
  document.body.append(...root.children);
  $('rmp-backdrop').addEventListener('click',()=>close());
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('rmp-panel').hidden)close()});
  document.addEventListener('input',e=>{
    const el=e.target.closest?.('#rmp-panel [data-rmp-field], #rmp-motivo');if(!el)return;
    if(el.dataset.rmpField)marcarCambio(el);
    renderFoot();
  });
}

async function cargarRelevo(serviceId){
  if(!serviceId||typeof _db==='undefined')return null;
  try{const {data,error}=await _db.rpc('get_operator_service_relay_v1',{p_service_id:serviceId});return error?null:data}catch(_){return null}
}
function relevoFilas(rel){
  if(!rel)return '';
  const estado=rel.delivered?'<b>Servicio con relevo</b> · entregado en destino':rel.handed_over?'<b>Servicio con relevo</b> · en el 2º tramo, falta la entrega en destino':'<b>Servicio con relevo</b> · <span class="rmp-empty">todavía sin entregar en el punto de encuentro</span>';
  return fila('Relevo',estado)+
    fila('Tramo 1',`${esc(rel.from_driver_name||'—')} · móvil ${esc(rel.from_truck_label||'—')}<br><small>Origen → ${esc(rel.exchange_address||'—')}</small>`)+
    fila('Tramo 2',`${esc(rel.to_driver_name||'—')} · móvil ${esc(rel.to_truck_label||'—')}<br><small>${esc(rel.exchange_address||'—')} → destino</small>`);
}
async function cargarServicio(remitoId,serviceId){
  if(!serviceId)return null;
  try{
    // Por RPC: authenticated no tiene SELECT sobre operator_services.
    const {data,error}=await _db.rpc('get_remitos_service_info_v1',{p_remito_ids:[Number(remitoId)]});
    if(error)throw error;
    const s=(data||[])[0];
    return s?{service_id:s.service_id,service_order_number:s.service_order_number,service_number:s.service_number,tipo:s.concept_name||''}:null;
  }catch(_){return null}
}

/* Encuesta de calidad (link público /r/<token>) y estado del envío. */
async function cargarEncuesta(id){
  try{
    const [sv,ln]=await Promise.all([
      _db.from('remito_surveys').select('*').eq('remito_id',id).maybeSingle(),
      _db.from('remito_public_links').select('created_at').eq('remito_id',id).maybeSingle(),
    ]);
    return{respuesta:sv.error?null:sv.data,enviado:ln.error?null:ln.data?.created_at||null};
  }catch(_){return{respuesta:null,enviado:null}}
}
function renderEncuesta(){
  const e=P.encuesta||{},sv=e.respuesta;
  const estrellas=n=>n?`<span class="rmp-stars" aria-label="${n} de 5">${'★'.repeat(n)}<span>${'★'.repeat(5-n)}</span></span>`:'<span class="rmp-empty">Sin respuesta</span>';
  // Desglose completo: todas las preguntas, respondidas o no.
  const nr='<span class="rmp-empty">No respondió</span>';
  const est=v=>v?`${estrellas(v)} <span class="rmp-stars-num">${v}/5</span>`:nr;
  if(sv)return seccion('Encuesta del cliente',
    fila('Calificación general',est(sv.rating_general))+
    fila('Puntualidad',est(sv.rating_puntualidad))+
    fila('Trato del chofer',est(sv.rating_trato))+
    fila('¿Nos recomendaría?',sv.recomendaria==null?nr:sv.recomendaria?'Sí':'<span class="rmp-warn">No</span>')+
    fila('Cobro en el lugar',sv.cobro_confirmado===true?`Confirmado por el cliente · ${money(P.remito.imp_total_extras)}`:sv.cobro_confirmado===false?`<span class="rmp-bad">No confirmado · el remito dice ${money(P.remito.imp_total_extras)}${sv.cobro_informado!=null?` · el cliente dice ${money(sv.cobro_informado)}`:''}</span>`:nr)+
    fila('Comentario',sv.comentario?`<span class="rmp-quote-inline">“${esc(sv.comentario)}”</span>`:'<span class="rmp-empty">Sin comentario</span>')+
    fila('Respondida',esc(fecha(sv.created_at)))+
    (sv.revisado_at?fila('Revisado',`${esc(fecha(sv.revisado_at))}${sv.revisado_nota?` · ${esc(sv.revisado_nota)}`:''}`):'')+
    (!sv.revisado_at&&isAdmin()&&(sv.rating_general<=2||sv.cobro_confirmado===false)&&window.RemitosCalidad?.revisar?`<div class="rmp-survey-actions"><button class="rmp-btn primary" type="button" onclick="RemitosCalidad.revisar(${Number(sv.survey_id)},()=>RemitoPanel.open(${Number(P.remito.remito_id)},{tab:'encuesta'}))">Marcar revisado</button></div>`:''));
  const txt=e.enviado?`Link enviado el ${esc(fecha(e.enviado))} · todavía sin respuesta`:'Todavía no se envió al cliente';
  return seccion('Encuesta del cliente',`<div class="rmp-survey-empty"><span class="rmp-empty">${txt}</span>${P.remito.status==='firmado'?`<button class="rmp-link" type="button" onclick="RemitoPanel.whatsapp()">Enviar por WhatsApp</button>`:''}</div>`);
}

async function open(remitoId,{editar=false,anular=false,tab='detalle'}={}){
  ensure();
  const seq=++P.openSeq;
  P.editing=false;P.annulling=false;P.tab=['detalle','encuesta','cambios'].includes(tab)?tab:'detalle';
  $('rmp-title').textContent='Cargando…';$('rmp-sub').textContent='';$('rmp-tabs').innerHTML='';$('rmp-foot').innerHTML='';
  $('rmp-body').innerHTML='<div class="rmp-loading">Cargando remito…</div>';
  $('rmp-backdrop').hidden=false;$('rmp-panel').hidden=false;
  requestAnimationFrame(()=>$('rmp-panel').classList.add('is-open'));
  const r=typeof obtenerRemitoCompleto==='function'?await obtenerRemitoCompleto(remitoId):null;
  if(seq!==P.openSeq)return;
  if(!r){$('rmp-body').innerHTML='<div class="rmp-loading is-error">No se pudo cargar el remito.</div>';return}
  P.remito=r;
  const loaded=await Promise.all([cargarServicio(r.remito_id,r.operator_service_id),cargarEncuesta(r.remito_id),cargarCobro(r.remito_id),cargarPeajes(r),cargarRelevo(r.operator_service_id)]);
  if(seq!==P.openSeq)return;
  [P.servicio,P.encuesta,P.cobro,P.peajes,P.relevo]=loaded;P.rechazandoCobro=false;
  if(editar&&isAdmin()&&r.status!=='anulado')P.editing=true;
  if(anular&&puedeAnular())P.annulling=true;
  render();
  if(P.editing)$('rmp-body').querySelector('[data-rmp-field]')?.focus();
}

async function discardChanges(){
  if(P.busy)return false;
  if(!P.editing||!cambios().length)return true;
  const seq=P.openSeq,remito=P.remito,ask=window.AuxiliosServiceImprovements?.confirmDiscard;
  if(!ask){notify('No se pudo abrir la confirmación de AuxiliOS. Recargá la página.','error');return false}
  const accepted=await ask({reference:'Remito '+(remito.nro_remito||remito.remito_id)});
  return accepted&&seq===P.openSeq&&remito===P.remito&&!P.busy;
}
async function close(){
  const panel=$('rmp-panel');if(!panel||panel.hidden)return;
  const seq=P.openSeq;
  if(!await discardChanges()||seq!==P.openSeq)return;
  const closingSeq=++P.openSeq;
  panel.classList.remove('is-open');$('rmp-backdrop').hidden=true;
  setTimeout(()=>{if(closingSeq===P.openSeq)panel.hidden=true},180);
  P.remito=null;P.servicio=null;P.relevo=null;P.encuesta=null;P.editing=false;P.annulling=false;
}

const puedeAnular=()=>isAdmin()&&P.remito&&P.remito.status!=='anulado'&&!P.remito.operator_service_id;

function valorCampo(c,r){
  const v=r[c.col];
  if(P.editing&&corregible(c,r)){
    const actual=draftValue(c)??'';
    const cambiado=normal(c,actual)!==normal(c,v);
    const input=c.textarea
      ?`<textarea data-rmp-field="${c.col}" rows="3" maxlength="1000">${esc(actual)}</textarea>`
      :`<input data-rmp-field="${c.col}" type="${c.tipo||'text'}" value="${esc(actual)}" autocomplete="off"${c.upper?' style="text-transform:uppercase"':''}>`;
    return`<div class="rmp-edit${cambiado?' is-changed':''}">${input}${cambiado?`<span class="rmp-before">Antes: <s>${esc(v||'—')}</s></span>`:''}</div>`;
  }
  const lock=c.vinculado&&r.operator_service_id?` <span class="rmp-lock" data-ax-explica title="${esc(c.vinculado)}">🔗</span>`:'';
  return v?`<span>${esc(v)}</span>${lock}`:`<span class="rmp-empty">Sin cargar</span>${lock}`;
}
function marcarCambio(el){
  const c=CORREGIBLES.find(x=>x.col===el.dataset.rmpField),wrap=el.closest('.rmp-edit');if(!c||!wrap||!P.remito)return;
  const antes=P.remito[c.col],cambiado=normal(c,el.value)!==normal(c,antes);
  wrap.classList.toggle('is-changed',cambiado);
  let b=wrap.querySelector('.rmp-before');
  if(cambiado&&!b){b=document.createElement('span');b.className='rmp-before';b.innerHTML=`Antes: <s>${esc(antes||'—')}</s>`;wrap.appendChild(b)}
  if(!cambiado&&b)b.remove();
}
const draftValue=c=>{const el=$('rmp-panel')?.querySelector(`[data-rmp-field="${c.col}"]`);return el?el.value:P.remito?.[c.col]};
function normal(c,v){let s=String(v??'').trim();if(c.upper)s=s.toUpperCase().replace(/\s+/g,'');return s}
function cambios(){
  if(!P.remito||!P.editing)return[];
  return CORREGIBLES.filter(c=>corregible(c,P.remito)).map(c=>{
    const el=$('rmp-panel').querySelector(`[data-rmp-field="${c.col}"]`);if(!el)return null;
    const antes=P.remito[c.col]??null,nuevo=normal(c,el.value)||null;
    return normal(c,antes)===normal(c,nuevo)?null:{campo:c.col,label:c.label,antes,despues:nuevo};
  }).filter(Boolean);
}

const fila=(label,html)=>`<div class="rmp-row"><span class="rmp-label">${label}</span><span class="rmp-value">${html}</span></div>`;
const seccion=(titulo,cuerpo,extra='')=>`<section class="rmp-sec"><h3>${titulo}${extra}</h3>${cuerpo}</section>`;
const locked=(txt)=>` <span class="rmp-lock-note" title="${esc(txt)}">🔒 ${esc(txt)}</span>`;

function render(){
  const r=P.remito,s=P.servicio;if(!r)return;
  const [cls,label]=estado(r);
  const orden=s?.service_order_number||r.nro_servicio||'';
  $('rmp-title').textContent=orden?`Servicio ${orden}`:`Remito ${r.nro_remito||''}`;
  $('rmp-sub').innerHTML=`<span class="rmx-state ${cls}">${label}</span><span>Remito ${esc(r.nro_remito||'—')}</span>${s?.service_number?`<span>${esc(s.service_number)}</span>`:''}<span>${esc(r.users?.full_name||(r.document_source==='external_provider'?'Tercerizado':'—'))}</span>`;
  const hist=Array.isArray(r.historial_ediciones)?r.historial_ediciones.length:0;
  // Pestañas: Detalle | Encuesta | Cambios. La de Encuesta marca en rojo si hay una alerta sin revisar.
  const sv=P.encuesta?.respuesta,alertaEncuesta=sv&&!sv.revisado_at&&(sv.rating_general<=2||sv.cobro_confirmado===false);
  const etiquetaEncuesta=sv?`Encuesta <span class="rmp-tab-note is-stars${alertaEncuesta?' is-alert':''}">${'★'.repeat(sv.rating_general)}</span>`:`Encuesta${P.encuesta?.enviado?' <span class="rmp-tab-note">sin respuesta</span>':''}`;
  $('rmp-tabs').innerHTML=[['detalle','Detalle'],['encuesta',etiquetaEncuesta],['cambios',`Cambios${hist?` (${hist})`:''}`]].map(([id,t])=>`<button type="button" class="${P.tab===id?'is-active':''}" onclick="RemitoPanel.tab('${id}')">${t}</button>`).join('');
  $('rmp-body').innerHTML=P.tab==='cambios'?renderCambios(r):P.tab==='encuesta'?renderEncuesta():renderDetalle(r,s);
  renderFoot();
}

/* Medios de pago: los remitos nuevos los guardan en customer_payment_*; los viejos en pago_1/pago_2. */
const mediosPago=r=>window.AuxMedioPago?.delRemito?.(r)||[[r.pago_1_metodo,r.pago_1_monto],[r.pago_2_metodo,r.pago_2_monto]].filter(([m])=>m).map(([m,v])=>({label:String(m).charAt(0).toUpperCase()+String(m).slice(1),amount:v}));
/* Resumen arriba del detalle: lo cobrado en el lugar, cómo se pagó y lo que hay que mirar. */
function resumen(r,pagos){
  const cobrado=mediosPago(r).reduce((t,m)=>t+(Number(m.amount)||0),0);
  const medios=mediosPago(r).map(m=>esc(m.label)).join(' + ');
  const marcas=[];
  if(r.status==='anulado')marcas.push(['void','Remito anulado']);
  else if(r.firmado_at||['firmado','cerrado_admin'].includes(r.status))marcas.push(['ok','Firmado por el cliente']);
  else marcas.push(['warn','Sin firmar todavía']);
  const enNo=CONFORMIDADES.filter(([col])=>col!=='conformidad_arrastre'&&r[col]===false).length;
  if(enNo)marcas.push(['warn',`${enNo} ${enNo===1?'conformidad':'conformidades'} en "No"`]);
  if(r.conformidad_arrastre===true)marcas.push(['warn','Arrastre activado']);
  if(porRevisar(r))marcas.push(['danger','Cargos por revisar']);
  return`<section class="rmp-summary"><div class="rmp-summary-main"><small>Cobrado en el lugar</small><b>${cobrado?money(cobrado):'—'}</b><span>${medios||(pagos?'':'Sin pago informado')}</span></div><div class="rmp-summary-marks">${marcas.map(([c,t])=>`<span class="rmp-mark is-${c}"><i></i>${t}</span>`).join('')}</div></section>`;
}

function renderDetalle(r,s){
  const campo=col=>CORREGIBLES.find(c=>c.col===col);
  const aviso=porRevisar(r)?`<div class="rmp-alert is-review"><div><b>Cargos por revisar</b><span>El chofer informó cargos que Administración todavía no aprobó.</span></div>${r.operator_service_id&&isAdmin()?`<button class="rmp-btn" type="button" onclick="RemitoPanel.revisar()">Revisar cargos</button>`:''}</div>`:'';
  const anulado=r.status==='anulado'?`<div class="rmp-alert"><div><b>Remito anulado</b><span>No cuenta para rendiciones ni facturación.</span></div></div>`:'';
  const editando=P.editing?`<div class="rmp-alert is-edit"><div><b>Corrigiendo datos</b><span>Solo datos administrativos. Lo que firmó el cliente queda como está.</span></div></div>`:'';
  const clienteVehiculo=seccion('Cliente y vehículo',['razon_social','cuit','telefono','email_cliente','patente','marca_modelo'].map(c=>fila(campo(c).label,valorCampo(campo(c),r))).join(''));
  const irServicio=r.operator_service_id&&isAdmin()?`<button class="rmp-link" type="button" onclick="RemitoPanel.irAlServicio()">Editar en el servicio ↗</button>`:'';
  const tipo=s?.tipo||'';
  const servicio=seccion('Servicio y recorrido',
    fila('N° de servicio',valorCampo(campo('nro_servicio'),r))+
    fila('Tipo',tipo?esc(tipo):'<span class="rmp-empty">Sin clasificar</span>')+
    fila('Desde',esc(r.origen||'—'))+fila('Hasta',esc(r.destino||'—'))+
    fila('Km',r.km_reales!=null?`${Number(r.km_reales).toLocaleString('es-AR')} km`:'<span class="rmp-empty">Sin cargar</span>')+relevoFilas(P.relevo),irServicio);
  const aprobado=r.accepted_imp_total_extras!=null&&Number(r.accepted_imp_total_extras)!==Number(r.imp_total_extras||0);
  const pagos=mediosPago(r).map(m=>`${esc(m.label)} ${m.amount!=null?money(m.amount):''}`).join(' + ');
  const cargos=seccion('Cargos y pago',
    fila('Peajes cobrados al cliente',money(r.imp_peaje))+fila('Excedente',money(r.imp_excedente))+(Number(r.imp_otros)?fila('Otros',money(r.imp_otros)):'')+
    fila('<b>Total firmado</b>',`<b>${money(r.imp_total_extras)}</b>`)+
    (aprobado?fila('Aprobado por Administración',`<b>${money(r.accepted_imp_total_extras)}</b>`):'')+
    fila('Pago',pagos||'<span class="rmp-empty">Sin pago informado</span>'),locked('Firmado por el cliente'));
  const conf=seccion('Conformidades',CONFORMIDADES.map(([col,l])=>{
    const v=r[col];
    const txt=col==='conformidad_arrastre'?(v===true?'<span class="rmp-warn">Activada</span>':'No'):v===true?'Sí':v===false?'<span class="rmp-warn">No</span>':'<span class="rmp-empty">Sin dato</span>';
    return fila(l,txt);
  }).join(''),locked('Firmado por el cliente'));
  const obs=seccion('Observaciones',`<div class="rmp-obs">${valorCampo(campo('observaciones'),r)}</div>`);
  const fotos=Array.isArray(r.foto_urls)?r.foto_urls:[];
  const media=seccion(`Fotos y firma`,`<div class="rmp-media">${fotos.map(u=>`<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Foto del servicio" loading="lazy"></a>`).join('')||'<span class="rmp-empty">Sin fotos</span>'}</div>
    <div class="rmp-sign">${r.firma_imagen_url?`<img src="${esc(r.firma_imagen_url)}" alt="Firma del cliente"><span>Firmado el ${esc(fecha(r.firmado_at))}</span>`:'<span class="rmp-empty">Sin firma</span>'}</div>`);
  return aviso+avisoCobro()+anulado+editando+`<div class="rmp-cards">${resumen(r,pagos)}${clienteVehiculo}${servicio}${renderPeajesServicio(r,P.peajes)}${renderCobro()}${cargos}${conf}${obs}${media}</div>`+(P.annulling?renderAnular():'');
}

async function cargarPeajes(r){
  try{const {data,error}=await _db.rpc('get_driver_remito_history_v3',{p_remito_id:Number(r.remito_id)});if(error)throw error;return data;}
  catch(e){return{load_error:true};}
}
function renderPeajesServicio(r,d){
  if(!r.operator_service_id&&!d?.service_id&&!d?.history_tolls?.length)return '';
  if(d?.load_error)return seccion('Peajes del servicio','<p class="rmp-empty">No se pudo cargar el detalle de peajes. Volvé a abrir el remito para reintentar.</p>');
  if(!d)return '';
  const lines=d.history_tolls??d.approved_tolls??[],approved=lines.filter(t=>t.display_status==='approved'||(!t.display_status&&d.service_tolls_approved));
  const total=approved.length?approved.reduce((n,t)=>n+(Number(t.total_amount)||0),0):d.service_tolls_approved?Number(d.accepted_toll_total)||0:0;
  const states={planned:'Previsto',reported:'Informado',approved:'Aprobado',rejected:'Rechazado'};
  const rows=lines.map(t=>fila(`${esc(t.toll_name||'Peaje')}${Number(t.quantity)>1?' ×'+Number(t.quantity):''}`,
    `<span class="rmp-toll-amount"><b>${money(t.total_amount)}</b><small>${t.payer_agent==='provider'?'A cargo de la prestadora':'A cargo del cliente'}${states[t.display_status]?' · '+states[t.display_status]:''}</small></span>`)).join('');
  return seccion('Peajes del servicio',(rows||'<p class="rmp-empty">Sin peajes registrados.</p>')+
    (d.service_tolls_approved?fila('<b>Total aprobado</b>',`<b>${money(total)}</b>`):'')+
    '<p class="rmp-toll-note">Incluye previstos e informados. No equivale al efectivo cobrado por el chofer.</p>');
}

/* ── Cobro del servicio particular (lo que informó el chofer) ─────────────── */
const MEDIOS_COBRO={cash:'Efectivo',transfer:'Transferencia',card:'Tarjeta',mercado_pago:'Mercado Pago',other:'Otro',to_define:'A definir'};
const puedeRevisarCobro=()=>['administracion','operador'].includes(role());
async function cargarCobro(remitoId){
  if(typeof _db==='undefined')return null;
  try{const {data,error}=await _db.rpc('get_service_collection_v1',{p_remito_id:Number(remitoId)});return error?null:data||null}catch(e){return null}
}
function avisoCobro(){
  const c=P.cobro;if(!c||c.status!=='pending')return'';
  return`<div class="rmp-alert is-review"><div><b>Cobro del servicio por aprobar</b><span>El chofer informó ${c.not_collected?'que no cobró el saldo':'el cobro del saldo'}. Al aprobarlo se registra como pago del servicio.</span></div></div>`;
}
function renderCobro(){
  const c=P.cobro;if(!c)return'';
  const estado={pending:'<span class="rmp-warn">Por aprobar</span>',approved:'Aprobado',rejected:'<span class="rmp-warn">Rechazado</span>'}[c.status]||esc(c.status);
  const lineas=(c.lines||[]).map(l=>fila(esc(MEDIOS_COBRO[l.method]||l.method),money(l.amount))).join('');
  const cuerpo=(c.not_collected?fila('Saldo','<span class="rmp-warn">No cobrado</span>')+fila('Motivo',esc(c.reason||'—')):lineas+fila('<b>Cobrado</b>',`<b>${money(c.collected_total)}</b>`))+
    fila('Presupuesto',money(c.quoted_total))+fila('Pagado del servicio',money(c.paid))+fila('Saldo pendiente',Number(c.balance)>0?`<span class="rmp-warn">${money(c.balance)}</span>`:money(0))+
    fila('Estado',estado)+(c.review_note?fila('Nota',esc(c.review_note)):'');
  const acciones=c.status==='pending'&&puedeRevisarCobro()?(P.rechazandoCobro
    ?`<label class="rmp-field"><span>Motivo del rechazo</span><textarea id="rmp-cobro-nota" rows="2" maxlength="500" placeholder="Ej.: el cliente dice que pagó otro monto"></textarea></label><div class="rmp-actions"><span></span><button class="rmp-btn ghost" type="button" onclick="RemitoPanel.cobro('cancelar')">Cancelar</button><button class="rmp-btn danger" type="button" onclick="RemitoPanel.cobro('rechazar')">Rechazar cobro</button></div>`
    :`<div class="rmp-actions"><span></span><button class="rmp-btn" type="button" onclick="RemitoPanel.cobro('pedir-rechazo')">Rechazar</button><button class="rmp-btn primary" type="button" onclick="RemitoPanel.cobro('aprobar')"${P.busy?' disabled':''}>${c.not_collected?'Aprobar (queda pendiente)':'Aprobar cobro'}</button></div>`):'';
  return seccion('Cobro del servicio · particular',cuerpo+acciones);
}
async function revisarCobro(accion){
  const c=P.cobro;if(!c)return;
  if(accion==='pedir-rechazo'){P.rechazandoCobro=true;return render()}
  if(accion==='cancelar'){P.rechazandoCobro=false;return render()}
  const nota=accion==='rechazar'?String($('rmp-cobro-nota')?.value||'').trim():null;
  if(accion==='rechazar'&&!nota){window.toast?.('Indicá el motivo del rechazo','error');return}
  P.busy=true;render();
  try{
    const {error}=await _db.rpc('review_service_collection_v1',{p_report_id:c.report_id,p_decision:accion==='aprobar'?'approved':'rejected',p_note:nota});
    if(error)throw error;
    P.cobro=await cargarCobro(P.remito.remito_id);P.rechazandoCobro=false;
    window.operationFeedback?.(accion==='aprobar'?'Cobro aprobado':'Cobro rechazado',accion==='aprobar'?'Quedó registrado como pago del servicio.':'El saldo sigue pendiente.','success',2400);
  }catch(e){window.toast?.(e.message||'No se pudo revisar el cobro','error')}
  finally{P.busy=false;render()}
}

function renderAnular(){
  return`<section class="rmp-sec rmp-annul" id="rmp-annul"><h3>Anular remito</h3>
    <p>El remito queda en el listado como <b>Anulado</b> y deja de contar para rendiciones y facturación. No se puede deshacer.</p>
    <label class="rmp-field"><span>Motivo</span><textarea id="rmp-annul-motivo" rows="2" maxlength="500" placeholder="Ej.: cargado dos veces, servicio no realizado"></textarea></label>
    <label class="rmp-check"><input type="checkbox" id="rmp-annul-check"> Confirmo que quiero anular este remito</label></section>`;
}

function renderCambios(r){
  const hist=(Array.isArray(r.historial_ediciones)?r.historial_ediciones:[]).slice().reverse();
  const label=col=>CORREGIBLES.find(c=>c.col===col)?.label||({status:'Estado',_creacion:'Creación'}[col]||col);
  const items=hist.map(h=>{
    const cs=(h.cambios||[]).map(c=>c.campo==='_creacion'?`<li>Creado (${esc(c.despues||'')})</li>`:`<li><b>${esc(label(c.campo))}</b>: <s>${esc(c.antes??'—')}</s> → ${esc(c.despues??'—')}</li>`).join('');
    return`<li class="rmp-tl-item"><div class="rmp-tl-head"><b>${esc(h.user_nombre||'—')}</b><span>${esc(fecha(h.fecha))}</span></div>${h.motivo?`<div class="rmp-tl-reason">“${esc(h.motivo)}”</div>`:''}<ul>${cs}</ul></li>`;
  }).join('');
  const hito=(t,f)=>`<li class="rmp-tl-item is-base"><div class="rmp-tl-head"><b>${t}</b><span>${esc(fecha(f))}</span></div></li>`;
  const base=(r.firmado_at?hito('Firmado por el cliente',r.firmado_at):'')+hito(`Cargado por ${esc(r.users?.full_name||(r.document_source==='external_provider'?'Tercerizado':'—'))}`,r.created_at_device);
  return`${hist.length?'':'<p class="rmp-empty rmp-pad">Sin correcciones desde que se cargó.</p>'}<ol class="rmp-timeline">${items}${base}</ol>`;
}

function renderFoot(){
  const r=P.remito,foot=$('rmp-foot');if(!r||!foot)return;
  if(P.editing){
    const n=cambios().length,motivo=($('rmp-motivo')?.value||'').trim();
    const prev=$('rmp-motivo')?.value||'';
    if(!$('rmp-motivo')){
      foot.innerHTML=`<div class="rmp-save"><input id="rmp-motivo" maxlength="300" placeholder="Motivo de la corrección (obligatorio)" value="${esc(prev)}"><div class="rmp-save-row"><span id="rmp-changes"></span><button class="rmp-btn ghost" type="button" onclick="RemitoPanel.cancelar()">Cancelar</button><button class="rmp-btn primary" id="rmp-save-btn" type="button" onclick="RemitoPanel.guardar()">Guardar corrección</button></div></div>`;
    }
    $('rmp-changes').textContent=n?`${n} ${n===1?'cambio':'cambios'}`:'Sin cambios';
    $('rmp-save-btn').disabled=!n||!motivo||P.busy;
    return;
  }
  if(P.annulling){
    foot.innerHTML=`<div class="rmp-actions"><span></span><button class="rmp-btn ghost" type="button" onclick="RemitoPanel.cancelar()">Cancelar</button><button class="rmp-btn danger" type="button" onclick="RemitoPanel.confirmarAnular()">Anular remito</button></div>`;
    return;
  }
  const admin=isAdmin();
  const menu=[
    admin&&r.status!=='pendiente'?`<button type="button" onclick="RemitoPanel.pdf()">Descargar PDF</button>`:'',
    r.status==='firmado'&&admin?`<button type="button" onclick="RemitoPanel.whatsapp()">Enviar al cliente</button>`:'',
    puedeAnular()?`<button type="button" class="is-danger" onclick="RemitoPanel.anular()">Anular remito</button>`:'',
  ].filter(Boolean).join('');
  const conRevision=porRevisar(r)&&r.operator_service_id&&admin;
  const principal=conRevision
    ?`<button class="rmp-btn primary" type="button" onclick="RemitoPanel.revisar()">Revisar cargos</button>`
    :admin&&r.status!=='anulado'?`<button class="rmp-btn primary" type="button" onclick="RemitoPanel.corregir()">Corregir datos</button>`:'';
  const secundaria=conRevision&&r.status!=='anulado'?`<button class="rmp-btn" type="button" onclick="RemitoPanel.corregir()">Corregir datos</button>`:'';
  foot.innerHTML=`<div class="rmp-actions">${menu?`<details class="rmp-more"><summary aria-label="Más acciones">⋯</summary><div class="rmp-more-menu">${menu}</div></details>`:'<span></span>'}
    ${r.operator_service_id&&admin?`<button class="rmp-btn ghost" type="button" onclick="RemitoPanel.irAlServicio()">Ir al servicio</button>`:''}${secundaria}${principal}</div>`;
}

function tab(id){if(P.editing&&id!=='detalle')return;P.tab=id;render()}
function corregir(){if(!isAdmin()||!P.remito||P.remito.status==='anulado')return;P.editing=true;P.annulling=false;P.tab='detalle';$('rmp-foot').innerHTML='';render();$('rmp-body').querySelector('[data-rmp-field]')?.focus()}
async function cancelar(){const seq=P.openSeq;if(!await discardChanges()||seq!==P.openSeq)return;P.editing=false;P.annulling=false;$('rmp-foot').innerHTML='';render()}
function anular(){if(!puedeAnular())return;P.annulling=true;P.editing=false;P.tab='detalle';render();$('rmp-annul')?.scrollIntoView({behavior:'smooth',block:'center'});$('rmp-annul-motivo')?.focus()}

function entrada(cs,motivo){
  let nombre='—',id=null;try{nombre=PERFIL_USUARIO?.full_name||'—';id=USUARIO_ACTUAL?.id||null}catch(_){}
  return{fecha:new Date().toISOString(),user_id:id,user_nombre:nombre,motivo,cambios:cs.map(({campo,antes,despues})=>({campo,antes,despues}))};
}
async function persistir(updates,cs,motivo){
  P.busy=true;renderFoot();
  try{
    const res=await actualizarRemitoAdmin(P.remito.remito_id,updates,entrada(cs,motivo),P.remito.historial_ediciones);
    if(!res.ok)throw new Error(res.msg);
    const r=await obtenerRemitoCompleto(P.remito.remito_id);if(r)P.remito=r;
    if(typeof cargarRemitos==='function')cargarRemitos();
    if(typeof actualizarKpisRemitos==='function')actualizarKpisRemitos();
    return true;
  }catch(e){notify('No se pudo guardar: '+(e.message||e),'error');return false}
  finally{P.busy=false}
}
async function guardar(){
  if(!isAdmin()||!P.editing||P.busy)return;
  const cs=cambios(),motivo=($('rmp-motivo')?.value||'').trim();
  if(!cs.length)return;if(!motivo){$('rmp-motivo')?.focus();return notify('Escribí el motivo de la corrección','warn')}
  const updates=Object.fromEntries(cs.map(c=>[c.campo,c.despues]));
  if(await persistir(updates,cs,motivo)){P.editing=false;$('rmp-foot').innerHTML='';render();notify(`Corrección guardada (${cs.length} ${cs.length===1?'cambio':'cambios'})`)}
}
async function confirmarAnular(){
  if(!puedeAnular()||P.busy)return;
  const motivo=($('rmp-annul-motivo')?.value||'').trim();
  if(!motivo){$('rmp-annul-motivo')?.focus();return notify('Escribí el motivo de la anulación','warn')}
  if(!$('rmp-annul-check')?.checked)return notify('Marcá la confirmación para anular','warn');
  if(await persistir({status:'anulado'},[{campo:'status',antes:P.remito.status,despues:'anulado'}],motivo)){P.annulling=false;render();notify('Remito anulado')}
}

function tarjeta(){const d=typeof _mapRemitoRow==='function'?_mapRemitoRow(P.remito):null;if(!d)return null;if(P.servicio){d.srvOrden=P.servicio.service_order_number||d.nroSrv;d.tipoReal=P.servicio.tipo}const el=document.createElement('div');el.setAttribute('data-rem',JSON.stringify(d));return el}
function pdf(){const el=tarjeta();if(el&&typeof descargarRemitoPDF==='function')descargarRemitoPDF(el)}
function whatsapp(){const el=tarjeta();if(!el)return;let d=null;try{d=JSON.parse(el.getAttribute('data-rem'))}catch(_){}if(d&&P.encuesta?.enviado)d.envio={canal:null};if(d&&typeof window.abrirEnvioRemitoCliente==='function'){close();window.abrirEnvioRemitoCliente(d)}else if(typeof compartirRemitoPorWhatsApp==='function')compartirRemitoPorWhatsApp(el)}
function revisar(){const id=P.remito?.operator_service_id;if(!id||!window.AuxiliosRemitoReviewV2?.open)return notify('La revisión de cargos todavía se está cargando','warn');P.editing=false;close();window.AuxiliosRemitoReviewV2.open(id)}
function irAlServicio(){const id=P.remito?.operator_service_id;if(!id)return;const ver=window.OperatorServices?.viewService;if(typeof ver!=='function')return notify('Servicios todavía se está cargando','warn');P.editing=false;close();ver(id)}

// Acciones desde una fila/tarjeta de la tabla (data-rem).
const idDe=card=>{try{return JSON.parse(card.getAttribute('data-rem'))?.id}catch(_){return null}};
const desdeFila={
  ver:card=>{const id=idDe(card);if(id)open(id)},
  corregir:card=>{const id=idDe(card);if(id)open(id,{editar:true})},
  anular:card=>{const id=idDe(card);if(id)open(id,{anular:true})},
  revisar:card=>{let d=null;try{d=JSON.parse(card.getAttribute('data-rem'))}catch(_){}if(d?.operatorServiceId&&window.AuxiliosRemitoReviewV2?.open)window.AuxiliosRemitoReviewV2.open(d.operatorServiceId);else if(d?.id)open(d.id)},
  enviar:card=>{let d=null;try{d=JSON.parse(card.getAttribute('data-rem'))}catch(_){}if(d&&typeof window.abrirEnvioRemitoCliente==='function')window.abrirEnvioRemitoCliente(d)},
  servicio:card=>{let d=null;try{d=JSON.parse(card.getAttribute('data-rem'))}catch(_){}const ver=window.OperatorServices?.viewService;if(d?.operatorServiceId&&typeof ver==='function')ver(d.operatorServiceId);else notify('Servicios todavía se está cargando','warn')},
};
document.addEventListener('click',e=>{
  const more=$('rmp-panel')?.querySelector('details.rmp-more[open]');
  if(more&&(!more.contains(e.target)||e.target.closest('.rmp-more-menu button')))more.removeAttribute('open');
  const btn=e.target.closest?.('[data-rmx-action]');if(!btn)return;
  const card=btn.closest('[data-rem]');const fn=desdeFila[btn.dataset.rmxAction];
  if(card&&fn){e.preventDefault();fn(card)}
});

window.RemitoPanel={open,close,tab,corregir,cancelar,guardar,anular,confirmarAnular,revisar,irAlServicio,pdf,whatsapp,cobro:revisarCobro,_state:P};
})();
