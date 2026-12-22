import "server-only";

import { hoyPublicidad, leerAudienciaPublicidad } from "@/lib/publicidad/audiencia";
import { elegirAnuncio } from "@/lib/publicidad/espacios";
import { leerCandidatosPublicidad } from "@/lib/publicidad/lectura";
import { cargarPromocionesSeleccionadas } from "@/lib/publicidad/selector";

function vacio(sutil = false) {
  return { banners: [], modal: null, sutil };
}

async function campanaModalVisible(campana, audiencia, ahora, marca) {
  const marcas = { modal: new Map(), intersticial: new Map() };
  if (marca) marcas.modal.set(campana.id, marca);
  const anuncio = await elegirAnuncio({
    campanas: [campana],
    espacio: { ubicacion: "inicio", formato: "modal" },
    audiencia,
    marcas,
    hoy: hoyPublicidad(ahora),
    ahora,
    semilla: ahora.getTime(),
    superficie: "/inicio",
  }, async () => ({ ok: true, url: "https://firmas.invalid/no-se-usa" }));
  return Boolean(anuncio && anuncio.campanaId === campana.id);
}

export async function cargarPromocionesInicio(supabase, usuarioId, ahora = new Date()) {
  if (!supabase || !usuarioId) return vacio();
  try {
    const seleccion = await cargarPromocionesSeleccionadas(supabase, usuarioId, ahora);
    if (!seleccion.ok) return vacio();
    return { banners: seleccion.banners || [], modal: seleccion.modal || null, sutil: seleccion.sutil === true };
  } catch {
    return vacio();
  }
}

export async function marcarPromocionUsuario(supabase, usuarioId, campanaId, accion, ahora = new Date()) {
  if (!supabase || !usuarioId || (accion !== "impresion" && accion !== "cierre")) return { ok: false };
  try {
    const lectura = await leerCandidatosPublicidad();
    if (!lectura.ok) return { ok: false };
    const campana = lectura.campanas.find((item) => item?.id === campanaId);
    const audiencia = await leerAudienciaPublicidad(supabase, usuarioId, ahora);
    if (!campana || !(await campanaModalVisible(campana, audiencia, ahora, null))) return { ok: false };
    const { data: actual } = await supabase
      .from("partners_frecuencia")
      .select("impresion_en, cierre_en")
      .eq("usuario_id", usuarioId)
      .eq("campana_id", campanaId)
      .maybeSingle();
    if (accion === "impresion" && !(await campanaModalVisible(campana, audiencia, ahora, actual || null))) {
      return { ok: true };
    }
    const columna = accion === "cierre" ? "cierre_en" : "impresion_en";
    const instante = ahora.toISOString();
    const consulta = actual
      ? supabase.from("partners_frecuencia").update({ [columna]: instante }).eq("usuario_id", usuarioId).eq("campana_id", campanaId)
      : supabase.from("partners_frecuencia").insert({
          usuario_id: usuarioId,
          campana_id: campanaId,
          impresion_en: columna === "impresion_en" ? instante : null,
          cierre_en: columna === "cierre_en" ? instante : null,
        });
    const { error: errorMarca } = await consulta;
    return { ok: !errorMarca };
  } catch {
    return { ok: false };
  }
}
