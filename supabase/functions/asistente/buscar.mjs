// AuxiliOS · Busca en las fichas las que sirven para una pregunta. Lo usan la función (index.ts) y los tests de Node.
import { FICHAS } from "./fichas.mjs";

const VACIAS = new Set("a al algo ante ahi asi aca como con cuando de del dice donde el ella en entre era es ese esta este esto estoy fue ha hace hacer hago hay la las le les lo los me mi mis muy ni nos o para pero por porque puedo puede que quiero se si sin sobre son su sus tambien te tengo tiene tu un una uno unos y ya yo".split(" "));
// Recorta plural, género y verbo: «cargas», «cargar» y «cargué» quedan en «carg».
const raiz = (p) => p.length < 5 ? p : p.replace(/(aciones|acion|iendo|ando|aron|ieron|adas|ados|ada|ado|idas|idos|ida|ido|amos|emos|arlo|arla|erlo|irlo|ar|er|ir|as|es|os|an|en|a|e|o|s)$/, "").slice(0, 8);
export const palabras = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g)?.filter((p) => p.length > 1 && !VACIAS.has(p)).map(raiz) ?? [];

// Supervisión y Facturación hoy no tienen usuarios: ven lo del operador.
export const rolDe = (nombre) => ({ chofer: "chofer", administracion: "administracion", operador: "operador", supervision: "operador", facturacion: "operador" })[String(nombre || "").toLowerCase()] ?? null;

/** Fichas del rol, de la más parecida a la menos. puntaje 0: no comparte ninguna palabra. */
export function buscar(pregunta, rol, fichas = FICHAS) {
  const propias = fichas.filter((x) => x.roles.includes(rol)).map((x) => ({ x, t: new Set(palabras(x.titulo)), c: new Set(palabras(x.claves)), d: new Set(palabras(x.texto)) }));
  const q = [...new Set(palabras(pregunta))];
  // Una palabra que está en pocas fichas pesa más que una que está en todas («jornada»).
  const peso = Object.fromEntries(q.map((p) => [p, Math.log(1 + propias.length / (1 + propias.filter((f) => f.t.has(p) || f.c.has(p) || f.d.has(p)).length))]));
  return propias.map(({ x, t, c, d }) => ({ ...x, puntaje: q.reduce((s, p) => s + peso[p] * ((t.has(p) ? 3 : 0) + (c.has(p) ? 2 : 0) + (d.has(p) ? 1 : 0)), 0) }))
    .sort((a, b) => b.puntaje - a.puntaje);
}

/** La ficha que se puede mostrar sin la IA: parecida de verdad y bastante más que la segunda. Si no, null. */
export const sinIA = ([a, b]) => a?.puntaje >= 7 && a.puntaje >= (b?.puntaje ?? 0) * 1.25 ? a : null;
