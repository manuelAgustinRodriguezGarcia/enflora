import { hashTokenCompartir } from "@/lib/compartir-cultivo-cripto";
import { cabecerasImagenPublica } from "@/lib/compartir-cultivo-imagen";
import { ipDeSolicitud, permitirSolicitudCompartir } from "@/lib/compartir-cultivo-limites";
import { leerFotoCompartida } from "@/lib/compartir-cultivo-servicio";
import { tokenCompartirValido } from "@/lib/compartir-cultivo";

export const dynamic = "force-dynamic";

function no() {
  return new Response(null, {
    status: 404,
    headers: {
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

export async function GET(request, contexto) {
  const { token, fotoId } = await contexto.params;
  if (!tokenCompartirValido(token)) return no();
  if (!permitirSolicitudCompartir("imagen", ipDeSolicitud(request))) {
    return new Response(null, {
      status: 429,
      headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" },
    });
  }

  const url = new URL(request.url);
  const miniatura = url.searchParams.get("tamano") !== "original";
  const hash = hashTokenCompartir(token);
  if (!hash) return no();

  try {
    const imagen = await leerFotoCompartida(hash, fotoId, { miniatura });
    if (!imagen) return no();
    return new Response(imagen.bytes, {
      status: 200,
      headers: cabecerasImagenPublica(imagen.tipo),
    });
  } catch {
    return no();
  }
}
