// AuxiliOS · Manda al teléfono del chofer el aviso de servicio asignado (Web Push).
// GET: clave pública para suscribirse. POST: sólo la base, con el secreto compartido (push_driver_assignment_v1).
// Secretos: AVISOS_PUSH_PUBLICA, AVISOS_PUSH_PRIVADA, AVISOS_PUSH_SECRETO. Se despliega sin verify_jwt.
import { createClient } from "npm:@supabase/supabase-js@2.45.0";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) ?? "";
const UUID = /^[0-9a-f-]{36}$/i;

async function mismo(a: string, b: string) {
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0;
}

// La pantalla bloqueada la ve cualquiera: va el número de servicio, nunca el cliente ni la dirección.
export function aviso(d: { service_id: string; numero?: unknown; programado?: unknown }, ahora = Date.now()) {
  const numero = typeof d.numero === "string" ? d.numero.slice(0, 40) : "";
  const t = typeof d.programado === "string" ? Date.parse(d.programado) : NaN;
  const cuando = t - ahora > 2 * 3600_000
    ? ` Es para el ${new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Argentina/Buenos_Aires" }).format(t).replace(",", " a las")}.`
    : "";
  return { id: `servicio-${d.service_id}`, titulo: "Te asignaron un servicio", texto: `${numero ? `Servicio ${numero}.` : ""}${cuando} Tocá para verlo.`.trim() };
}

if (import.meta.main) Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") return json({ clave: env("AVISOS_PUSH_PUBLICA") || null });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  if (!env("AVISOS_PUSH_SECRETO") || !(await mismo(req.headers.get("x-avisos-secreto") ?? "", env("AVISOS_PUSH_SECRETO")))) return json({ error: "No autorizado" }, 401);
  const d = await req.json().catch(() => null);
  if (!d || !UUID.test(String(d.driver_id)) || !UUID.test(String(d.service_id))) return json({ error: "Datos inválidos" }, 400);

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const { data, error } = await db.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", d.driver_id);
  if (error) { console.error("avisos-push:", error.message); return json({ error: "No se pudo leer" }, 500); }

  const cuerpo = JSON.stringify(aviso(d));
  const res = await Promise.all((data ?? []).map(async (s) => {
    try {
      const r = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, cuerpo, {
        vapidDetails: { subject: env("SUPABASE_URL"), publicKey: env("AVISOS_PUSH_PUBLICA"), privateKey: env("AVISOS_PUSH_PRIVADA") },
        TTL: 7200, urgency: "high",
      });
      const x = await fetch(r.endpoint, { method: r.method, headers: r.headers, body: r.body, signal: AbortSignal.timeout(8000) });
      await x.body?.cancel();
      // 404 y 410: el teléfono ya no recibe en esa dirección.
      if (x.status === 404 || x.status === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else if (!x.ok) console.error("avisos-push: respuesta", x.status);
      return x.ok;
    } catch (e) { console.error("avisos-push:", (e as Error).message); return false; }
  }));
  return json({ enviados: res.filter(Boolean).length, de: res.length });
});
