-- Aviso en el teléfono del chofer cuando se le asigna un servicio, con la app cerrada.
-- La base llama a la función «avisos-push» con pg_net después de confirmar la asignación. Sin avisos_push_url en Vault
-- no llama a nadie: la migración sola no cambia nada. Las claves viven en Vault y nadie las copia a mano.
begin;
create extension if not exists pg_net with schema extensions;

create table public.push_subscriptions(
 endpoint text primary key,
 user_id uuid not null references public.users(user_id) on delete cascade,
 p256dh text not null,
 auth text not null,
 created_at timestamptz not null default now(),
 seen_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public,anon,authenticated;
grant select,delete on public.push_subscriptions to service_role;

-- Un teléfono avisa sólo a la última persona que lo activó. Sólo se aceptan los servidores de los navegadores.
create function public.save_push_subscription_v1(p_endpoint text,p_p256dh text,p_auth text)
returns void language plpgsql security definer set search_path='' as $f$
begin
 if coalesce((select app_private.current_auxilios_role()),'')<>'chofer' then raise exception 'Sólo los choferes reciben estos avisos' using errcode='42501';end if;
 if p_endpoint is null or length(p_endpoint)>1000 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'
  or coalesce(p_p256dh,'') !~ '^[A-Za-z0-9_-]{80,100}=*$' or coalesce(p_auth,'') !~ '^[A-Za-z0-9_-]{16,40}=*$' then
  raise exception 'Suscripción inválida' using errcode='22023';end if;
 insert into public.push_subscriptions as p(endpoint,user_id,p256dh,auth) values(p_endpoint,auth.uid(),p_p256dh,p_auth)
 on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,seen_at=now();
end $f$;
create function public.delete_push_subscription_v1(p_endpoint text)
returns void language sql security definer set search_path='' as $f$
 delete from public.push_subscriptions where endpoint=p_endpoint and user_id=auth.uid();
$f$;
revoke all on function public.save_push_subscription_v1(text,text,text),public.delete_push_subscription_v1(text) from public,anon;
grant execute on function public.save_push_subscription_v1(text,text,text),public.delete_push_subscription_v1(text) to authenticated;

-- Claves para la función «avisos-push» (sólo service_role). La primera vez guarda el par que ella misma generó.
create function public.avisos_push_claves_v1(p_publica text default null,p_privada text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
begin
 if p_publica is not null and p_privada is not null then
  perform pg_advisory_xact_lock(hashtext('avisos_push_claves_v1'));
  if not exists(select 1 from vault.decrypted_secrets where name in('avisos_push_publica','avisos_push_privada')) then
   perform vault.create_secret(p_publica,'avisos_push_publica');
   perform vault.create_secret(p_privada,'avisos_push_privada');
  end if;
 end if;
 return (select jsonb_build_object(
  'publica',max(decrypted_secret) filter(where name='avisos_push_publica'),
  'privada',max(decrypted_secret) filter(where name='avisos_push_privada'),
  'secreto',max(decrypted_secret) filter(where name='avisos_push_secreto')) from vault.decrypted_secrets where name like 'avisos\_push\_%');
end $f$;
revoke all on function public.avisos_push_claves_v1(text,text) from public,anon,authenticated;
grant execute on function public.avisos_push_claves_v1(text,text) to service_role;
do $f$ begin
 if not exists(select 1 from vault.decrypted_secrets where name='avisos_push_secreto') then
  perform vault.create_secret(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'avisos_push_secreto');
 end if;
end $f$;

create function app_private.push_driver_assignment_v1()
returns trigger language plpgsql security definer set search_path='' as $f$
declare v_url text; v_secreto text;
begin
 if new.assigned_driver_id is null or new.status is distinct from 'assigned' then return new;end if;
 if tg_op='UPDATE' and new.assigned_driver_id is not distinct from old.assigned_driver_id and old.status is distinct from 'pending' then return new;end if;
 if not exists(select 1 from public.push_subscriptions p join public.users u on u.user_id=p.user_id where p.user_id=new.assigned_driver_id and coalesce(u.is_active,true)) then return new;end if;
 select max(decrypted_secret) filter(where name='avisos_push_url'),max(decrypted_secret) filter(where name='avisos_push_secreto')
  into v_url,v_secreto from vault.decrypted_secrets where name in('avisos_push_url','avisos_push_secreto');
 if v_url is null or v_secreto is null then return new;end if;
 perform net.http_post(url:=v_url,
  body:=jsonb_build_object('driver_id',new.assigned_driver_id,'service_id',new.service_id,'numero',new.service_order_number,'programado',new.scheduled_for),
  headers:=jsonb_build_object('Content-Type','application/json','x-avisos-secreto',v_secreto),timeout_milliseconds:=5000);
 return new;
exception when others then
 -- Un aviso que falla nunca impide asignar.
 raise warning 'push_driver_assignment_v1: %',sqlerrm;
 return new;
end $f$;
revoke all on function app_private.push_driver_assignment_v1() from public,anon,authenticated;
create trigger operator_services_push_driver_v1 after insert or update of assigned_driver_id,status on public.operator_services
 for each row execute function app_private.push_driver_assignment_v1();
commit;
