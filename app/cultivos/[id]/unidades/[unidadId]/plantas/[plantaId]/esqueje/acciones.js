"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { asegurarCierresUnidad, congelarIdentidadCierreUnidad } from "@/app/cultivos/comparar/acciones";
import { validarAltaPlantasEnUnidad } from "@/lib/flora-beneficios-plantas-servidor";
import { resolverBeneficiosFlora } from "@/lib/flora-beneficios-servidor";
import { mensajeErrorEsqueje, validarAltaEsqueje } from "@/lib/esquejes-adn";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";
import { MAXIMO_PLANTAS } from "@/lib/unidades";

async function sesion() {
  if (!configuracionLista()) return { error: "Falta la configuración de Supabase." };
  const supabase = await crearClienteServidor();
  const user = await obtenerSesionRapida();
  if (!user) redirect("/ingreso");
  return { supabase, user };
}

export async function crearEsqueje(_estado, formulario) {
  const validado = validarAltaEsqueje({
    plantaMadreId: formulario.get("planta_madre_id"),
    nombre: formulario.get("nombre"),
    fechaInicio: formulario.get("fecha_inicio"),
    etapa: formulario.get("etapa"),
    destino: formulario.get("destino"),
    unidadId: formulario.get("unidad_id"),
    espacioId: formulario.get("espacio_id"),
    nombreUnidad: formulario.get("nombre_unidad"),
    tipoUnidad: formulario.get("tipo_unidad"),
    tipoPersonalizado: formulario.get("tipo_personalizado"),
    nombreEspacio: formulario.get("nombre_espacio"),
    tipoEspacio: formulario.get("tipo_espacio"),
    adnHabilitado: true,
    claveIdempotencia: formulario.get("clave_idempotencia") || randomUUID(),
  });

  if (validado.error) return { error: validado.error };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };

  const { supabase, user } = acceso;
  const datos = validado.datos;

  const { data: madre } = await supabase
    .from("plantas")
    .select("id")
    .eq("id", datos.plantaMadreId)
    .maybeSingle();

  if (!madre) return { error: "No se encontró la planta madre." };

  let limite = MAXIMO_PLANTAS;
  if (datos.destino === "unidad") {
    const cupo = await validarAltaPlantasEnUnidad(supabase, user.id, datos.unidadId, 1);
    if (!cupo.ok) return { error: cupo.error };
    limite = cupo.limite || MAXIMO_PLANTAS;
    await asegurarCierresUnidad(datos.unidadId);
    await congelarIdentidadCierreUnidad(datos.unidadId);
  } else {
    const beneficios = await resolverBeneficiosFlora(supabase, user.id, {
      unidadCultivoId: datos.unidadId || undefined,
    });
    limite = beneficios.limitePlantas || MAXIMO_PLANTAS;
  }

  const { data, error } = await supabase.rpc("crear_esqueje", {
    p_planta_madre_id: datos.plantaMadreId,
    p_nombre: datos.nombre,
    p_fecha_inicio: datos.fechaInicio,
    p_etapa: datos.etapa,
    p_adn_habilitado: datos.adnHabilitado,
    p_clave_idempotencia: datos.claveIdempotencia,
    p_limite_plantas: limite,
    p_unidad_id: datos.destino === "unidad" ? datos.unidadId : null,
    p_espacio_id: datos.destino === "nueva_unidad" ? datos.espacioId : null,
    p_nombre_unidad: datos.destino === "unidad" ? null : datos.nombreUnidad,
    p_tipo_unidad: datos.destino === "unidad" ? null : datos.tipoUnidad,
    p_tipo_personalizado: datos.destino === "unidad" ? null : datos.tipoPersonalizado || null,
    p_nombre_espacio: datos.destino === "nuevo_espacio" ? datos.nombreEspacio : null,
    p_tipo_espacio: datos.destino === "nuevo_espacio" ? datos.tipoEspacio : null,
  });

  if (error) return { error: mensajeErrorEsqueje(error) };

  const resultado = Array.isArray(data) ? data[0] : data;
  if (!resultado?.planta_id || !resultado?.unidad_id || !resultado?.espacio_id) {
    return { error: "No se pudo crear el esqueje." };
  }

  revalidatePath("/cultivos");
  revalidatePath("/inicio");
  revalidatePath(`/cultivos/${resultado.espacio_id}`);
  revalidatePath(`/cultivos/${resultado.espacio_id}/unidades/${resultado.unidad_id}`);

  return {
    ok: true,
    plantaId: resultado.planta_id,
    unidadId: resultado.unidad_id,
    espacioId: resultado.espacio_id,
    href: `/cultivos/${resultado.espacio_id}/unidades/${resultado.unidad_id}/plantas/${resultado.planta_id}`,
  };
}
