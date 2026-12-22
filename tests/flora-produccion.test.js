import assert from "node:assert/strict";
import test from "node:test";

import { consultarProduccionCultivo } from "../lib/flora-produccion.js";
import { ejecutarHerramientaFlora, NOMBRES_HERRAMIENTAS_FLORA } from "../lib/flora-herramientas-gemini.js";
import { INSTRUCCION_SISTEMA_FLORA_BASE } from "../lib/flora-sistema-instrucciones.js";

const USUARIO = "user-1";
const ESPACIO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const UNIDAD = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const UNIDAD_B = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const PLANTA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const PLANTA_ACTIVA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const CIERRE = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const CIERRE_SIN = "dddddddd-dddd-4ddd-8ddd-ddddddddddd2";

function sesion(usuarioId = USUARIO) {
  return { getUser: async () => ({ data: { user: usuarioId ? { id: usuarioId } : null }, error: null }) };
}

function coincide(fila, filtros) {
  return filtros.every((filtro) => {
    if (filtro.op === "eq") return fila[filtro.col] === filtro.val;
    if (filtro.op === "in") return filtro.val.includes(fila[filtro.col]);
    if (filtro.op === "ilike") {
      const valor = String(fila[filtro.col] || "").toLowerCase();
      const patron = String(filtro.val || "").toLowerCase().replaceAll("%", "");
      return filtro.val.includes("%") ? valor.includes(patron) : valor === patron;
    }
    return true;
  });
}

function supabaseProduccion({
  usuarioId = USUARIO,
  unidades = [],
  plantas = [],
  cierres = [],
  vinculos = [],
  errorCierres = null,
} = {}) {
  const tablas = { unidades_cultivo: unidades, plantas, cierres_cultivo: cierres, cierre_cultivo_plantas: vinculos };
  return {
    auth: sesion(usuarioId),
    from(tabla) {
      const filtros = [];
      const chain = {
        select() {
          return chain;
        },
        eq(col, val) {
          filtros.push({ op: "eq", col, val });
          return chain;
        },
        in(col, val) {
          filtros.push({ op: "in", col, val });
          return chain;
        },
        ilike(col, val) {
          filtros.push({ op: "ilike", col, val });
          return chain;
        },
        order() {
          return chain;
        },
        limit() {
          return chain;
        },
        maybeSingle: async () => {
          if (tabla === "cierres_cultivo" && errorCierres) return { data: null, error: errorCierres };
          const filas = (tablas[tabla] || []).filter((fila) => coincide(fila, filtros));
          return { data: filas[0] || null, error: null };
        },
        then(ok, mal) {
          if (tabla === "cierres_cultivo" && errorCierres) {
            return Promise.resolve({ data: null, error: errorCierres }).then(ok, mal);
          }
          const filas = (tablas[tabla] || []).filter((fila) => coincide(fila, filtros));
          return Promise.resolve({ data: filas, error: null }).then(ok, mal);
        },
      };
      return chain;
    },
  };
}

const unidadCarpa = {
  id: UNIDAD,
  nombre: "Carpa 1",
  tipo: "carpa",
  numero: 1,
  espacio_id: ESPACIO,
};

const plantaFinalizada = {
  id: PLANTA,
  nombre: "Planta A",
  genetica: "Gorilla",
  metodo: "tierra",
  sustrato: "turba",
  etapa: "finalizado",
  fecha_inicio: "2026-03-01",
  estado: "finalizada",
  numero: 1,
  unidad_cultivo_id: UNIDAD,
};

const cierreConProduccion = {
  id: CIERRE,
  usuario_id: USUARIO,
  espacio_id: ESPACIO,
  unidad_cultivo_id: UNIDAD,
  nombre_espacio: "Indoor",
  nombre_unidad: "Carpa 1",
  fecha_inicio: "2026-03-01",
  fecha_fin: "2026-07-15",
  produccion_gramos: 120.5,
};

const vinculoPlanta = {
  cierre_id: CIERRE,
  planta_id: PLANTA,
  nombre_planta: "Planta A",
  numero_planta: 1,
  genetica: "Gorilla",
};

test("lee la producción final cargada de un cultivo terminado", async () => {
  const supabase = supabaseProduccion({
    unidades: [unidadCarpa],
    plantas: [plantaFinalizada],
    cierres: [cierreConProduccion],
    vinculos: [vinculoPlanta],
  });
  const respuesta = await consultarProduccionCultivo(supabase, { nombreUnidad: "Carpa 1" });
  assert.equal(respuesta.error, undefined);
  assert.equal(respuesta.datos.produccion_gramos, 120.5);
  assert.equal(respuesta.datos.produccion_cargada, true);
  assert.equal(respuesta.datos.cultivos[0].unidad_nombre, "Carpa 1");
  assert.equal(respuesta.datos.cultivos[0].promedio_gramos_por_planta, 120.5);
});

test("si la producción no está cargada no inventa gramos", async () => {
  const supabase = supabaseProduccion({
    unidades: [unidadCarpa],
    plantas: [plantaFinalizada],
    cierres: [{ ...cierreConProduccion, produccion_gramos: null }],
    vinculos: [vinculoPlanta],
  });
  const respuesta = await consultarProduccionCultivo(supabase, { cierreId: CIERRE });
  assert.equal(respuesta.datos.produccion_gramos, null);
  assert.equal(respuesta.datos.produccion_cargada, false);
  assert.match((respuesta.limitaciones || []).join(" "), /no está cargada|sin producción final cargada/i);
});

test("un cultivo en curso no tiene producción final", async () => {
  const supabase = supabaseProduccion({
    unidades: [unidadCarpa],
    plantas: [{ ...plantaFinalizada, id: PLANTA_ACTIVA, estado: "activa", etapa: "enflora" }],
    cierres: [],
    vinculos: [],
  });
  const respuesta = await consultarProduccionCultivo(supabase, { plantaId: PLANTA_ACTIVA });
  assert.equal(respuesta.datos.cultivo_terminado, false);
  assert.equal(respuesta.datos.produccion_gramos, null);
  assert.match((respuesta.limitaciones || []).join(" "), /en curso/i);
});

test("si la unidad ya tiene otra generación, igual lee la producción del cierre anterior", async () => {
  const supabase = supabaseProduccion({
    unidades: [unidadCarpa],
    plantas: [
      plantaFinalizada,
      {
        ...plantaFinalizada,
        id: PLANTA_ACTIVA,
        nombre: "Planta nueva",
        estado: "activa",
        etapa: "vegetativo",
        fecha_inicio: "2026-08-01",
      },
    ],
    cierres: [cierreConProduccion],
    vinculos: [vinculoPlanta],
  });
  const respuesta = await consultarProduccionCultivo(supabase, { unidadId: UNIDAD });
  assert.equal(respuesta.datos.produccion_gramos, 120.5);
  assert.match((respuesta.limitaciones || []).join(" "), /cultivo en curso/i);
});

test("no lee cierres de otro usuario", async () => {
  const supabase = supabaseProduccion({
    unidades: [unidadCarpa],
    plantas: [plantaFinalizada],
    cierres: [{ ...cierreConProduccion, usuario_id: "otro" }],
    vinculos: [vinculoPlanta],
  });
  const respuesta = await consultarProduccionCultivo(supabase, { cierreId: CIERRE });
  assert.match(respuesta.error || "", /no se encontró/i);
});

test("sin sesión no entrega producción", async () => {
  const supabase = supabaseProduccion({ usuarioId: null });
  const respuesta = await consultarProduccionCultivo(supabase, {});
  assert.match(respuesta.error || "", /sesión/i);
});

test("la herramienta de Flora valida ids y queda en la lista", async () => {
  const supabase = { auth: sesion() };
  const invalida = await ejecutarHerramientaFlora(supabase, "consultar_produccion_cultivo", {
    cierre_id: "no-uuid",
  });
  assert.match(invalida.error || "", /identificador/i);
  assert.ok(NOMBRES_HERRAMIENTAS_FLORA.includes("consultar_produccion_cultivo"));
  assert.match(INSTRUCCION_SISTEMA_FLORA_BASE, /consultar_produccion_cultivo/);
});

test("lista varios cultivos y distingue el que no tiene producción", async () => {
  const supabase = supabaseProduccion({
    unidades: [
      unidadCarpa,
      { ...unidadCarpa, id: UNIDAD_B, nombre: "Carpa 2", numero: 2 },
    ],
    plantas: [
      plantaFinalizada,
      { ...plantaFinalizada, id: PLANTA_ACTIVA, unidad_cultivo_id: UNIDAD_B, nombre: "Planta B" },
    ],
    cierres: [
      cierreConProduccion,
      {
        ...cierreConProduccion,
        id: CIERRE_SIN,
        unidad_cultivo_id: UNIDAD_B,
        nombre_unidad: "Carpa 2",
        produccion_gramos: null,
      },
    ],
    vinculos: [
      vinculoPlanta,
      { ...vinculoPlanta, cierre_id: CIERRE_SIN, planta_id: PLANTA_ACTIVA, nombre_planta: "Planta B" },
    ],
  });
  const respuesta = await consultarProduccionCultivo(supabase, {});
  assert.equal(respuesta.datos.cultivos.length, 2);
  assert.equal(respuesta.datos.produccion_gramos, null);
  assert.equal(respuesta.datos.cultivos.find((item) => item.cierre_id === CIERRE).produccion_gramos, 120.5);
  assert.equal(respuesta.datos.cultivos.find((item) => item.cierre_id === CIERRE_SIN).produccion_cargada, false);
});
