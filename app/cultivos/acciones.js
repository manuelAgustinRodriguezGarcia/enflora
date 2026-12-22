"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cargarListadoEspacios } from "@/lib/cargar-listado-espacios";
import { estadoPorEtapa, fechaHoy, fechaInicioConEtapas, filasDeHistorial, validarEtapaInicial } from "@/lib/etapas";
import { guardarMetodosPersonalizados } from "@/lib/metodos-usuario";
import { validarAltaPlantasEnUnidad } from "@/lib/flora-beneficios-plantas-servidor";
import { aplicarVinculoGenetica, insertarPlantas } from "@/lib/geneticas/plantas";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";
import { datosTipoUnidad, MAXIMO_PLANTAS, MAXIMO_UNIDADES, tipoUnidadPermitido } from "@/lib/unidades";
import { bloqueoPorCiclosDeEspacio, bloqueoPorHistorialDeUnidad, textoErrorBorrado } from "@/lib/eliminar-cultivo";

const MAXIMO_UNIDADES_CREAR = MAXIMO_UNIDADES;
const MAXIMO_PLANTAS_POR_ALTA = MAXIMO_PLANTAS;

export async function recargarListadoEspacios() {
  return cargarListadoEspacios({ origen: "reintento_cliente" });
}

function leerCultivo(formulario) {
  try {
    const valor = JSON.parse(String(formulario.get("cultivo") || ""));
    if (!valor || typeof valor !== "object") return null;
    return valor;
  } catch {
    return null;
  }
}

export async function crearCultivo(_estado, formulario) {
  const cultivo = leerCultivo(formulario);
  const nombre = String(cultivo?.nombre || "").trim();
  const tipo = String(cultivo?.tipo || "").trim();
  const unidades = Array.isArray(cultivo?.unidades) ? cultivo.unidades : null;

  if (!nombre) return { error: "El nombre es obligatorio." };
  if (tipo !== "interior" && tipo !== "exterior") {
    return { error: "Seleccioná un tipo de espacio." };
  }
  if (!unidades || unidades.length < 1 || unidades.length > MAXIMO_UNIDADES_CREAR) {
    return { error: "Seleccioná un tipo de unidad." };
  }

  const filasUnidades = [];
  const plantasPorUnidad = [];

  for (let indice = 0; indice < unidades.length; indice += 1) {
    const unidad = unidades[indice];
    const nombreUnidad = String(unidad?.nombre || "").trim();
    const tipoUnidad = String(unidad?.tipo || "").trim();
    const plantas = Array.isArray(unidad?.plantas) ? unidad.plantas : [];
    const datosTipo = datosTipoUnidad(tipo, tipoUnidad, unidad?.tipoPersonalizado);

    if (!nombreUnidad) return { error: "El nombre es obligatorio." };
    if (datosTipo.error) return { error: datosTipo.error };
    if (plantas.length < 1 || plantas.length > MAXIMO_PLANTAS_POR_ALTA) {
      return { error: "Seleccioná al menos una planta." };
    }

    const filas = [];
    for (const planta of plantas) {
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

    filasUnidades.push({
      nombre: nombreUnidad,
      tipo: datosTipo.tipo,
      tipo_personalizado: datosTipo.tipo_personalizado,
      numero: indice + 1,
    });
    plantasPorUnidad.push(filas);
  }

  if (!configuracionLista()) return { error: "Falta la configuración de Supabase." };

  const supabase = await crearClienteServidor();
  const user = await obtenerSesionRapida();

  if (!user) redirect("/ingreso");

  const { data: espacio, error: errorEspacio } = await supabase
    .from("espacios")
    .insert({ usuario_id: user.id, nombre, tipo })
    .select("id")
    .single();

  if (errorEspacio || !espacio) return { error: "No se pudo crear el espacio." };

  const { data: unidadesCreadas, error: errorUnidades } = await supabase
    .from("unidades_cultivo")
    .insert(filasUnidades.map((unidad) => ({ ...unidad, espacio_id: espacio.id })))
    .select("id, numero");

  if (errorUnidades || !unidadesCreadas?.length) {
    await supabase.from("espacios").delete().eq("id", espacio.id);
    return { error: "No se pudo crear el espacio." };
  }

  const porNumero = new Map(unidadesCreadas.map((unidad) => [unidad.numero, unidad.id]));

  for (let indice = 0; indice < unidadesCreadas.length; indice += 1) {
    const unidadId = unidadesCreadas[indice].id;
    const cantidad = plantasPorUnidad[indice]?.length ?? 0;
    const cupo = await validarAltaPlantasEnUnidad(supabase, user.id, unidadId, cantidad);
    if (!cupo.ok) {
      await supabase.from("espacios").delete().eq("id", espacio.id);
      return { error: cupo.error };
    }
  }

  const filasPlantas = [];
  const origenes = [];
  const hoy = fechaHoy();
  const vinculadasPorUnidad = [];

  for (const plantas of plantasPorUnidad) {
    const vinculadas = await aplicarVinculoGenetica(supabase, user.id, plantas);
    if (vinculadas.error) {
      await supabase.from("espacios").delete().eq("id", espacio.id);
      return { error: vinculadas.error };
    }
    vinculadasPorUnidad.push(vinculadas.plantas);
  }

  vinculadasPorUnidad.forEach((plantas, indice) => {
    const unidadId = porNumero.get(indice + 1);
    plantas.forEach((planta, posicion) => {
      const numero = posicion + 1;
      filasPlantas.push({
        unidad_cultivo_id: unidadId,
        numero,
        nombre: `Planta ${numero}`,
        genetica: planta.genetica || null,
        genetica_id: planta.genetica_id,
        metodo: planta.metodo || null,
        sustrato: planta.sustrato || null,
        etapa: planta.etapa,
        fecha_inicio: fechaInicioConEtapas(hoy, [{ fecha_inicio: planta.fechaInicioEtapa }]) || hoy,
        estado: estadoPorEtapa(planta.etapa),
      });
      origenes.push({
        unidad_cultivo_id: unidadId,
        numero,
        etapa: planta.etapa,
        fechaInicioEtapa: planta.fechaInicioEtapa,
      });
    });
  });

  const { data: plantasCreadas, error: errorPlantas } = await insertarPlantas(supabase, filasPlantas);

  if (errorPlantas || !plantasCreadas?.length) {
    await supabase.from("espacios").delete().eq("id", espacio.id);
    return { error: "No se pudieron crear las plantas." };
  }

  const historial = filasDeHistorial(plantasCreadas, origenes);
  if (historial.some((fila) => !fila)) {
    await supabase.from("espacios").delete().eq("id", espacio.id);
    return { error: "No se pudo guardar la etapa." };
  }

  const { error: errorHistorial } = await supabase.from("historial_etapas").insert(historial);
  if (errorHistorial) {
    await supabase.from("espacios").delete().eq("id", espacio.id);
    return { error: "No se pudo guardar la etapa." };
  }

  const errorMetodos = await guardarMetodosPersonalizados(
    supabase,
    user.id,
    filasPlantas.map((planta) => planta.metodo)
  );

  if (errorMetodos) {
    await supabase.from("espacios").delete().eq("id", espacio.id);
    return { error: "No se pudo guardar el método." };
  }

  revalidatePath("/cultivos");
  revalidatePath("/inicio");
  redirect(`/cultivos/${espacio.id}`);
}

export async function editarEspacio(_estado, formulario) {
  const espacioId = String(formulario.get("espacio_id") || "").trim();
  const nombre = String(formulario.get("nombre") || "").trim();
  const tipo = String(formulario.get("tipo") || "").trim();

  if (!nombre) {
    return { error: "El nombre es obligatorio.", nombre, tipo };
  }

  if (tipo !== "interior" && tipo !== "exterior") {
    return { error: "Seleccioná un tipo de espacio.", nombre, tipo };
  }

  if (!espacioId) {
    return { error: "No se encontró el espacio.", nombre, tipo };
  }

  if (!configuracionLista()) {
    return { error: "Falta la configuración de Supabase.", nombre, tipo };
  }

  const supabase = await crearClienteServidor();
  const user = await obtenerSesionRapida();

  if (!user) {
    redirect("/ingreso");
  }

  const { data: unidades, error: errorUnidades } = await supabase
    .from("unidades_cultivo")
    .select("tipo")
    .eq("espacio_id", espacioId);

  if (errorUnidades) {
    return { error: "No se pudo editar el espacio.", nombre, tipo };
  }

  const incompatible = (unidades || []).some((unidad) => !tipoUnidadPermitido(tipo, unidad.tipo));
  if (incompatible) {
    return {
      error: "No se puede cambiar el tipo porque hay unidades que no corresponden.",
      nombre,
      tipo,
    };
  }

  const { data, error } = await supabase
    .from("espacios")
    .update({ nombre, tipo })
    .eq("id", espacioId)
    .select("id");

  if (error || !data?.length) {
    return { error: "No se pudo editar el espacio.", nombre, tipo };
  }

  revalidatePath("/cultivos");
  revalidatePath(`/cultivos/${espacioId}`);
  redirect(`/cultivos/${espacioId}`);
}

export async function eliminarEspacio(_estado, formulario) {
  const espacioId = String(formulario.get("espacio_id") || "").trim();

  if (!espacioId) {
    return { error: "No se encontró el espacio." };
  }

  if (!configuracionLista()) {
    return { error: "Falta la configuración de Supabase." };
  }

  const supabase = await crearClienteServidor();
  const user = await obtenerSesionRapida();

  if (!user) {
    redirect("/ingreso");
  }

  const bloqueo = await bloqueoPorCiclosDeEspacio(supabase, espacioId);
  if (bloqueo) return bloqueo;

  const { data: unidadesEspacio } = await supabase.from("unidades_cultivo").select("id").eq("espacio_id", espacioId);
  for (const unidad of unidadesEspacio || []) {
    const bloqueoHistorial = await bloqueoPorHistorialDeUnidad(supabase, unidad.id);
    if (bloqueoHistorial) return bloqueoHistorial;
  }

  const { data, error } = await supabase
    .from("espacios")
    .delete()
    .eq("id", espacioId)
    .select("id");

  if (error) {
    console.error("eliminarEspacio", error.code || "", error.message || "");
    return { error: textoErrorBorrado("espacio", error) };
  }

  if (!data?.length) {
    return { error: "No se pudo eliminar el espacio: sigue en tu cuenta." };
  }

  revalidatePath("/cultivos");
  revalidatePath(`/cultivos/${espacioId}`);
  redirect("/cultivos");
}
