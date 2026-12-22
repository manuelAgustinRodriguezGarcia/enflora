import {
  cargarHistorialRegistros,
} from "@/lib/cargar-registros";
import { firmarPortadas } from "@/lib/cargar-fotos";
import { adjuntarMiniaturas } from "@/lib/fotos-servidor";
import { consultarUnidad } from "@/lib/consultar-unidad";
import {
  construirHistorialVista,
  fechaInicioAlcanceHistorial,
  filtrarPlantasPorGenetica,
  normalizarEtapasPlanta,
  puntosMedicionDesdeRegistros,
} from "@/lib/historial-vista-cultivo";
import {
  DIAS_POR_PAGINA_HISTORIAL,
  fusionarLotePorDias,
} from "@/lib/historial-paginacion-dias";
import { diaArgentina, esUuid, limitesFechaHistorial } from "@/lib/historial-registros";
import { fechaHoy, fechaValida } from "@/lib/etapas";
import {
  cierreTieneGeneracionPosterior,
  idsPlantasEnCierre,
  plantasParaConsultaUnidad,
  unidadConIdentidadDeCierre,
} from "@/lib/generaciones-cultivo";

async function escanearResumenAlcance(supabase, filtros, plantasAlcance, contextoMediciones = null) {
  const limites = limitesFechaHistorial(filtros.desde, filtros.hasta);
  if (!limites) {
    return {
      diasRegistrados: 0,
      fotos: 0,
      fotosDeRegistros: 0,
      mediciones: 0,
      acciones: 0,
      etapas: 0,
      plantas: plantasAlcance.length,
      rango: { desde: "", hasta: "" },
    };
  }

  const dias = new Set();
  const fotos = new Set();
  const puntosMedicion = [];
  let mediciones = 0;
  let acciones = 0;
  let desde = "";
  let hasta = "";
  let cursor = filtros.cursor;
  let continuar = true;

  while (continuar) {
    const pagina = await cargarHistorialRegistros(supabase, { ...filtros, cursor });
    if (pagina.error) break;
    const filas = pagina.registros || [];
    if (!filas.length) break;

    if (contextoMediciones) {
      puntosMedicion.push(...puntosMedicionDesdeRegistros(filas, contextoMediciones));
    }

    for (const registro of filas) {
      const dia = diaArgentina(registro.fecha_evento);
      if (dia) {
        dias.add(dia);
        if (!hasta || dia > hasta) hasta = dia;
        if (!desde || dia < desde) desde = dia;
      }
      mediciones += (registro.registro_parametros || []).length;
      acciones += (registro.registro_acciones || []).length;
      for (const foto of registro.registro_fotos || []) {
        if (foto?.id) fotos.add(foto.id);
      }
    }

    if (!pagina.hayMas) {
      continuar = false;
      break;
    }
    const ultimo = filas[filas.length - 1];
    cursor = { fecha: ultimo.fecha_evento, id: ultimo.id };
  }

  let etapas = 0;
  if (filtros.plantaId) {
    const { count } = await supabase
      .from("historial_etapas")
      .select("id", { count: "exact", head: true })
      .eq("planta_id", filtros.plantaId);
    etapas = count || 0;
  } else if (plantasAlcance.length) {
    const ids = plantasAlcance.map((planta) => planta.id);
    const { count } = await supabase
      .from("historial_etapas")
      .select("id", { count: "exact", head: true })
      .in("planta_id", ids);
    etapas = count || 0;
  }

  return {
    diasRegistrados: dias.size,
    fotos: fotos.size,
    fotosDeRegistros: fotos.size,
    mediciones,
    acciones,
    etapas,
    plantas: plantasAlcance.length,
    rango: { desde, hasta },
    puntosMedicion,
  };
}

export async function cargarRegistrosHistorialPorDias(supabase, filtros, { diasObjetivo = DIAS_POR_PAGINA_HISTORIAL } = {}) {
  const acumulado = [];
  let cursor = filtros.cursor || null;
  let hayMasServidor = true;
  let iteraciones = 0;

  while (hayMasServidor && iteraciones < 12) {
    iteraciones += 1;
    const pagina = await cargarHistorialRegistros(supabase, { ...filtros, cursor });
    if (pagina.error) return { error: true, registros: [], hayMas: false, cursor: null };
    const nuevos = pagina.registros || [];
    acumulado.push(...nuevos);

    const fusion = fusionarLotePorDias(acumulado, diasObjetivo);
    if (fusion.diasCargados >= diasObjetivo || !pagina.hayMas) {
      return {
        error: false,
        registros: fusion.registros,
        hayMas: pagina.hayMas || fusion.hayMas,
        cursor: fusion.cursor,
      };
    }

    const ultimo = nuevos[nuevos.length - 1];
    if (!ultimo) {
      hayMasServidor = false;
      break;
    }
    cursor = { fecha: ultimo.fecha_evento, id: ultimo.id };
    hayMasServidor = pagina.hayMas;
  }

  const fusion = fusionarLotePorDias(acumulado, diasObjetivo);
  return {
    error: false,
    registros: fusion.registros,
    hayMas: fusion.hayMas,
    cursor: fusion.cursor,
  };
}

const PAGINAS_MAXIMAS_HASTA_REGISTRO = 30;

export async function completarHistorialHastaRegistro(supabase, filtros, pagina, registroId) {
  if (!pagina || pagina.error || !esUuid(registroId)) return pagina;
  const registros = [...(pagina.registros || [])];
  const vistos = new Set(registros.map((item) => item?.id).filter(Boolean));
  let hayMas = Boolean(pagina.hayMas);
  let cursor = pagina.cursor || null;
  let paginas = 0;

  while (hayMas && cursor && !vistos.has(registroId) && paginas < PAGINAS_MAXIMAS_HASTA_REGISTRO) {
    paginas += 1;
    const siguiente = await cargarRegistrosHistorialPorDias(supabase, { ...filtros, cursor });
    if (siguiente.error) break;
    for (const item of siguiente.registros || []) {
      if (!item?.id || vistos.has(item.id)) continue;
      vistos.add(item.id);
      registros.push(item);
    }
    hayMas = Boolean(siguiente.hayMas);
    cursor = siguiente.cursor || null;
    if (!(siguiente.registros || []).length) break;
  }

  return {
    error: false,
    registros,
    hayMas,
    cursor,
  };
}

async function idsPlantasCerradasHistorial(supabase, plantaIds) {
  const ids = [...new Set((plantaIds || []).filter(Boolean))];
  if (!ids.length) return new Set();
  const { data, error } = await supabase.from("cierre_cultivo_plantas").select("planta_id").in("planta_id", ids);
  if (error) return new Set();
  return idsPlantasEnCierre(data || []);
}

export async function cargarHistorialVistaUnidad(supabase, filtros, { registroId = "" } = {}) {
  if (!filtros?.unidadId) {
    return { error: "Seleccioná una unidad de cultivo.", historial: null };
  }

  const lectura = await consultarUnidad(supabase, { unidadId: filtros.unidadId });
  if (lectura.error || !lectura.unidad) {
    return { error: "No se encontró la unidad.", historial: null };
  }

  let unidad = lectura.unidad;
  if (fechaValida(filtros.hasta)) {
    const [{ data: cierresUnidad }, { data: plantasUnidad }] = await Promise.all([
      supabase
        .from("cierres_cultivo")
        .select("id, nombre_unidad, tipo_unidad, tipo_personalizado, fecha_inicio, fecha_fin")
        .eq("unidad_cultivo_id", unidad.id),
      supabase.from("plantas").select("id, estado").eq("unidad_cultivo_id", unidad.id),
    ]);
    const cierreHistorial =
      (cierresUnidad || []).find(
        (cierre) =>
          String(cierre.fecha_inicio || "") === String(filtros.desde || "") &&
          String(cierre.fecha_fin || "") === String(filtros.hasta || "")
      ) ||
      (cierresUnidad || []).find((cierre) => String(cierre.fecha_fin || "") === String(filtros.hasta || ""));
    if (cierreHistorial) {
      const hayPosterior = cierreTieneGeneracionPosterior(cierreHistorial, {
        cierresUnidad: cierresUnidad || [],
        hayActivas: (plantasUnidad || []).some((planta) => planta.estado !== "finalizada"),
      });
      unidad = unidadConIdentidadDeCierre(unidad, cierreHistorial, hayPosterior);
    }
  }
  const [espacioRespuesta, plantasRespuesta] = await Promise.all([
    supabase.from("espacios").select("id, nombre, tipo").eq("id", unidad.espacio_id).maybeSingle(),
    supabase
      .from("plantas")
      .select("id, nombre, genetica, metodo, sustrato, etapa, fecha_inicio, estado, numero, unidad_cultivo_id")
      .eq("unidad_cultivo_id", unidad.id)
      .order("numero", { ascending: true }),
  ]);

  if (plantasRespuesta.error) {
    return { error: "No se pudieron cargar las plantas.", historial: null };
  }

  let plantas = plantasRespuesta.data || [];
  if (filtros.genetica) plantas = filtrarPlantasPorGenetica(plantas, filtros.genetica);
  const idsCierre = await idsPlantasCerradasHistorial(supabase, plantas.map((planta) => planta.id));
  plantas = plantasParaConsultaUnidad(plantas, idsCierre, {
    desde: filtros.desde,
    hasta: filtros.hasta,
    plantaId: filtros.plantaId,
  });
  const plantasAlcance = filtros.plantaId ? plantas.filter((planta) => planta.id === filtros.plantaId) : plantas;

  if (filtros.plantaId && !plantasAlcance.length) {
    return { error: "La planta no pertenece a esa unidad.", historial: null };
  }

  const idsEtapas = plantasAlcance.map((planta) => planta.id);
  let etapasPorPlanta = null;
  let etapasVista = [];
  const porPlanta = new Map();

  if (idsEtapas.length) {
    const { data: historialEtapas, error: errorEtapas } = await supabase
      .from("historial_etapas")
      .select("id, planta_id, etapa, fecha_inicio, fecha_fin")
      .in("planta_id", idsEtapas)
      .order("fecha_inicio", { ascending: true });

    if (errorEtapas) {
      return { error: "No se pudo cargar el historial de etapas.", historial: null };
    }

    for (const fila of historialEtapas || []) {
      const lista = porPlanta.get(fila.planta_id) || [];
      lista.push(fila);
      porPlanta.set(fila.planta_id, lista);
    }

    if (filtros.plantaId) {
      const fechaInicio = fechaInicioAlcanceHistorial(
        plantasAlcance,
        filtros.plantaId,
        porPlanta.get(filtros.plantaId) || [],
      );
      etapasVista = normalizarEtapasPlanta(porPlanta.get(filtros.plantaId) || [], fechaInicio, fechaHoy());
    } else if (plantasAlcance.length === 1) {
      const fechaInicio = fechaInicioAlcanceHistorial(
        plantasAlcance,
        plantasAlcance[0].id,
        porPlanta.get(plantasAlcance[0].id) || [],
      );
      etapasVista = normalizarEtapasPlanta(porPlanta.get(plantasAlcance[0].id) || [], fechaInicio, fechaHoy());
    } else {
      etapasPorPlanta = plantasAlcance.map((planta) => {
        const filas = porPlanta.get(planta.id) || [];
        const fechaInicio = fechaInicioAlcanceHistorial([planta], planta.id, filas);
        return {
          plantaId: planta.id,
          nombre: planta.nombre,
          etapas: normalizarEtapasPlanta(filas, fechaInicio, fechaHoy()),
        };
      });
    }
  }

  const etapasParaOrigen = etapasVista.length
    ? etapasVista
    : [...porPlanta.values()].flat();
  const fechaInicio = fechaInicioAlcanceHistorial(
    plantasAlcance,
    filtros.plantaId,
    etapasParaOrigen,
    etapasPorPlanta,
  );
  const filtrosConsulta = filtrosConDesdeGeneracion(filtros, fechaInicio);
  const contextoMediciones = {
    etapas: etapasVista,
    etapasPorPlanta,
    fechaInicio,
  };

  const [paginaRegistros, resumen, portadas] = await Promise.all([
    cargarRegistrosHistorialPorDias(supabase, filtrosConsulta),
    escanearResumenAlcance(supabase, filtrosConsulta, plantasAlcance, contextoMediciones),
    firmarPortadas(supabase, [unidad], { conOriginal: true }),
  ]);

  if (paginaRegistros.error) {
    return { error: "No se pudieron cargar los registros.", historial: null };
  }

  const paginaVisible = registroId
    ? await completarHistorialHastaRegistro(supabase, filtrosConsulta, paginaRegistros, registroId)
    : paginaRegistros;

  const portadaFirmada = portadas.get(unidad.id);
  const portada =
    unidad.portada_ruta && portadaFirmada?.portada
      ? {
          id: `portada-${unidad.id}`,
          tipo: "portada",
          url: portadaFirmada.portada,
          miniatura: portadaFirmada.miniatura || portadaFirmada.portada,
          ancho: 1600,
          alto: 900,
          anchoMiniatura: 480,
          altoMiniatura: 270,
        }
      : null;

  const registrosIniciales = await adjuntarMiniaturas(supabase, paginaVisible.registros);
  const puntosMedicion = resumen.puntosMedicion || [];
  const resumenVisible = { ...resumen };
  delete resumenVisible.puntosMedicion;

  const historial = construirHistorialVista({
    unidad,
    espacioNombre: espacioRespuesta.data?.nombre || "",
    tipoEspacio: espacioRespuesta.data?.tipo || "",
    plantas,
    plantaId: filtrosConsulta.plantaId,
    etapas: etapasVista,
    etapasPorPlanta,
    registros: registrosIniciales,
    resumen: resumenVisible,
    portada,
    puntosMedicion,
    fechaCorte: fechaHoy(),
    diaReferenciaUnidad: !filtrosConsulta.plantaId && plantasAlcance.length > 1,
    fechaInicio,
  });

  return {
    error: "",
    historial,
    registrosIniciales,
    hayMasDias: paginaVisible.hayMas,
    cursorDias: paginaVisible.cursor,
    unidad,
    plantas,
    espacioNombre: espacioRespuesta.data?.nombre || "",
    resumen: resumenVisible,
    portada,
    etapas: etapasVista,
    etapasPorPlanta,
    filtros: filtrosConsulta,
  };
}

export function filtrosConDesdeGeneracion(filtros, fechaInicio) {
  if (!filtros || filtros.desde || filtros.hasta) return filtros;
  if (!fechaValida(fechaInicio)) return filtros;
  return { ...filtros, desde: fechaInicio };
}

export async function completarDesdeHistorial(supabase, filtros) {
  if (!filtros?.unidadId || filtros.desde || filtros.hasta) return filtros;

  const { data: plantasUnidad, error } = await supabase
    .from("plantas")
    .select("id, fecha_inicio, estado, numero, unidad_cultivo_id, genetica")
    .eq("unidad_cultivo_id", filtros.unidadId);
  if (error) return filtros;

  let plantas = plantasUnidad || [];
  if (filtros.genetica) plantas = filtrarPlantasPorGenetica(plantas, filtros.genetica);
  const idsCierre = await idsPlantasCerradasHistorial(supabase, plantas.map((planta) => planta.id));
  plantas = plantasParaConsultaUnidad(plantas, idsCierre, {
    desde: filtros.desde,
    hasta: filtros.hasta,
    plantaId: filtros.plantaId,
  });
  const plantasAlcance = filtros.plantaId ? plantas.filter((planta) => planta.id === filtros.plantaId) : plantas;
  if (!plantasAlcance.length) return filtros;

  const ids = plantasAlcance.map((planta) => planta.id);
  const { data: etapas } = await supabase
    .from("historial_etapas")
    .select("planta_id, fecha_inicio")
    .in("planta_id", ids);

  return filtrosConDesdeGeneracion(
    filtros,
    fechaInicioAlcanceHistorial(plantasAlcance, filtros.plantaId, etapas || []),
  );
}
