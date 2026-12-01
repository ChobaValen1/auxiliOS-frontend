// Un precio cargado «desde hoy» no puede repreciar servicios anteriores (caso IKE, 01/12/2026).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

const company = 'a3533d14-b244-46ec-be6d-98562c7d809f';
const contract = '22222222-2222-4222-8222-222222222222';
const oldCard = 'aa52572e-4884-412d-8e63-7597fbcfa44b';
const liviano = 'eb2a36c7-8a36-40df-809c-069c63cb97d4';
const carros = '0662bb22-ec1c-490f-8116-6a8d8b6ef4e5';
const guarda = '8aec7660-cb23-45eb-97b1-1ffadf9191bf';
const base = '66666666-6666-4666-8666-666666666666';
const FIX = 'migrations/20261201140000_precio_de_hoy_no_reescribe_historia_v1.sql';
const REPAIR = 'migrations/20261201141000_reparar_tarifas_ike_desde_1_12_v1.sql';

async function setup({ fix = true, cardFrom = "current_date-48" } = {}) {
  const db = new PGlite();
  await db.exec(fs.readFileSync('test/fixtures/tariff-validity-schema.sql', 'utf8'));
  await db.exec(fs.readFileSync('test/fixtures/km-rounding-engine.sql', 'utf8'));
  await db.exec(`
    insert into companies(company_id,trade_name) values('${company}','IKE');
    insert into company_contracts(contract_id,company_id,status,valid_from,is_primary) values('${contract}','${company}','active','2026-01-01',true);
    insert into company_rate_cards(rate_card_id,contract_id,name,version,status,valid_from) values('${oldCard}','${contract}','Precios actuales',2,'active',${cardFrom});
    insert into service_concepts(concept_id,code,name,service_category,distance_chargeable) values
      ('${liviano}','urban_tow','Liviano','primary',true),('${carros}','tow_dolly','Uso de Carros','secondary',false),('${guarda}','vehicle_storage','Guarda de Vehículo','secondary',false);
    insert into company_service_settings(company_id,concept_id) values('${company}','${liviano}'),('${company}','${carros}'),('${company}','${guarda}');
    insert into billing_bases(base_id,name) values('${base}','Base Norte');
    insert into company_billing_settings(billing_setting_id,company_id,contract_id,valid_from) values('77777777-7777-4777-8777-777777777777','${company}','${contract}','2026-01-01');
    insert into company_billing_base_links(billing_setting_id,base_id) values('77777777-7777-4777-8777-777777777777','${base}');
    insert into company_rate_items(rate_item_id,rate_card_id,concept_id,service_code,service_name,primary_price,base_price,asphalt_km_price,gravel_km_price,extra_km_price,can_be_primary,can_be_secondary) values
      ('6bd7aa53-7f80-401f-8ea3-01be6e6170b1','${oldCard}','${liviano}','urban_tow','Liviano',52820,52820,1496,1496,1496,true,false);
    insert into company_rate_items(rate_item_id,rate_card_id,concept_id,service_code,service_name,secondary_price,base_price,can_be_primary,can_be_secondary) values
      ('f108d866-4f5d-4653-8993-e5205a93c5e2','${oldCard}','${carros}','tow_dolly','Uso de Carros',42170,42170,false,true);
    insert into company_rate_billing_settings(rate_card_id) values('${oldCard}');
    insert into company_rate_rules(rate_card_id,rule_type,enabled,amount,start_time,end_time) values('${oldCard}','night',false,20,'21:59','05:59');
  `);
  if (fix) await db.exec(fs.readFileSync(FIX, 'utf8'));
  return db;
}

// Servicio a las 15:00 (o a la hora indicada) de hoy o de días anteriores, hora Argentina.
async function quote(db, daysAgo, { km = 10, items = [], at = '15:00', baseId = null } = {}) {
  const sql = `select app_private.calculate_operator_service_quote_v4_full($1,$2,((current_date-$3::int)+$4::time) at time zone 'America/Argentina/Buenos_Aires',$5,$6::jsonb,$7,0,0,false) q`;
  return (await db.query(sql, [company, baseId, daysAgo, at, liviano, JSON.stringify(items), km])).rows[0].q;
}
const saveLiviano = (db, movement, km, baseId = null) => db.query('select save_company_service_price_v1($1)', [{ company_id: company, concept_id: liviano, billing_base_id: baseId, movement_price: movement, asphalt_km_price: km, gravel_km_price: km }]);
const cards = async db => (await db.query('select rate_card_id,valid_from::text vf,status from company_rate_cards order by valid_from')).rows;

test('antes del arreglo: un precio «desde hoy» repreciaba los servicios anteriores (reproduce el caso IKE)', async () => {
  const db = await setup({ fix: false });
  assert.equal(Number((await quote(db, 1)).company_estimated_total), 52820 + 10 * 1496);
  await saveLiviano(db, 56000, 1585);
  assert.equal(Number((await quote(db, 1)).company_estimated_total), 56000 + 10 * 1585, 'el servicio de ayer tomó el precio nuevo');
});

test('un precio «desde hoy» rige desde hoy y los servicios anteriores siguen con el precio anterior', async () => {
  const db = await setup();
  await saveLiviano(db, 56000, 1585);
  const before = await quote(db, 1), oneMonth = await quote(db, 30), today = await quote(db, 0);
  assert.equal(Number(before.company_estimated_total), 52820 + 10 * 1496);
  assert.equal(Number(oneMonth.company_estimated_total), 52820 + 10 * 1496);
  assert.equal(Number(today.company_estimated_total), 56000 + 10 * 1585);
  assert.equal(before.rate_card_id, oldCard);
  assert.notEqual(today.rate_card_id, oldCard);
  const list = await cards(db);
  assert.equal(list.length, 2);
  assert.equal(list[1].vf, (await db.query('select current_date::text d')).rows[0].d);
  const old = (await db.query('select primary_price,asphalt_km_price from company_rate_items where rate_card_id=$1 and concept_id=$2', [oldCard, liviano])).rows[0];
  assert.equal(Number(old.primary_price), 52820);
  assert.equal(Number(old.asphalt_km_price), 1496);
});

test('los adicionales sin cambio siguen igual y los que cambian hoy no tocan el pasado', async () => {
  const db = await setup();
  await saveLiviano(db, 56000, 1585);
  await db.query('select save_company_service_price_v1($1)', [{ company_id: company, concept_id: carros, unit_price: 44700 }]);
  await db.query('select save_company_service_price_v1($1)', [{ company_id: company, concept_id: guarda, unit_price: 56000 }]);
  const items = [{ concept_id: carros, quantity: 1 }];
  assert.equal(Number((await quote(db, 1, { items })).company_estimated_total), 52820 + 14960 + 42170);
  assert.equal(Number((await quote(db, 0, { items })).company_estimated_total), 56000 + 15850 + 44700);
  await assert.rejects(quote(db, 1, { items: [{ concept_id: guarda, quantity: 1 }] }), /no tiene tarifa vigente/);
  assert.equal(Number((await quote(db, 0, { items: [{ concept_id: guarda, quantity: 2 }] })).company_estimated_total), 56000 + 15850 + 112000);
});

test('varios cambios en el mismo día van a la misma vigencia', async () => {
  const db = await setup();
  await saveLiviano(db, 56000, 1585);
  await saveLiviano(db, 57000, 1600);
  await db.query('select save_company_service_price_v1($1)', [{ company_id: company, concept_id: carros, unit_price: 44700 }]);
  assert.equal((await cards(db)).length, 2);
  assert.equal(Number((await quote(db, 0)).company_estimated_total), 57000 + 16000);
  assert.equal(Number((await quote(db, 1)).company_estimated_total), 52820 + 14960);
});

test('si el tarifario vigente empezó hoy se edita ese mismo, sin crear otro', async () => {
  const db = await setup({ cardFrom: 'current_date' });
  await saveLiviano(db, 56000, 1585);
  assert.equal((await cards(db)).length, 1);
  assert.equal(Number((await quote(db, 0)).company_estimated_total), 56000 + 15850);
});

test('una prestadora sin precios sigue arrancando su primer tarifario como antes', async () => {
  const db = await setup();
  await db.exec(`delete from company_rate_items; delete from company_rate_cards;`);
  await saveLiviano(db, 56000, 1585);
  const list = await cards(db);
  assert.equal(list.length, 1);
  assert.equal(list[0].status, 'active');
});

test('quitar el precio de una base desde hoy no lo quita de los servicios anteriores', async () => {
  const db = await setup();
  await db.exec(`insert into company_rate_items(rate_card_id,concept_id,billing_base_id,primary_price,base_price,asphalt_km_price,gravel_km_price,extra_km_price) values('${oldCard}','${liviano}','${base}',60000,60000,2000,2000,2000)`);
  await db.query('select delete_company_service_price_exception_v1($1,$2,$3)', [company, liviano, base]);
  assert.equal(Number((await quote(db, 1, { baseId: base })).company_estimated_total), 60000 + 20000);
  assert.equal(Number((await quote(db, 0, { baseId: base })).company_estimated_total), 52820 + 14960);
});

test('los recargos guardados hoy rigen desde hoy', async () => {
  const db = await setup();
  await db.query('select save_company_billing_surcharges_v1($1,$2)', [company, JSON.stringify([{ type: 'night', enabled: true, calculation_mode: 'percentage', amount: 20, start_time: '21:59', end_time: '05:59' }])]);
  const night = { at: '23:00' };
  assert.equal(Number((await quote(db, 1, night)).surcharge_total), 0);
  assert.equal(Number((await quote(db, 0, night)).surcharge_total), Math.round((52820 + 14960) * 0.2 * 100) / 100);
});

test('reparación de IKE: el tarifario del 14/10 vuelve a sus precios y el del 01/12 guarda los nuevos', async () => {
  const db = await setup({ fix: false, cardFrom: "'2026-10-14'" });
  // Estado real después de la carga del 01/12: precios nuevos escritos sobre el tarifario del 14/10.
  await db.exec(`update company_rate_items set primary_price=56000,base_price=56000,asphalt_km_price=1585,gravel_km_price=1585,extra_km_price=1585 where concept_id='${liviano}';
    update company_rate_items set secondary_price=44700,base_price=44700 where concept_id='${carros}';
    insert into company_rate_items(rate_item_id,rate_card_id,concept_id,secondary_price,base_price,can_be_primary,can_be_secondary,pricing_unit) values('bdc0b5ed-80ae-4565-89a4-ca1f832db05e','${oldCard}','${guarda}',56000,56000,false,true,'day');`);
  await db.exec(fs.readFileSync(REPAIR, 'utf8'));
  await db.exec(fs.readFileSync(REPAIR, 'utf8')); // idempotente
  const at = d => db.query(`select app_private.calculate_operator_service_quote_v4_full($1,null,($2::date+time '15:00') at time zone 'America/Argentina/Buenos_Aires',$3,$4::jsonb,10,0,0,false) q`, [company, d, liviano, JSON.stringify([{ concept_id: carros, quantity: 1 }])]).then(r => r.rows[0].q);
  assert.equal(Number((await at('2026-11-30')).company_estimated_total), 52820 + 14960 + 42170);
  assert.equal(Number((await at('2026-10-14')).company_estimated_total), 52820 + 14960 + 42170);
  assert.equal(Number((await at('2026-12-01')).company_estimated_total), 56000 + 15850 + 44700);
  const list = await cards(db);
  assert.deepEqual(list.map(c => c.vf), ['2026-10-14', '2026-12-01']);
  const guardaOld = (await db.query(`select count(*)::int n from company_rate_items where rate_card_id='${oldCard}' and concept_id='${guarda}'`)).rows[0].n;
  const guardaNew = (await db.query(`select count(*)::int n from company_rate_items where rate_card_id<>'${oldCard}' and concept_id='${guarda}'`)).rows[0].n;
  assert.equal(guardaOld, 0);
  assert.equal(guardaNew, 1);
});
