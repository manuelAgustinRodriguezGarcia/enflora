import "server-only";

import { contextoAdnParaFlora } from "@/lib/esquejes-adn";
import { FUENTE_CULTIVO, respuestaFlora } from "@/lib/flora-contrato";
import { resolverPlanta, resolverUnidad } from "@/lib/flora-entidades";
import { leerProcedenciaPlanta } from "@/lib/cargar-adn-canabico";

async function requiereSesionFlora(supabase) {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    return { ok: false, error: "Se requiere una sesión autenticada." };
  }
  return { ok: true, usuario: data.user };
}

async function plantasVivas(supabase, ids) {
  const unicos = [...new Set((ids || []).filter(Boolean))];
  if (!unicos.length) return {};
  const { data } = await supabase
    .from("plantas")
    .select("id, nombre, genetica, fecha_inicio, estado, unidad_cultivo_id")
    .in("id", unicos);
  const vivas = {};
  for (const planta of data || []) vivas[planta.id] = planta;
  return vivas;
}

async function historialCompacto(supabase, plantaId) {
  const [{ data: etapas }, { data: registros }] = await Promise.all([
    supabase
      .from("historial_etapas")
      .select("etapa, fecha_inicio, fecha_fin")
      .eq("planta_id", plantaId)
      .order("fecha_inicio", { ascending: true })
      .limit(12),
    supabase
      .from("registro_plantas")
      .select("registros(id, fecha_evento, observacion, registro_acciones(clave_nativa, nombre))")
      .eq("planta_id", plantaId)
      .limit(8),
  ]);

  return {
    etapas: (etapas || []).map((fila) => ({
      etapa: fila.etapa,
      fecha_inicio: fila.fecha_inicio,
      fecha_fin: fila.fecha_fin,
    })),
    registros: (registros || [])
      .map((fila) => fila.registros)
      .filter(Boolean)
      .map((registro) => ({
        fecha_evento: registro.fecha_evento,
        observacion: registro.observacion || "",
        acciones: (registro.registro_acciones || []).map((accion) => accion.nombre || accion.clave_nativa),
      })),
  };
}

export async function consultarAdnCanabico(supabase, opciones = {}) {
  const sesion = await requiereSesionFlora(supabase);
  if (!sesion.ok) {
    return respuestaFlora({
      fuente: FUENTE_CULTIVO,
      tipoConsulta: "adn_canabico",
      datos: null,
      error: sesion.error,
    });
  }

  const resuelta = await resolverPlanta(supabase, {
    plantaId: opciones.plantaId,
    nombre: opciones.nombrePlanta,
    unidadId: opciones.unidadId,
  });
  if (resuelta.error || !resuelta.planta) {
    return respuestaFlora({
      fuente: FUENTE_CULTIVO,
      tipoConsulta: "adn_canabico",
      datos: null,
      error: resuelta.error || "No se encontró la planta.",
      ambiguedades: resuelta.ambiguedades,
    });
  }

  const planta = resuelta.planta;
  const unidad = await resolverUnidad(supabase, { unidadId: planta.unidad_cultivo_id });
  const lectura = await leerProcedenciaPlanta(supabase, planta.id);
  if (lectura.error) {
    return respuestaFlora({
      fuente: FUENTE_CULTIVO,
      tipoConsulta: "adn_canabico",
      datos: null,
      error: lectura.error,
    });
  }

  if (!lectura.procedencia?.adn_habilitado) {
    return respuestaFlora({
      fuente: FUENTE_CULTIVO,
      tipoConsulta: "adn_canabico",
      datos: contextoAdnParaFlora({ procedencia: lectura.procedencia, plantaActual: planta }),
      entidades: { planta_id: planta.id, unidad_id: planta.unidad_cultivo_id },
      limitaciones: [
        lectura.procedencia
          ? "El ADN canábico no está habilitado en esta planta."
          : "Esta planta no proviene de un esqueje con ADN canábico.",
      ],
    });
  }

  const ids = [...(lectura.procedencia.linaje || []).map((item) => item?.planta_id), planta.id];
  const vivas = await plantasVivas(supabase, ids);
  const incluirHistorial = Boolean(opciones.incluirHistorial);
  const historiales = {};

  if (incluirHistorial) {
    for (const id of ids) {
      if (!vivas[id]) continue;
      historiales[id] = await historialCompacto(supabase, id);
    }
  }

  const plantaActual = {
    ...planta,
    espacioNombre: unidad.unidad?.espacios?.nombre || "",
    unidadNombre: unidad.unidad?.nombre || "",
  };

  return respuestaFlora({
    fuente: FUENTE_CULTIVO,
    tipoConsulta: "adn_canabico",
    datos: contextoAdnParaFlora({
      procedencia: lectura.procedencia,
      plantaActual,
      vivas,
      incluirHistorial,
      historiales,
    }),
    entidades: {
      planta_id: planta.id,
      unidad_id: planta.unidad_cultivo_id,
    },
    metadatos: {
      historial_bajo_demanda: !incluirHistorial,
    },
    limitaciones: incluirHistorial
      ? ["El historial de cada generación pertenece a esa planta. No mezcles mediciones entre generaciones."]
      : ["Pedí incluir_historial solo si hace falta el seguimiento de una generación anterior."],
  });
}
