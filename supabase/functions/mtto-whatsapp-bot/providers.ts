// Adaptadores de proveedor. El resto del bot no sabe cuál se usa.
export type Reply = { text: string; buttons?: { id: string; title: string }[]; list?: { id: string; title: string }[] };
export type Inbound = { id: string; phone: string; text?: string; id_reply?: string; mediaUrl?: string };
export interface Provider {
  verifyChallenge?(req: Request): Response | null;
  verifySignature(req: Request, raw: string): Promise<boolean>;
  parse(raw: string): Inbound[];
  send(phone: string, r: Reply): Promise<void>;
}

async function hmacHex(secret: string, data: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const meta: Provider = {
  verifyChallenge(req) {
    const u = new URL(req.url);
    if (req.method === "GET" && u.searchParams.get("hub.verify_token") === Deno.env.get("META_VERIFY_TOKEN")) return new Response(u.searchParams.get("hub.challenge") || "");
    return null;
  },
  async verifySignature(req, raw) {
    const sig = (req.headers.get("x-hub-signature-256") || "").replace("sha256=", "");
    return sig !== "" && sig === await hmacHex(Deno.env.get("META_APP_SECRET") || "", raw);
  },
  parse(raw) {
    const out: Inbound[] = [];
    for (const e of JSON.parse(raw).entry || []) for (const c of e.changes || []) for (const m of c.value?.messages || []) {
      out.push({ id: m.id, phone: m.from, text: m.text?.body ?? m.button?.text, id_reply: m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id });
    }
    return out;
  },
  async send(phone, r) {
    const interactive = r.buttons ? { type: "button", body: { text: r.text }, action: { buttons: r.buttons.map((b) => ({ type: "reply", reply: b })) } }
      : r.list ? { type: "list", body: { text: r.text }, action: { button: "Elegir", sections: [{ title: "Opciones", rows: r.list }] } } : null;
    const body = interactive ? { messaging_product: "whatsapp", to: phone, type: "interactive", interactive } : { messaging_product: "whatsapp", to: phone, type: "text", text: { body: r.text } };
    await fetch(`https://graph.facebook.com/v21.0/${Deno.env.get("META_PHONE_NUMBER_ID")}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("META_ACCESS_TOKEN")}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  },
};

// Twilio no manda JSON: llega form-urlencoded. Los botones se responden como texto numerado.
const twilio: Provider = {
  async verifySignature(req, raw) {
    const sig = req.headers.get("x-twilio-signature") || "";
    const params = new URLSearchParams(raw);
    let s = Deno.env.get("TWILIO_WEBHOOK_URL") || `${Deno.env.get("SUPABASE_URL")}/functions/v1/mtto-whatsapp-bot`;
    for (const k of [...params.keys()].sort()) s += k + params.get(k);
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(Deno.env.get("TWILIO_AUTH_TOKEN") || ""), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const mac = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(s)))));
    return sig !== "" && sig === mac;
  },
  parse(raw) {
    const p = new URLSearchParams(raw);
    return [{ id: p.get("MessageSid") || "", phone: (p.get("From") || "").replace("whatsapp:", "").replace("+", ""), text: p.get("Body") || undefined, mediaUrl: p.get("MediaUrl0") || undefined }];
  },
  async send(phone, r) {
    const extra = (r.buttons || r.list || []).map((o, i) => `${i + 1}) ${o.title}`).join("\n");
    const sid = Deno.env.get("TWILIO_ACCOUNT_SID")!;
    await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: "Basic " + btoa(`${sid}:${Deno.env.get("TWILIO_AUTH_TOKEN")}`), "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ From: Deno.env.get("TWILIO_WHATSAPP_FROM")!, To: `whatsapp:+${phone}`, Body: extra ? `${r.text}\n${extra}` : r.text }),
    });
  },
};

export const getProvider = (name: string): Provider => (name === "twilio" ? twilio : meta);
