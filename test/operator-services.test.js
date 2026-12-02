const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const services=fs.readFileSync('operator-services.js','utf8');
const css=fs.readFileSync('operator-services.css','utf8');
const workspaceCss=fs.readFileSync('operator-service-workspace-reactive-v1.css','utf8');
const workspace=fs.readFileSync('operator-service-workspace-reactive-v1.js','utf8');
const wizard=fs.readFileSync('operator-service-wizard.js','utf8');
const config=fs.readFileSync('config.js','utf8');
const settings=fs.readFileSync('service-module-configuration.js','utf8');
const lifecycle=fs.readFileSync('migrations/20260813104500_service_module_configuration_v1.sql','utf8');
const listMigration=fs.readFileSync('migrations/20260814125000_operator_service_list_v3.sql','utf8');
const amountDueMigration=fs.readFileSync('migrations/20260815110500_operator_service_amount_due_excess_only_v1.sql','utf8');
const driverVisibilityMigration=fs.readFileSync('migrations/20260829233000_driver_remito_admin_visibility_v1.sql','utf8');
const settingsMigration=fs.readFileSync('migrations/20260814125500_service_module_columns_v2.sql','utf8');

test('Servicios usa una sola mesa y sólo conserva las columnas definitivas',()=>{
  assert.match(services,/os-table-body/);
  assert.match(services,/renderTableHeader/);
  assert.match(services,/COLUMN_KEYS=\['code','datetime','arrival','finish','provider','base','type','origin','destination','client','km','driver','delay','mobile','status','amount_due','actions'\]/);
  for(const label of ['Código','Fecha\/Hora','Arribo','Fin','Prestadora','Base','Tipo','Origen','Destino','Cliente','Km','Chofer','Demora','Móvil','Estado','Por Cobrar','Acciones'])assert.match(services,new RegExp(label));
  assert.doesNotMatch(services,/column_order:\['service','date','route'|customer_vehicle|resource:'|priorityMeta|col-route|col-customer_vehicle/);
  assert.doesNotMatch(services,/os-board|renderKpis|renderDetail|modal-operador-servicio|get_operator_service_detail|os-detail-shell/);
});

test('mesa legible ubica Nuevo servicio a la derecha y conserva ancho útil con scroll',()=>{
  assert.match(css,/grid-template-columns:auto auto 180px 120px 34px 34px minmax\(0,1fr\)/);
  assert.match(css,/\.os-commandbar \.os-manage\{justify-self:end\}/);
  assert.match(css,/\.os-table\{width:100%;min-width:1320px;/);
  assert.doesNotMatch(css,/min-width:1740px/);
  assert.match(css,/100vh - 126px/);
  assert.match(css,/\.os-table th\.col-origin,\.os-table th\.col-destination\{width:13%\}/);
  assert.match(css,/col-amount_due/);
});

test('Fecha Hora muestra sólo la fecha programada y su hora en menor jerarquía',()=>{
  assert.match(services,/fmtDay\(s\.scheduled_for\)/);
  assert.match(services,/fmtTime\(s\.scheduled_for\)/);
  assert.match(services,/os-scheduled-time/);
  assert.match(css,/\.os-scheduled-time\{font-size:9px!important/);
  assert.doesNotMatch(services,/Creado ·|fmtTimeSeconds/);
});

test('Cliente representa patente marca y modelo, no el nombre del socio',()=>{
  const customer=services.split('function customerCell')[1].split('function amountDueCell')[0];
  assert.match(customer,/vehicle_plate/);
  assert.match(customer,/vehicle_make_model/);
  assert.doesNotMatch(customer,/customer_name/);
});

test('Operaciones muestra lo editado en el servicio; lo del remito del Chofer completa lo que falte',()=>{
  // Al firmar, el trigger ya copia al servicio lo que cargó el chofer; después manda lo que edita Operaciones.
  assert.match(services,/svcFirst\(s\.vehicle_plate,s\.remito_vehicle_plate\)/);
  assert.match(services,/svcFirst\(s\.vehicle_make_model,s\.remito_vehicle_make_model\)/);
  assert.match(services,/svcFirst\(s\.customer_document,s\.remito_customer_document\)/);
  assert.match(services,/svcFirst\(s\.customer_phone,s\.remito_customer_phone\)/);
  assert.match(services,/remito_origin/);
  assert.match(services,/remito_destination/);
  assert.match(services,/svcFirst\(num\(s\.estimated_distance_km\)\|\|null,s\.remito_km_reales\)/);
  assert.match(driverVisibilityMigration,/create trigger remitos_driver_admin_visibility_v1/);
  assert.match(driverVisibilityMigration,/customer_phone = coalesce\(nullif\(btrim\(new\.telefono\),''\), s\.customer_phone\)/);
  assert.match(driverVisibilityMigration,/'remito_customer_document', r\.cuit/);
  assert.match(driverVisibilityMigration,/'remito_toll_total', coalesce\(t\.toll_total,0\)/);
  assert.match(driverVisibilityMigration,/'remito_excess_total', coalesce\(x\.excess_total,0\)/);
});

test('Origen y Destino son columnas separadas con detalle Dirección Localidad Provincia',()=>{
  assert.match(services,/origin:'Origen',destination:'Destino'/);
  assert.match(services,/LOCATION_LABELS=\{address:'Dirección',locality:'Localidad',province:'Provincia'\}/);
  assert.match(services,/function locationCell/);
  assert.match(services,/origin_formatted_address/);
  assert.match(services,/destination_formatted_address/);
  assert.match(services,/location_detail/);
  assert.doesNotMatch(settings,/Detalle de Origen \/ Destino/);   // ahora lo elige cada usuario en «Personalizar columnas»
  assert.match(services,/cambiarDetalleUbicacionPersonalServicio/);
  assert.match(settingsMigration,/add column if not exists location_detail/);
  assert.match(listMigration,/origin_formatted_address/);
  assert.match(listMigration,/destination_formatted_address/);
});

test('el listado no se configura por empresa: cada usuario elige sus columnas y por defecto se ven todas',()=>{
  assert.doesNotMatch(settings,/Configurar columnas/);
  assert.doesNotMatch(settings,/\['panel','Listado'/);
  assert.doesNotMatch(settings,/Permitir personalización de columnas/);
  assert.match(services,/auxilios\.services\.columns/);
  assert.doesNotMatch(services,/allow_personal_column_overrides===false/);
  assert.match(services,/S\.personalDraft\.column_visibility\[key\]=!!on/);
  assert.match(services,/function effectiveColumns\(\)\{const p=personalConfig\(\),base=DEFAULT_CONFIG,/);
  assert.match(services,/delay:true,mobile:true/);
  assert.doesNotMatch(services,/NOTEBOOK_HIDDEN_COLUMNS/);
  assert.doesNotMatch(services,/service:true,actions:true/);
  assert.match(settingsMigration,/v_allowed text\[\]:=array\['code','datetime','arrival','finish','provider','base','type','origin','destination','client','km','driver','delay','mobile','status','amount_due','actions'\]/);
  assert.doesNotMatch(settingsMigration,/jsonb_build_object\('service',true,'actions',true\)/);
});

test('preferencias de columnas son persistentes por usuario en Supabase con cache local de respaldo',()=>{
  assert.match(services,/const PERSONAL_VIEW_KEY='operator_services_table_v2'/);
  assert.match(services,/function currentUserId\(\)/);
  assert.match(services,/async function loadPersonalPreference\(\)/);
  assert.match(services,/from\('user_view_preferences'\)\.select\('preferences'\)/);
  assert.match(services,/view_key',PERSONAL_VIEW_KEY/);
  assert.match(services,/upsert\(\{user_id:uid,view_key:PERSONAL_VIEW_KEY,preferences:pref/);
  assert.match(services,/from\('user_view_preferences'\)\.delete\(\)/);
  assert.match(services,/localStorage\.setItem\(personalKey\(\),JSON\.stringify\(pref\)\)/);
  assert.match(services,/loadPersonalPreference\(\)/);
});

test('acciones de asignación desde la mesa usan el modal rápido y no abren el editor completo',()=>{
  const menu=services.split('async function menuAction')[1].split('function viewService')[0];
  assert.match(menu,/action==='assign'.*asignarServicioRapido/s);
  assert.doesNotMatch(menu,/action==='assign'.*editarServicioOperador/s);
});

test('Por Cobrar contabiliza sólo excedentes y muestra el medio de pago elegido',()=>{
  assert.match(services,/customer_amount_due/);
  assert.match(services,/customer_payment_methods/);
  assert.match(services,/PAYMENT_METHOD_LABELS=\{cash:'Efectivo',transfer:'Transferencia',card:'Tarjeta',mercado_pago:'Mercado Pago',other:'Otro',not_collected:'No cobrado',to_define:'A definir'\}/);
  assert.match(services,/remito_excess_total/);
  assert.match(services,/remito_toll_total/);
  assert.match(services,/Informado por chofer/);
  assert.match(services,/os-payment-method/);
  assert.match(css,/\.os-payment-method\{/);
  assert.match(amountDueMigration,/from public\.operator_service_excess_charges oe/);
  assert.match(amountDueMigration,/array_agg\(distinct oe\.customer_payment_method order by oe\.customer_payment_method\)/);
  assert.match(amountDueMigration,/'customer_amount_due',coalesce\(excess\.amount_due,0\)/);
  assert.match(amountDueMigration,/'customer_payment_methods',coalesce\(excess\.payment_methods,array\[\]::text\[\]\)/);
  assert.doesNotMatch(amountDueMigration,/from public\.operator_service_tolls/);
});

test('Agregar concepto y Observaciones mantienen el workspace compacto',()=>{
  assert.doesNotMatch(workspace,/toggleAttribute\('hidden',!!w\.intakeId\)/);
  assert.match(workspace,/if\(concepts\)concepts\.hidden=false/);
  assert.match(workspaceCss,/\.osv2-add-concept-trigger\{min-height:25px!important;padding:0 8px!important[^}]*font-size:7\.7px!important/);
  assert.match(workspaceCss,/\.vehicle-card,.osv4-reactive \.distance-card,.osv4-reactive \.osv2-observations\{padding:7px!important/);
  assert.doesNotMatch(workspaceCss,/driver-instructions-card/);
  assert.match(workspaceCss,/\.osv2-observations\{display:grid!important;min-width:0;border:1px solid var\(--osv2-border\);border-radius:11px;background:var\(--osv2-card\)/);
  assert.match(workspaceCss,/\.route-column textarea\{min-height:52px!important;padding:6px 8px!important\}/);
});

test('un código duplicado conserva la integridad y explica cómo vincular el remito',()=>{
  assert.match(wizard,/function duplicateProviderMessage/);
  assert.match(wizard,/volvé a Vincular para asociar el remito al servicio existente/);
  assert.match(wizard,/duplicateProviderMessage\(error\.message,w\.data\.service_order_number\)/);
});

test('Servicios registra header, Activos e Historial y mantiene el flujo de facturación',()=>{
  assert.match(services,/SCREENS\.operaciones/);
  assert.match(services,/title:'Servicios'/);
  assert.match(services,/const ACTIVE=new Set/);
  assert.match(services,/historyServices/);
  assert.match(services,/cambiarVistaServicios/);
  assert.match(lifecycle,/billing_status text not null default 'not_ready'/);
  assert.match(lifecycle,/new\.billing_status:='pending'/);
});

test('runtime carga sólo módulos canónicos de Servicios',()=>{
  assert.match(config,/service-module-configuration\.js/);
  assert.match(config,/operator-services\.js/);
  assert.match(config,/operator-service-wizard\.js/);
  assert.match(config,/operator-service-workspace-reactive-v1\.js/);
  assert.doesNotMatch(config,/operator-active-desk|operator-service-edit\.js|operator-service-v2\.js|operator-service-reajuste/);
});
