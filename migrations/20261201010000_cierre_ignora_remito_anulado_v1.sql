-- Error 400 al finalizar un servicio sin remito (Estado › Finalizar):
-- «Revisá y finalizá el remito firmado desde Revisión y cierre».
-- Caso real: SRV-20261130-01534. El chofer firmó un remito, Operaciones pidió reemplazo
-- (peajes) y el remito quedó 'anulado', pero conserva firmado_at y la firma. El servicio
-- quedó sin remito (remito_id null, document_status 'not_started') y la pantalla ofrece
-- «Cierre sin remito firmado», pero transition_operator_service_v2('finalize') contaba
-- ese remito anulado como firmado y no dejaba cerrar por ningún lado.
-- Arreglo: el control de remito firmado ignora los remitos anulados. Nada más cambia.
do $migration$
declare d text; d2 text;
begin
  d := pg_get_functiondef('public.transition_operator_service_v2(uuid,text,text,text)'::regprocedure);
  d2 := replace(d,
    'where r.operator_service_id=p_service_id and (r.status in',
    'where r.operator_service_id=p_service_id and r.status<>''anulado'' and (r.status in');
  if d2 = d then
    if position('r.status<>''anulado''' in d) > 0 then return; end if;  -- ya aplicada
    raise exception 'transition_operator_service_v2 cambió: no se encontró el control a corregir';
  end if;
  execute d2;
end
$migration$;
