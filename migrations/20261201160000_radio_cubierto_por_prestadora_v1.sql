-- Radio cubierto por prestadora (01/12/2026).
-- Cada prestadora elige cómo se usa el radio cubierto cuando el recorrido lo supera:
--   'threshold' (umbral, lo de siempre desde el 12/11): se cobran la movida y TODOS los km.
--   'deduct'    (descuento, regla de IKE): se descuentan los km del radio (50 km con radio 10 → 40 km),
--               primero del asfalto y después del ripio.
-- Dentro del radio, en los dos modos, se cobra sólo la movida.
-- La cotización guarda covered_radius_mode y covered_radius_consumption_order
-- ('threshold_all_km' o 'asphalt_then_gravel', el valor que ya entiende el Excel de Facturación).
-- Las facturas emitidas no cambian (importes congelados).

alter table public.company_billing_settings
  add column if not exists covered_radius_mode text not null default 'threshold';

do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'company_billing_settings_covered_radius_mode_check') then
    alter table public.company_billing_settings
      add constraint company_billing_settings_covered_radius_mode_check
      check (covered_radius_mode in ('threshold', 'deduct'));
  end if;
end
$c$;

comment on column public.company_billing_settings.covered_radius_mode is
  'Cómo se usa el radio cubierto al superarlo: threshold = se cobran todos los km; deduct = se descuentan los km del radio (asfalto primero, después ripio).';

-- Motor de tarifas (v4 y v5): el bloque del radio depende del modo de la prestadora.
do $patch$
declare
  fn text;
  d text;
  old_block text := '-- Radio = umbral: dentro del radio sólo movida; fuera, todos los km (asfalto y ripio completos).
    v_billable_distance:=case when v_distance<=coalesce(v_radius,0) then 0 else v_distance end;
    v_distance_applies:=v_billable_distance>0;
    v_billable_asphalt:=case when v_distance<=coalesce(v_radius,0) then 0 else coalesce(p_asphalt_km,0) end;
    v_billable_gravel:=case when v_distance<=coalesce(v_radius,0) then 0 else coalesce(p_gravel_km,0) end;';
  new_block text := '-- Radio por prestadora: dentro del radio sólo movida. Fuera: umbral (todos los km) o descuento
    -- (se restan los km del radio, primero del asfalto y después del ripio).
    IF v_distance<=coalesce(v_radius,0) THEN
      v_billable_asphalt:=0;
      v_billable_gravel:=0;
    ELSIF coalesce(v_setting.covered_radius_mode,''threshold'')=''deduct'' THEN
      v_billable_asphalt:=greatest(coalesce(p_asphalt_km,0)-coalesce(v_radius,0),0);
      v_billable_gravel:=greatest(
        coalesce(p_gravel_km,0)-greatest(coalesce(v_radius,0)-coalesce(p_asphalt_km,0),0),
        0
      );
    ELSE
      v_billable_asphalt:=coalesce(p_asphalt_km,0);
      v_billable_gravel:=coalesce(p_gravel_km,0);
    END IF;
    v_billable_distance:=v_billable_asphalt+v_billable_gravel;
    v_distance_applies:=v_billable_distance>0;';
  old_tag text := '''covered_radius_consumption_order'',''threshold_all_km''';
  new_tag text := '''covered_radius_mode'',coalesce(v_setting.covered_radius_mode,''threshold''),''covered_radius_consumption_order'',CASE WHEN coalesce(v_setting.covered_radius_mode,''threshold'')=''deduct'' THEN ''asphalt_then_gravel'' ELSE ''threshold_all_km'' END';
begin
  foreach fn in array array[
    'app_private.calculate_operator_service_quote_v4_full(uuid,uuid,timestamptz,uuid,jsonb,numeric,numeric,numeric,boolean)',
    'app_private.calculate_operator_service_quote_v5_km_full(uuid,uuid,timestamptz,uuid,jsonb,numeric,numeric,numeric,boolean)'
  ] loop
    if to_regprocedure(fn) is null then continue; end if;
    d := replace(pg_get_functiondef(fn::regprocedure), E'\r', '');
    if position('covered_radius_mode' in d) > 0 then continue; end if;  -- ya aplicada
    if (length(d) - length(replace(d, old_block, ''))) / length(old_block) <> 1
       or (length(d) - length(replace(d, old_tag, ''))) / length(old_tag) <> 1 then
      raise exception 'El motor de tarifas cambió (%); revisar antes de aplicar el radio por prestadora', fn;
    end if;
    d := replace(replace(d, old_block, new_block), old_tag, new_tag);
    execute d;
  end loop;
end
$patch$;

-- Guardar: Parámetros de facturación manda covered_radius_mode. Si no viene (versión vieja de la app), se conserva.
create or replace function public.save_company_billing_configuration_km_v1(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare d jsonb; id uuid:=nullif(p_payload->>'billing_setting_id','')::uuid; company uuid:=(p_payload->>'company_id')::uuid;
 mode text:=coalesce(p_payload->>'km_rounding_mode','decimal'); scope text:=coalesce(p_payload->>'km_rounding_scope','per_terrain');
 radius_mode text:=nullif(p_payload->>'covered_radius_mode','');
begin
 if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'')<>'administracion' then raise exception 'Solo Administración puede modificar las reglas de facturación'; end if;
 if mode not in ('decimal','nearest_integer') or scope<>'per_terrain' then raise exception 'Regla de redondeo inválida'; end if;
 if radius_mode is not null and radius_mode not in ('threshold','deduct') then raise exception 'Regla de radio cubierto inválida'; end if;
 d:=public.save_company_billing_configuration(p_payload);
 if id is null then
  select billing_setting_id into strict id from public.company_billing_settings
   where company_id=company and created_at=now() and valid_from=(p_payload->>'valid_from')::date;
 end if;
 update public.company_billing_settings set km_rounding_mode=mode,
   covered_radius_mode=coalesce(radius_mode,covered_radius_mode),updated_at=now(),updated_by=auth.uid()
 where billing_setting_id=id and company_id=company;
 if not found then raise exception 'No se pudo guardar la regla de kilómetros'; end if;
 return public.get_company_billing_configuration_km_v1(company,now());
end $function$;

create or replace function public.get_company_billing_configuration_km_v1(p_company_id uuid, p_scheduled_for timestamp with time zone default now())
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare d jsonb; s public.company_billing_settings%rowtype;
begin
 if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','operador','supervision','facturacion') then raise exception 'Sin permiso para consultar reglas de facturación'; end if;
 d:=public.get_company_billing_configuration(p_company_id,p_scheduled_for);
 select * into s from public.company_billing_settings where billing_setting_id=nullif(d#>>'{setting,billing_setting_id}','')::uuid;
 if found then d:=jsonb_set(d,'{setting}',d->'setting'||jsonb_build_object('km_rounding_mode',s.km_rounding_mode,'km_rounding_scope','per_terrain','covered_radius_mode',s.covered_radius_mode)); end if;
 return d;
end $function$;
