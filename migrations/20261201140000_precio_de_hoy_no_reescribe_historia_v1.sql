-- Facturación repreciaba servicios viejos al cargar un precio «desde hoy».
-- Caso real: IKE, 01/12/2026. Se cargaron las tarifas nuevas con vigencia 01/12 y Facturación
-- recalculó con ellas los 45 servicios pendientes desde el 14/10.
-- Causa: «Vigente desde» = hoy no programa nada; save_company_service_price_v1 (y la edición
-- masiva, que lo llama) pisa los ítems del tarifario vigente, que rige desde el 14/10. El motor de
-- Facturación elige bien el tarifario por la fecha del servicio, pero ese tarifario ya tenía los
-- precios nuevos. Lo mismo pasaba al quitar un precio por base y al guardar recargos.
-- Arreglo: si el tarifario vigente empezó antes de hoy, se crea una copia que rige desde hoy y el
-- cambio se hace en la copia. El tarifario anterior queda intacto para los servicios anteriores.
-- Si el tarifario vigente ya empezó hoy, se edita ese (varios cambios en el día van al mismo).
-- No toca datos existentes: la reparación de IKE va en 20261201141000.

CREATE OR REPLACE FUNCTION app_private.price_card_for_edit_today_v1(p_company_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_source public.company_rate_cards%rowtype;
  v_target public.company_rate_cards%rowtype;
  v_card uuid;
  v_version integer;
  v_next date;
  v_company uuid;
  v_rule public.company_rate_rules%rowtype;
  v_new_rule uuid;
  v_audit text:=coalesce(current_setting('app.suppress_audit',true),'');
BEGIN
  v_card:=app_private.price_card_for_company_date(p_company_id,current_date);
  IF v_card IS NULL THEN RETURN app_private.current_price_card_for_company(p_company_id,true); END IF;
  SELECT r.* INTO v_source FROM public.company_rate_cards r WHERE r.rate_card_id=v_card;
  IF v_source.valid_from>=current_date THEN RETURN v_source.rate_card_id; END IF;

  SELECT min(r.valid_from) INTO v_next
  FROM public.company_rate_cards r
  WHERE r.contract_id=v_source.contract_id AND r.status='scheduled' AND r.valid_from>current_date;
  SELECT coalesce(max(r.version),0)+1 INTO v_version
  FROM public.company_rate_cards r WHERE r.contract_id=v_source.contract_id;
  SELECT c.company_id INTO v_company FROM public.company_contracts c WHERE c.contract_id=v_source.contract_id;

  PERFORM set_config('app.suppress_audit','on',true);

  INSERT INTO public.company_rate_cards(contract_id,name,version,status,valid_from,valid_until,currency,notes)
  VALUES(v_source.contract_id,'Precios actuales',v_version,'scheduled',current_date,
    CASE WHEN v_next IS NULL THEN NULL ELSE v_next-1 END,v_source.currency,
    'Nueva vigencia creada al editar precios: los servicios anteriores siguen con el tarifario anterior')
  RETURNING * INTO v_target;

  INSERT INTO public.company_rate_items(
    rate_card_id,branch_id,billing_base_id,service_code,service_name,base_price,included_km,
    extra_km_price,asphalt_km_price,gravel_km_price,km_calculation_method,included_wait_minutes,
    wait_price_per_hour,tolls_mode,tolls_fixed_amount,extraction_fee,cancellation_fee,second_unit_fee,
    minimum_charge,night_surcharge_pct,weekend_surcharge_pct,holiday_surcharge_pct,is_active,notes,
    concept_id,can_be_primary,can_be_secondary,pricing_unit,primary_price,secondary_price,code_mode,code_prefix
  )
  SELECT
    v_target.rate_card_id,i.branch_id,i.billing_base_id,i.service_code,i.service_name,i.base_price,i.included_km,
    i.extra_km_price,i.asphalt_km_price,i.gravel_km_price,i.km_calculation_method,i.included_wait_minutes,
    i.wait_price_per_hour,i.tolls_mode,i.tolls_fixed_amount,i.extraction_fee,i.cancellation_fee,i.second_unit_fee,
    i.minimum_charge,i.night_surcharge_pct,i.weekend_surcharge_pct,i.holiday_surcharge_pct,i.is_active,i.notes,
    i.concept_id,i.can_be_primary,i.can_be_secondary,i.pricing_unit,i.primary_price,i.secondary_price,i.code_mode,i.code_prefix
  FROM public.company_rate_items i
  JOIN public.service_concepts sc ON sc.concept_id=i.concept_id AND sc.is_active AND sc.billing_family<>'system'
  WHERE i.rate_card_id=v_source.rate_card_id AND i.is_active;

  INSERT INTO public.company_rate_service_links(rate_card_id,primary_concept_id,secondary_concept_id,price_override,is_enabled,notes)
  SELECT v_target.rate_card_id,l.primary_concept_id,l.secondary_concept_id,l.price_override,l.is_enabled,l.notes
  FROM public.company_rate_service_links l
  WHERE l.rate_card_id=v_source.rate_card_id AND l.is_enabled;

  INSERT INTO public.company_rate_billing_settings(rate_card_id,copay_enabled,copay_mode,copay_value,toll_enabled,toll_invoice_enabled,toll_mode,toll_fixed_amount,require_toll_receipt)
  SELECT v_target.rate_card_id,b.copay_enabled,b.copay_mode,b.copay_value,b.toll_enabled,b.toll_invoice_enabled,b.toll_mode,b.toll_fixed_amount,b.require_toll_receipt
  FROM public.company_rate_billing_settings b WHERE b.rate_card_id=v_source.rate_card_id;

  INSERT INTO public.company_rate_codes(rate_card_id,code_key,enabled)
  SELECT v_target.rate_card_id,c.code_key,c.enabled
  FROM public.company_rate_codes c WHERE c.rate_card_id=v_source.rate_card_id;

  FOR v_rule IN SELECT * FROM public.company_rate_rules WHERE rate_card_id=v_source.rate_card_id LOOP
    INSERT INTO public.company_rate_rules(rate_card_id,rule_type,enabled,calculation_mode,amount,start_time,end_time,saturday_start,saturday_end,sunday_holiday_start,sunday_holiday_end,distance_threshold_km,notes)
    VALUES(v_target.rate_card_id,v_rule.rule_type,v_rule.enabled,v_rule.calculation_mode,v_rule.amount,v_rule.start_time,v_rule.end_time,v_rule.saturday_start,v_rule.saturday_end,v_rule.sunday_holiday_start,v_rule.sunday_holiday_end,v_rule.distance_threshold_km,v_rule.notes)
    RETURNING rule_id INTO v_new_rule;
    INSERT INTO public.company_rate_rule_exceptions(rate_card_id,rule_id,concept_id)
    SELECT v_target.rate_card_id,v_new_rule,e.concept_id
    FROM public.company_rate_rule_exceptions e WHERE e.rule_id=v_rule.rule_id;
  END LOOP;

  PERFORM set_config('app.suppress_audit',v_audit,true);
  RETURN v_target.rate_card_id;
END
$function$;
REVOKE ALL ON FUNCTION app_private.price_card_for_edit_today_v1(uuid) FROM PUBLIC, anon, authenticated;

-- Precio general / por base «desde hoy» (también lo usa la edición masiva).
do $migration$
declare d text; d2 text;
begin
  d := pg_get_functiondef('public.save_company_service_price_v1(jsonb)'::regprocedure);
  if position('price_card_for_edit_today_v1' in d) > 0 then return; end if;
  d2 := replace(d, 'v_card:=app_private.current_price_card_for_company(v_company,true);',
                   'v_card:=app_private.price_card_for_edit_today_v1(v_company);');
  if d2 = d then raise exception 'save_company_service_price_v1 cambió: no se encontró el tarifario a reemplazar'; end if;
  execute d2;
end
$migration$;

-- Quitar el precio de una base desde hoy, sin borrarlo de los servicios anteriores.
CREATE OR REPLACE FUNCTION public.delete_company_service_price_exception_v1(p_company_id uuid, p_concept_id uuid, p_base_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_card uuid; v_item public.company_rate_items%rowtype;
BEGIN
  IF app_private.current_auxilios_role()<>'administracion' THEN RAISE EXCEPTION 'Solo Administración puede editar precios'; END IF;
  v_card:=app_private.current_price_card_for_company(p_company_id,false);
  IF v_card IS NULL THEN RETURN true; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.company_rate_items i WHERE i.rate_card_id=v_card AND i.concept_id=p_concept_id AND i.billing_base_id=p_base_id AND i.branch_id IS NULL AND i.is_active) THEN RETURN true; END IF;
  v_card:=app_private.price_card_for_edit_today_v1(p_company_id);
  SELECT i.* INTO v_item FROM public.company_rate_items i
  WHERE i.rate_card_id=v_card AND i.concept_id=p_concept_id AND i.billing_base_id=p_base_id AND i.branch_id IS NULL AND i.is_active LIMIT 1;
  IF v_item.rate_item_id IS NULL THEN RETURN true; END IF;
  DELETE FROM public.company_rate_items WHERE rate_item_id=v_item.rate_item_id;
  PERFORM app_private.cascade_company_service_price_v1(p_company_id,p_concept_id,p_base_id,current_date,to_jsonb(v_item),NULL);
  RETURN true;
END
$function$;

-- Recargos (nocturno / fin de semana y feriado) desde hoy.
do $migration$
declare d text; d2 text;
begin
  d := pg_get_functiondef('public.save_company_billing_surcharges_v1(uuid,jsonb)'::regprocedure);
  if position('price_card_for_edit_today_v1' in d) > 0 then return; end if;
  d2 := replace(d, 'FOR model IN SELECT value FROM jsonb_array_elements(coalesce(p_rules,''[]''::jsonb)) LOOP',
                   'v_card:=app_private.price_card_for_edit_today_v1(p_company_id);' || chr(10) ||
                   '  FOR model IN SELECT value FROM jsonb_array_elements(coalesce(p_rules,''[]''::jsonb)) LOOP');
  if d2 = d then raise exception 'save_company_billing_surcharges_v1 cambió: no se encontró el ciclo de recargos'; end if;
  execute d2;
end
$migration$;

REVOKE ALL ON FUNCTION public.delete_company_service_price_exception_v1(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_company_service_price_exception_v1(uuid,uuid,uuid) TO authenticated;
