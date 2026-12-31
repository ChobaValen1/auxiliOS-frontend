// Validación y guardado del remito del tercerizado. Separado de index.ts para poder probarlo con Node.
const TOKEN = /^[0-9a-f]{32}$/, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FOTO_MAX = 10 * 1024 * 1024, FIRMA_MAX = 2 * 1024 * 1024;
export const PEDIDO_MAX = FOTO_MAX + FIRMA_MAX + 64 * 1024;

const LINK = {
  LINK_INVALIDO: [404, "invalid"], LINK_EXPIRED: [410, "expired"], LINK_SENT: [409, "sent"],
  LINK_CLOSED: [410, "closed"], LINK_REASSIGNED: [410, "reassigned"],
};
const falla = (status, error, state) => ({ status, body: { ok: false, error, ...(state ? { state } : {}) } });

// El tipo sale del contenido, no de lo que dice el teléfono.
export function tipoImagen(b) {
  const es = (pos, ...x) => x.every((v, i) => b[pos + i] === v);
  if (es(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (es(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (es(0, 0x52, 0x49, 0x46, 0x46) && es(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (es(4, 0x66, 0x74, 0x79, 0x70) && /^(heic|heix|hevc|mif1|msf1)$/.test(String.fromCharCode(...b.slice(8, 12)))) return "image/heic";
  return "";
}
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic" };

async function leerImagen(archivo, max) {
  if (!archivo || typeof archivo.arrayBuffer !== "function" || !archivo.size) return { error: "falta" };
  if (archivo.size > max) return { error: "grande" };
  const bytes = new Uint8Array(await archivo.arrayBuffer()), tipo = tipoImagen(bytes);
  return tipo ? { bytes, tipo } : { error: "tipo" };
}

export async function enviar(form, db, nuevoId = () => crypto.randomUUID()) {
  const token = String(form.get("token") ?? ""), operacion = String(form.get("operacion") ?? "");
  if (!TOKEN.test(token)) return falla(404, "Este link no es válido.", "invalid");
  if (!UUID.test(operacion)) return falla(400, "Volvé a abrir el link y probá de nuevo.");
  let datos;
  try { datos = JSON.parse(String(form.get("datos") ?? "")); } catch { datos = null; }
  if (!datos || typeof datos !== "object") return falla(400, "Volvé a abrir el link y probá de nuevo.");

  // Sin un link vivo no se sube nada. «sent» sigue: puede ser el reintento de un envío que ya entró.
  const link = await db.rpc("get_outsourced_remito_v1", { p_token: token });
  if (link.error) { console.error("remito-tercerizado: link", link.error.message); return falla(503, "No pudimos enviarlo. Probá de nuevo."); }
  const estado = link.data?.state ?? "invalid";
  if (estado !== "open" && estado !== "sent") return falla(410, "Este link ya no se puede usar.", estado);

  const foto = await leerImagen(form.get("foto"), FOTO_MAX), firma = await leerImagen(form.get("firma"), FIRMA_MAX);
  if (foto.error) return falla(400, foto.error === "grande" ? "La foto es muy pesada. Sacala de nuevo." : "Falta la foto de la patente. Sacala de nuevo.");
  if (firma.error || firma.tipo !== "image/png") return falla(400, "Falta la firma.");

  const base = { p_token: token, p_operation_id: operacion };
  if (estado === "sent") {
    const r = await db.rpc("save_outsourced_remito_v1", { ...base, p_payload: {} });
    return r.data?.ok ? { status: 200, body: { ok: true, numero: r.data.remito_number } } : falla(409, "Este remito ya se envió.", "sent");
  }

  const id = nuevoId(), rutaFoto = `tercerizados/${id}.${EXT[foto.tipo]}`, rutaFirma = `tercerizados/${id}.png`;
  const evidencia = db.storage.from("remito-evidence-v2"), firmas = db.storage.from("firmas");
  const limpiar = () => Promise.allSettled([evidencia.remove([rutaFoto]), firmas.remove([rutaFirma])]);
  const subidas = await Promise.all([
    evidencia.upload(rutaFoto, foto.bytes, { contentType: foto.tipo }),
    firmas.upload(rutaFirma, firma.bytes, { contentType: "image/png" }),
  ]);
  const mala = subidas.find((s) => s.error);
  if (mala) { console.error("remito-tercerizado: subida", mala.error.message); await limpiar(); return falla(503, "No pudimos subir la foto o la firma. Probá de nuevo."); }

  const { data, error } = await db.rpc("save_outsourced_remito_v1", {
    ...base,
    p_payload: {
      customer_name: String(datos.cliente ?? "").slice(0, 200), customer_document: String(datos.documento ?? "").slice(0, 20),
      customer_present: datos.presente === true, service_ok: datos.servicio === true, no_damage: datos.sin_danos === true,
      signature_url: firmas.getPublicUrl(rutaFirma).data.publicUrl,
      photo: { path: rutaFoto, mime_type: foto.tipo, size_bytes: foto.bytes.length },
    },
  });
  if (error) {
    const motivo = LINK[error.message];
    // Con un corte de red no se sabe si la base llegó a guardar: los archivos quedan por si el remito los usa.
    if (error.code) await limpiar();
    if (motivo) return falla(motivo[0], "Este link ya no se puede usar.", motivo[1]);
    if (error.code === "22023") return falla(400, error.message);
    console.error("remito-tercerizado: guardado", error.code, error.message);
    return falla(503, "No pudimos enviarlo. Probá de nuevo.");
  }
  if (data?.repeated) await limpiar();
  return { status: 200, body: { ok: true, numero: data?.remito_number ?? null } };
}
