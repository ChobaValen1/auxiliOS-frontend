// AuxiliOS · Lee un ticket de combustible desde la foto (Supabase, verify_jwt activo desde v6).
// Copia del código desplegado; lo llama leerTicketCombustible (sigma.js) con el token del usuario.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { ESQUEMA, vacio, verificarTicket } from "./verificar.mjs";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { imagen_base64 } = await req.json();

    if (!imagen_base64) {
      return new Response(
        JSON.stringify({ success: false, error: "Falta el campo imagen_base64." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    if (!OPENAI_API_KEY) {
      return new Response(
        JSON.stringify({ success: false, error: "Clave OpenAI no configurada." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
      );
    }

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        max_tokens: 900,
        temperature: 0,
        response_format: { type: "json_schema", json_schema: ESQUEMA },
        messages: [
          {
            role: "system",
            content: `Sos un lector de tickets de combustible argentinos. Copiás lo que está impreso. NUNCA completás, calculás ni adivinás.
Un campo vacío es una respuesta correcta. Un dato que no está impreso es un error grave.
Para cada dato devolvé:
- "valor": el dato tal cual está impreso, con sus puntos y comas.
- "renglon": el renglón impreso COMPLETO de donde lo sacaste, con su etiqueta, copiado letra por letra.
Si el dato no está impreso, está borroso o tapado, "valor" y "renglon" son null.

Primero elegí "tipo":
- "ypf_ruta": dice "YPF EN RUTA". Es un remito: NO trae precio por litro ni total, van null. Los litros están bajo CANT.
- "edenred_shell": dice "COMPROBANTE DE OPERACION ONLINE" (Edenred, Shell). Trae Cantidad, Precio, Total y KILOMETRAJE actual.
- "factura": factura A o B, con CUIT del emisor, CAE y total. No trae km.
- "otro": cualquier otro.

Datos:
- litros: cantidad cargada.
- precio_por_litro: precio unitario. Los números escritos a mano no cuentan.
- total: importe total pagado. No es el saldo, el subtotal ni un impuesto.
- km: solo el que dice "Km.:" al lado de la patente o "KILOMETRAJE actual". No es el anterior, ni el rendimiento (KM/LTS), ni el km de una ruta en una dirección.
- fecha: la de la carga, casi siempre con la hora. "F.vto", "Vto", "Fecha Vto", "F.ini.act" e "Inicio de actividades" NO son la fecha.
- estacion: el nombre de la estación de servicio. En "ypf_ruta" es la segunda empresa, debajo de YPF S.A. No es la marca de agua PosNet, ni el medio de pago, ni el cliente.
- patente: la del vehículo.
- metodo_pago: "efectivo", "transferencia" o "tarjeta", solo si está impreso.
- cliente: a nombre de quién está el ticket.
- vencimiento: la fecha de vencimiento del CAI o CAE, si está.
- confianza: de 0 a 100, qué tan legible está el ticket.
El ticket puede estar girado o al revés.`,
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Extraé todos los datos de este ticket de combustible.",
              },
              {
                type: "image_url",
                image_url: {
                  url: `data:image/jpeg;base64,${imagen_base64}`,
                  detail: "high",
                },
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenAI error ${response.status}: ${errorText}`);
    }

    const openaiData = await response.json();
    const contenido = openaiData.choices?.[0]?.message?.content ?? "";

    const jsonMatch = contenido.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("La IA no devolvió un JSON válido.");
    }

    const ticket = verificarTicket(JSON.parse(jsonMatch[0]));
    // Queda en el registro qué se dejó vacío y por qué tipo de ticket, sin datos del cliente.
    console.log(JSON.stringify({ ticket: ticket.tipo, confianza: ticket.confianza, descartados: ticket.descartados }));

    if (vacio(ticket)) {
      return new Response(
        JSON.stringify({ success: false, error: "No se pudo leer el ticket en la imagen." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Los números van como texto tal cual el ticket («1.249,90»): los interpreta fuel-numbers-v1.js en la app.
    return new Response(
      JSON.stringify({ success: true, ...ticket }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Error en procesar-ticket:", error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    );
  }
});
