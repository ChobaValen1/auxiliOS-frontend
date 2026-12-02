-- Reparación de IKE (01/12/2026), consecuencia del error que arregla 20261201140000.
-- Entre las 10:30 y las 10:32 (hora Argentina) se cargaron precios «desde hoy» y quedaron escritos
-- sobre el tarifario que rige desde el 14/10. Ningún servicio de IKE estaba facturado: los 45
-- servicios afectados siguen pendientes, así que no hay facturas que corregir.
-- 1) Se crea el tarifario de IKE que rige desde el 01/12 con los precios que hay hoy (los nuevos).
-- 2) El tarifario del 14/10 vuelve a los valores que tenía antes de esa carga (tomados del historial):
--    Liviano, Semipesado y UML 52.820 + 1.496/km; Extracción 52.820 + 1.496/km; Uso de Carros 42.170.
--    Guarda de Vehículo no tenía precio antes del 01/12: se quita del tarifario viejo.
-- Los tipos de servicio inactivos (Hora de Espera LIVIANO/SEMIPESADO) no se copian al tarifario nuevo.
-- Idempotente: si ya existe el tarifario del 01/12 no hace nada.
do $repair$
declare
  v_old uuid:='aa52572e-4884-412d-8e63-7597fbcfa44b';
  v_contract uuid; v_new uuid; v_version integer; v_rule public.company_rate_rules%rowtype; v_new_rule uuid;
begin
  select r.contract_id into v_contract from public.company_rate_cards r
  join public.company_contracts c on c.contract_id=r.contract_id
  where r.rate_card_id=v_old and c.company_id='a3533d14-b244-46ec-be6d-98562c7d809f';
  if v_contract is null then return; end if;
  -- Copia técnica: el SQL Editor no corre con rol de Administración (mismo permiso que usa el arreglo).
  perform set_config('app.suppress_audit','on',true);
  if exists(select 1 from public.company_rate_cards r where r.contract_id=v_contract and r.valid_from='2026-12-01' and r.status in ('active','scheduled')) then return; end if;

  select coalesce(max(version),0)+1 into v_version from public.company_rate_cards where contract_id=v_contract;
  insert into public.company_rate_cards(contract_id,name,version,status,valid_from,valid_until,currency,notes)
  select contract_id,'Precios actuales',v_version,'scheduled','2026-12-01',null,currency,
    'Tarifas de IKE desde el 01/12/2026 (separadas del tarifario del 14/10)'
  from public.company_rate_cards where rate_card_id=v_old returning rate_card_id into v_new;

  insert into public.company_rate_items(
    rate_card_id,branch_id,billing_base_id,service_code,service_name,base_price,included_km,
    extra_km_price,asphalt_km_price,gravel_km_price,km_calculation_method,included_wait_minutes,
    wait_price_per_hour,tolls_mode,tolls_fixed_amount,extraction_fee,cancellation_fee,second_unit_fee,
    minimum_charge,night_surcharge_pct,weekend_surcharge_pct,holiday_surcharge_pct,is_active,notes,
    concept_id,can_be_primary,can_be_secondary,pricing_unit,primary_price,secondary_price,code_mode,code_prefix)
  select v_new,i.branch_id,i.billing_base_id,i.service_code,i.service_name,i.base_price,i.included_km,
    i.extra_km_price,i.asphalt_km_price,i.gravel_km_price,i.km_calculation_method,i.included_wait_minutes,
    i.wait_price_per_hour,i.tolls_mode,i.tolls_fixed_amount,i.extraction_fee,i.cancellation_fee,i.second_unit_fee,
    i.minimum_charge,i.night_surcharge_pct,i.weekend_surcharge_pct,i.holiday_surcharge_pct,i.is_active,i.notes,
    i.concept_id,i.can_be_primary,i.can_be_secondary,i.pricing_unit,i.primary_price,i.secondary_price,i.code_mode,i.code_prefix
  from public.company_rate_items i
  join public.service_concepts sc on sc.concept_id=i.concept_id and sc.is_active and sc.billing_family<>'system'
  where i.rate_card_id=v_old and i.is_active;

  insert into public.company_rate_service_links(rate_card_id,primary_concept_id,secondary_concept_id,price_override,is_enabled,notes)
  select v_new,l.primary_concept_id,l.secondary_concept_id,l.price_override,l.is_enabled,l.notes from public.company_rate_service_links l where l.rate_card_id=v_old and l.is_enabled
    and exists(select 1 from public.company_rate_items i where i.rate_card_id=v_new and i.concept_id=l.primary_concept_id and i.can_be_primary and i.is_active)
    and exists(select 1 from public.company_rate_items i where i.rate_card_id=v_new and i.concept_id=l.secondary_concept_id and i.can_be_secondary and i.is_active);
  insert into public.company_rate_billing_settings(rate_card_id,copay_enabled,copay_mode,copay_value,toll_enabled,toll_invoice_enabled,toll_mode,toll_fixed_amount,require_toll_receipt)
  select v_new,copay_enabled,copay_mode,copay_value,toll_enabled,toll_invoice_enabled,toll_mode,toll_fixed_amount,require_toll_receipt from public.company_rate_billing_settings where rate_card_id=v_old;
  insert into public.company_rate_codes(rate_card_id,code_key,enabled) select v_new,code_key,enabled from public.company_rate_codes where rate_card_id=v_old;
  for v_rule in select * from public.company_rate_rules where rate_card_id=v_old loop
    insert into public.company_rate_rules(rate_card_id,rule_type,enabled,calculation_mode,amount,start_time,end_time,saturday_start,saturday_end,sunday_holiday_start,sunday_holiday_end,distance_threshold_km,notes)
    values(v_new,v_rule.rule_type,v_rule.enabled,v_rule.calculation_mode,v_rule.amount,v_rule.start_time,v_rule.end_time,v_rule.saturday_start,v_rule.saturday_end,v_rule.sunday_holiday_start,v_rule.sunday_holiday_end,v_rule.distance_threshold_km,v_rule.notes)
    returning rule_id into v_new_rule;
    insert into public.company_rate_rule_exceptions(rate_card_id,rule_id,concept_id)
    select v_new,v_new_rule,e.concept_id from public.company_rate_rule_exceptions e where e.rule_id=v_rule.rule_id
      and exists(select 1 from public.company_service_settings css where css.company_id='a3533d14-b244-46ec-be6d-98562c7d809f' and css.concept_id=e.concept_id and css.is_enabled);
  end loop;

  -- Tarifario del 14/10: valores previos a la carga del 01/12 (historial de precios).
  update public.company_rate_items set primary_price=52820,asphalt_km_price=1496,gravel_km_price=1496,extra_km_price=1496
  where rate_card_id=v_old and rate_item_id in ('6bd7aa53-7f80-401f-8ea3-01be6e6170b1','a7a0069a-6abb-4328-b928-b615dfce0e07','bd999970-c4b4-4a61-9540-2812d259fca0');
  update public.company_rate_items set primary_price=52820,secondary_price=52820,asphalt_km_price=1496,gravel_km_price=1496,extra_km_price=1496
  where rate_card_id=v_old and rate_item_id='f4b1e0a7-af6a-4adc-907a-db267a2d0e05';
  update public.company_rate_items set secondary_price=42170 where rate_card_id=v_old and rate_item_id='f108d866-4f5d-4653-8993-e5205a93c5e2';
  delete from public.company_rate_items where rate_card_id=v_old and rate_item_id='bdc0b5ed-80ae-4565-89a4-ca1f832db05e';
end
$repair$;
