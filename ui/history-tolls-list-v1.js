/* Historial list data and presentation. Separate from customer collections. */
(()=>{'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount=v=>Number(v)||0;
const money=v=>'$ '+amount(v).toLocaleString('es-AR',{maximumFractionDigits:2});
const statuses={approved:'Aprobado',reported:'Informado',planned:'Previsto',rejected:'Rechazado'};
/* Quién paga y, si paga el cliente, cómo (Efectivo, Transferencia…): el chofer lo necesita para rendir. */
const METHODS={cash:'Efectivo',transfer:'Transferencia',card:'Tarjeta',mercado_pago:'Mercado Pago',other:'Otro',not_collected:'No cobrado',to_define:'A definir'};
const method=t=>{const m=t.customer_payment_method||(t.payment_method&&METHODS[t.payment_method]?t.payment_method:'');return m?(METHODS[m]||m):''};
const payerText=(t,long)=>t.payer_agent==='provider'?'Prestadora':t.payer_agent==='customer'?(method(t)?'Cliente · '+method(t):long?'Cliente · medio sin informar':'Cliente'):long?'Responsable sin informar':'Sin informar';
async function enrich(rows,db,kind){
  const selected=kind==='services'?rows.filter(r=>['completed','cancelled'].includes(r.status)):rows;
  const key=kind==='services'?'service_id':'id',ids=[...new Set(selected.map(r=>r[key]).filter(Boolean))],found=new Map();
  for(let offset=0;offset<ids.length;offset+=100){
    const chunk=ids.slice(offset,offset+100),args=kind==='services'?{p_service_ids:chunk}:{p_remito_ids:chunk.map(Number)};
    try{
      const {data,error}=await db.rpc('get_history_list_tolls_v1',args);if(error)throw error;
      for(const item of data?.[kind]||[])found.set(String(item[kind==='services'?'service_id':'remito_id']),item);
    }catch(error){console.warn('[Historial peajes]',error.message||'No se pudo cargar');}
  }
  for(const row of selected)row.historyTolls=found.get(String(row[key]))||{load_error:true};
  return rows;
}
function render(data,{heading=false,compact=false}={}){
  if(!data||data.load_error)return'<div class="hlt hlt-error">Peajes no disponibles</div>';
  const all=Array.isArray(data.history_tolls)?data.history_tolls:[];
  /* Con el remito aprobado valen los peajes aprobados (lo que usa Facturación): lo previsto que no quedó ya no se cuenta. */
  const rows=all.some(t=>t.display_status==='approved')?all.filter(t=>t.display_status==='approved'||t.display_status==='rejected'):all;
  if(!rows.length&&amount(data.accepted_toll_total)>0)return`<div class="hlt">${heading?'<span class="hlt-heading">Peajes</span>':''}<strong>${money(data.accepted_toll_total)}</strong><small>Aprobados · sin desglose</small></div>`;
  if(!rows.length)return'<div class="hlt hlt-empty">Sin peajes registrados</div>';
  const total=rows.filter(t=>t.display_status!=='rejected').reduce((n,t)=>n+amount(t.total_amount),0);
  const planned=rows.some(t=>t.display_status==='planned');
  /* Compacto (tabla del Historial de Servicios): total y cantidad en dos renglones; el detalle va en el título y en el servicio. */
  if(compact){
    const count=rows.reduce((n,t)=>n+Math.max(1,amount(t.quantity)),0),payers=[...new Set(rows.map(t=>t.payer_agent==='customer'&&method(t)?method(t):payerText(t,false)))];
    const detail=rows.map(t=>`${t.toll_name||'Peaje'}${amount(t.quantity)>1?' ×'+amount(t.quantity):''}: ${money(t.total_amount)} · ${payerText(t,true)} (${statuses[t.display_status]||'Informado'})`).join('\n');
    return`<div class="hlt hlt-compact" data-ax-explica title="${esc(detail)}"><strong class="hlt-total">${money(total)}</strong><small>${count} peaje${count===1?'':'s'} · ${esc(payers.join(' y '))}${planned?' · incluye previstos':''}</small></div>`;
  }
  /* Facturación le cobra a la prestadora sólo lo que pagó la prestadora; lo del cliente se rinde aparte. */
  const live=rows.filter(t=>t.display_status!=='rejected'),byPayer=p=>live.filter(t=>t.payer_agent===p).reduce((n,t)=>n+amount(t.total_amount),0),prov=byPayer('provider'),cust=byPayer('customer');
  const split=prov>0&&cust>0?`<small class="hlt-note">Prestadora ${money(prov)} · Cliente ${money(cust)}</small>`:'';
  return`<div class="hlt">${heading?'<span class="hlt-heading">Peajes</span>':''}<strong class="hlt-total">${money(total)}</strong>${planned?'<small class="hlt-note">Incluye previstos</small>':''}${split}<ul class="hlt-list">${rows.map(t=>{
    const payer=payerText(t,true);
    const qty=amount(t.quantity)>1?' ×'+amount(t.quantity):'';
    return`<li><span class="hlt-name">${esc(t.toll_name||'Peaje')}${qty}</span><span class="hlt-amount">${money(t.total_amount)}</span><small>${esc(payer)} · ${statuses[t.display_status]||'Informado'}</small></li>`;
  }).join('')}</ul></div>`;
}
window.AuxiliosHistoryTolls={enrichRemitos:(rows,db)=>enrich(rows,db,'remitos'),enrichServices:(rows,db)=>enrich(rows,db,'services'),render};
})();
