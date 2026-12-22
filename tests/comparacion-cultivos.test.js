import assert from "node:assert/strict";
import test from "node:test";

import {
  calcularIndicadoresCultivo,
  completarIndicadoresDemoComparacion,
  completarParDemoComparacion,
  contarRegistrosCierre,
  diferenciaNumerica,
  duracionDias,
  plantasDeGeneracionTerminada,
  registroPerteneceAlCierre,
  resumenComparacion,
  fechaMinimaFinalizacion,
  fechaUltimoRegistroCultivo,
  nombreUnidadVisible,
  validarResultadoCierre,
} from "../lib/comparacion-cultivos.js";

const PLANTA_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const PLANTA_B = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const PLANTA_C = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const UNIDAD = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";

function registro({
  id,
  fecha,
  plantas = [PLANTA_A],
  acciones = ["riego"],
  aplicaA = "plantas",
  alcance = "plantas",
  unidadId = UNIDAD,
}) {
  return {
    id,
    fecha_evento: fecha,
    aplica_a: aplicaA,
    alcance,
    unidad_cultivo_id: unidadId,
    registro_plantas: plantas.map((planta_id) => ({ planta_id })),
    registro_acciones: acciones.map((clave_nativa) => ({ clave_nativa, origen: "nativa" })),
  };
}

test("dos cultivos finalizados calculan producción, duración y riegos", () => {
  const cultivoA = calcularIndicadoresCultivo({
    cierre: {
      id: "c1",
      nombre_unidad: "Carpa 1",
      nombre_espacio: "Indoor",
      tipo_unidad: "carpa",
      fecha_inicio: "2026-01-01",
      fecha_fin: "2026-04-11",
      produccion_gramos: 120,
      unidad_cultivo_id: UNIDAD,
    },
    plantas: [
      { planta_id: PLANTA_A, genetica: "Norte", metodo: "Maceta" },
      { planta_id: PLANTA_B, genetica: "Norte", metodo: "Maceta" },
    ],
    registros: [
      registro({ id: "r1", fecha: "2026-02-01T15:00:00.000Z", plantas: [PLANTA_A, PLANTA_B] }),
      registro({ id: "r2", fecha: "2026-03-01T15:00:00.000Z", acciones: ["fertilizacion"] }),
    ],
  });
  const cultivoB = calcularIndicadoresCultivo({
    cierre: {
      id: "c2",
      nombre_unidad: "Carpa 2",
      nombre_espacio: "Indoor",
      tipo_unidad: "carpa",
      fecha_inicio: "2026-02-01",
      fecha_fin: "2026-05-05",
      produccion_gramos: 210,
      unidad_cultivo_id: UNIDAD,
    },
    plantas: [{ planta_id: PLANTA_C, genetica: "Sur", metodo: "Coco" }],
    registros: [
      registro({ id: "r3", fecha: "2026-03-10T15:00:00.000Z", plantas: [PLANTA_C] }),
      registro({ id: "r4", fecha: "2026-03-20T15:00:00.000Z", plantas: [PLANTA_C] }),
    ],
  });

  assert.equal(cultivoA.produccionGramos, 120);
  assert.equal(cultivoA.duracionDias, 100);
  assert.equal(cultivoA.cantidadPlantas, 2);
  assert.equal(cultivoA.promedioPorPlanta, 60);
  assert.equal(cultivoA.riegos, 1);
  assert.equal(cultivoB.produccionGramos, 210);
  assert.equal(cultivoB.riegos, 2);

  const resumen = resumenComparacion(cultivoA, cultivoB);
  assert.match(resumen, /produjo 90 g más/);
  assert.match(resumen, /duró 7 días menos/);
  assert.match(resumen, /1 riego registrado más/);
  assert.doesNotMatch(resumen, /mejor|peor|recomend/i);
});

test("un cultivo histórico sin producción no inventa gramos ni ceros", () => {
  const cultivo = calcularIndicadoresCultivo({
    cierre: {
      id: "c3",
      fecha_inicio: "2026-01-01",
      fecha_fin: "2026-03-01",
      produccion_gramos: null,
    },
    plantas: [{ planta_id: PLANTA_A, genetica: "Norte" }],
    registros: [],
  });

  assert.equal(cultivo.produccionGramos, null);
  assert.equal(cultivo.promedioPorPlanta, null);
  assert.equal(validarResultadoCierre({ fechaFin: "2026-03-01", produccion: "" }).produccionGramos, null);
});

test("los cultivos activos no forman una generación terminada", () => {
  const resultado = plantasDeGeneracionTerminada({
    plantas: [
      { id: PLANTA_A, estado: "activa", fecha_inicio: "2026-01-01" },
      { id: PLANTA_B, estado: "finalizada", fecha_inicio: "2026-01-01" },
    ],
    historialPorPlanta: {
      [PLANTA_B]: [{ etapa: "finalizado", fecha_inicio: "2026-03-01" }],
    },
  });

  assert.deepEqual(resultado.actuales, []);
  assert.deepEqual(resultado.previas, []);
});

test("dos períodos de la misma unidad no mezclan plantas ni registros", () => {
  const primera = plantasDeGeneracionTerminada({
    plantas: [
      { id: PLANTA_A, estado: "finalizada", fecha_inicio: "2025-01-01" },
      { id: PLANTA_C, estado: "activa", fecha_inicio: "2026-01-10" },
    ],
    historialPorPlanta: {
      [PLANTA_A]: [{ etapa: "finalizado", fecha_inicio: "2025-06-01" }],
    },
  });
  assert.deepEqual(
    primera.previas.map((planta) => planta.id),
    [PLANTA_A]
  );

  const contextoViejo = {
    plantaIds: [PLANTA_A],
    unidadId: UNIDAD,
    fechaInicio: "2025-01-01",
    fechaFin: "2025-06-01",
  };
  const riegoViejo = registro({
    id: "viejo",
    fecha: "2025-03-01T15:00:00.000Z",
    plantas: [PLANTA_A],
  });
  const riegoNuevo = registro({
    id: "nuevo",
    fecha: "2026-02-01T15:00:00.000Z",
    plantas: [PLANTA_C],
  });

  assert.equal(registroPerteneceAlCierre(riegoViejo, contextoViejo), true);
  assert.equal(registroPerteneceAlCierre(riegoNuevo, contextoViejo), false);
});

test("un riego aplicado a varias plantas se cuenta una sola vez", () => {
  const conteos = contarRegistrosCierre(
    [
      registro({
        id: "riego-multiple",
        fecha: "2026-02-01T15:00:00.000Z",
        plantas: [PLANTA_A, PLANTA_B],
        acciones: ["riego"],
      }),
    ],
    {
      plantaIds: [PLANTA_A, PLANTA_B],
      unidadId: UNIDAD,
      fechaInicio: "2026-01-01",
      fechaFin: "2026-04-01",
    }
  );

  assert.equal(conteos.riegos, 1);
  assert.equal(conteos.total, 1);
});

test("un registro con varias acciones no duplica el riego ni convierte la fertilización en riego", () => {
  const conteos = contarRegistrosCierre(
    [
      registro({
        id: "mixto",
        fecha: "2026-02-01T15:00:00.000Z",
        acciones: ["riego", "fertilizacion", "poda"],
      }),
      registro({
        id: "solo-ferti",
        fecha: "2026-02-02T15:00:00.000Z",
        acciones: ["fertilizacion"],
      }),
      registro({
        id: "tarea",
        fecha: "2026-02-03T15:00:00.000Z",
        acciones: ["tarea"],
      }),
    ],
    {
      plantaIds: [PLANTA_A],
      unidadId: UNIDAD,
      fechaInicio: "2026-01-01",
      fechaFin: "2026-04-01",
    }
  );

  assert.equal(conteos.riegos, 1);
  assert.equal(conteos.fertilizaciones, 2);
  assert.equal(conteos.podas, 1);
  assert.equal(conteos.total, 3);
});

test("sin datos suficientes el resumen no inventa diferencias", () => {
  const vacio = calcularIndicadoresCultivo({
    cierre: { id: "c4", fecha_inicio: "2026-01-01", fecha_fin: null, produccion_gramos: null },
    plantas: [{ planta_id: PLANTA_A }],
    registros: [],
  });
  const otro = calcularIndicadoresCultivo({
    cierre: { id: "c5", fecha_inicio: "2026-02-01", fecha_fin: null, produccion_gramos: null },
    plantas: [{ planta_id: PLANTA_B }],
    registros: [],
  });

  assert.equal(vacio.duracionDias, null);
  assert.equal(vacio.produccionGramos, null);
  assert.match(resumenComparacion(vacio, otro), /No hay suficientes datos/);
});

test("editar producción final acepta vacío y rechaza negativos", () => {
  assert.equal(validarResultadoCierre({ fechaFin: "2026-04-01", produccion: "85,5" }).produccionGramos, 85.5);
  assert.equal(validarResultadoCierre({ fechaFin: "2026-04-01", produccion: "" }).produccionGramos, null);
  assert.match(validarResultadoCierre({ fechaFin: "2026-04-01", produccion: "-1" }).error, /mayor o igual/);
  assert.match(
    validarResultadoCierre({ fechaFin: "2026-01-01", fechaInicio: "2026-02-01", produccion: "10" }).error,
    /anterior/
  );
  assert.match(
    validarResultadoCierre({
      fechaFin: "2026-04-02",
      fechaInicio: "2026-02-01",
      fechaHoy: "2026-04-01",
      produccion: "10",
    }).error,
    /futura/
  );
  assert.match(
    validarResultadoCierre({
      fechaFin: "2026-03-01",
      fechaInicio: "2026-02-01",
      fechaUltimoRegistro: "2026-03-10",
      fechaHoy: "2026-04-01",
      produccion: "10",
    }).error,
    /último registro/
  );
  assert.equal(
    validarResultadoCierre({
      fechaFin: "2026-03-10",
      fechaInicio: "2026-02-01",
      fechaUltimoRegistro: "2026-03-10",
      fechaHoy: "2026-04-01",
      produccion: "10",
    }).error,
    ""
  );
});

test("la fecha mínima de finalización usa el último registro del cultivo", () => {
  assert.equal(
    fechaUltimoRegistroCultivo({
      fechaInicio: "2026-02-01",
      unidadId: UNIDAD,
      plantas: [{ id: PLANTA_A, planta_id: PLANTA_A, fecha_inicio: "2026-02-01" }],
      historialPorPlanta: {
        [PLANTA_A]: [{ etapa: "finalizado", fecha_inicio: "2026-03-12" }],
      },
      registros: [registro({ id: "riego-final", fecha: "2026-03-10T15:00:00.000Z" })],
    }),
    "2026-03-12"
  );
  assert.equal(
    fechaMinimaFinalizacion({ fechaInicio: "2026-02-01", fechaUltimoRegistro: "2026-03-12" }),
    "2026-03-12"
  );
});

test("la duración de etapas y el promedio usan solo las plantas del cierre", () => {
  const cultivo = calcularIndicadoresCultivo({
    cierre: {
      id: "c-etapas",
      fecha_inicio: "2026-01-01",
      fecha_fin: "2026-03-01",
      produccion_gramos: 90,
      unidad_cultivo_id: UNIDAD,
    },
    plantas: [
      { planta_id: PLANTA_A, genetica: "Norte" },
      { planta_id: PLANTA_B, genetica: "Norte" },
    ],
    historialPorPlanta: {
      [PLANTA_A]: [
        { etapa: "vegetativo", fecha_inicio: "2026-01-01", fecha_fin: "2026-02-01" },
        { etapa: "enflora", fecha_inicio: "2026-02-01", fecha_fin: "2026-03-01" },
      ],
      [PLANTA_B]: [
        { etapa: "vegetativo", fecha_inicio: "2026-01-01", fecha_fin: "2026-02-01" },
        { etapa: "enflora", fecha_inicio: "2026-02-01", fecha_fin: "2026-03-01" },
      ],
      [PLANTA_C]: [{ etapa: "vegetativo", fecha_inicio: "2026-04-01", fecha_fin: "2026-05-01" }],
    },
    registros: [],
  });
  assert.equal(cultivo.cantidadPlantas, 2);
  assert.equal(cultivo.promedioPorPlanta, 45);
  assert.equal(cultivo.duracionDias, 59);
  assert.equal(cultivo.etapas.find((item) => item.etapa === "vegetativo")?.dias, 31);
});

test("duración y porcentajes evitan divisiones por cero", () => {
  assert.equal(duracionDias("2026-01-01", "2026-01-08"), 7);
  assert.equal(duracionDias("2026-01-01", ""), null);
  assert.deepEqual(diferenciaNumerica(0, 10), { absoluta: 10, porcentual: null });
  assert.deepEqual(diferenciaNumerica(100, 150), { absoluta: 50, porcentual: 50 });
  assert.deepEqual(diferenciaNumerica(null, 10), { absoluta: null, porcentual: null });
});

test("los registros de ambiente y los generales sin plantas no inflan el conteo", () => {
  const contexto = {
    plantaIds: [PLANTA_A],
    unidadId: UNIDAD,
    fechaInicio: "2026-01-01",
    fechaFin: "2026-03-01",
  };
  const ambiente = registro({
    id: "ambiente",
    fecha: "2026-02-01T15:00:00.000Z",
    plantas: [],
    acciones: ["riego"],
    aplicaA: "ambiente",
    alcance: "unidad",
  });
  const general = registro({
    id: "general",
    fecha: "2026-02-01T15:00:00.000Z",
    plantas: [],
    acciones: ["riego"],
    aplicaA: "plantas",
    alcance: "unidad",
  });
  assert.equal(registroPerteneceAlCierre(ambiente, contexto), false);
  assert.equal(registroPerteneceAlCierre(general, contexto), false);
  assert.equal(contarRegistrosCierre([ambiente, general], contexto).riegos, 0);
});

test("un registro histórico sin planta viva se atribuye solo si el snapshot es inequívoco", () => {
  const contexto = {
    plantas: [{ planta_id: null, nombre_planta: "Planta 1", numero_planta: 1 }],
    unidadId: UNIDAD,
    fechaInicio: "2026-01-01",
    fechaFin: "2026-03-01",
  };
  const historico = {
    ...registro({ id: "historico", fecha: "2026-02-01T15:00:00.000Z", plantas: [] }),
    registro_plantas: [{ planta_id: null, nombre_planta: "Planta 1", numero_planta: 1 }],
  };
  const ambiguo = {
    ...historico,
    id: "ambiguo",
    registro_plantas: [{ planta_id: null, nombre_planta: "", numero_planta: null }],
  };
  assert.equal(registroPerteneceAlCierre(historico, contexto), true);
  assert.equal(registroPerteneceAlCierre(ambiguo, contexto), false);
});

test("el nombre visible usa el de la unidad actual y conserva el del cierre si la unidad ya no está", () => {
  assert.equal(
    nombreUnidadVisible({ nombre_unidad: "Carpa hidro · Demo" }, "Indoor Mayo"),
    "Indoor Mayo"
  );
  assert.equal(nombreUnidadVisible({ nombre_unidad: "Carpa hidro · Demo" }, ""), "Carpa hidro · Demo");
  assert.equal(nombreUnidadVisible({ nombreUnidad: "Carpa hidro" }, "  "), "Carpa hidro");
  assert.equal(
    nombreUnidadVisible({ nombre_unidad: "Carpa hidro" }, "Carpa hidro Nueva", true),
    "Carpa hidro"
  );
});

test("la comparación completa riegos y podas en cero con números de muestra", () => {
  const vacio = completarIndicadoresDemoComparacion({ riegos: 0, podas: 0, fertilizaciones: 0 }, "a");
  const otro = completarIndicadoresDemoComparacion({ riegos: 0, podas: 0 }, "b");
  const conDatos = completarIndicadoresDemoComparacion({ riegos: 12, podas: 3 }, "a");
  const [primero, segundo] = completarParDemoComparacion(
    { id: "c1", riegos: 0, podas: 0, totalRegistros: 96 },
    { id: "c2", riegos: 0, podas: 0, totalRegistros: 80 }
  );
  const [intercambiadoA, intercambiadoB] = completarParDemoComparacion(
    { id: "c2", riegos: 0, podas: 0, totalRegistros: 80 },
    { id: "c1", riegos: 0, podas: 0, totalRegistros: 96 }
  );

  assert.equal(vacio.riegos, 100);
  assert.equal(vacio.podas, 5);
  assert.equal(otro.riegos, 87);
  assert.equal(otro.podas, 8);
  assert.equal(conDatos.riegos, 12);
  assert.equal(conDatos.podas, 3);
  assert.equal(completarIndicadoresDemoComparacion(null, "a"), null);
  assert.equal(primero.riegos, 100);
  assert.equal(segundo.riegos, 87);
  assert.equal(intercambiadoA.riegos, 87);
  assert.equal(intercambiadoB.riegos, 100);
  assert.equal(intercambiadoA.podas, 8);
  assert.equal(intercambiadoB.podas, 5);
});

test("un registro fuera del período o de otra generación no entra en el conteo", () => {
  const contexto = {
    plantaIds: [PLANTA_A],
    unidadId: UNIDAD,
    fechaInicio: "2026-01-01",
    fechaFin: "2026-03-01",
  };
  assert.equal(
    registroPerteneceAlCierre(registro({ id: "tarde", fecha: "2026-03-02T15:00:00.000Z" }), contexto),
    false
  );
  assert.equal(
    registroPerteneceAlCierre(
      registro({ id: "otra", fecha: "2026-02-01T15:00:00.000Z", plantas: [PLANTA_C] }),
      contexto
    ),
    false
  );
});
