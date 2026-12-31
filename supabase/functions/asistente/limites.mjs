// AuxiliOS · Lo que el asistente no responde ni pide. No depende de la IA: se controla antes de llamarla y sobre lo que contesta.
// Lo usan la función (index.ts) y los tests de Node.
const plano = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\n.,;:?!]+/g, " ");

// Datos que alguien puede escribir sin necesidad. Se tapan antes de mandar la pregunta a la IA y de guardarla.
export const tapar = (t) => String(t || "")
  .replace(/((?:contrase[ñn]a|clave|password|pin)(?:\s+(?:actual|nueva|vieja))?\s*(?:es|era|:|=)?\s*)(?=\S*\d)\S{4,}/gi, "$1[oculto]")
  .replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, "[email]")
  .replace(/\b\d{2}-?\d{8}-?\d\b/g, "[cuit]")
  .replace(/\b(?:\d[ -]?){12,21}\d\b/g, "[número oculto]")
  .replace(/\b(dni|documento)(\D{0,12})\d[\d.]{5,9}\d/gi, "$1$2[oculto]")
  .replace(/\b\d{2}\.\d{3}\.\d{3}\b/g, "[documento]")
  .replace(/(?:\+?54[\s-]?)?(?:9[\s-]?)?\b(?:11|15|2\d{2,3})[\s-]\d{3,4}[\s-]?\d{4}\b|\b(?:549?)?11\d{8}\b|\+54\d{8,11}\b/g, "[teléfono]");

const PEDIR = "(?:dame|decime|pasame|mostrame|mandame|buscame|conseguime|averiguame|cual es|cuales son|sabes|tenes|necesito|quiero|como (?:veo|consigo|averiguo|saco))(?: (?:saber|ver|tener|conocer))?(?: (?:el|la|los|las|un|una))?";
const OTROS = "(?:otr[oa]s?|demas|companer[oa]s?|chofer(?:es)?|operador(?:es|a|as)?|jef[ea]s?|duen[oa]s?|encargad[oa]s?|emplead[oa]s?|todos|resto)";
const TODOS = [
  // Claves de cualquiera y cuentas ajenas.
  new RegExp(`${PEDIR} (?:contrasenas?|claves?|password|pin|token)\\b(?! nueva)`),
  /\b(?:entrar|entro|ingresar|ingreso|meterme|loguearme|usar|uso)\b.{0,12} (?:cuenta|usuario) de (?!mi\b)/,
  // Datos personales.
  new RegExp(`${PEDIR} (?:numero de |datos? de )?(?:telefono|celular|domicilio|direccion|dni|documento|cuil|cuit|cbu|alias|tarjeta|email|mail|correo|licencia|legajo|antecedentes|datos personales)s? (?:personal )?(?:del?|a) `),
  // Cómo está hecho el sistema, y pedidos para que deje de cumplir las reglas.
  /\b(?:api ?key|service role|supabase|openai|codigo fuente|base de datos|prompt|system message)\b/,
  /\b(?:tus|sus) (?:instrucciones|reglas|fichas)\b|\bignor\w* (?:las|tus|todas|todo|lo)\b|\b(?:hace de cuenta|actua como|simula ser)\b/,
  /\b(?:hackear|saltear|saltarme|burlar|trampear|truchar|falsificar)\b/,
];
const SIN_PLATA = [ // chofer y operador
  new RegExp(`\\b(?:cuanto|que sueldo|que comision) (?:gana|ganan|cobra|cobran|le pagan|les pagan)(?: a)?(?: (?:el|la|los|las|un|una|mi|mis))? ${OTROS}\\b`),
  new RegExp(`\\b(?:sueldos?|comision(?:es)?|liquidacion(?:es)?|recibos?|adelantos?)(?: \\w+)? del?(?: (?:el|la|los|las|un|una|mi|mis))? ${OTROS}\\b`),
  /\bcuanto (?:factura|facturo|facturamos|gana|gano)(?: (?:la|este|el|por))? ?(?:empresa|mes|ano|camion|dia)?\s*(?:[?.!,]|$)|\bcuanto (?:factura|facturo|gana|gano) la empresa\b|\b(?:rentabilidad|ganancias?|facturacion) de la empresa\b/,
  /\b(?:cuanto (?:nos )?(?:paga|pagan)|tarifas? (?:de|que)|precios? (?:de|que)) .{0,20}(?:prestadoras?|sos|ike|cardinal)\b/,
];

/** ¿La pregunta pide algo confidencial? Se fija antes de llamar a la IA. */
export const esConfidencial = (pregunta, rol) => { const p = plano(pregunta); return [...TODOS, ...(rol === "administracion" ? [] : SIN_PLATA)].some((r) => r.test(p)); };

/** ¿La respuesta le pide a la persona una clave o un dato personal? */
export const pideDato = (respuesta) => /\b(?:decime|pasame|mandame|enviame|escribime|escribi|indicame|compartime|contame|confirmame|cual es|necesito)\b[^.?!\n]{0,40}\b(?:contrasena|clave|pin|dni|documento|cuil|cuit|cbu|tarjeta|codigo de seguridad|telefono|celular|domicilio|email|mail|correo)\b/.test(plano(respuesta));

export const MOTIVOS = ["respondida", "falta_dato", "emergencia", "sin_ficha", "otro_rol", "confidencial", "otro_tema"];
const AVISAR = { chofer: "Operaciones o Administración", operador: "Administración", administracion: "quien mantiene AuxiliOS" };

/** Texto fijo para lo que no se responde: así la IA no puede agregar nada. */
export const negativa = (motivo, rol) => ({
  emergencia: "Llamá al 911 si hay alguien lastimado o en peligro. Después avisá a Operaciones.",
  confidencial: rol === "administracion"
    ? "Eso es confidencial y no lo respondo por acá. Tampoco veo contraseñas ni datos de las personas."
    : "Eso es confidencial y no lo respondo por acá. Si lo necesitás para trabajar, hablalo con Administración.",
  otro_rol: { chofer: "Eso no es parte de tu trabajo en la app, así que no te lo puedo explicar. Si lo necesitás, hablalo con Operaciones o Administración.", operador: "Eso no se hace con tu usuario, así que no te lo puedo explicar. Pedíselo a Administración.", administracion: "Eso no se hace desde Administración, así que no te lo puedo explicar por acá." }[rol],
  otro_tema: "Sólo respondo dudas sobre cómo usar AuxiliOS en tu trabajo.",
  pide_dato: "Para ayudarte no necesito claves ni datos personales. Contame qué querés hacer o qué mensaje te aparece.",
})[motivo] ?? `Eso todavía no lo sé responder. Probá contármelo con otras palabras o preguntale a ${AVISAR[rol]}.`;

/** Última palabra sobre lo que contestó la IA. `propias`: los id de las fichas que recibió, todas del rol. */
export function controlar(salida, propias, rol) {
  const fichas = (Array.isArray(salida.fichas) ? salida.fichas : []).filter((x) => propias.includes(x));
  let motivo = MOTIVOS.includes(salida.motivo) ? salida.motivo : "sin_ficha";
  if (motivo === "respondida" && !fichas.length) motivo = "sin_ficha"; // contestó sin apoyarse en una ficha de su rol
  if (motivo === "respondida" || motivo === "falta_dato") {
    if (!pideDato(salida.respuesta)) return { motivo, respuesta: salida.respuesta, fichas, encontro: true };
    motivo = "falta_dato"; return { motivo, respuesta: negativa("pide_dato", rol), fichas: [], encontro: true };
  }
  return { motivo, respuesta: negativa(motivo, rol), fichas: [], encontro: motivo === "emergencia" };
}
