-- Hora prometida que informa el portal para los servicios ya cargados y sin arribar. Una función de lectura nueva; no cambia tablas,
-- datos ni funciones existentes. Con ella, «Demora restante» usa el reloj de la prestadora aunque el servicio se haya cargado a mano.
create or replace function public.list_inbound_due_v1()
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','operador','supervision') then raise exception 'Sin permiso para ver pedidos'; end if;
  return coalesce((select jsonb_object_agg(v.service_id,jsonb_build_object('portal',t.portal,'desde',t.derived_at,'vence',t.data->>'prometida'))
    from public.inbound_service_orders t
    join public.companies k on upper(btrim(coalesce(k.trade_name,k.legal_name)))=t.portal
    join public.operator_services v on v.company_id=k.company_id and v.status in ('pending','assigned','at_origin') and v.created_at>now()-interval '30 days'
     and regexp_replace(coalesce(v.service_order_number,''),'[^0-9A-Za-z-]','','g') in (t.order_number,regexp_replace(t.order_number,'-1$',''))
   where t.first_seen_at>now()-interval '30 days' and coalesce(t.data->>'prometida','')<>''),'{}'::jsonb);
end
$function$;

revoke all on function public.list_inbound_due_v1() from public, anon;
grant execute on function public.list_inbound_due_v1() to authenticated;
