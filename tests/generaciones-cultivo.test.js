import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  armarGeneracionesEspacio,
  gramosProduccionCierre,
  hrefFichaCultivo,
  plantasDeGeneracionVigente,
  plantasParaConsultaUnidad,
  unidadTieneCultivoActivo,
  textoEstadoCultivo,
  textoPeriodoTarjeta,
} from "../lib/generaciones-cultivo.js";
import { plantasDeGeneracionTerminada } from "../lib/comparacion-cultivos.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const ESPACIO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const UNIDAD = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const CIERRE = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const PLANTA_1 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const PLANTA_2 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd2";
const HIJA = "dddddddd-dddd-4ddd-8ddd-ddddddddddd3";

function leer(relativo) {
  return fs.readFileSync(path.join(RAIZ, relativo), "utf8");
}

test("una unidad reutilizada muestra el cultivo activo y el finalizado como tarjetas independientes", () => {
  const generaciones = armarGeneracionesEspacio({
    espacioId: ESPACIO,
    unidades: [{ id: UNIDAD, nombre: "Carpa hidro", tipo: "carpa" }],
    plantas: [
      { id: PLANTA_1, unidad_cultivo_id: UNIDAD, estado: "finalizada", numero: 1, fecha_inicio: "2026-07-26" },
      { id: PLANTA_2, unidad_cultivo_id: UNIDAD, estado: "finalizada", numero: 2, fecha_inicio: "2026-07-26" },
      { id: HIJA, unidad_cultivo_id: UNIDAD, estado: "activa", numero: 1, fecha_inicio: "2026-12-22" },
    ],
    cierres: [
      {
        id: CIERRE,
        espacio_id: ESPACIO,
        unidad_cultivo_id: UNIDAD,
        nombre_unidad: "Carpa hidro",
        tipo_unidad: "carpa",
        fecha_inicio: "2026-07-26",
        fecha_fin: "2026-11-27",
        produccion_gramos: 120,
      },
    ],
    plantasPorCierre: new Map([
      [
        CIERRE,
        [
          { planta_id: PLANTA_1, nombre_planta: "Planta 1", numero_planta: 1 },
          { planta_id: PLANTA_2, nombre_planta: "Planta 2", numero_planta: 2 },
        ],
      ],
    ]),
  });

  assert.equal(generaciones.activas.length, 1);
  assert.equal(generaciones.finalizadas.length, 1);
  assert.equal(generaciones.activas[0].nombre, "Carpa hidro");
  assert.equal(generaciones.activas[0].cantidad, 1);
  assert.equal(generaciones.activas[0].finalizado, false);
  assert.equal(generaciones.activas[0].href, `/cultivos/${ESPACIO}/unidades/${UNIDAD}`);
  assert.equal(textoEstadoCultivo(generaciones.activas[0].finalizado), "Activo");
  assert.equal(textoPeriodoTarjeta(generaciones.activas[0]), "Inicio 22/12/2026");
  assert.equal(generaciones.activas[0].produccionGramos, null);
  assert.equal(generaciones.finalizadas[0].cantidad, 2);
  assert.equal(generaciones.finalizadas[0].finalizado, true);
  assert.equal(generaciones.finalizadas[0].produccionGramos, 120);
  assert.equal(generaciones.finalizadas[0].cierreId, CIERRE);
  assert.equal(
    generaciones.finalizadas[0].href,
    `/cultivos/${ESPACIO}/unidades/${UNIDAD}?cierre=${CIERRE}`
  );
  assert.equal(textoEstadoCultivo(true), "Finalizado");
  assert.equal(textoPeriodoTarjeta(generaciones.finalizadas[0]), "26/07/2026 – 27/11/2026");
  assert.equal(generaciones.reutilizables.length, 0);
});

test("renombrar una unidad reutilizada no cambia el nombre del cultivo finalizado", () => {
  const generaciones = armarGeneracionesEspacio({
    espacioId: ESPACIO,
    unidades: [{ id: UNIDAD, nombre: "Carpa hidro Nueva", tipo: "carpa" }],
    plantas: [
      { id: PLANTA_1, unidad_cultivo_id: UNIDAD, estado: "finalizada", numero: 1, fecha_inicio: "2026-07-26" },
      { id: PLANTA_2, unidad_cultivo_id: UNIDAD, estado: "finalizada", numero: 2, fecha_inicio: "2026-07-26" },
      { id: HIJA, unidad_cultivo_id: UNIDAD, estado: "activa", numero: 1, fecha_inicio: "2026-12-22" },
    ],
    cierres: [
      {
        id: CIERRE,
        espacio_id: ESPACIO,
        unidad_cultivo_id: UNIDAD,
        nombre_unidad: "Carpa hidro",
        tipo_unidad: "carpa",
        fecha_inicio: "2026-07-26",
        fecha_fin: "2026-11-27",
      },
    ],
    plantasPorCierre: new Map([
      [
        CIERRE,
        [
          { planta_id: PLANTA_1, nombre_planta: "Planta 1", numero_planta: 1 },
          { planta_id: PLANTA_2, nombre_planta: "Planta 2", numero_planta: 2 },
        ],
      ],
    ]),
  });

  assert.equal(generaciones.activas[0].nombre, "Carpa hidro Nueva");
  assert.equal(generaciones.finalizadas[0].nombre, "Carpa hidro");
});

test("un cultivo finalizado muestra el nombre actual de la unidad", () => {
  const generaciones = armarGeneracionesEspacio({
    espacioId: ESPACIO,
    unidades: [{ id: UNIDAD, nombre: "Indoor Mayo", tipo: "carpa" }],
    plantas: [
      { id: PLANTA_1, unidad_cultivo_id: UNIDAD, estado: "finalizada", numero: 1, fecha_inicio: "2026-07-26" },
    ],
    cierres: [
      {
        id: CIERRE,
        espacio_id: ESPACIO,
        unidad_cultivo_id: UNIDAD,
        nombre_unidad: "Carpa hidro · Demo",
        tipo_unidad: "carpa",
        fecha_inicio: "2026-07-26",
        fecha_fin: "2026-11-27",
      },
    ],
    plantasPorCierre: new Map([
      [CIERRE, [{ planta_id: PLANTA_1, nombre_planta: "Planta 1", numero_planta: 1 }]],
    ]),
  });

  assert.equal(generaciones.finalizadas.length, 1);
  assert.equal(generaciones.finalizadas[0].nombre, "Indoor Mayo");
});

test("si la unidad ya no está, el cierre conserva el nombre guardado", () => {
  const generaciones = armarGeneracionesEspacio({
    espacioId: ESPACIO,
    unidades: [],
    plantas: [],
    cierres: [
      {
        id: CIERRE,
        espacio_id: ESPACIO,
        unidad_cultivo_id: UNIDAD,
        nombre_unidad: "Carpa hidro · Demo",
        tipo_unidad: "carpa",
        fecha_inicio: "2026-07-26",
        fecha_fin: "2026-11-27",
      },
    ],
    plantasPorCierre: new Map(),
  });

  assert.equal(generaciones.finalizadas.length, 1);
  assert.equal(generaciones.finalizadas[0].nombre, "Carpa hidro · Demo");
});

test("un cultivo finalizado no queda disponible para registrar", () => {
  assert.equal(unidadTieneCultivoActivo([]), true);
  assert.equal(unidadTieneCultivoActivo([{ id: PLANTA_1, estado: "activa" }]), true);
  assert.equal(
    unidadTieneCultivoActivo([
      { id: PLANTA_1, estado: "finalizada" },
      { id: PLANTA_2, estado: "activa" },
    ]),
    true
  );
  assert.equal(
    unidadTieneCultivoActivo([
      { id: PLANTA_1, estado: "finalizada" },
      { id: PLANTA_2, estado: "finalizada" },
    ]),
    false
  );
  assert.match(leer("app/registros/page.js"), /unidadTieneCultivoActivo/);
  assert.match(leer("componentes/formulario-registro-cultivo.js"), /unidadTieneCultivoActivo/);
  assert.match(leer("app/reportes/acciones.js"), /unidadTieneCultivoActivo/);
});

test("la generación vigente no mezcla plantas ya cerradas", () => {
  const vigentes = plantasDeGeneracionVigente(
    [
      { id: PLANTA_1, estado: "finalizada" },
      { id: PLANTA_2, estado: "finalizada" },
      { id: HIJA, estado: "activa" },
    ],
    new Set([PLANTA_1, PLANTA_2])
  );
  assert.deepEqual(
    vigentes.map((planta) => planta.id),
    [HIJA]
  );
});

test("el historial de un cierre no incluye plantas de la generación siguiente", () => {
  const plantas = plantasParaConsultaUnidad(
    [
      { id: PLANTA_1, estado: "finalizada", fecha_inicio: "2026-07-26" },
      { id: PLANTA_2, estado: "finalizada", fecha_inicio: "2026-07-26" },
      { id: HIJA, estado: "activa", fecha_inicio: "2026-12-22" },
    ],
    new Set([PLANTA_1, PLANTA_2]),
    { desde: "2026-07-26", hasta: "2026-11-27" }
  );
  assert.deepEqual(
    plantas.map((planta) => planta.id),
    [PLANTA_1, PLANTA_2]
  );
});

test("la producción del cierre llega a la tarjeta finalizada", () => {
  assert.equal(gramosProduccionCierre(120), 120);
  assert.equal(gramosProduccionCierre("85.5"), 85.5);
  assert.equal(gramosProduccionCierre(null), null);
  assert.equal(gramosProduccionCierre(""), null);
});

test("un cierre el mismo día no se confunde con la generación nueva", () => {
  const resultado = plantasDeGeneracionTerminada({
    plantas: [
      { id: PLANTA_1, estado: "finalizada", fecha_inicio: "2026-07-26" },
      { id: HIJA, estado: "activa", fecha_inicio: "2026-12-22" },
    ],
    historialPorPlanta: {
      [PLANTA_1]: [{ etapa: "finalizado", fecha_inicio: "2026-12-22" }],
    },
  });
  assert.deepEqual(
    resultado.previas.map((planta) => planta.id),
    [PLANTA_1]
  );
});

test("las fichas usan el identificador de cierre y no solo la unidad", () => {
  const espacio = leer("app/cultivos/[id]/page.js");
  const unidad = leer("app/cultivos/[id]/unidades/[unidadId]/page.js");
  const lista = leer("componentes/espacios/lista-unidades-espacio.js");
  const acciones = leer("app/cultivos/[id]/acciones.js");
  const esqueje = leer("app/cultivos/[id]/unidades/[unidadId]/plantas/[plantaId]/esqueje/acciones.js");

  assert.match(espacio, /tarjetas=\{activas\}/);
  assert.match(espacio, /tarjetas=\{finalizadas\}/);
  assert.match(lista, /item\.href/);
  assert.match(lista, /textoPeriodoTarjeta/);
  assert.match(lista, /PillProduccion/);
  assert.match(lista, /item\.finalizado \? <PillProduccion/);
  assert.doesNotMatch(lista, /textoEstadoCultivo/);
  assert.doesNotMatch(lista, /tarjeta__estado/);
  assert.match(espacio, /produccion_gramos/);
  assert.match(unidad, /leerCierreConsulta/);
  assert.match(unidad, /leerCierreDeUnidad/);
  assert.match(unidad, /cierreId=\{cierrePedido\}/);
  assert.equal(hrefFichaCultivo({ espacioId: ESPACIO, unidadId: UNIDAD, cierreId: CIERRE }).includes(CIERRE), true);
  assert.match(acciones, /await asegurarCierresUnidad\(unidadId\);[\s\S]*insertarPlantas/);
  assert.match(acciones, /bloqueoPorHistorialDeUnidad/);
  assert.match(esqueje, /await asegurarCierresUnidad\(datos\.unidadId\)/);
  assert.match(leer("supabase/generaciones-independientes.sql"), /asegurar_cierre_unidad_interno\(usuario, destino_unidad.id\)/);
  assert.match(leer("supabase/generaciones-independientes.sql"), /fecha_fin_seguimiento_planta\(plantas.id\) <= inicio_actual/);
});
