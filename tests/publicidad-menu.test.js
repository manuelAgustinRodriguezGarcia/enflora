import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { FRANJA_PUBLICIDAD_MS, audienciaDesdeHechos, elegirAnuncio } from "../lib/publicidad/espacios.js";
import {
  cuerpoMenuValido,
  decidirReservaMenu,
  FRANJA_MENU_MS,
  guardarReservaMenu,
  menuMasVisibleEnPantalla,
  precargarImagenMenu,
  SUPERFICIE_MENU_MAX,
  superficieMenuValida,
} from "../lib/publicidad/menu.js";
import { superficiePermitePublicidad } from "../lib/promociones.js";
import { avanzarImpresion, condicionesImpresion, ESPERA_IMPRESION_MS } from "../lib/publicidad/visibilidad.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const HOY = "2026-12-18";
const AHORA = new Date("2026-12-18T15:00:00.000Z");
const GRATUITO = audienciaDesdeHechos({ plusActivo: false, licenciaVigente: false });
const PLUS = audienciaDesdeHechos({ plusActivo: true, licenciaVigente: false });
const LICENCIA = audienciaDesdeHechos({ plusActivo: false, licenciaVigente: true });

function piezaMenu(id, imagen) {
  return {
    id,
    posicion: 1,
    imagenUrl: imagen,
    textoAlt: "Aviso del menú",
    ubicacion: "menu_mas",
    formato: "banner",
    enlace: "https://marca.example/menu",
    activa: true,
  };
}

function campana(id, comercioId, extra = {}) {
  return {
    id,
    comercioId,
    nombre: "Vivero",
    tipo: "comercial",
    formato: "banner",
    ubicacion: "listado_cultivos",
    piezaUrl: "",
    enlace: "https://marca.example/oferta",
    inicio: HOY,
    fin: "",
    estado: "activa",
    prioridad: 1,
    segmentos: ["gratuito", "plus", "licencia"],
    titulo: "Plantines",
    descripcion: "Una pieza",
    cta: "Ver",
    frecuenciaDias: 0,
    anunciarFuturos: false,
    esUpsellPlus: false,
    piezasPreparadas: true,
    comercioHabilitado: true,
    piezas: [piezaMenu(`${id.slice(0, 8)}-1111-4111-8111-111111111111`, `https://marca.example/${id.slice(0, 4)}.webp`)],
    ...extra,
  };
}

function elegir(audiencia, campanas, franja = 0) {
  return elegirAnuncio({
    campanas,
    espacio: { ubicacion: "menu_mas", formato: "banner" },
    audiencia,
    hoy: HOY,
    ahora: AHORA,
    semilla: franja * FRANJA_PUBLICIDAD_MS + 1,
    superficie: "/inicio",
  });
}

test("la franja del menú coincide con la del selector", () => {
  assert.equal(FRANJA_MENU_MS, FRANJA_PUBLICIDAD_MS);
});

test("menu_mas respeta gratuito, Plus y licencia, y no usa el banner del comercio", async () => {
  const aviso = campana("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  const upsell = campana("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "", {
    tipo: "interna",
    comercioId: "",
    nombre: "ENFLORA",
    esUpsellPlus: true,
    enlace: "/pagos/plus",
    segmentos: ["gratuito"],
    titulo: "Sumate",
    piezas: [piezaMenu("44444444-4444-4444-8444-444444444444", "https://marca.example/plus.webp")],
  });
  assert.equal((await elegir(GRATUITO, [aviso, upsell])).campanaId.length > 0, true);
  assert.equal((await elegir(PLUS, [upsell])), null);
  assert.equal((await elegir(LICENCIA, [aviso])).campanaId, aviso.id);
  assert.equal(await elegir(GRATUITO, [], 0), null);
});

test("la rotación del menú reparte campañas y después piezas", async () => {
  const primera = campana("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", {
    piezas: [
      piezaMenu("11111111-1111-4111-8111-111111111111", "https://marca.example/a1.webp"),
      { ...piezaMenu("22222222-2222-4222-8222-222222222222", "https://marca.example/a2.webp"), posicion: 2 },
    ],
  });
  const segunda = campana("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", {
    piezas: [piezaMenu("33333333-3333-4333-8333-333333333333", "https://marca.example/b.webp")],
  });
  const vistos = new Set();
  for (let franja = 0; franja < 4; franja += 1) {
    const anuncio = await elegir(GRATUITO, [primera, segunda], franja);
    vistos.add(`${anuncio.campanaId}:${anuncio.piezaId}`);
  }
  assert.equal(vistos.size, 3);
});

test("una impresión exige imagen, mitad visible, un segundo y la pestaña activa", () => {
  const base = { cargada: true, fallida: false, ratio: 1, documentoVisible: true, menuAbierto: true };
  assert.equal(condicionesImpresion({ ...base, cargada: false }), false);
  assert.equal(condicionesImpresion({ ...base, fallida: true }), false);
  assert.equal(condicionesImpresion({ ...base, ratio: 0 }), false);
  assert.equal(condicionesImpresion({ ...base, ratio: 0.49 }), false);
  assert.equal(condicionesImpresion({ ...base, documentoVisible: false }), false);
  assert.equal(condicionesImpresion({ ...base, menuAbierto: false }), false);
  assert.equal(condicionesImpresion(base), true);

  const inicio = 1_000;
  const arranque = avanzarImpresion({ inicio: null, contada: false }, inicio, true);
  assert.equal(arranque.lista, false);
  const corto = avanzarImpresion(arranque, inicio + ESPERA_IMPRESION_MS - 1, true);
  assert.equal(corto.lista, false);
  const listo = avanzarImpresion(corto, inicio + ESPERA_IMPRESION_MS, true);
  assert.equal(listo.lista, true);
  assert.equal(avanzarImpresion(listo, inicio + 5000, true).lista, false);
  assert.equal(avanzarImpresion(corto, inicio + 200, false).inicio, null);
});

test("abrir y cerrar el menú no vuelve a pedir la pieza dentro de la misma franja", () => {
  const ahora = 1_800_000;
  const reserva = guardarReservaMenu({
    superficie: "/inicio",
    anuncio: { campanaId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", bannerUrl: "https://marca.example/menu.webp" },
    sutil: false,
    ahora,
  });
  assert.equal(decidirReservaMenu(reserva, { superficie: "/inicio", ahora: ahora + 1000 }).usar, true);
  assert.equal(decidirReservaMenu(reserva, { superficie: "/flora", ahora: ahora + 1000 }).usar, false);
  assert.equal(decidirReservaMenu(reserva, { superficie: "/inicio", ahora: ahora + FRANJA_MENU_MS }).usar, false);
  assert.equal(decidirReservaMenu(null, { superficie: "/inicio", ahora }).usar, false);
});

test("el menú monta el banner solo abierto y no redibuja la barra", () => {
  const nav = fs.readFileSync(path.join(RAIZ, "componentes/bottom-nav.js"), "utf8");
  const menu = fs.readFileSync(path.join(RAIZ, "componentes/banner-menu-mas.js"), "utf8");
  const pieza = fs.readFileSync(path.join(RAIZ, "componentes/pieza-publicitaria.js"), "utf8");
  const ruta = fs.readFileSync(path.join(RAIZ, "app/api/publicidad/menu/route.js"), "utf8");
  assert.match(nav, /BannerMenuMas/);
  assert.match(nav, /bottom-nav__item--registro/);
  assert.match(nav, /aria-label="Secciones"/);
  assert.match(menu, /if \(!anuncio\?\.bannerUrl\) return null/);
  assert.match(nav, /decidirReservaMenu/);
  assert.match(nav, /alternarMenu/);
  assert.match(nav, /precargarImagenMenu/);
  assert.match(nav, /asegurarAvisoMenu/);
  assert.match(nav, /omitirAvisoTarde/);
  assert.equal(menu.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.match(pieza, /IntersectionObserver/);
  assert.match(pieza, /visibilitychange/);
  assert.match(pieza, /medirAlMontar=\{false\}/);
  assert.match(pieza, /naturalWidth/);
  assert.equal(/onLoad=\{\(\) => \{[\s\S]*medirCampana/.test(pieza), false);
  assert.equal(ruta.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.match(ruta, /menu_mas/);
  assert.match(ruta, /private, no-store/);
  assert.match(ruta, /cuerpoMenuValido/);
  assert.match(nav, /menuMasVisibleEnPantalla/);
});

const PLANTA = "/cultivos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/unidades/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/plantas/cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ESQUEJE = `${PLANTA}/esqueje`;

test("el menú acepta las fichas de planta y esqueje y rechaza superficies inválidas", () => {
  assert.equal(PLANTA.length, 137);
  assert.equal(ESQUEJE.length, 145);
  assert.equal(superficieMenuValida("/cultivos"), true);
  assert.equal(superficieMenuValida(PLANTA), true);
  assert.equal(superficieMenuValida(ESQUEJE), true);
  assert.equal(superficiePermitePublicidad(PLANTA), true);
  assert.equal(superficiePermitePublicidad(ESQUEJE), true);
  assert.equal(superficiePermitePublicidad(`${PLANTA}/editar`), false);
  assert.equal(cuerpoMenuValido({ superficie: PLANTA }), true);
  assert.equal(cuerpoMenuValido({ superficie: ESQUEJE }), true);
  assert.equal(superficieMenuValida(`/${"a".repeat(SUPERFICIE_MENU_MAX - 1)}`), true);
  assert.equal(superficieMenuValida(`/${"a".repeat(SUPERFICIE_MENU_MAX)}`), false);
  assert.equal(superficieMenuValida(""), false);
  assert.equal(superficieMenuValida("cultivos"), false);
  assert.equal(superficieMenuValida("/cultivos/../admin"), false);
  assert.equal(superficieMenuValida("/cultivos//plantas"), false);
  assert.equal(superficieMenuValida("/cultivos/planta?x=1"), false);
  assert.equal(superficieMenuValida("/cultivos/planta id"), false);
  assert.equal(cuerpoMenuValido({ superficie: PLANTA, extra: true }), false);
  assert.equal(cuerpoMenuValido(["/cultivos"]), false);
  assert.equal(cuerpoMenuValido(null), false);
});

test("el menú Más no pide publicidad cuando la barra inferior está oculta", () => {
  const escritorio = {
    matchMedia: (consulta) => ({ matches: consulta === "(min-width: 64rem)" }),
    getComputedStyle: () => ({ display: "none" }),
  };
  const mobile = {
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ display: "flex" }),
  };
  const documento = {
    querySelector: (selector) => (selector.includes("bottom-nav") || selector.includes("app-sidebar") ? {} : null),
  };
  assert.equal(menuMasVisibleEnPantalla({ window: escritorio, document: documento }), false);
  assert.equal(menuMasVisibleEnPantalla({ window: mobile, document: documento }), true);
  assert.equal(menuMasVisibleEnPantalla({}), false);
});

test("la precarga del menú exige una URL https y no inventa una imagen", async () => {
  assert.equal(await precargarImagenMenu(""), false);
  assert.equal(await precargarImagenMenu("http://marca.example/menu.webp"), false);
  assert.equal(await precargarImagenMenu("/local.webp"), false);
});
