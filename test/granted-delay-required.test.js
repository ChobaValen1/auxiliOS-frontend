const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function runtime(fieldModes){
 const toasts=[],calls=[];
 const O={S:{drivers:[],trucks:[],moduleConfig:{field_modes:fieldModes}},num:Number,canManage:()=>true,canRead:()=>true,loadServices:async()=>{}};
 const window={OperatorServices:O,OperatorServiceWorkspaceV2:{render(){}},dispatchEvent(){},addEventListener(){}};
 const rpc=async(name,args)=>{calls.push({name,args});return{data:{}};};
 vm.runInNewContext(fs.readFileSync('operator-service-wizard.js','utf8'),{window,document:{getElementById:()=>null,querySelectorAll:()=>[]},_db:{rpc},console,toast:m=>toasts.push(String(m)),setTimeout(){},clearTimeout(){},CustomEvent:function(){},crypto:require('node:crypto').webcrypto});
 return{O,window,toasts,calls};
}
async function filled(fieldModes){
 const r=runtime(fieldModes);await r.window.abrirNuevoServicio();const w=r.O.S.wizard;
 Object.assign(w.data,{company_id:'c',billing_base_id:'b',primary_concept_id:'p',service_order_number:'QA',origin:'O',destination:'D'});
 w.context={};w.items=[{concept_id:'p',has_price:true}];return r;
}
const demora=t=>t.some(x=>/demora otorgada/i.test(x));
test('Demora otorgada obligatoria: al crear hay que elegirla, y «Sin demora» vale',async()=>{
 const r=await filled({granted_delay:'required'});
 await r.window.guardarServicioWorkspace();
 assert.ok(demora(r.toasts),'pide elegir la demora');
 r.toasts.length=0;r.window.osSetServicio('granted_delay_minutes','0');
 await r.window.guardarServicioWorkspace();
 assert.ok(!demora(r.toasts),'«Sin demora» elegida explícitamente es válida');
});
test('Demora otorgada opcional no frena la creación',async()=>{
 const r=await filled({granted_delay:'optional'});
 await r.window.guardarServicioWorkspace();
 assert.ok(!demora(r.toasts));
});
test('Configuración permite Obligatorio para la demora otorgada',()=>{
 const src=fs.readFileSync('service-module-configuration.js','utf8');
 assert.doesNotMatch(src,/OPERATOR_MODES=\{[^}]*granted_delay/);
 assert.doesNotMatch(fs.readFileSync('operator-service-workspace-reactive-v1.js','utf8'),/\['customer_phone','granted_delay','secondary_items'\]/);
});
test('El formulario marca en rojo los campos configurables sólo si están en Obligatorio',()=>{
 const src=fs.readFileSync('operator-service-wizard.js','utf8');
 const fn=src.slice(src.indexOf('function markMissingFields('),src.indexOf('first?.focus();return count;}'));
 for(const [key,id] of [['estimated_arrival','osv4-arrival'],['estimated_finish','osv4-finish'],['granted_delay','osv4-delay'],['planned_km','osv4-asphalt'],['assigned_resources','osv4-driver'],['customer_name','osv4-customer'],['vehicle_plate','osv4-plate']])assert.match(fn,new RegExp(`add\\('${key}','${id}'`));
 assert.match(fn,/field_modes\?\.\[k\]==='required'/);
});
