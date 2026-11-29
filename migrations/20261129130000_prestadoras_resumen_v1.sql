-- Prestadoras · resumen para la vista de la lista (v1). Solo lectura.
--
-- Una fila por prestadora (sin la cuenta interna «Particulares») con lo que hace falta para
-- leer la lista de un vistazo:
--   month_services      servicios del mes en curso (hora AR), sin anulados
--   prev_services       servicios del mes anterior hasta el mismo día y hora (para comparar)
--   active_now          servicios en curso ahora
--   last_service_at     último servicio cargado (por fecha programada)
--   month_amount        importe estimado del mes: finalizados + activados facturables
--   unbilled_services   finalizados o activados facturables todavía sin facturar (cualquier mes)
--   unbilled_amount     importe estimado de esos servicios
--   daily               servicios por día de los últimos 30 días (para la mini curva)
--   has_billing         tiene parámetros de facturación activos
--   bases               bases habilitadas
--   enabled_services    servicios habilitados
--
-- Importes: company_estimated_total del servicio (el mismo que ve Operaciones al cargarlo).
-- No reemplaza a Facturación: es una referencia para la lista.

create or replace function public.list_companies_overview_v1()
returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare
  tz constant text := 'America/Argentina/Buenos_Aires';
  v_now timestamptz := now();
  v_local timestamp := now() at time zone tz;
  v_month timestamptz := date_trunc('month', v_local) at time zone tz;
  v_prev timestamptz := (date_trunc('month', v_local) - interval '1 month') at time zone tz;
  v_prev_cut timestamptz := least(v_now - interval '1 month', v_month);
  v_day0 date := (v_local)::date - 29;
  result jsonb;
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(), '') not in ('administracion', 'facturacion', 'supervision') then
    raise exception 'Sin permiso para ver el resumen de prestadoras' using errcode = '42501';
  end if;

  with svc as materialized (
    select s.company_id, s.status, s.scheduled_for, s.billing_status, s.company_estimated_total,
           (s.status = 'completed' or (s.driver_activated and s.activation_billing = 'facturable')) billable
    from public.operator_services s
    where not coalesce(s.is_test, false)
  ),
  agg as (
    select s.company_id,
      count(*) filter (where s.scheduled_for >= v_month and s.status <> 'cancelled') month_services,
      count(*) filter (where s.scheduled_for >= v_prev and s.scheduled_for < v_prev_cut and s.status <> 'cancelled') prev_services,
      count(*) filter (where s.status in ('pending', 'assigned', 'en_route', 'at_origin', 'loaded', 'at_destination')) active_now,
      max(s.scheduled_for) last_service_at,
      coalesce(round(sum(s.company_estimated_total) filter (where s.scheduled_for >= v_month and s.billable)), 0) month_amount,
      count(*) filter (where s.billable and s.billing_status in ('pending', 'reviewed')) unbilled_services,
      coalesce(round(sum(s.company_estimated_total) filter (where s.billable and s.billing_status in ('pending', 'reviewed'))), 0) unbilled_amount
    from svc s group by s.company_id
  ),
  daily as (
    select c.company_id, jsonb_agg(coalesce(d.n, 0) order by g.d) series
    from public.companies c
    cross join generate_series(v_day0, v_day0 + 29, interval '1 day') g(d)
    left join (
      select s.company_id, (s.scheduled_for at time zone tz)::date as svc_day, count(*) n
      from svc s
      where s.status <> 'cancelled' and s.scheduled_for >= (v_day0::timestamp at time zone tz)
      group by 1, 2
    ) d on d.company_id = c.company_id and d.svc_day = g.d::date
    group by c.company_id
  ),
  cfg as (
    select c.company_id,
      exists (select 1 from public.company_billing_settings b where b.company_id = c.company_id and b.is_active) has_billing,
      (select count(distinct l.base_id) from public.company_billing_settings b
         join public.company_billing_base_links l on l.billing_setting_id = b.billing_setting_id and l.is_active
         join public.billing_bases bb on bb.base_id = l.base_id and bb.is_active
        where b.company_id = c.company_id and b.is_active) bases,
      (select count(*) from public.company_service_settings ss where ss.company_id = c.company_id and ss.is_enabled) enabled_services
    from public.companies c
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'company_id', c.company_id,
      'month_services', coalesce(a.month_services, 0),
      'prev_services', coalesce(a.prev_services, 0),
      'active_now', coalesce(a.active_now, 0),
      'last_service_at', a.last_service_at,
      'month_amount', coalesce(a.month_amount, 0),
      'unbilled_services', coalesce(a.unbilled_services, 0),
      'unbilled_amount', coalesce(a.unbilled_amount, 0),
      'daily', d.series,
      'has_billing', f.has_billing,
      'bases', f.bases,
      'enabled_services', f.enabled_services
    )), '[]'::jsonb)
  into result
  from public.companies c
  left join agg a on a.company_id = c.company_id
  left join daily d on d.company_id = c.company_id
  left join cfg f on f.company_id = c.company_id
  where coalesce(c.client_kind, '') <> 'particular';

  return jsonb_build_object('generated_at', v_now, 'month_start', v_month, 'companies', result);
end $f$;

revoke all on function public.list_companies_overview_v1() from public, anon;
grant execute on function public.list_companies_overview_v1() to authenticated;
