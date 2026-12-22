import { crearClienteServidor } from "@/lib/supabase/servidor";
import { crearFirmadorPublicidad } from "@/lib/publicidad/firmas";
import {
  campoImagenComercio,
  clasificarImagenComercio,
  comercioVisiblePublicamente,
  esIdComercio,
  esRolImagenComercio,
  rutaComercioValida,
} from "@/lib/publicidad/comercio-imagenes";

export const dynamic = "force-dynamic";

function no() {
  return new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });
}

function hoyIso() {
  return new Date().toISOString().slice(0, 10);
}

export async function GET(_request, contexto) {
  const { id, rol } = await contexto.params;
  if (!esIdComercio(id) || !esRolImagenComercio(rol)) return no();
  const hoy = hoyIso();
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("comercios_asociados")
    .select("id, logo_url, banner_url, activo, aprobado, fecha_inicio, fecha_fin")
    .eq("id", id)
    .eq("activo", true)
    .eq("aprobado", true)
    .lte("fecha_inicio", hoy)
    .or(`fecha_fin.is.null,fecha_fin.gte.${hoy}`)
    .maybeSingle();
  if (error || !comercioVisiblePublicamente(data, hoy)) return no();
  const clase = clasificarImagenComercio(data[campoImagenComercio(rol)], data.id, rol);
  if (!clase || clase.tipo !== "gestionada" || !rutaComercioValida(clase.ruta, data.id, rol)) return no();
  try {
    const firma = await crearFirmadorPublicidad()(clase.ruta);
    if (!firma?.ok || typeof firma.url !== "string" || !firma.url.startsWith("https://")) return no();
    return new Response(null, {
      status: 302,
      headers: {
        location: firma.url,
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
      },
    });
  } catch {
    return no();
  }
}
