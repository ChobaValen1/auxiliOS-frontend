-- Isolated fixture: price tables and the price-saving RPCs as they were live on 01/12/2026 (before the fix). No customer data.
create role anon;create role authenticated;create schema auth;create schema app_private;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function app_private.current_auxilios_role() returns text language sql as $$select coalesce(nullif(current_setting('test.role',true),''),'administracion')$$;
create table public.billing_bases(base_id uuid default gen_random_uuid() primary key,name text,is_active boolean default true);
create table public.companies(company_id uuid default gen_random_uuid() primary key,legal_name text,trade_name text);
create table public.company_billing_base_links(link_id uuid default gen_random_uuid() primary key,billing_setting_id uuid,base_id uuid,is_active boolean default true);
create table public.company_billing_settings(billing_setting_id uuid default gen_random_uuid() primary key,company_id uuid,contract_id uuid,valid_from date default current_date,valid_until date,is_active boolean default true,created_at timestamptz default now(),updated_at timestamptz default now(),updated_by uuid,covered_radius_km numeric,movement_charge_until_km numeric,toll_billing_mode text default 'with_service',km_rounding_mode text default 'decimal');
create table public.company_contracts(contract_id uuid default gen_random_uuid() primary key,company_id uuid,name text default 'Convenio principal',status text default 'draft',valid_from date default current_date,valid_until date,currency text default 'ARS',is_primary boolean default false,notes text,created_at timestamptz default now());
create table public.company_rate_billing_settings(rate_card_id uuid,copay_enabled boolean default false,copay_mode text default 'fixed',copay_value numeric default 0,toll_enabled boolean default false,toll_invoice_enabled boolean default false,toll_mode text default 'at_cost',toll_fixed_amount numeric default 0,require_toll_receipt boolean default true);
create table public.company_rate_cards(rate_card_id uuid default gen_random_uuid() primary key,contract_id uuid,name text default 'Tarifario general',version integer,status text default 'draft',valid_from date default current_date,valid_until date,currency text default 'ARS',notes text,created_by uuid,updated_by uuid,created_at timestamptz default now(),updated_at timestamptz default now());
create table public.company_rate_codes(code_id uuid default gen_random_uuid(),rate_card_id uuid,code_key text,enabled boolean default false);
create table public.company_rate_items(rate_item_id uuid default gen_random_uuid() primary key,rate_card_id uuid,branch_id uuid,service_code text,service_name text,base_price numeric default 0,included_km numeric default 0,extra_km_price numeric default 0,km_calculation_method text default 'one_way',included_wait_minutes integer default 0,wait_price_per_hour numeric default 0,tolls_mode text default 'at_cost',tolls_fixed_amount numeric default 0,extraction_fee numeric default 0,cancellation_fee numeric default 0,second_unit_fee numeric default 0,minimum_charge numeric default 0,night_surcharge_pct numeric default 0,weekend_surcharge_pct numeric default 0,holiday_surcharge_pct numeric default 0,is_active boolean default true,notes text,created_by uuid,updated_by uuid,created_at timestamptz default now(),updated_at timestamptz default now(),concept_id uuid,can_be_primary boolean default true,can_be_secondary boolean default false,pricing_unit text default 'service',primary_price numeric default 0,secondary_price numeric default 0,code_mode text default 'fixed',code_prefix text,billing_base_id uuid,asphalt_km_price numeric default 0,gravel_km_price numeric default 0);
create table public.company_rate_rule_exceptions(exception_id uuid default gen_random_uuid(),rate_card_id uuid,rule_id uuid,concept_id uuid);
create table public.company_rate_rules(rule_id uuid default gen_random_uuid() primary key,rate_card_id uuid,rule_type text,enabled boolean default false,calculation_mode text default 'percentage',amount numeric default 0,start_time time,end_time time,saturday_start time,saturday_end time,sunday_holiday_start time,sunday_holiday_end time,distance_threshold_km numeric,notes text);
create table public.company_rate_service_links(link_id uuid default gen_random_uuid(),rate_card_id uuid,primary_concept_id uuid,secondary_concept_id uuid,price_override numeric,is_enabled boolean default true,notes text);
create table public.company_service_settings(company_id uuid,concept_id uuid,is_enabled boolean default true,code_mode text default 'fixed',price_link text);
create table public.service_categories(category_id uuid default gen_random_uuid(),legacy_primary_concept_id uuid,sort_order integer default 100,is_active boolean default true);
create table public.service_concepts(concept_id uuid default gen_random_uuid() primary key,code text,name text,default_pricing_unit text default 'service',sort_order integer default 100,is_active boolean default true,billing_family text default 'variable',distance_chargeable boolean default false,service_category text);

create function public.get_company_billing_surcharges_v1(p_company_id uuid) returns jsonb language sql as $$select '{}'::jsonb$$;

CREATE FUNCTION app_private.price_card_for_company_date(p_company_id uuid, p_as_of date DEFAULT CURRENT_DATE)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_contract uuid; v_card uuid;
BEGIN
  SELECT c.contract_id INTO v_contract
  FROM public.company_contracts c
  WHERE c.company_id=p_company_id AND c.status='active'
    AND c.valid_from<=coalesce(p_as_of,current_date)
    AND (c.valid_until IS NULL OR c.valid_until>=coalesce(p_as_of,current_date))
  ORDER BY c.is_primary DESC,c.valid_from DESC,c.created_at DESC
  LIMIT 1;
  IF v_contract IS NULL THEN RETURN NULL; END IF;
  SELECT r.rate_card_id INTO v_card
  FROM public.company_rate_cards r
  WHERE r.contract_id=v_contract
    AND r.status IN ('active','scheduled')
    AND r.valid_from<=coalesce(p_as_of,current_date)
    AND (r.valid_until IS NULL OR r.valid_until>=coalesce(p_as_of,current_date))
  ORDER BY r.valid_from DESC,r.version DESC,r.updated_at DESC
  LIMIT 1;
  RETURN v_card;
END
$function$;

CREATE FUNCTION app_private.current_price_card_for_company(p_company_id uuid, p_create boolean DEFAULT false)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_contract public.company_contracts%rowtype; v_card uuid; v_version integer;
BEGIN
  v_card:=app_private.price_card_for_company_date(p_company_id,current_date);
  IF v_card IS NOT NULL OR NOT p_create THEN RETURN v_card; END IF;
  SELECT c.* INTO v_contract FROM public.company_contracts c
  WHERE c.company_id=p_company_id AND c.status='active' AND c.valid_from<=current_date AND (c.valid_until IS NULL OR c.valid_until>=current_date)
  ORDER BY c.is_primary DESC,c.valid_from DESC,c.created_at DESC LIMIT 1;
  IF v_contract.contract_id IS NULL THEN
    INSERT INTO public.company_contracts(company_id,name,status,valid_from,currency,is_primary,notes)
    VALUES(p_company_id,'Acuerdo comercial','active',current_date,'ARS',true,'Contenedor técnico de precios') RETURNING * INTO v_contract;
  END IF;
  SELECT coalesce(max(r.version),0)+1 INTO v_version FROM public.company_rate_cards r WHERE r.contract_id=v_contract.contract_id;
  INSERT INTO public.company_rate_cards(contract_id,name,version,status,valid_from,valid_until,currency,notes)
  VALUES(v_contract.contract_id,'Precios actuales',v_version,'active',current_date,NULL,coalesce(v_contract.currency,'ARS'),'Contenedor técnico de precios actuales')
  RETURNING rate_card_id INTO v_card;
  RETURN v_card;
END
$function$;

-- Simplified: the real cascade only touches future scheduled cards; none exist in these tests.
CREATE FUNCTION app_private.cascade_company_service_price_v1(p_company_id uuid, p_concept_id uuid, p_base_id uuid, p_source_valid_from date, p_before jsonb, p_after_rate_item_id uuid)
 RETURNS void LANGUAGE plpgsql AS $function$BEGIN RETURN; END$function$;

CREATE FUNCTION public.save_company_service_price_v1(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_company uuid:=nullif(p_payload->>'company_id','')::uuid;
  v_concept uuid:=nullif(p_payload->>'concept_id','')::uuid;
  v_base uuid:=nullif(p_payload->>'billing_base_id','')::uuid;
  v_movement numeric:=nullif(p_payload->>'movement_price','')::numeric;
  v_legacy_km numeric:=nullif(p_payload->>'km_price','')::numeric;
  v_asphalt numeric:=coalesce(nullif(p_payload->>'asphalt_km_price','')::numeric,v_legacy_km);
  v_gravel numeric:=coalesce(nullif(p_payload->>'gravel_km_price','')::numeric,v_legacy_km);
  v_unit numeric:=nullif(p_payload->>'unit_price','')::numeric;
  v_card uuid; v_sc public.service_concepts%rowtype; v_item public.company_rate_items%rowtype;
  v_before jsonb; v_code_mode text:='fixed'; v_can_primary boolean; v_can_secondary boolean;
BEGIN
  IF app_private.current_auxilios_role()<>'administracion' THEN RAISE EXCEPTION 'Solo Administración puede editar precios'; END IF;
  IF v_company IS NULL OR v_concept IS NULL THEN RAISE EXCEPTION 'Datos de precio incompletos'; END IF;
  SELECT sc.* INTO v_sc FROM public.service_concepts sc
  JOIN public.company_service_settings css ON css.company_id=v_company AND css.concept_id=sc.concept_id AND css.is_enabled
  WHERE sc.concept_id=v_concept AND sc.is_active AND sc.billing_family<>'system';
  IF v_sc.concept_id IS NULL THEN RAISE EXCEPTION 'El servicio no está habilitado para la prestadora'; END IF;
  IF v_base IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_billing_settings s JOIN public.company_billing_base_links l ON l.billing_setting_id=s.billing_setting_id AND l.is_active JOIN public.billing_bases b ON b.base_id=l.base_id AND b.is_active WHERE s.company_id=v_company AND s.is_active AND b.base_id=v_base) THEN RAISE EXCEPTION 'La base no está habilitada para esta prestadora'; END IF;
  IF v_sc.distance_chargeable THEN
    IF v_movement IS NULL OR v_movement<0 OR v_asphalt IS NULL OR v_asphalt<0 OR v_gravel IS NULL OR v_gravel<0 THEN RAISE EXCEPTION 'Completá valores válidos para movida, KM asfalto y KM ripio'; END IF;
  ELSE
    IF v_unit IS NULL OR v_unit<0 THEN RAISE EXCEPTION 'Ingresá un valor válido'; END IF;
  END IF;
  v_card:=app_private.current_price_card_for_company(v_company,true);
  IF v_card IS NULL THEN RAISE EXCEPTION 'No se pudo preparar el almacenamiento de precios'; END IF;
  SELECT coalesce(css.code_mode,'fixed') INTO v_code_mode FROM public.company_service_settings css WHERE css.company_id=v_company AND css.concept_id=v_concept;
  v_can_primary:=v_sc.service_category IN ('primary','mixed'); v_can_secondary:=v_sc.service_category IN ('secondary','mixed');
  SELECT i.* INTO v_item FROM public.company_rate_items i
  WHERE i.rate_card_id=v_card AND i.concept_id=v_concept AND i.is_active AND i.branch_id IS NULL
    AND coalesce(i.billing_base_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(v_base,'00000000-0000-0000-0000-000000000000'::uuid) LIMIT 1;
  IF v_item.rate_item_id IS NOT NULL THEN v_before:=to_jsonb(v_item); END IF;
  IF v_item.rate_item_id IS NULL THEN
    INSERT INTO public.company_rate_items(rate_card_id,branch_id,billing_base_id,concept_id,service_code,service_name,base_price,primary_price,secondary_price,included_km,extra_km_price,asphalt_km_price,gravel_km_price,pricing_unit,can_be_primary,can_be_secondary,code_mode,is_active,notes)
    VALUES(v_card,NULL,v_base,v_concept,v_sc.code,v_sc.name,
      CASE WHEN v_sc.distance_chargeable THEN v_movement ELSE v_unit END,
      CASE WHEN v_can_primary THEN coalesce(v_movement,v_unit,0) ELSE 0 END,
      CASE WHEN v_can_secondary THEN coalesce(v_movement,v_unit,0) ELSE 0 END,
      0,CASE WHEN v_sc.distance_chargeable THEN v_asphalt ELSE 0 END,
      CASE WHEN v_sc.distance_chargeable THEN v_asphalt ELSE 0 END,
      CASE WHEN v_sc.distance_chargeable THEN v_gravel ELSE 0 END,
      CASE WHEN v_sc.distance_chargeable THEN 'service' ELSE coalesce(v_sc.default_pricing_unit,'service') END,
      v_can_primary,v_can_secondary,coalesce(v_code_mode,'fixed'),true,NULL) RETURNING * INTO v_item;
  ELSE
    UPDATE public.company_rate_items SET
      billing_base_id=v_base,base_price=CASE WHEN v_sc.distance_chargeable THEN v_movement ELSE v_unit END,
      primary_price=CASE WHEN v_can_primary THEN coalesce(v_movement,v_unit,0) ELSE 0 END,
      secondary_price=CASE WHEN v_can_secondary THEN coalesce(v_movement,v_unit,0) ELSE 0 END,
      included_km=0,extra_km_price=CASE WHEN v_sc.distance_chargeable THEN v_asphalt ELSE 0 END,
      asphalt_km_price=CASE WHEN v_sc.distance_chargeable THEN v_asphalt ELSE 0 END,
      gravel_km_price=CASE WHEN v_sc.distance_chargeable THEN v_gravel ELSE 0 END,
      pricing_unit=CASE WHEN v_sc.distance_chargeable THEN 'service' ELSE coalesce(v_sc.default_pricing_unit,'service') END,
      can_be_primary=v_can_primary,can_be_secondary=v_can_secondary,code_mode=coalesce(v_code_mode,'fixed'),notes=NULL,updated_by=auth.uid()
    WHERE rate_item_id=v_item.rate_item_id RETURNING * INTO v_item;
  END IF;
  PERFORM app_private.cascade_company_service_price_v1(v_company,v_concept,v_base,current_date,v_before,v_item.rate_item_id);
  RETURN to_jsonb(v_item);
END
$function$;

CREATE FUNCTION public.delete_company_service_price_exception_v1(p_company_id uuid, p_concept_id uuid, p_base_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_card uuid;v_item public.company_rate_items%rowtype;BEGIN IF app_private.current_auxilios_role()<>'administracion' THEN RAISE EXCEPTION 'Solo Administración puede editar precios';END IF;v_card:=app_private.current_price_card_for_company(p_company_id,false);IF v_card IS NULL THEN RETURN true;END IF;SELECT i.* INTO v_item FROM public.company_rate_items i WHERE i.rate_card_id=v_card AND i.concept_id=p_concept_id AND i.billing_base_id=p_base_id AND i.branch_id IS NULL AND i.is_active LIMIT 1;IF v_item.rate_item_id IS NULL THEN RETURN true;END IF;DELETE FROM public.company_rate_items WHERE rate_item_id=v_item.rate_item_id;PERFORM app_private.cascade_company_service_price_v1(p_company_id,p_concept_id,p_base_id,current_date,to_jsonb(v_item),NULL);RETURN true;END $function$;

CREATE FUNCTION public.save_company_billing_surcharges_v1(p_company_id uuid, p_rules jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_card uuid;model jsonb;v_type text;v_rule public.company_rate_rules%rowtype;concept_text text;
BEGIN
  IF app_private.current_auxilios_role()<>'administracion' THEN RAISE EXCEPTION 'Solo Administración puede editar recargos';END IF;
  IF NOT EXISTS(SELECT 1 FROM public.companies c WHERE c.company_id=p_company_id) THEN RAISE EXCEPTION 'Prestadora inexistente';END IF;
  v_card:=app_private.current_price_card_for_company(p_company_id,false);
  IF v_card IS NULL THEN
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(p_rules,'[]'::jsonb)) m WHERE coalesce((m->>'enabled')::boolean,false)) THEN
      RETURN public.get_company_billing_surcharges_v1(p_company_id);
    END IF;
    RAISE EXCEPTION 'Primero cargá las tarifas de esta prestadora (al menos un servicio principal con precio). Los recargos se aplican sobre esos precios.';
  END IF;
  FOR model IN SELECT value FROM jsonb_array_elements(coalesce(p_rules,'[]'::jsonb)) LOOP
    v_type:=model->>'type';IF v_type NOT IN('night','weekend_holiday') THEN CONTINUE;END IF;
    v_rule:=NULL;
    SELECT * INTO v_rule FROM public.company_rate_rules WHERE rate_card_id=v_card AND rule_type=v_type LIMIT 1;
    IF v_rule.rule_id IS NULL THEN
      INSERT INTO public.company_rate_rules(rate_card_id,rule_type,enabled,calculation_mode,amount,start_time,end_time,saturday_start,saturday_end,sunday_holiday_start,sunday_holiday_end)
      VALUES(v_card,v_type,coalesce((model->>'enabled')::boolean,false),coalesce(nullif(model->>'calculation_mode',''),'percentage'),coalesce(nullif(model->>'amount','')::numeric,0),nullif(model->>'start_time','')::time,nullif(model->>'end_time','')::time,nullif(model->>'saturday_start','')::time,nullif(model->>'saturday_end','')::time,nullif(model->>'sunday_holiday_start','')::time,nullif(model->>'sunday_holiday_end','')::time) RETURNING * INTO v_rule;
    ELSE
      UPDATE public.company_rate_rules SET enabled=coalesce((model->>'enabled')::boolean,false),calculation_mode=coalesce(nullif(model->>'calculation_mode',''),'percentage'),amount=coalesce(nullif(model->>'amount','')::numeric,0),start_time=nullif(model->>'start_time','')::time,end_time=nullif(model->>'end_time','')::time,saturday_start=nullif(model->>'saturday_start','')::time,saturday_end=nullif(model->>'saturday_end','')::time,sunday_holiday_start=nullif(model->>'sunday_holiday_start','')::time,sunday_holiday_end=nullif(model->>'sunday_holiday_end','')::time WHERE rule_id=v_rule.rule_id RETURNING * INTO v_rule;
    END IF;
    DELETE FROM public.company_rate_rule_exceptions WHERE rule_id=v_rule.rule_id;
    FOR concept_text IN SELECT jsonb_array_elements_text(coalesce(model->'exceptions','[]'::jsonb)) LOOP
      INSERT INTO public.company_rate_rule_exceptions(rate_card_id,rule_id,concept_id) VALUES(v_card,v_rule.rule_id,concept_text::uuid);
    END LOOP;
  END LOOP;
  RETURN public.get_company_billing_surcharges_v1(p_company_id);
END
$function$;
