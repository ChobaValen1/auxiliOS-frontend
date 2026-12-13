-- Reabrir un servicio Finalizado o Anulado (Operador y Administración).
-- Pedido: los operadores llevan al Historial un servicio por error y necesitan traerlo de vuelta.
--
-- Reglas:
--  * Un servicio facturado (billing_status 'invoiced' o en una factura vigente) NO se reabre: primero se anula la factura.
--  * Un activado finalizado se sigue volviendo atrás con «Revertir activado» (revert_operator_service_activation_v1).
--  * Con remito firmado: vuelve a ARRIBADO con «Remito firmado · pendiente de revisión», con su chofer y móvil,
--    y se vuelve a cerrar desde Revisión y cierre (v5 reemplaza la revisión anterior de peajes/excedentes).
--  * Sin remito firmado: vuelve al estado que tenía antes de cerrarse (Asignado / Arribado / Sin asignar), con el
--    mismo chofer y móvil si siguen libres; si no, queda Sin asignar.
--  * Un anulado desde Facturación (estaba Finalizado) vuelve a Finalizado y a Facturación: solo Administración.
--  * Sale de Facturación (billing_status 'not_ready') y queda una revisión de facturación con el motivo.
--  * Cobros, peajes y excedentes ya cargados se conservan. Todo queda en el historial del servicio.

-- 1) El trigger de estado permite la reapertura sólo dentro de reopen_operator_service_v1.
create or replace function app_private.operator_services_before_update()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'app_private', 'pg_temp'
as $function$
declare
  v_role text:=app_private.current_auxilios_role();
  v_bridge boolean:=coalesce(current_setting('app.phase3_bridge',true),'')='1';
  v_transition text:=coalesce(current_setting('app.lifecycle_transition',true),'');
  v_billing_admin boolean:=coalesce(current_setting('app.billing_admin_transition',true),'')='annul_completed';
  v_revert boolean:=coalesce(current_setting('app.activation_revert',true),'')='1' and coalesce(app_private.current_auxilios_role(),'') in ('operador','administracion');
  v_reopen boolean:=coalesce(current_setting('app.service_reopen',true),'')='1' and coalesce(app_private.current_auxilios_role(),'') in ('operador','administracion');
begin
  if old.driver_activated and not v_revert and not v_reopen and (new.assigned_driver_id is not null or new.assigned_truck_id is not null) then raise exception 'La salida activada conserva su responsable histórico y no admite reasignación'; end if;
  if new.driver_activated and new.status='completed' and new.activation_billing is null then raise exception 'Elegí si el activado es facturable o no facturable'; end if;
  if old.status in ('completed','cancelled') and new.status is distinct from old.status and not (v_revert and old.status='completed' and old.driver_activated) and not v_reopen then
    if not (old.status='completed' and new.status='cancelled' and v_billing_admin and v_role='administracion') then raise exception 'El servicio está cerrado y su estado operativo no puede reabrirse'; end if;
  end if;
  if new.status is distinct from old.status and not v_bridge then
    if old.status='pending' and new.status='assigned' and v_transition='outsourced_assign' and coalesce(new.logistics_type,'own')='third_party' then null;
    elsif old.status='pending' and new.status='assigned' then if new.assigned_driver_id is null or new.assigned_truck_id is null then raise exception 'Para asignar el servicio se requieren Chofer y Móvil'; end if;
    elsif old.status='assigned' and new.status='pending' then if new.assigned_driver_id is not null or new.assigned_truck_id is not null then raise exception 'Para volver a Sin asignar deben liberarse Chofer y Móvil'; end if;
    elsif old.status='at_origin' and new.status='assigned' and v_transition='unarrive' then null;
    elsif old.status='assigned' and new.status='at_origin' and v_transition in ('manual_arrival','signature_arrival') then null;
    elsif old.status in ('assigned','at_origin') and new.status='completed' and v_transition='finalize' then null;
    elsif old.status='pending' and new.status='completed' and v_transition='finalize' and coalesce(new.logistics_type,'own')='third_party' then null;
    elsif old.status in ('pending','assigned','at_origin') and new.status='cancelled' and v_transition='annul' then null;
    elsif old.status='completed' and new.status='cancelled' and v_billing_admin and v_role='administracion' then null;
    else raise exception 'Transición de estado no permitida'; end if;
  end if;
  if not v_bridge and v_role='chofer' then
    if old.assigned_driver_id is distinct from auth.uid() then raise exception 'Servicio no asignado al chofer actual'; end if;
    if new.status is distinct from old.status then raise exception 'El estado del servicio se actualiza mediante la firma del remito'; end if;
    if (to_jsonb(new)-array['driver_notes','updated_at','updated_by']) is distinct from (to_jsonb(old)-array['driver_notes','updated_at','updated_by']) then raise exception 'El chofer solo puede completar el remito y registrar sus datos operativos habilitados'; end if;
  end if;
  if new.status='cancelled' and old.status is distinct from 'cancelled' then new.cancelled_at:=coalesce(new.cancelled_at,now());new.billing_status:='not_ready'; elsif new.status<>'cancelled' then new.cancelled_at:=null; end if;
  if new.status='completed' and old.status is distinct from 'completed' then new.completed_at:=coalesce(new.completed_at,now());new.billing_status:='pending'; end if;
  if new.status='at_origin' and old.status is distinct from 'at_origin' then new.arrived_at:=coalesce(new.arrived_at,now());new.arrived_by:=coalesce(new.arrived_by,auth.uid()); end if;
  if new.assigned_driver_id is not null and (old.assigned_driver_id is distinct from new.assigned_driver_id or old.assigned_truck_id is distinct from new.assigned_truck_id) then new.assigned_at:=now();if v_role in ('administracion','operador','supervision') then new.assigned_by:=auth.uid();end if;end if;
  if new.assigned_driver_id is null and new.assigned_truck_id is null and new.status='assigned' and old.status='assigned' and coalesce(new.logistics_type,'own')<>'third_party' then new.status:='pending';end if;
  if new.driver_activated and new.status='completed' and new.activation_billing='non_billable' then new.billing_status:='excluded'; end if;
  new.updated_at:=now();new.updated_by:=coalesce(auth.uid(),new.updated_by,old.updated_by);return new;
end;
$function$;

-- 2) Al reabrir un servicio con remito firmado, el chofer ya terminó ese trabajo: devolverle el servicio no
--    debe chocar con su jornada ni con el servicio que esté haciendo ahora.
create or replace function app_private.validate_operator_service_resource_pair_v1()
 returns trigger
 language plpgsql
 set search_path to 'public', 'app_private', 'pg_temp'
as $function$
declare
  v_driver_truck integer;
  v_truck_driver uuid;
begin
  if (new.assigned_driver_id is null) <> (new.assigned_truck_id is null) then
    raise exception 'Chofer y Móvil deben asignarse juntos';
  end if;

  if new.assigned_driver_id is null then
    return new;
  end if;

  -- Solo se controla cuando cambia el Chofer o el Móvil: guardar la revisión de un
  -- servicio ya hecho no debe chocar con el siguiente servicio del mismo chofer.
  if tg_op = 'UPDATE' and new.assigned_driver_id is not distinct from old.assigned_driver_id
     and new.assigned_truck_id is not distinct from old.assigned_truck_id then
    return new;
  end if;

  if tg_op = 'UPDATE' and coalesce(current_setting('app.service_reopen',true),'')='1'
     and app_private.service_driver_done_v1(new.service_id) then
    return new;
  end if;

  select dl.truck_id
    into v_driver_truck
  from public.daily_logs dl
  where dl.driver_id = new.assigned_driver_id
    and coalesce(dl.status,'open') = 'open'
    and dl.hora_fin is null
    and dl.closed_at is null
  order by dl.log_date desc, dl.hora_inicio desc, dl.log_id desc
  limit 1;

  if v_driver_truck is not null and v_driver_truck is distinct from new.assigned_truck_id then
    raise exception 'El Chofer tiene una jornada activa con otro Móvil';
  end if;

  select dl.driver_id
    into v_truck_driver
  from public.daily_logs dl
  where dl.truck_id = new.assigned_truck_id
    and coalesce(dl.status,'open') = 'open'
    and dl.hora_fin is null
    and dl.closed_at is null
  order by dl.log_date desc, dl.hora_inicio desc, dl.log_id desc
  limit 1;

  if v_truck_driver is not null and v_truck_driver is distinct from new.assigned_driver_id then
    raise exception 'El Móvil tiene una jornada activa con otro Chofer';
  end if;

  if exists (
    select 1
    from public.operator_services s
    where s.service_id is distinct from new.service_id
      and s.status in ('assigned','at_origin','en_route','loaded','at_destination') and not app_private.service_driver_done_v1(s.service_id)
      and s.assigned_driver_id = new.assigned_driver_id
      and not app_private.multi_service_enabled_v1(new.assigned_driver_id)
  ) then
    raise exception 'El Chofer ya está ocupado en otro servicio activo';
  end if;

  if exists (
    select 1
    from public.operator_services s
    where s.service_id is distinct from new.service_id
      and s.status in ('assigned','at_origin','en_route','loaded','at_destination') and not app_private.service_driver_done_v1(s.service_id)
      and s.assigned_truck_id = new.assigned_truck_id
      and not (app_private.multi_service_enabled_v1(new.assigned_driver_id) and s.assigned_driver_id is not distinct from new.assigned_driver_id)
  ) then
    raise exception 'El Móvil ya está ocupado en otro servicio activo';
  end if;

  return new;
end;
$function$;

-- 3) Qué pasaría al reabrir (lo usa la confirmación y la propia reapertura).
create or replace function app_private.operator_service_reopen_plan_v1(p_service_id uuid)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  v_role text:=coalesce(app_private.current_auxilios_role(),'');
  s public.operator_services%rowtype;
  r public.remitos%rowtype;
  v_blockers text[]:='{}';
  v_prior text; v_target text; v_signed boolean:=false; v_third boolean;
  v_driver uuid; v_truck integer; v_invoice text; v_doc text; v_remito_action text;
begin
  select * into s from public.operator_services where service_id=p_service_id;
  if not found then raise exception 'Servicio inexistente'; end if;
  v_third:=coalesce(s.logistics_type,'own')='third_party';

  if v_role not in ('operador','administracion') then v_blockers:=array_append(v_blockers,'Solo Operador o Administración puede reabrir servicios'); end if;
  if s.status not in ('completed','cancelled') then v_blockers:=array_append(v_blockers,'El servicio no está finalizado ni anulado'); end if;
  if s.status='completed' and s.driver_activated then v_blockers:=array_append(v_blockers,'Es un activado: usá «Revertir activado»'); end if;

  select app_private.operator_invoice_display_number(i.document_type,i.point_of_sale,i.document_number,i.invoice_sequence) into v_invoice
  from public.operator_invoice_services x join public.operator_invoices i on i.invoice_id=x.invoice_id
  where x.service_id=p_service_id and x.released_at is null limit 1;
  if s.billing_status='invoiced' or v_invoice is not null then
    v_blockers:=array_append(v_blockers,'Ya está facturado'||coalesce(' en '||v_invoice,'')||': anulá la factura antes de reabrirlo');
  end if;

  if s.remito_id is not null then select * into r from public.remitos where remito_id=s.remito_id; end if;
  v_signed:=r.remito_id is not null and r.status='firmado' and r.firmado_at is not null and r.firma_imagen_url is not null;

  -- Estado antes de cerrarse: el último evento que lo llevó al estado actual.
  select e.from_status into v_prior from public.operator_service_events e
  where e.service_id=p_service_id and e.to_status=s.status and e.from_status is not null and e.from_status<>e.to_status
  order by e.created_at desc limit 1;
  if v_prior is null then v_prior:=case when s.arrived_at is not null then 'at_origin' when exists(select 1 from public.operator_service_assignments a where a.service_id=p_service_id) then 'assigned' else 'pending' end; end if;
  if v_prior in ('en_route','loaded','at_destination') then v_prior:='assigned'; end if;

  if v_prior='completed' then
    v_target:='completed';
    if v_role<>'administracion' then v_blockers:=array_append(v_blockers,'Lo anuló Administración desde Facturación: solo Administración puede reabrirlo'); end if;
  elsif v_signed then
    v_target:='at_origin';
  else
    v_target:=v_prior;
  end if;

  if v_target in ('assigned','at_origin') and not v_third then
    select a.driver_id,a.truck_id into v_driver,v_truck from public.operator_service_assignments a
    where a.service_id=p_service_id order by a.assignment_sequence desc limit 1;
    if (v_driver is null or v_truck is null) and not v_signed then v_target:='pending'; v_driver:=null; v_truck:=null; end if;
  end if;

  v_doc:=case when v_target='completed' then s.document_status
              when v_signed then 'submitted'
              when r.remito_id is not null and r.status='pendiente' then 'draft'
              else 'not_started' end;
  v_remito_action:=case when v_target='completed' then 'keep'
                        when v_signed then 'review'
                        when r.remito_id is not null and r.status='pendiente' then 'pending'
                        when r.remito_id is not null then 'annulled'
                        else 'none' end;

  return jsonb_build_object(
    'service_id',s.service_id,'service_number',s.service_number,'service_order_number',s.service_order_number,
    'status',s.status,'allowed',cardinality(v_blockers)=0,'blockers',to_jsonb(v_blockers),
    'target_status',v_target,'prior_status',v_prior,'third_party',v_third,
    'driver_id',v_driver,'truck_id',v_truck,
    'driver_name',(select u.full_name from public.users u where u.user_id=v_driver),
    'truck_label',(select coalesce(t.numero_interno,t.plate) from public.trucks t where t.truck_id=v_truck),
    'remito_action',v_remito_action,'remito_number',r.nro_remito,'document_status',v_doc,
    'leaves_billing',s.status='completed' and v_target<>'completed' and s.billing_status in ('pending','reviewed'),
    'billing_reviewed',s.billing_status='reviewed',
    'returns_to_billing',v_target='completed'
  );
end
$function$;

revoke all on function app_private.operator_service_reopen_plan_v1(uuid) from public, anon, authenticated;

create or replace function public.get_operator_service_reopen_preview_v1(p_service_id uuid)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
begin
  if auth.uid() is null or coalesce(app_private.current_auxilios_role(),'') not in ('operador','administracion') then
    raise exception 'Solo Operador o Administración puede reabrir servicios';
  end if;
  return app_private.operator_service_reopen_plan_v1(p_service_id);
end
$function$;

revoke all on function public.get_operator_service_reopen_preview_v1(uuid) from public, anon;
grant execute on function public.get_operator_service_reopen_preview_v1(uuid) to authenticated;

-- 4) Reabrir.
create or replace function public.reopen_operator_service_v1(p_service_id uuid, p_reason text default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  uid uuid:=auth.uid();
  v_role text:=coalesce(app_private.current_auxilios_role(),'');
  s public.operator_services%rowtype;
  p jsonb; v_target text; v_driver uuid; v_truck integer;
  v_reason text:=nullif(btrim(coalesce(p_reason,'')),'');
  restored boolean:=true; note text; q jsonb; v_amount numeric; v_from text; v_billing text;
begin
  if uid is null or v_role not in ('operador','administracion') then raise exception 'Solo Operador o Administración puede reabrir servicios'; end if;
  select * into s from public.operator_services where service_id=p_service_id for update;
  if not found then raise exception 'Servicio inexistente'; end if;
  p:=app_private.operator_service_reopen_plan_v1(p_service_id);
  if not (p->>'allowed')::boolean then raise exception '%',p->'blockers'->>0; end if;
  v_target:=p->>'target_status'; v_driver:=nullif(p->>'driver_id','')::uuid; v_truck:=nullif(p->>'truck_id','')::integer;
  v_from:=s.status; v_billing:=s.billing_status;

  -- Sale de Facturación: queda registrado como una revisión (igual que «Revertir Facturación»).
  if (p->>'leaves_billing')::boolean then
    begin q:=app_private.calculate_operator_service_billing_quote_v2(p_service_id);v_amount:=coalesce((q->>'current_company_amount')::numeric,s.company_estimated_total,0);
    exception when others then q:='{}'::jsonb;v_amount:=coalesce(s.company_estimated_total,0); end;
    insert into public.operator_service_billing_revisions(service_id,billing_status,previous_company_amount,company_amount,currency,quote_snapshot,rate_card_id,rate_card_version,reason)
    values(p_service_id,'excluded',v_amount,v_amount,coalesce(q->>'currency',s.currency,'ARS'),q,nullif(q->>'rate_card_id','')::uuid,nullif(q->>'rate_card_version','')::integer,
      'Servicio reabierto: '||coalesce(v_reason,'sin motivo'));
  end if;

  perform set_config('app.phase3_bridge','1',true);
  perform set_config('app.service_reopen','1',true);
  perform set_config('app.assignment_reason','service_reopened',true);
  perform set_config('app.assignment_notes',v_reason,true);

  if v_target='completed' then
    -- Anulado desde Facturación: vuelve a Finalizado (el trigger lo deja pendiente de facturar).
    update public.operator_services set status='completed',cancellation_reason_code=null,cancellation_reason_detail=null,cancellation_reason=null,updated_by=uid
    where service_id=p_service_id returning * into s;
  else
    update public.operator_services set status=v_target,
      completed_at=null,billing_status='not_ready',
      cancellation_reason_code=null,cancellation_reason_detail=null,cancellation_reason=null,
      document_status=p->>'document_status',
      administrative_review_status=case when p->>'remito_action'='review' then 'pending' else administrative_review_status end,
      arrived_at=case when v_target='at_origin' then coalesce(arrived_at,now()) else null end,
      arrived_by=case when v_target='at_origin' then arrived_by else null end,
      updated_by=uid
    where service_id=p_service_id;

    if v_driver is not null and v_truck is not null then
      begin
        update public.operator_services set assigned_driver_id=v_driver,assigned_truck_id=v_truck where service_id=p_service_id;
      exception when others then
        restored:=false; note:=sqlerrm;
      end;
    end if;

    if not restored and p->>'remito_action'<>'review' then
      -- El chofer o el móvil ya no están libres: queda Sin asignar (como «Quitar asignación»).
      update public.remitos set status='anulado' where remito_id=s.remito_id and status='pendiente';
      update public.operator_services set status='pending',arrived_at=null,arrived_by=null,trip_id=null,
        remito_id=case when p->>'remito_action'='pending' then null else remito_id end,document_status='not_started'
      where service_id=p_service_id;
    elsif restored and v_driver is not null and p->>'remito_action'<>'review' and s.trip_id is not null then
      -- Sigue en curso con el mismo chofer: su viaje vuelve a quedar abierto.
      update public.trips set fecha_hora_fin=null where trip_id=s.trip_id;
    end if;
    select * into s from public.operator_services where service_id=p_service_id;
  end if;

  insert into public.operator_service_events(service_id,event_type,from_status,to_status,notes,created_by,details)
  values(p_service_id,'service_reopened',v_from,s.status,
    concat_ws(' · ',case when v_from='cancelled' then 'Anulación quitada' else 'Finalizado quitado' end,v_reason,case when not restored then 'Sin chofer ni móvil: '||note end),uid,
    jsonb_build_object('reason',v_reason,'previous_billing_status',v_billing,'resources_restored',restored and v_driver is not null,
      'remito_action',p->>'remito_action','actor_role',v_role));

  return jsonb_build_object('service_id',s.service_id,'status',s.status,'document_status',s.document_status,'billing_status',s.billing_status,
    'resources_restored',restored and s.assigned_driver_id is not null,'resources_note',note,'remito_action',p->>'remito_action',
    'driver_name',p->>'driver_name','truck_label',p->>'truck_label');
end
$function$;

revoke all on function public.reopen_operator_service_v1(uuid,text) from public, anon;
grant execute on function public.reopen_operator_service_v1(uuid,text) to authenticated;
