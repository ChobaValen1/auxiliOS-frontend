// AuxiliOS · Qué se acepta de lo que leyó la IA en un ticket de combustible.
// La IA tiene que copiar el renglón impreso de donde saca cada dato. Acá se descarta todo dato sin renglón que lo
// respalde y lo que ese tipo de comprobante no trae: es preferible un campo vacío a uno inventado.
// Lo usan la función (index.ts) y los tests de Node.

/* Tipos vistos en los tickets reales:
   ypf_ruta       Remito «YPF EN RUTA». Trae fecha, patente, litros y un km que tipea el playero. NO trae precio ni total.
   edenred_shell  «COMPROBANTE DE OPERACION ONLINE». Trae todo: litros, precio, total y «KILOMETRAJE actual».
   factura        Factura A o B. Trae litros, precio y total, sin km. En la A el precio impreso es sin impuestos.
   otro           Cualquier otro comprobante. */
export const TIPOS = ["ypf_ruta", "edenred_shell", "factura", "otro"];
const METODOS = ["efectivo", "transferencia", "tarjeta"];

const dato = {
  type: "object",
  additionalProperties: false,
  required: ["valor", "renglon"],
  properties: { valor: { type: ["string", "null"] }, renglon: { type: ["string", "null"] } },
};
export const ESQUEMA = {
  name: "ticket_combustible",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["tipo", "cliente", "vencimiento", "litros", "precio_por_litro", "total", "km", "estacion", "fecha", "patente", "metodo_pago", "confianza"],
    properties: {
      tipo: { type: "string", enum: TIPOS },
      cliente: { type: ["string", "null"] },
      vencimiento: { type: ["string", "null"] },
      litros: dato, precio_por_litro: dato, total: dato, km: dato, estacion: dato, fecha: dato, patente: dato, metodo_pago: dato,
      confianza: { type: "number" },
    },
  },
};

const limpio = (v) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const digitos = (v) => limpio(v).replace(/\D/g, "");
const letras = (v) => limpio(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/* El número tiene que estar, entero, en el renglón copiado. */
function numero(campo) {
  const valor = limpio(campo?.valor), renglon = limpio(campo?.renglon), d = digitos(valor);
  if (!d || valor.length > 40) return null;
  const impresos = (renglon.match(/\d[\d.,]*/g) || []).map(digitos);
  return impresos.includes(d) ? valor : null;
}

function kilometros(campo) {
  const valor = numero(campo), r = limpio(campo?.renglon);
  if (!valor || !/\bkm\b|kil[oó]m|od[oó]m/i.test(r)) return null;
  // El km de la ruta en la dirección, el rendimiento y el kilometraje de la carga anterior no son el odómetro.
  if (/ruta|autopista|ascend|descend|anterior|rendim|km\s*\/\s*l/i.test(r)) return null;
  return valor;
}

/* La fecha sale del renglón impreso, no de lo que diga la IA. Nunca es la de un vencimiento o inicio de actividades. */
function fechaDe(texto) {
  const m = /(?:^|\D)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(texto);
  if (!m) return null;
  const dia = +m[1], mes = +m[2], anio = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  if (f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== dia) return null;
  return f.toISOString().slice(0, 10);
}
function fechaOperacion(campo, vencimiento) {
  const r = limpio(campo?.renglon);
  if (!r || /v(en)?c?to\b|venc|\bini|\bact\b|c\.?a\.?[ie]\b/i.test(r)) return null;
  const fecha = fechaDe(r);
  if (!fecha) return null;
  const conHora = /\d{1,2}:\d{2}/.test(r);
  if (!conHora && fecha === fechaDe(limpio(vencimiento))) return null;
  return fecha;
}

function patenteDe(campo) {
  const p = letras(campo?.valor);
  if (!/^([A-Z]{3}\d{3}|[A-Z]{2}\d{3}[A-Z]{2})$/.test(p)) return null;
  return letras(campo?.renglon).includes(p) ? p : null;
}

function parecidos(a, b) {
  const pares = (s) => { const o = new Set(); for (let i = 0; i < s.length - 1; i++) o.add(s.slice(i, i + 2)); return o; };
  const x = pares(letras(a)), y = pares(letras(b));
  if (!x.size || !y.size) return false;
  let n = 0; x.forEach((p) => { if (y.has(p)) n++; });
  return (2 * n) / (x.size + y.size) > 0.5;
}
function estacionDe(campo, tipo, cliente) {
  const marca = tipo === "ypf_ruta" ? "YPF" : tipo === "edenred_shell" ? "Shell" : null;
  const v = limpio(campo?.valor), r = letras(campo?.renglon);
  const sirve = v.length >= 3 && v.length <= 80 && /[a-z]/i.test(v) && r.includes(letras(v))
    && !/posnet|mercado\s*pa|edenred|fiserv|comprobante|documento|en ruta/i.test(v)
    && !(tipo === "ypf_ruta" && /^[yv]pf\b/i.test(v)) // encabezado de YPF, no la estación
    && !parecidos(v, cliente);
  if (!sirve) return marca;
  return tipo === "ypf_ruta" ? `YPF · ${v}` : v;
}

/* Devuelve lo que la app puede cargar y la lista de campos que se dejaron vacíos. */
export function verificarTicket(leido) {
  const l = leido && typeof leido === "object" ? leido : {};
  const tipo = TIPOS.includes(l.tipo) ? l.tipo : "otro";
  const sinPrecio = tipo === "ypf_ruta";
  const conFlota = tipo === "ypf_ruta" || tipo === "edenred_shell";
  const metodo = limpio(l.metodo_pago?.valor).toLowerCase();
  const out = {
    tipo,
    litros: numero(l.litros),
    precio_por_litro: sinPrecio ? null : numero(l.precio_por_litro),
    total: sinPrecio ? null : numero(l.total),
    km: tipo === "factura" ? null : kilometros(l.km),
    estacion: estacionDe(l.estacion, tipo, l.cliente),
    fecha: fechaOperacion(l.fecha, l.vencimiento),
    patente: patenteDe(l.patente),
    metodo_pago: !conFlota && METODOS.includes(metodo) && limpio(l.metodo_pago?.renglon) ? metodo : null,
    app_pago: tipo === "ypf_ruta" ? "YPF Ruta" : tipo === "edenred_shell" ? "Shell Flota" : null,
    confianza: Number.isFinite(Number(l.confianza)) && l.confianza != null ? Number(l.confianza) : 50,
  };
  const campos = ["litros", "precio_por_litro", "total", "km", "fecha", "patente"];
  out.descartados = campos.filter((c) => out[c] == null && limpio(l[c]?.valor));
  return out;
}
export const vacio = (v) => ["litros", "precio_por_litro", "total", "km", "fecha", "patente"].every((c) => v[c] == null);
