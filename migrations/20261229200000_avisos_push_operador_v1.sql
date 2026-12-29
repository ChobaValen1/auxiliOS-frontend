-- Aviso en la computadora del operador con AuxiliOS cerrado: servicio sin asignar, servicio atrasado y pedido nuevo.
-- Nada de esto pasa por un cambio en la base (se cumple una hora), así que se revisa una vez por minuto con pg_cron.
-- Usa la misma función «avisos-push», las mismas claves y la misma tabla que el aviso al chofer. Sin operadores suscriptos no llama a nadie.
-- Desplegar «avisos-push» antes de que alguien se suscriba. Para apagar sólo esto: select cron.unschedule('avisos-push-operador');
begin;
create extension if not exists pg_cron with schema pg_catalog;

-- pedidos: ese AuxiliOS ya muestra los pedidos de los portales. Sin eso el aviso no tendría adónde llevar.
alter table public.push_subscriptions add column pedidos boolean not null default false;

drop function public.save_push_subscription_v1(text,text,text);
create function public.save_push_subscription_v1(p_endpoint text,p_p256dh text,p_auth text,p_pedidos boolean default false)
returns void language plpgsql security definer set search_path='' as $f$
begin
 if coalesce((select app_private.current_auxilios_role()),'') not in('chofer','operador','administracion') then raise exception 'Este usuario no recibe avisos' using errcode='42501';end if;
 if p_endpoint is null or length(p_endpoint)>1000 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'
  or coalesce(p_p256dh,'') !~ '^[A-Za-z0-9_-]{80,100}=*$' or coalesce(p_auth,'') !~ '^[A-Za-z0-9_-]{16,40}=*$' then
  raise exception 'Suscripción inválida' using errcode='22023';end if;
 insert into public.push_subscriptions as p(endpoint,user_id,p256dh,auth,pedidos) values(p_endpoint,auth.uid(),p_p256dh,p_auth,coalesce(p_pedidos,false))
 on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,pedidos=excluded.pedidos,seen_at=now();
end $f$;
revoke all on function public.save_push_subscription_v1(text,text,text,boolean) from public,anon;
grant execute on function public.save_push_subscription_v1(text,text,text,boolean) to authenticated;

-- A qué computadoras se avisa (sólo la función «avisos-push»).
create function public.avisos_push_operadores_v1(p_pedidos boolean default false)
returns table(endpoint text,p256dh text,auth text) language sql stable security definer set search_path='' as $f$
 select p.endpoint,p.p256dh,p.auth from public.push_subscriptions p
  join public.users u on u.user_id=p.user_id join public.roles r on r.role_id=u.role_id
 where r.name in('operador','administracion') and coalesce(u.is_active,true) and (p.pedidos or not coalesce(p_pedidos,false));
$f$;
revoke all on function public.avisos_push_operadores_v1(boolean) from public,anon,authenticated;
grant execute on function public.avisos_push_operadores_v1(boolean) to service_role;

-- Lo ya avisado, para avisar una sola vez.
create table app_private.push_operator_notices(clave text primary key,creado timestamptz not null default now());
revoke all on app_private.push_operator_notices from public,anon,authenticated;

create function app_private.push_operator_send_v1(p_aviso jsonb)
returns void language plpgsql security definer set search_path='' as $f$
declare v_url text; v_secreto text;
begin
 select max(decrypted_secret) filter(where name='avisos_push_url'),max(decrypted_secret) filter(where name='avisos_push_secreto')
  into v_url,v_secreto from vault.decrypted_secrets where name in('avisos_push_url','avisos_push_secreto');
 if v_url is null or v_secreto is null then return;end if;
 perform net.http_post(url:=v_url,body:=p_aviso||jsonb_build_object('para','operadores'),
  headers:=jsonb_build_object('Content-Type','application/json','x-avisos-secreto',v_secreto),timeout_milliseconds:=5000);
end $f$;

create function app_private.push_operator_alerts_v1()
returns void language plpgsql security definer set search_path='' as $f$
declare v jsonb; n integer; sin integer; uno jsonb;
begin
 delete from app_private.push_operator_notices where creado<now()-interval '3 days';
 if not exists(select 1 from public.avisos_push_operadores_v1()) then return;end if;

 -- Mismas reglas que la tabla de Servicios (serviceAlert), con 10 minutos de gracia desde que se cargó:
 -- casi todos los servicios se cargan con la hora ya pasada, y avisar en el momento sería avisar por cada carga.
 with a as(
  select 'sin' tipo,s.service_id,coalesce(nullif(s.service_order_number,''),s.service_number) numero,s.scheduled_for hora
   from public.operator_services s where s.status='pending' and s.driver_activated is not true and s.is_test is not true
    and s.scheduled_for>now()-interval '12 hours' and greatest(s.scheduled_for,s.created_at)<=now()-interval '10 minutes'
  union all
  select 'tarde',s.service_id,coalesce(nullif(s.service_order_number,''),s.service_number),d.hora
   from public.operator_services s cross join lateral (select coalesce(s.estimated_arrival_at,case when s.granted_delay_minutes>0 then s.scheduled_for+s.granted_delay_minutes*interval '1 minute' end) hora) d
   where s.status in('assigned','en_route') and s.driver_activated is not true and s.is_test is not true and s.arrived_at is null
    and d.hora>now()-interval '12 hours' and d.hora<=now()-interval '1 minute' and s.created_at<=now()-interval '10 minutes'
 ), nuevas as(
  insert into app_private.push_operator_notices(clave) select tipo||':'||service_id||':'||floor(extract(epoch from hora)) from a on conflict do nothing returning clave
 )
 select count(*),count(*) filter(where a.tipo='sin'),(jsonb_agg(to_jsonb(a) order by a.hora))->0 into n,sin,uno
  from a join nuevas on nuevas.clave=a.tipo||':'||a.service_id||':'||floor(extract(epoch from a.hora));
 if n=1 then
  v:=jsonb_build_object('id',uno->>'tipo'||'-'||(uno->>'service_id'),'servicio',uno->>'service_id',
   'titulo',case uno->>'tipo' when 'sin' then 'Servicio sin asignar' else 'Servicio atrasado' end,
   'texto','Servicio '||(uno->>'numero')||case uno->>'tipo' when 'sin' then '. Era para las ' else '. Tenía que llegar a las ' end
     ||to_char((uno->>'hora')::timestamptz at time zone 'America/Argentina/Buenos_Aires','HH24:MI')||case uno->>'tipo' when 'sin' then ' y no tiene chofer.' else ' y todavía no arribó.' end);
 elsif n>1 then
  v:=jsonb_build_object('id','servicios','titulo',n||' servicios necesitan atención',
   'texto',concat_ws(' y ',case when sin>0 then sin||' sin asignar' end,case when n>sin then (n-sin)||case when n-sin=1 then ' atrasado' else ' atrasados' end end)||'.');
 end if;
 if n>0 then perform app_private.push_operator_send_v1(v);end if;

 -- Pedidos de los portales: los que se vieron recién y nadie cargó a mano. 24siete manda cotizaciones, no servicios.
 if to_regclass('public.inbound_service_orders') is null or not exists(select 1 from public.avisos_push_operadores_v1(true)) then return;end if;
 with p as(
  select o.order_id,o.portal,o.order_number from public.inbound_service_orders o
   where o.first_seen_at>now()-interval '10 minutes' and o.discarded_at is null and o.portal<>'24SIETE'
    and (o.auto_service_id is not null or not exists(select 1 from public.operator_services s where s.created_at>now()-interval '30 days'
     and regexp_replace(coalesce(s.service_order_number,''),'[^0-9A-Za-z-]','','g')=o.order_number))
 ), nuevas as(
  insert into app_private.push_operator_notices(clave) select 'pedido:'||order_id from p on conflict do nothing returning clave
 )
 select count(*),(jsonb_agg(to_jsonb(p)))->0 into n,uno from p join nuevas on nuevas.clave='pedido:'||p.order_id;
 if n>0 then
  perform app_private.push_operator_send_v1(case when n=1
   then jsonb_build_object('id','pedido-'||(uno->>'order_id'),'pedidos',true,'titulo','Pedido nuevo de '||case when length(uno->>'portal')>3 then initcap(uno->>'portal') else uno->>'portal' end,'texto','Pedido '||(uno->>'order_number')||'.')
   else jsonb_build_object('id','pedidos','pedidos',true,'titulo',n||' pedidos nuevos','texto','Entraron desde los portales.') end);
 end if;
end $f$;
revoke all on function app_private.push_operator_send_v1(jsonb),app_private.push_operator_alerts_v1() from public,anon,authenticated;

select cron.schedule('avisos-push-operador','* * * * *','select app_private.push_operator_alerts_v1()');
-- pg_cron anota cada corrida y no borra nada solo.
select cron.schedule('avisos-push-limpieza','17 7 * * *',$c$delete from cron.job_run_details where end_time<now()-interval '3 days'$c$);
commit;
