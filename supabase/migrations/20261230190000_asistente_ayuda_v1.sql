-- Asistente de ayuda: qué se preguntó y qué se respondió. Sirve para ver qué falta en las fichas y para limitar las preguntas por día.
-- Escribe sólo la función «asistente» (service_role). Lee sólo Administración.
create table if not exists public.ayuda_consultas (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users(user_id) on delete cascade,
  rol text not null,
  pregunta text not null,
  respuesta text not null,
  fichas text[] not null default '{}',
  encontro boolean not null,
  motivo text not null default 'respondida', -- por qué se respondió o no: ver limites.mjs
  sin_ia boolean not null default false,
  sirvio boolean,
  created_at timestamptz not null default now()
);
create index if not exists ayuda_consultas_user_idx on public.ayuda_consultas (user_id, created_at desc);
alter table public.ayuda_consultas enable row level security;
revoke all on public.ayuda_consultas from anon, authenticated;
grant select on public.ayuda_consultas to authenticated;
grant select, insert, update on public.ayuda_consultas to service_role;
drop policy if exists ayuda_consultas_administracion on public.ayuda_consultas;
create policy ayuda_consultas_administracion on public.ayuda_consultas for select to authenticated
  using ((select app_private.current_auxilios_role()) = 'administracion');
