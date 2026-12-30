-- Remito del tercerizado: el operador le manda un link por servicio y lo completa sin usuario ni clave.
-- La página (/t/<token>) lee con get_outsourced_remito_v1 y envía por la función «remito-tercerizado»,
-- que es la única que puede llamar a save_outsourced_remito_v1. No pide peajes: van a cargo del tercerizado.
-- El remito entra igual que el del chofer: queda firmado y pendiente de «Revisión y cierre».
begin;

create table public.outsourced_remito_links(
  token text primary key default replace(gen_random_uuid()::text,'-',''),
  service_id uuid not null references public.operator_services(service_id) on delete cascade,
  provider_id uuid not null references public.outsourced_providers(provider_id),
  created_by uuid not null references public.users(user_id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  opened_at timestamptz,
  unique(service_id,provider_id)
);
-- Quién hizo el servicio, tal como estaba al firmar.
create table public.outsourced_remitos(
  remito_id integer primary key references public.remitos(remito_id) on delete cascade,
  service_id uuid not null references public.operator_services(service_id) on delete cascade,
  provider_id uuid not null references public.outsourced_providers(provider_id),
  provider_name text not null,
  operation_id uuid not null unique,
  created_at timestamptz not null default now()
);
create index outsourced_remitos_service_idx on public.outsourced_remitos(service_id);
alter table public.outsourced_remito_links enable row level security;
alter table public.outsourced_remitos enable row level security;
revoke all on public.outsourced_remito_links,public.outsourced_remitos from public,anon,authenticated;

-- Motivo por el que el link no sirve, o null si se puede completar.
create function app_private.outsourced_remito_block_v1(p_service_id uuid,p_provider_id uuid)
returns text language sql stable security definer set search_path='' as $f$
 select case
  when s.service_id is null then 'closed'
  when s.logistics_type is distinct from 'third_party' or c.provider_id is distinct from p_provider_id then 'reassigned'
  when exists(select 1 from public.remitos r where r.operator_service_id=s.service_id and r.status is distinct from 'anulado') then 'sent'
  when s.status not in('assigned','at_origin') or coalesce(s.driver_activated,false) then 'closed'
 end
 from (select p_service_id id) x
 left join public.operator_services s on s.service_id=x.id
 left join public.outsourced_service_costs c on c.service_id=s.service_id
$f$;

-- Operador: crea el link del servicio o devuelve el que ya tiene, con el vencimiento renovado.
create function public.create_outsourced_remito_link_v1(p_service_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare s public.operator_services%rowtype;p public.outsourced_providers%rowtype;l public.outsourced_remito_links%rowtype;
 v_provider uuid;v_block text;v_missing text[];v_new boolean;
begin
 if auth.uid() is null or coalesce((select app_private.current_auxilios_role()),'') not in('operador','administracion') then
  raise exception 'Solo Operador o Administración pueden enviar el remito' using errcode='42501';end if;
 select * into s from public.operator_services where service_id=p_service_id for update;
 if not found then raise exception 'Servicio inexistente';end if;
 select c.provider_id into v_provider from public.outsourced_service_costs c where c.service_id=p_service_id;
 if s.logistics_type is distinct from 'third_party' or v_provider is null then raise exception 'El servicio no está asignado a un tercerizado';end if;
 v_block:=app_private.outsourced_remito_block_v1(p_service_id,v_provider);
 if v_block='sent' then raise exception 'El servicio ya tiene un remito. Para pedir otro, usá «Reemplazar remito»';end if;
 if v_block is not null then raise exception 'Asigná el servicio al tercerizado antes de enviar el remito';end if;
 v_missing:=app_private.operator_service_missing_required_v2(p_service_id,'{}'::jsonb);
 if nullif(btrim(coalesce(s.vehicle_plate,'')),'') is null and not('Patente'=any(v_missing)) then v_missing:=array_append(v_missing,'Patente');end if;
 if cardinality(v_missing)>0 then raise exception 'Antes de enviarlo, completá en el servicio: %',array_to_string(v_missing,', ');end if;
 select * into p from public.outsourced_providers where provider_id=v_provider;
 v_new:=not exists(select 1 from public.outsourced_remito_links k where k.service_id=p_service_id and k.provider_id=v_provider);
 insert into public.outsourced_remito_links as k(service_id,provider_id,created_by,expires_at)
 values(p_service_id,v_provider,auth.uid(),greatest(now(),coalesce(s.scheduled_for,now()))+interval '7 days')
 on conflict(service_id,provider_id) do update set created_by=excluded.created_by,expires_at=excluded.expires_at
 returning * into l;
 if v_new then
  insert into public.operator_service_events(service_id,event_type,from_status,to_status,notes,created_by,details)
  values(p_service_id,'outsourced_remito_link',s.status,s.status,'Link del remito creado para '||p.display_name,auth.uid(),jsonb_build_object('provider_id',v_provider));
 end if;
 return jsonb_build_object('token',l.token,'expires_at',l.expires_at,'opened_at',l.opened_at,'provider_name',p.display_name,
  'phone',p.contact_phone,'service_number',coalesce(nullif(btrim(s.service_order_number),''),s.service_number),
  'plate',s.vehicle_plate,'vehicle',s.vehicle_make_model,'origin',s.origin,'destination',s.destination);
end $f$;

-- Página del tercerizado. Sin sesión: el token es la llave. Si ya no se puede completar, no devuelve datos del servicio.
create function public.get_outsourced_remito_v1(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare l public.outsourced_remito_links%rowtype;s public.operator_services%rowtype;v_block text;v_number text;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{32}$' then return null;end if;
 select * into l from public.outsourced_remito_links where token=p_token;
 if not found then return null;end if;
 select * into s from public.operator_services where service_id=l.service_id;
 v_number:=coalesce(nullif(btrim(s.service_order_number),''),s.service_number);
 v_block:=app_private.outsourced_remito_block_v1(l.service_id,l.provider_id);
 if v_block is null and l.expires_at<=now() then v_block:='expired';end if;
 if v_block is not null then return jsonb_build_object('state',v_block,'service_number',v_number);end if;
 if l.opened_at is null then update public.outsourced_remito_links set opened_at=now() where token=p_token;end if;
 return jsonb_build_object('state','open','service_number',v_number,'plate',s.vehicle_plate,'vehicle',s.vehicle_make_model,
  'origin',s.origin,'destination',s.destination,'customer_name',s.customer_name,
  'provider_name',(select p.display_name from public.outsourced_providers p where p.provider_id=l.provider_id),
  -- Si el operador pidió corregir el anterior, se muestra el motivo.
  'correction',(select e.details->>'reason' from public.operator_service_events e join public.outsourced_remitos o on o.service_id=e.service_id and o.provider_id=l.provider_id
    where e.service_id=l.service_id and e.event_type='remito_replacement_requested' and e.details->>'remito_id'=o.remito_id::text order by e.created_at desc limit 1));
end $f$;

-- Sólo la función «remito-tercerizado», después de subir la foto y la firma. Repetir el mismo envío devuelve el mismo remito.
create function public.save_outsourced_remito_v1(p_token text,p_operation_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare l public.outsourced_remito_links%rowtype;s public.operator_services%rowtype;o public.outsourced_remitos%rowtype;
 v_block text;v_provider text;v_nro text;v_id integer;v_present boolean;v_name text;v_doc text;v_photo jsonb:=p_payload->'photo';v_type text;
begin
 if p_operation_id is null then raise exception 'Envío inválido' using errcode='22023';end if;
 select * into l from public.outsourced_remito_links where token=p_token;
 if not found then raise exception 'LINK_INVALIDO' using errcode='P0002';end if;
 select * into s from public.operator_services where service_id=l.service_id for update;
 select * into o from public.outsourced_remitos where operation_id=p_operation_id and service_id=l.service_id;
 if found then
  select r.nro_remito into v_nro from public.remitos r where r.remito_id=o.remito_id and r.status is distinct from 'anulado';
  if found then return jsonb_build_object('ok',true,'repeated',true,'remito_number',v_nro);end if;
  -- Ese envío se anuló para corregirlo: lo que llega ahora es un remito nuevo.
  p_operation_id:=gen_random_uuid();
 end if;
 v_block:=app_private.outsourced_remito_block_v1(l.service_id,l.provider_id);
 if v_block is null and l.expires_at<=now() then v_block:='expired';end if;
 if v_block is not null then raise exception 'LINK_%',upper(v_block) using errcode='P0001';end if;

 v_name:=left(nullif(btrim(coalesce(p_payload->>'customer_name','')),''),200);
 v_doc:=nullif(regexp_replace(coalesce(p_payload->>'customer_document',''),'\D','','g'),'');
 v_present:=(p_payload->>'customer_present')::boolean;
 if v_name is null then raise exception 'Falta el nombre del cliente' using errcode='22023';end if;
 if v_doc is not null and v_doc !~ '^\d{7,11}$' then raise exception 'El DNI tiene que tener entre 7 y 11 números' using errcode='22023';end if;
 if v_present is null then raise exception 'Falta indicar quién firma' using errcode='22023';end if;
 if v_present and v_doc is null then raise exception 'Falta el DNI del cliente' using errcode='22023';end if;
 if (p_payload->>'service_ok')::boolean is distinct from true or (p_payload->>'no_damage')::boolean is distinct from true then raise exception 'Faltan las conformidades' using errcode='22023';end if;
 if nullif(p_payload->>'signature_url','') is null then raise exception 'Falta la firma' using errcode='22023';end if;
 if nullif(v_photo->>'path','') is null then raise exception 'Falta la foto de la patente' using errcode='22023';end if;

 select p.display_name into v_provider from public.outsourced_providers p where p.provider_id=l.provider_id;
 select c.name into v_type from public.service_concepts c where c.concept_id=s.primary_concept_id;
 loop
  v_nro:='REM-'||to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYYYMMDD')||'-'||(1000+floor(random()*9000))::integer;
  exit when not exists(select 1 from public.remitos r where r.nro_remito=v_nro);
 end loop;
 insert into public.remitos(nro_remito,nro_servicio,patente,marca_modelo,razon_social,cuit,tipo_servicio,origen,destino,status,
   operator_service_id,client_operation_id,document_source,addons_version,addons_review_status,
   conformidad_servicio,conformidad_cargos,sin_danos,cliente_presente,firma_imagen_url,firmado_at,observaciones,created_at_device)
 values(v_nro,left(coalesce(nullif(btrim(s.service_order_number),''),s.service_number),30),left(s.vehicle_plate,15),left(s.vehicle_make_model,100),v_name,v_doc,
   left(coalesce(v_type,'Servicio'),80),left(s.origin,200),left(s.destination,200),'firmado',
   s.service_id,p_operation_id,'external_provider',2,'pending',
   true,null,true,v_present,p_payload->>'signature_url',now(),
   case when not v_present then 'El cliente no estaba o no quiso firmar. Firmó '||v_provider||'.' end,now())
 returning remito_id into v_id;
 insert into public.outsourced_remitos(remito_id,service_id,provider_id,provider_name,operation_id) values(v_id,s.service_id,l.provider_id,v_provider,p_operation_id);
 insert into public.remito_evidence(remito_id,client_evidence_id,evidence_kind,storage_bucket,storage_path,mime_type,original_name,size_bytes,created_by)
 values(v_id,p_operation_id,'vehicle_front','remito-evidence-v2',v_photo->>'path',v_photo->>'mime_type','Patente',(v_photo->>'size_bytes')::bigint,l.created_by);
 perform set_config('app.phase3_bridge','1',true);
 update public.operator_services set customer_name=v_name,customer_document=coalesce(v_doc,customer_document),administrative_review_status='pending' where service_id=s.service_id;
 perform set_config('app.phase3_bridge','',true);
 return jsonb_build_object('ok',true,'remito_number',v_nro);
end $f$;

revoke all on function app_private.outsourced_remito_block_v1(uuid,uuid),public.create_outsourced_remito_link_v1(uuid),
 public.get_outsourced_remito_v1(text),public.save_outsourced_remito_v1(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.create_outsourced_remito_link_v1(uuid) to authenticated;
grant execute on function public.get_outsourced_remito_v1(text) to anon,authenticated,service_role;
grant execute on function public.save_outsourced_remito_v1(text,uuid,jsonb) to service_role;

-- Tres funciones que hoy dan por hecho que hay un chofer. Se cambia sólo la condición, sobre el texto vigente;
-- si alguna cambió y no coincide, la migración se corta sin tocar nada.
do $m$
declare v text;
begin
 -- 1. Al vincular el remito: sin chofer ni viaje si lo hizo el tercerizado.
 v:=pg_get_functiondef('app_private.normalize_operator_service_remito_v3()'::regprocedure);
 if position('elsif s.assigned_driver_id is null or s.assigned_driver_id is distinct from new.driver_id then' in v)=0
  or position('if s.trip_id is null then raise exception' in v)=0 or position('if s.trip_id is not null then' in v)=0
  or position('if new.document_source is distinct from ''driver_ad_hoc'' then' in v)=0 then raise exception 'remito_tercerizado: cambió %, revisar antes de aplicar','normalize_operator_service_remito_v3';end if;
 v:=replace(v,'elsif s.assigned_driver_id is null or s.assigned_driver_id is distinct from new.driver_id then',
  'elsif new.document_source=''external_provider'' then
      if s.logistics_type is distinct from ''third_party'' or s.assigned_driver_id is not null or new.driver_id is not null then
        raise exception ''El remito no corresponde a un servicio tercerizado'';
      end if;
    elsif s.assigned_driver_id is null or s.assigned_driver_id is distinct from new.driver_id then');
 v:=replace(v,'if s.trip_id is null then raise exception','if s.trip_id is null and new.document_source is distinct from ''external_provider'' then raise exception');
 v:=replace(v,'if s.trip_id is not null then','if s.trip_id is not null and new.document_source is distinct from ''external_provider'' then');
 v:=replace(v,'if new.document_source is distinct from ''driver_ad_hoc'' then','if coalesce(new.document_source,'''') not in (''driver_ad_hoc'',''external_provider'') then');
 execute v;
 -- 2. Pedir que lo corrija (Reemplazar remito).
 v:=pg_get_functiondef('public.replace_operator_service_remito_v1(uuid,integer,text)'::regprocedure);
 if position('or s.assigned_driver_id is null then' in v)=0 then raise exception 'remito_tercerizado: cambió %, revisar antes de aplicar','replace_operator_service_remito_v1';end if;
 v:=replace(v,'or s.assigned_driver_id is null then','or (s.assigned_driver_id is null and s.logistics_type is distinct from ''third_party'') then');
 execute v;
 -- 3. Revisión y cierre: quién lo hizo y quién firmó.
 v:=pg_get_functiondef('public.get_operator_service_remito_review_v1(uuid)'::regprocedure);
 if position('''driver_name'', v_driver_name,' in v)=0 then raise exception 'remito_tercerizado: cambió %, revisar antes de aplicar','get_operator_service_remito_review_v1';end if;
 v:=replace(v,'''driver_name'', v_driver_name,','''driver_name'', coalesce(v_driver_name,(select o.provider_name from public.outsourced_remitos o where o.remito_id=r.remito_id)),
      ''document_source'', r.document_source,
      ''customer_present'', r.cliente_presente,');
 execute v;
end $m$;

notify pgrst,'reload schema';
commit;
