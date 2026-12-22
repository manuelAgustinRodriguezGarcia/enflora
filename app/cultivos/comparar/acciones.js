"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fechaHoyArgentina, validarResultadoCierre } from "@/lib/comparacion-cultivos";
import { cargarFechaUltimoRegistroCierre, esquemaComparacionAusente } from "@/lib/cargar-comparacion-cultivos";
import { esUuid } from "@/lib/historial-registros";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";

async function sesion() {
  if (!configuracionLista()) return { error: "Falta la configuración de Supabase." };
  const supabase = await crearClienteServidor();
  const user = await obtenerSesionRapida();
  if (!user) redirect("/ingreso");
  return { supabase, user };
}

export async function guardarResultadoCultivo(_estado, formulario) {
  const cierreId = String(formulario.get("cierre_id") || "").trim();
  const fechaFin = String(formulario.get("fecha_fin") || "").trim();
  const produccion = String(formulario.get("produccion_gramos") || "").trim();
  const observaciones = String(formulario.get("observaciones") || "").trim();
  const fechaInicio = String(formulario.get("fecha_inicio") || "").trim();
  const espacioId = String(formulario.get("espacio_id") || "").trim();
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const datos = { fechaFin, produccion, observaciones };

  if (!esUuid(cierreId)) return { error: "No se encontró el cultivo terminado.", ...datos };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error, ...datos };

  const { data: cierre } = await acceso.supabase
    .from("cierres_cultivo")
    .select("id, usuario_id, fecha_inicio, unidad_cultivo_id")
    .eq("id", cierreId)
    .eq("usuario_id", acceso.user.id)
    .maybeSingle();

  if (!cierre) return { error: "No se encontró el cultivo terminado.", ...datos };

  const fechaUltimoRegistro = await cargarFechaUltimoRegistroCierre(acceso.supabase, cierre);
  const validado = validarResultadoCierre({
    fechaFin,
    produccion,
    observaciones,
    fechaInicio: fechaInicio || cierre.fecha_inicio,
    fechaUltimoRegistro,
    fechaHoy: fechaHoyArgentina(),
  });
  if (validado.error) return { error: validado.error, ...datos };

  const { error } = await acceso.supabase.rpc("guardar_resultado_cierre", {
    p_cierre_id: cierreId,
    p_fecha_fin: validado.fechaFin,
    p_produccion_gramos: validado.produccionGramos,
    p_observaciones: validado.observaciones,
  });

  if (error) {
    if (esquemaComparacionAusente(error)) {
      return { error: "Falta aplicar la actualización de comparación en la base.", ...datos };
    }
    const texto = String(error.message || "");
    if (texto.includes("todavía no está terminado")) return { error: "Ese cultivo todavía no está terminado.", ...datos };
    if (texto.includes("anterior al inicio")) {
      return { error: "La fecha de finalización no puede ser anterior al inicio.", ...datos };
    }
    return { error: "No se pudieron guardar los resultados.", ...datos };
  }

  revalidatePath("/cultivos");
  revalidatePath("/cultivos/comparar");
  if (espacioId && unidadId) {
    revalidatePath(`/cultivos/${espacioId}/unidades/${unidadId}`);
  }
  return { ok: true, ...datos };
}

export async function asegurarCierresUnidad(unidadId) {
  if (!esUuid(unidadId) || !configuracionLista()) return;
  const supabase = await crearClienteServidor();
  const user = await obtenerSesionRapida();
  if (!user) return;
  await supabase.rpc("asegurar_cierre_unidad", { p_unidad_id: unidadId });
}

export async function congelarIdentidadCierreUnidad(unidadId) {
  if (!esUuid(unidadId) || !configuracionLista()) return;
  const supabase = await crearClienteServidor();
  const user = await obtenerSesionRapida();
  if (!user) return;
  await supabase.rpc("congelar_identidad_cierre_unidad", { p_unidad_id: unidadId });
}
