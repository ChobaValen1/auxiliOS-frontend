'use strict';
/* Paquete para la Chrome Web Store: la extensión tal cual, sin la dirección de prueba de Vercel.
   Uso: node scripts/extension-tienda.cjs <carpeta de salida> [versión]   (ej.: 1.0.0) */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ORIGEN = path.join(__dirname, '..', 'extension-pedidos');

function manifestDeTienda(m, version) {
  const r = structuredClone(m);
  if (version) r.version = version;
  for (const s of r.content_scripts) s.matches = s.matches.filter(u => !/-git-[^/]*\.vercel\.app/.test(u));
  if (!/^\d+(\.\d+){1,3}$/.test(r.version)) throw new Error('Versión inválida: ' + r.version);
  if (r.description.length > 132) throw new Error('La descripción pasa los 132 caracteres que admite la tienda');
  if (r.content_scripts.some(s => !s.matches.length)) throw new Error('Un script quedó sin dirección');
  return r;
}

function armar(salida, version) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ext-tienda-'));
  try {
    fs.cpSync(ORIGEN, tmp, { recursive: true });
    const m = manifestDeTienda(JSON.parse(fs.readFileSync(path.join(ORIGEN, 'manifest.json'), 'utf8')), version);
    fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(m, null, 2) + '\n');
    fs.mkdirSync(salida, { recursive: true });
    const zip = path.resolve(salida, `auxilios-pedidos-entrantes-tienda-v${m.version}.zip`);
    fs.rmSync(zip, { force: true });
    execFileSync('zip', ['-X', '-q', zip, ...fs.readdirSync(tmp).sort()], { cwd: tmp });
    return zip;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

module.exports = { manifestDeTienda, armar };
if (require.main === module) {
  if (!process.argv[2]) { console.error('Falta la carpeta de salida'); process.exit(1); }
  console.log(armar(process.argv[2], process.argv[3]));
}
