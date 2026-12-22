import assert from "node:assert/strict";
import test from "node:test";

import {
  armarArbolAdn,
  contextoAdnParaFlora,
  etiquetaGeneracion,
  validarAltaEsqueje,
} from "../lib/esquejes-adn.js";
import { plantasDeGeneracionTerminada } from "../lib/comparacion-cultivos.js";
import { ejecutarHerramientaFlora } from "../lib/flora-herramientas-gemini.js";

const MADRE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const HIJA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const NIETA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const UNIDAD = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";

test("valida el alta de un esqueje en unidad existente", () => {
  const ok = validarAltaEsqueje({
    plantaMadreId: MADRE,
    nombre: "Esqueje 1",
    fechaInicio: "2026-04-01",
    etapa: "plantula",
    destino: "unidad",
    unidadId: UNIDAD,
    claveIdempotencia: "clave-1234",
    adnHabilitado: true,
  });
  assert.equal(ok.error, "");
  assert.equal(ok.datos.nombre, "Esqueje 1");
  assert.equal(ok.datos.adnHabilitado, true);
});

test("el ADN canábico queda habilitado aunque no se pida", () => {
  const ok = validarAltaEsqueje({
    plantaMadreId: MADRE,
    nombre: "Esqueje 1",
    fechaInicio: "2026-04-01",
    etapa: "plantula",
    destino: "unidad",
    unidadId: UNIDAD,
    claveIdempotencia: "clave-1234",
    adnHabilitado: false,
  });
  assert.equal(ok.error, "");
  assert.equal(ok.datos.adnHabilitado, true);
});

test("rechaza germinación como etapa inicial de un esqueje", () => {
  assert.match(
    validarAltaEsqueje({
      plantaMadreId: MADRE,
      nombre: "Esqueje 1",
      fechaInicio: "2026-04-01",
      etapa: "germinacion",
      destino: "unidad",
      unidadId: UNIDAD,
      claveIdempotencia: "clave-1234",
    }).error,
    /etapa/
  );
});

test("rechaza una fecha de inicio posterior a hoy", () => {
  assert.match(
    validarAltaEsqueje({
      plantaMadreId: MADRE,
      nombre: "Esqueje 1",
      fechaInicio: "2999-01-01",
      etapa: "plantula",
      destino: "unidad",
      unidadId: UNIDAD,
      claveIdempotencia: "clave-1234",
    }).error,
    /futura/
  );
});

test("rechaza destino incompleto y fechas inválidas", () => {
  assert.match(
    validarAltaEsqueje({
      plantaMadreId: MADRE,
      nombre: "X",
      fechaInicio: "ayer",
      destino: "unidad",
      unidadId: UNIDAD,
      claveIdempotencia: "clave-1234",
    }).error,
    /fecha/
  );
  assert.match(
    validarAltaEsqueje({
      plantaMadreId: MADRE,
      nombre: "X",
      fechaInicio: "2026-04-01",
      destino: "nuevo_espacio",
      nombreEspacio: "",
      tipoEspacio: "interior",
      nombreUnidad: "Carpa",
      tipoUnidad: "carpa",
      claveIdempotencia: "clave-1234",
    }).error,
    /nombre/
  );
});

test("arma tres generaciones y oculta antecesora eliminada", () => {
  const arbol = armarArbolAdn({
    procedencia: {
      adn_habilitado: true,
      generacion: 2,
      fecha_procedencia: "2026-06-01",
      linaje: [
        {
          planta_id: MADRE,
          generacion: 0,
          nombre: "Planta A",
          genetica: "Norte",
          fecha_inicio: "2026-01-01",
          espacio_nombre: "Indoor",
          unidad_nombre: "Carpa 1",
          estado: "activa",
        },
        {
          planta_id: HIJA,
          generacion: 1,
          nombre: "Planta B",
          genetica: "Norte",
          fecha_inicio: "2026-03-01",
          fecha_procedencia: "2026-03-01",
          espacio_nombre: "Indoor",
          unidad_nombre: "Carpa 1",
          estado: "activa",
        },
      ],
    },
    plantaActual: {
      id: NIETA,
      nombre: "Planta C",
      genetica: "Norte",
      fecha_inicio: "2026-06-01",
      estado: "activa",
      espacioNombre: "Patio",
      unidadNombre: "Invernadero",
    },
    vivas: {
      [MADRE]: {
        id: MADRE,
        nombre: "Planta A",
        genetica: "Norte",
        fecha_inicio: "2026-01-01",
        estado: "activa",
        espacioNombre: "Indoor",
        unidadNombre: "Carpa 1",
      },
      [NIETA]: { id: NIETA, nombre: "Planta C" },
    },
    rutas: { [MADRE]: "/madre", [NIETA]: "/nieta" },
  });

  assert.equal(arbol.length, 3);
  assert.equal(etiquetaGeneracion(arbol[0].generacion), "Generación original");
  assert.equal(arbol[1].disponible, false);
  assert.equal(arbol[1].href, "");
  assert.equal(arbol[2].actual, true);
  assert.equal(arbol[2].nombre, "Planta C");
});

test("una planta original no arma árbol aunque tenga descendencia", () => {
  const arbol = armarArbolAdn({
    procedencia: null,
    plantaActual: { id: MADRE, nombre: "Planta A" },
  });
  assert.deepEqual(arbol, []);
});

test("Flora distingue generaciones y no incluye historial si no se pide", () => {
  const contexto = contextoAdnParaFlora({
    procedencia: {
      adn_habilitado: true,
      generacion: 1,
      fecha_procedencia: "2026-03-01",
      linaje: [
        {
          planta_id: MADRE,
          generacion: 0,
          nombre: "Planta A",
          genetica: "Norte",
          fecha_inicio: "2026-01-01",
        },
      ],
    },
    plantaActual: { id: HIJA, nombre: "Planta B", genetica: "Norte", fecha_inicio: "2026-03-01" },
    vivas: { [MADRE]: { id: MADRE }, [HIJA]: { id: HIJA } },
    incluirHistorial: false,
  });

  assert.equal(contexto.adn_canabico, true);
  assert.equal(contexto.planta_actual.nombre, "Planta B");
  assert.equal(contexto.planta_madre.nombre, "Planta A");
  assert.equal(contexto.historial_incluido, false);
  assert.equal(contexto.generaciones[0].historial, undefined);
  assert.match(contexto.aviso, /laboratorio/);
});

test("si el ADN está deshabilitado Flora no recibe linaje", () => {
  const contexto = contextoAdnParaFlora({
    procedencia: { adn_habilitado: false, linaje: [{ nombre: "Planta A" }] },
    plantaActual: { id: HIJA, nombre: "Planta B" },
  });
  assert.equal(contexto.adn_canabico, false);
  assert.equal(contexto.generaciones, undefined);
});

test("herramienta Flora de ADN valida identificadores y usa mocks", async () => {
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    from(tabla) {
      const chain = {
        select() {
          return chain;
        },
        eq() {
          return chain;
        },
        in() {
          return chain;
        },
        order() {
          return chain;
        },
        limit() {
          return chain;
        },
        ilike() {
          return chain;
        },
        maybeSingle: async () => {
          if (tabla === "plantas") {
            return {
              data: {
                id: HIJA,
                nombre: "Planta B",
                genetica: "Norte",
                metodo: "Maceta",
                sustrato: null,
                etapa: "plantula",
                fecha_inicio: "2026-03-01",
                estado: "activa",
                numero: 2,
                unidad_cultivo_id: UNIDAD,
              },
              error: null,
            };
          }
          if (tabla === "unidades_cultivo") {
            return { data: { id: UNIDAD, nombre: "Carpa 1", tipo: "carpa", numero: 1, espacio_id: "e1" }, error: null };
          }
          if (tabla === "procedencia_plantas") {
            return {
              data: {
                planta_id: HIJA,
                adn_habilitado: true,
                generacion: 1,
                fecha_procedencia: "2026-03-01",
                linaje: [{ planta_id: MADRE, generacion: 0, nombre: "Planta A", genetica: "Norte" }],
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
        then: undefined,
      };
      chain.then = (resolve) => resolve({ data: [], error: null });
      return chain;
    },
  };

  const invalida = await ejecutarHerramientaFlora(supabase, "consultar_adn_canabico", { planta_id: "no-uuid" });
  assert.match(invalida.error || "", /identificador/i);

  const ok = await ejecutarHerramientaFlora(supabase, "consultar_adn_canabico", { planta_id: HIJA });
  assert.equal(ok.error || "", "");
  assert.equal(ok.datos.adn_canabico, true);
  assert.equal(ok.datos.historial_incluido, false);
  assert.equal(ok.datos.planta_actual.rol, "planta_actual");
  assert.equal(ok.datos.planta_madre.rol, "generacion_original");
});

test("un esqueje nuevo no reabre una generación ya terminada", () => {
  const resultado = plantasDeGeneracionTerminada({
    plantas: [
      { id: MADRE, estado: "finalizada", fecha_inicio: "2026-01-01" },
      { id: HIJA, estado: "activa", fecha_inicio: "2026-04-01" },
    ],
    historialPorPlanta: {
      [MADRE]: [{ etapa: "finalizado", fecha_inicio: "2026-03-15" }],
    },
    plantasEnCierre: [MADRE],
  });
  assert.deepEqual(resultado.previas, []);
  assert.deepEqual(resultado.actuales, []);
});
