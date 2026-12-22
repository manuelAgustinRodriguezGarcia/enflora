import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { planificarCreacionRegistros } from "../lib/registro-formulario.js";
import {
  catalogoParametrosGrupo,
  filtrarCatalogoParametrosPorGrupo,
  PARAMETROS_DESTACADOS_AMBIENTE,
  parametrosDesdeValores,
  parsearNumeroParametro,
  prepararDatosRegistro,
  textoDecimalParametro,
  valoresDesdeRegistroParametros,
} from "../lib/registros.js";

const catalogoVacio = { prioritarias: [], secundarias: [] };

describe("planificarCreacionRegistros", () => {
  const ambiente = {
    prioritarias: [
      {
        origen: "nativa",
        clave: "temperatura",
        etiqueta: "Temperatura",
        tipo_valor: "numero",
      },
    ],
    secundarias: [],
  };
  const plantas = {
    prioritarias: [
      {
        origen: "nativa",
        clave: "ph",
        etiqueta: "pH",
        tipo_valor: "numero",
      },
    ],
    secundarias: [],
  };

  it("rechaza formulario vacío", () => {
    const r = planificarCreacionRegistros({
      valoresParametros: {},
      catalogoAmbiente: ambiente,
      catalogoPlantas: plantas,
      cantidadAcciones: 0,
      observacion: "",
      hayFotos: false,
      plantasSeleccionadas: 1,
    });
    assert.match(r.error, /necesita/);
  });

  it("solo ambiente genera un tipo ambiente", () => {
    const r = planificarCreacionRegistros({
      valoresParametros: { "nativa:temperatura": "24" },
      catalogoAmbiente: ambiente,
      catalogoPlantas: plantas,
      cantidadAcciones: 0,
      observacion: "",
      hayFotos: false,
      plantasSeleccionadas: 0,
    });
    assert.equal(r.error, "");
    assert.deepEqual(r.tipos, ["ambiente"]);
  });

  it("acepta 0 numérico en plantas", () => {
    const r = planificarCreacionRegistros({
      valoresParametros: { "nativa:ph": "0" },
      catalogoAmbiente: catalogoVacio,
      catalogoPlantas: plantas,
      cantidadAcciones: 0,
      observacion: "",
      hayFotos: false,
      plantasSeleccionadas: 2,
    });
    assert.equal(r.error, "");
    assert.deepEqual(r.tipos, ["plantas"]);
    assert.equal(r.parametrosPlantas.length, 1);
    assert.equal(r.parametrosPlantas[0].valor_numero, 0);
  });

  it("nota sola exige plantas", () => {
    const r = planificarCreacionRegistros({
      valoresParametros: {},
      catalogoAmbiente: catalogoVacio,
      catalogoPlantas: plantas,
      cantidadAcciones: 0,
      observacion: "hola",
      hayFotos: false,
      plantasSeleccionadas: 0,
    });
    assert.match(r.error, /planta/);
  });

  it("ambiente y plantas generan dos tipos", () => {
    const r = planificarCreacionRegistros({
      valoresParametros: { "nativa:temperatura": "22", "nativa:ph": "6" },
      catalogoAmbiente: ambiente,
      catalogoPlantas: plantas,
      cantidadAcciones: 0,
      observacion: "",
      hayFotos: false,
      plantasSeleccionadas: 1,
    });
    assert.deepEqual(r.tipos, ["ambiente", "plantas"]);
  });

  it("omite ambiente ya guardado en reintento", () => {
    const r = planificarCreacionRegistros({
      valoresParametros: { "nativa:temperatura": "22", "nativa:ph": "6" },
      catalogoAmbiente: ambiente,
      catalogoPlantas: plantas,
      cantidadAcciones: 0,
      observacion: "",
      hayFotos: false,
      plantasSeleccionadas: 1,
      yaGuardadoAmbiente: true,
    });
    assert.deepEqual(r.tipos, ["plantas"]);
  });
});

describe("filtrarCatalogoParametrosPorGrupo", () => {
  it("no clasifica personalizados como ambiente", () => {
    const items = [
      { origen: "personalizada", clave: "x", opcion_id: "x" },
      { origen: "nativa", clave: "temperatura" },
    ];
    const amb = filtrarCatalogoParametrosPorGrupo(items, "ambiente");
    assert.equal(amb.length, 1);
    assert.equal(amb[0].clave, PARAMETROS_DESTACADOS_AMBIENTE[0]);
    const pla = filtrarCatalogoParametrosPorGrupo(items, "plantas");
    assert.equal(pla.length, 1);
    assert.equal(pla[0].origen, "personalizada");
  });
});

describe("fecha del registro", () => {
  it("rechaza una fecha futura", () => {
    const preparado = prepararDatosRegistro({
      alcance: "unidad",
      aplica_a: "plantas",
      unidad_cultivo_id: "11111111-1111-4111-8111-111111111111",
      fecha_evento: "2099-01-01T15:00:00.000Z",
      plantas: [{ id: "22222222-2222-4222-8222-222222222222", nombre: "Una" }],
    });
    assert.equal(preparado.error, "La fecha del registro no puede ser futura.");
  });

  it("el selector del formulario no permite fechas futuras", () => {
    const formulario = fs.readFileSync("componentes/formulario-registro-cultivo.js", "utf8");
    assert.match(formulario, /fechaMaxima=\{fechaHoy\(\)\}/);
  });
});

describe("decimales de parámetros", () => {
  const catalogoPh = [
    {
      origen: "nativa",
      clave: "ph",
      etiqueta: "pH",
      tipo_valor: "numero",
    },
  ];

  it("lee 5.5 y 5,5 como el mismo valor", () => {
    assert.equal(parsearNumeroParametro("5.5"), 5.5);
    assert.equal(parsearNumeroParametro("5,5"), 5.5);
    assert.equal(parsearNumeroParametro(5.5), 5.5);
  });

  it("guarda el mismo número si el formulario trae punto o coma", () => {
    const conPunto = parametrosDesdeValores({ "nativa:ph": "5.5" }, catalogoPh);
    const conComa = parametrosDesdeValores({ "nativa:ph": "5,5" }, catalogoPh);
    assert.equal(conPunto.error, undefined);
    assert.equal(conComa.error, undefined);
    assert.equal(conPunto.parametros[0].valor_numero, 5.5);
    assert.equal(conComa.parametros[0].valor_numero, 5.5);
  });

  it("muestra el decimal guardado con coma", () => {
    assert.equal(textoDecimalParametro(5.5), "5,5");
    assert.equal(
      valoresDesdeRegistroParametros([
        {
          origen: "nativa",
          clave_nativa: "ph",
          tipo_valor: "numero",
          valor_numero: 5.5,
        },
      ])["nativa:ph"],
      "5,5"
    );
  });
});
