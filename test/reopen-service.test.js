const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const migration=read('migrations/20261209150000_reabrir_servicio_v1.sql');
const lifecycle=read('operator-service-lifecycle.js');
const services=read('operator-services.js');
const panel=read('ui/history-detail-panel-v1.js');

test('reabrir: solo Operador/Administración, bloquea facturados y activados',()=>{
  const plan=migration.split('function app_private.operator_service_reopen_plan_v1')[1].split('create or replace function public.get_operator_service_reopen_preview_v1')[0];
  assert.match(plan,/not in \('operador','administracion'\)/);
  assert.match(plan,/billing_status='invoiced' or v_invoice is not null/);
  assert.match(plan,/released_at is null/);
  assert.match(plan,/Revertir activado/);
  assert.match(plan,/solo Administración puede reabrirlo/);
});

test('reabrir: remito firmado vuelve a Arribado pendiente de revisión con su chofer',()=>{
  assert.match(migration,/when v_signed then 'submitted'/);
  assert.match(migration,/elsif v_signed then\s+v_target:='at_origin'/);
  // El chofer ya terminó ese trabajo: devolverle el servicio no choca con su servicio actual.
  assert.match(migration,/app\.service_reopen[\s\S]*service_driver_done_v1\(new\.service_id\)/);
});

test('reabrir: el trigger de estado sólo lo permite dentro de la reapertura',()=>{
  const trg=migration.split('function app_private.operator_services_before_update')[1].split('function app_private.validate_operator_service_resource_pair_v1')[0];
  assert.match(trg,/v_reopen boolean:=coalesce\(current_setting\('app\.service_reopen',true\),''\)='1'/);
  assert.match(trg,/and not v_reopen then\s+if not \(old\.status='completed' and new\.status='cancelled'/);
  assert.match(trg,/El servicio está cerrado y su estado operativo no puede reabrirse/);
});

test('reabrir: sale de Facturación con registro y deja evento auditado',()=>{
  const fn=migration.split('function public.reopen_operator_service_v1')[1];
  assert.match(fn,/operator_service_billing_revisions/);
  assert.match(fn,/billing_status='not_ready'/);
  assert.match(fn,/'service_reopened'/);
  assert.match(migration,/grant execute on function public\.reopen_operator_service_v1\(uuid,text\) to authenticated/);
  assert.match(migration,/revoke all on function app_private\.operator_service_reopen_plan_v1\(uuid\) from public, anon, authenticated/);
});

test('reabrir: menú de Estado y ficha del Historial',()=>{
  assert.match(lifecycle,/\['reopen',s\.status==='cancelled'\?'Quitar anulado':'Quitar finalizado'\]/);
  assert.match(lifecycle,/rpc\('get_operator_service_reopen_preview_v1'/);
  assert.match(lifecycle,/rpc\('reopen_operator_service_v1'/);
  assert.match(lifecycle,/if\(action==='reopen'\)return openReopen\(id\)/);
  assert.match(services,/reopen:id=>window\.OperatorServiceLifecycleV2\?\.openReopen\?\.\(id\)/);
  assert.match(services,/service_reopened:\[/);
  assert.match(panel,/data-hd="reopen"/);
  assert.match(panel,/host\.reopen\?\.\(id\)/);
});

test('reabrir: también en el menú de Acciones (tres puntos) de servicios cerrados',()=>{
  assert.match(services,/if\(closed&&window\.OperatorServiceLifecycleV2\?\.canReopen\?\.\(s\)\)entries\.push\(\['reopen'/);
  assert.match(services,/if\(action==='reopen'\)return window\.OperatorServiceLifecycleV2\?\.openReopen\?\.\(id\)/);
});
