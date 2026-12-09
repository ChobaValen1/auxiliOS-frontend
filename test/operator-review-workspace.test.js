const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const serviceId='11111111-1111-4111-8111-111111111111';
const reportId='22222222-2222-4222-8222-222222222222';
test('mixed coverage keeps provider planning when accepting the customer outbound toll',async()=>{
 const row={toll_report_id:reportId,toll_id:'same-toll',toll_name:'Peaje',quantity:1,unit_amount:1000,payer_agent:'customer',customer_payment_method:'cash'};
 const data={...detail,service:{service_id:serviceId,toll_coverage_mode:'mixed_manual'},planned:{tolls:[{...row,toll_report_id:null,payer_agent:'provider',customer_payment_method:null}],excesses:[]},reported:{tolls:[row],excesses:[]}};
 const app=setup(undefined,data),w=app.window.OperatorServices.S.wizard;
 Object.assign(w,{mode:'edit',administrativeEdit:true,data:{commercial_addons:{toll_coverage_mode:'mixed_manual',tolls:[{...data.planned.tolls[0]}],excess_charges:[]}}});
 await app.review.embed(serviceId);app.review.decideEmbedded('toll',reportId,'accepted');
 assert.equal(w.data.commercial_addons.tolls.length,2);
 assert.deepEqual(w.data.commercial_addons.tolls.map(r=>r.payer_agent).sort(),['customer','provider']);
 assert.equal(w.data.commercial_addons.toll_coverage_mode,'mixed_manual');
});
test('review keeps every planned pass the driver did not report (by count, not just by name)',async()=>{
 const row={toll_report_id:reportId,toll_id:'samb',toll_name:'Samborombón',quantity:1,unit_amount:18000,payer_agent:'customer',customer_payment_method:'transfer'};
 const planned=[{toll_id:'samb',toll_name:'Samborombón',quantity:2,unit_amount:18000,payer_agent:'provider',customer_payment_method:null,toll_report_id:null},{toll_id:'samb',toll_name:'Samborombón',quantity:1,unit_amount:18000,payer_agent:'customer',customer_payment_method:'cash',toll_report_id:null},{toll_id:'hud',toll_name:'Hudson',quantity:2,unit_amount:19600,payer_agent:'customer',customer_payment_method:'cash',toll_report_id:null}];
 const data={...detail,service:{service_id:serviceId,toll_coverage_mode:'mixed_manual'},planned:{tolls:planned,excesses:[]},reported:{tolls:[row],excesses:[]}};
 const app=setup(undefined,data),w=app.window.OperatorServices.S.wizard;
 Object.assign(w,{mode:'edit',administrativeEdit:true,data:{commercial_addons:{toll_coverage_mode:'mixed_manual',tolls:[{...row}],excess_charges:[]}}});
 await app.review.embed(serviceId);
 const got=w.data.commercial_addons.tolls.map(r=>[r.toll_id,r.payer_agent,r.quantity,!!r.toll_report_id]).sort((a,b)=>String(a).localeCompare(String(b)));
 // La pasada del cliente informada reemplaza la planificada; las dos de la prestadora y las dos de Hudson quedan.
 assert.deepEqual(got,[['hud','customer',2,false],['samb','customer',1,true],['samb','provider',2,false]]);
});
test('a planned ×2 with only one reported pass keeps the other pass',async()=>{
 const row={toll_report_id:reportId,toll_id:'samb',toll_name:'Samborombón',quantity:1,unit_amount:18000,payer_agent:'provider',customer_payment_method:null};
 const data={...detail,service:{service_id:serviceId,toll_coverage_mode:'provider_roundtrip'},planned:{tolls:[{...row,toll_report_id:null,quantity:2}],excesses:[]},reported:{tolls:[row],excesses:[]}};
 const app=setup(undefined,data),w=app.window.OperatorServices.S.wizard;
 Object.assign(w,{mode:'edit',administrativeEdit:true,data:{commercial_addons:{toll_coverage_mode:'provider_roundtrip',tolls:[{...row}],excess_charges:[]}}});
 await app.review.embed(serviceId);
 const rows=w.data.commercial_addons.tolls;
 assert.equal(rows.reduce((n,r)=>n+r.quantity,0),2);
 assert.equal(rows.filter(r=>!r.toll_report_id).length,1);
});
test('cancelling finish-time prompt does not close the service',async()=>{
 const app=setup({decisions:{['toll:'+reportId]:{value:'accepted'}},note:''});
 app.window.AuxiliosFinishTime.ask=async()=>null;
 await app.review.embed(serviceId);await app.review.finalizeEmbedded();
 assert.equal(app.calls.some(c=>c.name==='finalize_operator_service_at_v1'),false);
});
const detail={
  service:{service_id:serviceId},remito:{remito_id:42},can_resolve:true,administrative_revision:0,
  planned:{tolls:[],excesses:[]},
  reported:{tolls:[{toll_report_id:reportId,toll_name:'Peaje',quantity:1,unit_amount:18000,customer_payment_method:'cash'}],excesses:[]}
};

function setup(draft={decisions:{},note:''},reviewDetail=detail){
  const calls=[],alerts=[],host={innerHTML:'',querySelector:()=>null};
  const document={getElementById:id=>id==='osv4-review-slot'?host:null,querySelector:()=>null,querySelectorAll:()=>[]};
  const window={OperatorServices:{S:{wizard:{dirty:false,serviceId}},loadServices:async()=>{}},toast:()=>{},alert:message=>alerts.push(message),cerrarNuevoServicio:()=>{}};
  const db={rpc:async(name,args)=>{calls.push({name,args});if(name==='get_operator_service_remito_review_v3')return{data:reviewDetail};if(name==='get_operator_service_charge_review_report_v1')return{data:draft};return{data:{status:'completed'}}}};
  window.AuxiliosFinishTime={ask:async()=>new Date(),finalize:(id,date,mode,payload)=>db.rpc('finalize_operator_service_at_v1',{p_service_id:id,p_finished_at:date.toISOString(),p_mode:mode,p_payload:payload})};
  const context={document,window,PERFIL_USUARIO:{role:'operador'},_db:db,setInterval:()=>0,clearInterval:()=>{},setTimeout:()=>0,console,Intl,Number,String,Math,Map,Set,JSON};
  vm.runInNewContext(fs.readFileSync('operator-remito-review-v2.js','utf8'),context);
  return{review:window.AuxiliosRemitoReviewV2,calls,alerts,host,window};
}

test('finalizar con una diferencia pendiente muestra el aviso y no guarda ni cierra',async()=>{
  const app=setup();await app.review.embed(serviceId);
  await app.review.finalizeEmbedded();
  assert.match(app.alerts[0],/Debés aprobar o rechazar todas las diferencias/);
  assert.equal(app.calls.filter(call=>call.name==='finalize_operator_service_at_v1').length,0);
  app.review.decideEmbedded('toll',reportId,'accepted');
  await app.review.finalizeEmbedded();
  assert.equal(app.calls.filter(call=>call.name==='finalize_operator_service_at_v1').length,1);
});

test('las decisiones pendientes se recuperan y exigen motivo al rechazar',async()=>{
  const key=`toll:${reportId}`;
  const app=setup({decisions:{[key]:{value:'rejected',reason:'Duplicado'}},note:'Consultar peaje'});
  await app.review.embed(serviceId);
  // Sin nota ni "Dejar pendiente" en la lista: Guardar cambios conserva las decisiones.
  assert.doesNotMatch(app.host.innerHTML,/Dejar pendiente|Nota para dejar pendiente|Finalizar y cerrar/);
  assert.match(app.host.innerHTML,/Sin diferencias/);   // la decisión recuperada ya resuelve la única diferencia
  assert.match(app.review.reviewReport(),/Duplicado/);assert.doesNotMatch(app.host.innerHTML,/os-embedded-difference/);
  await app.review.finalizeEmbedded();
  const call=app.calls.find(entry=>entry.name==='finalize_operator_service_at_v1');
  assert.equal(call.args.p_payload.tolls[0].decision,'rejected');
  assert.equal(call.args.p_payload.tolls[0].reason,'Duplicado');
});

test('la diferencia muestra el importe realmente planificado',async()=>{
  const planned={...detail,planned:{tolls:[{toll_name:'Peaje',quantity:1,unit_amount:15000}],excesses:[]}};
  const app=setup(undefined,planned);await app.review.embed(serviceId);
  // U10: tarjeta lado a lado (servicio | informó el chofer); el total planificado va en la columna del servicio.
  assert.match(app.host.innerHTML,/<span>En el servicio<\/span><span>Informó el chofer<\/span>/);
  assert.match(app.host.innerHTML,/<div class="os-cmp-row[^"]*"><span>Total<\/span><b>\$(&nbsp;|\s)*15\.000/);
});

test('dejar pendiente guarda la nota y las decisiones individuales',async()=>{
  const app=setup();await app.review.embed(serviceId);
  app.review.decideEmbedded('toll',reportId,'rejected');
  app.review.reasonEmbedded('toll',reportId,'Comprobante duplicado');app.review.confirmRejection('toll',reportId);
  app.review.noteEmbedded('Consultar al chofer');
  await app.review.leavePending();
  const call=app.calls.find(entry=>entry.name==='save_operator_service_review_draft_v1');
  assert.equal(call.args.p_note,'Consultar al chofer');
  assert.equal(call.args.p_decisions[`toll:${reportId}`].reason,'Comprobante duplicado');
});

test('una corrección administrativa no exige aprobar una línea que no vino del chofer',async()=>{
  const corrected={...detail,reported:{...detail.reported,tolls:[
    {...detail.reported.tolls[0],administratively_excluded:true},
    {review_line_client_id:'33333333-3333-4333-8333-333333333333',toll_name:'Peaje corregido',quantity:1,unit_amount:18000,customer_payment_method:'cash'}
  ]}};
  const app=setup(undefined,corrected);await app.review.embed(serviceId);
  assert.match(app.host.innerHTML,/Sin diferencias con lo informado por el chofer/);
  assert.doesNotMatch(app.host.innerHTML,/Dejar pendiente/);
  await app.review.finalizeEmbedded();
  const tolls=app.calls.find(entry=>entry.name==='finalize_operator_service_at_v1').args.p_payload.tolls;
  assert.equal(tolls[0].decision,'rejected');
  assert.equal(tolls[1].decision,'adjusted');
});

test('aprobar reemplaza el peaje en la misma fila, con Cliente, importe y pago; repetir no duplica',async()=>{
 const item={...detail.reported.tolls[0],toll_id:'peaje-1',quantity:1,unit_amount:1500};const data={...detail,reported:{tolls:[item],excesses:[]}};const app=setup(undefined,data);const wizard=app.window.OperatorServices.S.wizard;Object.assign(wizard,{mode:'edit',administrativeEdit:true,serviceId,data:{commercial_addons:{toll_coverage_mode:'provider_roundtrip',tolls:[{...item,unit_amount:1000,payer_agent:'provider'}],excess_charges:[]}}});await app.review.embed(serviceId);app.review.decideEmbedded('toll',reportId,'accepted');app.review.decideEmbedded('toll',reportId,'accepted');const rows=wizard.data.commercial_addons.tolls;assert.equal(rows.length,1);assert.equal(rows[0].unit_amount,1500);assert.equal(rows[0].payer_agent,'customer');assert.equal(rows[0].customer_payment_method,'cash');assert.equal(wizard.dirty,true);
});
test('rechazar quita el cargo administrativo y exige motivo antes de guardar pendiente',async()=>{
 const app=setup();const wizard=app.window.OperatorServices.S.wizard;Object.assign(wizard,{mode:'edit',administrativeEdit:true,serviceId,data:{commercial_addons:{tolls:[{...detail.reported.tolls[0]}],excess_charges:[]}}});await app.review.embed(serviceId);app.review.decideEmbedded('toll',reportId,'rejected');assert.equal(wizard.data.commercial_addons.tolls.length,1);app.review.noteEmbedded('Pendiente de control');await app.review.leavePending();assert.equal(app.calls.filter(c=>c.name==='save_operator_service_review_draft_v1').length,0);app.review.reasonEmbedded('toll',reportId,'Duplicado');app.review.confirmRejection('toll',reportId);assert.equal(wizard.data.commercial_addons.tolls.length,0);assert.equal(app.review.getSaveState(serviceId).decisions['toll:'+reportId].reason,'Duplicado');
});
test('finalizar con formulario modificado guarda antes de cerrar y se detiene si guardar falla',async()=>{
 const app=setup();await app.review.embed(serviceId);app.review.decideEmbedded('toll',reportId,'accepted');app.window.OperatorServices.S.wizard.dirty=true;let saves=0;app.window.guardarServicioWorkspace=async()=>{saves++;return false};await app.review.finalizeEmbedded();assert.equal(saves,1);assert.equal(app.calls.filter(c=>c.name==='finalize_operator_service_at_v1').length,0);
});

test('aprobar quita el aviso y muestra Aprobado sin guardar en el informe del original',async()=>{
 const app=setup();await app.review.embed(serviceId);app.review.decideEmbedded('toll',reportId,'accepted');
 assert.doesNotMatch(app.host.innerHTML,/class="os-embedded-difference"/);assert.match(app.review.reviewReport(),/Aprobado/);assert.match(app.review.reviewReport(),/Sin guardar/);assert.match(app.review.reviewReport(),/18.000/);
});
test('el rechazo no se completa sin motivo y al confirmarlo pasa al informe',async()=>{
 const app=setup();await app.review.embed(serviceId);app.review.decideEmbedded('toll',reportId,'rejected');app.review.confirmRejection('toll',reportId);
 assert.match(app.host.innerHTML,/Confirmar rechazo/);await app.review.finalizeEmbedded();assert.equal(app.calls.filter(c=>c.name==='finalize_operator_service_at_v1').length,0);
 app.review.reasonEmbedded('toll',reportId,'<No autorizado>');app.review.confirmRejection('toll',reportId);
 assert.doesNotMatch(app.host.innerHTML,/class="os-embedded-difference"/);assert.match(app.review.reviewReport(),/Rechazado/);assert.match(app.review.reviewReport(),/&lt;No autorizado&gt;/);
});
test('Ver servicio carga decisiones guardadas y no permite mutarlas ni finalizar',async()=>{
 const app=setup({decisions:{['toll:'+reportId]:{value:'rejected',reason:'Duplicado',saved:true}}});
 app.window.OperatorServices.S.wizard.mode='view';await app.review.embed(serviceId);
 assert.equal(app.host.innerHTML,'');assert.match(app.review.reviewReport(),/Decisión guardada/);app.review.decideEmbedded('toll',reportId,'accepted');await app.review.finalizeEmbedded();
 assert.match(app.review.reviewReport(),/Rechazado/);assert.equal(app.calls.filter(c=>c.name==='finalize_operator_service_at_v1').length,0);
});
test('el estado de rechazo guardado no depende de que el cargo siga en la matriz administrativa',async()=>{
 const original=detail.reported.tolls[0],data={...detail,original_reported:detail.reported,reported:{tolls:[{...original,administratively_excluded:true}],excesses:[]}};
 const app=setup({decisions:{['toll:'+reportId]:{value:'rejected',reason:'Duplicado',saved:true}}},data);await app.review.embed(serviceId);
 assert.doesNotMatch(app.host.innerHTML,/class="os-embedded-difference"/);assert.match(app.review.reviewReport(),/Rechazado/);assert.match(app.review.reviewReport(),/Duplicado/);
});

test('U10: una tarjeta por peaje con las pasadas iguales juntas y las diferencias marcadas',async()=>{
  const pass=i=>({toll_report_id:`33333333-3333-4333-8333-33333333333${i}`,toll_id:'illia',toll_name:'Peaje Illia',quantity:1,unit_amount:2900,total_amount:2900,payer_agent:'customer',customer_payment_method:'cash'});
  const data={...detail,planned:{tolls:[{toll_id:'illia',toll_name:'Peaje Illia',quantity:1,unit_amount:4800,total_amount:4800,payer_agent:'customer'}],excesses:[]},reported:{tolls:[pass(1),pass(2)],excesses:[]}};
  const app=setup(undefined,data);await app.review.embed(serviceId);
  const html=app.host.innerHTML;
  assert.equal((html.match(/class="os-embedded-difference os-cmp"/g)||[]).length,1);
  assert.match(html,/<header><b>Por revisar<\/b><em>1<\/em>/);
  assert.match(html,/<div class="os-cmp-row is-changed"><span>Cantidad<\/span><b>×1<\/b><b>×2<\/b><\/div>/);
  assert.match(html,/<div class="os-cmp-row is-changed"><span>Importe<\/span>/);
  assert.match(html,/<div class="os-cmp-row"><span>Quién paga<\/span><b>Cliente<\/b><b>Cliente<\/b><\/div>/);
  assert.match(html,/class="os-cmp-tag is-up">\+\$(&nbsp;|\s)*1\.000/);   // 2 × 2.900 − 4.800
  assert.match(html,/>Aprobar ×2<\/button>/);
});
