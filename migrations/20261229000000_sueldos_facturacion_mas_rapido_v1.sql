-- Sueldos y Facturación más rápidos, con los mismos importes.
-- Sueldos: para calcular un chofer se recorrían todos los servicios de todos los choferes, varias veces. Ahora sólo los suyos.
-- Facturación: cada servicio se cotizaba dos veces aunque no tuviera peajes, y la lista se copiaba entera por cada fila.
-- No modifica datos. Compara antes y después de reemplazar: si algo da distinto, se cancela entera.

create or replace function app_private.completed_driver_services_v3(p_drivers uuid[], p_services uuid[])
returns table(service_id uuid, driver_id uuid, completed_at timestamptz, remito_id integer)
language sql stable security definer set search_path to '' as $function$
  -- Misma regla que completed_driver_services_v2, acotada a los choferes o servicios pedidos (null = todos).
  with own as (
    select s.service_id,
      coalesce(r.driver_id, case when s.driver_activated then s.activation_driver_id end, s.assigned_driver_id, a.driver_id) as driver_id,
      s.completed_at, r.remito_id
    from public.operator_services s
    left join lateral (
      select x.driver_id,x.remito_id from public.remitos x
      where (x.operator_service_id=s.service_id or x.remito_id=s.remito_id) and x.status='firmado'
      order by x.firmado_at desc nulls last,x.remito_id desc limit 1
    ) r on true
    left join lateral (
      select x.driver_id from public.operator_service_assignments x
      where x.service_id=s.service_id and x.driver_id is not null and x.assigned_at<=s.completed_at
      order by x.assigned_at desc,x.assignment_sequence desc nulls last,x.assignment_id desc limit 1
    ) a on true
    where s.status='completed' and s.logistics_type='own' and s.completed_at is not null
      and not (coalesce(s.driver_activated,false) and coalesce(s.activation_kind,'')='movement')
      and (p_services is null or s.service_id=any(p_services))
      -- Candidatos: cualquier servicio con el que el chofer tenga relación. El chofer definitivo se filtra al final.
      and (p_drivers is null or s.assigned_driver_id=any(p_drivers) or s.activation_driver_id=any(p_drivers)
        or s.service_id in (
          select x.operator_service_id from public.remitos x where x.driver_id=any(p_drivers) and x.operator_service_id is not null
          union all select x.service_id from public.operator_service_assignments x where x.driver_id=any(p_drivers)
          union all select x.service_id from public.operator_service_relays x where x.from_driver_id=any(p_drivers) or x.to_driver_id=any(p_drivers))
        or s.remito_id in (select x.remito_id from public.remitos x where x.driver_id=any(p_drivers)))
  ), todos as (
    select o.service_id, o.driver_id, o.completed_at, o.remito_id from own o
    union all
    select distinct o.service_id, p.driver_id, o.completed_at, o.remito_id
    from own o join public.operator_service_relays rl on rl.service_id=o.service_id
    cross join lateral (values (rl.from_driver_id),(rl.to_driver_id)) p(driver_id)
    where rl.handed_over_at is not null and p.driver_id is not null and p.driver_id is distinct from o.driver_id
  )
  select t.service_id, t.driver_id, t.completed_at, t.remito_id from todos t where p_drivers is null or t.driver_id=any(p_drivers)
$function$;
revoke all on function app_private.completed_driver_services_v3(uuid[],uuid[]) from public, anon, authenticated;

-- Las funciones de producción se toman como están hoy y se les cambia sólo la llamada: así no se pisa ningún otro arreglo.
do $migracion$
declare
  v_lenta constant text:='app_private.payroll_service_days_v1()';
  v_def text; v_nueva text; c record; v_choferes uuid[]; v_chofer uuid; v_desde date; v_hasta date; v_periodo int;
  v_antes text[]:='{}'; v_cotiz text; v_cotiz_nueva text; i int:=0;
begin
  v_desde:=date_trunc('month',now() at time zone 'America/Argentina/Buenos_Aires')::date; v_hasta:=(v_desde+interval '1 month')::date;
  v_periodo:=to_char(v_desde,'YYYYMM')::int;
  select coalesce(array_agg(z.driver_id),'{}') into v_choferes from (select driver_id from public.daily_logs where driver_id is not null and log_date>=v_desde group by 1 order by count(*) desc,1 limit 5) z;
  foreach v_chofer in array v_choferes loop
    v_antes:=v_antes||md5(app_private.monthly_cash_source_v2(v_chofer,v_periodo)::text||app_private.payroll_matrix_sources_v3(v_chofer,v_desde,v_hasta)::text
      ||app_private.driver_payroll_service_count_v2(v_chofer,v_desde,v_hasta)::text||app_private.completed_journey_services_v1(null,v_chofer,v_periodo)::text);
  end loop;
  perform set_config('app.km_rounding_preview','1',true);
  select md5(string_agg(app_private.calculate_operator_service_billing_quote_v2(s.service_id)::text,'' order by s.service_id)) into v_cotiz
    from (select service_id from public.operator_services where status='completed' and billing_status in ('pending','reviewed') order by scheduled_for desc limit 1500) s;

  -- 1. Día de cada servicio, acotado.
  v_def:=pg_get_functiondef('app_private.payroll_service_days_v1()'::regprocedure);
  if position('app_private.completed_driver_services_v2()' in v_def)=0 then raise exception 'payroll_service_days_v1 cambió'; end if;
  v_def:=replace(v_def,'FUNCTION app_private.payroll_service_days_v1()','FUNCTION app_private.payroll_service_days_v2(p_drivers uuid[], p_services uuid[])');
  execute replace(v_def,'app_private.completed_driver_services_v2()','app_private.completed_driver_services_v3(p_drivers,p_services)');
  revoke all on function app_private.payroll_service_days_v2(uuid[],uuid[]) from public, anon, authenticated;

  -- 2. Quienes la usan piden sólo lo suyo.
  for c in select * from (values
      ('app_private.driver_payroll_service_entries_v1',1),('app_private.monthly_cash_source_v2',1),('app_private.payroll_sales_v3',1),
      ('app_private.payroll_matrix_sources_v2',3),('app_private.completed_journey_services_v1',1),
      ('app_private.payroll_desglose_core_v1',1),('public.service_journey_match_v1',1)) x(nombre,veces) loop
    v_def:=pg_get_functiondef(c.nombre::regproc);
    if (length(v_def)-length(replace(v_def,v_lenta,'')))/length(v_lenta)<>c.veces then raise exception '% cambió: revisar antes de aplicar',c.nombre; end if;
    v_nueva:=v_def;
    if c.nombre='app_private.payroll_matrix_sources_v2' then
      v_nueva:=replace(v_nueva,'into capture from '||v_lenta,'into capture from app_private.payroll_service_days_v2(null,array(select x.service_id from public.operator_services x where x.referred_by_driver_id=p_driver))');
      if v_nueva=v_def then raise exception 'captación cambió'; end if;
    end if;
    v_nueva:=replace(v_nueva,v_lenta,case c.nombre
      when 'app_private.completed_journey_services_v1' then 'app_private.payroll_service_days_v2(case when p_driver is not null then array[p_driver] else array(select distinct x.driver_id from public.daily_logs x where x.log_id=any(p_log_ids)) end,null)'
      when 'app_private.payroll_desglose_core_v1' then 'app_private.payroll_service_days_v2(array[l.driver_id],null)'
      when 'public.service_journey_match_v1' then 'app_private.payroll_service_days_v2(null,array[p_service_id])'
      else 'app_private.payroll_service_days_v2(array[p_driver],null)' end);
    execute v_nueva;
  end loop;

  -- 3. Facturación: sin peajes, las dos cotizaciones son la misma.
  v_def:=replace(pg_get_functiondef('app_private.calculate_operator_service_billing_quote_v2'::regproc),chr(13),'');
  v_nueva:=replace(v_def,'  v_quote_with_legacy_toll:=app_private.calculate_operator_service_quote_v4_full(',
    '  if v_toll_input=0 then v_quote_with_legacy_toll:=v_service_quote; else'||chr(10)||'  v_quote_with_legacy_toll:=app_private.calculate_operator_service_quote_v4_full(');
  if v_nueva=v_def then raise exception 'cotización cambió'; end if; v_def:=v_nueva;
  v_nueva:=replace(v_def,'v_toll_input,s.is_holiday'||chr(10)||'  );','v_toll_input,s.is_holiday'||chr(10)||'  ); end if;');
  if v_nueva=v_def then raise exception 'cotización cambió'; end if;
  execute v_nueva;

  -- 4. Facturación: juntar las filas en una lista y convertirla una sola vez al final.
  v_def:=replace(pg_get_functiondef('public.list_operator_billing_services_v3'::regproc),chr(13),'');
  v_nueva:=replace(v_def,'v_rows jsonb:=''[]''::jsonb;','v_rows jsonb[]:=''{}'';'); if v_nueva=v_def then raise exception 'listado cambió'; end if; v_def:=v_nueva;
  v_nueva:=replace(v_def,'v_rows:=v_rows||jsonb_build_array(jsonb_build_object(','v_rows:=array_append(v_rows,jsonb_build_object('); if v_nueva=v_def then raise exception 'listado cambió'; end if; v_def:=v_nueva;
  v_nueva:=replace(v_def,'jsonb_build_object(''rows'',v_rows,','jsonb_build_object(''rows'',to_jsonb(v_rows),'); if v_nueva=v_def then raise exception 'listado cambió'; end if;
  execute v_nueva;

  -- Comparación: mismos importes que antes o no se aplica nada.
  foreach v_chofer in array v_choferes loop
    i:=i+1;
    if v_antes[i] is distinct from md5(app_private.monthly_cash_source_v2(v_chofer,v_periodo)::text||app_private.payroll_matrix_sources_v3(v_chofer,v_desde,v_hasta)::text
      ||app_private.driver_payroll_service_count_v2(v_chofer,v_desde,v_hasta)::text||app_private.completed_journey_services_v1(null,v_chofer,v_periodo)::text) then
      raise exception 'Sueldos da distinto: no se aplicó ningún cambio'; end if;
  end loop;
  select md5(string_agg(app_private.calculate_operator_service_billing_quote_v2(s.service_id)::text,'' order by s.service_id)) into v_cotiz_nueva
    from (select service_id from public.operator_services where status='completed' and billing_status in ('pending','reviewed') order by scheduled_for desc limit 1500) s;
  if v_cotiz is distinct from v_cotiz_nueva then raise exception 'Facturación da distinto: no se aplicó ningún cambio'; end if;
  perform set_config('app.km_rounding_preview','',true);
end $migracion$;

-- El resumen del chofer calculaba las ventas dos veces y descartaba la primera.
create or replace function public.get_driver_payroll_estimate_v3(p_period integer, p_driver uuid default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare d jsonb; v_driver uuid:=coalesce(p_driver,auth.uid()); v_from date; v_until date;
begin
  d:=public.get_driver_payroll_estimate_v1(p_period,p_driver); -- controla permisos, titular y período
  v_from:=make_date(p_period/100,p_period%100,1); v_until:=(v_from+interval '1 month')::date;
  return d||jsonb_build_object('servicios',app_private.driver_payroll_service_count_v2(v_driver,v_from,v_until),
    'descuento_rendicion',(app_private.monthly_cash_source_v2(v_driver,p_period)->>'discount')::numeric,
    'sources',app_private.payroll_matrix_sources_v3(v_driver,v_from,v_until));
end $function$;
