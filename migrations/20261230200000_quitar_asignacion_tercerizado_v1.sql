-- «Quitar asignación» en un servicio tercerizado no quitaba al tercerizado.
-- Caso real: SRV-20261230-02597 (Castor). transition_operator_service_v2('unassign') sólo liberaba chofer y móvil:
-- el servicio pasaba a PENDIENTE pero seguía como Tercerizada, con el tercerizado y lo que se le paga cargados.
-- La lista lo mostraba a su nombre, se podía finalizar a su favor y al guardar cualquier edición volvía a quedar Asignado.
-- Arreglo: al quitar la asignación se borra el tercerizado (como al pasarlo a Propia en Editar servicio) y la logística
-- vuelve a Propia. Los servicios con chofer propio siguen exactamente igual.
do $migration$
declare d text; d2 text;
begin
  d := pg_get_functiondef('public.transition_operator_service_v2(uuid,text,text,text)'::regprocedure);
  if position('unassign_third_v1' in d) > 0 then return; end if;  -- ya aplicada
  d2 := replace(d, $a$update public.operator_services set status='pending',assigned_driver_id=null,assigned_truck_id=null,trip_id=null,remito_id=null,document_status='not_started' where$a$,
$b$if v_third then /* unassign_third_v1 */
        if exists(select 1 from public.outsourced_service_costs c where c.service_id=p_service_id and c.settlement_id is not null) then raise exception 'Este servicio ya está en una liquidación del tercerizado: no se puede quitar la asignación'; end if;
        update public.outsourced_service_costs set provider_id=null,version_id=null,rate_snapshot=null,breakdown='[]'::jsonb,locality=null,base_amount=0,extras_amount=0,tolls_payable=0,adjustment_amount=0,adjustment_reason=null,total_amount=0,updated_at=now(),updated_by=v_uid where service_id=p_service_id;
      end if;
      update public.operator_services set status='pending',logistics_type=case when v_third then 'own' else logistics_type end,assigned_driver_id=null,assigned_truck_id=null,trip_id=null,remito_id=null,document_status='not_started' where$b$);
  if d2 = d then raise exception 'transition_operator_service_v2 cambió: no se encontró el paso de quitar la asignación'; end if;
  execute d2;
end
$migration$;
