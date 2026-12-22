import { seleccionarEspacioPublicitario } from "@/lib/publicidad/selector";
import { cuerpoMenuValido } from "@/lib/publicidad/menu";
import { superficiePermitePublicidad } from "@/lib/promociones";
import { crearClienteServidor, sincronizarSesionParaLectura } from "@/lib/supabase/servidor";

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
  if (!cuerpoMenuValido(body)) return json({ ok: false }, 400);
  const superficie = body.superficie;
  try {
    const supabase = await crearClienteServidor();
    const sesion = await sincronizarSesionParaLectura(supabase);
    if (!sesion.ok) return json({ ok: false }, 401);
    if (!superficiePermitePublicidad(superficie)) return json({ ok: true, anuncio: null, sutil: false });
    const resultado = await seleccionarEspacioPublicitario({
      supabase,
      usuarioId: sesion.userId,
      ubicacion: "menu_mas",
      formato: "banner",
      superficie,
    });
    if (!resultado.ok || !resultado.anuncio?.bannerUrl) return json({ ok: true, anuncio: null, sutil: false });
    return json({
      ok: true,
      anuncio: resultado.anuncio,
      sutil: resultado.audiencia?.plusActivo === true,
    });
  } catch {
    return json({ ok: true, anuncio: null, sutil: false });
  }
}
