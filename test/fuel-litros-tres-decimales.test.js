// Los litros se guardan con tres decimales para que el total dé lo mismo que el ticket.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const leer = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('la migración guarda tres decimales, conserva las cargas viejas y los permisos', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await db.exec(`
    create role authenticated;
    create table public.fuel_records (
      fuel_id serial primary key, fuel_date date,
      liters numeric(8,2) not null constraint fuel_records_liters_check check (liters > 0),
      price_per_liter numeric(10,2) not null,
      total_cost numeric(12,2) generated always as (liters * price_per_liter) stored
    );
    grant select, insert on public.fuel_records to authenticated;
    grant usage on sequence public.fuel_records_fuel_id_seq to authenticated;
    insert into public.fuel_records(liters, price_per_liter) values (53.164, 2709), (41, 2719), (57.33, 2649);
  `);
  await db.exec(leer('migrations/20261229160000_fuel_liters_tres_decimales_v1.sql'));
  await db.exec('set role authenticated');
  await db.exec('insert into public.fuel_records(liters, price_per_liter) values (53.164, 2709), (68.182, 2679), (58.038, 2719)');
  const { rows } = await db.query('select liters::float8 l, total_cost::float8 t from public.fuel_records order by fuel_id');
  assert.deepEqual(rows.slice(0, 3), [{ l: 53.16, t: 144010.44 }, { l: 41, t: 111479 }, { l: 57.33, t: 151867.17 }]);
  // Totales impresos en los tickets reales 723, 728 y 721.
  assert.deepEqual(rows.slice(3), [{ l: 53.164, t: 144021.28 }, { l: 68.182, t: 182659.58 }, { l: 58.038, t: 157805.32 }]);
  await assert.rejects(db.query('insert into public.fuel_records(liters, price_per_liter) values (0, 2709)'));
  await db.close();
});

test('la pantalla de corregir una carga muestra los tres decimales y no inventa un cambio', () => {
  const src = leer('fuel-tickets-v1.js');
  assert.doesNotMatch(src, /numText\((orig|v)\.liters\)/);
  assert.match(src, /Math\.abs\(v\.liters - orig\.liters\) < 0\.0005/); // 53,16 → 53,164 es un cambio
  assert.match(src, /name="liters"[^>]*value="' \+ esc\(litrosText\(orig\.liters\)\)/);
});
