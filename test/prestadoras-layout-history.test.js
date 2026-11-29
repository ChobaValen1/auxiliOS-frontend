'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const companies = fs.readFileSync('empresas-v2.js','utf8');
const historyMigration = fs.readFileSync('migrations/20260818150000_company_configuration_history_v1.sql','utf8');

test('Listado de Prestadoras: resumen del mes, actividad por prestadora y acciones de siempre',()=>{
  const css = fs.readFileSync('empresas-ax-v1.css','utf8');
  const sql = fs.readFileSync('migrations/20261129130000_prestadoras_resumen_v1.sql','utf8');
  assert.doesNotMatch(companies,/empv2-refresh/);
  assert.doesNotMatch(companies,/value="suspended"/);
  assert.doesNotMatch(companies,/>Suspendidas</);
  // Resumen del mes y columnas con actividad (sin CUIT ni contacto como columnas propias).
  assert.match(companies,/_db\.rpc\('list_companies_overview_v1'\)/);
  assert.match(companies,/<th>Prestadora<\/th><th class="num">Servicios del mes<\/th><th>Últimos 30 días<\/th><th class="num">Importe del mes<\/th><th class="num">Sin facturar<\/th><th>Último servicio<\/th><th>Configuración<\/th>/);
  assert.match(companies,/function renderOverviewStrip\(\)/);
  assert.match(companies,/data-empv2-filter="\$\{id\}"/);
  assert.match(companies,/\['all','Todas'\],\['active','Activas'\],\['inactive','Inactivas'\]/);
  // Si el resumen falla, la lista sigue andando.
  assert.match(companies,/No se pudo cargar la actividad de las prestadoras\. La lista sigue disponible\./);
  // Tocar la fila abre la ficha; en el celular son tarjetas.
  assert.match(companies,/data-empv2-row=/);
  assert.match(companies,/empv2-cards/);
  assert.match(css,/html #screen-empresas\.emp-v2 \.empv2-list-table-wrap \{ display: none; \}/);
  // El menú de siempre.
  assert.match(companies,/data-empv2-action="view"/);
  assert.match(companies,/data-empv2-action="edit"/);
  assert.match(companies,/data-empv2-action="toggle"/);
  assert.match(companies,/>Visualizar<\/button>/);
  assert.match(companies,/>Modificar<\/button>/);
  assert.match(companies,/Deshabilitar':'Habilitar/);
  assert.match(companies,/function setCompanyStatus\(id,nextStatus=null\)/);
  assert.match(companies,/desactivarEmpresa:id=>setCompanyStatus\(id,'inactive'\)/);
  // RPC de sólo lectura, con permiso por rol y sin la cuenta Particulares.
  assert.match(sql,/security definer set search_path = ''/);
  assert.match(sql,/not in \('administracion', 'facturacion', 'supervision'\)/);
  assert.match(sql,/client_kind, ''\) <> 'particular'/);
  assert.match(sql,/revoke all on function public\.list_companies_overview_v1\(\) from public, anon;/);
});

test('Datos y Contactos usa columnas verticales y canales independientes',()=>{
  assert.match(companies,/empv2-general-columns/);
  assert.match(companies,/empv2-vertical-grid/);
  assert.match(companies,/contactChannel\('mail','Mail',contact\.email\)/);
  assert.match(companies,/contactChannel\('whatsapp','WhatsApp',contact\.whatsapp\)/);
  assert.match(companies,/contactChannel\('phone','Teléfono',contact\.phone\)/);
  assert.match(companies,/function channelIcon\(type\)/);
});

test('Parámetros y Bases habilitadas se muestran como bloques independientes',()=>{
  assert.match(companies,/empv2-billing-columns/);
  assert.match(companies,/<h3>Parámetros de facturación<\/h3>/);
  assert.match(companies,/<h3>Bases habilitadas<\/h3>/);
  assert.match(companies,/Todas tienen la misma jerarquía/);
});

test('Historial consume el RPC por prestadora y muestra valor anterior y nuevo',()=>{
  assert.match(companies,/get_company_configuration_history_v1/);
  assert.match(companies,/before_data/);
  assert.match(companies,/after_data/);
  assert.match(companies,/empv2-history-arrow/);
  assert.match(companies,/actor_name/);
  assert.match(companies,/Promise\.all\(\[fetchSummary\(companyId\),fetchAudit\(companyId\)\]\)/);
});

test('Auditoría de Prestadoras cubre ficha, contactos y corrige ID de servicios',()=>{
  assert.match(historyMigration,/CREATE TRIGGER companies_audit/);
  assert.match(historyMigration,/capture_audit_event\('company_id'\)/);
  assert.match(historyMigration,/CREATE TRIGGER company_contacts_audit/);
  assert.match(historyMigration,/capture_audit_event\('contact_id'\)/);
  assert.match(historyMigration,/DROP TRIGGER IF EXISTS company_service_settings_audit/);
  assert.match(historyMigration,/capture_audit_event\('company_service_setting_id'\)/);
});

test('RPC de historial relaciona cambios indirectos con la prestadora',()=>{
  assert.match(historyMigration,/company_billing_base_links/);
  assert.match(historyMigration,/company_billing_settings s/);
  assert.match(historyMigration,/company_service_settings/);
  assert.match(historyMigration,/company_rate_rules/);
  assert.match(historyMigration,/company_rate_rule_exceptions/);
  assert.match(historyMigration,/JOIN public\.company_contracts cc/);
  assert.match(historyMigration,/u\.full_name AS actor_name/);
  assert.match(historyMigration,/GRANT EXECUTE ON FUNCTION public\.get_company_configuration_history_v1\(uuid\) TO authenticated/);
});
