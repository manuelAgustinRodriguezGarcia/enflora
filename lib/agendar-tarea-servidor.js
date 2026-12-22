import "server-only";
import { revalidatePath } from "next/cache";
import { fechaHoy } from "@/lib/etapas";
import {
  etiquetaCuandoTareaAgendada,
  normalizarDescripcionTarea,
  tareaNoEsPasada,
} from "@/lib/tareas-programadas";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";

function leerPlantasIdsTarea(formulario) {
  try {
    const crudo = String(formulario.get("planta_ids") || "[]");
    const lista = JSON.parse(crudo);
    return Array.isArray(lista) ? lista.map((id) => String(id || "").trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

// Programa una tarea futura. No crea registros ni acciones de cultivo.
export async function programarTareaDesdeFormulario(formulario) {
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const descripcionCruda = String(formulario.get("descripcion") || "");
  const fecha = String(formulario.get("fecha") || "").trim();
  const plantaIds = leerPlantasIdsTarea(formulario);

  if (!unidadId) return { error: "Seleccioná una unidad." };

  const descripcion = normalizarDescripcionTarea(descripcionCruda);
  if (descripcion.error) return { error: descripcion.error };

  if (!tareaNoEsPasada(fecha, fechaHoy())) {
    return { error: "La fecha no puede ser anterior a hoy." };
  }

  if (!configuracionLista()) {
    return { error: "Falta la configuración de Supabase." };
  }

  const user = await obtenerSesionRapida();
  if (!user) return { error: "Tenés que iniciar sesión." };

  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("crear_tarea_programada", {
    p_unidad_id: unidadId,
    p_descripcion: descripcion.descripcion,
    p_fecha: fecha,
    p_planta_ids: plantaIds,
  });

  if (error) {
    const texto = error.message || "";
    if (texto.includes("Escribí la tarea")) return { error: "Escribí la tarea." };
    if (texto.includes("anterior a hoy")) return { error: "La fecha no puede ser anterior a hoy." };
    if (texto.includes("unidad")) return { error: "No se encontró la unidad." };
    return { error: "No se pudo agendar la tarea." };
  }

  const { data: unidad } = await supabase
    .from("unidades_cultivo")
    .select("espacio_id")
    .eq("id", unidadId)
    .maybeSingle();

  // En un Route Handler esto marca las pantallas para la próxima visita y no recarga /registros.
  revalidatePath("/calendario");
  revalidatePath("/cultivos");
  if (unidad?.espacio_id) {
    revalidatePath(`/cultivos/${unidad.espacio_id}`);
    revalidatePath(`/cultivos/${unidad.espacio_id}/unidades/${unidadId}`);
  }

  const cuando = etiquetaCuandoTareaAgendada(fecha, fechaHoy());
  return {
    ok: true,
    id: data,
    descripcion: descripcion.descripcion,
    fecha,
    mensaje: `${descripcion.descripcion}. Agendada para: ${cuando}.`,
  };
}
