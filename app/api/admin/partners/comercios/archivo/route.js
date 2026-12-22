import { obtenerAdmin } from "@/lib/admin/autorizacion";
import { incorporarArchivoComercio } from "@/lib/admin/comercio-imagenes";
import { leerDetalleComercio, almacenPublicidad } from "@/lib/admin/partners";
import { esIdComercio, esRolImagenComercio, LIMITE_IMAGEN_COMERCIO } from "@/lib/publicidad/comercio-imagenes";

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
  if (Number.isFinite(anunciado) && anunciado > LIMITE_IMAGEN_COMERCIO + 64 * 1024) {
    return respuesta({ ok: false, error: "El archivo supera el máximo de 1 MiB." }, 413);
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
  const comercio = String(formulario.get("comercio") || "");
  const rol = String(formulario.get("rol") || "");
  if (!esIdComercio(comercio) || !esRolImagenComercio(rol) || !archivo || typeof archivo.arrayBuffer !== "function") {
    return respuesta({ ok: false, error: "Elegí un JPG, PNG o WEBP para un comercio ya creado." }, 400);
  }
  if (typeof archivo.size === "number" && archivo.size > LIMITE_IMAGEN_COMERCIO) {
    return respuesta({ ok: false, error: "El archivo supera el máximo de 1 MiB." }, 413);
  }
  const detalle = await leerDetalleComercio(autorizacion.credencial, comercio);
  if (!detalle.ok) return respuesta({ ok: false, error: "Creá el comercio antes de subir la imagen. No se guardó el archivo." }, 404);
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const resultado = await incorporarArchivoComercio({
    comercioId: comercio,
    rol,
    nombre: String(archivo.name || ""),
    mime: String(archivo.type || ""),
    bytes,
    origen: almacen.origen,
    almacen,
  });
  return respuesta(resultado, resultado.ok ? 200 : 400);
}
