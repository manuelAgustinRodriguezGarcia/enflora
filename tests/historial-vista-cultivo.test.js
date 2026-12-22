import assert from "node:assert/strict";
import test from "node:test";

import {
  construirHistorialVista,
  etapasParaFiltroHistorial,
  metricaDeSerie,
  normalizarEtapasPlanta,
  puntosMedicionDesdeRegistros,
  resolverEtapaRegistro,
  resumenPillsDia,
  serieMedicionesHistorial,
} from "../lib/historial-vista-cultivo.js";

const plantaA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const plantaB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

const etapasA = [
  { etapa: "vegetativo", fechaInicio: "2026-01-01", fechaFin: "2026-02-01" },
  { etapa: "enflora", fechaInicio: "2026-02-01", fechaFin: null },
];
const etapasB = [
  { etapa: "vegetativo", fechaInicio: "2026-01-01", fechaFin: "2026-03-01" },
  { etapa: "enflora", fechaInicio: "2026-03-01", fechaFin: null },
];

function registro({ fecha, aplicaA = "plantas", plantas = [plantaA], ph = 6 }) {
  return {
    id: `${fecha}-${aplicaA}-${plantas.join("-")}`,
    fecha_evento: `${fecha}T15:00:00.000Z`,
    aplica_a: aplicaA,
    registro_plantas: plantas.map((planta_id) => ({ planta_id })),
    registro_parametros: [
      { clave_nativa: "ph", tipo_valor: "numero", valor_numero: ph, unidad: "", nombre: "pH" },
    ],
  };
}

test("una sola línea de etapas asigna la etapa del alcance", () => {
  const etapa = resolverEtapaRegistro({
    registro: registro({ fecha: "2026-02-10", aplicaA: "ambiente", plantas: [] }),
    fecha: "2026-02-10",
    etapas: etapasA,
    etapasPorPlanta: null,
  });
  assert.equal(etapa, "enflora");
});

test("ambiente con plantas en etapas distintas no se atribuye a una etapa", () => {
  const etapa = resolverEtapaRegistro({
    registro: registro({ fecha: "2026-02-10", aplicaA: "ambiente", plantas: [] }),
    fecha: "2026-02-10",
    etapas: [],
    etapasPorPlanta: [
      { plantaId: plantaA, etapas: etapasA },
      { plantaId: plantaB, etapas: etapasB },
    ],
  });
  assert.equal(etapa, "");
});

test("medición de plantas solo entra en la etapa si todas coinciden", () => {
  const varias = [
    { plantaId: plantaA, etapas: etapasA },
    { plantaId: plantaB, etapas: etapasB },
  ];
  assert.equal(
    resolverEtapaRegistro({
      registro: registro({ fecha: "2026-01-15", plantas: [plantaA, plantaB] }),
      fecha: "2026-01-15",
      etapasPorPlanta: varias,
    }),
    "vegetativo",
  );
  assert.equal(
    resolverEtapaRegistro({
      registro: registro({ fecha: "2026-02-10", plantas: [plantaA, plantaB] }),
      fecha: "2026-02-10",
      etapasPorPlanta: varias,
    }),
    "",
  );
  assert.equal(
    resolverEtapaRegistro({
      registro: registro({ fecha: "2026-02-10", plantas: [plantaA] }),
      fecha: "2026-02-10",
      etapasPorPlanta: varias,
    }),
    "enflora",
  );
});

test("el filtro de etapa recorta la serie y las estadísticas", () => {
  const puntos = puntosMedicionDesdeRegistros(
    [
      registro({ fecha: "2026-01-10", ph: 6 }),
      registro({ fecha: "2026-02-10", ph: 5.5 }),
    ],
    { etapas: etapasA, fechaInicio: "2026-01-01" },
  );
  const historial = {
    puntosMedicion: puntos,
    etapas: etapasA.map((etapa, indice) => ({ ...etapa, id: String(indice) })),
  };
  assert.deepEqual(etapasParaFiltroHistorial(historial), ["vegetativo", "enflora"]);
  const floracion = serieMedicionesHistorial(historial, "ph", "enflora");
  assert.equal(floracion.length, 1);
  assert.equal(floracion[0].valor, 5.5);
  const metrica = metricaDeSerie(floracion, 2);
  assert.equal(metrica.cantidad, 1);
  assert.equal(metrica.minimo, 5.5);
  assert.equal(serieMedicionesHistorial(historial, "ph", "germinacion").length, 0);
  assert.equal(serieMedicionesHistorial(historial, "ph", "").length, 2);
});

test("un cultivo en curso cuenta el día hasta hoy", () => {
  const historial = construirHistorialVista({
    unidad: { id: "u1", nombre: "Indoor" },
    plantas: [
      {
        id: plantaA,
        nombre: "Planta 1",
        estado: "activa",
        etapa: "enflora",
        fecha_inicio: "2026-07-26",
        numero: 1,
      },
    ],
    etapas: [{ etapa: "enflora", fechaInicio: "2026-09-19", fechaFin: null }],
    registros: [
      {
        id: "r1",
        fecha_evento: "2026-11-20T15:00:00.000Z",
        aplica_a: "plantas",
        registro_plantas: [{ planta_id: plantaA }],
      },
    ],
    fechaCorte: "2026-12-22",
  });
  assert.equal(historial.cultivo.estado, "en_curso");
  assert.equal(historial.cultivo.diaActual, 149);
  assert.equal(historial.fechaHoy, "2026-12-22");
  assert.equal(historial.fechaCorte, "2026-11-20");
});

test("un cultivo finalizado congela el día en el último día del cultivo", () => {
  const historial = construirHistorialVista({
    unidad: { id: "u1", nombre: "Indoor" },
    plantas: [
      {
        id: plantaA,
        nombre: "Planta 1",
        estado: "finalizada",
        etapa: "finalizado",
        fecha_inicio: "2026-07-26",
        numero: 1,
      },
      {
        id: plantaB,
        nombre: "Planta 2",
        estado: "finalizada",
        etapa: "finalizado",
        fecha_inicio: "2026-07-26",
        numero: 2,
      },
    ],
    etapasPorPlanta: [
      {
        plantaId: plantaA,
        nombre: "Planta 1",
        etapas: [
          { etapa: "secado", fechaInicio: "2026-11-26", fechaFin: "2026-11-27" },
          { etapa: "finalizado", fechaInicio: "2026-11-27", fechaFin: null },
        ],
      },
      {
        plantaId: plantaB,
        nombre: "Planta 2",
        etapas: [
          { etapa: "secado", fechaInicio: "2026-11-26", fechaFin: "2026-11-27" },
          { etapa: "finalizado", fechaInicio: "2026-11-27", fechaFin: null },
        ],
      },
    ],
    registros: [
      {
        id: "r1",
        fecha_evento: "2026-11-27T15:00:00.000Z",
        aplica_a: "plantas",
        registro_plantas: [{ planta_id: plantaA }, { planta_id: plantaB }],
      },
    ],
    fechaCorte: "2026-12-22",
  });
  assert.equal(historial.cultivo.estado, "finalizado");
  assert.equal(historial.cultivo.diaActual, 124);
  assert.equal(historial.fechaHoy, "2026-12-22");
  assert.equal(historial.fechaCorte, "2026-11-27");
});

test("un día de varias plantas muestra la etapa si todas coinciden", () => {
  const historial = construirHistorialVista({
    unidad: { id: "u1", nombre: "Indoor" },
    plantas: [
      {
        id: plantaA,
        nombre: "Planta 1",
        estado: "finalizada",
        etapa: "finalizado",
        fecha_inicio: "2026-07-26",
        numero: 1,
      },
      {
        id: plantaB,
        nombre: "Planta 2",
        estado: "finalizada",
        etapa: "finalizado",
        fecha_inicio: "2026-07-26",
        numero: 2,
      },
    ],
    etapasPorPlanta: [
      {
        plantaId: plantaA,
        nombre: "Planta 1",
        etapas: [{ etapa: "finalizado", fechaInicio: "2026-11-27", fechaFin: null }],
      },
      {
        plantaId: plantaB,
        nombre: "Planta 2",
        etapas: [{ etapa: "finalizado", fechaInicio: "2026-11-27", fechaFin: null }],
      },
    ],
    registros: [
      {
        id: "r1",
        fecha_evento: "2026-11-27T15:00:00.000Z",
        aplica_a: "plantas",
        registro_plantas: [{ planta_id: plantaA }, { planta_id: plantaB }],
      },
    ],
    fechaCorte: "2026-12-22",
  });
  assert.equal(historial.dias[0].etapa, "finalizado");
});

test("el resumen del día arma pills de registros y acciones", () => {
  assert.deepEqual(resumenPillsDia({ eventos: [{ id: "a" }, { id: "b" }], acciones: [] }), {
    registros: 2,
    textoRegistros: "registros: 2",
    textoAcciones: "Acciones: ninguna",
  });
  assert.equal(
    resumenPillsDia({
      eventos: [{ id: "a" }],
      acciones: [{ etiqueta: "Riego" }, { etiqueta: "Poda" }, { etiqueta: "riego" }],
    }).textoAcciones,
    "Acciones: Riego - Poda",
  );
});

test("si la etapa empezó antes que la fecha de inicio, el día no queda negativo", () => {
  const historial = construirHistorialVista({
    unidad: { id: "u1", nombre: "Indoor" },
    plantas: [
      {
        id: plantaA,
        nombre: "Planta 1",
        estado: "activa",
        etapa: "vegetativo",
        fecha_inicio: "2026-12-09",
        numero: 1,
      },
    ],
    etapas: [{ etapa: "vegetativo", fechaInicio: "2026-12-08", fechaFin: null }],
    registros: [
      {
        id: "r1",
        fecha_evento: "2026-11-20T15:00:00.000Z",
        aplica_a: "plantas",
        registro_plantas: [{ planta_id: plantaA }],
      },
    ],
    fechaCorte: "2026-12-11",
  });

  assert.equal(historial.cultivo.fechaInicio, "2026-12-08");
  assert.equal(historial.etapas[0].diaInicio, 0);
  assert.equal(historial.dias[0].dia, 0);
  assert.equal(historial.cultivo.diaActual, 3);
  assert.ok(historial.dias.every((dia) => dia.dia >= 0));
  assert.ok(historial.etapas.every((etapa) => etapa.diaInicio >= 0));
});

test("la etapa finalizado no sigue contando días", () => {
  const etapas = normalizarEtapasPlanta(
    [
      { id: "e1", etapa: "secado", fecha_inicio: "2026-11-20", fecha_fin: "2026-11-27" },
      { id: "e2", etapa: "finalizado", fecha_inicio: "2026-11-27", fecha_fin: null },
    ],
    "2026-07-26",
    "2026-12-22",
  );
  assert.equal(etapas[1].actual, false);
  assert.equal(etapas[1].duracion, 0);
  assert.equal(etapas[1].fechaInicio, "2026-11-27");
  assert.equal(etapas[0].duracion, 7);
  assert.equal(etapas[0].actual, false);
});
