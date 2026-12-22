import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  construirResumenRegistroGuardado,
  resumenMezclaGuardada,
} from "../lib/resumen-registro-guardado.js";

describe("resumenMezclaGuardada", () => {
  it("arma el detalle de la mezcla con productos y mediciones", () => {
    const resumen = resumenMezclaGuardada(
      {
        incluir: true,
        recetaId: "receta-1",
        volumen: "10",
        unidadVolumen: "L",
        componentes: [{ productoId: "prod-1", cantidad: "2", unidad: "ml/L" }],
        ph: "6.2",
        ec: "1.4",
        ppm: "",
        metodo: "DWC",
        etapa: "vegetativo",
      },
      {
        recetas: [{ id: "receta-1", nombre: "Base vegetativo" }],
        productos: [{ id: "prod-1", nombre: "Grow", fabricante: "Flora" }],
      }
    );

    assert.equal(resumen.titulo, "Base vegetativo");
    assert.equal(resumen.volumen, "10 L");
    assert.deepEqual(resumen.extras, ["DWC (Hidroponia)", "Vegetativo"]);
    assert.equal(resumen.componentes[0].nombre, "Grow · Flora");
    assert.equal(resumen.componentes[0].detalle, "2 ml/L · 20 ml");
    assert.deepEqual(resumen.mediciones, [
      { nombre: "pH", valor: "6,2" },
      { nombre: "EC", valor: "1,4" },
    ]);
  });

  it("no muestra mezcla si no se especificó", () => {
    assert.equal(resumenMezclaGuardada({ incluir: false }), null);
  });
});

describe("construirResumenRegistroGuardado", () => {
  it("resume parámetros, acciones y la mezcla del riego", () => {
    const resumen = construirResumenRegistroGuardado({
      unidad: { nombre: "Carpa 1", espacio_nombre: "Indoor" },
      fotos: 1,
      mezcla: {
        incluir: true,
        recetaId: "",
        volumen: "5",
        unidadVolumen: "L",
        componentes: [{ productoId: "prod-1", cantidad: "1", unidad: "ml/L" }],
        ph: "6",
        ec: "",
        ppm: "",
        metodo: "",
        etapa: "",
      },
      catalogoMezclas: {
        productos: [{ id: "prod-1", nombre: "Bloom" }],
        recetas: [],
      },
      enviados: [
        {
          datos: {
            aplica_a: "plantas",
            alcance: "unidad",
            fecha_evento: "2026-12-22T18:30:00.000Z",
            plantas: [{ nombre: "Planta 1" }, { nombre: "Planta 2" }],
            acciones: [{ origen: "nativa", clave_nativa: "riego", nombre: "Riego" }],
            parametros: [
              {
                nombre: "pH",
                tipo_valor: "numero",
                valor_numero: 6,
                unidad: null,
              },
            ],
            observacion: "Riego suave",
            mezcla: { volumen_agua: 5 },
          },
        },
      ],
    });

    assert.equal(resumen.titulo, "Registro guardado con éxito");
    assert.equal(resumen.cultivo, "Carpa 1 en Indoor");
    assert.equal(resumen.bloques[0].alcance, "Todas las plantas");
    assert.deepEqual(resumen.bloques[0].acciones, ["Riego"]);
    assert.deepEqual(resumen.bloques[0].parametros, [{ nombre: "pH", valor: "6" }]);
    assert.equal(resumen.bloques[0].observacion, "Riego suave");
    assert.equal(resumen.bloques[0].fotos, 1);
    assert.equal(resumen.bloques[0].mezcla.titulo, "Agua preparada");
    assert.equal(resumen.bloques[0].mezcla.volumen, "5 L");
    assert.equal(resumen.bloques[0].mezcla.componentes[0].nombre, "Bloom");
  });

  it("separa ambiente y plantas cuando se guardaron los dos", () => {
    const resumen = construirResumenRegistroGuardado({
      unidad: { nombre: "Carpa 1" },
      enviados: [
        {
          datos: {
            aplica_a: "ambiente",
            alcance: "unidad",
            fecha_evento: "2026-12-22T12:00:00.000Z",
            parametros: [{ nombre: "Temperatura", tipo_valor: "numero", valor_numero: 24, unidad: "°C" }],
            acciones: [],
          },
        },
        {
          datos: {
            aplica_a: "plantas",
            alcance: "planta",
            fecha_evento: "2026-12-22T12:00:00.000Z",
            plantas: [{ nombre: "Kush" }],
            acciones: [{ nombre: "Poda" }],
            parametros: [],
          },
        },
      ],
    });

    assert.equal(resumen.bloques.length, 2);
    assert.equal(resumen.bloques[0].tipo, "Ambiente");
    assert.equal(resumen.bloques[0].parametros[0].valor, "24 °C");
    assert.equal(resumen.bloques[1].alcance, "Kush");
    assert.equal(resumen.bloques[1].mezcla, null);
  });
});
