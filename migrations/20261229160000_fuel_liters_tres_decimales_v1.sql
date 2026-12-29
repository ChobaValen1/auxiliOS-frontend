-- Combustible: los litros se guardan con tres decimales, como los imprime el surtidor.
-- Con numeric(8,2) «53,164 L» quedaba 53,16 y total_cost (litros × precio) no daba el total del ticket:
-- $144.010,44 en vez de $144.021,28.
-- total_cost es una columna generada y Postgres no deja cambiar el tipo de liters mientras exista: se quita y se vuelve
-- a crear igual, todo en la misma transacción. Ninguna vista, índice ni política depende de ella.
-- Las cargas ya guardadas conservan sus litros y su total. Si algún total cambiara, la migración se cancela.
begin;
set local lock_timeout = '5s';
lock table public.fuel_records in access exclusive mode;

create temp table _fuel_antes on commit drop as select fuel_id, liters, total_cost from public.fuel_records;

alter table public.fuel_records drop column total_cost;
alter table public.fuel_records alter column liters type numeric(9, 3);
alter table public.fuel_records
  add column total_cost numeric(12, 2) generated always as (liters * price_per_liter) stored;

do $$
begin
  if exists (
    select 1 from _fuel_antes a full join public.fuel_records f using (fuel_id)
    where a.liters is distinct from f.liters or a.total_cost is distinct from f.total_cost
  ) then
    raise exception 'El cambio de litros a tres decimales alteró cargas ya guardadas';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
