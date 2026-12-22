import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  enlaceCampanaDesdeAnuncios,
  motivosActivacionCampana,
  nombreSugeridoCampana,
  textoContadorAnuncios,
  ubicacionFichaCampana,
} from "../lib/publicidad/asistente-campana.js";
import { copiarBannerComercioACampana } from "../lib/admin/publicidad-operaciones.js";
import { clasificarImagenPublicidad } from "../lib/publicidad/reglas.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const CAMPANA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const COMERCIO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTRO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ARCHIVO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ORIGEN = "https://proyecto-falso.supabase.test";

function leer(nombre) {
  return fs.readFileSync(path.join(RAIZ, nombre), "utf8");
}

function jpeg(tamaño) {
  const bytes = new Uint8Array(tamaño);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  return bytes;
}

function memoria() {
  const archivos = new Map();
  return {
    origen: ORIGEN,
    archivos,
    async subir(ruta, bytes) {
      archivos.set(ruta, bytes);
      return { ok: true };
    },
    async firmar(ruta) {
      if (!archivos.has(ruta)) return { ok: false };
      return { ok: true, url: `${ORIGEN}/storage/v1/object/sign/enflora-publicidad/${ruta}?token=temporal` };
    },
    async info(ruta) {
      if (!archivos.has(ruta)) return { ok: false };
      return { ok: true, bytes: archivos.get(ruta).length };
    },
    async descargar(ruta) {
      if (!archivos.has(ruta)) return { ok: false };
      return { ok: true, bytes: archivos.get(ruta), tipo: "image/jpeg" };
    },
    async borrar(rutas) {
      for (const ruta of rutas) archivos.delete(ruta);
      return { ok: true };
    },
  };
}

test("sugiere un nombre editable y cuenta los anuncios", () => {
  assert.equal(nombreSugeridoCampana("Ramón Growshop", new Date("2026-12-20T15:00:00.000Z")), "Ramón Growshop — Diciembre 2026");
  assert.equal(textoContadorAnuncios(2), "2 de 3 anuncios");
  assert.equal(ubicacionFichaCampana({ tipo: "comercial", piezas: [{ ubicacion: "menu_mas" }] }), "listado_cultivos");
  assert.equal(ubicacionFichaCampana({ tipo: "interna", formato: "modal", piezas: [] }), "inicio");
  assert.equal(enlaceCampanaDesdeAnuncios({
    tipo: "comercial",
    enlace: "",
    piezas: [{ enlace: "https://marca.example/vivero" }],
    comercio: { sitio_web: "https://marca.example" },
  }), "https://marca.example/vivero");
});

test("explica cada requisito faltante para activar", () => {
  const motivos = motivosActivacionCampana({
    tipo: "comercial",
    comercioId: COMERCIO,
    aprobado: true,
    activo: false,
    revision: "aprobado",
    plan: "presencia",
    enlace: "",
    pieza: "",
    piezasPreparadas: true,
    piezasActivas: 0,
    fin: "2026-12-01",
    hoy: "2026-12-20",
  });
  assert.equal(motivos.includes("La fecha de finalización ya pasó."), true);
  assert.equal(motivos.includes("El comercio está inactivo."), true);
  assert.equal(motivos.includes("El comercio necesita el plan Visibilidad o Inteligente."), true);
  assert.equal(motivos.includes("Falta un destino https para el clic."), true);
  assert.equal(motivos.includes("Hace falta al menos un anuncio activo con imagen."), true);
});

test("copia el banner del comercio a la campaña sin tocar el original ni aceptar otro comercio", async () => {
  const almacen = memoria();
  const rutaComercio = `comercios/${COMERCIO}/banner/${ARCHIVO}.jpg`;
  almacen.archivos.set(rutaComercio, jpeg(64));
  const banner = `${ORIGEN}/storage/v1/object/enflora-publicidad/${rutaComercio}`;
  const copia = await copiarBannerComercioACampana({
    campanaId: CAMPANA,
    comercioId: COMERCIO,
    formato: "banner",
    cantidad: 0,
    origen: ORIGEN,
    almacen,
    leerCampana: async () => ({ ok: true, ficha: { id: CAMPANA, comercio_id: COMERCIO } }),
    leerComercio: async () => ({
      ok: true,
      ficha: {
        id: COMERCIO,
        banner_url: banner,
        banner_enlace: "https://marca.example/vivero",
        sitio_web: "https://marca.example",
      },
    }),
  });
  assert.equal(copia.ok, true);
  assert.equal(copia.imagenUrl.includes("token="), false);
  assert.equal(clasificarImagenPublicidad(copia.imagenUrl, CAMPANA)?.tipo, "gestionada");
  assert.equal(almacen.archivos.has(rutaComercio), true);
  assert.equal(almacen.archivos.has(copia.ruta), true);
  assert.equal(copia.enlace, "https://marca.example/vivero");

  const ajeno = await copiarBannerComercioACampana({
    campanaId: CAMPANA,
    comercioId: OTRO,
    formato: "banner",
    cantidad: 0,
    origen: ORIGEN,
    almacen,
    leerCampana: async () => ({ ok: true, ficha: { id: CAMPANA, comercio_id: COMERCIO } }),
    leerComercio: async () => ({ ok: true, ficha: { id: OTRO, banner_url: banner } }),
  });
  assert.equal(ajeno.ok, false);
  assert.match(ajeno.error, /no pertenece/);
  assert.equal(almacen.archivos.has(rutaComercio), true);

  const sinDescarga = memoria();
  sinDescarga.archivos.set(rutaComercio, jpeg(64));
  delete sinDescarga.descargar;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.equal(String(url).includes("token=temporal"), true);
    return {
      ok: true,
      headers: { get: () => "image/jpeg" },
      arrayBuffer: async () => jpeg(64).buffer,
    };
  };
  try {
    const porFirma = await copiarBannerComercioACampana({
      campanaId: CAMPANA,
      comercioId: COMERCIO,
      formato: "banner",
      cantidad: 3,
      origen: ORIGEN,
      almacen: sinDescarga,
      leerCampana: async () => ({ ok: true, ficha: { id: CAMPANA, comercio_id: COMERCIO } }),
      leerComercio: async () => ({
        ok: true,
        ficha: { id: COMERCIO, banner_url: banner, banner_enlace: "https://marca.example/vivero" },
      }),
    });
    assert.equal(porFirma.ok, true);
    assert.equal(sinDescarga.archivos.has(rutaComercio), true);
    assert.equal(clasificarImagenPublicidad(porFirma.imagenUrl, CAMPANA)?.tipo, "gestionada");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("el asistente oculta los campos técnicos y el comercio aprobado ofrece crear campaña", () => {
  const asistente = leer("componentes/admin/asistente-campana.js");
  const comercio = leer("app/admin/partners/comercios/[id]/page.js");
  const listado = leer("componentes/admin/partners-marco.js");
  assert.match(asistente, /¿Dónde querés mostrar tu publicidad\?/);
  assert.match(asistente, /Configuración avanzada/);
  assert.match(asistente, /Usar banner del comercio/);
  assert.match(asistente, /2 de 3 anuncios|textoContadorAnuncios/);
  assert.equal(asistente.includes("Formato de la ficha heredada"), false);
  assert.equal(asistente.includes("Ubicación de la ficha heredada"), false);
  assert.equal(asistente.includes("Imagen heredada"), false);
  assert.equal(asistente.includes("Espera extra"), false);
  assert.equal(asistente.includes("Pieza URL"), false);
  assert.equal(asistente.includes("Destino al hacer clic"), false);
  assert.match(comercio, /Crear campaña/);
  assert.match(listado, /Miniatura/);
  assert.match(listado, /Ubicaciones/);
  assert.match(listado, /Acciones/);
  assert.equal(leer("app/api/admin/partners/piezas/desde-comercio/route.js").includes("obtenerAdmin"), true);
});
