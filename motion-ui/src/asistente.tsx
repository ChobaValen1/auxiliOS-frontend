// AuxiliOS · Chat de la ayuda. El estado y las llamadas están en /asistente-v1.js; acá sólo se dibuja.
// Hay un solo bot: arranca grande en la bienvenida y viaja hasta la respuesta que está armando.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { AnimatePresence, LayoutGroup, MotionConfig, motion, usePresence, useAnimate, type Variants } from "motion/react";

type Bloque = { tipo: "parrafo" | "aviso"; texto: string } | { tipo: "pasos" | "puntos"; desde: number; items: string[] };
type Turno = { k: number; pregunta: string; id?: number | null; respuesta?: string; fuentes?: string[]; temas?: string[]; encontro?: boolean; sirvio?: boolean; error?: string | null };
type Estado = { abierta: boolean; esperando: boolean; charla: Turno[]; ideas: string[] };
type Api = {
  leer(): Estado; oir(f: () => void): () => void; bloques(t: string): Bloque[]; cerrar(): void; nueva(): void;
  preguntar(t: string): boolean; reintentar(k: number): void; votar(k: number, si: boolean): void;
};
type Animo = "saluda" | "piensa" | "listo" | "duda" | "feliz";

const RESORTE = { type: "spring", stiffness: 420, damping: 32 } as const;
const enCelular = () => matchMedia("(max-width: 767px)").matches;
const Icono = ({ n }: { n: string }) => <svg className="ax-icon" aria-hidden="true"><use href={`/ui/icons.svg#${n}`} /></svg>;

/* ── El bot ── */
const CUERPO: Variants = {
  saluda: { rotate: 0, y: 0 },
  piensa: { rotate: [0, -5, -5, 5, 5, 0], y: 0, transition: { duration: 3.2, repeat: Infinity, ease: "easeInOut" } },
  listo: { rotate: 0, y: [0, -9, 0, -3, 0], transition: { duration: 0.55, ease: "easeOut" } },
  duda: { rotate: 9, y: 0, transition: RESORTE },
  feliz: { rotate: [0, -8, 8, -4, 0], y: [0, -14, 0, -8, 0], transition: { duration: 0.8, ease: "easeOut" } },
};
const OJOS: Variants = {
  saluda: { x: 0, y: 0, scaleY: 1 },
  piensa: { x: ["0%", "-3%", "-3%", "3%", "3%", "0%"], y: "-2%", scaleY: 1, transition: { duration: 3.2, repeat: Infinity, ease: "easeInOut" } },
  listo: { x: 0, y: 0, scaleY: 1 },
  duda: { x: 0, y: "1%", scaleY: 0.55 },
  feliz: { x: 0, y: 0, scaleY: [1, 0.3, 0.3, 1], transition: { duration: 1.4, times: [0, 0.15, 0.8, 1] } },
};
const SALUDO = { rotate: [0, -14, 12, -14, 12, 0], transition: { duration: 1.5, ease: "easeInOut" as const } };
const BRAZO: Variants = { saluda: { ...SALUDO, transition: { ...SALUDO.transition, delay: 0.35 } }, piensa: { rotate: 0 }, listo: { rotate: 0 }, duda: { rotate: 10 }, feliz: SALUDO };
const LUZ: Variants = {
  saluda: { opacity: 0 }, listo: { opacity: [1, 0], transition: { duration: 0.8 } }, duda: { opacity: 0 }, feliz: { opacity: [0, 1, 0, 1, 0], transition: { duration: 1 } },
  piensa: { opacity: [0.15, 1, 0.15], transition: { duration: 1.1, repeat: Infinity, ease: "easeInOut" } },
};
function Bot({ animo, grande }: { animo: Animo; grande?: boolean }) {
  return (
    <motion.span layoutId="ayu-bot" transition={{ type: "spring", stiffness: 260, damping: 26 }} className={"ayu-lugar" + (grande ? " es-grande" : "")} aria-hidden="true">
      <motion.span className="ayu-figura" variants={CUERPO} initial={false} animate={animo}>
        <motion.span className="ayu-luz" variants={LUZ} />
        <img src="/assets/ayuda/bot-cuerpo.webp" alt="" />
        <motion.span className="ayu-mirada" variants={OJOS}><img className="ayu-ojos" src="/assets/ayuda/bot-ojos.webp" alt="" /></motion.span>
        <motion.img className="ayu-brazo" variants={BRAZO} src="/assets/ayuda/bot-brazo.webp" alt="" />
      </motion.span>
    </motion.span>
  );
}

/* ── Mientras piensa ── */
const FRASES: [number, string][] = [[0, "Buscando en la guía"], [1800, "Armando la respuesta"], [6500, "Ya casi está"]];
function Pensando() {
  const [i, setI] = useState(0);
  useEffect(() => { const t = FRASES.slice(1).map(([ms], n) => setTimeout(() => setI(n + 1), ms)); return () => t.forEach(clearTimeout); }, []);
  return (
    <span className="ayu-pensando">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={i} className="ayu-brillo" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.2 }}>{FRASES[i][1]}</motion.span>
      </AnimatePresence>
    </span>
  );
}

/* ── La respuesta: entra por partes, en el orden en que se lee ── */
const LISTA: Variants = { fuera: {}, dentro: { transition: { staggerChildren: 0.09, delayChildren: 0.08 } } };
const PARTE: Variants = { fuera: { opacity: 0, y: 12 }, dentro: { opacity: 1, y: 0, transition: RESORTE } };
const conBotones = (t: string): ReactNode[] => t.split(/(«[^»]+»)/).map((p, i) => (p[0] === "«" && i % 2 ? <b key={i}>{p.slice(1, -1)}</b> : p));

/** Los pasos se pueden ir tildando mientras se hacen. */
function Pasos({ items, desde }: { items: string[]; desde: number }) {
  const [hechos, setHechos] = useState<number[]>([]);
  return (
    <ol className="ayu-pasos">
      {items.map((t, i) => {
        const hecho = hechos.includes(i);
        return (
          <motion.li key={i} variants={PARTE}>
            <button type="button" role="checkbox" aria-checked={hecho} className={hecho ? "es-hecho" : ""} onClick={() => setHechos(hecho ? hechos.filter((x) => x !== i) : [...hechos, i])}>
              <span className="ayu-numero">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span key={hecho ? "si" : "no"} initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={RESORTE}>{hecho ? <Icono n="check" /> : desde + i}</motion.span>
                </AnimatePresence>
              </span>
              <span>{conBotones(t)}</span>
            </button>
          </motion.li>
        );
      })}
    </ol>
  );
}
function Parte({ b }: { b: Bloque }) {
  if (b.tipo === "pasos") return <Pasos items={b.items} desde={b.desde} />;
  if (b.tipo === "puntos") return <ul className="ayu-puntos">{b.items.map((t, i) => <motion.li key={i} variants={PARTE}>{conBotones(t)}</motion.li>)}</ul>;
  if (b.tipo === "aviso") return <motion.p className="ayu-aviso" variants={PARTE}><Icono n="triangle-alert" /><span>{conBotones(b.texto)}</span></motion.p>;
  return <motion.p variants={PARTE}>{conBotones((b as { texto: string }).texto)}</motion.p>;
}

function Voto({ t, api, ultimo, escribir }: { t: Turno; api: Api; ultimo: boolean; escribir(): void }) {
  if (!t.id) return null;
  const dado = t.sirvio != null;
  return (
    <motion.div className="ayu-voto" variants={PARTE}>
      <span role="status">{!dado ? "¿Te sirvió?" : t.sirvio ? "¡Buenísimo!" : ultimo ? "¿Qué pasó?" : "Gracias por avisar."}</span>
      <AnimatePresence mode="popLayout" initial={false}>
        {[true, false].filter((si) => !dado || t.sirvio === si).map((si) => (
          <motion.button layout key={String(si)} type="button" disabled={dado} aria-label={si ? "Sí, me sirvió" : "No me sirvió"} className={"ayu-reaccion" + (dado ? " es-dada" : "")}
            exit={{ scale: 0, opacity: 0 }} whileHover={dado ? undefined : { scale: 1.12, rotate: si ? -10 : 10 }} whileTap={{ scale: 0.85 }} transition={RESORTE} onClick={() => api.votar(t.k, si)}>
            <motion.span animate={dado ? { rotate: si ? [0, -24, 8, 0] : [0, 18, 0], scale: [1, 1.35, 1] } : {}} transition={{ duration: 0.5 }}><Icono n={si ? "thumbs-up" : "thumbs-down"} /></motion.span>
            {dado && si && [...Array(8)].map((_, i) => (
              <motion.i key={i} initial={{ x: 0, y: 0, scale: 1, opacity: 1 }} animate={{ x: Math.cos(i * Math.PI / 4) * 30, y: Math.sin(i * Math.PI / 4) * 30, scale: 0, opacity: 0 }} transition={{ duration: 0.6, ease: "easeOut" }} />
            ))}
          </motion.button>
        ))}
        {ultimo && t.sirvio === false && [["No me funcionó", () => void api.preguntar("Ya lo probé y no me funcionó")], ["Era otra cosa", escribir]].map(([texto, f], i) => (
          <motion.button key={texto as string} type="button" className="ayu-chip" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ ...RESORTE, delay: 0.15 + i * 0.07 }} onClick={f as () => void}>{texto as string}</motion.button>
        ))}
      </AnimatePresence>
    </motion.div>
  );
}

function Conversacion({ t, api, ultimo, escribir }: { t: Turno; api: Api; ultimo: boolean; escribir(): void }) {
  const animo: Animo = t.error || t.sirvio === false || t.encontro === false ? "duda" : t.sirvio ? "feliz" : t.respuesta ? "listo" : "piensa";
  const partes = t.respuesta ? api.bloques(t.respuesta) : [];
  const primera = partes[0]?.tipo === "parrafo" ? partes[0].texto : "Hacé esto:";
  const resto = partes[0]?.tipo === "parrafo" ? partes.slice(1) : partes;
  return (
    <section className="ayu-turno">
      <motion.p className="ayu-yo" initial={{ opacity: 0, y: 60, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={RESORTE}>{t.pregunta}</motion.p>
      <div className={"ayu-ella" + (ultimo ? " es-ultima" : "")}>
        {ultimo && <Bot animo={animo} />}
        <AnimatePresence mode="wait" initial={false}>
          {t.respuesta ? (
            <motion.div key="r" className="ayu-dicho" variants={LISTA} initial="fuera" animate="dentro">
              <motion.p className="ayu-primera" variants={PARTE}>{conBotones(primera)}</motion.p>
              {resto.map((b, i) => <Parte key={i} b={b} />)}
              {!!t.fuentes?.length && <motion.small className="ayu-fuente" variants={PARTE}>De la guía: {t.fuentes.join(", ")}</motion.small>}
              <Voto t={t} api={api} ultimo={ultimo} escribir={escribir} />
              {ultimo && !!t.temas?.length && t.sirvio !== false && (
                <motion.div className="ayu-temas" variants={PARTE}>
                  <span>También te puede servir</span>
                  {t.temas.map((x) => <button key={x} type="button" className="ayu-chip" onClick={() => api.preguntar(x)}>{x}</button>)}
                </motion.div>
              )}
            </motion.div>
          ) : t.error ? (
            <motion.div key="e" className="ayu-dicho" role="alert" variants={LISTA} initial="fuera" animate="dentro">
              <motion.p className="ayu-primera" variants={PARTE}>{t.error}</motion.p>
              <motion.button type="button" className="ayu-chip" variants={PARTE} onClick={() => api.reintentar(t.k)}>Reintentar</motion.button>
            </motion.div>
          ) : (
            <motion.div key="p" className="ayu-dicho" exit={{ opacity: 0, transition: { duration: 0.12 } }}><Pensando /></motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

/* ── La ventana ── */
function Ventana({ e, api }: { e: Estado; api: Api }) {
  const [hoja, animar] = useAnimate<HTMLDialogElement>(), [presente, soltar] = usePresence();
  const charla = useRef<HTMLDivElement>(null), campo = useRef<HTMLTextAreaElement>(null), [texto, setTexto] = useState("");
  const escribir = () => campo.current?.focus();
  const quieto = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  useLayoutEffect(() => {
    const h = hoja.current, cel = enCelular();
    // En la computadora la app queda usable al lado: se pueden seguir los pasos sin cerrar el chat.
    if (cel) h.showModal(); else h.show();
    if (matchMedia("(pointer: fine)").matches) escribir(); else h.focus();
    if (quieto()) animar(h, { opacity: [0, 1] }, { duration: 0.15 });
    else if (cel) animar(h, { y: ["100%", "0%"] }, { type: "spring", stiffness: 320, damping: 34 });
    else { animar(h, { scale: [0.2, 1], y: [40, 0] }, { type: "spring", stiffness: 340, damping: 27 }); animar(h, { opacity: [0, 1] }, { duration: 0.15 }); }
  }, []);
  useEffect(() => {
    if (presente) return;
    const h = hoja.current, cel = enCelular();
    animar(h, quieto() ? { opacity: 0 } : cel ? { y: "100%" } : { scale: 0.2, y: 40, opacity: 0 }, { duration: 0.2, ease: [0.4, 0, 1, 1] })
      .then(() => { h.close(); document.getElementById("ayu-bot")?.focus({ preventScroll: true }); soltar(); });
  }, [presente]);

  // La pregunta nueva sube al borde de arriba y la respuesta aparece debajo.
  useEffect(() => {
    const c = charla.current, t = c?.querySelector<HTMLElement>(".ayu-turno:last-of-type");
    if (c && t) c.scrollTo({ top: t.offsetTop - 8, behavior: quieto() ? "auto" : "smooth" });
  }, [e.charla.length]);
  useLayoutEffect(() => { const c = campo.current!; c.style.height = "auto"; c.style.height = Math.min(c.scrollHeight, 120) + "px"; }, [texto]);

  const mandar = (ev: FormEvent | KeyboardEvent) => { ev.preventDefault(); if (api.preguntar(texto)) setTexto(""); };
  const puede = texto.trim().length > 2 && !e.esperando;
  return (
    <dialog ref={hoja} id="ayu-hoja" tabIndex={-1} aria-labelledby="ayu-titulo" 
      // Lo que se toca desaparece (sugerencias, votos): sin esto se pierde el foco y Escape deja de cerrar.
      onClick={(ev) => { if ((ev.target as Element).closest(".ayu-ideas button, .ayu-chip, .ayu-reaccion") && document.activeElement !== campo.current) hoja.current.focus(); }}
      onCancel={(ev) => { ev.preventDefault(); api.cerrar(); }} onKeyDown={(ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); api.cerrar(); } }}>
      <header>
        <h1 id="ayu-titulo">Ayuda</h1>
        <AnimatePresence>{!!e.charla.length && !e.esperando && <motion.button type="button" className="ayu-texto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => { api.nueva(); if (!enCelular()) escribir(); }}>Empezar de nuevo</motion.button>}</AnimatePresence>
        <motion.button type="button" className="ayu-redondo" aria-label="Cerrar la ayuda" whileTap={{ scale: 0.88 }} onClick={api.cerrar}><Icono n="x" /></motion.button>
      </header>
      <motion.div ref={charla} className="ayu-charla" layoutScroll aria-live="polite" aria-busy={e.esperando}>
        {!e.charla.length ? (
          <motion.div className="ayu-bienvenida" variants={LISTA} initial="fuera" animate="dentro">
            <Bot animo="saluda" grande />
            <motion.h2 variants={PARTE}>¿En qué te ayudo?</motion.h2>
            <motion.p className="ayu-intro" variants={PARTE}>Contame qué querés hacer o qué mensaje te aparece.</motion.p>
            <div className="ayu-ideas">
              {e.ideas.map((s) => <motion.button key={s} type="button" variants={PARTE} whileTap={{ scale: 0.98 }} onClick={() => api.preguntar(s)}>{s}<Icono n="chevron-right" /></motion.button>)}
            </div>
          </motion.div>
        ) : e.charla.map((t, i) => <Conversacion key={t.k} t={t} api={api} ultimo={i === e.charla.length - 1} escribir={escribir} />)}
      </motion.div>
      <form onSubmit={mandar}>
        <textarea ref={campo} rows={1} maxLength={500} value={texto} placeholder="Escribí tu pregunta" aria-label="Tu pregunta" enterKeyHint="send" onChange={(ev) => setTexto(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Enter" && !ev.shiftKey && !ev.nativeEvent.isComposing) mandar(ev); }} />
        <motion.button className="ayu-enviar" aria-label="Enviar" disabled={!puede} initial={false} animate={{ scale: puede ? 1 : 0.86, opacity: puede ? 1 : 0.45 }} whileTap={{ scale: 0.8, rotate: -12 }} transition={RESORTE}><Icono n="send" /></motion.button>
      </form>
      <p className="ayu-nota">Responde una IA y puede equivocarse. Las preguntas se guardan para mejorar la ayuda.</p>
    </dialog>
  );
}
function App({ api }: { api: Api }) {
  const e = useSyncExternalStore(api.oir, api.leer);
  return <MotionConfig reducedMotion="user"><LayoutGroup><AnimatePresence>{e.abierta && <Ventana key="v" e={e} api={api} />}</AnimatePresence></LayoutGroup></MotionConfig>;
}
export function montar(raiz: HTMLElement, api: Api) { createRoot(raiz).render(<App api={api} />); }
