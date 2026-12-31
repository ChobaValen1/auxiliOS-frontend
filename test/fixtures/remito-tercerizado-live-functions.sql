-- Funciones de la base (2026-12-30) por las que pasa un remito firmado, hasta la aprobación.
set check_function_bodies=off;
CREATE OR REPLACE FUNCTION app_private.operator_service_missing_required_v2(p_service_id uuid, p_overrides jsonb DEFAULT '{}'::jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app_private', 'pg_temp'
AS $function$
declare
  s public.operator_services%rowtype;
  v_modes jsonb := '{}'::jsonb;
  v_missing text[] := '{}';
  v text;
  req boolean;
  v_particular boolean;
begin
  select * into s from public.operator_services where service_id=p_service_id;
  if not found then raise exception 'Servicio inexistente'; end if;
  v_particular := s.quoted_total is not null
    or exists (select 1 from public.companies c where c.company_id = s.company_id and c.client_kind = 'particular');

  select coalesce(field_modes,'{}'::jsonb)
    into v_modes
  from public.service_module_settings
  where settings_key='default';

  if s.company_id is null then v_missing:=array_append(v_missing,'Prestadora'); end if;
  if s.billing_base_id is null then v_missing:=array_append(v_missing,'Base'); end if;
  if s.primary_concept_id is null then v_missing:=array_append(v_missing,'Tipo de servicio'); end if;
  if nullif(btrim(s.service_order_number),'') is null then v_missing:=array_append(v_missing,'Código de prestadora'); end if;
  if s.scheduled_for is null then v_missing:=array_append(v_missing,'Fecha y hora'); end if;
  if nullif(btrim(coalesce(p_overrides->>'origin',s.origin)),'') is null then v_missing:=array_append(v_missing,'Origen'); end if;
  if nullif(btrim(coalesce(p_overrides->>'destination',s.destination)),'') is null then v_missing:=array_append(v_missing,'Destino'); end if;

  req:=coalesce(v_modes->>'customer_name','optional')='required';
  v:=coalesce(nullif(btrim(p_overrides->>'customer_name'),''),s.customer_name);
  if req and nullif(btrim(coalesce(v,'')),'') is null then v_missing:=array_append(v_missing,'Cliente / Socio'); end if;

  req:=false; /* telefono_chofer_v1: el teléfono sólo es obligatorio para el chofer */
  v:=coalesce(nullif(btrim(p_overrides->>'customer_phone'),''),s.customer_phone);
  if req and nullif(btrim(coalesce(v,'')),'') is null then v_missing:=array_append(v_missing,'Teléfono del cliente'); end if;

  req:=coalesce(v_modes->>'customer_email','optional')='required';
  v:=coalesce(nullif(btrim(p_overrides->>'customer_email'),''),s.customer_email);
  if req and nullif(btrim(coalesce(v,'')),'') is null then v_missing:=array_append(v_missing,'Email del cliente'); end if;

  req:=coalesce(v_modes->>'vehicle_plate','optional')='required' and not v_particular;
  v:=coalesce(nullif(btrim(p_overrides->>'vehicle_plate'),''),s.vehicle_plate);
  if req and nullif(btrim(coalesce(v,'')),'') is null then v_missing:=array_append(v_missing,'Patente'); end if;

  req:=coalesce(v_modes->>'vehicle_make_model','optional')='required';
  v:=coalesce(nullif(btrim(p_overrides->>'vehicle_make_model'),''),s.vehicle_make_model);
  if req and nullif(btrim(coalesce(v,'')),'') is null then v_missing:=array_append(v_missing,'Marca y modelo'); end if;

  req:=coalesce(v_modes->>'assigned_resources','optional')='required' and coalesce(s.logistics_type,'own')<>'third_party';
  if req and (coalesce(s.assigned_driver_id,s.activation_driver_id) is null or coalesce(s.assigned_truck_id,s.activation_truck_id) is null) then
    v_missing:=array_append(v_missing,'Chofer y móvil');
  end if;

  req:=coalesce(v_modes->>'operator_notes','optional')='required';
  v:=coalesce(nullif(btrim(p_overrides->>'operator_notes'),''),s.operator_notes);
  if req and nullif(btrim(coalesce(v,'')),'') is null then v_missing:=array_append(v_missing,'Observaciones'); end if;

  req:=coalesce(v_modes->>'driver_instructions','optional')='required';
  v:=coalesce(nullif(btrim(p_overrides->>'driver_instructions'),''),s.driver_instructions);
  if req and nullif(btrim(coalesce(v,'')),'') is null then v_missing:=array_append(v_missing,'Indicaciones para el chofer'); end if;

  req:=coalesce(v_modes->>'purchase_order_number','optional')='required';
  v:=coalesce(nullif(btrim(p_overrides->>'purchase_order_number'),''),s.purchase_order_number);
  if req and nullif(btrim(coalesce(v,'')),'') is null then v_missing:=array_append(v_missing,'Orden de compra'); end if;

  return v_missing;
end;
$function$
;

CREATE OR REPLACE FUNCTION app_private.mark_operator_service_arrived_signature_v2(p_service_id uuid, p_remito_id integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app_private', 'pg_temp'
AS $function$
declare s public.operator_services%rowtype; r public.remitos%rowtype; v_missing text[];
begin
  select * into s from public.operator_services where service_id=p_service_id for update;
  if not found or s.status not in ('assigned','at_origin') then return; end if;
  select * into r from public.remitos where remito_id=p_remito_id;
  if not found or r.status<>'firmado' or r.firma_imagen_url is null or r.firmado_at is null then return; end if;
  if s.remito_id is distinct from p_remito_id then return; end if;
  if s.arrival_source='signature' and s.arrived_at is not null then return; end if;
  v_missing:=app_private.operator_service_missing_required_v2(p_service_id,'{}'::jsonb);
  if cardinality(v_missing)>0 then raise exception 'No se puede confirmar la firma. Faltan completar: %',array_to_string(v_missing,', '); end if;
  perform set_config('app.lifecycle_transition','signature_arrival',true);
  perform set_config('app.phase3_bridge','1',true);
  update public.operator_services set status='at_origin',arrived_at=case when s.status='at_origin' and s.driver_arrived_at is not null then s.driver_arrived_at else coalesce(r.firmado_at,now()) end,arrived_by=r.driver_id,arrival_source='signature',arrival_reason_code=null,updated_by=coalesce(r.driver_id,updated_by) where service_id=p_service_id;
end;
$function$;

create or replace function app_private.capture_legacy_remito_addons_trigger_v2()
returns trigger
language plpgsql
security definer
set search_path to 'public','app_private','pg_temp'
as $function$
begin
  perform app_private.capture_legacy_remito_addons_v2(new.remito_id);
  return new;
end;
$function$;

create or replace function app_private.capture_legacy_remito_addons_v2(p_remito_id integer)
returns void
language plpgsql
security definer
set search_path to 'public','app_private','pg_temp'
as $function$
declare
  r public.remitos%rowtype;
  s public.operator_services%rowtype;
  v_is_test boolean:=false;
  v_has_toll boolean:=false;
  v_has_excess boolean:=false;
begin
  select * into r from public.remitos where remito_id=p_remito_id for update;
  if not found or r.driver_id is null or r.addons_version<>1 then return; end if;
  if exists(select 1 from public.operator_service_document_addon_reviews x where x.remito_id=p_remito_id) then return; end if;
  if exists(select 1 from public.remito_toll_reports t where t.remito_id=p_remito_id and coalesce(t.notes,'')<>'legacy_scalar_v1')
    or exists(select 1 from public.remito_excess_reports x where x.remito_id=p_remito_id and coalesce(x.notes,'')<>'legacy_scalar_v1') then return;
  end if;

  if r.operator_service_id is null then return; end if;
  select * into s from public.operator_services where service_id=r.operator_service_id;
  if not found or s.billing_status='invoiced' then return; end if;
  v_is_test:=s.is_test;

  delete from public.remito_toll_reports where remito_id=p_remito_id and notes='legacy_scalar_v1';
  delete from public.remito_excess_reports where remito_id=p_remito_id and notes='legacy_scalar_v1';

  if coalesce(r.imp_peaje,0)>0 then
    insert into public.remito_toll_reports(
      remito_id,client_line_id,toll_name_snapshot,quantity,unit_amount,currency,payment_method,
      missing_evidence_reason,notes,created_by,is_test
    ) values(
      r.remito_id,gen_random_uuid(),'Total de peajes legado',1,r.imp_peaje,'ARS','manual',
      'Carga histórica sin comprobante estructurado','legacy_scalar_v1',r.driver_id,v_is_test
    );
    v_has_toll:=true;
  end if;
  if coalesce(r.imp_excedente,0)>0 then
    insert into public.remito_excess_reports(
      remito_id,client_line_id,concept_name_snapshot,quantity,unit_amount,currency,reason,notes,created_by,is_test
    ) values(
      r.remito_id,gen_random_uuid(),'Total de excedentes legado',1,r.imp_excedente,'ARS',
      'Carga histórica pendiente de clasificación','legacy_scalar_v1',r.driver_id,v_is_test
    );
    v_has_excess:=true;
  end if;
  if r.status='firmado' and not v_has_toll and not v_has_excess then
    insert into public.remito_toll_reports(
      remito_id,client_line_id,toll_name_snapshot,quantity,unit_amount,currency,payment_method,
      missing_evidence_reason,notes,created_by,is_test
    ) values(
      r.remito_id,gen_random_uuid(),'Total legado informado sin extras',1,0,'ARS','manual',
      'Carga histórica sin comprobante estructurado','legacy_scalar_v1',r.driver_id,v_is_test
    );
  end if;

  update public.remitos
  set addons_version=2,
      addons_review_status=case when status='firmado' then 'pending' else 'draft' end
  where remito_id=p_remito_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.finalize_operator_service_at_v1(p_service_id uuid,p_finished_at timestamptz,p_mode text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE s public.operator_services%rowtype; result jsonb;
BEGIN
 IF auth.uid() is null OR coalesce(app_private.current_auxilios_role(),'') NOT IN ('operador','administracion') THEN RAISE EXCEPTION 'Sin permiso para finalizar servicios'; END IF;
 SELECT * INTO s FROM public.operator_services WHERE service_id=p_service_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Servicio inexistente'; END IF;
 IF s.status='completed' THEN RETURN jsonb_build_object('service_id',s.service_id,'status',s.status,'document_status',s.document_status,'billing_status',s.billing_status,'completed_at',s.completed_at,'idempotent',true); END IF;
 IF p_finished_at IS NULL OR NOT isfinite(p_finished_at) THEN RAISE EXCEPTION 'Indicá la hora de fin'; END IF;
 IF p_finished_at>clock_timestamp()+interval '2 minutes' THEN RAISE EXCEPTION 'La hora de fin no puede ser futura'; END IF;
 IF s.arrived_at IS NOT NULL AND p_finished_at<s.arrived_at THEN RAISE EXCEPTION 'La hora de fin no puede ser anterior al arribo'; END IF;
 IF p_mode='review' THEN
  result:=public.resolve_operator_service_document_v6(p_service_id,'approve_and_finalize',p_payload);
 ELSIF p_mode='transition' THEN
  result:=public.transition_operator_service_v2(p_service_id,'finalize',p_payload->>'reason_code',p_payload->>'reason_detail');
 ELSIF p_mode='activated' THEN
  result:=public.finalize_activated_service_v1(p_service_id,(p_payload->>'billable')::boolean,p_payload->>'reason');
 ELSE RAISE EXCEPTION 'Modo de cierre inválido'; END IF;
 PERFORM public.set_service_finish_time_v1(p_service_id,p_finished_at);
 RETURN result||jsonb_build_object('completed_at',p_finished_at);
END; $function$;

CREATE OR REPLACE FUNCTION public.get_driver_remito_addons_v2(p_remito_id integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app_private', 'pg_temp'
AS $function$
declare v_uid uuid:=auth.uid();v_role text:=app_private.current_auxilios_role();r public.remitos%rowtype;v_tolls jsonb;v_excesses jsonb;v_general_evidence jsonb;
begin
  if v_uid is null then raise exception 'Sesión requerida'; end if;
  select * into r from public.remitos where remito_id=p_remito_id;
  if not found then raise exception 'Remito inexistente'; end if;
  if r.driver_id is distinct from v_uid and v_role not in ('administracion','operador','supervision','facturacion') then raise exception 'Sin permiso para consultar el remito'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'toll_report_id',t.toll_report_id,'client_line_id',t.client_line_id,'toll_id',t.toll_id,'toll_code',t.toll_code_snapshot,
    'toll_name',t.toll_name_snapshot,'road',t.road_snapshot,'direction',t.direction_snapshot,'quantity',t.quantity,
    'unit_amount',t.unit_amount,'total_amount',t.total_amount,'currency',t.currency,'payment_method',t.payment_method,
    'payer_agent',t.payer_agent,'customer_payment_method',t.customer_payment_method,'crossed_at',t.crossed_at,'missing_evidence_reason',t.missing_evidence_reason,'notes',t.notes,
    'evidence',coalesce((select jsonb_agg(jsonb_build_object('evidence_id',e.evidence_id,'kind',e.evidence_kind,'bucket',e.storage_bucket,'path',e.storage_path,'mime_type',e.mime_type,'original_name',e.original_name,'size_bytes',e.size_bytes) order by e.created_at) from public.remito_evidence e where e.toll_report_id=t.toll_report_id),'[]'::jsonb),
    'review',coalesce((select jsonb_build_object('decision',x.decision,'accepted',x.accepted_snapshot,'reason',x.reason,'reviewed_at',x.reviewed_at) from public.operator_service_document_addon_reviews x where x.toll_report_id=t.toll_report_id),'null'::jsonb)
  ) order by t.created_at),'[]'::jsonb) into v_tolls from public.remito_toll_reports t where t.remito_id=p_remito_id;
  select coalesce(jsonb_agg(jsonb_build_object(
    'excess_report_id',x.excess_report_id,'client_line_id',x.client_line_id,'concept_id',x.concept_id,'concept_name',x.concept_name_snapshot,
    'quantity',x.quantity,'unit_amount',x.unit_amount,'total_amount',x.total_amount,'currency',x.currency,'reason',x.reason,
    'customer_payment_method',x.customer_payment_method,'notes',x.notes,
    'evidence',coalesce((select jsonb_agg(jsonb_build_object('evidence_id',e.evidence_id,'kind',e.evidence_kind,'bucket',e.storage_bucket,'path',e.storage_path,'mime_type',e.mime_type,'original_name',e.original_name,'size_bytes',e.size_bytes) order by e.created_at) from public.remito_evidence e where e.excess_report_id=x.excess_report_id),'[]'::jsonb),
    'review',coalesce((select jsonb_build_object('decision',rv.decision,'accepted',rv.accepted_snapshot,'reason',rv.reason,'reviewed_at',rv.reviewed_at) from public.operator_service_document_addon_reviews rv where rv.excess_report_id=x.excess_report_id),'null'::jsonb)
  ) order by x.created_at),'[]'::jsonb) into v_excesses from public.remito_excess_reports x where x.remito_id=p_remito_id;
  select coalesce(jsonb_agg(jsonb_build_object('evidence_id',e.evidence_id,'kind',e.evidence_kind,'bucket',e.storage_bucket,'path',e.storage_path,'mime_type',e.mime_type,'original_name',e.original_name,'size_bytes',e.size_bytes) order by e.created_at),'[]'::jsonb)
    into v_general_evidence from public.remito_evidence e where e.remito_id=p_remito_id and e.toll_report_id is null and e.excess_report_id is null;
  return jsonb_build_object('remito_id',r.remito_id,'remito_number',r.nro_remito,'service_id',r.operator_service_id,
    'toll_coverage_mode',case when r.operator_service_id is null then null else (select s.toll_coverage_mode from public.operator_services s where s.service_id=r.operator_service_id) end,
    'addons_version',r.addons_version,'review_status',r.addons_review_status,'reported_toll_total',(select coalesce(sum(total_amount),0) from public.remito_toll_reports where remito_id=p_remito_id),'customer_toll_total',coalesce(r.imp_peaje,0),
    'reported_excess_total',coalesce(r.imp_excedente,0),'accepted_toll_total',r.accepted_imp_peaje,
    'accepted_excess_total',r.accepted_imp_excedente,'accepted_total_extras',r.accepted_imp_total_extras,
    'reviewed_at',r.addons_reviewed_at,'tolls',v_tolls,'excesses',v_excesses,'evidence',v_general_evidence);
end;$function$;

create or replace function public.get_operator_service_remito_review_v1(p_service_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
declare
  v_uid uuid := auth.uid();
  v_role text := app_private.current_auxilios_role();
  s public.operator_services%rowtype;
  r public.remitos%rowtype;
  v_driver_name text;
  v_company_name text;
  v_report jsonb;
  v_planned_tolls jsonb;
  v_planned_excess jsonb;
  v_toll_catalog jsonb;
  v_concepts jsonb;
begin
  if v_uid is null or v_role not in ('administracion','operador','supervision','facturacion') then
    raise exception 'Sin permiso para revisar remitos';
  end if;

  select * into s from public.operator_services where service_id = p_service_id;
  if not found then raise exception 'Servicio inexistente'; end if;
  if s.remito_id is null then raise exception 'El servicio todavía no tiene remito'; end if;
  select * into r from public.remitos where remito_id = s.remito_id;
  if not found then raise exception 'Remito inexistente'; end if;

  select u.full_name into v_driver_name from public.users u where u.user_id = r.driver_id;
  select coalesce(c.trade_name,c.legal_name) into v_company_name from public.companies c where c.company_id = s.company_id;
  v_report := public.get_driver_remito_addons_v2(r.remito_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'service_toll_id', t.service_toll_id,
    'toll_id', t.toll_id,
    'toll_name', t.toll_name_snapshot,
    'quantity', t.quantity,
    'unit_amount', t.unit_amount,
    'total_amount', t.total_amount,
    'currency', t.currency,
    'payer_agent', t.payer_agent,
    'customer_payment_method', t.customer_payment_method
  ) order by t.created_at), '[]'::jsonb)
  into v_planned_tolls
  from public.operator_service_tolls t
  where t.service_id = p_service_id and t.source in ('planned','manual');

  select coalesce(jsonb_agg(jsonb_build_object(
    'excess_charge_id', e.excess_charge_id,
    'concept_id', e.concept_id,
    'concept_name', e.concept_name_snapshot,
    'quantity', e.quantity,
    'unit_amount', e.unit_amount,
    'total_amount', e.total_amount,
    'currency', e.currency,
    'collector_agent', e.collector_agent,
    'customer_payment_method', e.customer_payment_method
  ) order by e.created_at), '[]'::jsonb)
  into v_planned_excess
  from public.operator_service_excess_charges e
  where e.service_id = p_service_id and e.source in ('planned','manual');

  select coalesce(jsonb_agg(jsonb_build_object(
    'toll_id', l.toll_id,
    'name', l.name,
    'code', l.code,
    'road', l.road,
    'direction', l.direction
  ) order by l.name), '[]'::jsonb)
  into v_toll_catalog
  from public.toll_locations l
  where l.is_active;

  select coalesce(jsonb_agg(jsonb_build_object(
    'concept_id', c.concept_id,
    'name', c.name,
    'code', c.code
  ) order by c.sort_order,c.name), '[]'::jsonb)
  into v_concepts
  from public.service_concepts c
  where c.is_active and c.default_can_be_secondary and c.billing_family <> 'system';

  return jsonb_build_object(
    'service', jsonb_build_object(
      'service_id', s.service_id,
      'service_number', s.service_number,
      'service_order_number', s.service_order_number,
      'status', s.status,
      'document_status', s.document_status,
      'administrative_review_status', s.administrative_review_status,
      'billing_status', s.billing_status,
      'company_name', v_company_name,
      'customer_name', s.customer_name,
      'customer_phone', s.customer_phone,
      'vehicle_plate', s.vehicle_plate,
      'vehicle_make_model', s.vehicle_make_model,
      'origin', s.origin,
      'destination', s.destination,
      'estimated_distance_km', s.estimated_distance_km,
      'scheduled_for', s.scheduled_for,
      'toll_coverage_mode', s.toll_coverage_mode,
      'invoiced', s.billing_status = 'invoiced'
    ),
    'remito', jsonb_build_object(
      'remito_id', r.remito_id,
      'remito_number', r.nro_remito,
      'status', r.status,
      'driver_name', v_driver_name,
      'received_at', r.received_at,
      'signed_at', r.firmado_at,
      'signature_url', r.firma_imagen_url,
      'km', r.km_reales,
      'km_reales', r.km_reales,
      'customer_name', r.razon_social,
      'customer_document', r.cuit,
      'customer_phone', r.telefono,
      'customer_email', r.email_cliente,
      'vehicle_plate', r.patente,
      'vehicle_make_model', r.marca_modelo,
      'origin', r.origen,
      'destination', r.destino,
      'observations', r.observaciones,
      'conformity_service', r.conformidad_servicio,
      'conformity_charges', r.conformidad_cargos,
      'conformity_no_damage', r.sin_danos,
      'conformity_tow', r.conformidad_arrastre,
      'reported_toll_total', coalesce(r.imp_peaje,0),
      'reported_excess_total', coalesce(r.imp_excedente,0),
      'reported_other_total', coalesce(r.imp_otros,0),
      'legacy_photos', coalesce(to_jsonb(r.foto_urls),'[]'::jsonb)
    ),
    'reported', v_report,
    'planned', jsonb_build_object('tolls', v_planned_tolls, 'excesses', v_planned_excess),
    'references', jsonb_build_object('tolls', v_toll_catalog, 'excess_concepts', v_concepts),
    'can_resolve', v_role = 'administracion' and s.billing_status <> 'invoiced' and s.document_status in ('submitted','approved')
  );
end;
$function$;

create or replace function public.get_operator_service_remito_review_v2(p_service_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
declare
  v_uid uuid := auth.uid();
  v_role text := app_private.current_auxilios_role();
  s public.operator_services%rowtype;
  v_data jsonb;
  v_last_edit jsonb;
begin
  if v_uid is null or v_role not in ('administracion','operador','supervision','facturacion') then
    raise exception 'Sin permiso para revisar remitos';
  end if;
  select * into s from public.operator_services where service_id = p_service_id;
  if not found then raise exception 'Servicio inexistente'; end if;
  v_data := public.get_operator_service_remito_review_v1(p_service_id);

  select jsonb_build_object(
    'edited_at',e.created_at,
    'edited_by',e.created_by,
    'edited_by_name',u.full_name
  ) into v_last_edit
  from public.operator_service_events e
  left join public.users u on u.user_id = e.created_by
  where e.service_id = p_service_id and e.event_type = 'driver_remito_corrected'
  order by e.created_at desc limit 1;

  return v_data
    || jsonb_build_object(
      'can_resolve',v_role in ('administracion','operador')
        and s.billing_status <> 'invoiced'
        and s.document_status in ('submitted','approved')
        and s.status in ('at_origin','completed')
        and not (s.status='completed' and s.document_status='approved'),
      'resolution_action',case when s.status='completed' then 'approve_legacy_completed' else 'approve_and_finalize' end,
      'last_correction',v_last_edit
    )
    || jsonb_build_object(
      'remito',(v_data->'remito') || jsonb_build_object('edited_after_signing',v_last_edit is not null)
    );
end;
$function$;

create or replace function public.get_operator_service_remito_review_v3(p_service_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d jsonb; s public.operator_services%rowtype; c jsonb; tolls jsonb; excesses jsonb;
begin
 if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('operador','administracion','supervision','facturacion') then raise exception 'Sin permiso para consultar'; end if;
 d:=public.get_operator_service_remito_review_v2(p_service_id);
 select * into s from public.operator_services where service_id=p_service_id;
 d:=d||jsonb_build_object('administrative_revision',s.administrative_revision);
 if s.administrative_commercial is null then return d; end if;
 c:=s.administrative_commercial;
 tolls:=coalesce(c->'tolls','[]'); excesses:=coalesce(c->'excess_charges','[]');
 -- Keep excluded originals in the decision set; exclusion is not deletion of a signed line.
 tolls:=tolls||coalesce((select jsonb_agg(x||jsonb_build_object('administratively_excluded',true)) from jsonb_array_elements(d#>'{reported,tolls}') x where not exists(select 1 from jsonb_array_elements(tolls) a where a->>'toll_report_id'=x->>'toll_report_id')),'[]'::jsonb);
 excesses:=excesses||coalesce((select jsonb_agg(x||jsonb_build_object('administratively_excluded',true)) from jsonb_array_elements(d#>'{reported,excesses}') x where not exists(select 1 from jsonb_array_elements(excesses) a where a->>'excess_report_id'=x->>'excess_report_id')),'[]'::jsonb);
 return d||jsonb_build_object('original_reported',d->'reported','administrative_corrections',true,
 'reported',jsonb_build_object('tolls',tolls,'excesses',excesses),
 'service',(d->'service')||jsonb_build_object('toll_coverage_mode',s.toll_coverage_mode));
end; $$;

create or replace function app_private.guard_operator_service_document_billing_v1()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
begin
  if new.status='completed'
     and new.billing_status in ('pending','reviewed','invoiced')
     and new.document_status not in ('approved','exception_approved') then
    new.billing_status:='not_ready';
  end if;
  return new;
end;
$function$;

create or replace function public.guard_remito_driver_changes()
returns trigger
language plpgsql
set search_path=public,pg_temp
as $$
declare
  v_role text:=app_private.current_auxilios_role();
  v_uid uuid:=auth.uid();
begin
  if auth.role()='service_role' or current_user='postgres' or v_role='administracion' then return new; end if;
  if v_role<>'chofer' or v_uid is null then raise exception 'REMITO_WRITE_NOT_ALLOWED' using errcode='42501'; end if;
  if tg_op='INSERT' then
    if new.driver_id is distinct from v_uid then raise exception 'REMITO_OWNER_INVALID' using errcode='42501'; end if;
    if new.log_id is not null and not exists(select 1 from public.daily_logs d where d.log_id=new.log_id and d.driver_id=v_uid) then raise exception 'REMITO_LOG_INVALID' using errcode='42501'; end if;
    if coalesce(new.status,'pendiente') not in ('pendiente','firmado') then raise exception 'REMITO_STATUS_INVALID' using errcode='42501'; end if;
    new.creado_por:=coalesce(new.creado_por,v_uid);
    return new;
  end if;
  if old.driver_id is distinct from v_uid or new.driver_id is distinct from old.driver_id then raise exception 'REMITO_OWNER_IMMUTABLE' using errcode='42501'; end if;
  if new.nro_remito is distinct from old.nro_remito then raise exception 'REMITO_NUMBER_IMMUTABLE' using errcode='42501'; end if;
  if new.creado_por is distinct from old.creado_por then raise exception 'REMITO_CREATOR_IMMUTABLE' using errcode='42501'; end if;
  if old.log_id is not null and new.log_id is distinct from old.log_id then raise exception 'REMITO_LOG_IMMUTABLE' using errcode='42501'; end if;
  if old.log_id is null and new.log_id is not null and not exists(select 1 from public.daily_logs d where d.log_id=new.log_id and d.driver_id=v_uid) then raise exception 'REMITO_LOG_INVALID' using errcode='42501'; end if;
  if old.status='pendiente' and coalesce(new.status,'pendiente') not in ('pendiente','firmado') then raise exception 'REMITO_STATUS_TRANSITION_INVALID' using errcode='42501'; end if;
  if old.status='firmado' and coalesce(new.status,'firmado')<>'firmado' then raise exception 'REMITO_SIGNED_IMMUTABLE_STATUS' using errcode='42501'; end if;
  if old.status in ('anulado','cerrado_admin') then raise exception 'REMITO_ADMIN_STATUS_LOCKED' using errcode='42501'; end if;
  return new;
end $$;

create or replace function app_private.guard_signed_remito_atomic_finalize_v1()
returns trigger
language plpgsql
set search_path = public, app_private, pg_temp
as $function$
begin
  if old.status = 'at_origin'
     and new.status = 'completed'
     and old.remito_id is not null
     and old.document_status in ('submitted','approved')
     and coalesce(current_setting('app.remito_atomic_finalize',true),'') <> '1' then
    raise exception 'El servicio tiene un remito firmado: aprobalo y finalizalo desde Revisión y cierre';
  end if;
  return new;
end;
$function$;

create or replace function app_private.lock_signed_remito_signature_v2()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
declare v_role text:=app_private.current_auxilios_role();
begin
  if (old.firma_imagen_url is not null or old.firmado_at is not null)
     and v_role<>'administracion'
     and (new.firma_imagen_url is distinct from old.firma_imagen_url
          or new.firmado_at is distinct from old.firmado_at) then
    raise exception 'La firma ya fue registrada y no puede reemplazarse';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION app_private.normalize_operator_service_remito_v3()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app_private', 'pg_temp'
AS $function$
declare
  s public.operator_services%rowtype;
  t public.trips%rowtype;
  v_new_link boolean;
  v_service_id uuid;
begin
  if new.operator_service_id is null and new.trip_id is not null then
    select service_id into v_service_id
    from public.operator_services
    where trip_id=new.trip_id
      and (assigned_driver_id is null or assigned_driver_id is not distinct from new.driver_id)
    order by created_at desc
    limit 1;
    new.operator_service_id:=v_service_id;
  end if;

  if new.operator_service_id is null then return new; end if;

  select * into s
  from public.operator_services
  where service_id=new.operator_service_id
  for update;
  if not found then raise exception 'Servicio inexistente para el remito'; end if;

  if tg_op='INSERT' then
    v_new_link:=true;
  else
    v_new_link:=old.operator_service_id is distinct from new.operator_service_id;
  end if;

  if v_new_link then
    if s.status not in ('assigned','at_origin') then
      raise exception 'El servicio no está disponible para recibir un remito';
    end if;
    if s.driver_activated then
      if new.status is distinct from 'anulado'
        or s.remito_id is distinct from new.remito_id
        or s.activation_driver_id is null
        or s.activation_driver_id is distinct from new.driver_id then
        raise exception 'El documento no corresponde a la salida activada';
      end if;
    elsif s.assigned_driver_id is null or s.assigned_driver_id is distinct from new.driver_id then
      raise exception 'El remito no pertenece al chofer asignado';
    end if;
    if s.trip_id is null then raise exception 'El servicio todavía no tiene un viaje preparado'; end if;
  end if;

  if s.trip_id is not null then
    if new.trip_id is null then new.trip_id:=s.trip_id;
    elsif new.trip_id is distinct from s.trip_id then
      raise exception 'El remito no corresponde al viaje del servicio';
    end if;

    select * into t from public.trips where trip_id=s.trip_id;
    if not found then raise exception 'Viaje inexistente para el servicio'; end if;
    if new.log_id is null then new.log_id:=t.log_id;
    elsif new.log_id is distinct from t.log_id then
      raise exception 'El remito no corresponde a la jornada del servicio';
    end if;
    if v_new_link and t.driver_id is distinct from new.driver_id then
      raise exception 'El viaje no pertenece al chofer del remito';
    end if;
  end if;

  if v_new_link then
    -- Al clasificar un ingreso iniciado sin operador conserva su procedencia.
    if new.document_source is distinct from 'driver_ad_hoc' then
      new.document_source:='auxilios_driver';
    end if;
  end if;
  return new;
end;
$function$
;

create or replace function app_private.operator_service_review_payload_from_admin_v1(p_service_id uuid)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  s public.operator_services%rowtype;
  a jsonb;
  v_tolls jsonb := '[]';
  v_excesses jsonb := '[]';
  v_covered uuid[] := '{}';
  v_ids uuid[];
  v_main uuid;
  v_extra uuid;
  v_qty integer;
  v_extra_qty integer;
  v_rest integer;
  v_unit numeric;
  v_line jsonb;
  t public.remito_toll_reports%rowtype;
  x public.remito_excess_reports%rowtype;
begin
  select * into s from public.operator_services where service_id = p_service_id for update;
  if not found or s.administrative_commercial is null then return null; end if;

  for a in select value from jsonb_array_elements(coalesce(s.administrative_commercial->'tolls','[]')) loop
    v_qty := greatest(round(coalesce(nullif(a->>'quantity','')::numeric,1))::integer,1);
    v_unit := round(coalesce(nullif(a->>'unit_amount','')::numeric,
                             nullif(a->>'total_amount','')::numeric/v_qty,0),2);
    v_line := jsonb_build_object(
      'decision','accepted',
      'toll_id',a->'toll_id',
      'toll_name',a->>'toll_name',
      'unit_amount',v_unit,
      'payer_agent',a->>'payer_agent',
      'customer_payment_method',a->>'customer_payment_method'
    );
    v_main := nullif(a->>'toll_report_id','')::uuid;

    if v_main is null then
      v_tolls := v_tolls || jsonb_build_array(v_line || jsonb_build_object(
        'decision','adjusted',
        'review_line_client_id',coalesce(nullif(a->>'review_line_client_id','')::uuid,gen_random_uuid()),
        'quantity',v_qty,
        'payment_method',coalesce(nullif(a->>'payment_method',''),'manual')
      ));
      continue;
    end if;

    select coalesce(array_agg(nullif(e#>>'{}','')::uuid),'{}') into v_ids
    from jsonb_array_elements(coalesce(a->'extra_report_ids','[]')) e
    where nullif(e#>>'{}','') is not null;

    v_rest := v_qty;
    foreach v_extra in array v_ids loop
      select * into t from public.remito_toll_reports where toll_report_id = v_extra and remito_id = s.remito_id;
      if not found then raise exception 'Una pasada agrupada no pertenece al remito'; end if;
      v_extra_qty := least(greatest(round(coalesce(t.quantity,1))::integer,1), greatest(v_rest-1,1));
      v_rest := v_rest - v_extra_qty;
      v_tolls := v_tolls || jsonb_build_array(v_line || jsonb_build_object(
        'toll_report_id',v_extra,'quantity',v_extra_qty,'payment_method',coalesce(t.payment_method,'manual')
      ));
      v_covered := v_covered || v_extra;
    end loop;

    select * into t from public.remito_toll_reports where toll_report_id = v_main and remito_id = s.remito_id;
    if not found then raise exception 'Uno de los peajes no pertenece al remito'; end if;
    v_tolls := v_tolls || jsonb_build_array(v_line || jsonb_build_object(
      'toll_report_id',v_main,'quantity',greatest(v_rest,1),'payment_method',coalesce(t.payment_method,'manual')
    ));
    v_covered := v_covered || v_main;
  end loop;

  for t in select * from public.remito_toll_reports where remito_id = s.remito_id and not (toll_report_id = any(v_covered)) loop
    v_tolls := v_tolls || jsonb_build_array(jsonb_build_object(
      'toll_report_id',t.toll_report_id,'decision','rejected','reason','Excluido en la corrección administrativa'
    ));
  end loop;

  v_covered := '{}';
  for a in select value from jsonb_array_elements(coalesce(s.administrative_commercial->'excess_charges','[]')) loop
    v_main := nullif(a->>'excess_report_id','')::uuid;
    v_excesses := v_excesses || jsonb_build_array(jsonb_build_object(
      'excess_report_id',v_main,
      'review_line_client_id',case when v_main is null then coalesce(nullif(a->>'review_line_client_id','')::uuid,gen_random_uuid()) end,
      'decision',case when v_main is null then 'adjusted' else 'accepted' end,
      'concept_id',a->'concept_id',
      'quantity',a->'quantity',
      'unit_amount',a->'unit_amount',
      'payer_agent',coalesce(nullif(a->>'payer_agent',''),'customer'),
      'collector_agent',coalesce(nullif(a->>'collector_agent',''),'company'),
      'customer_payment_method',a->>'customer_payment_method'
    ));
    if v_main is not null then v_covered := v_covered || v_main; end if;
  end loop;

  for x in select * from public.remito_excess_reports where remito_id = s.remito_id and not (excess_report_id = any(v_covered)) loop
    v_excesses := v_excesses || jsonb_build_array(jsonb_build_object(
      'excess_report_id',x.excess_report_id,'decision','rejected','review_reason','Excluido en la corrección administrativa'
    ));
  end loop;

  return jsonb_build_object('tolls',v_tolls,'excesses',v_excesses);
end;
$function$;

create or replace function public.replace_operator_service_remito_v1(p_service_id uuid,p_remito_id integer,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare s public.operator_services%rowtype; r public.remitos%rowtype; uid uuid:=auth.uid();
 role text:=app_private.current_auxilios_role(); v_reason text:=nullif(btrim(p_reason),'');
 previous_bridge text:=coalesce(current_setting('app.phase3_bridge',true),'');
 previous_transition text:=coalesce(current_setting('app.lifecycle_transition',true),'');
 next_status text; audit jsonb;
begin
 if uid is null or coalesce(role,'') not in ('operador','administracion') then raise exception 'Solo Operador o Administración pueden reemplazar un remito' using errcode='42501';end if;
 if v_reason is null or length(v_reason)<5 or length(v_reason)>1000 then raise exception 'Indicá el motivo del reemplazo (entre 5 y 1000 caracteres)';end if;
 select * into s from public.operator_services where service_id=p_service_id for update;
 if not found then raise exception 'Servicio inexistente';end if;
 if s.remito_id is distinct from p_remito_id or p_remito_id is null then raise exception 'El remito del servicio cambió. Actualizá la pantalla';end if;
 if s.status not in ('assigned','at_origin') or s.driver_activated or s.assigned_driver_id is null then raise exception 'Solo se puede reemplazar el remito de un servicio abierto con chofer asignado';end if;
 if s.billing_status='invoiced' then raise exception 'El servicio está facturado';end if;
 select * into r from public.remitos where remito_id=p_remito_id for update;
 if not found or r.status not in ('pendiente','firmado') or r.operator_service_id is distinct from p_service_id then raise exception 'El remito ya no está disponible para reemplazar';end if;
 -- Accepted collections are accounting records, not discarded with a document.
 perform 1 from public.service_collection_reports where remito_id=r.remito_id for update;
 if exists(select 1 from public.service_collection_reports where remito_id=r.remito_id and status='approved') then raise exception 'El remito tiene cobros aprobados. Revisalos antes de reemplazarlo';end if;
 audit:=jsonb_build_object('remito_id',r.remito_id,'nro_remito',r.nro_remito,'reason',v_reason,'role',role,
  'previous_arrival',jsonb_build_object('arrived_at',s.arrived_at,'arrived_by',s.arrived_by,'source',s.arrival_source,'reason_code',s.arrival_reason_code),'previous_document_status',s.document_status,'previous_administrative_commercial',s.administrative_commercial,
  'derived_tolls',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from public.operator_service_tolls t where t.service_id=s.service_id and t.source='actual' and t.remito_toll_report_id in(select toll_report_id from public.remito_toll_reports where remito_id=r.remito_id)),
  'derived_excesses',(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from public.operator_service_excess_charges x where x.service_id=s.service_id and x.source='actual' and x.remito_excess_report_id in(select excess_report_id from public.remito_excess_reports where remito_id=r.remito_id)));
 delete from public.operator_service_tolls t where t.service_id=s.service_id and t.source='actual' and t.remito_toll_report_id in(select toll_report_id from public.remito_toll_reports where remito_id=r.remito_id);
 delete from public.operator_service_excess_charges x where x.service_id=s.service_id and x.source='actual' and x.remito_excess_report_id in(select excess_report_id from public.remito_excess_reports where remito_id=r.remito_id);
 update public.service_collection_reports set status='rejected',review_note='Remito reemplazado: '||v_reason,reviewed_by=uid,reviewed_at=now(),updated_at=now() where remito_id=r.remito_id and status='pending';
 update public.remitos set status='anulado',observaciones=concat_ws(E'\n',nullif(observaciones,''),'REEMPLAZO SOLICITADO: '||v_reason),sync_status='synced' where remito_id=r.remito_id;
 -- The existing document triggers run first; detach the current pointer afterwards.
 next_status:=case when s.status='at_origin' and s.driver_arrived_at is null then 'assigned' else s.status end;
 perform set_config('app.phase3_bridge','1',true);
 perform set_config('app.lifecycle_transition','unarrive',true);
 update public.operator_services set remito_id=null,status=next_status,document_status='not_started',
  administrative_review_status='pending',billing_status='not_ready',administrative_commercial=null,
  administrative_revision=coalesce(administrative_revision,0)+1,
  arrived_at=case when next_status='assigned' then null else arrived_at end,
  arrived_by=case when next_status='assigned' then null else arrived_by end,
  arrival_source=case when next_status='assigned' then null else arrival_source end,
  arrival_reason_code=case when next_status='assigned' then null else arrival_reason_code end,
  updated_by=uid,updated_at=now() where service_id=s.service_id;
 insert into public.operator_service_events(service_id,event_type,from_status,to_status,notes,created_by,details)
 values(s.service_id,'remito_replacement_requested',s.status,next_status,'Remito anulado; se solicita uno nuevo al chofer: '||v_reason,uid,audit);
 perform set_config('app.phase3_bridge',previous_bridge,true);perform set_config('app.lifecycle_transition',previous_transition,true);
 return jsonb_build_object('service_id',s.service_id,'previous_remito_id',r.remito_id,'document_status','not_started','status',next_status);
end $f$;

CREATE OR REPLACE FUNCTION public.resolve_operator_service_document_v5(p_service_id uuid, p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app_private', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text := app_private.current_auxilios_role();
  s public.operator_services%rowtype;
  r public.remitos%rowtype;
  v_from_status text;
  v_toll_decisions jsonb := coalesce(p_payload->'tolls','[]'::jsonb);
  v_excess_decisions jsonb := coalesce(p_payload->'excesses','[]'::jsonb);
  v_row jsonb;
  t public.remito_toll_reports%rowtype;
  x public.remito_excess_reports%rowtype;
  l public.toll_locations%rowtype;
  c public.service_concepts%rowtype;
  v_report_id uuid;
  v_client_line_id uuid;
  v_decision text;
  v_reason text;
  v_toll_id uuid;
  v_concept_id uuid;
  v_name text;
  v_qty numeric;
  v_unit numeric;
  v_method text;
  v_payer text;
  v_collector text;
  v_customer_method text;
  v_provider_unit numeric;
  v_customer_unit numeric;
  v_service_toll_id uuid;
  v_excess_charge_id uuid;
  v_changed boolean;
  v_adjusted boolean := false;
  v_toll_total numeric := 0;
  v_excess_total numeric := 0;
  v_missing text[];
  v_has_review boolean;
  v_stale_toll_ids uuid[];
  v_stale_excess_ids uuid[];
  v_stale_review_snapshot jsonb;
begin
  if v_uid is null or coalesce(v_role,'') not in ('administracion','operador') then
    raise exception 'Solo Operaciones o Administración puede aprobar y finalizar el servicio';
  end if;
  if lower(btrim(coalesce(p_action,''))) <> 'approve_and_finalize' then
    raise exception 'Acción documental inválida';
  end if;
  if jsonb_typeof(v_toll_decisions) <> 'array' or jsonb_typeof(v_excess_decisions) <> 'array' then
    raise exception 'La revisión debe contener listas';
  end if;

  select * into s from public.operator_services where service_id = p_service_id for update;
  if not found then raise exception 'Servicio inexistente'; end if;
  if s.billing_status = 'invoiced' then raise exception 'El servicio ya fue facturado y es inmutable'; end if;
  if s.remito_id is null then raise exception 'El servicio todavía no tiene remito'; end if;
  select * into r from public.remitos where remito_id = s.remito_id for update;
  if not found or r.status <> 'firmado' or r.firma_imagen_url is null or r.firmado_at is null then
    raise exception 'El remito todavía no está firmado y recibido';
  end if;

  if s.status = 'completed' and s.document_status = 'approved' then
    return jsonb_build_object(
      'service_id',s.service_id,'remito_id',r.remito_id,'status',s.status,
      'document_status',s.document_status,'billing_status',s.billing_status,
      'review_status',r.addons_review_status,'idempotent',true
    );
  end if;
  if s.status not in ('at_origin','completed') then
    raise exception 'El servicio debe estar ARRIBADO para aprobar el remito y finalizar';
  end if;
  if s.document_status not in ('submitted','approved') then
    raise exception 'El remito no está pendiente de revisión';
  end if;

  if s.status = 'at_origin' then
    v_missing := app_private.operator_service_missing_required_v2(p_service_id,'{}'::jsonb);
    if cardinality(v_missing) > 0 then
      raise exception 'No se puede finalizar el servicio. Faltan completar: %',array_to_string(v_missing,', ');
    end if;
  end if;

  select exists(
    select 1 from public.operator_service_document_addon_reviews rv
    where rv.service_id = p_service_id and rv.remito_id = r.remito_id
  ) into v_has_review;

  if v_has_review and s.document_status <> 'approved' then
    if exists(
      select 1
      from public.operator_invoice_services invoice_service
      where invoice_service.service_id = p_service_id
    ) or exists(
      select 1
      from public.operator_invoice_tolls invoice_toll
      join public.operator_service_document_addon_reviews stale_review
        on stale_review.service_toll_id = invoice_toll.service_toll_id
      where stale_review.service_id = p_service_id
        and stale_review.remito_id = r.remito_id
    ) then
      raise exception 'El servicio tiene una revisión ya utilizada por Facturación y no puede reemplazarse';
    end if;

    select
      coalesce(jsonb_agg(to_jsonb(stale_review) order by stale_review.reviewed_at),'[]'::jsonb),
      coalesce(array_agg(stale_review.service_toll_id) filter (where stale_review.service_toll_id is not null),'{}'::uuid[]),
      coalesce(array_agg(stale_review.excess_charge_id) filter (where stale_review.excess_charge_id is not null),'{}'::uuid[])
    into v_stale_review_snapshot,v_stale_toll_ids,v_stale_excess_ids
    from public.operator_service_document_addon_reviews stale_review
    where stale_review.service_id = p_service_id
      and stale_review.remito_id = r.remito_id;

    insert into public.operator_service_events(
      service_id,event_type,from_status,to_status,notes,created_by,details
    ) values (
      p_service_id,'stale_remito_review_replaced',s.status,s.status,
      'Revisión previa reemplazada antes de aprobar y finalizar',v_uid,
      jsonb_build_object(
        'remito_id',r.remito_id,
        'previous_reviews',v_stale_review_snapshot,
        'actor_role',v_role
      )
    );

    delete from public.operator_service_document_addon_reviews
    where service_id = p_service_id and remito_id = r.remito_id;
    delete from public.operator_service_tolls
    where service_toll_id = any(v_stale_toll_ids);
    delete from public.operator_service_excess_charges
    where excess_charge_id = any(v_stale_excess_ids);
    v_has_review := false;
  end if;

  if s.administrative_revision>0 and coalesce((p_payload->>'administrative_revision')::integer,-1)<>s.administrative_revision then raise exception 'Las correcciones cambiaron. Volvé a abrir la revisión'; end if;
  if not v_has_review then
    if exists(
      select 1 from public.remito_toll_reports rt
      where rt.remito_id = r.remito_id
        and not exists(
          select 1 from jsonb_array_elements(v_toll_decisions) d(row)
          where nullif(d.row->>'toll_report_id','')::uuid = rt.toll_report_id
        )
    ) then
      raise exception 'Revisá todos los peajes antes de aprobar';
    end if;
    if exists(
      select 1 from public.remito_excess_reports re
      where re.remito_id = r.remito_id
        and not exists(
          select 1 from jsonb_array_elements(v_excess_decisions) d(row)
          where nullif(d.row->>'excess_report_id','')::uuid = re.excess_report_id
        )
    ) then
      raise exception 'Revisá todos los excedentes antes de aprobar';
    end if;

    for v_row in select value from jsonb_array_elements(v_toll_decisions) loop
      v_report_id := nullif(v_row->>'toll_report_id','')::uuid;
      v_client_line_id := nullif(v_row->>'review_line_client_id','')::uuid;
      v_decision := lower(coalesce(nullif(btrim(v_row->>'decision'),''),'accepted'));
      v_reason := nullif(btrim(v_row->>'reason'),'');
      if v_decision not in ('accepted','adjusted','rejected') then raise exception 'Decisión de peaje inválida'; end if;
      if v_report_id is null and v_client_line_id is null then raise exception 'La línea de peaje no tiene identificador de revisión'; end if;
      if v_report_id is null and v_decision <> 'adjusted' then raise exception 'Un peaje agregado por Operaciones debe quedar como modificación'; end if;

      if v_report_id is not null then
        select * into t from public.remito_toll_reports where toll_report_id = v_report_id and remito_id = r.remito_id;
        if not found then raise exception 'Uno de los peajes no pertenece al remito'; end if;
      end if;
      if v_decision = 'rejected' then
        if v_reason is null then raise exception 'Explicá por qué se rechaza el peaje'; end if;
        v_adjusted := true;
        insert into public.operator_service_document_addon_reviews(
          service_id,remito_id,toll_report_id,review_line_kind,review_client_line_id,decision,original_snapshot,accepted_snapshot,reason,reviewed_by,is_test
        ) values (
          p_service_id,r.remito_id,v_report_id,case when v_report_id is null then 'toll' end,v_client_line_id,'rejected',
          case when v_report_id is null then '{}'::jsonb else to_jsonb(t) end,'{}'::jsonb,v_reason,v_uid,s.is_test
        );
        continue;
      end if;

      v_toll_id := nullif(v_row->>'toll_id','')::uuid;
      v_name := nullif(btrim(v_row->>'toll_name'),'');
      if v_toll_id is not null then
        select * into l from public.toll_locations where toll_id = v_toll_id;
        if not found then raise exception 'Peaje aceptado inexistente'; end if;
        v_name := l.name;
      elsif v_name is null then raise exception 'Indicá el peaje aceptado';
      end if;
      v_qty := greatest(coalesce(nullif(v_row->>'quantity','')::numeric,t.quantity,1),1);
      v_unit := round(greatest(coalesce(nullif(v_row->>'unit_amount','')::numeric,t.unit_amount,0),0),2);
      if v_unit <= 0 then raise exception 'El importe del peaje debe ser mayor a cero'; end if;
      v_method := lower(coalesce(nullif(btrim(v_row->>'payment_method'),''),t.payment_method,'manual'));
      if v_method not in ('cash','electronic','telepass','manual','other') then raise exception 'Medio de peaje inválido'; end if;
      v_payer := lower(coalesce(nullif(btrim(v_row->>'payer_agent'),''),t.payer_agent,'provider'));
      if v_payer not in ('provider','customer') then raise exception 'Responsable comercial de peaje inválido'; end if;
      v_customer_method := nullif(lower(btrim(v_row->>'customer_payment_method')),'');
      if v_payer = 'customer' and (v_customer_method is null or v_customer_method not in ('cash','transfer','card','mercado_pago','other','not_collected')) then
        raise exception 'Indicá cómo pagó el cliente el peaje';
      end if;
      if v_payer = 'provider' then
        v_provider_unit := v_unit; v_customer_unit := 0; v_customer_method := null;
      else
        v_provider_unit := 0; v_customer_unit := v_unit;
      end if;
      v_changed := v_report_id is null
        or v_toll_id is distinct from t.toll_id
        or round(v_qty,2) is distinct from t.quantity::numeric
        or v_unit is distinct from t.unit_amount
        or v_method is distinct from t.payment_method;
      if v_changed or v_decision = 'adjusted' then
        
        v_decision := 'adjusted'; v_adjusted := true;
      else v_decision := 'accepted'; end if;

      insert into public.operator_service_tolls(
        service_id,toll_id,toll_rate_id,toll_code_snapshot,toll_name_snapshot,road_snapshot,direction_snapshot,
        vehicle_category,payment_method,quantity,unit_amount,currency,source,crossed_at,notes,created_by,updated_by,
        is_test,payer_agent,customer_payment_method,provider_unit_amount,customer_unit_amount,remito_toll_report_id
      ) values (
        p_service_id,v_toll_id,null,case when v_toll_id is null then t.toll_code_snapshot else l.code end,v_name,
        case when v_toll_id is null then t.road_snapshot else l.road end,
        case when v_toll_id is null then t.direction_snapshot else l.direction end,
        'light_2_axles',case when v_method='other' then 'manual' else v_method end,v_qty::integer,
        v_unit,coalesce(t.currency,'ARS'),'actual',t.crossed_at,v_reason,v_uid,v_uid,s.is_test,
        v_payer,v_customer_method,v_provider_unit,v_customer_unit,v_report_id
      ) returning service_toll_id into v_service_toll_id;
      v_toll_total := v_toll_total + round(v_qty*v_unit,2);
      insert into public.operator_service_document_addon_reviews(
        service_id,remito_id,toll_report_id,review_line_kind,review_client_line_id,decision,original_snapshot,accepted_snapshot,reason,service_toll_id,reviewed_by,is_test
      ) values (
        p_service_id,r.remito_id,v_report_id,case when v_report_id is null then 'toll' end,v_client_line_id,v_decision,
        case when v_report_id is null then '{}'::jsonb else to_jsonb(t) end,jsonb_build_object(
          'toll_id',v_toll_id,'toll_name',v_name,'quantity',v_qty,'unit_amount',v_unit,
          'total_amount',round(v_qty*v_unit,2),'currency',coalesce(t.currency,'ARS'),'payment_method',v_method,
          'payer_agent',v_payer,'customer_payment_method',v_customer_method,
          'provider_unit_amount',v_provider_unit,'customer_unit_amount',v_customer_unit
        ),v_reason,v_service_toll_id,v_uid,s.is_test
      );
    end loop;

    for v_row in select value from jsonb_array_elements(v_excess_decisions) loop
      v_report_id := nullif(v_row->>'excess_report_id','')::uuid;
      v_client_line_id := nullif(v_row->>'review_line_client_id','')::uuid;
      v_decision := lower(coalesce(nullif(btrim(v_row->>'decision'),''),'accepted'));
      v_reason := nullif(btrim(v_row->>'review_reason'),'');
      if v_decision not in ('accepted','adjusted','rejected') then raise exception 'Decisión de excedente inválida'; end if;
      if v_report_id is null and v_client_line_id is null then raise exception 'La línea de excedente no tiene identificador de revisión'; end if;
      if v_report_id is null and v_decision <> 'adjusted' then raise exception 'Un excedente agregado por Operaciones debe quedar como modificación'; end if;

      if v_report_id is not null then
        select * into x from public.remito_excess_reports where excess_report_id = v_report_id and remito_id = r.remito_id;
        if not found then raise exception 'Uno de los excedentes no pertenece al remito'; end if;
      end if;
      if v_decision = 'rejected' then
        if v_reason is null then raise exception 'Explicá por qué se rechaza el excedente'; end if;
        v_adjusted := true;
        insert into public.operator_service_document_addon_reviews(
          service_id,remito_id,excess_report_id,review_line_kind,review_client_line_id,decision,original_snapshot,accepted_snapshot,reason,reviewed_by,is_test
        ) values (
          p_service_id,r.remito_id,v_report_id,case when v_report_id is null then 'excess' end,v_client_line_id,'rejected',
          case when v_report_id is null then '{}'::jsonb else to_jsonb(x) end,'{}'::jsonb,v_reason,v_uid,s.is_test
        );
        continue;
      end if;

      v_concept_id := coalesce(nullif(v_row->>'concept_id','')::uuid,x.concept_id);
      select * into c from public.service_concepts
      where concept_id = v_concept_id and is_active and default_can_be_secondary and billing_family <> 'system';
      if not found then raise exception 'Seleccioná el concepto comercial del excedente'; end if;
      v_qty := round(greatest(coalesce(nullif(v_row->>'quantity','')::numeric,x.quantity,1),0.01),2);
      v_unit := round(greatest(coalesce(nullif(v_row->>'unit_amount','')::numeric,x.unit_amount,0),0),2);
      if v_unit <= 0 then raise exception 'El importe del excedente debe ser mayor a cero'; end if;
      v_payer := coalesce(nullif(v_row->>'payer_agent',''),'customer');
      if v_payer not in ('customer','provider') then raise exception 'Responsable de excedente inválido'; end if;
      v_collector := case when v_payer='provider' then 'provider' else lower(coalesce(nullif(btrim(v_row->>'collector_agent'),''),'company')) end;
      if v_collector not in ('company','provider') then raise exception 'Cobrador del excedente inválido'; end if;
      v_customer_method := nullif(lower(btrim(v_row->>'customer_payment_method')),'');
      if v_collector = 'company' and v_customer_method not in ('cash','transfer','card','mercado_pago','other','not_collected') then
        raise exception 'Indicá cómo se cobró el excedente';
      end if;
      if v_collector = 'provider' then v_customer_method := null; end if;
      v_changed := v_report_id is null or v_concept_id is distinct from x.concept_id or v_qty is distinct from x.quantity or v_unit is distinct from x.unit_amount;
      if v_changed or v_decision = 'adjusted' then
        
        v_decision := 'adjusted'; v_adjusted := true;
      else v_decision := 'accepted'; end if;

      insert into public.operator_service_excess_charges(
        service_id,concept_id,concept_name_snapshot,quantity,unit_amount,currency,payer_agent,collector_agent,
        customer_payment_method,created_by,updated_by,is_test,source,remito_excess_report_id
      ) values (
        p_service_id,v_concept_id,c.name,v_qty,v_unit,coalesce(x.currency,'ARS'),v_payer,v_collector,v_customer_method,
        v_uid,v_uid,s.is_test,'actual',v_report_id
      ) returning excess_charge_id into v_excess_charge_id;
      v_excess_total := v_excess_total + round(v_qty*v_unit,2);
      insert into public.operator_service_document_addon_reviews(
        service_id,remito_id,excess_report_id,review_line_kind,review_client_line_id,decision,original_snapshot,accepted_snapshot,reason,excess_charge_id,reviewed_by,is_test
      ) values (
        p_service_id,r.remito_id,v_report_id,case when v_report_id is null then 'excess' end,v_client_line_id,v_decision,
        case when v_report_id is null then '{}'::jsonb else to_jsonb(x) end,jsonb_build_object(
          'concept_id',v_concept_id,'concept_name',c.name,'quantity',v_qty,'unit_amount',v_unit,
          'total_amount',round(v_qty*v_unit,2),'currency',coalesce(x.currency,'ARS'),'payer_agent',v_payer,'collector_agent',v_collector,
          'customer_payment_method',v_customer_method
        ),v_reason,v_excess_charge_id,v_uid,s.is_test
      );
    end loop;

    update public.remitos set
      addons_review_status = case when v_adjusted then 'adjusted' else 'approved' end,
      accepted_imp_peaje = round(v_toll_total,2),
      accepted_imp_excedente = round(v_excess_total,2),
      accepted_imp_total_extras = round(v_toll_total+v_excess_total+coalesce(imp_otros,0),2),
      addons_reviewed_by = v_uid,
      addons_reviewed_at = now()
    where remito_id = r.remito_id returning * into r;
  end if;

  v_from_status := s.status;
  perform set_config('app.phase3_bridge','1',true);
  if s.status = 'at_origin' and s.trip_id is not null then
    update public.trips set
      fecha_hora_fin = coalesce(fecha_hora_fin,now()),
      received_at = now(),
      sync_status = 'synced',
      km_traveled = coalesce(r.km_reales,km_traveled)
    where trip_id = s.trip_id;
  end if;

  perform set_config('app.lifecycle_transition','finalize',true);
  perform set_config('app.assignment_reason','finalized',true);
  perform set_config('app.remito_atomic_finalize','1',true);
  update public.operator_services set
    document_status = 'approved',
    administrative_review_status = 'approved',
    status = case when status='at_origin' then 'completed' else status end,
    completed_at = case when status='at_origin' then coalesce(completed_at,now()) else completed_at end,
    billing_status = 'pending',
    assigned_driver_id = case when status='at_origin' then null else assigned_driver_id end,
    assigned_truck_id = case when status='at_origin' then null else assigned_truck_id end,
    updated_by = v_uid,
    updated_at = now()
  where service_id = p_service_id returning * into s;

  insert into public.operator_service_events(
    service_id,event_type,from_status,to_status,notes,created_by,details
  ) values (
    p_service_id,'remito_approved_and_service_finalized',v_from_status,s.status,
    case when v_from_status='completed'
      then 'Remito aprobado; servicio histórico habilitado para Facturación'
      else 'Remito aprobado y servicio finalizado' end,
    v_uid,jsonb_build_object(
      'remito_id',r.remito_id,'review_status',r.addons_review_status,
      'reported_toll_total',coalesce(r.imp_peaje,0),'accepted_toll_total',r.accepted_imp_peaje,
      'reported_excess_total',coalesce(r.imp_excedente,0),'accepted_excess_total',r.accepted_imp_excedente,
      'actor_role',v_role
    )
  );

  return jsonb_build_object(
    'service_id',s.service_id,'remito_id',r.remito_id,'status',s.status,
    'document_status',s.document_status,'billing_status',s.billing_status,
    'review_status',r.addons_review_status,'idempotent',false
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_operator_service_document_v6(p_service_id uuid, p_action text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
  v_service public.operator_services%rowtype;
  v_remito public.remitos%rowtype;
  v_preserved_tolls integer := 0;
  v_preserved_excesses integer := 0;
  v_toll_total numeric := 0;
  v_excess_total numeric := 0;
begin
  -- v5 mantiene la validación de rol, el bloqueo, la revisión y el cierre atómico.
  -- Con corrección administrativa, las decisiones salen de lo guardado; de la pantalla solo la revisión.
  v_result := public.resolve_operator_service_document_v5(p_service_id,p_action,
    coalesce(
      app_private.operator_service_review_payload_from_admin_v1(p_service_id)
        || jsonb_build_object('administrative_revision',p_payload->'administrative_revision'),
      p_payload));

  select * into v_service
  from public.operator_services
  where service_id=p_service_id
  for update;
  select * into v_remito
  from public.remitos
  where remito_id=v_service.remito_id
  for update;

  -- Una línea informada reemplaza solamente a la planificada del mismo concepto
  -- y responsable. Las demás pasan al conjunto actual sin borrar el original.
  insert into public.operator_service_tolls(
    service_id,toll_id,toll_rate_id,toll_code_snapshot,toll_name_snapshot,
    road_snapshot,direction_snapshot,vehicle_category,payment_method,quantity,
    unit_amount,currency,source,crossed_at,notes,created_by,updated_by,is_test,
    payer_agent,customer_payment_method,provider_unit_amount,customer_unit_amount,
    remito_toll_report_id
  )
  select
    planned.service_id,planned.toll_id,planned.toll_rate_id,planned.toll_code_snapshot,
    planned.toll_name_snapshot,planned.road_snapshot,planned.direction_snapshot,
    planned.vehicle_category,planned.payment_method,planned.quantity,planned.unit_amount,
    planned.currency,'actual',planned.crossed_at,
    concat_ws(E'\n',nullif(planned.notes,''),'Conservado desde la planificación al conciliar el remito'),
    v_uid,v_uid,planned.is_test,planned.payer_agent,planned.customer_payment_method,
    planned.provider_unit_amount,planned.customer_unit_amount,null
  from public.operator_service_tolls planned
  where planned.service_id=p_service_id
    and planned.source in ('planned','manual')
    and v_service.administrative_commercial is null
    and not exists (
      select 1
      from public.operator_service_tolls actual
      where actual.service_id=planned.service_id
        and actual.source='actual'
        and coalesce(actual.payer_agent,'provider')=coalesce(planned.payer_agent,'provider')
        and (
          (actual.toll_id is not null and actual.toll_id=planned.toll_id)
          or (
            actual.toll_id is null and planned.toll_id is null
            and lower(btrim(actual.toll_name_snapshot))=lower(btrim(planned.toll_name_snapshot))
          )
        )
    );
  get diagnostics v_preserved_tolls = row_count;

  insert into public.operator_service_excess_charges(
    service_id,concept_id,concept_name_snapshot,quantity,unit_amount,currency,
    payer_agent,collector_agent,customer_payment_method,created_by,updated_by,
    is_test,source,remito_excess_report_id
  )
  select
    planned.service_id,planned.concept_id,planned.concept_name_snapshot,planned.quantity,
    planned.unit_amount,planned.currency,planned.payer_agent,planned.collector_agent,
    planned.customer_payment_method,v_uid,v_uid,planned.is_test,'actual',null
  from public.operator_service_excess_charges planned
  where planned.service_id=p_service_id
    and planned.source in ('planned','manual')
    and v_service.administrative_commercial is null
    and not exists (
      select 1
      from public.operator_service_excess_charges actual
      where actual.service_id=planned.service_id
        and actual.source='actual'
        and actual.concept_id=planned.concept_id
        and coalesce(actual.payer_agent,'customer')=coalesce(planned.payer_agent,'customer')
        and coalesce(actual.collector_agent,'company')=coalesce(planned.collector_agent,'company')
    );
  get diagnostics v_preserved_excesses = row_count;

  select coalesce(sum(total_amount),0) into v_toll_total
  from public.operator_service_tolls
  where service_id=p_service_id and source='actual';
  select coalesce(sum(total_amount),0) into v_excess_total
  from public.operator_service_excess_charges
  where service_id=p_service_id and source='actual';

  update public.remitos set
    accepted_imp_peaje=round(v_toll_total,2),
    accepted_imp_excedente=round(v_excess_total,2),
    accepted_imp_total_extras=round(v_toll_total+v_excess_total+coalesce(imp_otros,0),2)
  where remito_id=v_remito.remito_id;

  if v_preserved_tolls>0 or v_preserved_excesses>0 then
    insert into public.operator_service_events(
      service_id,event_type,from_status,to_status,notes,created_by,details
    ) values (
      p_service_id,'remito_addons_reconciled',v_service.status,v_service.status,
      'Adicionales planificados no reemplazados conservados para Facturación',v_uid,
      jsonb_build_object(
        'remito_id',v_remito.remito_id,
        'preserved_planned_tolls',v_preserved_tolls,
        'preserved_planned_excesses',v_preserved_excesses,
        'accepted_toll_total',round(v_toll_total,2),
        'accepted_excess_total',round(v_excess_total,2)
      )
    );
  end if;

  return v_result||jsonb_build_object(
    'reconciled',true,
    'preserved_planned_tolls',v_preserved_tolls,
    'preserved_planned_excesses',v_preserved_excesses,
    'accepted_toll_total',round(v_toll_total,2),
    'accepted_excess_total',round(v_excess_total,2)
  );
end;
$function$
;

create or replace function public.set_service_finish_time_v1(p_service_id uuid, p_finished_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'app_private', 'pg_temp'
as $function$
declare
  v_role text := app_private.current_auxilios_role();
  v_uid uuid := auth.uid();
  s public.operator_services%rowtype;
begin
  if v_uid is null or v_role not in ('operador', 'administracion') then
    raise exception 'Solo Operaciones o Administración puede cambiar la hora de fin';
  end if;
  if p_finished_at is null then raise exception 'Indicá la hora de fin'; end if;
  select * into s from public.operator_services where service_id = p_service_id for update;
  if not found then raise exception 'Servicio inexistente'; end if;
  if s.status <> 'completed' or s.completed_at is null then
    raise exception 'La hora de fin se carga al finalizar el servicio';
  end if;
  if s.completed_at < now() - interval '15 minutes' then
    raise exception 'La hora de fin sólo se puede cambiar al finalizar el servicio';
  end if;
  if p_finished_at > now() + interval '2 minutes' then
    raise exception 'La hora de fin no puede ser futura';
  end if;
  if s.arrived_at is not null and p_finished_at < s.arrived_at then
    raise exception 'La hora de fin no puede ser anterior al arribo';
  end if;
  update public.operator_services set completed_at = p_finished_at, updated_by = v_uid where service_id = p_service_id returning * into s;
  insert into public.operator_service_events(service_id, event_type, notes, created_by, details)
  values (p_service_id, 'finish_time_set', 'Hora de fin indicada al finalizar', v_uid, jsonb_build_object('completed_at', s.completed_at));
  return jsonb_build_object('service_id', s.service_id, 'completed_at', s.completed_at);
end;
$function$;

CREATE OR REPLACE FUNCTION app_private.sync_operator_service_driver_remito_visibility_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app_private', 'pg_temp'
AS $function$
begin
  if new.operator_service_id is null
     or coalesce(new.document_source,'') <> 'auxilios_driver'
     or coalesce(new.status,'pendiente') = 'anulado' then
    return new;
  end if;

  update public.operator_services s
  set remito_id = new.remito_id,
      document_status = case
        when coalesce(s.document_status,'') in ('approved','exception_approved') then s.document_status
        when new.status = 'firmado' and new.firma_imagen_url is not null then 'submitted'
        when coalesce(s.document_status,'not_started') in ('not_started','draft') then 'draft'
        else s.document_status
      end,
      administrative_review_status = case
        when coalesce(s.document_status,'') in ('approved','exception_approved') then s.administrative_review_status
        when new.status = 'firmado' and new.firma_imagen_url is not null then 'pending'
        else s.administrative_review_status
      end,
      customer_name = coalesce(nullif(btrim(new.razon_social),''), s.customer_name),
      customer_phone = coalesce(nullif(btrim(new.telefono),''), s.customer_phone),
      customer_email = coalesce(nullif(btrim(new.email_cliente),''), s.customer_email),
      vehicle_plate = coalesce(nullif(btrim(new.patente),''), s.vehicle_plate),
      vehicle_make_model = coalesce(nullif(btrim(new.marca_modelo),''), s.vehicle_make_model),
      origin = coalesce(nullif(btrim(new.origen),''), s.origin),
      destination = coalesce(nullif(btrim(new.destino),''), s.destination),
      customer_document = coalesce(nullif(btrim(new.cuit),''), s.customer_document),
      updated_at = now(),
      updated_by = coalesce(new.driver_id, s.updated_by)
  where s.service_id = new.operator_service_id;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION app_private.sync_signed_remito_arrival_v2()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'app_private', 'pg_temp'
AS $function$
declare v_service_id uuid;
begin
  if new.firma_imagen_url is null or new.firmado_at is null then return new; end if;
  select service_id into v_service_id from public.operator_services where remito_id=new.remito_id and status in ('assigned','at_origin') limit 1;
  if v_service_id is not null then perform app_private.mark_operator_service_arrived_signature_v2(v_service_id,new.remito_id); end if;
  return new;
end;
$function$;
