import { tipoPorFirma } from "@/lib/fotos";
import { textoPrometeSinAnuncios } from "@/lib/promociones";

export const BUCKET_PUBLICIDAD = "enflora-publicidad";
export const MIB = 1024 * 1024;
export const LIMITE_BANNER = MIB;
export const LIMITE_PANTALLA = 2 * MIB;
export const SEGUNDOS_VISTA_PUBLICIDAD = 600;
export const MARCA_PUBLICIDAD = "/storage/v1/object/enflora-publicidad/";

const COMBINACIONES_PIEZA = Object.freeze({
  listado_cultivos: Object.freeze(["banner"]),
  inicio: Object.freeze(["banner", "modal"]),
  menu_mas: Object.freeze(["banner"]),
  intersticial: Object.freeze(["intersticial"]),
});

function urlHttps(valor, obligatoria = false) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (!limpio) return obligatoria ? null : "";
  if (limpio.length > 500 || !limpio.toLowerCase().startsWith("https://")) return null;
  if (limpio.includes("@") || limpio.includes("\\") || /\s/.test(limpio)) return null;
  try {
    const parsed = new URL(limpio);
    if (parsed.protocol !== "https:" || !parsed.hostname.includes(".")) return null;
  } catch {
    return null;
  }
  return limpio;
}

function combinacionPiezaPermitida(ubicacion, formato) {
  return Boolean(COMBINACIONES_PIEZA[ubicacion]?.includes(formato));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RUTA = /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(jpg|jpeg|png|webp)$/i;
const MIME = Object.freeze({
  "image/jpeg": Object.freeze(["jpg", "jpeg"]),
  "image/png": Object.freeze(["png"]),
  "image/webp": Object.freeze(["webp"]),
});

export const ETIQUETAS_UBICACION_PIEZA = Object.freeze({
  listado_cultivos: "Listado de cultivos",
  inicio: "Inicio",
  menu_mas: "Menú Más",
  intersticial: "Pantalla completa",
});

export const ETIQUETAS_FORMATO_PIEZA = Object.freeze({
  banner: "Banner horizontal",
  modal: "Modal promocional",
  intersticial: "Pantalla completa",
});

export function etiquetaUbicacionPieza(ubicacion) {
  return ETIQUETAS_UBICACION_PIEZA[ubicacion] || "Ubicación";
}

export function etiquetaFormatoPieza(formato) {
  return ETIQUETAS_FORMATO_PIEZA[formato] || "Formato";
}

export function formatosDeUbicacion(ubicacion) {
  return COMBINACIONES_PIEZA[ubicacion] || [];
}

export function limiteBytesPublicidad(formato) {
  if (formato === "banner") return LIMITE_BANNER;
  if (formato === "modal" || formato === "intersticial") return LIMITE_PANTALLA;
  return 0;
}

export function textoMedidaPieza(formato) {
  if (formato === "banner") return "Banner horizontal, relación 4:1. Una referencia útil es 1200 × 300 px, hasta 1 MiB. No se recorta ni se deforma.";
  if (formato === "modal") return "Modal como el de Inicio. Hasta 2 MiB. No se recorta ni se deforma.";
  if (formato === "intersticial") return "Pantalla completa, relación vertical 9:16. Una referencia útil es 1080 × 1920 px, hasta 2 MiB. No se recorta ni se deforma.";
  return "";
}

export function textoCapacidadPiezas(cantidad) {
  return `${cantidad} de 3 piezas`;
}

function extensionDeNombre(nombre) {
  const coincidencia = String(nombre || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  return coincidencia ? coincidencia[1] : "";
}

function fallo(error) {
  return { ok: false, error };
}

export function validarArchivoPublicidad({ nombre, mime, bytes, formato }) {
  const limite = limiteBytesPublicidad(formato);
  if (!limite) return fallo("Elegí una ubicación y un formato antes de subir la imagen.");
  const declarado = String(mime || "").toLowerCase();
  const extension = extensionDeNombre(nombre);
  if (!Object.hasOwn(MIME, declarado) || !MIME[declarado].includes(extension)) {
    return fallo("Solo se aceptan JPEG, PNG o WEBP. No se admiten SVG, HTML ni archivos ejecutables.");
  }
  if (!bytes || typeof bytes.length !== "number" || bytes.length < 12) return fallo("No se pudo leer el archivo.");
  if (bytes.length > limite) {
    const tope = formato === "banner" ? "1 MiB" : "2 MiB";
    return fallo(`El archivo supera el máximo de ${tope} para este formato.`);
  }
  const firma = tipoPorFirma(bytes);
  if (firma !== declarado) return fallo("El contenido del archivo no coincide con el tipo declarado.");
  const guardada = firma === "image/jpeg" ? "jpg" : extension;
  return { ok: true, tipo: firma, extension: guardada };
}

export function rutaPublicidad(campanaId, archivoId, extension) {
  return `${String(campanaId).toLowerCase()}/${String(archivoId).toLowerCase()}.${extension}`;
}

export function rutaPublicidadValida(ruta, campanaId) {
  const texto = String(ruta || "");
  if (!texto || texto.includes("..") || texto.includes("\\") || texto.includes("//") || texto.startsWith("/")) return false;
  const coincidencia = texto.match(RUTA);
  if (!coincidencia || !UUID.test(coincidencia[1]) || !UUID.test(coincidencia[2])) return false;
  if (campanaId && coincidencia[1].toLowerCase() !== String(campanaId).toLowerCase()) return false;
  return true;
}

export function referenciaPublicidad(origen, ruta) {
  const base = String(origen || "").replace(/\/+$/, "");
  return `${base}${MARCA_PUBLICIDAD}${ruta}`;
}

function caminoPublicidad(url) {
  const baja = url.toLowerCase();
  const corte = baja.search(/[?#]/);
  return corte < 0 ? baja : baja.slice(0, corte);
}

function referenciaGestionada(url) {
  const camino = caminoPublicidad(url);
  if (!camino.includes("/storage/v1/")) return false;
  return camino.includes("/enflora-publicidad/") || camino.endsWith("/enflora-publicidad");
}

export function clasificarImagenPublicidad(url, campanaId) {
  const crudo = typeof url === "string" ? url.trim() : "";
  if (!crudo || /^blob:/i.test(crudo) || /^data:/i.test(crudo)) return null;
  const limpio = urlHttps(crudo, true);
  if (!limpio) return null;
  if (!referenciaGestionada(limpio)) return { tipo: "externa", url: limpio, ruta: "" };
  const camino = caminoPublicidad(limpio);
  const baja = limpio.toLowerCase();
  if (
    limpio.includes("?")
    || limpio.includes("#")
    || camino.includes("/object/sign/")
    || camino.includes("/render/image/")
    || camino.includes("/object/public/")
    || camino.includes("/object/authenticated/")
    || baja.includes("token=")
  ) {
    return null;
  }
  const marca = baja.indexOf(MARCA_PUBLICIDAD);
  if (marca < 0) return null;
  const ruta = baja.slice(marca + MARCA_PUBLICIDAD.length);
  if (!rutaPublicidadValida(ruta, campanaId)) return null;
  return { tipo: "gestionada", url: limpio.slice(0, marca) + MARCA_PUBLICIDAD + ruta, ruta };
}

export function posicionLibre(piezas) {
  const usadas = new Set(piezas.map((pieza) => pieza.posicion));
  for (let posicion = 1; posicion <= 3; posicion += 1) {
    if (!usadas.has(posicion)) return posicion;
  }
  return 0;
}

export function moverPieza(piezas, indice, delta) {
  const destino = indice + delta;
  if (destino < 0 || destino >= piezas.length) return piezas;
  const copia = piezas.map((pieza) => ({ ...pieza }));
  const posicion = copia[indice].posicion;
  copia[indice].posicion = copia[destino].posicion;
  copia[destino].posicion = posicion;
  copia.sort((a, b) => a.posicion - b.posicion);
  return copia;
}

export function piezaDesdeUrl({ url, campanaId, piezas, tipo }) {
  if (piezas.length >= 3) return fallo("Ya hay 3 piezas. Retirá una para agregar otra.");
  const clase = clasificarImagenPublicidad(url, campanaId);
  if (!clase || clase.tipo !== "externa") return fallo("La URL tiene que ser https y no puede ser una vista previa temporal.");
  if (tipo !== "interna" && tipo !== "comercial" && tipo !== "beneficio" && tipo !== "") return fallo("Revisá el tipo de campaña.");
  const posicion = posicionLibre(piezas);
  return {
    ok: true,
    pieza: {
      id: "",
      posicion,
      imagen_url: clase.url,
      vista: clase.url,
      texto_alt: "",
      ubicacion: "listado_cultivos",
      formato: "banner",
      enlace: "",
      activa: true,
      ruta: "",
    },
  };
}

export function normalizarFormato(ubicacion, formato) {
  const permitidos = formatosDeUbicacion(ubicacion);
  if (permitidos.includes(formato)) return formato;
  return permitidos[0] || formato;
}

export function combinacionVisible(ubicacion, formato) {
  return combinacionPiezaPermitida(ubicacion, formato);
}

export function reconciliarPiezasRetiradas(piezas, iniciales, retiradas) {
  const bajas = new Set(Array.isArray(retiradas) ? retiradas : []);
  if (!bajas.size || !Array.isArray(piezas)) return piezas;
  return piezas.map((pieza) => {
    const clase = clasificarImagenPublicidad(pieza?.imagen_url || "", "");
    if (!clase || clase.tipo !== "gestionada" || !bajas.has(clase.ruta)) return pieza;
    const previa = (iniciales || []).find((item) => item.id && item.id === pieza.id);
    if (previa) return { ...pieza, imagen_url: previa.imagen_url, vista: previa.vista || previa.imagen_url };
    return { ...pieza, imagen_url: "", vista: "" };
  });
}

export function revisarPiezasLocales(piezas, campanaId) {
  if (!Array.isArray(piezas)) return "No se pudieron leer las piezas. No se guardó nada.";
  if (piezas.length > 3) return "Se pueden guardar hasta 3 piezas.";
  const posiciones = new Set();
  for (const pieza of piezas) {
    const alt = String(pieza?.texto_alt || "").trim();
    if (!alt) return "Cada pieza necesita un texto alternativo.";
    if (alt.length > 160) return "El texto alternativo puede tener hasta 160 caracteres.";
    if (textoPrometeSinAnuncios(alt)) return "El texto no puede prometer una experiencia sin publicidad.";
    if (!combinacionPiezaPermitida(pieza?.ubicacion, pieza?.formato)) return "Esa ubicación no admite el formato elegido.";
    if (posiciones.has(pieza?.posicion)) return "Hay dos piezas en la misma posición.";
    posiciones.add(pieza?.posicion);
    if (!clasificarImagenPublicidad(pieza?.imagen_url, campanaId)) return "Hay una imagen que no se puede usar. Volvé a subirla o pegá una URL https.";
  }
  return "";
}
