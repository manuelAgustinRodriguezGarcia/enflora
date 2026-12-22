import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { ordenarUnidadesPorUltimoCierre, siguienteNumeroDeCiclo } from "../lib/unidades.js";

const RAIZ = path.resolve(import.meta.dirname, "..");

function leer(relativo) {
  return fs.readFileSync(path.join(RAIZ, relativo), "utf8");
}

test("ordenarUnidadesPorUltimoCierre pone primero la unidad cerrada más reciente", () => {
  const unidades = [
    { id: "u1", nombre: "Indoor Mayo" },
    { id: "u2", nombre: "Carpa hidro" },
    { id: "u3", nombre: "Sala vieja" },
  ];
  const cierres = [
    { unidad_cultivo_id: "u2", fecha_fin: "2026-12-01" },
    { unidad_cultivo_id: "otra", fecha_fin: "2026-11-20" },
    { unidad_cultivo_id: "u1", fecha_fin: "2026-10-01" },
    { unidad_cultivo_id: "u2", fecha_fin: "2026-08-01" },
  ];

  assert.deepEqual(
    ordenarUnidadesPorUltimoCierre(unidades, cierres).map((unidad) => unidad.nombre),
    ["Carpa hidro", "Indoor Mayo", "Sala vieja"]
  );
});

test("siguienteNumeroDeCiclo arranca en 1 cuando el ciclo anterior ya está finalizado", () => {
  assert.equal(siguienteNumeroDeCiclo([]), 1);
  assert.equal(
    siguienteNumeroDeCiclo([
      { numero: 1, estado: "finalizada" },
      { numero: 2, estado: "finalizada" },
    ]),
    1
  );
  assert.equal(
    siguienteNumeroDeCiclo([
      { numero: 1, estado: "finalizada" },
      { numero: 2, estado: "finalizada" },
      { numero: 1, estado: "activa" },
    ]),
    2
  );
});

test("crear un cultivo sin activos ofrece reutilizar cualquier unidad finalizada del espacio", () => {
  const espacio = leer("app/cultivos/[id]/page.js");
  const crear = leer("componentes/crear-nuevo-cultivo.js");

  assert.match(espacio, /unidadesReutilizables=\{unidadesReutilizables\}/);
  assert.match(espacio, /ordenarUnidadesPorUltimoCierre\(reutilizables, cierres\)/);
  assert.match(espacio, /armarGeneracionesEspacio/);
  assert.equal(espacio.includes("unidadReutilizable"), false);
  assert.match(crear, /Reutilizar unidad existente/);
  assert.match(crear, /Elegí la unidad de este espacio que querés reutilizar/);
  assert.match(crear, /unidadesReutilizables\.map/);
  assert.equal(crear.includes("Reutilizar {unidadNombre}"), false);
  assert.match(espacio, /siguienteNumeroDeCiclo/);
  assert.match(leer("app/cultivos/[id]/acciones.js"), /siguienteNumeroDeCiclo/);
  assert.match(leer("supabase/plantas-numero-ciclo.sql"), /estado is distinct from 'finalizada'/);
});
