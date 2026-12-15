-- Bot de WhatsApp de Mantenimiento: estado de la conversación, registro de mensajes
-- y guardado en nombre del usuario identificado por su teléfono. BORRADOR: sin aplicar en prod.
begin;

create table if not exists public.whatsapp_conversations (
  phone text primary key,
  user_id uuid references public.users(user_id),
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.whatsapp_messages (
  message_id bigint generated always as identity primary key,
  provider_message_id text unique,
  phone text not null,
  user_id uuid,
  direction text not null check (direction in ('in', 'out')),
  body text,
  media_url text,
  repair_id bigint,
  created_at timestamptz not null default now()
);
alter table public.whatsapp_conversations enable row level security;
alter table public.whatsapp_messages enable row level security;
-- Sin políticas: sólo la Edge Function (service_role) lee y escribe.
revoke all on public.whatsapp_conversations, public.whatsapp_messages from anon, authenticated;

-- Normaliza un teléfono a sus últimos 10 dígitos (sin 54, 9 ni 0/15) para comparar.
create or replace function app_private.phone_key_v1(p text)
returns text language sql immutable set search_path to '' as $$
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10)
$$;

create or replace function public.maint_bot_user_by_phone_v1(p_phone text)
returns table (user_id uuid, full_name text, role text) language sql stable security definer set search_path to '' as $$
  select u.user_id, u.full_name, r.name
    from public.users u join public.roles r on r.role_id = u.role_id
   where coalesce(u.is_active, true) and r.name in ('administracion', 'chofer')
     and length(app_private.phone_key_v1(u.phone)) = 10
     and app_private.phone_key_v1(u.phone) = app_private.phone_key_v1(p_phone)
   limit 1
$$;

-- Guarda un arreglo como si lo cargara ese usuario: mismas reglas que la app.
create or replace function public.maint_bot_save_v1(p_user uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.users where user_id = p_user and coalesce(is_active, true)) then
    raise exception 'Usuario inválido' using errcode = '42501';
  end if;
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user)::text, true);
  return public.maint_repair_save_v1(p || '{"source":"whatsapp"}'::jsonb);
end $$;

revoke all on function public.maint_bot_user_by_phone_v1(text), public.maint_bot_save_v1(uuid, jsonb), app_private.phone_key_v1(text) from public, anon, authenticated;
grant execute on function public.maint_bot_user_by_phone_v1(text), public.maint_bot_save_v1(uuid, jsonb) to service_role;
grant execute on function app_private.phone_key_v1(text) to service_role;

commit;
