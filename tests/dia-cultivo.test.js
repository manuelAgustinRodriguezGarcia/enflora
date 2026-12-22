import assert from "node:assert/strict";
import test from "node:test";

import { diaDelCultivo } from "../lib/demo/historial/normalizar-historial.js";
import { textoDiaCultivo } from "../lib/demo/historial/historial-demo.js";
import {
  diaDeEtapa,
  fechaHoy,
  fechaInicioConEtapas,
  fechaInicioPlanta,
  textoDias,
  textosTarjetaHistorialEtapa,
} from "../lib/etapas.js";
import { filtrosConDesdeGeneracion } from "../lib/cargar-historial-vista.js";
import { armarPanel } from "../lib/inicio/resumen.js";

test("fechaHoy usa el calendario de Argentina aunque UTC ya sea el día siguiente", () => {
  assert.equal(fechaHoy(new Date("2026-12-09T02:30:00.000Z")), "2026-12-08");
  assert.equal(fechaHoy(new Date("2026-12-09T03:30:00.000Z")), "2026-12-09");
});

test("el inicio efectivo toma la etapa si empezó antes que la planta", () => {
  assert.equal(
    fechaInicioConEtapas("2026-12-09", [{ fecha_inicio: "2026-12-08" }]),
    "2026-12-08",
  );
  assert.equal(fechaInicioPlanta({ fecha_inicio: "2026-12-09T00:00:00.000Z" }), "2026-12-09");
});

test("el día del cultivo y de la etapa nunca es negativo", () => {
  assert.equal(diaDelCultivo("2026-12-09", "2026-12-08"), 0);
  assert.equal(diaDelCultivo("2026-12-09", "2026-11-09"), 0);
  assert.equal(diaDeEtapa("2026-12-10", "2026-12-09"), 0);
  assert.equal(textoDiaCultivo(-20), "Día 0");
  assert.equal(textoDias(-1), "0 días");
  assert.equal(textoDias(-30), "0 días");
});

test("el historial sin fechas se acota al inicio de la generación", () => {
  const filtros = { unidadId: "u1", desde: "", hasta: "", plantaId: "" };
  assert.deepEqual(filtrosConDesdeGeneracion(filtros, "2026-12-22"), {
    ...filtros,
    desde: "2026-12-22",
  });
  assert.equal(filtrosConDesdeGeneracion({ ...filtros, desde: "2026-11-01" }, "2026-12-22").desde, "2026-11-01");
  assert.equal(filtrosConDesdeGeneracion({ ...filtros, hasta: "2026-12-01" }, "2026-12-22").desde, "");
});

test("el inicio cuenta el día total desde la etapa si esa fecha es anterior", () => {
  const panel = armarPanel({
    hoy: "2026-12-11",
    espacios: { ok: true, filas: [{ id: "e1", nombre: "Indoor", tipo: "interior" }] },
    unidades: { ok: true, filas: [{ id: "u1", espacio_id: "e1", nombre: "Carpa", tipo: "carpa", numero: 1 }] },
    plantas: {
      ok: true,
      filas: [
        {
          id: "p1",
          nombre: "A",
          etapa: "vegetativo",
          fecha_inicio: "2026-12-09",
          estado: "activa",
          numero: 1,
          unidad_cultivo_id: "u1",
        },
      ],
    },
    etapas: {
      ok: true,
      filas: [{ planta_id: "p1", etapa: "vegetativo", fecha_inicio: "2026-12-08", fecha_fin: null }],
    },
  });

  assert.equal(panel.cultivos.unidades[0].diaUnico, 3);
  assert.equal(panel.cultivos.unidades[0].diaUnidad, 3);
});

test("la tarjeta de finalizado muestra solo la fecha de cierre", () => {
  assert.deepEqual(
    textosTarjetaHistorialEtapa({
      etapa: "finalizado",
      fechaInicio: "2026-11-27",
      fechaFin: null,
      duracion: 25,
      actual: true,
      hoy: "2026-12-22",
    }),
    { principal: "27/11/2026", periodo: "" },
  );
  assert.deepEqual(
    textosTarjetaHistorialEtapa({
      etapa: "secado",
      fechaInicio: "2026-11-20",
      fechaFin: "2026-11-27",
      duracion: 7,
    }),
    { principal: "7 días", periodo: "20/11/2026 → 27/11/2026" },
  );
  assert.equal(
    textosTarjetaHistorialEtapa({
      etapa: "enflora",
      fechaInicio: "2026-11-27",
      fechaFin: null,
      duracion: 25,
      actual: true,
    }).principal,
    "25 días y contando",
  );
});
