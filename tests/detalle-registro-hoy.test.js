import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detalleRegistroHoy, fotosDeRegistroHoy } from "../lib/detalle-registro-hoy.js";

describe("detalleRegistroHoy", () => {
  it("arma parámetros con coma decimal y unidad", () => {
    const detalle = detalleRegistroHoy({
      registro_parametros: [
        { id: "p1", nombre: "pH", tipo_valor: "numero", valor_numero: 6.2, unidad: "" },
        { id: "p2", nombre: "Temperatura", tipo_valor: "numero", valor_numero: 24.5, unidad: "°C" },
        { id: "p3", nombre: "Nota", tipo_valor: "texto", valor_texto: "Hojas firmes" },
      ],
    });

    assert.deepEqual(detalle.parametros, [
      { id: "p1", nombre: "pH", valor: "6,2" },
      { id: "p2", nombre: "Temperatura", valor: "24,5 °C" },
      { id: "p3", nombre: "Nota", valor: "Hojas firmes" },
    ]);
    assert.equal(detalle.vacio, false);
  });

  it("ordena las fotos y deja el registro vacío cuando no hay datos", () => {
    const fotos = fotosDeRegistroHoy({
      registro_fotos: [
        { id: "b", orden: 2 },
        { id: "a", orden: 1 },
      ],
    });
    assert.deepEqual(
      fotos.map((foto) => foto.id),
      ["a", "b"]
    );

    const vacio = detalleRegistroHoy({});
    assert.equal(vacio.vacio, true);
    assert.deepEqual(vacio.parametros, []);
    assert.deepEqual(vacio.fotos, []);
  });

  it("incluye la mezcla cuando el registro la tiene", () => {
    const detalle = detalleRegistroHoy({
      registro_mezclas: {
        nombre_receta: "Fish mix",
        volumen_agua: 2,
        unidad_volumen: "L",
        registro_mezcla_componentes: [
          {
            nombre_producto: "Fish Mix",
            cantidad_aplicada: 20,
            unidad_aplicada: "ml",
            cantidad_receta: 10,
            unidad_receta: "ml/L",
            orden: 1,
          },
        ],
      },
    });

    assert.equal(detalle.mezcla.titulo, "Fish mix");
    assert.equal(detalle.mezcla.volumen, "2 L");
    assert.equal(detalle.mezcla.componentes.length, 1);
    assert.equal(detalle.vacio, false);
  });
});
