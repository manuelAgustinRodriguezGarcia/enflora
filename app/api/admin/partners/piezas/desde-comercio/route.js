import { obtenerAdmin } from "@/lib/admin/autorizacion";
import { almacenPublicidad, leerDetalleCampana, leerDetalleComercio } from "@/lib/admin/partners";
import { copiarBannerComercioACampana } from "@/lib/admin/publicidad-operaciones";

export const dynamic = "force-dynamic";

function respuesta(cuerpo, estado = 200) {
  return Response.json(cuerpo, { status: estado });
}

function mismoOrigen(request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request) {
  if (!mismoOrigen(request)) return respuesta({ ok: false, error: "Origen no permitido." }, 403);
  const autorizacion = await obtenerAdmin("partners");
  if (!autorizacion.ok) return respuesta({ ok: false, error: "No tenés permiso para cambiar partners." }, 403);
  const almacen = almacenPublicidad();
  if (!almacen) return respuesta({ ok: false, error: "Falta configurar el almacenamiento de publicidad." }, 503);

  let formulario;
  try {
    formulario = await request.formData();
  } catch {
    return respuesta({ ok: false, error: "No se pudo leer el pedido." }, 400);
  }
  const campana = String(formulario.get("campana") || "");
  const comercio = String(formulario.get("comercio") || "");
  const formato = String(formulario.get("formato") || "banner");
  const cantidad = Number(formulario.get("cantidad"));
  const resultado = await copiarBannerComercioACampana({
    campanaId: campana,
    comercioId: comercio,
    formato,
    cantidad: Number.isInteger(cantidad) ? cantidad : 3,
    origen: almacen.origen,
    almacen,
    leerCampana: () => leerDetalleCampana(autorizacion.credencial, campana),
    leerComercio: () => leerDetalleComercio(autorizacion.credencial, comercio),
  });
  return respuesta(resultado, resultado.ok ? 200 : 400);
}
