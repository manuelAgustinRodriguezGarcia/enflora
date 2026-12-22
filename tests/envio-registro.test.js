import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { planificarCreacionRegistros } from "../lib/registro-formulario.js";
import {
  MENSAJE_FOTOS_YA_GUARDADAS,
  asignarFotosEnviadas,
  ejecutarEnvioRegistros,
  resolverErrorFotosYaGuardadas,
  unirDuenosDeFotos,
} from "../lib/envio-registro.js";

const UNIDAD = "22222222-2222-4222-8222-222222222222";
const ESPACIO = "55555555-5555-4555-8555-555555555555";
const PLANTA = "66666666-6666-4666-8666-666666666666";
const REG_PLANTAS = "33333333-3333-4333-8333-333333333333";
const REG_AMBIENTE = "44444444-4444-4444-8444-444444444444";
const FOTO = {
  id: "11111111-1111-4111-8111-111111111111",
  ruta: "usuario/registros/11111111-1111-4111-8111-111111111111.webp",
  ruta_miniatura: "usuario/registros/11111111-1111-4111-8111-111111111111_m.webp",
};
const ACCIONES = [{ origen: "nativa", clave_nativa: "riego", nombre: "Riego" }];
const MEZCLA = { aplicar: true, receta_id: "77777777-7777-4777-8777-777777777777" };
const NOTA = "hojas nuevas";

const ambiente = {
  prioritarias: [
    { origen: "nativa", clave: "temperatura", etiqueta: "Temperatura", tipo_valor: "numero" },
  ],
  secundarias: [],
};
const plantas = {
  prioritarias: [{ origen: "nativa", clave: "ph", etiqueta: "pH", tipo_valor: "numero" }],
  secundarias: [],
};

function plan(parcial) {
  return planificarCreacionRegistros({
    valoresParametros: {},
    catalogoAmbiente: ambiente,
    catalogoPlantas: plantas,
    cantidadAcciones: 0,
    observacion: "",
    hayFotos: false,
    plantasSeleccionadas: 1,
    ...parcial,
  });
}

function payloadsDePlan(armado, extra = {}) {
  return armado.tipos.map((tipo) => ({
    tipo,
    datos: {
      aplica_a: tipo,
      unidad_cultivo_id: UNIDAD,
      espacio_id: ESPACIO,
      acciones: tipo === "plantas" ? extra.acciones || [] : [],
      parametros: tipo === "ambiente" ? armado.parametrosAmbiente : armado.parametrosPlantas,
      observacion: tipo === "plantas" ? armado.observacionLimpia : null,
      mezcla: tipo === "plantas" ? extra.mezcla ?? null : null,
      fotos_quitar: extra.fotos_quitar || [],
      plantas:
        tipo === "plantas" ? [{ id: PLANTA, nombre: "Norte" }] : [],
    },
  }));
}

function fila(registroId, aplicaA, id = FOTO.id) {
  return {
    id,
    registro_id: registroId,
    aplica_a: aplicaA,
    unidad_cultivo_id: UNIDAD,
  };
}

function porMensaje(contexto) {
  return resolverErrorFotosYaGuardadas(MENSAJE_FOTOS_YA_GUARDADAS, {
    unidadCultivoId: UNIDAD,
    ...contexto,
  });
}

describe("envío de registros", () => {
  it("registro exclusivo de plantas con fotos conserva acciones, nota, parámetros y mezcla", async () => {
    const armado = plan({
      valoresParametros: { "nativa:ph": "6.2" },
      cantidadAcciones: 1,
      observacion: NOTA,
      hayFotos: true,
    });
    const recibidos = [];
    const corrida = await ejecutarEnvioRegistros({
      payloads: payloadsDePlan(armado, { acciones: ACCIONES, mezcla: MEZCLA }),
      fotosSubidas: [FOTO],
      guardar: async (datos) => {
        recibidos.push(datos);
        return { ok: true, registro: { id: REG_PLANTAS } };
      },
    });

    assert.equal(armado.tipos.length, 1);
    assert.equal(recibidos.length, 1);
    assert.equal(recibidos[0].aplica_a, "plantas");
    assert.deepEqual(recibidos[0].fotos, [FOTO]);
    assert.deepEqual(recibidos[0].acciones, ACCIONES);
    assert.equal(recibidos[0].observacion, NOTA);
    assert.equal(recibidos[0].parametros.length, 1);
    assert.deepEqual(recibidos[0].mezcla, MEZCLA);
    assert.equal(corrida.limpiar, true);
    assert.deepEqual(corrida.marcas, { ambiente: false, plantas: false });
  });

  it("registro exclusivo de ambiente no recibe fotos ni contenido de plantas", async () => {
    const armado = plan({
      valoresParametros: { "nativa:temperatura": "24" },
      plantasSeleccionadas: 0,
    });
    const recibidos = [];
    const corrida = await ejecutarEnvioRegistros({
      payloads: payloadsDePlan(armado),
      fotosSubidas: [FOTO],
      guardar: async (datos) => {
        recibidos.push(datos);
        return { ok: true, registro: { id: REG_AMBIENTE } };
      },
    });

    assert.deepEqual(armado.tipos, ["ambiente"]);
    assert.equal(recibidos.length, 1);
    assert.equal(recibidos[0].aplica_a, "ambiente");
    assert.equal("fotos" in recibidos[0], false);
    assert.deepEqual(recibidos[0].acciones, []);
    assert.equal(recibidos[0].observacion, null);
    assert.equal(recibidos[0].mezcla, null);
    assert.equal(recibidos[0].parametros[0].clave_nativa, "temperatura");
    assert.equal(corrida.error, "");
  });

  it("registro combinado sin fotos manda dos payloads y no repite identificadores", async () => {
    const armado = plan({
      valoresParametros: { "nativa:temperatura": "22", "nativa:ph": "6" },
      cantidadAcciones: 1,
      observacion: NOTA,
    });
    const recibidos = [];
    await ejecutarEnvioRegistros({
      payloads: payloadsDePlan(armado, { acciones: ACCIONES, mezcla: MEZCLA }),
      fotosSubidas: null,
      guardar: async (datos) => {
        recibidos.push(datos);
        return { ok: true, registro: { id: datos.aplica_a === "ambiente" ? REG_AMBIENTE : REG_PLANTAS } };
      },
    });

    assert.deepEqual(recibidos.map((item) => item.aplica_a), ["ambiente", "plantas"]);
    assert.equal("fotos" in recibidos[0], false);
    assert.equal("fotos" in recibidos[1], false);
    assert.deepEqual(recibidos[0].acciones, []);
    assert.equal(recibidos[0].observacion, null);
    assert.deepEqual(recibidos[1].acciones, ACCIONES);
    assert.equal(recibidos[1].observacion, NOTA);
    assert.deepEqual(recibidos[1].mezcla, MEZCLA);
    assert.equal(recibidos[0].parametros[0].clave_nativa, "temperatura");
    assert.equal(recibidos[1].parametros[0].clave_nativa, "ph");
  });

  it("registro combinado con fotos las adjunta solo a plantas", async () => {
    const armado = plan({
      valoresParametros: { "nativa:temperatura": "22", "nativa:ph": "6" },
      hayFotos: true,
      observacion: NOTA,
    });
    const recibidos = [];
    await ejecutarEnvioRegistros({
      payloads: payloadsDePlan(armado, { acciones: ACCIONES, mezcla: MEZCLA }),
      fotosSubidas: [FOTO],
      guardar: async (datos) => {
        recibidos.push(datos);
        return { ok: true, registro: { id: datos.aplica_a } };
      },
    });

    assert.equal("fotos" in recibidos[0], false);
    assert.deepEqual(recibidos[1].fotos.map((foto) => foto.id), [FOTO.id]);
    const ids = recibidos.flatMap((item) => (item.fotos || []).map((foto) => foto.id));
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(recibidos[1].observacion, NOTA);
    assert.deepEqual(recibidos[1].mezcla, MEZCLA);
  });

  it("si el ambiente se guarda y las plantas fallan, no marca plantas y pide reintento parcial", async () => {
    const armado = plan({
      valoresParametros: { "nativa:temperatura": "22", "nativa:ph": "6" },
      hayFotos: true,
    });
    const corrida = await ejecutarEnvioRegistros({
      payloads: payloadsDePlan(armado),
      fotosSubidas: [FOTO],
      guardar: async (datos) => {
        if (datos.aplica_a === "ambiente") return { ok: true, registro: { id: REG_AMBIENTE } };
        return { error: "No se pudo crear el registro.", archivosLimpiados: true };
      },
    });

    assert.match(corrida.error, /Se guardó el registro de ambiente/);
    assert.match(corrida.error, /falló el de plantas/);
    assert.equal(corrida.marcas.ambiente, true);
    assert.equal(corrida.marcas.plantas, false);
    assert.equal(corrida.descartarFotosLocales, true);
    assert.equal("fotos" in corrida.enviados[0].datos, false);
    assert.deepEqual(corrida.enviados[1].datos.fotos, [FOTO]);
    assert.equal(corrida.limpiar, false);
  });

  it("el reintento parcial omite el ambiente ya guardado y vuelve a mandar las fotos a plantas", async () => {
    const primero = plan({
      valoresParametros: { "nativa:temperatura": "22", "nativa:ph": "6" },
      hayFotos: true,
    });
    const fallo = await ejecutarEnvioRegistros({
      payloads: payloadsDePlan(primero),
      fotosSubidas: [FOTO],
      guardar: async (datos) =>
        datos.aplica_a === "ambiente"
          ? { ok: true, registro: { id: REG_AMBIENTE } }
          : { error: "No se pudo crear el registro." },
    });

    const reintento = plan({
      valoresParametros: { "nativa:temperatura": "22", "nativa:ph": "6" },
      hayFotos: true,
      yaGuardadoAmbiente: fallo.marcas.ambiente,
      yaGuardadoPlantas: fallo.marcas.plantas,
    });
    const recibidos = [];
    const corrida = await ejecutarEnvioRegistros({
      payloads: payloadsDePlan(reintento, { acciones: ACCIONES, mezcla: MEZCLA }),
      fotosSubidas: [FOTO],
      creadoParcial: fallo.marcas,
      guardar: async (datos) => {
        recibidos.push(datos);
        return { ok: true, registro: { id: REG_PLANTAS } };
      },
    });

    assert.deepEqual(reintento.tipos, ["plantas"]);
    assert.equal(recibidos.length, 1);
    assert.equal(recibidos[0].aplica_a, "plantas");
    assert.deepEqual(recibidos[0].fotos, [FOTO]);
    assert.deepEqual(recibidos[0].acciones, ACCIONES);
    assert.deepEqual(recibidos[0].mezcla, MEZCLA);
    assert.equal(corrida.limpiar, true);
    assert.equal(corrida.marcas.plantas, false);
  });

  it("una colisión de identificadores no acredita el registro de plantas ni borra las fotos", async () => {
    const armado = plan({
      valoresParametros: { "nativa:temperatura": "22", "nativa:ph": "6" },
      hayFotos: true,
    });
    const corrida = await ejecutarEnvioRegistros({
      payloads: payloadsDePlan(armado),
      fotosSubidas: [FOTO],
      guardar: async (datos) => {
        if (datos.aplica_a === "ambiente") return { ok: true, registro: { id: REG_AMBIENTE } };
        return porMensaje({
          fotoIds: [FOTO.id],
          filas: [fila(REG_AMBIENTE, "ambiente")],
          aplicaA: "plantas",
        });
      },
    });

    assert.equal(corrida.enviados[1].resultado.yaGuardado, false);
    assert.equal(corrida.enviados[1].resultado.conservarArchivos, true);
    assert.equal(corrida.enviados[1].resultado.archivosLimpiados, undefined);
    assert.equal(corrida.enviados[1].resultado.reintentarConFotosNuevas, true);
    assert.equal(corrida.marcas.ambiente, true);
    assert.equal(corrida.marcas.plantas, false);
    assert.equal(corrida.descartarFotosLocales, true);
    assert.match(corrida.error, /otro registro/);
    assert.match(corrida.error, /Se guardó el registro de ambiente/);
  });

  it("yaGuardado legítimo acredita el registro que ya tiene esas fotos", async () => {
    const armado = plan({
      valoresParametros: { "nativa:ph": "6" },
      hayFotos: true,
      yaGuardadoAmbiente: true,
    });
    const corrida = await ejecutarEnvioRegistros({
      payloads: payloadsDePlan(armado),
      fotosSubidas: [FOTO],
      creadoParcial: { ambiente: true, plantas: false },
      guardar: async () =>
        porMensaje({
          fotoIds: [FOTO.id],
          filas: [fila(REG_PLANTAS, "plantas")],
          aplicaA: "plantas",
        }),
    });

    assert.equal(corrida.enviados[0].resultado.yaGuardado, true);
    assert.equal(corrida.enviados[0].resultado.registroId, REG_PLANTAS);
    assert.equal(corrida.enviados[0].resultado.conservarArchivos, true);
    assert.equal(corrida.enviados[0].resultado.archivosLimpiados, undefined);
    assert.equal(corrida.marcas.plantas, true);
    assert.equal(corrida.marcas.ambiente, true);
    assert.equal(corrida.descartarFotosLocales, false);
    assert.match(corrida.error, /ya se había guardado/);
    assert.doesNotMatch(corrida.error, /falló el de plantas/);
  });

  it("el mensaje de la RPC no acredita el registro si las fotos no se pueden atribuir", () => {
    const vacio = porMensaje({
      fotoIds: [FOTO.id],
      filas: [],
      aplicaA: "plantas",
    });
    const lecturaRota = porMensaje({
      fotoIds: [FOTO.id],
      filas: [],
      consultaFallida: true,
      aplicaA: "plantas",
    });
    const otroError = resolverErrorFotosYaGuardadas("No se pudo crear el registro.", {
      fotoIds: [FOTO.id],
      filas: [fila(REG_PLANTAS, "plantas")],
      aplicaA: "plantas",
      unidadCultivoId: UNIDAD,
    });

    assert.equal(vacio.yaGuardado, false);
    assert.equal(vacio.conservarArchivos, true);
    assert.equal(vacio.reintentarConFotosNuevas, undefined);
    assert.match(vacio.error, /No se pudo confirmar/);
    assert.equal(lecturaRota.yaGuardado, false);
    assert.equal(lecturaRota.conservarArchivos, true);
    assert.equal(otroError, null);
  });

  it("conserva las fotos ya asociadas y no las manda a otro registro", () => {
    const dueno = unirDuenosDeFotos(
      [{ id: FOTO.id, registro_id: REG_PLANTAS }],
      [{ id: REG_PLANTAS, aplica_a: "plantas", unidad_cultivo_id: UNIDAD }]
    );
    const respuesta = porMensaje({
      fotoIds: [FOTO.id],
      filas: dueno.filas,
      aplicaA: "plantas",
      registroId: REG_PLANTAS,
    });
    const asignados = asignarFotosEnviadas(
      [
        { tipo: "ambiente", datos: { aplica_a: "ambiente", fotos_quitar: [], unidad_cultivo_id: UNIDAD } },
        {
          tipo: "plantas",
          datos: {
            aplica_a: "plantas",
            fotos_quitar: [],
            fotos_restantes: 1,
            unidad_cultivo_id: UNIDAD,
          },
        },
      ],
      [FOTO]
    );

    assert.equal(dueno.error, false);
    assert.equal(respuesta.yaGuardado, true);
    assert.equal(respuesta.conservarArchivos, true);
    assert.equal(respuesta.archivosLimpiados, undefined);
    assert.equal("fotos" in asignados[0].datos, false);
    assert.equal(asignados[1].datos.fotos_restantes, 1);
    assert.deepEqual(asignados[1].datos.fotos_quitar, []);
    assert.deepEqual(asignados[1].datos.fotos, [FOTO]);
    assert.equal(
      unirDuenosDeFotos([{ id: FOTO.id, registro_id: REG_PLANTAS }], []).error,
      true
    );
  });

  it("la edición manda las fotos nuevas solo a la fila que se está editando", async () => {
    const datos = {
      id: REG_AMBIENTE,
      aplica_a: "ambiente",
      unidad_cultivo_id: UNIDAD,
      acciones: [],
      parametros: [{ origen: "nativa", clave_nativa: "humedad", nombre: "Humedad", tipo_valor: "numero", valor_numero: 55 }],
      observacion: "registro viejo",
      mezcla: null,
      fotos_quitar: ["99999999-9999-4999-8999-999999999999"],
      fotos_restantes: 1,
    };
    const recibidos = [];
    const corrida = await ejecutarEnvioRegistros({
      payloads: [{ tipo: "ambiente", datos }],
      fotosSubidas: [FOTO],
      editando: true,
      manejoLocal: false,
      guardar: async (entrada) => {
        recibidos.push(entrada);
        return { ok: true, registro: { id: REG_AMBIENTE } };
      },
    });

    assert.equal(recibidos.length, 1);
    assert.equal(recibidos[0].id, REG_AMBIENTE);
    assert.equal(recibidos[0].observacion, "registro viejo");
    assert.deepEqual(recibidos[0].fotos, [FOTO]);
    assert.deepEqual(recibidos[0].fotos_quitar, datos.fotos_quitar);
    assert.equal(recibidos[0].parametros[0].clave_nativa, "humedad");
    assert.equal(corrida.delegado, true);
    assert.equal(corrida.limpiar, false);
    assert.equal(corrida.marcas.ambiente, false);
  });

  it("editar no trata como propio un id que ya está en otro registro", () => {
    const respuesta = porMensaje({
      fotoIds: [FOTO.id],
      filas: [fila(REG_AMBIENTE, "ambiente")],
      aplicaA: "plantas",
      registroId: REG_PLANTAS,
    });
    assert.equal(respuesta.yaGuardado, false);
    assert.equal(respuesta.conservarArchivos, true);
    assert.equal(respuesta.reintentarConFotosNuevas, true);
    assert.equal(respuesta.archivosLimpiados, undefined);
  });

  it("el formulario y la acción usan esta decisión y no marcan yaGuardado a ciegas", () => {
    const formulario = fs.readFileSync("componentes/formulario-registro-cultivo.js", "utf8");
    const acciones = fs.readFileSync("app/registros/acciones.js", "utf8");
    assert.equal(formulario.includes("ejecutarEnvioRegistros"), true);
    assert.equal(formulario.includes("payloadRecibeFotosNuevas"), true);
    assert.equal(formulario.includes('item.datos?.aplica_a === "ambiente"'), false);
    assert.equal(acciones.includes("resolverErrorFotosYaGuardadas"), true);
    assert.equal(acciones.includes("yaGuardado: true"), false);
    assert.equal(acciones.includes("borrarArchivos"), true);
  });
});
