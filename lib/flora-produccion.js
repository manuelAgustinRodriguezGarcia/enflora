import "server-only";

import { esCierreTerminado, nombreUnidadVisible } from "@/lib/comparacion-cultivos";
import { FUENTE_CULTIVO, respuestaFlora } from "@/lib/flora-contrato";
import { opcionesAmbiguas, resolverPlanta, resolverUnidad } from "@/lib/flora-entidades";
import { cierreTieneGeneracionPosterior, gramosProduccionCierre } from "@/lib/generaciones-cultivo";
import { esUuid } from "@/lib/historial-registros";

const TOPE_CULTIVOS_PRODUCCION = 20;
const SELECT_CIERRE =
  "id, usuario_id, espacio_id, unidad_cultivo_id, nombre_espacio, nombre_unidad, fecha_inicio, fecha_fin, produccion_gramos";
const NOTA_PRODUCCION =
  "La producción final es el total en gramos secos cargado al terminar el cultivo. Si no está cargada, no se estima.";
const NOTA_PROMEDIO =
  "promedio_gramos_por_planta se calcula con el total y la cantidad de plantas. No es un peso medido de cada planta.";

async function requiereSesionFlora(supabase) {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    return { ok: false, error: "Se requiere una sesión autenticada." };
  }
  return { ok: true, usuario: data.user };
}

function esquemaCierresAusente(error) {
  const texto = `${error?.code || ""} ${error?.message || ""} ${error?.details || ""} ${error?.hint || ""}`;
  return /42P01|PGRST205|PGRST202|42883|cierres_cultivo|cierre_cultivo_plantas/i.test(texto);
}

function textoPlano(valor) {
  return String(valor || "").trim().toLowerCase();
}

function promedioPorPlanta(gramos, cantidad) {
  if (gramos == null || !cantidad) return null;
  return Math.round((gramos / cantidad) * 100) / 100;
}

function respuestaProduccion(parcial) {
  return respuestaFlora({
    fuente: FUENTE_CULTIVO,
    tipoConsulta: "produccion_cultivo",
    ...parcial,
  });
}

function cierreVisible(cierre, plantas, estados) {
  if (!cierre?.id) return false;
  const conEstado = (plantas || []).map((planta) => ({
    ...planta,
    estado: planta.planta_id ? estados.get(planta.planta_id) || "finalizada" : "finalizada",
  }));
  return esCierreTerminado(cierre, conEstado);
}

function cultivoCompacto(cierre, plantas, { nombreUnidad, hayPosterior }) {
  const gramos = gramosProduccionCierre(cierre.produccion_gramos);
  const cantidad = (plantas || []).length;
  const geneticas = [...new Set((plantas || []).map((planta) => String(planta.genetica || "").trim()).filter(Boolean))];
  return {
    cierre_id: cierre.id,
    unidad_cultivo_id: cierre.unidad_cultivo_id || null,
    unidad_nombre: nombreUnidadVisible(cierre, nombreUnidad, hayPosterior) || cierre.nombre_unidad || null,
    espacio_nombre: cierre.nombre_espacio || null,
    fecha_inicio: cierre.fecha_inicio || null,
    fecha_fin: cierre.fecha_fin || null,
    cantidad_plantas: cantidad || null,
    geneticas: geneticas.join(" · ") || null,
    produccion_gramos: gramos,
    produccion_cargada: gramos != null,
    unidad_produccion: "g",
    promedio_gramos_por_planta: promedioPorPlanta(gramos, cantidad),
    plantas: (plantas || []).map((planta) => ({
      planta_id: planta.planta_id || null,
      nombre: planta.nombre_planta || null,
      numero: planta.numero_planta ?? null,
      genetica: planta.genetica || null,
    })),
  };
}

async function leerCierresUsuario(supabase, usuarioId) {
  const { data, error } = await supabase
    .from("cierres_cultivo")
    .select(SELECT_CIERRE)
    .eq("usuario_id", usuarioId)
    .order("fecha_fin", { ascending: false, nullsFirst: false });
  if (error) return { error, cierres: [] };
  return { error: null, cierres: (data || []).filter((fila) => fila?.usuario_id === usuarioId) };
}

async function leerPlantasCierres(supabase, cierreIds) {
  if (!cierreIds.length) return { error: null, plantas: [] };
  const { data, error } = await supabase
    .from("cierre_cultivo_plantas")
    .select("cierre_id, planta_id, nombre_planta, numero_planta, genetica")
    .in("cierre_id", cierreIds);
  if (error) return { error, plantas: [] };
  return { error: null, plantas: data || [] };
}

async function estadosPlantas(supabase, plantaIds) {
  const ids = [...new Set((plantaIds || []).filter(Boolean))];
  if (!ids.length) return { error: null, estados: new Map() };
  const { data, error } = await supabase.from("plantas").select("id, estado").in("id", ids);
  if (error) return { error, estados: new Map() };
  return {
    error: null,
    estados: new Map((data || []).map((fila) => [fila.id, fila.estado])),
  };
}

async function nombresUnidades(supabase, unidadIds) {
  const ids = [...new Set((unidadIds || []).filter(Boolean))];
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from("unidades_cultivo").select("id, nombre").in("id", ids);
  if (error) return new Map();
  return new Map(
    (data || [])
      .map((fila) => [fila.id, String(fila.nombre || "").trim()])
      .filter(([, nombre]) => nombre)
  );
}

async function generacionesDeUnidades(supabase, unidadIds) {
  const ids = [...new Set((unidadIds || []).filter(Boolean))];
  const porUnidad = new Map();
  if (!ids.length) return porUnidad;

  const [{ data: plantas }, { data: cierres }] = await Promise.all([
    supabase.from("plantas").select("id, unidad_cultivo_id, estado").in("unidad_cultivo_id", ids),
    supabase.from("cierres_cultivo").select("id, unidad_cultivo_id, fecha_inicio, fecha_fin").in("unidad_cultivo_id", ids),
  ]);

  for (const id of ids) porUnidad.set(id, { hayActivas: false, cierres: [] });
  for (const planta of plantas || []) {
    const actual = porUnidad.get(planta.unidad_cultivo_id);
    if (actual && planta.estado !== "finalizada") actual.hayActivas = true;
  }
  for (const cierre of cierres || []) {
    const actual = porUnidad.get(cierre.unidad_cultivo_id);
    if (actual) actual.cierres.push(cierre);
  }
  return porUnidad;
}

async function unidadTienePlantasActivas(supabase, unidadId) {
  if (!unidadId) return false;
  const { data, error } = await supabase.from("plantas").select("id, estado").eq("unidad_cultivo_id", unidadId);
  if (error) return false;
  return (data || []).some((planta) => planta.estado !== "finalizada");
}

export async function consultarProduccionCultivo(supabase, opciones = {}) {
  const sesion = await requiereSesionFlora(supabase);
  if (!sesion.ok) {
    return respuestaProduccion({ error: sesion.error, datos: null });
  }

  if (opciones.cierreId && !esUuid(opciones.cierreId)) {
    return respuestaProduccion({ error: "El identificador del cultivo terminado no es válido.", datos: null });
  }

  let unidad = null;
  if (opciones.unidadId || opciones.nombreUnidad) {
    const resuelta = await resolverUnidad(supabase, {
      unidadId: opciones.unidadId,
      nombre: opciones.nombreUnidad,
    });
    if (resuelta.ambiguedades?.length) {
      return respuestaProduccion({
        datos: null,
        ambiguedades: resuelta.ambiguedades,
        metadatos: { sinDatos: true },
      });
    }
    if (resuelta.unidad) unidad = resuelta.unidad;
    else if (opciones.unidadId || !opciones.nombreUnidad) {
      return respuestaProduccion({
        error: resuelta.error || "No se encontró la unidad.",
        datos: null,
      });
    }
  }

  let planta = null;
  if (opciones.plantaId || opciones.nombrePlanta) {
    const resuelta = await resolverPlanta(supabase, {
      plantaId: opciones.plantaId,
      nombre: opciones.nombrePlanta,
      unidadId: unidad?.id,
    });
    if (resuelta.error || resuelta.ambiguedades?.length || !resuelta.planta) {
      return respuestaProduccion({
        error: resuelta.error || "",
        datos: null,
        ambiguedades: resuelta.ambiguedades,
        metadatos: { sinDatos: true },
      });
    }
    planta = resuelta.planta;
    if (planta.estado !== "finalizada") {
      return respuestaProduccion({
        entidades: {
          unidad_id: planta.unidad_cultivo_id || unidad?.id || null,
          planta_id: planta.id,
        },
        datos: {
          cultivo_terminado: false,
          produccion_cargada: false,
          produccion_gramos: null,
          cultivos: [],
        },
        metadatos: { sinDatos: true, completo: true },
        limitaciones: [
          "Esa planta todavía está en un cultivo en curso. La producción final se carga cuando el cultivo termina.",
          NOTA_PRODUCCION,
        ],
      });
    }
  }

  const lectura = await leerCierresUsuario(supabase, sesion.usuario.id);
  if (lectura.error) {
    return respuestaProduccion({
      error: esquemaCierresAusente(lectura.error)
        ? "Los cultivos terminados no están disponibles."
        : "No se pudo leer la producción de los cultivos terminados.",
      datos: null,
    });
  }

  let cierres = lectura.cierres;
  if (opciones.cierreId) {
    cierres = cierres.filter((cierre) => cierre.id === opciones.cierreId);
    if (!cierres.length) {
      return respuestaProduccion({ error: "No se encontró el cultivo terminado.", datos: null });
    }
  }
  if (unidad) {
    cierres = cierres.filter((cierre) => cierre.unidad_cultivo_id === unidad.id);
  } else if (opciones.nombreUnidad) {
    const nombre = textoPlano(opciones.nombreUnidad);
    const exactos = cierres.filter((cierre) => textoPlano(cierre.nombre_unidad) === nombre);
    const parciales = exactos.length
      ? exactos
      : cierres.filter((cierre) => textoPlano(cierre.nombre_unidad).includes(nombre));
    const unidades = [...new Set(parciales.map((cierre) => cierre.unidad_cultivo_id || cierre.nombre_unidad))];
    if (unidades.length > 1) {
      return respuestaProduccion({
        datos: null,
        ambiguedades: opcionesAmbiguas(
          "unidad",
          parciales.map((cierre) => ({
            id: cierre.unidad_cultivo_id || cierre.id,
            etiqueta: cierre.nombre_unidad,
            detalle: cierre.nombre_espacio,
          }))
        ),
        metadatos: { sinDatos: true },
      });
    }
    cierres = parciales;
  }

  const plantasLectura = await leerPlantasCierres(
    supabase,
    cierres.map((cierre) => cierre.id)
  );
  if (plantasLectura.error) {
    return respuestaProduccion({
      error: esquemaCierresAusente(plantasLectura.error)
        ? "Los cultivos terminados no están disponibles."
        : "No se pudieron leer las plantas de los cultivos terminados.",
      datos: null,
    });
  }

  const porCierre = new Map();
  for (const fila of plantasLectura.plantas) {
    const lista = porCierre.get(fila.cierre_id) || [];
    lista.push(fila);
    porCierre.set(fila.cierre_id, lista);
  }

  if (planta) {
    cierres = cierres.filter((cierre) =>
      (porCierre.get(cierre.id) || []).some((fila) => fila.planta_id === planta.id)
    );
  }

  const estadosLectura = await estadosPlantas(
    supabase,
    plantasLectura.plantas.map((fila) => fila.planta_id)
  );
  if (estadosLectura.error) {
    return respuestaProduccion({
      error: "No se pudo comprobar el estado de las plantas.",
      datos: null,
    });
  }

  const visibles = cierres.filter((cierre) =>
    cierreVisible(cierre, porCierre.get(cierre.id) || [], estadosLectura.estados)
  );

  const unidadIds = visibles.map((cierre) => cierre.unidad_cultivo_id);
  const [nombres, generaciones] = await Promise.all([
    nombresUnidades(supabase, unidadIds),
    generacionesDeUnidades(supabase, unidadIds),
  ]);

  const cultivos = visibles.slice(0, TOPE_CULTIVOS_PRODUCCION).map((cierre) => {
    const datosGeneracion = generaciones.get(cierre.unidad_cultivo_id) || { hayActivas: false, cierres: [] };
    return cultivoCompacto(cierre, porCierre.get(cierre.id) || [], {
      nombreUnidad: nombres.get(cierre.unidad_cultivo_id) || "",
      hayPosterior: cierreTieneGeneracionPosterior(cierre, {
        cierresUnidad: datosGeneracion.cierres,
        hayActivas: datosGeneracion.hayActivas,
      }),
    });
  });

  const unidadIdConsulta = unidad?.id || planta?.unidad_cultivo_id || null;
  const hayActivas = unidadIdConsulta ? await unidadTienePlantasActivas(supabase, unidadIdConsulta) : false;
  const limitaciones = [NOTA_PRODUCCION];
  if (cultivos.some((cultivo) => cultivo.promedio_gramos_por_planta != null)) {
    limitaciones.push(NOTA_PROMEDIO);
  }
  if (cultivos.some((cultivo) => !cultivo.produccion_cargada)) {
    limitaciones.push("Hay cultivos terminados sin producción final cargada.");
  }
  if (hayActivas) {
    limitaciones.push("La unidad tiene un cultivo en curso. Esa generación todavía no tiene producción final.");
  }
  if (visibles.length > TOPE_CULTIVOS_PRODUCCION) {
    limitaciones.push("La lista está limitada. Puede haber más cultivos terminados.");
  }

  if (!cultivos.length) {
    const limitacionesVacias = [NOTA_PRODUCCION];
    if (hayActivas || (unidadIdConsulta && !planta)) {
      limitacionesVacias.push(
        hayActivas
          ? "El cultivo de esa unidad todavía está en curso. La producción final se carga cuando termina."
          : "No hay un cultivo terminado con producción para esa consulta."
      );
    } else if (planta) {
      limitacionesVacias.push("Esa planta no está vinculada a un cultivo terminado con datos de producción.");
    }
    return respuestaProduccion({
      entidades: {
        unidad_id: unidadIdConsulta,
        planta_id: planta?.id || null,
        cierre_id: opciones.cierreId || null,
      },
      datos: {
        cultivo_terminado: false,
        produccion_cargada: false,
        produccion_gramos: null,
        cultivos: [],
      },
      metadatos: { sinDatos: true, completo: true },
      limitaciones: limitacionesVacias,
    });
  }

  const unico = cultivos.length === 1 ? cultivos[0] : null;
  return respuestaProduccion({
    entidades: {
      unidad_id: unico?.unidad_cultivo_id || unidadIdConsulta,
      planta_id: planta?.id || null,
      cierre_id: unico?.cierre_id || opciones.cierreId || null,
    },
    datos: {
      cultivo_terminado: true,
      produccion_cargada: unico ? unico.produccion_cargada : cultivos.some((cultivo) => cultivo.produccion_cargada),
      produccion_gramos: unico ? unico.produccion_gramos : null,
      cultivos,
    },
    metadatos: {
      sinDatos: false,
      completo: visibles.length <= TOPE_CULTIVOS_PRODUCCION,
      hayMas: visibles.length > TOPE_CULTIVOS_PRODUCCION,
      cantidad: cultivos.length,
    },
    limitaciones,
  });
}
