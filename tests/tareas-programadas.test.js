import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { accionesOfrecibles, ACCIONES_SEGUIMIENTO } from "../lib/seguimiento.js";
import {
  etiquetaCuandoTareaAgendada,
  fechaMananaLocal,
  plantasIdsParaTarea,
  tareaNoEsPasada,
} from "../lib/tareas-programadas.js";

test("tarea ya no es acción seleccionable", () => {
  assert.ok(!ACCIONES_SEGUIMIENTO.some((item) => item.valor === "tarea"));
  assert.deepEqual(accionesOfrecibles(["riego", "tarea", "foto"]), ["riego"]);
});

test("fechaMananaLocal avanza un día en calendario local", () => {
  const manana = fechaMananaLocal(new Date(2026, 9, 27));
  assert.equal(manana, "2026-10-28");
});

test("tareaNoEsPasada rechaza fechas anteriores a hoy", () => {
  assert.equal(tareaNoEsPasada("2026-10-27", "2026-10-27"), true);
  assert.equal(tareaNoEsPasada("2026-10-26", "2026-10-27"), false);
});

test("etiquetaCuandoTareaAgendada nombra mañana y formatea el resto de fechas", () => {
  assert.equal(etiquetaCuandoTareaAgendada("2026-12-23", "2026-12-22"), "mañana");
  assert.equal(etiquetaCuandoTareaAgendada("2026-12-22", "2026-12-22"), "22/12/2026");
  assert.equal(etiquetaCuandoTareaAgendada("2026-12-28", "2026-12-22"), "28/12/2026");
});

test("el aviso de tarea agendada muestra el nombre y cuándo quedó", () => {
  const seccion = readFileSync("componentes/seccion-tarea-programada.js", "utf8");
  const servidor = readFileSync("lib/agendar-tarea-servidor.js", "utf8");
  assert.match(seccion, /registro-crear__exito-nombre/);
  assert.match(seccion, /Agendada para:/);
  assert.match(seccion, /etiquetaCuandoTareaAgendada/);
  assert.match(servidor, /descripcion: descripcion\.descripcion/);
  assert.match(servidor, /fecha,/);
});

test("plantasIdsParaTarea solo guarda subconjunto manual", () => {
  const plantas = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(
    plantasIdsParaTarea({
      aplicaA: "plantas",
      plantasSeleccionadas: plantas,
      plantasUnidad: plantas,
      modoSeleccion: "unidad",
    }),
    []
  );
  assert.deepEqual(
    plantasIdsParaTarea({
      aplicaA: "plantas",
      plantasSeleccionadas: [plantas[0]],
      plantasUnidad: plantas,
      modoSeleccion: "manual",
    }),
    ["a"]
  );
  assert.deepEqual(
    plantasIdsParaTarea({
      aplicaA: "ambiente",
      plantasSeleccionadas: plantas,
      plantasUnidad: plantas,
      modoSeleccion: "manual",
    }),
    []
  );
});

test("agendar una tarea desde el registro no usa una acción que recargue la pantalla", () => {
  const seccion = readFileSync("componentes/seccion-tarea-programada.js", "utf8");
  const produccion = readFileSync("componentes/formulario-crear-registro.js", "utf8");
  const ruta = readFileSync("app/api/tareas/agendar/route.js", "utf8");
  assert.match(seccion, /fetch\("\/api\/tareas\/agendar"/);
  assert.equal(seccion.includes("useActionState"), false);
  assert.doesNotMatch(produccion, /import \{[\s\S]*agendarTarea[\s\S]*\} from "@\/app\/registros\/acciones"/);
  assert.match(ruta, /programarTareaDesdeFormulario/);
});
