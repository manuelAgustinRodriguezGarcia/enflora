import { obtenerAdmin } from "@/lib/admin/autorizacion";
import { almacenPublicidad } from "@/lib/admin/partners";
import { incorporarArchivoPublicidad } from "@/lib/admin/publicidad-operaciones";
import { LIMITE_PANTALLA, limiteBytesPublicidad } from "@/lib/publicidad/reglas";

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
  const anunciado = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(anunciado) && anunciado > LIMITE_PANTALLA + 64 * 1024) {
    return respuesta({ ok: false, error: "El archivo supera el máximo de 2 MiB." }, 413);
  }
  const autorizacion = await obtenerAdmin("partners");
  if (!autorizacion.ok) return respuesta({ ok: false, error: "No tenés permiso para cambiar partners." }, 403);
  const almacen = almacenPublicidad();
  if (!almacen) return respuesta({ ok: false, error: "Falta configurar el almacenamiento de publicidad." }, 503);

  let formulario;
  try {
    formulario = await request.formData();
  } catch {
    return respuesta({ ok: false, error: "No se pudo leer el archivo." }, 400);
  }
  const archivo = formulario.get("archivo");
  const formato = String(formulario.get("formato") || "");
  const campana = String(formulario.get("campana") || "");
  const cantidad = Number(formulario.get("cantidad"));
  const tope = limiteBytesPublicidad(formato);
  if (!tope || !archivo || typeof archivo.arrayBuffer !== "function") {
    return respuesta({ ok: false, error: "Elegí un JPEG, PNG o WEBP." }, 400);
  }
  if (typeof archivo.size === "number" && archivo.size > tope) {
    return respuesta({ ok: false, error: formato === "banner" ? "El banner supera 1 MiB." : "El archivo supera 2 MiB." }, 413);
  }
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const resultado = await incorporarArchivoPublicidad({
    campanaId: campana,
    formato,
    nombre: String(archivo.name || ""),
    mime: String(archivo.type || ""),
    bytes,
    origen: almacen.origen,
    almacen,
    cantidad: Number.isInteger(cantidad) ? cantidad : 3,
  });
  return respuesta(resultado, resultado.ok ? 200 : 400);
}
