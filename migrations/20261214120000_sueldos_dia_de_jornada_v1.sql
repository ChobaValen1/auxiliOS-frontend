-- Sueldos: cada servicio cuenta para el DÍA EN QUE EMPEZÓ LA JORNADA del chofer,
-- no para la fecha/hora en que se finalizó.
-- Ej.: jornada iniciada el 3, servicio a la 1 AM del 4 con la jornada abierta -> cuenta el 3.
-- Antes: el conteo, el desglose por día (pantalla, Excel, PDF), las comisiones y el efectivo
-- de servicios sin remito usaban la fecha de finalización (completed_at). Muchas veces el
-- operador finaliza a la mañana siguiente, así que el servicio caía en otro día (o mes).
--
-- Cómo se busca la jornada del servicio (en orden):
--   1. el remito del chofer (no anulado) -> su jornada;
--   2. el viaje vinculado al servicio -> su jornada;
--   3. la jornada del chofer abierta a la hora de llegada (o de finalización si no hay llegada);
--   4. la única jornada del chofer de ese día calendario.
-- Sin jornada: la fecha de finalización (como hasta ahora).
--
-- Transición: los meses hasta noviembre 2026 ya están aprobados. Un servicio de una jornada
-- anterior al 01/12/2026 que se finalizó en diciembre o después sigue contando en el mes en
-- que se finalizó, para no sacarlo de diciembre y meterlo en un recibo ya aprobado.
-- Solo cambian funciones (misma firma); no se tocan tablas ni datos.

create or replace function app_private.payroll_day_v1(p_journey_day date, p_completed_day date)
returns date language sql immutable set search_path to '' as $$
  select case when p_journey_day < date '2026-12-01' and p_completed_day >= date '2026-12-01'
              then p_completed_day else coalesce(p_journey_day,p_completed_day) end;
$$;

create or replace function app_private.payroll_service_days_v1()
returns table(service_id uuid, driver_id uuid, completed_at timestamptz, remito_id integer,
              log_id integer, journey_match text, journey_day date, payroll_day date)
language sql stable security definer set search_path to '' as $$
  with c as (
    select c.service_id, c.driver_id, c.completed_at, c.remito_id, s.trip_id,
           coalesce(s.arrived_at,c.completed_at) as worked_at
    from app_private.completed_driver_services_v2() c join public.operator_services s using(service_id)
  ), m as (
    select c.*, coalesce(rm.log_id,t.log_id,w.log_id,f.log_id) as log_id,
      case when rm.log_id is not null then 'remito' when t.log_id is not null then 'trip'
           when w.log_id is not null then 'time' when f.log_id is not null then 'date' else 'none' end as journey_match
    from c
    left join lateral (
      select r.log_id from public.remitos r join public.daily_logs d on d.log_id=r.log_id and d.driver_id=c.driver_id and d.voided_at is null
      where (r.operator_service_id=c.service_id or r.remito_id=c.remito_id) and r.status<>'anulado' and r.driver_id=c.driver_id
      order by (r.status='firmado') desc, r.firmado_at desc nulls last, r.remito_id desc limit 1
    ) rm on true
    left join lateral (
      select x.log_id from public.trips x join public.daily_logs j on j.log_id=x.log_id and j.driver_id=c.driver_id and j.voided_at is null
      where rm.log_id is null and x.driver_id=c.driver_id and (x.trip_id=c.trip_id or exists(
        select 1 from public.operator_service_assignments a where a.service_id=c.service_id and a.trip_id=x.trip_id and a.driver_id=c.driver_id))
      order by (x.trip_id=c.trip_id) desc nulls last, x.fecha_hora_inicio desc nulls last, x.trip_id desc limit 1
    ) t on true
    left join lateral (
      select d.log_id from public.daily_logs d
      where rm.log_id is null and t.log_id is null and d.driver_id=c.driver_id and d.voided_at is null
        and least(d.created_at_device,((d.log_date+coalesce(d.hora_inicio,time '00:00'))::timestamp at time zone 'America/Argentina/Buenos_Aires'))<=c.worked_at
        and (d.closed_at is null or d.closed_at>=c.worked_at)
      order by d.log_date desc, d.created_at_device desc, d.log_id desc limit 1
    ) w on true
    left join lateral (
      select min(d.log_id) as log_id from public.daily_logs d
      where rm.log_id is null and t.log_id is null and w.log_id is null and d.driver_id=c.driver_id and d.voided_at is null
        and d.log_date=(c.worked_at at time zone 'America/Argentina/Buenos_Aires')::date
      having count(*)=1
    ) f on true
  )
  select m.service_id, m.driver_id, m.completed_at, m.remito_id, m.log_id, m.journey_match,
         coalesce(d.log_date,(m.completed_at at time zone 'America/Argentina/Buenos_Aires')::date),
         app_private.payroll_day_v1(coalesce(d.log_date,(m.completed_at at time zone 'America/Argentina/Buenos_Aires')::date),
                                    (m.completed_at at time zone 'America/Argentina/Buenos_Aires')::date)
  from m left join public.daily_logs d on d.log_id=m.log_id;
$$;
revoke all on function app_private.payroll_service_days_v1() from public, anon, authenticated;
revoke all on function app_private.payroll_day_v1(date,date) from public, anon, authenticated;

-- Conteo de servicios del sueldo (recibo, estimado del chofer, días con servicio).
create or replace function app_private.driver_payroll_service_entries_v1(p_driver uuid, p_from date, p_until date)
 returns table(entry_key text, service_day date, service_id uuid, remito_id integer)
 language sql stable security definer set search_path to '' as $function$
  with entries as (
    select 's:'||c.service_id as key, c.payroll_day as day, c.completed_at as at, c.service_id, c.remito_id
      from app_private.payroll_service_days_v1() c
     where c.driver_id=p_driver and c.payroll_day>=p_from and c.payroll_day<p_until
    union all
    -- Remitos firmados sueltos o de servicios todavía abiertos: el día de la jornada del remito.
    select * from (
      select coalesce('s:'||r.operator_service_id,'r:'||r.remito_id) as key,
             app_private.payroll_day_v1(coalesce(j.log_date,(r.created_at_device at time zone 'America/Argentina/Buenos_Aires')::date),
                                        (r.created_at_device at time zone 'America/Argentina/Buenos_Aires')::date) as day,
             r.created_at_device as at, r.operator_service_id, r.remito_id
        from public.remitos r
        left join public.operator_services s on s.service_id=r.operator_service_id
        left join public.daily_logs j on j.log_id=r.log_id and j.driver_id=r.driver_id and j.voided_at is null
       where r.driver_id=p_driver and r.status='firmado'
         and (s.service_id is null or (s.status not in ('completed','cancelled') and s.logistics_type='own'))
         and not exists(select 1 from public.operator_services x where x.remito_id=r.remito_id and x.status in ('completed','cancelled'))
    ) loose where loose.day>=p_from and loose.day<p_until
  )
  select distinct on (key) key, day, service_id, remito_id from entries order by key, at;
$function$;

-- Desglose por día del recibo (pantalla, Excel y PDF): servicios y ventas por día de jornada.
create or replace function app_private.payroll_desglose_core_v1(p_liq uuid)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare l public.payroll_liquidaciones%rowtype; v_from date; v_until date; v_cash jsonb; v_dias jsonb; v_ventas jsonb;
begin
  select * into l from public.payroll_liquidaciones where liquidacion_id=p_liq;
  if not found then return null; end if;
  v_from:=make_date(l.periodo_yyyymm/100,l.periodo_yyyymm%100,1); v_until:=(v_from+interval '1 month')::date;
  v_cash:=coalesce(l.cash_snapshot,app_private.monthly_cash_source_v2(l.driver_id,l.periodo_yyyymm));
  with ve as (
    select d->>'name' regla, d->>'mode' modo, (d->>'value')::numeric valor, r->>'service_id' sid,
           nullif(r->>'amount','')::numeric monto, nullif(r->>'quantity','')::numeric cantidad, coalesce((r->>'total')::numeric,0) comision,
           case split_part(coalesce(r->>'id',''),':',1) when 'sale' then 'venta' when 'tog' then 'marca' when 'capt' then 'captacion'
                else case d->>'source' when 'invoices' then 'facturado' when 'captacion' then 'captacion' else 'venta' end end tipo,
           (select c.name from public.service_concepts c where c.concept_id::text=d->>'concept_id') concepto
    from jsonb_array_elements(coalesce(l.compensation_snapshot->'commission_details','[]'::jsonb)) d,
         jsonb_array_elements(coalesce(d->'record_details','[]'::jsonb)) r
  ), sd as (
    select x.service_id, min(x.payroll_day) dia from app_private.payroll_service_days_v1() x where x.driver_id=l.driver_id group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('fecha',x.dia,'servicio',x.service_number,'codigo',x.service_order_number,'patente',x.vehicle_plate,'regla',x.regla,'tipo',x.tipo,'concepto',coalesce(x.concepto,x.regla),'modo',x.modo,'valor',x.valor,'venta',x.monto,'cantidad',x.cantidad,'comision',x.comision) order by x.dia nulls last,x.service_number,x.regla),'[]')
    into v_ventas
  from (select ve.*, os.service_number, os.service_order_number, os.vehicle_plate,
               coalesce(sd.dia,(os.completed_at at time zone 'America/Argentina/Buenos_Aires')::date) dia
        from ve left join public.operator_services os on os.service_id::text=ve.sid left join sd on sd.service_id=os.service_id) x;
  with j as (
    select d.log_date dia,
           sum(case when d.status='closed' and d.km_inicio is not null and d.km_final is not null and d.km_final>=d.km_inicio then d.km_final-d.km_inicio else 0 end) km,
           string_agg(distinct t.plate,' / ') moviles, bool_or(d.status<>'closed') abierta, count(*) jornadas
    from public.daily_logs d left join public.trucks t on t.truck_id=d.truck_id
    where d.driver_id=l.driver_id and d.log_date>=v_from and d.log_date<v_until group by 1
  ), sv as (
    -- Misma fuente que el conteo del recibo, agrupada por día de jornada.
    select e.service_day dia, count(*) n from app_private.driver_payroll_service_entries_v1(l.driver_id,v_from,v_until) e group by 1
  ), cash as (
    select (x->>'fecha')::date dia, coalesce((x->>'expected')::numeric,0) efectivo from jsonb_array_elements(coalesce(v_cash->'days','[]'::jsonb)) x
  ), vd as (
    select (x->>'fecha')::date dia, coalesce(sum((x->>'venta')::numeric) filter (where x->>'tipo'='venta'),0) ventas, count(*) filter (where x->>'tipo'='venta') n, sum((x->>'comision')::numeric) com from jsonb_array_elements(v_ventas) x group by 1
  ), dias as (
    select dia from j union select dia from sv union select dia from cash where efectivo<>0 union select dia from vd
  )
  select coalesce(jsonb_agg(jsonb_build_object('fecha',d.dia,'moviles',j.moviles,'km',coalesce(j.km,0),'jornadas',coalesce(j.jornadas,0),'abierta',coalesce(j.abierta,false),
           'servicios',coalesce(sv.n,0),'ventas',coalesce(vd.ventas,0),'n_ventas',coalesce(vd.n,0),'comision',coalesce(vd.com,0),'efectivo',coalesce(c.efectivo,0)) order by d.dia nulls last),'[]')
    into v_dias
  from dias d left join j on j.dia=d.dia left join sv on sv.dia=d.dia left join cash c on c.dia=d.dia left join vd on vd.dia is not distinct from d.dia;
  return jsonb_build_object('liquidacion_id',l.liquidacion_id,'driver_id',l.driver_id,'dias',v_dias,'ventas',v_ventas,
    'efectivo_total',coalesce((v_cash->>'expected')::numeric,0),'comision_total',l.commission_total);
end $function$;

-- Ventas que comisionan: el mes del servicio es el de su jornada.
create or replace function app_private.payroll_sales_v3(p_driver uuid, p_from date, p_until date)
 returns jsonb language sql stable security definer set search_path to '' as $function$
with services as (
 select s.*,c.driver_id as beneficiary_driver_id,c.remito_id as signed_remito_id
 from app_private.payroll_service_days_v1() c join public.operator_services s using(service_id)
 where c.driver_id=p_driver and c.payroll_day>=p_from and c.payroll_day<p_until
), lines as (
 select s.service_id,s.beneficiary_driver_id,(e->>'concept_id')::uuid concept_id,
 (e->>'quantity')::numeric quantity,(e->>'total_amount')::numeric amount,
 coalesce(e->>'currency','ARS') currency,'administrative' origin
 from services s cross join lateral jsonb_array_elements(coalesce(s.administrative_commercial->'excess_charges','[]'::jsonb)) e
 where coalesce(e->>'payer_agent','customer')='customer'
 and coalesce(e->>'collector_agent','company')='company'
 and coalesce(s.administrative_commercial#>>'{customer_payment,primary}',e->>'customer_payment_method') in ('cash','transfer','card','mercado_pago','other')
 union all
 select s.service_id,s.beneficiary_driver_id,e.concept_id,e.quantity,e.total_amount,e.currency,'actual'
 from services s join public.operator_service_excess_charges e using(service_id)
 where s.administrative_commercial is null and e.source='actual' and e.payer_agent='customer' and e.collector_agent='company'
 and e.customer_payment_method in ('cash','transfer','card','mercado_pago','other')
 union all
 select s.service_id,s.beneficiary_driver_id,e.concept_id,e.quantity,e.total_amount,e.currency,'driver'
 from services s join public.remito_excess_reports e on e.remito_id=s.signed_remito_id
 where s.administrative_commercial is null and coalesce(s.document_status,'')<>'approved'
 and not exists(select 1 from public.operator_service_excess_charges a where a.service_id=s.service_id and a.source='actual')
 and e.customer_payment_method in ('cash','transfer','card','mercado_pago','other')
 union all
 select s.service_id,s.beneficiary_driver_id,e.concept_id,e.quantity,e.total_amount,e.currency,'operator'
 from services s join public.operator_service_excess_charges e using(service_id)
 where s.administrative_commercial is null and s.signed_remito_id is null and coalesce(s.document_status,'')<>'approved'
 and e.source in ('planned','manual') and e.payer_agent='customer' and e.collector_agent='company'
 and e.customer_payment_method in ('cash','transfer','card','mercado_pago','other')
 and not exists(select 1 from public.operator_service_excess_charges a where a.service_id=s.service_id and a.source='actual')
 union all
 select s.service_id,s.beneficiary_driver_id,i.concept_id,i.quantity,i.subtotal,coalesce(s.currency,'ARS'),'service_item'
 from services s join public.operator_service_items i using(service_id)
 where i.item_role='secondary'
 and not exists(select 1 from public.operator_service_excess_charges e where e.service_id=s.service_id and e.concept_id=i.concept_id)
 and not exists(select 1 from public.remito_excess_reports e where e.remito_id=s.signed_remito_id and e.concept_id=i.concept_id)
 and not exists(select 1 from jsonb_array_elements(coalesce(s.administrative_commercial->'excess_charges','[]'::jsonb)) e where e->>'concept_id'=i.concept_id::text)
), grouped as (
 select service_id,beneficiary_driver_id,concept_id,currency,sum(quantity) quantity,sum(amount) amount,string_agg(distinct origin,',') origin
 from lines where concept_id is not null and quantity>0 and amount>0 group by service_id,beneficiary_driver_id,concept_id,currency
), entries as (
 select jsonb_build_object('id','sale:'||service_id||':'||concept_id||':'||currency,'service_id',service_id,
 'driver_id',beneficiary_driver_id,'concept_id',concept_id,'quantity',quantity,'amount',amount,'currency',currency,'origin',origin) line from grouped
 union all
 select distinct jsonb_build_object('id','tog:'||s.service_id||':'||m.concept_id,'service_id',s.service_id,
 'driver_id',s.beneficiary_driver_id,'concept_id',m.concept_id,'quantity',1,'amount',0,'currency','ARS')
 from services s join public.service_toggle_marks m on m.is_on and ((m.source='operator' and m.service_id=s.service_id) or (m.source='driver' and m.remito_id=s.signed_remito_id))
 join public.service_concepts sc on sc.concept_id=m.concept_id and sc.input_mode='toggle'
) select coalesce(jsonb_agg(line order by line->>'id'),'[]'::jsonb) from entries;
$function$;

-- Particulares, adicionales y captación que comisionan: mes de la jornada.
-- (Las comisiones de prestadoras siguen por fecha de factura, sin cambios.)
create or replace function app_private.payroll_matrix_sources_v2(p_driver uuid, p_from date, p_until date)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare d jsonb; parts jsonb; extras jsonb; capture jsonb;
begin
  d:=app_private.payroll_matrix_sources_core(p_driver,p_from,p_until);
  -- A late remito must not pay a completed particular/captación again next month.
  d:=d||jsonb_build_object('invoices',coalesce((select jsonb_agg(i) from jsonb_array_elements(d->'invoices') i
    where not (i->>'id' like 'part:%' and exists(select 1 from public.operator_services s where s.service_id::text=i->>'service_id' and s.status in ('completed','cancelled')))),'[]'::jsonb),
    'captacion',coalesce((select jsonb_agg(i) from jsonb_array_elements(d->'captacion') i
    where not exists(select 1 from public.operator_services s where s.service_id::text=i->>'service_id' and s.status in ('completed','cancelled'))),'[]'::jsonb));
  select coalesce(jsonb_agg(jsonb_build_object('id','part:'||s.service_id,'service_id',s.service_id,
    'concept_id',s.primary_concept_id,'quantity',1,'amount',s.quoted_total,'currency','ARS','km',null,'client_kind','particular')),'[]'::jsonb)
    into parts from app_private.payroll_service_days_v1() c
    join public.operator_services s using(service_id) join public.companies co on co.company_id=s.company_id
    where c.driver_id=p_driver and co.client_kind='particular' and s.quoted_total is not null
      and c.payroll_day>=p_from and c.payroll_day<p_until
      and not exists(select 1 from jsonb_array_elements(d->'invoices') i where i->>'service_id'=s.service_id::text);
  with services as (
    select s.* from app_private.payroll_service_days_v1() c join public.operator_services s using(service_id)
    where c.driver_id=p_driver and c.payroll_day>=p_from and c.payroll_day<p_until
      and not exists(select 1 from public.remitos r where (r.operator_service_id=s.service_id or r.remito_id=s.remito_id) and r.status='firmado')
  ), entries as (
    select jsonb_build_object('id','op:'||e.excess_charge_id,'service_id',s.service_id,'concept_id',e.concept_id,
      'quantity',e.quantity,'amount',e.total_amount,'currency',e.currency) line
      from services s join public.operator_service_excess_charges e using(service_id)
      where e.source='actual' and e.payer_agent='customer' and e.collector_agent='company'
        and e.customer_payment_method in ('cash','transfer','card','mercado_pago','other')
    union all
    select distinct jsonb_build_object('id','tog:'||s.service_id||':'||m.concept_id,'service_id',s.service_id,
      'concept_id',m.concept_id,'quantity',1,'amount',0,'currency','ARS')
      from services s join public.service_toggle_marks m using(service_id)
      join public.service_concepts sc on sc.concept_id=m.concept_id and sc.input_mode='toggle'
      where m.source='operator' and m.is_on
  ) select coalesce(jsonb_agg(line),'[]'::jsonb) into extras from entries;
  select coalesce(jsonb_agg(jsonb_build_object('id','capt:'||s.service_id,'service_id',s.service_id,
    'concept_id',null,'quantity',1,'amount',coalesce((select sum(p.amount) from public.service_payments p where p.service_id=s.service_id and p.voided_at is null),0),'currency','ARS')),'[]'::jsonb)
    into capture from app_private.payroll_service_days_v1() c join public.operator_services s using(service_id)
    where s.referred_by_driver_id=p_driver and c.payroll_day>=p_from and c.payroll_day<p_until
      and not exists(select 1 from jsonb_array_elements(d->'captacion') x where x->>'service_id'=s.service_id::text);
  return d||jsonb_build_object('invoices',(d->'invoices')||parts,'extras',(d->'extras')||extras,'captacion',(d->'captacion')||capture);
end $function$;

-- Efectivo a rendir de servicios sin remito: día de la jornada.
create or replace function app_private.monthly_cash_source_v2(p_driver uuid, p_period integer)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare base jsonb; v_days jsonb; v_expected numeric; v_expenses numeric; presented numeric; v_from date; v_until date;
begin
  base:=app_private.monthly_cash_source(p_driver,p_period);
  v_from:=make_date(p_period/100,p_period%100,1); v_until:=(v_from+interval '1 month')::date;
  presented:=(base->>'presented')::numeric;
  with services as (
    select c.*,s.customer_payment_primary,s.customer_payment_secondary,s.customer_payment_secondary_amount,s.administrative_commercial
    from app_private.payroll_service_days_v1() c join public.operator_services s using(service_id)
    where c.driver_id=p_driver
  ), extra_cash as (
    select (p.paid_at at time zone 'America/Argentina/Buenos_Aires')::date fecha,p.amount expected,0::numeric expenses
    from public.service_payments p join public.operator_services s using(service_id)
    where s.status='completed' and s.logistics_type='own' and p.received_by=p_driver and p.method='cash' and p.voided_at is null
      and not exists (
        select 1 from public.service_collection_reports cr join public.remitos r on r.remito_id=cr.remito_id
        join public.daily_logs j on j.log_id=r.log_id
        cross join lateral jsonb_array_elements(cr.lines) line
        where cr.service_id=p.service_id and cr.driver_id=p_driver and cr.status='approved'
          and r.status<>'anulado' and j.driver_id=p_driver and j.log_date>=v_from and j.log_date<v_until
          and cr.created_at=p.paid_at and line->>'method'=p.method and (line->>'amount')::numeric=p.amount and p.kind='saldo'
      )
    union all
    select s.payroll_day,
      case when s.customer_payment_primary is not null then
        case when s.customer_payment_primary='cash' then greatest(a.customer_total-coalesce(s.customer_payment_secondary_amount,0),0) else 0 end
        +case when s.customer_payment_secondary='cash' then coalesce(s.customer_payment_secondary_amount,0) else 0 end
      else a.customer_cash end, a.toll_cash
    from services s
    cross join lateral (
      select coalesce(sum(x.customer_total),0) customer_total,coalesce(sum(x.customer_cash),0) customer_cash,coalesce(sum(x.toll_cash),0) toll_cash from (
        select case when t.payer_agent='customer' then coalesce(t.customer_unit_amount,t.unit_amount)*t.quantity else 0 end customer_total,
          case when t.payer_agent='customer' and t.customer_payment_method='cash' then coalesce(t.customer_unit_amount,t.unit_amount)*t.quantity else 0 end customer_cash,
          case when t.payment_method='cash' then t.total_amount else 0 end toll_cash
        from public.operator_service_tolls t where t.service_id=s.service_id and t.source='actual'
        union all
        select case when e.payer_agent='customer' and e.collector_agent='company' then e.total_amount else 0 end,
          case when e.payer_agent='customer' and e.collector_agent='company' and e.customer_payment_method='cash' then e.total_amount else 0 end,0
        from public.operator_service_excess_charges e where e.service_id=s.service_id and e.source='actual'
      ) x
    ) a
    where not exists(select 1 from public.remitos r where (r.operator_service_id=s.service_id or r.remito_id=s.remito_id) and r.status<>'anulado')
    union all
    select s.payroll_day, e.total_amount, 0
    from services s
    join public.operator_service_excess_charges e on e.service_id=s.service_id and e.source='actual'
      and e.payer_agent='customer' and e.collector_agent='company' and e.customer_payment_method='cash'
    where s.administrative_commercial is null
      and exists(select 1 from public.remitos r where (r.operator_service_id=s.service_id or r.remito_id=s.remito_id) and r.status<>'anulado')
      and not exists(select 1 from public.remitos r join public.remito_excess_reports rr on rr.remito_id=r.remito_id
                     where (r.operator_service_id=s.service_id or r.remito_id=s.remito_id) and r.status<>'anulado'
                       and rr.concept_id is not distinct from e.concept_id)
    union all
    select s.payroll_day, (e->>'total_amount')::numeric, 0
    from services s cross join lateral jsonb_array_elements(coalesce(s.administrative_commercial->'excess_charges','[]'::jsonb)) e
    where s.administrative_commercial is not null and nullif(e->>'excess_report_id','') is null
      and coalesce(e->>'payer_agent','customer')='customer' and coalesce(e->>'collector_agent','company')='company'
      and coalesce(s.administrative_commercial#>>'{customer_payment,primary}',e->>'customer_payment_method')='cash'
      and exists(select 1 from public.remitos r where (r.operator_service_id=s.service_id or r.remito_id=s.remito_id) and r.status<>'anulado')
  ), grouped as (
    select fecha,sum(e) expected,sum(g) expenses from (
      select (d->>'fecha')::date fecha,(d->>'expected')::numeric e,(d->>'expenses')::numeric g from jsonb_array_elements(base->'days') d
      union all select fecha,expected,expenses from extra_cash where fecha>=v_from and fecha<v_until
    ) x group by fecha
  ) select coalesce(jsonb_agg(to_jsonb(grouped) order by fecha),'[]'::jsonb),coalesce(sum(grouped.expected),0),coalesce(sum(grouped.expenses),0)
    into v_days,v_expected,v_expenses from grouped;
  return base||jsonb_build_object('source_version',2,'days',v_days,'expected',v_expected,'expenses',v_expenses,'due',v_expected-v_expenses,
    'difference',presented-(v_expected-v_expenses),'discount',case when presented is null then 0 else greatest(0,v_expected-v_expenses-presented) end);
end $function$;

-- Servicios sin remito en cada jornada (detalle del recibo, km del chofer, historial):
-- misma jornada que usa el sueldo. Con chofer+período, solo los del mes de jornada.
create or replace function app_private.completed_journey_services_v1(p_log_ids integer[] DEFAULT '{}'::integer[], p_driver uuid DEFAULT NULL::uuid, p_period integer DEFAULT NULL::integer)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_from date; result jsonb;
begin
 if coalesce(cardinality(p_log_ids),0)>500 then raise exception 'Hasta 500 jornadas por consulta'; end if;
 if p_driver is not null then
  if p_period is null or p_period/100 not between 2000 and 2199 or p_period%100 not between 1 and 12 then raise exception 'Período inválido'; end if;
  v_from:=make_date(p_period/100,p_period%100,1);
 end if;
 with candidates as (
  select c.*,s.service_order_number,s.service_number,s.vehicle_plate,s.origin,s.destination,
    s.estimated_distance_km,s.document_status,s.arrived_at,s.customer_payment_primary,s.customer_payment_secondary,
    s.customer_payment_secondary_amount,
    case c.journey_match when 'remito' then 'trip' when 'time' then 'date' else c.journey_match end as match_kind,
    rl.role relay_role,
    -- Relevo: el chofer que NO hizo el remito (normalmente el 2º) se lista sin remito propio y no rinde efectivo ni peajes.
    (rl.role is not null and not exists(select 1 from public.remitos r where (r.operator_service_id=s.service_id or r.remito_id=s.remito_id)
       and r.status<>'anulado' and r.driver_id=c.driver_id)) relay_first
  from app_private.payroll_service_days_v1() c join public.operator_services s using(service_id)
  left join lateral (
   select case when x.from_driver_id=c.driver_id then 'primero' when x.to_driver_id=c.driver_id then 'segundo' end role
   from public.operator_service_relays x where x.service_id=s.service_id and x.handed_over_at is not null
  ) rl on true
  where (not exists(select 1 from public.remitos r where (r.operator_service_id=s.service_id or r.remito_id=s.remito_id) and r.status<>'anulado')
     -- Relevo: el chofer que no hizo el remito también ve el servicio (sin remito propio).
     or (rl.role is not null and not exists(select 1 from public.remitos r where (r.operator_service_id=s.service_id or r.remito_id=s.remito_id)
       and r.status<>'anulado' and r.driver_id=c.driver_id)))
 ), selected as (
  select * from candidates c where (p_driver is null and c.log_id=any(p_log_ids)) or
   (p_driver is not null and c.driver_id=p_driver and c.payroll_day>=v_from and c.payroll_day<(v_from+interval '1 month')::date)
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'operator_service_id',s.service_id,'no_remito',true,'log_id',s.log_id,'journey_match',s.match_kind,'driver_id',s.driver_id,
  'nro_servicio',coalesce(nullif(s.service_order_number,''),s.service_number),'patente',s.vehicle_plate,
  'origen',s.origin,'destino',s.destination,'km_reales',s.estimated_distance_km,
  'status','completed','document_status',s.document_status,'created_at_device',coalesce(s.arrived_at,s.completed_at),
  'completed_at',s.completed_at,'cash_expected',coalesce(p.amount,0)+case when s.relay_first then 0 when s.customer_payment_primary is null then a.customer_cash else
    case when s.customer_payment_primary='cash' then greatest(a.customer_total-coalesce(s.customer_payment_secondary_amount,0),0) else 0 end+
    case when s.customer_payment_secondary='cash' then coalesce(s.customer_payment_secondary_amount,0) else 0 end end,
  'toll_cash_expense',case when s.relay_first then 0 else a.toll_cash end,
  'relay_role',case when s.relay_first then s.relay_role end
 ) order by s.completed_at,s.service_id),'[]'::jsonb) into result from selected s
 left join lateral (select coalesce(sum(p.amount),0) amount from public.service_payments p
  where p.service_id=s.service_id and p.received_by=s.driver_id and p.method='cash' and p.voided_at is null) p on true
 cross join lateral (
  select coalesce(sum(x.customer_total),0) customer_total,coalesce(sum(x.customer_cash),0) customer_cash,coalesce(sum(x.toll_cash),0) toll_cash from (
   select case when t.payer_agent='customer' then coalesce(t.customer_unit_amount,t.unit_amount)*t.quantity else 0 end customer_total,
    case when t.payer_agent='customer' and t.customer_payment_method='cash' then coalesce(t.customer_unit_amount,t.unit_amount)*t.quantity else 0 end customer_cash,
    case when t.payment_method='cash' then t.total_amount else 0 end toll_cash
   from public.operator_service_tolls t where t.service_id=s.service_id and t.source='actual'
   union all select case when e.payer_agent='customer' and e.collector_agent='company' then e.total_amount else 0 end,
    case when e.payer_agent='customer' and e.collector_agent='company' and e.customer_payment_method='cash' then e.total_amount else 0 end,0
   from public.operator_service_excess_charges e where e.service_id=s.service_id and e.source='actual'
  ) x
 ) a;
 return result;
end $function$;

-- Aviso al aprobar una excepción sin remito: usa la misma jornada que el sueldo
-- (antes solo miraba el día calendario de llegada y avisaba «sin jornada» en servicios de madrugada).
create or replace function public.service_journey_match_v1(p_service_id uuid)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare s public.operator_services%rowtype; v_driver uuid; v_day date; v_n int; v_log integer; v_trip integer; m record;
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','supervision') then raise exception 'No autorizado'; end if;
  select * into s from public.operator_services where service_id=p_service_id;
  if not found then raise exception 'Servicio no encontrado'; end if;
  select x.* into m from app_private.payroll_service_days_v1() x where x.service_id=p_service_id and x.log_id is not null limit 1;
  if found then
    return jsonb_build_object('match',case m.journey_match when 'remito' then 'trip' when 'time' then 'date' else m.journey_match end,
      'log_id',m.log_id,'fecha',m.journey_day,'driver_id',m.driver_id);
  end if;
  v_driver:=coalesce(s.activation_driver_id,s.assigned_driver_id);
  v_day:=(coalesce(s.arrived_at,s.completed_at,now()) at time zone 'America/Argentina/Buenos_Aires')::date;
  select x.log_id into v_trip from public.trips x where x.trip_id=s.trip_id and x.log_id is not null;
  if v_trip is not null then return jsonb_build_object('match','trip','log_id',v_trip,'fecha',v_day); end if;
  select count(*),min(log_id) into v_n,v_log from public.daily_logs d where d.driver_id=v_driver and d.voided_at is null and d.log_date=v_day;
  return jsonb_build_object('match',case when v_n=1 then 'date' when v_n>1 then 'ambiguous' else 'none' end,'log_id',case when v_n=1 then v_log end,'fecha',v_day,'jornadas',v_n,'driver_id',v_driver);
end $function$;
