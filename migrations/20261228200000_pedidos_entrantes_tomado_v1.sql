-- Pedidos entrantes: quién lo está cargando. Suma tres columnas y dos funciones; no cambia nada de lo que ya existe.
-- La marca se renueva mientras el formulario está abierto y vence sola a los 3 minutos.
-- Se guarda por ventana (p_token) y no por usuario: dos computadoras con la misma cuenta también se avisan entre sí.

alter table public.inbound_service_orders
  add column if not exists claimed_by uuid,
  add column if not exists claimed_token text,
  add column if not exists claimed_at timestamptz;

create or replace function public.claim_inbound_order_v1(p_order_id uuid, p_token text, p_claim boolean default true, p_force boolean default false)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v public.inbound_service_orders;
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','operador') then raise exception 'Sin permiso para cargar pedidos'; end if;
  if coalesce(length(p_token),0) not between 8 and 64 then raise exception 'Ventana inválida'; end if;
  if not p_claim then
    update public.inbound_service_orders set claimed_by=null,claimed_token=null,claimed_at=null where order_id=p_order_id and claimed_token=p_token;
    return jsonb_build_object('ok',true);
  end if;
  update public.inbound_service_orders set claimed_by=auth.uid(),claimed_token=p_token,claimed_at=now()
   where order_id=p_order_id and (p_force or claimed_token is null or claimed_token=p_token or claimed_at<now()-interval '3 minutes');
  if found then return jsonb_build_object('ok',true); end if;
  select * into v from public.inbound_service_orders where order_id=p_order_id;
  if not found then raise exception 'El pedido ya no existe'; end if;
  return jsonb_build_object('ok',false,'por',coalesce((select u.full_name from public.users u where u.user_id=v.claimed_by),'otro operador'));
end
$function$;

create or replace function public.list_inbound_claims_v1(p_token text)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('administracion','operador','supervision') then raise exception 'Sin permiso para ver pedidos'; end if;
  return coalesce((select jsonb_object_agg(t.order_id,coalesce(u.full_name,'otro operador'))
    from public.inbound_service_orders t left join public.users u on u.user_id=t.claimed_by
   where t.claimed_at>now()-interval '3 minutes' and t.claimed_token is distinct from p_token),'{}'::jsonb);
end
$function$;

revoke all on function public.claim_inbound_order_v1(uuid,text,boolean,boolean), public.list_inbound_claims_v1(text) from public, anon;
grant execute on function public.claim_inbound_order_v1(uuid,text,boolean,boolean), public.list_inbound_claims_v1(text) to authenticated;
