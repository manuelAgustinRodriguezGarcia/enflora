import { renovarVistaPieza } from "@/lib/publicidad/selector";
import { crearClienteServidor, sincronizarSesionParaLectura } from "@/lib/supabase/servidor";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false }, 400);
  const claves = Object.keys(body);
  if (claves.length !== 1 || claves[0] !== "pieza" || !UUID.test(String(body.pieza || ""))) return json({ ok: false }, 400);
  try {
    const supabase = await crearClienteServidor();
    const sesion = await sincronizarSesionParaLectura(supabase);
    if (!sesion.ok) return json({ ok: false }, 401);
    const resultado = await renovarVistaPieza({ supabase, usuarioId: sesion.userId, piezaId: String(body.pieza).toLowerCase() });
    if (!resultado?.ok || typeof resultado.url !== "string") return json({ ok: false }, 404);
    return json({ ok: true, url: resultado.url });
  } catch {
    return json({ ok: false }, 404);
  }
}
