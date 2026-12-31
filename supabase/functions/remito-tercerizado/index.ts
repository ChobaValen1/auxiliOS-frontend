// AuxiliOS · Recibe el remito que completa el tercerizado desde su link (/t/<token>): foto de la patente, firma y datos.
// No hay usuario: la llave es el token del link, que se valida antes de subir nada. Se despliega sin verify_jwt y con sus DOS archivos.
import { createClient } from "npm:@supabase/supabase-js@2.45.0";
import { enviar, PEDIDO_MAX } from "./envio.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Método no permitido" }, 405);
  if (Number(req.headers.get("content-length") ?? 0) > PEDIDO_MAX) return json({ ok: false, error: "La foto es muy pesada. Sacala de nuevo." }, 413);
  try {
    const form = await req.formData();
    const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    const { status, body } = await enviar(form, db);
    return json(body, status);
  } catch (e) {
    console.error("remito-tercerizado:", (e as Error)?.message);
    return json({ ok: false, error: "No pudimos enviarlo. Probá de nuevo." }, 500);
  }
});
