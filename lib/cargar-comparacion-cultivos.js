import "server-only";

import {
  calcularIndicadoresCultivo,
  esCierreTerminado,
  etiquetaCultivoTerminado,
  fechaUltimoRegistroCultivo,
  nombreUnidadVisible,
} from "@/lib/comparacion-cultivos";
import { fechaValida } from "@/lib/etapas";
import { cierreTieneGeneracionPosterior } from "@/lib/generaciones-cultivo";
import { esUuid, rangoDiaArgentina } from "@/lib/historial-registros";

const TAMANO_PAGINA = 500;

function faltaEsquema(error) {
  const texto = `${error?.code || ""} ${error?.message || ""} ${error?.details || ""}`;
  return /42P01|PGRST205|PGRST202|42883|cierres_cultivo|cierre_cultivo_plantas|asegurar_cierres_cultivo|guardar_resultado_cierre/i.test(
    texto
  );
}

export function esquemaComparacionAusente(error) {
  return faltaEsquema(error);
}

async function asegurarCierres(supabase) {
  const { error } = await supabase.rpc("asegurar_cierres_cultivo");
  if (error && !faltaEsquema(error)) {
    return { error: "No se pudieron preparar los cultivos terminados.", ausente: false };
  }
  if (error && faltaEsquema(error)) {
    return { error: "", ausente: true };
  }
  return { error: "", ausente: false };
}

async function leerCierres(supabase, usuarioId) {
  const { data, error } = await supabase
    .from("cierres_cultivo")
    .select(
      "id, usuario_id, espacio_id, unidad_cultivo_id, nombre_espacio, nombre_unidad, tipo_unidad, tipo_personalizado, fecha_inicio, fecha_fin, produccion_gramos, observaciones"
    )
    .eq("usuario_id", usuarioId)
    .order("fecha_fin", { ascending: false, nullsFirst: false });

  if (error) return { error, cierres: [] };
  return { error: null, cierres: data || [] };
}

async function leerPlantasCierre(supabase, cierreIds) {
  if (!cierreIds.length) return { error: null, plantas: [] };
  const { data, error } = await supabase
    .from("cierre_cultivo_plantas")
    .select("id, cierre_id, planta_id, nombre_planta, numero_planta, genetica, metodo, fecha_inicio")
    .in("cierre_id", cierreIds);
  if (error) return { error, plantas: [] };
  return { error: null, plantas: data || [] };
}

async function estadosPlantas(supabase, plantaIds) {
  const ids = [...new Set((plantaIds || []).filter(Boolean))];
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from("plantas").select("id, estado").in("id", ids);
  if (error) return new Map();
  return new Map((data || []).map((fila) => [fila.id, fila.estado]));
}

async function nombresUnidadesActuales(supabase, unidadIds) {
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

function cierreConNombreActual(cierre, nombresUnidades, hayPosterior = false) {
  if (!cierre) return cierre;
  return {
    ...cierre,
    nombre_unidad: nombreUnidadVisible(
      cierre,
      nombresUnidades.get(cierre.unidad_cultivo_id),
      hayPosterior
    ),
  };
}

async function generacionesDeUnidades(supabase, unidadIds) {
  const ids = [...new Set((unidadIds || []).filter(Boolean))];
  const porUnidad = new Map();
  if (!ids.length) return porUnidad;

  const [{ data: plantas }, { data: cierres }] = await Promise.all([
    supabase.from("plantas").select("id, unidad_cultivo_id, estado").in("unidad_cultivo_id", ids),
    supabase
      .from("cierres_cultivo")
      .select("id, unidad_cultivo_id, fecha_inicio, fecha_fin")
      .in("unidad_cultivo_id", ids),
  ]);

  for (const id of ids) {
    porUnidad.set(id, { hayActivas: false, cierres: [] });
  }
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

function hayPosteriorDeCierre(cierre, generaciones) {
  const datos = generaciones.get(cierre?.unidad_cultivo_id) || { hayActivas: false, cierres: [] };
  return cierreTieneGeneracionPosterior(cierre, {
    cierresUnidad: datos.cierres,
    hayActivas: datos.hayActivas,
  });
}

function cierreVisible(cierre, plantas, estados) {
  if (cierre.usuario_id == null) return false;
  const conEstado = (plantas || []).map((planta) => ({
    ...planta,
    estado: planta.planta_id ? estados.get(planta.planta_id) || "finalizada" : "finalizada",
  }));
  return esCierreTerminado(cierre, conEstado);
}

export async function listarCultivosTerminados(supabase, usuarioId) {
  if (!usuarioId) return { error: "No hay sesión.", cultivos: [], esquemaAusente: false };

  const preparado = await asegurarCierres(supabase);
  if (preparado.ausente) {
    return { error: "", cultivos: [], esquemaAusente: true };
  }
  if (preparado.error) return { error: preparado.error, cultivos: [], esquemaAusente: false };

  const lectura = await leerCierres(supabase, usuarioId);
  if (lectura.error) {
    if (faltaEsquema(lectura.error)) return { error: "", cultivos: [], esquemaAusente: true };
    return { error: "No se pudieron cargar los cultivos terminados.", cultivos: [], esquemaAusente: false };
  }

  const cierreIds = lectura.cierres.map((cierre) => cierre.id);
  const plantasLectura = await leerPlantasCierre(supabase, cierreIds);
  if (plantasLectura.error) {
    return { error: "No se pudieron cargar las plantas de los cultivos terminados.", cultivos: [], esquemaAusente: false };
  }

  const porCierre = new Map();
  for (const planta of plantasLectura.plantas) {
    const lista = porCierre.get(planta.cierre_id) || [];
    lista.push(planta);
    porCierre.set(planta.cierre_id, lista);
  }

  const estados = await estadosPlantas(
    supabase,
    plantasLectura.plantas.map((planta) => planta.planta_id)
  );
  const nombresUnidades = await nombresUnidadesActuales(
    supabase,
    lectura.cierres.map((cierre) => cierre.unidad_cultivo_id)
  );
  const generaciones = await generacionesDeUnidades(
    supabase,
    lectura.cierres.map((cierre) => cierre.unidad_cultivo_id)
  );

  const cultivos = [];
  for (const cierre of lectura.cierres) {
    if (cierre.usuario_id !== usuarioId) continue;
    const plantas = porCierre.get(cierre.id) || [];
    if (!cierreVisible(cierre, plantas, estados)) continue;
    const geneticas = [...new Set(plantas.map((planta) => String(planta.genetica || "").trim()).filter(Boolean))];
    const actual = cierreConNombreActual(cierre, nombresUnidades, hayPosteriorDeCierre(cierre, generaciones));
    cultivos.push({
      id: actual.id,
      nombreUnidad: actual.nombre_unidad,
      nombreEspacio: actual.nombre_espacio,
      tipoUnidad: actual.tipo_unidad,
      tipoPersonalizado: actual.tipo_personalizado,
      fechaInicio: actual.fecha_inicio,
      fechaFin: actual.fecha_fin,
      produccionGramos: actual.produccion_gramos == null ? null : Number(actual.produccion_gramos),
      observaciones: actual.observaciones || "",
      geneticas: geneticas.join(" · "),
      cantidadPlantas: plantas.length,
      unidadId: actual.unidad_cultivo_id,
      espacioId: actual.espacio_id,
      etiqueta: etiquetaCultivoTerminado({
        nombreUnidad: actual.nombre_unidad,
        nombreEspacio: actual.nombre_espacio,
        geneticas: geneticas.join(" · "),
        fechaInicio: actual.fecha_inicio,
        fechaFin: actual.fecha_fin,
      }),
    });
  }

  return { error: "", cultivos, esquemaAusente: false };
}

async function leerHistorialPlantas(supabase, plantaIds) {
  const ids = [...new Set((plantaIds || []).filter(Boolean))];
  const porPlanta = {};
  if (!ids.length) return porPlanta;
  const { data, error } = await supabase
    .from("historial_etapas")
    .select("id, planta_id, etapa, fecha_inicio, fecha_fin")
    .in("planta_id", ids)
    .order("fecha_inicio", { ascending: true });
  if (error) return porPlanta;
  for (const fila of data || []) {
    const lista = porPlanta[fila.planta_id] || [];
    lista.push(fila);
    porPlanta[fila.planta_id] = lista;
  }
  return porPlanta;
}

async function leerRegistrosPeriodo(supabase, { unidadId, fechaInicio, fechaFin }) {
  if (!unidadId) return [];
  const inicio = fechaValida(fechaInicio) ? rangoDiaArgentina(fechaInicio)?.desde : null;
  const fin = fechaValida(fechaFin) ? rangoDiaArgentina(fechaFin)?.hasta : null;
  const acumulado = [];
  let desde = 0;

  while (desde < 8000) {
    let consulta = supabase
      .from("registros")
      .select(
        `
        id,
        alcance,
        aplica_a,
        unidad_cultivo_id,
        fecha_evento,
        registro_plantas ( planta_id, nombre_planta, numero_planta ),
        registro_acciones ( clave_nativa, origen )
      `
      )
      .eq("unidad_cultivo_id", unidadId)
      .order("fecha_evento", { ascending: true })
      .range(desde, desde + TAMANO_PAGINA - 1);

    if (inicio) consulta = consulta.gte("fecha_evento", inicio);
    if (fin) consulta = consulta.lte("fecha_evento", fin);

    const { data, error } = await consulta;
    if (error) break;
    const filas = data || [];
    acumulado.push(...filas);
    if (filas.length < TAMANO_PAGINA) break;
    desde += TAMANO_PAGINA;
  }

  return acumulado;
}

export async function cargarIndicadoresCierre(supabase, usuarioId, cierreId) {
  if (!usuarioId || !esUuid(cierreId)) {
    return { error: "No se encontró el cultivo terminado.", cultivo: null };
  }

  const { data: cierre, error } = await supabase
    .from("cierres_cultivo")
    .select(
      "id, usuario_id, espacio_id, unidad_cultivo_id, nombre_espacio, nombre_unidad, tipo_unidad, tipo_personalizado, fecha_inicio, fecha_fin, produccion_gramos, observaciones"
    )
    .eq("id", cierreId)
    .eq("usuario_id", usuarioId)
    .maybeSingle();

  if (error) {
    if (faltaEsquema(error)) return { error: "Falta aplicar la actualización de comparación.", cultivo: null };
    return { error: "No se pudo cargar el cultivo.", cultivo: null };
  }
  if (!cierre || cierre.usuario_id !== usuarioId) {
    return { error: "No se encontró el cultivo terminado.", cultivo: null };
  }

  const plantasLectura = await leerPlantasCierre(supabase, [cierre.id]);
  if (plantasLectura.error) return { error: "No se pudieron cargar las plantas.", cultivo: null };

  const estados = await estadosPlantas(
    supabase,
    plantasLectura.plantas.map((planta) => planta.planta_id)
  );
  if (!cierreVisible(cierre, plantasLectura.plantas, estados)) {
    return { error: "Ese cultivo todavía no está terminado.", cultivo: null };
  }

  const plantaIds = plantasLectura.plantas.map((planta) => planta.planta_id).filter(Boolean);
  const [historialPorPlanta, registros, nombresUnidades, generaciones] = await Promise.all([
    leerHistorialPlantas(supabase, plantaIds),
    leerRegistrosPeriodo(supabase, {
      unidadId: cierre.unidad_cultivo_id,
      fechaInicio: cierre.fecha_inicio,
      fechaFin: "",
    }),
    nombresUnidadesActuales(supabase, [cierre.unidad_cultivo_id]),
    generacionesDeUnidades(supabase, [cierre.unidad_cultivo_id]),
  ]);
  const actual = cierreConNombreActual(
    cierre,
    nombresUnidades,
    hayPosteriorDeCierre(cierre, generaciones)
  );

  return {
    error: "",
    cultivo: calcularIndicadoresCultivo({
      cierre: actual,
      plantas: plantasLectura.plantas,
      historialPorPlanta,
      registros,
    }),
    cierre: actual,
    plantas: plantasLectura.plantas,
  };
}

export async function cargarComparacionCultivos(supabase, usuarioId, cierreA, cierreB) {
  const lista = await listarCultivosTerminados(supabase, usuarioId);
  if (lista.esquemaAusente) {
    return { ...lista, cultivoA: null, cultivoB: null };
  }
  if (lista.error) {
    return { error: lista.error, cultivos: [], esquemaAusente: false, cultivoA: null, cultivoB: null };
  }

  const ids = new Set(lista.cultivos.map((item) => item.id));
  const idA = esUuid(cierreA) && ids.has(cierreA) ? cierreA : "";
  const idB = esUuid(cierreB) && ids.has(cierreB) ? cierreB : "";

  if (idA && idB && idA === idB) {
    return {
      error: "",
      cultivos: lista.cultivos,
      esquemaAusente: false,
      cultivoA: null,
      cultivoB: null,
      mismoCultivo: true,
    };
  }

  const [ladoA, ladoB] = await Promise.all([
    idA ? cargarIndicadoresCierre(supabase, usuarioId, idA) : Promise.resolve({ cultivo: null }),
    idB ? cargarIndicadoresCierre(supabase, usuarioId, idB) : Promise.resolve({ cultivo: null }),
  ]);

  if (idA && ladoA.error) {
    return { error: ladoA.error, cultivos: lista.cultivos, esquemaAusente: false, cultivoA: null, cultivoB: null };
  }
  if (idB && ladoB.error) {
    return { error: ladoB.error, cultivos: lista.cultivos, esquemaAusente: false, cultivoA: null, cultivoB: null };
  }

  return {
    error: "",
    cultivos: lista.cultivos,
    esquemaAusente: false,
    cultivoA: ladoA.cultivo,
    cultivoB: ladoB.cultivo,
    mismoCultivo: false,
  };
}

export async function leerCierreDeUnidad(supabase, usuarioId, unidadId, cierreId) {
  if (!usuarioId || !esUuid(unidadId) || !esUuid(cierreId)) return { cierre: null, plantas: [] };

  const { data: cierre } = await supabase
    .from("cierres_cultivo")
    .select(
      "id, fecha_inicio, fecha_fin, produccion_gramos, observaciones, usuario_id, unidad_cultivo_id, espacio_id, nombre_unidad, tipo_unidad, tipo_personalizado"
    )
    .eq("id", cierreId)
    .eq("usuario_id", usuarioId)
    .maybeSingle();

  if (!cierre || (cierre.unidad_cultivo_id && cierre.unidad_cultivo_id !== unidadId)) {
    return { cierre: null, plantas: [] };
  }

  const plantasLectura = await leerPlantasCierre(supabase, [cierre.id]);
  return { cierre, plantas: plantasLectura.plantas || [] };
}

export async function cierreDeUnidadActual(supabase, usuarioId, unidadId) {
  if (!usuarioId || !esUuid(unidadId)) return { cierre: null, esquemaAusente: false };

  const { error: errorAsegurar } = await supabase.rpc("asegurar_cierre_unidad", { p_unidad_id: unidadId });
  if (errorAsegurar && faltaEsquema(errorAsegurar)) return { cierre: null, esquemaAusente: true };
  if (errorAsegurar) return { cierre: null, esquemaAusente: false };

  const { data: plantas } = await supabase
    .from("plantas")
    .select("id, estado")
    .eq("unidad_cultivo_id", unidadId);

  const lista = plantas || [];
  if (!lista.length || lista.some((planta) => planta.estado !== "finalizada")) {
    return { cierre: null, esquemaAusente: false };
  }

  const ids = lista.map((planta) => planta.id);
  const { data: vinculos } = await supabase
    .from("cierre_cultivo_plantas")
    .select("cierre_id, planta_id")
    .in("planta_id", ids);

  const cierreIds = [...new Set((vinculos || []).map((fila) => fila.cierre_id).filter(Boolean))];
  if (!cierreIds.length) return { cierre: null, esquemaAusente: false };

  const { data: cierres } = await supabase
    .from("cierres_cultivo")
    .select("id, fecha_inicio, fecha_fin, produccion_gramos, observaciones, usuario_id, unidad_cultivo_id")
    .in("id", cierreIds)
    .eq("usuario_id", usuarioId)
    .order("fecha_inicio", { ascending: false });

  return { cierre: cierres?.[0] || null, esquemaAusente: false };
}

export async function cargarFechaUltimoRegistroCierre(supabase, cierre) {
  if (!cierre?.id) return "";

  const plantasLectura = await leerPlantasCierre(supabase, [cierre.id]);
  const plantas = plantasLectura.plantas || [];
  const plantaIds = plantas.map((planta) => planta.planta_id).filter(Boolean);
  const [historialPorPlanta, registros] = await Promise.all([
    leerHistorialPlantas(supabase, plantaIds),
    leerRegistrosPeriodo(supabase, {
      unidadId: cierre.unidad_cultivo_id,
      fechaInicio: cierre.fecha_inicio,
      fechaFin: "",
    }),
  ]);

  return fechaUltimoRegistroCultivo({
    registros,
    historialPorPlanta,
    plantas,
    fechaInicio: cierre.fecha_inicio,
    unidadId: cierre.unidad_cultivo_id || "",
  });
}
