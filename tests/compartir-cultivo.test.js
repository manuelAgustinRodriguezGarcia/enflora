import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  armarContenidoCompartido,
  configuracionCompletaCompartir,
  contenidoPublico,
  enlaceVigente,
  filtrarFotosGeneracion,
  fotoPerteneceAGeneracion,
  leerConfiguracion,
  payloadPublicoSeguro,
  plantasDeGeneracionActual,
  tokenCompartirValido,
} from "../lib/compartir-cultivo.js";
import {
  cifrarTokenCompartir,
  descifrarTokenCompartir,
  generarTokenCompartir,
  hashTokenCompartir,
} from "../lib/compartir-cultivo-cripto.js";
import { sanitizarImagenCompartida } from "../lib/compartir-cultivo-imagen.js";
import { fotosAutorizadas } from "../lib/compartir-cultivo-servicio.js";
import { esRutaApp } from "../lib/navegacion.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const PLANTA_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const PLANTA_B = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const UNIDAD = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const FOTO_A = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const FOTO_B = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const FOTO_C = "cccccccc-cccc-4ccc-8ccc-ccccccccccc3";

function leer(rel) {
  return fs.readFileSync(path.join(RAIZ, rel), "utf8");
}

test("el token generado es impredecible, válido y solo se guarda hasheado", () => {
  const a = generarTokenCompartir();
  const b = generarTokenCompartir();
  assert.equal(tokenCompartirValido(a), true);
  assert.equal(tokenCompartirValido(b), true);
  assert.notEqual(a, b);
  assert.equal(hashTokenCompartir(a).length, 64);
  assert.notEqual(hashTokenCompartir(a), hashTokenCompartir(b));
  assert.equal(tokenCompartirValido("corto"), false);
  assert.equal(tokenCompartirValido("a".repeat(43)), true);
});

test("el token se puede recuperar cifrado y no en texto plano", () => {
  const env = { ENFLORA_COMPARTIR_CLAVE: "clave-propia-compartir" };
  const token = generarTokenCompartir();
  const cifrado = cifrarTokenCompartir(token, env);
  assert.equal(cifrado.includes(token), false);
  assert.equal(descifrarTokenCompartir(cifrado, env), token);
  assert.equal(descifrarTokenCompartir(cifrado, { ENFLORA_COMPARTIR_CLAVE: "otra" }), "");
  assert.equal(cifrarTokenCompartir(token, { SUPABASE_SERVICE_ROLE_KEY: "solo-servicio" }), "");
});

test("un enlace cifrado con la service role sigue pudiendo abrirse", () => {
  const token = generarTokenCompartir();
  const legado = cifrarTokenCompartir(token, { ENFLORA_COMPARTIR_CLAVE: "clave-legado-servicio" });
  assert.equal(
    descifrarTokenCompartir(legado, {
      ENFLORA_COMPARTIR_CLAVE: "clave-nueva",
      SUPABASE_SERVICE_ROLE_KEY: "clave-legado-servicio",
    }),
    token
  );
});

test("la selección individual de fotos no autoriza identificadores ajenos", () => {
  const disponibles = [{ id: FOTO_A }, { id: FOTO_B }];
  assert.deepEqual(fotosAutorizadas([FOTO_A, FOTO_C, "no-es-uuid"], disponibles), [FOTO_A]);
  assert.deepEqual(fotosAutorizadas([FOTO_B, FOTO_B], disponibles), [FOTO_B]);
});

test("no se mezclan generaciones al filtrar fotografías", () => {
  const fotos = [
    {
      id: FOTO_A,
      registro_id: "r1",
      fecha_evento: "2026-02-01T15:00:00.000Z",
      aplica_a: "plantas",
      alcance: "plantas",
      unidad_cultivo_id: UNIDAD,
      registro_plantas: [{ planta_id: PLANTA_A }],
    },
    {
      id: FOTO_B,
      registro_id: "r2",
      fecha_evento: "2025-03-01T15:00:00.000Z",
      aplica_a: "plantas",
      alcance: "plantas",
      unidad_cultivo_id: UNIDAD,
      registro_plantas: [{ planta_id: PLANTA_B }],
    },
  ];
  const actuales = filtrarFotosGeneracion(fotos, {
    plantaIds: [PLANTA_A],
    unidadId: UNIDAD,
    fechaInicio: "2026-01-10",
    fechaFin: "",
  });
  assert.deepEqual(
    actuales.map((foto) => foto.id),
    [FOTO_A]
  );
});

test("una foto de otra generación, unidad o sin plantas no se puede compartir", () => {
  const contexto = {
    plantas: [{ id: PLANTA_A, planta_id: PLANTA_A, nombre: "Planta 1", numero: 1 }],
    unidadId: UNIDAD,
    fechaInicio: "2026-01-10",
    fechaFin: "",
  };
  const propia = {
    id: FOTO_A,
    fecha_evento: "2026-02-01T15:00:00.000Z",
    aplica_a: "plantas",
    alcance: "plantas",
    unidad_cultivo_id: UNIDAD,
    registro_plantas: [{ planta_id: PLANTA_A }],
  };
  assert.equal(fotoPerteneceAGeneracion(propia, contexto), true);
  assert.equal(
    fotoPerteneceAGeneracion({ ...propia, registro_plantas: [{ planta_id: PLANTA_B }] }, contexto),
    false
  );
  assert.equal(fotoPerteneceAGeneracion({ ...propia, registro_plantas: [] }, contexto), false);
  assert.equal(fotoPerteneceAGeneracion({ ...propia, aplica_a: "ambiente" }, contexto), false);
  assert.equal(
    fotoPerteneceAGeneracion(
      {
        ...propia,
        registro_plantas: [
          { planta_id: PLANTA_A },
          { planta_id: null, nombre_planta: "Planta vieja", numero_planta: 9 },
        ],
      },
      contexto
    ),
    false
  );
});

test("el contenido público oculta categorías deshabilitadas e información privada", () => {
  const contenido = armarContenidoCompartido({
    nombre: "Carpa 1",
    plantas: [
      { id: PLANTA_A, genetica: "Norte", etapa: "vegetativo", fecha_inicio: "2026-01-10" },
      { id: PLANTA_B, genetica: "Sur", etapa: "vegetativo", fecha_inicio: "2026-01-12" },
    ],
    registros: [
      {
        id: "r1",
        fecha_evento: "2026-02-01T15:00:00.000Z",
        aplica_a: "plantas",
        alcance: "plantas",
        unidad_cultivo_id: UNIDAD,
        registro_plantas: [{ planta_id: PLANTA_A }],
        registro_acciones: [{ clave_nativa: "riego" }],
      },
    ],
    fechaInicio: "2026-01-10",
    unidadId: UNIDAD,
    terminado: false,
  });

  const publico = contenidoPublico(
    {
      nombre_personalizado: "Mi seguimiento",
      mostrar_nombre: true,
      mostrar_fotos: true,
      mostrar_dias: true,
      mostrar_etapa: false,
      mostrar_plantas: true,
      mostrar_geneticas: false,
      mostrar_riegos: true,
      mostrar_fertilizaciones: false,
      mostrar_podas: false,
      mostrar_produccion: true,
      contenido: { ...contenido, observaciones: "nota privada", usuario_id: "secreto" },
    },
    [{ id: FOTO_A, fecha_evento: "2026-02-01T15:00:00.000Z", ruta: "no-debe-salir" }]
  );

  assert.equal(publico.nombre, "Mi seguimiento");
  assert.equal(publico.etapa, "");
  assert.equal(publico.geneticas, "");
  assert.equal(publico.riegos, 1);
  assert.equal(publico.fertilizaciones, null);
  assert.equal(publico.produccionGramos, null);
  assert.equal(publico.fotos[0].id, FOTO_A);
  assert.equal(publico.fotos[0].ruta, undefined);
  assert.equal(payloadPublicoSeguro(publico), true);
  assert.equal(JSON.stringify(publico).includes("nota privada"), false);
  assert.equal(JSON.stringify(publico).includes("secreto"), false);
});

test("un cultivo terminado puede incluir producción y uno activo no", () => {
  const terminado = contenidoPublico({
    mostrar_produccion: true,
    mostrar_nombre: false,
    mostrar_fotos: false,
    mostrar_dias: false,
    mostrar_etapa: false,
    mostrar_plantas: false,
    mostrar_geneticas: false,
    contenido: { terminado: true, produccionGramos: 120 },
  });
  const activo = contenidoPublico({
    mostrar_produccion: true,
    contenido: { terminado: false, produccionGramos: 120 },
  });
  assert.equal(terminado.produccionGramos, 120);
  assert.equal(activo.produccionGramos, null);
});

test("la generación actual no incluye plantas de un ciclo anterior", () => {
  const actuales = plantasDeGeneracionActual([
    { id: PLANTA_A, estado: "activa", fecha_inicio: "2026-01-10" },
    { id: PLANTA_B, estado: "finalizada", fecha_inicio: "2025-01-01" },
  ]);
  assert.deepEqual(
    actuales.map((planta) => planta.id),
    [PLANTA_A]
  );
});

test("un enlace vencido o revocado deja de estar vigente", () => {
  assert.equal(
    enlaceVigente({ id: "1", fecha_vencimiento: "2099-01-01T00:00:00.000Z", revocado_en: null }),
    true
  );
  assert.equal(
    enlaceVigente({ id: "1", fecha_vencimiento: "2020-01-01T00:00:00.000Z", revocado_en: null }),
    false
  );
  assert.equal(
    enlaceVigente({
      id: "1",
      fecha_vencimiento: "2099-01-01T00:00:00.000Z",
      revocado_en: "2026-01-01T00:00:00.000Z",
    }),
    false
  );
  assert.equal(enlaceVigente({ id: "1", fecha_vencimiento: null, revocado_en: null }), true);
  assert.equal(
    enlaceVigente({ id: "1", fecha_vencimiento: null, revocado_en: "2026-01-01T00:00:00.000Z" }),
    false
  );
});

test("la configuración predeterminada prioriza privacidad en conteos y producción", () => {
  const config = leerConfiguracion({});
  assert.equal(config.mostrarNombre, true);
  assert.equal(config.mostrarRiegos, false);
  assert.equal(config.mostrarProduccion, false);
});

test("los enlaces nuevos incluyen el contenido completo de la generación", () => {
  const activo = configuracionCompletaCompartir(false);
  const terminado = configuracionCompletaCompartir(true);
  assert.equal(activo.mostrarNombre, true);
  assert.equal(activo.mostrarFotos, true);
  assert.equal(activo.mostrarRiegos, true);
  assert.equal(activo.mostrarFertilizaciones, true);
  assert.equal(activo.mostrarPodas, true);
  assert.equal(activo.mostrarProduccion, false);
  assert.equal(terminado.mostrarProduccion, true);
});

test("la sanitización de JPEG elimina el segmento EXIF", () => {
  const jpeg = Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9,
  ]);
  const limpia = sanitizarImagenCompartida(jpeg);
  assert.equal(limpia.tipo, "image/jpeg");
  assert.equal(Buffer.from(limpia.bytes).includes(Buffer.from("Exif")), false);
});

test("la vista pública no usa el shell de la aplicación", () => {
  assert.equal(esRutaApp("/compartir/abc"), false);
  const vista = leer("componentes/compartir/vista-publica-compartir.js");
  assert.equal(vista.includes("BottomNav"), false);
  assert.equal(vista.includes("Ver registro"), false);
  assert.equal(vista.includes("Flora"), false);
  assert.match(vista, /Conocé ENFLORA/);
  assert.match(vista, /Este contenido ya no está disponible/);
});

test("privacidad: bucket privado, noindex, sitemap, service worker y SQL", () => {
  const sql = leer("supabase/compartir-cultivo.sql");
  const robots = leer("app/robots.js");
  const sitemap = leer("app/sitemap.js");
  const sw = leer("public/sw.js");
  const proxy = leer("proxy.js");
  const pagina = leer("app/compartir/[token]/page.js");
  const api = leer("app/api/compartir/[token]/foto/[fotoId]/route.js");
  const layout = leer("app/compartir/layout.js");

  const sqlEstable = leer("supabase/estabilizacion-compartir-comparacion.sql");
  const sqlPermanente = leer("supabase/compartir-enlaces-permanentes.sql");
  const cripto = leer("lib/compartir-cultivo-cripto.js");
  const acciones = leer("app/cultivos/compartir-acciones.js");
  assert.match(sql, /token_hash/);
  assert.match(sql, /token_cifrado/);
  assert.match(sqlEstable, /foto_pertenece_a_generacion/);
  assert.match(sqlPermanente, /fecha_vencimiento drop not null/);
  assert.match(sqlPermanente, /asegurar_enlace_compartir_cultivo/);
  assert.match(sqlPermanente, /p_vigencia_horas is null/);
  assert.equal(sqlPermanente.includes("2099"), false);
  assert.equal(sqlPermanente.includes("storage.objects"), false);
  assert.match(sqlEstable, /America\/Argentina\/Buenos_Aires/);
  assert.equal(sqlEstable.includes("storage.objects"), false);
  assert.equal(sqlEstable.includes("create policy"), false);
  assert.equal(/enflora-fotos[\s\S]{0,80}public\s*=\s*true/.test(sqlEstable), false);
  assert.equal(cripto.includes("secretoCifradoNuevo"), true);
  assert.match(cripto, /ENFLORA_COMPARTIR_CLAVE/);
  assert.equal(acciones.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.equal(sql.includes("token text"), false);
  assert.equal(/enflora-fotos[\s\S]{0,80}public\s*=\s*true/.test(sql), false);
  assert.equal(sql.includes("create policy"), true);
  assert.equal(sql.toLowerCase().includes("to anon"), false);
  assert.match(robots, /\/compartir/);
  assert.equal(sitemap.includes("/compartir"), false);
  assert.match(sw, /esContenidoCompartido/);
  assert.match(proxy, /\/compartir/);
  assert.match(pagina, /no_disponible/);
  assert.match(api, /leerFotoCompartida/);
  assert.match(layout, /index: false/);
  assert.match(layout, /no-referrer/);
});

test("la ficha de unidad y los cultivos terminados ofrecen compartir", () => {
  const unidad = leer("app/cultivos/[id]/unidades/[unidadId]/page.js");
  const espacio = leer("app/cultivos/[id]/page.js");
  const comparar = leer("componentes/comparacion/pantalla-comparar.js");
  const modal = leer("componentes/compartir/modal-compartir-cultivo.js");
  const menu = leer("componentes/compartir/menu-opciones-compartir.js");
  const acciones = leer("app/cultivos/compartir-acciones.js");
  assert.match(unidad, /BotonCompartirCultivo/);
  assert.equal(unidad.includes("Cultivos anteriores de esta unidad"), false);
  assert.match(espacio, /Cultivos activos/);
  assert.match(espacio, /Cultivos finalizados/);
  assert.match(espacio, /CrearNuevoCultivo/);
  assert.equal(unidad.includes("CrearNuevoCultivo"), false);
  assert.equal(unidad.includes("Compartir este cultivo"), false);
  assert.equal(comparar.includes("BotonCompartirCultivo"), false);
  assert.equal(comparar.includes("Compartir un cultivo terminado"), false);
  assert.match(modal, /Compartir cultivo/);
  assert.match(modal, /Copiar enlace/);
  assert.match(modal, /¡Enlace copiado!/);
  assert.match(modal, /obtenerEnlaceCompartir/);
  assert.match(modal, /compartir-modal__esqueleto--campo/);
  assert.match(modal, /compartir-modal__esqueleto--boton/);
  assert.equal(modal.includes("Preparando enlace…"), true);
  assert.equal(modal.includes('className="compartir-modal__carga"'), false);
  assert.equal(modal.includes("Seleccionar todas"), false);
  assert.equal(modal.includes("WhatsApp"), false);
  assert.equal(modal.includes("Qué generación compartir"), false);
  assert.equal(modal.includes("Generar enlace"), false);
  assert.equal(modal.includes("Vigencia del enlace"), false);
  assert.match(menu, /Revocar acceso/);
  assert.match(menu, /Generar otro enlace/);
  assert.match(acciones, /asegurar_enlace_compartir_cultivo/);
  assert.match(acciones, /configuracionCompletaCompartir|parametrosEnlaceAutomatico/);
  assert.equal(comparar.includes("cierreId={cultivo.id}"), false);
});

test("eliminar una planta asegura el cierre de la unidad antes y después", () => {
  const acciones = leer("app/cultivos/[id]/acciones.js");
  const bloque = acciones.slice(acciones.indexOf("export async function eliminarPlanta"));
  assert.match(bloque, /await asegurarCierresUnidad\(unidadId\);[\s\S]*from\("plantas"\)[\s\S]*delete\(\)/);
  assert.match(bloque, /delete\(\)[\s\S]*await asegurarCierresUnidad\(unidadId\)/);
});
