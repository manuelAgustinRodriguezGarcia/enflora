"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  estadoPorEtapa,
  fechaHoy,
  fechaInicioConEtapas,
  fechaValida,
  filasDeHistorial,
  validarEtapaInicial,
} from "@/lib/etapas";
import { guardarMetodosPersonalizados } from "@/lib/metodos-usuario";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";
import { borrarArchivos } from "@/lib/fotos-servidor";
import { rutaFotoValida, rutaPerteneceAUsuario } from "@/lib/fotos";
import { validarAltaPlantasEnUnidad } from "@/lib/flora-beneficios-plantas-servidor";
import { aplicarVinculoGenetica, actualizarPlanta, insertarPlantas } from "@/lib/geneticas/plantas";
import { datosTipoUnidad, MAXIMO_PLANTAS, MAXIMO_UNIDADES, siguienteNumeroDeCiclo } from "@/lib/unidades";
import { bloqueoPorCiclosDeUnidad, bloqueoPorHistorialDeUnidad, textoErrorBorrado } from "@/lib/eliminar-cultivo";
import { asegurarCierresUnidad, congelarIdentidadCierreUnidad } from "@/app/cultivos/comparar/acciones";
import { cierreTieneGeneracionPosterior, hrefFichaCultivo } from "@/lib/generaciones-cultivo";
import { esUuid } from "@/lib/historial-registros";

const MAXIMO_PLANTAS_POR_ALTA = MAXIMO_PLANTAS;

async function sesion() {
  if (!configuracionLista()) return { error: "Falta la configuración de Supabase." };

  const supabase = await crearClienteServidor();
  const user = await obtenerSesionRapida();

  if (!user) redirect("/ingreso");
  return { supabase, user };
}

function leerPlantas(formulario) {
  try {
    const valor = JSON.parse(String(formulario.get("plantas") || ""));
    return Array.isArray(valor) ? valor : null;
  } catch {
    return null;
  }
}

function rutaUnidad(espacioId, unidadId) {
  return `/cultivos/${espacioId}/unidades/${unidadId}`;
}

export async function crearPlantas(_estado, formulario) {
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const lista = leerPlantas(formulario);

  if (!unidadId) return { error: "No se encontró la unidad." };
  if (!lista || lista.length < 1) return { error: "Seleccioná al menos una planta." };
  if (lista.length > MAXIMO_PLANTAS_POR_ALTA) {
    return { error: `Se pueden crear hasta ${MAXIMO_PLANTAS_POR_ALTA} plantas por alta.` };
  }

  const plantas = [];

  for (const item of lista) {
    const fechaInicio = String(item?.fechaInicio || "").trim() || fechaHoy();
    const fechaInicioEtapa = String(item?.fechaInicioEtapa || "").trim();
    const metodo = String(item?.metodo || "").trim();
    const etapa = String(item?.etapa || "").trim();

    if (item?.metodoIncompleto || metodo === "otro") {
      return { error: "Escribí el nombre del método." };
    }
    const errorEtapa = validarEtapaInicial(etapa, fechaInicioEtapa);
    if (errorEtapa) return { error: errorEtapa };
    if (fechaInicioEtapa > fechaHoy()) {
      return { error: "La fecha de inicio de la etapa no puede ser futura." };
    }
    if (!fechaValida(fechaInicio)) {
      return { error: "La fecha de inicio no es válida." };
    }
    if (fechaInicio > fechaHoy()) {
      return { error: "La fecha de inicio no puede ser futura." };
    }

    plantas.push({
      nombre: String(item?.nombre || "").trim(),
      genetica: String(item?.genetica || "").trim(),
      geneticaId: String(item?.geneticaId || "").trim(),
      metodo,
      sustrato: String(item?.sustrato || "").trim(),
      etapa,
      fechaInicio,
      fechaInicioEtapa,
    });
  }

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };

  const { supabase, user } = acceso;
  const { data: unidad } = await supabase
    .from("unidades_cultivo")
    .select("id, espacio_id")
    .eq("id", unidadId)
    .maybeSingle();

  if (!unidad) return { error: "No se encontró la unidad." };

  const cupo = await validarAltaPlantasEnUnidad(supabase, user.id, unidadId, lista.length);
  if (!cupo.ok) return { error: cupo.error };

  await asegurarCierresUnidad(unidadId);
  await congelarIdentidadCierreUnidad(unidadId);

  const { data: existentes, error: errorNumeros } = await supabase
    .from("plantas")
    .select("numero, estado")
    .eq("unidad_cultivo_id", unidadId);

  if (errorNumeros) return { error: "No se pudieron crear las plantas." };

  const errorMetodos = await guardarMetodosPersonalizados(
    supabase,
    user.id,
    plantas.map((planta) => planta.metodo)
  );
  if (errorMetodos) return { error: "No se pudo guardar el método." };

  const vinculadas = await aplicarVinculoGenetica(supabase, user.id, plantas);
  if (vinculadas.error) return { error: vinculadas.error };

  let numero = siguienteNumeroDeCiclo(existentes || []) - 1;

  const origenes = [];
  const filas = vinculadas.plantas.map((planta) => {
    numero += 1;
    origenes.push({
      unidad_cultivo_id: unidadId,
      numero,
      etapa: planta.etapa,
      fechaInicioEtapa: planta.fechaInicioEtapa,
    });
    return {
      unidad_cultivo_id: unidadId,
      numero,
      nombre: planta.nombre || `Planta ${numero}`,
      genetica: planta.genetica || null,
      genetica_id: planta.genetica_id,
      metodo: planta.metodo || null,
      sustrato: planta.sustrato || null,
      etapa: planta.etapa,
      fecha_inicio:
        fechaInicioConEtapas(planta.fechaInicio, [{ fecha_inicio: planta.fechaInicioEtapa }]) ||
        planta.fechaInicio,
      estado: estadoPorEtapa(planta.etapa),
    };
  });

  const { data: creadas, error } = await insertarPlantas(supabase, filas);
  if (error || !creadas?.length) return { error: "No se pudieron crear las plantas." };

  const historial = filasDeHistorial(creadas, origenes);
  if (historial.some((fila) => !fila)) {
    await supabase.from("plantas").delete().in("id", creadas.map((planta) => planta.id));
    return { error: "No se pudo guardar la etapa." };
  }

  const { error: errorHistorial } = await supabase.from("historial_etapas").insert(historial);
  if (errorHistorial) {
    await supabase.from("plantas").delete().in("id", creadas.map((planta) => planta.id));
    return { error: "No se pudo guardar la etapa." };
  }

  revalidatePath("/cultivos");
  revalidatePath("/inicio");
  revalidatePath(`/cultivos/${unidad.espacio_id}`);
  revalidatePath(rutaUnidad(unidad.espacio_id, unidadId));
  redirect(rutaUnidad(unidad.espacio_id, unidadId));
}

export async function editarPlanta(_estado, formulario) {
  const plantaId = String(formulario.get("planta_id") || "").trim();
  const unidadAnteriorId = String(formulario.get("unidad_anterior_id") || "").trim();
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const nombre = String(formulario.get("nombre") || "").trim();
  const genetica = String(formulario.get("genetica") || "").trim();
  const geneticaId = String(formulario.get("genetica_id") || "").trim();
  const metodo = String(formulario.get("metodo") || "").trim();
  const sustrato = String(formulario.get("sustrato") || "").trim();
  const fechaInicio = String(formulario.get("fecha_inicio") || "").trim() || fechaHoy();
  const estado = String(formulario.get("estado") || "").trim();
  const datos = { nombre, genetica, geneticaId, metodo, sustrato, fechaInicio, estadoPlanta: estado, unidadId };

  if (!nombre) return { error: "El nombre de la planta es obligatorio.", ...datos };
  if (estado !== "activa" && estado !== "finalizada") {
    return { error: "El estado es obligatorio.", ...datos };
  }
  if (!unidadId) return { error: "Seleccioná una unidad.", ...datos };
  if (!fechaValida(fechaInicio)) {
    return { error: "La fecha de inicio no es válida.", ...datos };
  }
  if (fechaInicio > fechaHoy()) {
    return { error: "La fecha de inicio no puede ser futura.", ...datos };
  }
  if (formulario.get("metodo_incompleto") === "si" || metodo === "otro") {
    return { error: "Escribí el nombre del método.", ...datos };
  }
  if (!plantaId || !unidadAnteriorId) return { error: "No se encontró la planta.", ...datos };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error, ...datos };

  const { supabase, user } = acceso;
  const { data: unidad } = await supabase
    .from("unidades_cultivo")
    .select("id, espacio_id")
    .eq("id", unidadId)
    .maybeSingle();

  if (!unidad) return { error: "No se encontró la unidad.", ...datos };

  const { data: unidadAnterior } = await supabase
    .from("unidades_cultivo")
    .select("espacio_id")
    .eq("id", unidadAnteriorId)
    .maybeSingle();

  const { data: actual } = await supabase
    .from("plantas")
    .select("numero, unidad_cultivo_id")
    .eq("id", plantaId)
    .eq("unidad_cultivo_id", unidadAnteriorId)
    .maybeSingle();

  if (!actual) return { error: "No se encontró la planta.", ...datos };

  const { data: etapasPlanta } = await supabase
    .from("historial_etapas")
    .select("fecha_inicio")
    .eq("planta_id", plantaId)
    .order("fecha_inicio", { ascending: true })
    .limit(1);
  const inicioPrimeraEtapa = String(etapasPlanta?.[0]?.fecha_inicio || "").slice(0, 10);
  if (inicioPrimeraEtapa && fechaInicio > inicioPrimeraEtapa) {
    return {
      error: "La fecha de inicio no puede ser posterior al inicio de la primera etapa.",
      ...datos,
    };
  }

  let numero = actual.numero;
  if (actual.unidad_cultivo_id !== unidadId) {
    const cupo = await validarAltaPlantasEnUnidad(supabase, user.id, unidadId, 1);
    if (!cupo.ok) return { error: cupo.error, ...datos };

    const { data: existentes, error: errorNumeros } = await supabase
      .from("plantas")
      .select("numero, estado")
      .eq("unidad_cultivo_id", unidadId);

    if (errorNumeros) return { error: "No se pudo editar la planta.", ...datos };
    numero = siguienteNumeroDeCiclo(existentes || []);
  }

  const errorMetodos = await guardarMetodosPersonalizados(supabase, user.id, [metodo]);
  if (errorMetodos) return { error: "No se pudo guardar el método.", ...datos };

  const vinculadas = await aplicarVinculoGenetica(supabase, user.id, [{ genetica, geneticaId }]);
  if (vinculadas.error) return { error: vinculadas.error, ...datos };
  const geneticaGuardada = vinculadas.plantas[0];

  const { data, error } = await actualizarPlanta(supabase, plantaId, unidadAnteriorId, {
    nombre,
    genetica: geneticaGuardada.genetica,
    genetica_id: geneticaGuardada.genetica_id,
    metodo: metodo || null,
    sustrato: sustrato || null,
    fecha_inicio: fechaInicio,
    estado,
    unidad_cultivo_id: unidadId,
    numero,
  });

  if (error || !data?.length) return { error: "No se pudo editar la planta.", ...datos };

  await asegurarCierresUnidad(unidadId);
  if (unidadAnteriorId && unidadAnteriorId !== unidadId) {
    await asegurarCierresUnidad(unidadAnteriorId);
  }

  revalidatePath("/cultivos");
  if (unidadAnterior?.espacio_id) {
    revalidatePath(`/cultivos/${unidadAnterior.espacio_id}`);
    revalidatePath(rutaUnidad(unidadAnterior.espacio_id, unidadAnteriorId));
  }
  revalidatePath(`/cultivos/${unidad.espacio_id}`);
  revalidatePath(rutaUnidad(unidad.espacio_id, unidadId));
  redirect(`/cultivos/${unidad.espacio_id}/unidades/${unidadId}/plantas/${plantaId}`);
}

function mensajeCambio(error) {
  const texto = String(error?.message || "");
  if (texto.includes("La fecha no puede ser anterior")) {
    return "La fecha no puede ser anterior al inicio de la etapa actual.";
  }
  if (texto.includes("Seleccioná una etapa")) return "Seleccioná una etapa.";
  if (texto.includes("La fecha de inicio no es válida")) return "La fecha de inicio no es válida.";
  if (texto.includes("No se encontró la planta")) return "No se encontró la planta.";
  if (texto.includes("Seleccioná al menos una planta")) return "Seleccioná al menos una planta.";
  if (texto.includes("Ninguna planta necesita cambio")) return "Ninguna planta necesita cambio.";
  return "No se pudo cambiar la etapa.";
}

function leerIdsPlantas(formulario) {
  const multiples = formulario
    .getAll("planta_id")
    .map((valor) => String(valor || "").trim())
    .filter(Boolean);
  if (multiples.length) return [...new Set(multiples)];

  try {
    const valor = JSON.parse(String(formulario.get("planta_ids") || ""));
    if (!Array.isArray(valor)) return [];
    return [...new Set(valor.map((item) => String(item || "").trim()).filter(Boolean))];
  } catch {
    return [];
  }
}

export async function cambiarEtapa(_estado, formulario) {
  const plantaId = String(formulario.get("planta_id") || "").trim();
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const espacioId = String(formulario.get("espacio_id") || "").trim();
  const etapa = String(formulario.get("etapa") || "").trim();
  const fecha = String(formulario.get("fecha_inicio") || "").trim();
  const datos = { etapa, fechaInicio: fecha };

  if (!plantaId || !unidadId || !espacioId) return { error: "No se encontró la planta.", ...datos };
  const errorEtapa = validarEtapaInicial(etapa, fecha);
  if (errorEtapa) return { error: errorEtapa, ...datos };
  if (fecha > fechaHoy()) return { error: "La fecha de inicio de la etapa no puede ser futura.", ...datos };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error, ...datos };

  const { data: planta } = await acceso.supabase
    .from("plantas")
    .select("id")
    .eq("id", plantaId)
    .eq("unidad_cultivo_id", unidadId)
    .maybeSingle();

  if (!planta) return { error: "No se encontró la planta.", ...datos };

  const { error } = await acceso.supabase.rpc("cambiar_etapa_planta", {
    p_planta_id: plantaId,
    p_etapa: etapa,
    p_fecha: fecha,
  });

  if (error) return { error: mensajeCambio(error), ...datos };

  await asegurarCierresUnidad(unidadId);

  revalidatePath("/cultivos");
  revalidatePath("/cultivos/comparar");
  revalidatePath(`/cultivos/${espacioId}`);
  revalidatePath(rutaUnidad(espacioId, unidadId));
  revalidatePath(`/cultivos/${espacioId}/unidades/${unidadId}/plantas/${plantaId}`);
  redirect(`/cultivos/${espacioId}/unidades/${unidadId}/plantas/${plantaId}`);
}

export async function cambiarEtapaMasiva(_estado, formulario) {
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const espacioId = String(formulario.get("espacio_id") || "").trim();
  const etapa = String(formulario.get("etapa") || "").trim();
  const fecha = String(formulario.get("fecha_inicio") || "").trim();
  const plantaIds = leerIdsPlantas(formulario);
  const datos = { etapa, fechaInicio: fecha, plantaIds };

  if (!unidadId || !espacioId) return { error: "No se encontró la unidad.", ...datos };
  if (!plantaIds.length) return { error: "Seleccioná al menos una planta.", ...datos };

  const errorEtapa = validarEtapaInicial(etapa, fecha);
  if (errorEtapa) return { error: errorEtapa, ...datos };
  if (fecha > fechaHoy()) return { error: "La fecha de inicio de la etapa no puede ser futura.", ...datos };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error, ...datos };

  const { data: plantas, error: errorPlantas } = await acceso.supabase
    .from("plantas")
    .select("id")
    .eq("unidad_cultivo_id", unidadId)
    .in("id", plantaIds);

  if (errorPlantas || !plantas || plantas.length !== plantaIds.length) {
    return { error: "No se encontró la planta.", ...datos };
  }

  const { data, error } = await acceso.supabase.rpc("cambiar_etapa_plantas", {
    p_planta_ids: plantaIds,
    p_etapa: etapa,
    p_fecha: fecha,
  });

  if (error) return { error: mensajeCambio(error), ...datos };

  await asegurarCierresUnidad(unidadId);

  revalidatePath("/cultivos");
  revalidatePath("/cultivos/comparar");
  revalidatePath(`/cultivos/${espacioId}`);
  revalidatePath(rutaUnidad(espacioId, unidadId));

  return {
    ok: true,
    actualizadas: data?.actualizadas ?? plantaIds.length,
    omitidas: data?.omitidas ?? 0,
    ...datos,
  };
}

export async function eliminarPlanta(_estado, formulario) {
  const plantaId = String(formulario.get("planta_id") || "").trim();
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const espacioId = String(formulario.get("espacio_id") || "").trim();

  if (!plantaId || !unidadId) return { error: "No se encontró la planta." };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };

  await asegurarCierresUnidad(unidadId);

  const { data: vinculoCierre } = await acceso.supabase
    .from("cierre_cultivo_plantas")
    .select("id")
    .eq("planta_id", plantaId)
    .maybeSingle();
  if (vinculoCierre?.id) {
    return { error: "No se puede eliminar una planta de un cultivo finalizado." };
  }

  const { data, error } = await acceso.supabase
    .from("plantas")
    .delete()
    .eq("id", plantaId)
    .eq("unidad_cultivo_id", unidadId)
    .select("id");

  if (error || !data?.length) return { error: "No se pudo eliminar la planta." };

  await asegurarCierresUnidad(unidadId);

  revalidatePath("/cultivos");
  revalidatePath("/cultivos/comparar");
  if (espacioId) {
    revalidatePath(`/cultivos/${espacioId}`);
    revalidatePath(`/cultivos/${espacioId}/unidades/${unidadId}`);
  }
  redirect(espacioId ? rutaUnidad(espacioId, unidadId) : "/cultivos");
}

export async function editarUnidad(_estado, formulario) {
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const espacioId = String(formulario.get("espacio_id") || "").trim();
  const cierreId = String(formulario.get("cierre_id") || "").trim();
  const nombre = String(formulario.get("nombre") || "").trim();
  const tipo = String(formulario.get("tipo") || "").trim();
  const tipoPersonalizado = String(formulario.get("tipo_personalizado") || "").trim();
  const datos = { nombre, tipo, tipoPersonalizado };

  if (!nombre) return { error: "El nombre es obligatorio.", ...datos };
  if (!unidadId || !espacioId) return { error: "No se encontró la unidad.", ...datos };
  if (cierreId && !esUuid(cierreId)) return { error: "No se encontró el cultivo terminado.", ...datos };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error, ...datos };

  const { data: espacio, error: errorEspacio } = await acceso.supabase
    .from("espacios")
    .select("id, tipo")
    .eq("id", espacioId)
    .maybeSingle();

  if (errorEspacio || !espacio) return { error: "No se encontró el espacio.", ...datos };

  const tipoUnidad = datosTipoUnidad(espacio.tipo, tipo, tipoPersonalizado);
  if (tipoUnidad.error) return { error: tipoUnidad.error, ...datos };

  let hayPosterior = false;
  if (cierreId) {
    const { data: cierre } = await acceso.supabase
      .from("cierres_cultivo")
      .select("id, unidad_cultivo_id, fecha_inicio, fecha_fin")
      .eq("id", cierreId)
      .eq("usuario_id", acceso.user.id)
      .maybeSingle();
    if (!cierre || cierre.unidad_cultivo_id !== unidadId) {
      return { error: "No se encontró el cultivo terminado.", ...datos };
    }

    const [{ data: plantasUnidad }, { data: cierresUnidad }] = await Promise.all([
      acceso.supabase.from("plantas").select("id, estado").eq("unidad_cultivo_id", unidadId),
      acceso.supabase
        .from("cierres_cultivo")
        .select("id, fecha_inicio, fecha_fin")
        .eq("unidad_cultivo_id", unidadId),
    ]);
    hayPosterior = cierreTieneGeneracionPosterior(cierre, {
      cierresUnidad: cierresUnidad || [],
      hayActivas: (plantasUnidad || []).some((planta) => planta.estado !== "finalizada"),
    });
  }

  if (hayPosterior) {
    const { error: errorCierre } = await acceso.supabase.rpc("guardar_identidad_cierre_cultivo", {
      p_cierre_id: cierreId,
      p_nombre_unidad: nombre,
      p_tipo_unidad: tipoUnidad.tipo,
      p_tipo_personalizado: tipoUnidad.tipo_personalizado,
    });
    if (errorCierre) return { error: "No se pudo editar el cultivo finalizado.", ...datos };
  } else {
    const { data: hermanas, error: errorHermanas } = await acceso.supabase
      .from("unidades_cultivo")
      .select("id, tipo")
      .eq("espacio_id", espacioId);

    if (errorHermanas) return { error: "No se pudo editar la unidad.", ...datos };

    const { data, error } = await acceso.supabase
      .from("unidades_cultivo")
      .update({
        nombre,
        tipo: tipoUnidad.tipo,
        tipo_personalizado: tipoUnidad.tipo_personalizado,
      })
      .eq("id", unidadId)
      .eq("espacio_id", espacioId)
      .select("id");

    if (error || !data?.length) return { error: "No se pudo editar la unidad.", ...datos };

    if (cierreId) {
      await acceso.supabase.rpc("guardar_identidad_cierre_cultivo", {
        p_cierre_id: cierreId,
        p_nombre_unidad: nombre,
        p_tipo_unidad: tipoUnidad.tipo,
        p_tipo_personalizado: tipoUnidad.tipo_personalizado,
      });
    }
  }

  revalidatePath(`/cultivos/${espacioId}`);
  revalidatePath(rutaUnidad(espacioId, unidadId));
  redirect(hrefFichaCultivo({ espacioId, unidadId, cierreId }));
}

function rutasPortadaValidas(ruta, miniatura, usuarioId, unidadId) {
  const prefijo = `${usuarioId}/portadas/${unidadId}/`;
  return (
    rutaPerteneceAUsuario(ruta, usuarioId) &&
    rutaPerteneceAUsuario(miniatura, usuarioId) &&
    rutaFotoValida(ruta) &&
    rutaFotoValida(miniatura) &&
    String(ruta).startsWith(prefijo) &&
    String(miniatura).startsWith(prefijo)
  );
}

function revalidarUnidad(espacioId, unidadId) {
  revalidatePath("/cultivos");
  revalidatePath(`/cultivos/${espacioId}`);
  revalidatePath(`/cultivos/${espacioId}/unidades/${unidadId}`);
}

async function rutasAnterioresPortada(supabase, rpc, params) {
  const { data, error } = await supabase.rpc(rpc, params);
  if (error) return { error: error.message || "No se pudo actualizar la portada.", rutas: [] };
  const fila = Array.isArray(data) ? data[0] : data;
  return {
    error: "",
    rutas: [fila?.ruta_anterior, fila?.miniatura_anterior].filter(Boolean),
  };
}

export async function guardarPortadaUnidad(_estado, formulario) {
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const espacioId = String(formulario.get("espacio_id") || "").trim();
  const ruta = String(formulario.get("ruta") || "").trim();
  const miniatura = String(formulario.get("miniatura") || "").trim();

  if (!unidadId || !espacioId) return { error: "No se encontró la unidad." };
  if (!ruta || !miniatura) return { error: "Falta la imagen de portada." };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };
  const { supabase, user } = acceso;

  if (!rutasPortadaValidas(ruta, miniatura, user.id, unidadId)) {
    await borrarArchivos(supabase, [ruta, miniatura]);
    return { error: "La ruta de la portada no es válida.", archivosLimpiados: true };
  }

  const resultado = await rutasAnterioresPortada(supabase, "establecer_portada_unidad", {
    p_unidad_id: unidadId,
    p_ruta: ruta,
    p_miniatura: miniatura,
  });

  if (resultado.error) {
    await borrarArchivos(supabase, [ruta, miniatura]);
    return { error: resultado.error, archivosLimpiados: true };
  }

  await borrarArchivos(supabase, resultado.rutas);
  revalidarUnidad(espacioId, unidadId);
  return { ok: true };
}

export async function quitarPortadaUnidad(_estado, formulario) {
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const espacioId = String(formulario.get("espacio_id") || "").trim();

  if (!unidadId || !espacioId) return { error: "No se encontró la unidad." };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };

  const resultado = await rutasAnterioresPortada(acceso.supabase, "quitar_portada_unidad", {
    p_unidad_id: unidadId,
  });

  if (resultado.error) return { error: resultado.error };

  await borrarArchivos(acceso.supabase, resultado.rutas);
  revalidarUnidad(espacioId, unidadId);
  return { ok: true };
}

export async function eliminarUnidad(_estado, formulario) {
  const unidadId = String(formulario.get("unidad_id") || "").trim();
  const espacioId = String(formulario.get("espacio_id") || "").trim();

  if (!unidadId || !espacioId) return { error: "No se encontró la unidad." };

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };

  const { data: unidad } = await acceso.supabase
    .from("unidades_cultivo")
    .select("portada_ruta, portada_miniatura")
    .eq("id", unidadId)
    .eq("espacio_id", espacioId)
    .maybeSingle();

  const rutasPortada = [unidad?.portada_ruta, unidad?.portada_miniatura].filter(Boolean);

  const bloqueo = await bloqueoPorCiclosDeUnidad(acceso.supabase, unidadId, espacioId);
  if (bloqueo) return bloqueo;

  const bloqueoHistorial = await bloqueoPorHistorialDeUnidad(acceso.supabase, unidadId);
  if (bloqueoHistorial) return bloqueoHistorial;

  const { data, error } = await acceso.supabase
    .from("unidades_cultivo")
    .delete()
    .eq("id", unidadId)
    .eq("espacio_id", espacioId)
    .select("id");

  if (error) {
    console.error("eliminarUnidad", error.code || "", error.message || "");
    return { error: textoErrorBorrado("unidad", error) };
  }

  if (!data?.length) return { error: "No se pudo eliminar la unidad: sigue en tu cuenta." };

  await borrarArchivos(acceso.supabase, rutasPortada);

  revalidatePath("/cultivos");
  revalidatePath(`/cultivos/${espacioId}`);
  redirect(`/cultivos/${espacioId}`);
}

export async function agregarUnidad(_estado, formulario) {
  const espacioId = String(formulario.get("espacio_id") || "").trim();
  let cultivo = null;

  try {
    cultivo = JSON.parse(String(formulario.get("cultivo") || ""));
  } catch {
    cultivo = null;
  }

  const unidad = Array.isArray(cultivo?.unidades) ? cultivo.unidades[0] : null;
  const nombre = String(unidad?.nombre || "").trim();
  const plantasEntrada = Array.isArray(unidad?.plantas) ? unidad.plantas : [];

  if (!espacioId) return { error: "No se encontró el espacio." };
  if (!nombre) return { error: "El nombre es obligatorio." };
  if (plantasEntrada.length < 1 || plantasEntrada.length > MAXIMO_PLANTAS_POR_ALTA) {
    return { error: "Seleccioná al menos una planta." };
  }

  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };

  const { supabase, user } = acceso;
  const { data: espacio, error: errorEspacio } = await supabase
    .from("espacios")
    .select("id, tipo")
    .eq("id", espacioId)
    .maybeSingle();

  if (errorEspacio || !espacio) return { error: "No se encontró el espacio." };

  const tipoUnidad = datosTipoUnidad(espacio.tipo, unidad?.tipo, unidad?.tipoPersonalizado);
  if (tipoUnidad.error) return { error: tipoUnidad.error };

  const { data: existentes, error: errorExistentes } = await supabase
    .from("unidades_cultivo")
    .select("id, tipo, numero")
    .eq("espacio_id", espacioId);

  if (errorExistentes) return { error: "No se pudo crear la unidad." };

  const lista = existentes || [];
  if (lista.length >= MAXIMO_UNIDADES) return { error: "Se pueden crear hasta 20 unidades." };

  let numero = 0;
  for (const item of lista) {
    if (item.numero > numero) numero = item.numero;
  }
  numero += 1;

  const filas = [];
  for (const planta of plantasEntrada) {
    const metodo = String(planta?.metodo || "").trim();
    const etapa = String(planta?.etapa || "").trim();
    const fechaInicioEtapa = String(planta?.fechaInicioEtapa || "").trim();
    if (metodo === "otro") return { error: "Escribí el nombre del método." };
    const errorEtapa = validarEtapaInicial(etapa, fechaInicioEtapa);
    if (errorEtapa) return { error: errorEtapa };
    if (fechaInicioEtapa > fechaHoy()) {
      return { error: "La fecha de inicio de la etapa no puede ser futura." };
    }
    filas.push({
      genetica: String(planta?.genetica || "").trim(),
      geneticaId: String(planta?.geneticaId || "").trim(),
      metodo,
      sustrato: String(planta?.sustrato || "").trim(),
      etapa,
      fechaInicioEtapa,
    });
  }

  const { data: creada, error: errorUnidad } = await supabase
    .from("unidades_cultivo")
    .insert({
      espacio_id: espacioId,
      nombre,
      tipo: tipoUnidad.tipo,
      tipo_personalizado: tipoUnidad.tipo_personalizado,
      numero,
    })
    .select("id")
    .single();

  if (errorUnidad || !creada) return { error: "No se pudo crear la unidad." };

  const cupo = await validarAltaPlantasEnUnidad(supabase, user.id, creada.id, filas.length);
  if (!cupo.ok) {
    await supabase.from("unidades_cultivo").delete().eq("id", creada.id);
    return { error: cupo.error };
  }

  const hoy = fechaHoy();
  const vinculadas = await aplicarVinculoGenetica(supabase, user.id, filas);
  if (vinculadas.error) {
    await supabase.from("unidades_cultivo").delete().eq("id", creada.id);
    return { error: vinculadas.error };
  }
  const origenes = [];
  const filasPlantas = vinculadas.plantas.map((planta, posicion) => {
    const n = posicion + 1;
    origenes.push({
      unidad_cultivo_id: creada.id,
      numero: n,
      etapa: planta.etapa,
      fechaInicioEtapa: planta.fechaInicioEtapa,
    });
    return {
      unidad_cultivo_id: creada.id,
      numero: n,
      nombre: `Planta ${n}`,
      genetica: planta.genetica || null,
      genetica_id: planta.genetica_id,
      metodo: planta.metodo || null,
      sustrato: planta.sustrato || null,
      etapa: planta.etapa,
      fecha_inicio: fechaInicioConEtapas(hoy, [{ fecha_inicio: planta.fechaInicioEtapa }]) || hoy,
      estado: estadoPorEtapa(planta.etapa),
    };
  });

  const { data: plantasCreadas, error: errorPlantas } = await insertarPlantas(supabase, filasPlantas);
  if (errorPlantas || !plantasCreadas?.length) {
    await supabase.from("unidades_cultivo").delete().eq("id", creada.id);
    return { error: "No se pudieron crear las plantas." };
  }

  const historial = filasDeHistorial(plantasCreadas, origenes);
  if (historial.some((fila) => !fila)) {
    await supabase.from("unidades_cultivo").delete().eq("id", creada.id);
    return { error: "No se pudo guardar la etapa." };
  }

  const { error: errorHistorial } = await supabase.from("historial_etapas").insert(historial);
  if (errorHistorial) {
    await supabase.from("unidades_cultivo").delete().eq("id", creada.id);
    return { error: "No se pudo guardar la etapa." };
  }

  const errorMetodos = await guardarMetodosPersonalizados(
    supabase,
    user.id,
    filasPlantas.map((planta) => planta.metodo)
  );

  if (errorMetodos) {
    await supabase.from("unidades_cultivo").delete().eq("id", creada.id);
    return { error: "No se pudo guardar el método." };
  }

  revalidatePath("/cultivos");
  revalidatePath("/inicio");
  revalidatePath(`/cultivos/${espacioId}`);
  redirect(`/cultivos/${espacioId}`);
}
