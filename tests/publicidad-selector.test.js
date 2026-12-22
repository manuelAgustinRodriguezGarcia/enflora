import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { campanaPuedeActivarse } from "../lib/admin/partners-reglas.js";
import {
  CLAVES_ANUNCIO,
  FRANJA_PUBLICIDAD_MS,
  audienciaDesdeHechos,
  audienciaIndeterminada,
  elegirAnuncio,
  indiceRotacion,
} from "../lib/publicidad/espacios.js";
import { superficieBannerSeccion, superficieIntersticialPermitida, superficiePermitePublicidad } from "../lib/promociones.js";
import { cuerpoSql, hallazgosSqlAdministrativo } from "./ayudas/sintaxis-sql-admin.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const HOY = "2026-12-18";
const AHORA = new Date("2026-12-18T15:00:00.000Z");
const ADMIN = "33333333-3333-4333-8333-333333333333";
const COMERCIO_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COMERCIO_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CAMPANA_A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CAMPANA_B = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CAMPANA_C = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const PIEZA_1 = "11111111-1111-4111-8111-111111111111";
const PIEZA_2 = "22222222-2222-4222-8222-222222222222";
const PIEZA_3 = "33333333-3333-4333-8333-333333333333";
const PIEZA_B = "44444444-4444-4444-8444-444444444444";
const ARCHIVO = "55555555-5555-4555-8555-555555555555";
const ARCHIVO_AJENO = "66666666-6666-4666-8666-666666666666";

const GRATUITO = audienciaDesdeHechos({ plusActivo: false, licenciaVigente: false });
const PLUS = audienciaDesdeHechos({ plusActivo: true, licenciaVigente: false });
const LICENCIA = audienciaDesdeHechos({ plusActivo: false, licenciaVigente: true });

function campana(extra = {}) {
  return {
    id: CAMPANA_A,
    comercioId: COMERCIO_A,
    nombre: "Vivero",
    tipo: "comercial",
    formato: "banner",
    ubicacion: "listado_cultivos",
    piezaUrl: "https://marca.example/heredada.webp",
    enlace: "https://marca.example/oferta",
    inicio: HOY,
    fin: "",
    estado: "activa",
    prioridad: 1,
    segmentos: ["gratuito", "plus", "licencia"],
    titulo: "Plantines",
    descripcion: "Una pieza",
    cta: "Ver",
    frecuenciaDias: 7,
    anunciarFuturos: false,
    esUpsellPlus: false,
    piezasPreparadas: false,
    comercioHabilitado: true,
    piezas: [],
    ...extra,
  };
}

function pieza(extra = {}) {
  return {
    id: PIEZA_1,
    posicion: 1,
    imagenUrl: "https://marca.example/a.webp",
    textoAlt: "Banner del vivero",
    ubicacion: "listado_cultivos",
    formato: "banner",
    enlace: "",
    activa: true,
    ...extra,
  };
}

function gestionada(campanaId, archivo = ARCHIVO) {
  return `https://proyecto.example/storage/v1/object/enflora-publicidad/${campanaId}/${archivo}.webp`;
}

function semilla(franja) {
  return franja * FRANJA_PUBLICIDAD_MS + 1;
}

function comercio(extra = {}) {
  return {
    id: COMERCIO_A,
    nombre: "Vivero",
    plan: "visibilidad",
    aprobado: true,
    activo: true,
    fecha_inicio: "2026-12-01",
    fecha_fin: "",
    banner_url: "https://marca.example/tienda.webp",
    banner_enlace: "https://marca.example",
    ...extra,
  };
}

function elegir(extra = {}) {
  return elegirAnuncio({
    campanas: extra.campanas || [],
    comercios: extra.comercios || [],
    espacio: extra.espacio || { ubicacion: "listado_cultivos", formato: "banner" },
    audiencia: extra.audiencia || GRATUITO,
    marcas: extra.marcas || { modal: new Map(), intersticial: new Map() },
    hoy: extra.hoy || HOY,
    ahora: AHORA,
    semilla: extra.semilla ?? semilla(extra.franja || 0),
    superficie: extra.superficie || "/cultivos",
    bloqueos: extra.bloqueos || [],
  }, extra.firmar);
}

function publico(anuncio) {
  assert.deepEqual(Object.keys(anuncio).sort(), [...CLAVES_ANUNCIO].sort());
  const texto = JSON.stringify(anuncio);
  assert.equal(/correo|prioridad|segmentos|pieza_url|imagen_url|service_role|auditor/.test(texto), false);
}

test("una campaña heredada sigue usando pieza_url y una preparada solo sus piezas activas", async () => {
  const heredada = await elegir({ campanas: [campana()] });
  assert.equal(heredada.bannerUrl, "https://marca.example/heredada.webp");
  assert.equal(heredada.campanaId, CAMPANA_A);
  publico(heredada);

  const preparada = await elegir({
    campanas: [campana({
      piezasPreparadas: true,
      ubicacion: "inicio",
      piezaUrl: "https://marca.example/no-volver.webp",
      piezas: [pieza({ imagenUrl: "https://marca.example/nueva.webp" })],
    })],
  });
  assert.equal(preparada.bannerUrl, "https://marca.example/nueva.webp");
  assert.equal(preparada.piezaId, PIEZA_1);
  assert.equal(JSON.stringify(preparada).includes("no-volver"), false);

  const apagadas = await elegir({
    campanas: [campana({
      piezasPreparadas: true,
      piezaUrl: "https://marca.example/heredada.webp",
      piezas: [pieza({ activa: false })],
    })],
    bloqueos: [{ comercio_id: COMERCIO_A, ubicacion: "listado_cultivos", formato: "banner" }],
    comercios: [comercio()],
  });
  assert.equal(apagadas, null);

  const retiradas = await elegir({
    campanas: [campana({ piezasPreparadas: true, piezas: [], piezaUrl: "https://marca.example/heredada.webp" })],
    bloqueos: [{ comercio_id: COMERCIO_A, ubicacion: "listado_cultivos", formato: "banner" }],
    comercios: [comercio()],
  });
  assert.equal(retiradas, null);

  const sinRegistro = await elegir({
    campanas: [campana({
      piezasPreparadas: true,
      ubicacion: "listado_cultivos",
      piezas: [],
      piezaUrl: "https://marca.example/heredada.webp",
    })],
    comercios: [comercio()],
  });
  assert.equal(sinRegistro.campanaId, "");
  assert.equal(sinRegistro.bannerUrl, "https://marca.example/tienda.webp");
  assert.equal(JSON.stringify(sinRegistro).includes("heredada"), false);
});

test("el banner del comercio solo respalda el listado y no vuelve si las piezas se retiraron", async () => {
  const suelto = await elegir({ comercios: [comercio()] });
  assert.equal(suelto.bannerUrl, "https://marca.example/tienda.webp");
  assert.equal(suelto.campanaId, "");
  const menu = await elegir({
    comercios: [comercio()],
    espacio: { ubicacion: "menu_mas", formato: "banner" },
    superficie: "/inicio",
  });
  assert.equal(menu, null);
  const pantalla = await elegir({
    comercios: [comercio()],
    espacio: { ubicacion: "intersticial", formato: "intersticial" },
    superficie: "/inicio",
  });
  assert.equal(pantalla, null);
  const piezaMenu = await elegir({
    campanas: [campana({
      piezasPreparadas: true,
      piezas: [pieza({ ubicacion: "menu_mas", formato: "banner", imagenUrl: "https://marca.example/menu.webp" })],
    })],
    comercios: [comercio()],
    espacio: { ubicacion: "menu_mas", formato: "banner" },
    superficie: "/inicio",
  });
  assert.equal(piezaMenu.bannerUrl, "https://marca.example/menu.webp");
});

test("una campaña preparada pausada no devuelve el banner heredado y otra activa del mismo comercio sí", async () => {
  const pausada = campana({
    estado: "pausada",
    piezasPreparadas: true,
    piezas: [],
    piezaUrl: "https://marca.example/retirada.webp",
  });
  const oculto = await elegir({
    campanas: [pausada],
    bloqueos: [{ comercio_id: COMERCIO_A, ubicacion: "listado_cultivos", formato: "banner" }],
    comercios: [comercio()],
  });
  assert.equal(oculto, null);
  const soloMenu = await elegir({
    campanas: [campana({ estado: "pausada", piezasPreparadas: true, ubicacion: "listado_cultivos", piezas: [] })],
    bloqueos: [{ comercio_id: COMERCIO_A, ubicacion: "menu_mas", formato: "banner" }],
    comercios: [comercio()],
  });
  assert.equal(soloMenu.bannerUrl, "https://marca.example/tienda.webp");
  const porIndicador = await elegir({
    campanas: [],
    bloqueos: [{ comercio_id: COMERCIO_A, ubicacion: "listado_cultivos", formato: "banner" }],
    comercios: [comercio()],
  });
  assert.equal(porIndicador, null);

  const otra = campana({
    id: CAMPANA_B,
    piezasPreparadas: true,
    piezaUrl: "",
    piezas: [pieza({ id: PIEZA_B, imagenUrl: "https://marca.example/vigente.webp" })],
  });
  const visible = await elegir({ campanas: [pausada, otra], comercios: [comercio()] });
  assert.equal(visible.campanaId, CAMPANA_B);
  assert.equal(visible.bannerUrl, "https://marca.example/vigente.webp");
  publico(visible);

  const otroLugar = campana({
    id: CAMPANA_C,
    estado: "pausada",
    piezasPreparadas: true,
    ubicacion: "menu_mas",
    formato: "banner",
    piezas: [pieza({ id: PIEZA_3, ubicacion: "menu_mas", formato: "banner" })],
  });
  const listado = await elegir({ campanas: [otroLugar], comercios: [comercio()] });
  assert.equal(listado.bannerUrl, "https://marca.example/tienda.webp");

  const borrador = campana({ estado: "borrador", piezasPreparadas: true, piezas: [] });
  const legado = await elegir({ campanas: [borrador], comercios: [comercio()] });
  assert.equal(legado.bannerUrl, "https://marca.example/tienda.webp");
});

test("acepta interna sin comercio, comercial vigente y rechaza vencida, futura, pausada o sin permiso", async () => {
  const interna = await elegir({
    campanas: [campana({
      id: CAMPANA_C,
      comercioId: "",
      tipo: "interna",
      nombre: "ENFLORA",
      formato: "banner",
      ubicacion: "inicio",
      piezaUrl: "",
      enlace: "/inicio",
      titulo: "Novedad",
      segmentos: ["gratuito"],
      esUpsellPlus: false,
    })],
    espacio: { ubicacion: "inicio", formato: "banner" },
    superficie: "/inicio",
  });
  assert.equal(interna.nombre, "ENFLORA");
  assert.equal(interna.bannerUrl, "");
  assert.equal(interna.titulo, "Novedad");

  const vigente = await elegir({ campanas: [campana()] });
  assert.equal(vigente.campanaId, CAMPANA_A);

  const casos = [
    campana({ estado: "pausada" }),
    campana({ estado: "borrador" }),
    campana({ estado: "finalizada" }),
    campana({ inicio: "2026-12-19" }),
    campana({ fin: "2026-12-17" }),
    campana({ comercioHabilitado: false }),
    campana({ plan: "presencia" }),
    campana({ tipo: "interna", comercioId: COMERCIO_A, titulo: "Mala", cta: "Ver" }),
  ];
  for (const item of casos) {
    assert.equal(await elegir({ campanas: [item], comercios: [comercio({ plan: "presencia", activo: false })] }), null);
  }
  assert.equal(await elegir({ comercios: [comercio({ plan: "presencia" })] }), null);
  assert.equal(await elegir({ comercios: [comercio({ activo: false })] }), null);
});

test("gratuito, Plus y licencia no comparten intersticial ni la promo de Plus", async () => {
  const upsell = campana({
    id: CAMPANA_C,
    comercioId: "",
    tipo: "interna",
    formato: "modal",
    ubicacion: "inicio",
    piezaUrl: "",
    enlace: "/pagos/plus",
    titulo: "PLAN 420",
    cta: "Quiero Plus",
    esUpsellPlus: true,
    segmentos: ["gratuito"],
    comercioHabilitado: false,
  });
  const pantalla = campana({
    piezasPreparadas: true,
    segmentos: ["gratuito"],
    piezas: [pieza({ ubicacion: "intersticial", formato: "intersticial", imagenUrl: "https://marca.example/full.webp" })],
  });
  const modalGratis = await elegir({
    campanas: [upsell],
    espacio: { ubicacion: "inicio", formato: "modal" },
    superficie: "/inicio",
    audiencia: GRATUITO,
  });
  assert.equal(modalGratis.esUpsellPlus, true);
  assert.equal(await elegir({
    campanas: [upsell],
    espacio: { ubicacion: "inicio", formato: "modal" },
    superficie: "/inicio",
    audiencia: PLUS,
  }), null);
  assert.equal((await elegir({
    campanas: [pantalla],
    espacio: { ubicacion: "intersticial", formato: "intersticial" },
    superficie: "/inicio",
    audiencia: GRATUITO,
  })).bannerUrl, "https://marca.example/full.webp");
  assert.equal(await elegir({
    campanas: [pantalla],
    espacio: { ubicacion: "intersticial", formato: "intersticial" },
    superficie: "/inicio",
    audiencia: PLUS,
  }), null);
  assert.equal(await elegir({
    campanas: [pantalla],
    espacio: { ubicacion: "intersticial", formato: "intersticial" },
    superficie: "/inicio",
    audiencia: LICENCIA,
  }), null);
  const bannerLicencia = await elegir({ campanas: [campana({ segmentos: ["licencia"] })], audiencia: LICENCIA });
  assert.equal(bannerLicencia.campanaId, CAMPANA_A);
  assert.equal(await elegir({ campanas: [campana({ segmentos: ["gratuito"] })], audiencia: LICENCIA }), null);
});

test("sin un plan confiable no hay modal, intersticial ni oferta de Plus", async () => {
  const desconocida = audienciaIndeterminada();
  const upsell = campana({
    id: CAMPANA_C,
    comercioId: "",
    tipo: "interna",
    formato: "modal",
    ubicacion: "inicio",
    piezaUrl: "",
    enlace: "/pagos/plus",
    titulo: "PLAN 420",
    cta: "Quiero Plus",
    esUpsellPlus: true,
    segmentos: ["gratuito", "plus", "licencia"],
  });
  assert.equal(await elegir({
    campanas: [upsell],
    espacio: { ubicacion: "inicio", formato: "modal" },
    superficie: "/inicio",
    audiencia: desconocida,
  }), null);
  assert.equal(await elegir({
    campanas: [campana({
      piezasPreparadas: true,
      segmentos: ["gratuito", "plus", "licencia"],
      piezas: [pieza({ ubicacion: "intersticial", formato: "intersticial" })],
    })],
    espacio: { ubicacion: "intersticial", formato: "intersticial" },
    superficie: "/inicio",
    audiencia: desconocida,
  }), null);
  const universal = await elegir({
    campanas: [campana()],
    audiencia: desconocida,
  });
  assert.equal(universal.campanaId, CAMPANA_A);
  assert.equal(await elegir({
    campanas: [campana({ segmentos: ["gratuito"] })],
    audiencia: desconocida,
  }), null);
});

test("la rotación reparte comercios por igual y recorre todas las piezas", async () => {
  const muchas = campana({
    prioridad: 1,
    piezasPreparadas: true,
    piezaUrl: "",
    piezas: [
      pieza({ id: PIEZA_1, posicion: 1, imagenUrl: "https://marca.example/a1.webp" }),
      pieza({ id: PIEZA_2, posicion: 2, imagenUrl: "https://marca.example/a2.webp" }),
      pieza({ id: PIEZA_3, posicion: 3, imagenUrl: "https://marca.example/a3.webp" }),
    ],
  });
  const una = campana({
    id: CAMPANA_B,
    comercioId: COMERCIO_B,
    prioridad: 1,
    piezasPreparadas: true,
    piezaUrl: "",
    piezas: [pieza({ id: PIEZA_B, imagenUrl: "https://marca.example/b.webp" })],
  });
  const vistas = [];
  for (let franja = 0; franja < 6; franja += 1) {
    vistas.push(await elegir({ campanas: [muchas, una], franja }));
  }
  const porComercio = vistas.map((item) => item.campanaId);
  assert.deepEqual(porComercio.filter((id) => id === CAMPANA_A).length, 3);
  assert.deepEqual(porComercio.filter((id) => id === CAMPANA_B).length, 3);
  assert.deepEqual(vistas.filter((item) => item.campanaId === CAMPANA_A).map((item) => item.piezaId).sort(), [PIEZA_1, PIEZA_2, PIEZA_3]);
  assert.equal(indiceRotacion(0, 2, 2).pieza, 0);
  assert.equal(indiceRotacion(2, 2, 2).pieza, 1);
  const repetida = await elegir({ campanas: [muchas, una], franja: 2 });
  assert.equal(repetida.piezaId, vistas[2].piezaId);
});

test("la prioridad elige una campaña por comercio y el empate no cambia entre recargas", async () => {
  const baja = campana({ id: CAMPANA_B, prioridad: 1, piezaUrl: "https://marca.example/baja.webp" });
  const alta = campana({ id: CAMPANA_A, prioridad: 9, piezaUrl: "https://marca.example/alta.webp" });
  for (let franja = 0; franja < 4; franja += 1) {
    const anuncio = await elegir({ campanas: [baja, alta], franja });
    assert.equal(anuncio.campanaId, CAMPANA_A);
    assert.equal(anuncio.bannerUrl, "https://marca.example/alta.webp");
  }
  const empateBajo = campana({ id: CAMPANA_A, prioridad: 4, piezaUrl: "https://marca.example/bajo.webp" });
  const empateAlto = campana({ id: CAMPANA_B, prioridad: 4, piezaUrl: "https://marca.example/alto-id.webp" });
  const primero = await elegir({ campanas: [empateAlto, empateBajo], franja: 0 });
  const segundo = await elegir({ campanas: [empateBajo, empateAlto], franja: 3 });
  assert.equal(primero.campanaId, CAMPANA_A);
  assert.equal(segundo.campanaId, CAMPANA_A);
});

test("el modal no gasta la frecuencia del banner ni la del intersticial", async () => {
  const modal = campana({
    id: CAMPANA_C,
    formato: "modal",
    ubicacion: "inicio",
    piezaUrl: "https://marca.example/modal.webp",
    frecuenciaDias: 7,
  });
  const banner = campana({ id: CAMPANA_A, ubicacion: "inicio", piezaUrl: "https://marca.example/banner.webp" });
  const pantalla = campana({
    id: CAMPANA_B,
    piezasPreparadas: true,
    segmentos: ["gratuito"],
    piezas: [pieza({ id: PIEZA_B, ubicacion: "intersticial", formato: "intersticial", imagenUrl: "https://marca.example/full.webp" })],
  });
  const marcas = {
    modal: new Map([[CAMPANA_C, { cierre_en: "2026-12-17T15:00:00.000Z" }]]),
    intersticial: new Map(),
  };
  assert.equal(await elegir({
    campanas: [modal],
    espacio: { ubicacion: "inicio", formato: "modal" },
    superficie: "/inicio",
    marcas,
  }), null);
  assert.equal((await elegir({
    campanas: [banner],
    espacio: { ubicacion: "inicio", formato: "banner" },
    superficie: "/inicio",
    marcas,
  })).campanaId, CAMPANA_A);
  assert.equal((await elegir({
    campanas: [pantalla],
    espacio: { ubicacion: "intersticial", formato: "intersticial" },
    superficie: "/inicio",
    marcas,
  })).campanaId, CAMPANA_B);
  const marcasViejas = {
    modal: new Map([[CAMPANA_C, { impresion_en: "2026-11-01T15:00:00.000Z" }]]),
    intersticial: new Map(),
  };
  assert.equal((await elegir({
    campanas: [modal],
    espacio: { ubicacion: "inicio", formato: "modal" },
    superficie: "/inicio",
    marcas: marcasViejas,
  })).campanaId, CAMPANA_C);
});

test("las rutas sensibles y las ajenas al intersticial quedan afuera", () => {
  assert.equal(superficiePermitePublicidad("/inicio"), true);
  assert.equal(superficiePermitePublicidad("/cultivos"), true);
  assert.equal(superficiePermitePublicidad("/flora"), false);
  assert.equal(superficiePermitePublicidad("/flora/soluciones"), false);
  assert.equal(superficiePermitePublicidad("/ingreso"), false);
  assert.equal(superficiePermitePublicidad("/registro"), false);
  assert.equal(superficiePermitePublicidad("/onboarding"), false);
  assert.equal(superficiePermitePublicidad("/pagos/plus"), false);
  assert.equal(superficiePermitePublicidad("/admin/partners"), false);
  assert.equal(superficiePermitePublicidad("/partners"), false);
  assert.equal(superficiePermitePublicidad("/partners-info"), false);
  assert.equal(superficiePermitePublicidad("/cultivos/nuevo"), false);
  assert.equal(superficiePermitePublicidad("/cultivos/abc/editar"), false);
  assert.equal(superficiePermitePublicidad("/cultivos/abc/unidades/nueva"), false);
  assert.equal(superficiePermitePublicidad("/perfil/feedback"), false);
  assert.equal(superficieBannerSeccion("/geneticas"), true);
  assert.equal(superficieBannerSeccion("/registros"), false);
  assert.equal(superficieBannerSeccion("/flora"), false);
  assert.equal(superficieBannerSeccion("/partners"), false);
  assert.equal(superficieBannerSeccion("/partners-info"), false);
  assert.equal(superficieIntersticialPermitida("/inicio"), true);
  assert.equal(superficieIntersticialPermitida("/cultivos/abc"), true);
  assert.equal(superficieIntersticialPermitida("/galeria"), true);
  assert.equal(superficieIntersticialPermitida("/calendario"), true);
  assert.equal(superficieIntersticialPermitida("/registros/historial"), true);
  assert.equal(superficieIntersticialPermitida("/mezclas"), true);
  assert.equal(superficieIntersticialPermitida("/geneticas"), true);
  assert.equal(superficieIntersticialPermitida("/perfil"), true);
  assert.equal(superficieIntersticialPermitida("/registros"), false);
  assert.equal(superficieIntersticialPermitida("/registros/productos"), false);
  assert.equal(superficieIntersticialPermitida("/demo"), false);
  assert.equal(superficieIntersticialPermitida("/expo-cannabis"), false);
  assert.equal(superficieIntersticialPermitida("/flora"), false);
  assert.equal(superficieIntersticialPermitida("/pagos/resultado/1"), false);
  assert.equal(superficieIntersticialPermitida("/admin"), false);
  assert.equal(superficieIntersticialPermitida("/partners"), false);
  assert.equal(superficieIntersticialPermitida("/partners-info"), false);
});

test("la pantalla completa espera siete días por cuenta y respeta una campaña más estricta", async () => {
  const pantalla = campana({
    piezasPreparadas: true,
    segmentos: ["gratuito"],
    frecuenciaDias: 14,
    piezas: [pieza({ ubicacion: "intersticial", formato: "intersticial", imagenUrl: "https://marca.example/full.webp" })],
  });
  const espacio = { ubicacion: "intersticial", formato: "intersticial" };
  const base = { campanas: [pantalla], espacio, superficie: "/galeria" };
  assert.equal(await elegir({
    ...base,
    marcas: { intersticial: new Map(), intersticialCuenta: "2026-12-17T15:00:00.000Z", intersticialDisponible: true },
  }), null);
  assert.equal(await elegir({
    ...base,
    marcas: {
      intersticial: new Map([[CAMPANA_A, { impresion_en: "2026-12-10T15:00:00.000Z" }]]),
      intersticialCuenta: "2026-12-01T15:00:00.000Z",
      intersticialDisponible: true,
    },
  }), null);
  const lista = {
    intersticial: new Map([[CAMPANA_A, { impresion_en: "2026-11-01T15:00:00.000Z" }]]),
    intersticialCuenta: "2026-12-01T15:00:00.000Z",
    intersticialDisponible: true,
  };
  assert.equal((await elegir({ ...base, marcas: lista })).campanaId, CAMPANA_A);
  assert.equal(await elegir({ ...base, marcas: lista, audiencia: PLUS }), null);
  assert.equal(await elegir({ ...base, marcas: lista, audiencia: LICENCIA }), null);
  assert.equal(await elegir({ ...base, marcas: lista, audiencia: audienciaIndeterminada() }), null);
  assert.equal(await elegir({ ...base, marcas: { intersticialDisponible: false } }), null);
  assert.equal(await elegir({ ...base, superficie: "/registros", marcas: lista }), null);
  assert.equal((await elegir({ ...base, superficie: "/registros/historial", marcas: lista })).campanaId, CAMPANA_A);
});

test("firma solo la pieza elegida, rechaza la de otra campaña y no tumba el espacio si falla", async () => {
  const propia = gestionada(CAMPANA_A, ARCHIVO);
  const ajena = gestionada(CAMPANA_B, ARCHIVO_AJENO);
  const firmadas = [];
  const firmar = async (ruta) => {
    firmadas.push(ruta);
    return { ok: true, url: "https://firmas.example/unica" };
  };
  const anuncio = await elegir({
    campanas: [campana({
      piezasPreparadas: true,
      piezaUrl: "https://marca.example/heredada.webp",
      piezas: [
        pieza({ id: PIEZA_1, posicion: 1, imagenUrl: propia }),
        pieza({ id: PIEZA_2, posicion: 2, imagenUrl: "https://marca.example/dos.webp" }),
        pieza({ id: PIEZA_3, posicion: 3, imagenUrl: ajena }),
      ],
    })],
    firmar,
  });
  assert.equal(anuncio.bannerUrl, "https://firmas.example/unica");
  assert.equal(anuncio.renovable, true);
  assert.deepEqual(firmadas, [`${CAMPANA_A}/${ARCHIVO}.webp`]);
  assert.equal(JSON.stringify(anuncio).includes(ARCHIVO_AJENO), false);
  publico(anuncio);

  let fallos = 0;
  const rota = await elegir({
    campanas: [
      campana({
        piezasPreparadas: true,
        piezas: [pieza({ imagenUrl: propia })],
      }),
      campana({
        id: CAMPANA_B,
        comercioId: COMERCIO_B,
        piezasPreparadas: true,
        piezaUrl: "",
        piezas: [pieza({ id: PIEZA_B, imagenUrl: "https://marca.example/b.webp" })],
      }),
    ],
    firmar: async () => {
      fallos += 1;
      throw new Error("storage");
    },
  });
  assert.equal(rota.bannerUrl, "https://marca.example/b.webp");
  assert.equal(fallos, 1);
  assert.equal(await elegir({ campanas: [] }), null);
});

test("dos audiencias no se quedan con el anuncio de la otra", async () => {
  const upsell = campana({
    id: CAMPANA_C,
    comercioId: "",
    tipo: "interna",
    formato: "modal",
    ubicacion: "inicio",
    piezaUrl: "",
    enlace: "/pagos/plus",
    titulo: "PLAN 420",
    cta: "Quiero Plus",
    esUpsellPlus: true,
    segmentos: ["gratuito"],
  });
  const comercial = campana({ segmentos: ["plus", "gratuito", "licencia"] });
  let firmas = 0;
  const firmar = async (ruta) => {
    firmas += 1;
    return { ok: true, url: `https://firmas.example/${firmas}` };
  };
  const piezaPlus = gestionada(CAMPANA_A);
  const paraPlus = await elegir({
    campanas: [upsell, campana({ piezasPreparadas: true, segmentos: ["plus", "gratuito", "licencia"], piezas: [pieza({ imagenUrl: piezaPlus })] })],
    audiencia: PLUS,
    espacio: { ubicacion: "listado_cultivos", formato: "banner" },
    firmar,
  });
  const paraGratis = await elegir({
    campanas: [upsell],
    audiencia: GRATUITO,
    espacio: { ubicacion: "inicio", formato: "modal" },
    superficie: "/inicio",
    firmar,
  });
  assert.equal(paraPlus.tipo, "comercial");
  assert.equal(paraPlus.esUpsellPlus, false);
  assert.equal(paraGratis.esUpsellPlus, true);
  assert.equal(paraGratis.bannerUrl, "");
  assert.equal(firmas, 1);
  assert.equal(comercial.comercioId, COMERCIO_A);
});

test("el selector no registra la impresión y la migración no abre las piezas", () => {
  const espacios = fs.readFileSync(path.join(RAIZ, "lib/publicidad/espacios.js"), "utf8");
  const selector = fs.readFileSync(path.join(RAIZ, "lib/publicidad/selector.js"), "utf8");
  const vista = fs.readFileSync(path.join(RAIZ, "app/api/publicidad/vista/route.js"), "utf8");
  const piezaCliente = fs.readFileSync(path.join(RAIZ, "componentes/pieza-publicitaria.js"), "utf8");
  const sql = fs.readFileSync(path.join(RAIZ, "supabase/publicidad-selector.sql"), "utf8");
  assert.equal(/registrar_evento_publicidad|medirCampana/.test(espacios), false);
  assert.equal(/registrar_evento_publicidad|medirCampana|cargarCampañasBanner|origen: "heredado"/.test(selector), false);
  assert.equal(fs.readFileSync(path.join(RAIZ, "lib/promociones-servidor.js"), "utf8").includes(".from(\"partners_campanas\")"), false);
  assert.equal(vista.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.equal(vista.includes("ruta"), false);
  assert.match(piezaCliente, /onLoad/);
  assert.equal(piezaCliente.includes("lib/publicidad/firmas"), false);
  assert.equal(piezaCliente.includes("lib/publicidad/lectura"), false);
  assert.equal(fs.readdirSync(path.join(RAIZ, "componentes/flora")).join("\n").includes("pieza-publicitaria"), false);
  assert.equal(sql.includes("registrar_evento_publicidad"), false);
  assert.equal(/drop table|delete from public\.partners_|grant select on table public\.partners_piezas|create policy/i.test(cuerpoSql(sql)), false);
  assert.match(sql, /\r?\nbegin;\r?\n/);
  assert.match(sql, /\r?\ncommit;\s*$/);
  assert.deepEqual(hallazgosSqlAdministrativo(sql), []);
  const comercioActivo = {
    comercioId: COMERCIO_A,
    aprobado: true,
    activo: true,
    inicioComercio: "2026-12-01",
    finComercio: "",
  };
  assert.equal(campanaPuedeActivarse({
    tipo: "comercial",
    ...comercioActivo,
    plan: "visibilidad",
    revision: "aprobado",
    pieza: "",
    enlace: "https://marca.example",
    piezasPreparadas: true,
    piezasActivas: 1,
    fin: "",
    hoy: HOY,
  }), true);
  assert.equal(campanaPuedeActivarse({
    tipo: "comercial",
    ...comercioActivo,
    activo: false,
    plan: "visibilidad",
    revision: "aprobado",
    pieza: "https://marca.example/a.webp",
    enlace: "https://marca.example",
    fin: "",
    hoy: HOY,
  }), false);
  assert.equal(campanaPuedeActivarse({
    tipo: "comercial",
    plan: "visibilidad",
    revision: "aprobado",
    pieza: "https://marca.example/a.webp",
    enlace: "https://marca.example",
    piezasPreparadas: true,
    piezasActivas: 0,
    fin: "",
    hoy: HOY,
  }), false);
  assert.equal(campanaPuedeActivarse({
    plan: "presencia",
    revision: "aprobado",
    pieza: "https://marca.example/a.webp",
    enlace: "https://marca.example",
    fin: "",
    hoy: HOY,
  }), false);
});

function leer(nombre) {
  return fs.readFileSync(path.join(RAIZ, "supabase", nombre), "utf8");
}

function json(valor) {
  return typeof valor === "string" ? JSON.parse(valor) : valor;
}

async function preparar(PGlite, { selector = true } = {}) {
  const db = new PGlite();
  await db.exec(`
    create schema if not exists auth;
    create or replace function auth.uid()
    returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
    end
    $$;
    grant anon, authenticated, service_role to current_user;
    grant usage on schema public to anon, authenticated, service_role;
  `);
  await db.exec(leer("partners.sql"));
  await db.exec(leer("admin-partners.sql"));
  await db.exec(leer("promociones.sql"));
  await db.exec("grant select on table public.comercios_asociados to anon, authenticated");
  await db.exec(leer("publicidad-piezas.sql"));
  await db.exec(`
    create schema if not exists storage;
    create table if not exists storage.buckets (
      id text primary key,
      name text,
      public boolean,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
  `);
  await db.exec(leer("publicidad-storage.sql"));
  if (selector) await db.exec(leer("publicidad-selector.sql"));
  return db;
}

async function como(db, rol, sql, params = []) {
  await db.exec(`set role ${rol}`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}

async function rpc(db, nombre, params) {
  const resultado = await como(db, "service_role", `select public.${nombre}(${params.map((_, i) => `$${i + 1}`).join(", ")}) as dato`, params);
  return json(resultado.rows[0].dato);
}

test("PostgreSQL lista solo lo visible, deja activar con piezas y conserva el evento", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = await preparar(PGlite);
  const fechas = (await db.query("select current_date::text as hoy, (current_date + 1)::text as manana, (current_date - 1)::text as ayer")).rows[0];
  const comercioAlta = await rpc(db, "alta_comercio_partners_admin", [
    ADMIN, "Vivero Norte", "Plantas", "https://marca.example", "visibilidad", fechas.hoy, "", "", "https://marca.example/logo.webp", "https://marca.example/vivero",
  ]);
  assert.equal(comercioAlta.ok, true);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, comercioAlta.id, "aprobar"]);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, comercioAlta.id, "activar"]);
  const heredada = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, comercioAlta.id, "Heredada", "https://marca.example/heredada.webp", "listado_cultivos", "https://marca.example/vivero", fechas.hoy, "", 3,
    "comercial", "banner", "gratuito,plus,licencia", "Heredada", "Pieza vieja", "Ver", 0, "no", "no",
  ]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, heredada.id, "activa"])).estado, "activa");
  const preparada = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, comercioAlta.id, "Nueva", "", "inicio", "https://marca.example/nueva", fechas.hoy, "", 5,
    "comercial", "banner", "gratuito", "Nueva", "Sin imagen vieja", "Ver", 0, "no", "no",
  ]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, preparada.id, "activa"])).codigo, "incompleta");
  const guardada = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    preparada.id,
    0,
    JSON.stringify([
      { id: null, posicion: 1, imagen_url: "https://marca.example/pieza.webp", texto_alt: "Pieza nueva", ubicacion: "listado_cultivos", formato: "banner", enlace: "https://marca.example/nueva", activa: true },
      { id: null, posicion: 2, imagen_url: "https://marca.example/apagada.webp", texto_alt: "Apagada", ubicacion: "inicio", formato: "banner", enlace: "", activa: false },
    ]),
  ]);
  assert.equal(guardada.ok, true);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, preparada.id, "activa"])).estado, "activa");
  const borrador = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, "", "Texto", "", "inicio", "/pagos/plus", fechas.hoy, "", 1,
    "interna", "modal", "gratuito", "Sumate", "Cuenta", "Ver Plus", 7, "no", "si",
  ]);
  const futura = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, comercioAlta.id, "Futura", "https://marca.example/futura.webp", "listado_cultivos", "https://marca.example/futura", fechas.manana, "", 1,
    "comercial", "banner", "gratuito", "Futura", "", "Ver", 0, "no", "no",
  ]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, futura.id, "activa"])).estado, "activa");
  const vencida = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, comercioAlta.id, "Vencida", "https://marca.example/vencida.webp", "inicio", "https://marca.example/vencida", fechas.ayer, fechas.ayer, 1,
    "comercial", "banner", "gratuito", "Vencida", "", "Ver", 0, "no", "no",
  ]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, vencida.id, "activa"])).codigo, "incompleta");
  const presencia = await rpc(db, "alta_comercio_partners_admin", [
    ADMIN, "Presencia Sur", "Plantas", "https://presencia.example", "presencia", fechas.hoy, "", "", "https://presencia.example/logo.webp", "https://presencia.example",
  ]);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, presencia.id, "aprobar"]);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, presencia.id, "activar"]);
  const sinPermiso = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, presencia.id, "Sin aviso", "https://presencia.example/a.webp", "listado_cultivos", "https://presencia.example", fechas.hoy, "", 1,
    "comercial", "banner", "gratuito", "Sin aviso", "", "Ver", 0, "no", "no",
  ]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, sinPermiso.id, "activa"])).codigo, "incompleta");

  const eventosAntes = Number((await db.query("select count(*)::int as total from public.partners_eventos")).rows[0].total);
  const lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(lista.ok, true);
  const ids = lista.campanas.map((item) => item.id).sort();
  assert.deepEqual(ids, [heredada.id, preparada.id].sort());
  assert.equal(lista.campanas.some((item) => item.id === futura.id), false);
  assert.equal(lista.campanas.some((item) => item.id === borrador.id), false);
  assert.equal(lista.campanas.some((item) => item.id === vencida.id), false);
  const nueva = lista.campanas.find((item) => item.id === preparada.id);
  assert.equal(nueva.piezas_preparadas, true);
  assert.equal(nueva.piezas.length, 1);
  assert.equal(nueva.piezas[0].imagen_url, "https://marca.example/pieza.webp");
  assert.equal(nueva.ubicacion, "inicio");
  assert.equal(nueva.piezas[0].ubicacion, "listado_cultivos");
  assert.equal(JSON.stringify(nueva).includes("apagada"), false);
  assert.equal(JSON.stringify(lista).includes("correo"), false);
  assert.equal(Number((await db.query("select count(*)::int as total from public.partners_eventos")).rows[0].total), eventosAntes);

  const referencia = await rpc(db, "referencia_pieza_publica", [nueva.piezas[0].id]);
  assert.equal(referencia.ok, true);
  assert.equal(referencia.campana_id, preparada.id);
  assert.equal((await rpc(db, "referencia_pieza_publica", [borrador.id])).ok, false);
  const evento = await como(db, "anon", "select public.registrar_evento_publicidad($1, 'impresion', $2, $3) as dato", [
    preparada.id,
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  ]);
  assert.equal(json(evento.rows[0].dato).contado, true);
  assert.equal(Number((await db.query("select count(*)::int as total from public.partners_eventos where campana_id = $1", [preparada.id])).rows[0].total), 1);

  await rpc(db, "estado_campana_partners_admin", [ADMIN, preparada.id, "pausada"]);
  const pausada = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(pausada.campanas.some((item) => item.id === preparada.id), false);
  assert.equal(pausada.bloqueos.some((item) => item.comercio_id === comercioAlta.id && item.ubicacion === "listado_cultivos" && item.formato === "banner"), true);
  assert.equal(JSON.stringify(pausada).includes("Sin imagen vieja"), false);
  const apagada = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    preparada.id,
    guardada.version,
    JSON.stringify([{ id: nueva.piezas[0].id, posicion: nueva.piezas[0].posicion, imagen_url: nueva.piezas[0].imagen_url, texto_alt: nueva.piezas[0].texto_alt, ubicacion: nueva.piezas[0].ubicacion, formato: nueva.piezas[0].formato, enlace: nueva.piezas[0].enlace, activa: false }]),
  ]);
  assert.equal(apagada.ok, true);
  await db.query("update public.partners_campanas set pieza_url = $1 where id = $2", ["https://marca.example/forzada.webp", preparada.id]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, preparada.id, "activa"])).codigo, "incompleta");

  await rpc(db, "estado_comercio_partners_admin", [ADMIN, comercioAlta.id, "desactivar"]);
  const quieto = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(quieto.campanas.some((item) => item.comercio_id === comercioAlta.id), false);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, heredada.id, "pausada"])).estado, "pausada");
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, heredada.id, "activa"])).codigo, "incompleta");

  const privilegios = (await db.query(`
    select has_function_privilege('anon', 'public.listar_candidatos_publicidad()', 'execute') as anon,
           has_function_privilege('authenticated', 'public.listar_candidatos_publicidad()', 'execute') as autenticado,
           has_function_privilege('service_role', 'public.listar_candidatos_publicidad()', 'execute') as servicio,
           has_function_privilege('anon', 'public.referencia_pieza_publica(uuid)', 'execute') as anon_ref
  `)).rows[0];
  assert.equal(privilegios.anon, false);
  assert.equal(privilegios.autenticado, false);
  assert.equal(privilegios.servicio, true);
  assert.equal(privilegios.anon_ref, false);
  await assert.rejects(() => como(db, "anon", "select imagen_url from public.partners_piezas"), /permission denied/i);
  await assert.rejects(() => como(db, "authenticated", "select public.listar_candidatos_publicidad()"), /permission denied/i);
  await assert.rejects(() => como(db, "service_role", "select imagen_url from public.partners_piezas"), /permission denied/i);

  const antes = Number((await db.query("select count(*)::int as total from public.partners_campanas")).rows[0].total);
  await db.exec(leer("publicidad-selector.sql"));
  assert.equal(Number((await db.query("select count(*)::int as total from public.partners_campanas")).rows[0].total), antes);
  assert.equal(Number((await db.query("select count(*)::int as total from public.partners_piezas")).rows[0].total) > 0, true);
  const espacios = Number((await db.query("select count(*)::int as total from public.partners_espacios_gestionados")).rows[0].total);
  await db.exec(leer("publicidad-selector.sql"));
  assert.equal(Number((await db.query("select count(*)::int as total from public.partners_espacios_gestionados")).rows[0].total), espacios);
});

function piezaAdmin({ id = null, posicion, ubicacion, activa = true }) {
  return {
    id,
    posicion,
    imagen_url: `https://marca.example/${ubicacion}-${posicion}.webp`,
    texto_alt: `Pieza ${ubicacion}`,
    ubicacion,
    formato: "banner",
    enlace: "https://marca.example/oferta",
    activa,
  };
}

function ocupa(bloqueos, comercioId, ubicacion) {
  return bloqueos.some((item) => item.comercio_id === comercioId && item.ubicacion === ubicacion && item.formato === "banner");
}

test("los espacios gestionados sobreviven al retiro de la pieza", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = await preparar(PGlite);
  const fechas = (await db.query("select current_date::text as hoy")).rows[0];

  async function comercio(nombre, sitio) {
    const alta = await rpc(db, "alta_comercio_partners_admin", [
      ADMIN, nombre, "Plantas", sitio, "visibilidad", fechas.hoy, "", "", `${sitio}/logo.webp`, sitio,
    ]);
    assert.equal(alta.ok, true);
    await rpc(db, "estado_comercio_partners_admin", [ADMIN, alta.id, "aprobar"]);
    await rpc(db, "estado_comercio_partners_admin", [ADMIN, alta.id, "activar"]);
    await db.query("update public.comercios_asociados set banner_url = $1, banner_enlace = $2 where id = $3", [`${sitio}/tienda.webp`, sitio, alta.id]);
    return alta.id;
  }

  async function campana(comercioId, nombre, ubicacion) {
    const alta = await rpc(db, "alta_campana_partners_admin", [
      ADMIN, comercioId, nombre, "", ubicacion, "https://marca.example/oferta", fechas.hoy, "", 3,
      "comercial", "banner", "gratuito,plus,licencia", nombre, "Descripcion", "Ver", 0, "no", "no",
    ]);
    assert.equal(alta.ok, true, JSON.stringify(alta));
    return alta.id;
  }

  async function guardar(campanaId, version, piezas) {
    const resultado = await rpc(db, "guardar_piezas_partners_admin", [ADMIN, campanaId, version, JSON.stringify(piezas)]);
    assert.equal(resultado.ok, true, JSON.stringify(resultado));
    return resultado;
  }

  function ver(comercioId, sitio, lista, espacio) {
    return elegir({
      campanas: lista.campanas.filter((item) => item.comercio_id === comercioId),
      bloqueos: lista.bloqueos.filter((item) => item.comercio_id === comercioId),
      comercios: [{
        id: comercioId,
        nombre: "Comercio",
        plan: "visibilidad",
        aprobado: true,
        activo: true,
        estado_revision: "aprobado",
        fecha_inicio: fechas.hoy,
        fecha_fin: "",
        banner_url: `${sitio}/tienda.webp`,
        banner_enlace: sitio,
      }],
      espacio,
      hoy: fechas.hoy,
      superficie: "/cultivos",
    });
  }

  const mixCultivos = await comercio("Mix Cultivos", "https://mix-cultivos.example");
  const ambasCultivos = await campana(mixCultivos, "Ambas cultivos", "inicio");
  const guardadasCultivos = await guardar(ambasCultivos, 0, [piezaAdmin({ posicion: 1, ubicacion: "listado_cultivos" }), piezaAdmin({ posicion: 2, ubicacion: "menu_mas" })]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, ambasCultivos, "activa"])).estado, "activa");
  const piezaMenu = guardadasCultivos.piezas.find((item) => item.ubicacion === "menu_mas");
  await guardar(ambasCultivos, guardadasCultivos.version, [piezaAdmin({ id: piezaMenu.id, posicion: 1, ubicacion: "menu_mas" })]);
  let lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(ocupa(lista.bloqueos, mixCultivos, "listado_cultivos"), true);
  assert.equal(ocupa(lista.bloqueos, mixCultivos, "menu_mas"), true);
  assert.equal(ocupa(lista.bloqueos, mixCultivos, "inicio"), false);
  assert.equal(await ver(mixCultivos, "https://mix-cultivos.example", lista, { ubicacion: "listado_cultivos", formato: "banner" }), null);
  assert.equal((await ver(mixCultivos, "https://mix-cultivos.example", lista, { ubicacion: "menu_mas", formato: "banner" })).bannerUrl, "https://marca.example/menu_mas-1.webp");

  const mixMenu = await comercio("Mix Menu", "https://mix-menu.example");
  const ambasMenu = await campana(mixMenu, "Ambas menu", "inicio");
  const guardadasMenu = await guardar(ambasMenu, 0, [piezaAdmin({ posicion: 1, ubicacion: "listado_cultivos" }), piezaAdmin({ posicion: 2, ubicacion: "menu_mas" })]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, ambasMenu, "activa"])).estado, "activa");
  const piezaLista = guardadasMenu.piezas.find((item) => item.ubicacion === "listado_cultivos");
  await guardar(ambasMenu, guardadasMenu.version, [piezaAdmin({ id: piezaLista.id, posicion: 1, ubicacion: "listado_cultivos" })]);
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(ocupa(lista.bloqueos, mixMenu, "listado_cultivos"), true);
  assert.equal(ocupa(lista.bloqueos, mixMenu, "menu_mas"), true);
  assert.equal((await ver(mixMenu, "https://mix-menu.example", lista, { ubicacion: "listado_cultivos", formato: "banner" })).bannerUrl, "https://marca.example/listado_cultivos-1.webp");
  assert.equal(await ver(mixMenu, "https://mix-menu.example", lista, { ubicacion: "menu_mas", formato: "banner" }), null);

  const soloMasId = await comercio("Solo Mas", "https://solo-mas.example");
  const soloMas = await campana(soloMasId, "Solo mas", "listado_cultivos");
  const guardadaMas = await guardar(soloMas, 0, [piezaAdmin({ posicion: 1, ubicacion: "menu_mas" })]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, soloMas, "activa"])).estado, "activa");
  await guardar(soloMas, guardadaMas.version, []);
  await db.query("update public.partners_campanas set pieza_url = $1 where id = $2", ["https://marca.example/forzada-mas.webp", soloMas]);
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(ocupa(lista.bloqueos, soloMasId, "menu_mas"), true);
  assert.equal(ocupa(lista.bloqueos, soloMasId, "listado_cultivos"), false);
  assert.equal(JSON.stringify(lista).includes("forzada-mas"), false);
  const listadoLibre = await ver(soloMasId, "https://solo-mas.example", lista, { ubicacion: "listado_cultivos", formato: "banner" });
  assert.equal(listadoLibre.bannerUrl, "https://solo-mas.example/tienda.webp");
  assert.equal(listadoLibre.campanaId, "");

  const soloListaId = await comercio("Solo Lista", "https://solo-lista.example");
  const soloLista = await campana(soloListaId, "Solo lista", "inicio");
  const guardadaLista = await guardar(soloLista, 0, [piezaAdmin({ posicion: 1, ubicacion: "listado_cultivos" })]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, soloLista, "activa"])).estado, "activa");
  await guardar(soloLista, guardadaLista.version, []);
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(ocupa(lista.bloqueos, soloListaId, "listado_cultivos"), true);
  assert.equal(ocupa(lista.bloqueos, soloListaId, "inicio"), false);
  assert.equal(ocupa(lista.bloqueos, soloListaId, "menu_mas"), false);
  assert.equal(await ver(soloListaId, "https://solo-lista.example", lista, { ubicacion: "listado_cultivos", formato: "banner" }), null);

  const apagadoId = await comercio("Apagado", "https://apagado.example");
  const apagada = await campana(apagadoId, "Apagada", "inicio");
  const guardadaApagada = await guardar(apagada, 0, [piezaAdmin({ posicion: 1, ubicacion: "listado_cultivos" }), piezaAdmin({ posicion: 2, ubicacion: "menu_mas" })]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, apagada, "activa"])).estado, "activa");
  await guardar(apagada, guardadaApagada.version, guardadaApagada.piezas.map((item) => piezaAdmin({
    id: item.id,
    posicion: item.posicion,
    ubicacion: item.ubicacion,
    activa: false,
  })));
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(lista.campanas.find((item) => item.id === apagada).piezas.length, 0);
  assert.equal(ocupa(lista.bloqueos, apagadoId, "listado_cultivos"), true);
  assert.equal(ocupa(lista.bloqueos, apagadoId, "menu_mas"), true);
  assert.equal(await ver(apagadoId, "https://apagado.example", lista, { ubicacion: "listado_cultivos", formato: "banner" }), null);

  const pausaId = await comercio("Pausa", "https://pausa.example");
  const enPausa = await campana(pausaId, "En pausa", "listado_cultivos");
  const guardadaPausa = await guardar(enPausa, 0, [piezaAdmin({ posicion: 1, ubicacion: "listado_cultivos" })]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, enPausa, "activa"])).estado, "activa");
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, enPausa, "pausada"])).estado, "pausada");
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(lista.campanas.some((item) => item.id === enPausa), false);
  assert.equal(ocupa(lista.bloqueos, pausaId, "listado_cultivos"), true);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, enPausa, "activa"])).estado, "activa");
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(lista.campanas.some((item) => item.id === enPausa), true);
  assert.equal(ocupa(lista.bloqueos, pausaId, "listado_cultivos"), true);
  assert.equal((await ver(pausaId, "https://pausa.example", lista, { ubicacion: "listado_cultivos", formato: "banner" })).campanaId, enPausa);
  assert.equal(guardadaPausa.piezas.length, 1);

  const finalId = await comercio("Final", "https://final.example");
  const finalizada = await campana(finalId, "Finalizada", "listado_cultivos");
  await guardar(finalizada, 0, [piezaAdmin({ posicion: 1, ubicacion: "listado_cultivos" })]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, finalizada, "activa"])).estado, "activa");
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, finalizada, "finalizada"])).estado, "finalizada");
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(lista.campanas.some((item) => item.id === finalizada), false);
  assert.equal(ocupa(lista.bloqueos, finalId, "listado_cultivos"), true);
  assert.equal(await ver(finalId, "https://final.example", lista, { ubicacion: "listado_cultivos", formato: "banner" }), null);

  const borradorId = await comercio("Borrador", "https://borrador.example");
  const borrador = await campana(borradorId, "Borrador", "listado_cultivos");
  await guardar(borrador, 0, [piezaAdmin({ posicion: 1, ubicacion: "listado_cultivos" })]);
  assert.equal((await db.query("select estado from public.partners_campanas where id = $1", [borrador])).rows[0].estado, "borrador");
  assert.equal(Number((await db.query("select count(*)::int as total from public.partners_espacios_gestionados where campana_id = $1", [borrador])).rows[0].total), 1);
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal(ocupa(lista.bloqueos, borradorId, "listado_cultivos"), false);
  assert.equal((await ver(borradorId, "https://borrador.example", lista, { ubicacion: "listado_cultivos", formato: "banner" })).bannerUrl, "https://borrador.example/tienda.webp");

  const compartidoId = await comercio("Compartido", "https://compartido.example");
  const retirada = await campana(compartidoId, "Retirada", "listado_cultivos");
  await guardar(retirada, 0, [piezaAdmin({ posicion: 1, ubicacion: "listado_cultivos" })]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, retirada, "activa"])).estado, "activa");
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, retirada, "pausada"])).estado, "pausada");
  const vigente = await campana(compartidoId, "Vigente", "listado_cultivos");
  await guardar(vigente, 0, [piezaAdmin({ posicion: 1, ubicacion: "listado_cultivos" })]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, vigente, "activa"])).estado, "activa");
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal((await ver(compartidoId, "https://compartido.example", lista, { ubicacion: "listado_cultivos", formato: "banner" })).campanaId, vigente);

  const heredadoId = await comercio("Heredado", "https://heredado.example");
  const heredada = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, heredadoId, "Heredada", "https://marca.example/heredada.webp", "listado_cultivos", "https://marca.example/oferta", fechas.hoy, "", 3,
    "comercial", "banner", "gratuito,plus,licencia", "Heredada", "Pieza vieja", "Ver", 0, "no", "no",
  ]);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, heredada.id, "activa"])).estado, "activa");
  assert.equal(Number((await db.query("select count(*)::int as total from public.partners_espacios_gestionados where campana_id = $1", [heredada.id])).rows[0].total), 0);
  lista = await rpc(db, "listar_candidatos_publicidad", []);
  assert.equal((await ver(heredadoId, "https://heredado.example", lista, { ubicacion: "listado_cultivos", formato: "banner" })).bannerUrl, "https://marca.example/heredada.webp");

  const antes = Number((await db.query("select count(*)::int as total from public.partners_espacios_gestionados")).rows[0].total);
  await db.exec(leer("publicidad-selector.sql"));
  assert.equal(Number((await db.query("select count(*)::int as total from public.partners_espacios_gestionados")).rows[0].total), antes);
  await assert.rejects(() => como(db, "anon", "select ubicacion from public.partners_espacios_gestionados"), /permission denied/i);
  await assert.rejects(() => como(db, "authenticated", "select ubicacion from public.partners_espacios_gestionados"), /permission denied/i);
  await assert.rejects(() => como(db, "service_role", "select ubicacion from public.partners_espacios_gestionados"), /permission denied/i);

  await db.exec("begin");
  await db.query("insert into public.partners_espacios_gestionados (campana_id, ubicacion, formato) values ($1, 'inicio', 'modal')", [retirada]);
  await db.exec("rollback");
  assert.equal(Number((await db.query("select count(*)::int as total from public.partners_espacios_gestionados where campana_id = $1 and ubicacion = 'inicio'", [retirada])).rows[0].total), 0);
});

test("un fallo de la migración no deja la tabla de espacios creada", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = await preparar(PGlite, { selector: false });
  await db.exec("update storage.buckets set public = true where id = 'enflora-publicidad'");
  await assert.rejects(() => db.exec(leer("publicidad-selector.sql")));
  try {
    await db.exec("rollback");
  } catch {
    // La transacción ya quedó cerrada por el propio commit fallido.
  }
  assert.equal((await db.query("select to_regclass('public.partners_espacios_gestionados') as nombre")).rows[0].nombre, null);
  assert.equal((await db.query("select to_regprocedure('public.listar_candidatos_publicidad()') as nombre")).rows[0].nombre, null);
});
