-- Tipos de móvil: de plancha / percha / asistencia / pesado a cuatro tipos.
--
--   grua    Grúas                        (antes plancha y percha)
--   pickup  Pickups                      (antes asistencia)
--   pesado  Pesados                      (igual)
--   uml     Móviles de mecánica ligera   (nuevo)
--
-- trucks.tipo_equipo es texto libre (sin CHECK), así que alcanza con renombrar.
-- Primero se mueve la configuración de planes base por tipo y recién después los
-- móviles, para que el trigger que reasigna planes al cambiar de tipo encuentre
-- los planes del tipo nuevo y nadie quede sin ellos. Se puede correr más de una vez.

do $$
declare
  v_map constant jsonb := '{"plancha":"grua","percha":"grua","asistencia":"pickup","grua_pesada":"pesado"}'::jsonb;
  v_old text;
  v_new text;
begin
  for v_old, v_new in select k, v_map ->> k from jsonb_object_keys(v_map) k loop
    -- Planes base del tipo viejo pasan al nuevo; los que ya estaban no se duplican.
    insert into public.truck_type_plans (tipo_equipo, master_plan_id)
    select v_new, b.master_plan_id from public.truck_type_plans b where b.tipo_equipo = v_old
    on conflict (tipo_equipo, master_plan_id) do nothing;
    delete from public.truck_type_plans where tipo_equipo = v_old;
    -- Móviles del tipo viejo.
    update public.trucks set tipo_equipo = v_new where tipo_equipo = v_old;
  end loop;
end
$$;

comment on column public.trucks.tipo_equipo is 'Tipo de móvil: grua | pickup | pesado | uml. Define la imagen que se muestra y los planes base.';
