import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { step, newState, heuristicExtract } from "../_shared/mtto-bot-core.mjs";
import { getProvider } from "./providers.ts";

// Webhook del bot de Mantenimiento. BORRADOR: no desplegar hasta tener número y proveedor.
// Secrets: BOT_PROVIDER (meta|twilio), SUPABASE_SERVICE_ROLE_KEY, y los del proveedor.
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function loadCatalog() {
  const { data, error } = await db.rpc("maint_catalog_v1");
  if (error) throw error;
  const c = data as any;
  const { data: trucks } = await db.from("trucks").select("truck_id, plate").eq("is_active", true);
  const otro = (c.systems || []).find((s: any) => /otro/i.test(s.name));
  return {
    trucks: trucks || [], workshops: (c.workshops || []).filter((w: any) => w.is_active),
    systems: c.systems || [], jobs: c.jobs || [], otherSystemId: otro?.system_id,
  };
}

Deno.serve(async (req) => {
  const provider = getProvider(Deno.env.get("BOT_PROVIDER") || "meta");
  const verify = provider.verifyChallenge?.(req);
  if (verify) return verify;
  if (req.method !== "POST") return new Response("ok");
  const raw = await req.text();
  if (!(await provider.verifySignature(req, raw))) return new Response("firma inválida", { status: 401 });

  for (const m of provider.parse(raw)) {
    // Idempotencia: el proveedor reintenta; cada mensaje se procesa una sola vez.
    const { error: dup } = await db.from("whatsapp_messages").insert({ provider_message_id: m.id, phone: m.phone, direction: "in", body: m.text ?? m.id_reply ?? null, media_url: m.mediaUrl ?? null });
    if (dup) continue;
    const { data: u } = await db.rpc("maint_bot_user_by_phone_v1", { p_phone: m.phone });
    const user = (u as any[])?.[0] ? { user_id: u[0].user_id, role: u[0].role } : null;
    const { data: conv } = await db.from("whatsapp_conversations").select("state").eq("phone", m.phone).maybeSingle();
    const state = conv?.state?.step ? conv.state : newState();
    const cat = await loadCatalog();
    const out = step(state, { text: m.text, id: m.id_reply }, { cat, user, extract: heuristicExtract });
    let replies = out.replies;
    if (out.save && user) {
      const { data, error } = await db.rpc("maint_bot_save_v1", { p_user: user.user_id, p: out.save });
      if (error) { replies = [{ text: `No pude guardarlo: ${error.message}. Revisá el dato y volvé a mandármelo.` }]; out.state = state; }
      else await db.from("whatsapp_messages").update({ repair_id: (data as any)?.repair_id ?? null }).eq("provider_message_id", m.id);
    }
    await db.from("whatsapp_conversations").upsert({ phone: m.phone, user_id: user?.user_id ?? null, state: out.state, updated_at: new Date().toISOString() });
    for (const r of replies) {
      await provider.send(m.phone, r);
      await db.from("whatsapp_messages").insert({ phone: m.phone, user_id: user?.user_id ?? null, direction: "out", body: r.text });
    }
  }
  return new Response("ok");
});
