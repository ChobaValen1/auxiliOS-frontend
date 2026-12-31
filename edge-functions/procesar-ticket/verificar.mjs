// AuxiliOS · Qué se acepta de lo que leyó la IA en un ticket de combustible.
// La IA tiene que copiar el renglón impreso de donde saca cada dato. Acá se descarta todo dato sin renglón que lo
// respalde y lo que ese tipo de comprobante no trae: es preferible un campo vacío a uno inventado.
// Lo usan la función (index.ts) y los tests de Node.

/* Tipos vistos en los tickets reales:
   ypf_ruta       Remito «YPF EN RUTA». Trae fecha, patente, litros y un km que tipea el playero. NO trae precio ni total.
   edenred_shell  «COMPROBANTE DE OPERACION ONLINE». Trae litros, precio y total.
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
    required: ["tipo", "cliente", "vencimiento", "litros", "precio_por_litro", "total", "estacion", "fecha", "patente", "metodo_pago", "confianza"],
    properties: {
      tipo: { type: "string", enum: TIPOS },
      cliente: { type: ["string", "null"] },
      vencimiento: { type: ["string", "null"] },
      litros: dato, precio_por_litro: dato, total: dato, estacion: dato, fecha: dato, patente: dato, metodo_pago: dato,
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

/* Litros × precio tiene que dar el total. Con eso se sabe qué separador es de miles y cuál de decimales aunque la IA
   los confunda («2.749000», «146.576.68»), y se nota si tomó el número de otro renglón. */
const PRECIO = [500, 20000], LITROS = [1, 1500];
const entre = (n, [min, max]) => n >= min && n <= max;
/* dec: cuántos decimales imprime ese dato, para cuando la IA se comió el separador. */
function lecturas(texto, dec) {
  const d = digitos(texto);
  if (!d) return [];
  const cola = /[.,](\d+)$/.exec(limpio(texto)), n = Number(d);
  const literales = !cola ? [n] : cola[1].length === 3 ? [n / 1000, n] : [n / 10 ** cola[1].length]; // de miles sólo con tres cifras detrás
  // Sólo se prueban otros lugares si falta un separador: probar siempre haría dar la cuenta por casualidad.
  const otras = (cola && cola[1].length <= dec ? [] : [1, 2, 3, 4]).map((k) => ({ v: n / 10 ** k, costo: k === dec ? 2 : 3 })).filter((x) => !literales.includes(x.v));
  return [...literales.map((v, i) => ({ v, costo: i })), ...otras];
}
function cuenta(litros, precio, total) {
  let mejor = null;
  // La IA a veces cruza litros con precio: se prueba también al revés.
  for (const [a, b, extra] of [[litros, precio, 0], [precio, litros, 4]])
    for (const l of lecturas(a, 3)) if (entre(l.v, LITROS))
      for (const p of lecturas(b, 4)) if (entre(p.v, PRECIO))
        for (const t of lecturas(total, 2)) {
          if (Math.abs(l.v * p.v - t.v) / t.v > 0.0005) continue;
          const costo = extra + l.costo + p.costo + t.costo;
          if (!mejor || costo < mejor.costo) mejor = { litros: l.v, precio: p.v, total: t.v, costo };
        }
  return mejor;
}
/* Litros sin total que los confirme (YPF en Ruta): sólo valen si se leen sin dudas. El surtidor imprime dos o tres
   decimales; si no están, no se adivina dónde van. Tampoco sirve un número de otro renglón ni un ticket poco legible. */
const OTRO_DATO = /\bkm\b|kil[oó]m|remito|patente|c\.?u\.?i\.?t|\bc\.?a\.?[ie]\b|v(en)?c?to\b|saldo|rendim|precio|\btotal\b|\$/i;
function litrosSolos(campo, confianza) {
  const m = /^(\d{1,4})[.,](\d{2,3})$/.exec(numero(campo) || "");
  if (!m || OTRO_DATO.test(limpio(campo.renglon)) || !(confianza >= 60)) return null;
  const v = Number(m[1] + "." + m[2]);
  return entre(v, LITROS) ? v : null;
}
const escrito = (n, dec) => {
  if (n == null) return null;
  const [e, f] = n.toFixed(dec).split(".");
  return e.replace(/\B(?=(\d{3})+$)/g, ".") + "," + f;
};
function importes(tipo, l, p, t, solos) {
  if (tipo === "ypf_ruta") return { litros: escrito(solos, 3), precio_por_litro: null, total: null, cierra: solos != null };
  const c = l && p && t ? cuenta(l, p, t) : null;
  if (c) return { litros: escrito(c.litros, 3), precio_por_litro: escrito(c.precio, 2), total: escrito(c.total, 2), cierra: true };
  const nada = { litros: null, precio_por_litro: null, total: null, cierra: false };
  // En la factura A el precio impreso es sin impuestos y la cuenta no da: alcanza con que total ÷ litros sea un precio posible.
  if (tipo === "factura" && l && t) {
    for (const x of lecturas(l)) for (const y of lecturas(t))
      if (x.costo + y.costo === 0 && entre(x.v, LITROS) && entre(y.v / x.v, PRECIO)) {
        const pv = p ? (lecturas(p).find((q) => entre(q.v, PRECIO)) || {}).v : null;
        const razon = pv ? y.v / x.v / pv : 1; // con impuestos sale más caro, nunca más barato ni el doble
        if (razon >= 0.998 && razon < 1.8) return { litros: escrito(x.v, 3), precio_por_litro: escrito(pv, 2), total: escrito(y.v, 2), cierra: true };
      }
  }
  // «otro» puede no traer los tres. Si los trae y no cierran, alguno está mal leído y no se sabe cuál.
  if (tipo === "otro" && l && !(p && t)) return { ...nada, litros: escrito(solos, 3) };
  return nada;
}

/* La fecha sale del renglón impreso, no de lo que diga la IA. Nunca es la de un vencimiento o inicio de actividades. */
function fechaDe(texto) {
  const m = /(?:^|\D)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(texto)
    || /(?:^|\D)(\d{1,2}) (\d{1,2}) (\d{4}|\d{2})(?= \d{1,2}:\d{2})/.exec(texto); // barras borradas, sólo si sigue la hora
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
  let tipo = TIPOS.includes(l.tipo) ? l.tipo : "otro";
  // Con el encabezado de YPF cortado la IA dice «otro»: el número de remito al lado de la fecha lo delata.
  if (tipo === "otro" && /remito\s*n?[°º.:]?\s*\d{4}/i.test(limpio(l.fecha?.renglon))) tipo = "ypf_ruta";
  const conFlota = tipo === "ypf_ruta" || tipo === "edenred_shell";
  const metodo = limpio(l.metodo_pago?.valor).toLowerCase();
  const confianza = l.confianza != null && Number.isFinite(Number(l.confianza)) ? Number(l.confianza) : 50;
  const { cierra, ...plata } = importes(tipo, numero(l.litros), numero(l.precio_por_litro), numero(l.total), litrosSolos(l.litros, confianza));
  const out = {
    tipo,
    ...plata,
    km: null, // vale el odómetro de la jornada: el del ticket lo tipea el playero o es de otro contador
    estacion: estacionDe(l.estacion, tipo, l.cliente),
    fecha: fechaOperacion(l.fecha, l.vencimiento),
    patente: patenteDe(l.patente),
    metodo_pago: !conFlota && METODOS.includes(metodo) && limpio(l.metodo_pago?.renglon) ? metodo : null,
    app_pago: tipo === "ypf_ruta" ? "YPF Ruta" : tipo === "edenred_shell" ? "Shell Flota" : null,
    confianza,
  };
  const campos = ["litros", "precio_por_litro", "total", "fecha", "patente"];
  out.descartados = campos.filter((c) => out[c] == null && limpio(l[c]?.valor));
  out.cierra = cierra;
  return out;
}
export const vacio = (v) => ["litros", "precio_por_litro", "total", "fecha", "patente"].every((c) => v[c] == null);
