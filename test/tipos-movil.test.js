const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function catalogo() {
  const win = {};
  vm.runInNewContext(fs.readFileSync('ui/truck-types-v1.js', 'utf8'), { window: win, console });
  return win.AuxTiposMovil;
}
const sql = fs.readFileSync('migrations/20261203150000_tipos_movil_v1.sql', 'utf8');

test('hay cuatro tipos y los códigos viejos se leen como el tipo nuevo', () => {
  const T = catalogo();
  assert.deepEqual(Array.from(T.LISTA, x => x.code), ['grua', 'pickup', 'pesado', 'uml']);
  assert.equal(T.code('plancha'), 'grua');
  assert.equal(T.code('percha'), 'grua');
  assert.equal(T.code('Asistencia'), 'pickup');
  assert.equal(T.label('plancha'), 'Grúas');
  assert.equal(T.label('uml'), 'Móviles de mecánica ligera');
  assert.equal(T.label(null), 'Sin tipo');
});

test('cada móvil muestra su foto propia o, si no tiene, la imagen de su tipo', () => {
  const T = catalogo();
  assert.equal(T.imagen('grua', null), '/ui/trucks/grua.jpg');
  assert.equal(T.imagen('asistencia', ''), '/ui/trucks/pickup.jpg');
  assert.equal(T.imagen('uml'), '/ui/trucks/uml.jpg');
  assert.equal(T.imagen('pesado'), '/ui/trucks/grua.jpg'); // hasta tener la imagen de Pesados
  assert.equal(T.imagen('grua', 'https://x/foto.jpg'), 'https://x/foto.jpg');
  for (const x of T.LISTA) if (x.img) assert.ok(fs.existsSync(x.img.slice(1)), x.img);
});

test('el alta arma las tarjetas desde el catálogo y arranca en Grúas', () => {
  const T = catalogo();
  const html = T.tarjetas('_nvElegirTipo');
  assert.equal((html.match(/data-nv-tipo=/g) || []).length, 4);
  assert.match(html, /Móviles de mecánica ligera/);
  const index = fs.readFileSync('Index.html', 'utf8');
  assert.match(index, /id="nv-tipo" value="grua"/);
  assert.match(index, /ui\/truck-types-v1\.js\?v=[^"]+" defer><\/script>\s*<script src="sigma\.js/);
});

test('la migración mueve los planes por tipo antes que los móviles', () => {
  assert.match(sql, /"plancha":"grua","percha":"grua","asistencia":"pickup"/);
  assert.ok(sql.indexOf('insert into public.truck_type_plans') < sql.indexOf('update public.trucks'));
  assert.match(sql, /on conflict \(tipo_equipo, master_plan_id\) do nothing/);
  assert.doesNotMatch(sql, /delete from public\.trucks|drop table/i);
});
