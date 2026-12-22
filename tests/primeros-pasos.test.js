import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { sugerenciaRecordatorioPrueba } from "../lib/calendario/modelo.js";
import { destinoTarea, evaluarPrimerosPasos } from "../lib/primeros-pasos/estado.js";

const VACIO = { espacio: false, planta: false, registro: false, recordatorio: false, oculto: false };

test("un usuario nuevo ve las cuatro tareas pendientes", () => {
  const vista = evaluarPrimerosPasos({ senales: VACIO });
  assert.equal(vista.completadas, 0);
  assert.equal(vista.porcentaje, 0);
  assert.equal(vista.contador, "0 de 4 tareas");
  assert.equal(vista.completo, false);
  assert.deepEqual(
    vista.tareas.map((tarea) => tarea.href),
    ["/cultivos/nuevo", "/cultivos/nuevo", "/registros", "/calendario?nueva=1&prueba=1"],
  );
});

test("un espacio existente completa solo la primera tarea", () => {
  const vista = evaluarPrimerosPasos({
    senales: { ...VACIO, espacio: true },
    contexto: { espacioId: "espacio-1" },
  });
  assert.equal(vista.tareas[0].hecha, true);
  assert.equal(vista.tareas[0].porcentaje, 100);
  assert.equal(vista.tareas[1].hecha, false);
  assert.equal(vista.tareas[1].href, "/cultivos/espacio-1/unidades/nueva");
  assert.equal(vista.porcentaje, 25);
});

test("plantas en una unidad completan la segunda tarea y el wizard cierra las dos", () => {
  const vista = evaluarPrimerosPasos({
    senales: { ...VACIO, espacio: true, planta: true },
    contexto: { espacioId: "espacio-1", unidadId: "unidad-1" },
  });
  assert.equal(vista.tareas[0].hecha, true);
  assert.equal(vista.tareas[1].hecha, true);
  assert.equal(vista.tareas[1].href, "");
  assert.equal(destinoTarea("planta", { espacioId: "espacio-1", unidadId: "unidad-1" }), "/cultivos/espacio-1/unidades/unidad-1");
  assert.equal(vista.porcentaje, 50);
});

test("un registro real completa la tercera tarea", () => {
  const vista = evaluarPrimerosPasos({ senales: { ...VACIO, registro: true } });
  assert.equal(vista.tareas[2].hecha, true);
  assert.equal(vista.tareas[2].porcentaje, 100);
  assert.equal(vista.porcentaje, 25);
});

test("un recordatorio guardado cuenta aunque el aviso push no se haya entregado", () => {
  const vista = evaluarPrimerosPasos({
    senales: { ...VACIO, recordatorio: true, avisoEnviado: false },
  });
  assert.equal(vista.tareas[3].hecha, true);
  assert.equal(vista.tareas[3].href, "");
});

test("borrar un recurso no desmarca un hito ya guardado", () => {
  const vista = evaluarPrimerosPasos({
    hitos: { espacio: true, planta: true, registro: true, recordatorio: true, oculto: false },
    senales: VACIO,
  });
  assert.equal(vista.completo, true);
  assert.equal(vista.porcentaje, 100);
  assert.equal(vista.contador, "4 de 4 tareas");
  assert.equal(vista.tareas.every((tarea) => tarea.hecha && tarea.porcentaje === 100), true);
});

test("ocultar la tarjeta la deja fuera y no vuelve a ofrecerse", () => {
  const vista = evaluarPrimerosPasos({
    hitos: { ...VACIO, oculto: true },
    senales: { espacio: true, planta: true, registro: true, recordatorio: true },
  });
  assert.equal(vista.oculto, true);
});

test("la sugerencia de prueba es cinco minutos después en Argentina y no crea la tarea", () => {
  const sugerida = sugerenciaRecordatorioPrueba(new Date("2026-11-24T15:00:00.000Z"));
  assert.equal(sugerida.fecha, "2026-11-24");
  assert.equal(sugerida.hora, "12:05");
  const sql = fs.readFileSync("supabase/primeros-pasos.sql", "utf8");
  assert.doesNotMatch(sql, /insert into public\.tareas_programadas/i);
});

test("la migración aísla al usuario y no deja escribir los hitos a mano", () => {
  const sql = fs.readFileSync("supabase/primeros-pasos.sql", "utf8");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /using \(auth\.uid\(\) = usuario_id\)/);
  assert.match(sql, /auth\.uid\(\)/);
  assert.match(sql, /revoke all on table public\.hitos_primeros_pasos from public, anon, authenticated/);
  assert.match(sql, /grant select on table public\.hitos_primeros_pasos to authenticated/);
  assert.doesNotMatch(sql, /grant insert on table public\.hitos_primeros_pasos/);
  assert.doesNotMatch(sql, /grant update on table public\.hitos_primeros_pasos/);
  assert.match(sql, /grant execute on function public\.registrar_hitos_primeros_pasos\(\) to authenticated/);
  assert.match(sql, /grant execute on function public\.ocultar_primeros_pasos\(\) to authenticated/);
  assert.match(sql, /revoke all on function public\.registrar_hitos_primeros_pasos\(\) from public, anon/);
  assert.match(sql, /join public\.unidades_cultivo/);
  assert.match(sql, /join public\.espacios/);
  assert.match(sql, /from public\.registros where usuario_id = usuario/);
  assert.match(sql, /from public\.tareas_programadas where usuario_id = usuario/);
  const detector = sql.slice(
    sql.indexOf("function public.registrar_hitos_primeros_pasos"),
    sql.indexOf("function public.ocultar_primeros_pasos"),
  );
  assert.doesNotMatch(detector, /aviso_enviado_en|aviso_push/);
  assert.match(sql, /NO se ejecuta solo/);
});
