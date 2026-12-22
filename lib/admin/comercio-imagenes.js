import "server-only";

import {
  LIMITE_IMAGEN_COMERCIO,
  clasificarImagenComercio,
  esRolImagenComercio,
  referenciaCoincide,
  rutaComercio,
  rutaComercioValida,
  validarArchivoComercio,
} from "@/lib/publicidad/comercio-imagenes";
import { referenciaPublicidad } from "@/lib/publicidad/reglas";

const MENSAJE_LECTURA = "No se pudo leer el comercio. No se guardó nada.";
const MENSAJE_INCERTIDUMBRE = "No se pudo confirmar el guardado. No se borró ninguna imagen. Recargá el comercio antes de reintentar.";
const MENSAJE_IMAGEN = "La imagen no se puede usar. Subí un JPG, PNG o WEBP, o pegá una URL https. No se guardan enlaces temporales.";
const MENSAJE_AJENA = "La imagen no pertenece al almacenamiento de este comercio.";
const MENSAJE_PESO = "La imagen supera el máximo de 1 MiB.";
const MENSAJE_FALTA = "No se encontró la imagen cargada. Volvé a seleccionarla. No se guardó el cambio.";

function error(texto, extra = {}) {
  return { ok: false, error: texto, ...extra };
}

export function rutasGestionadasComercio(comercio) {
  if (!comercio?.id) return [];
  const rutas = [];
  for (const rol of ["logo", "banner"]) {
    const clase = clasificarImagenComercio(comercio[rol === "logo" ? "logo_url" : "banner_url"], comercio.id, rol);
    if (clase?.tipo === "gestionada") rutas.push(clase.ruta);
  }
  return rutas;
}

function rutasDeValores(id, logo, banner) {
  const rutas = [];
  for (const [rol, url] of [["logo", logo], ["banner", banner]]) {
    const clase = clasificarImagenComercio(url, id, rol);
    if (clase?.tipo === "gestionada") rutas.push(clase.ruta);
  }
  return rutas;
}

function propias(rutas, comercioId) {
  return [...new Set((rutas || []).filter((ruta) => rutaComercioValida(ruta, comercioId)))];
}

async function descartar(almacen, rutas) {
  if (!rutas.length) return { ok: true, borradas: [] };
  try {
    const limpieza = await almacen.borrar(rutas);
    if (!limpieza?.ok) return { ok: false, incierto: true };
    return { ok: true, borradas: rutas };
  } catch {
    return { ok: false, incierto: true };
  }
}

export async function incorporarArchivoComercio({ comercioId, rol, nombre, mime, bytes, origen, almacen }) {
  if (!esRolImagenComercio(rol)) return error("Elegí el logo o el banner del comercio.");
  const validado = validarArchivoComercio({ nombre, mime, bytes });
  if (!validado.ok) return { ok: false, error: validado.error };
  const ruta = rutaComercio(comercioId, rol, crypto.randomUUID(), validado.extension);
  if (!rutaComercioValida(ruta, comercioId, rol)) return error("No se pudo preparar la ruta de la imagen.");
  const subida = await almacen.subir(ruta, bytes, validado.tipo);
  if (!subida?.ok) return { ok: false, error: subida?.error || "No se pudo guardar la imagen. El comercio no cambió.", falloStorage: true };
  let firma;
  try {
    firma = await almacen.firmar(ruta);
  } catch {
    firma = { ok: false };
  }
  if (!firma?.ok || !firma.url || firma.url.includes("blob:") || /^data:/i.test(firma.url)) {
    await almacen.borrar([ruta]);
    return error("La imagen se subió, pero no se pudo preparar la vista previa. Se descartó el archivo nuevo.");
  }
  return {
    ok: true,
    imagenUrl: referenciaPublicidad(origen, ruta),
    vista: firma.url,
    ruta,
  };
}

async function afirmarGestionada(almacen, origen, clase) {
  if (!clase || clase.tipo === "vacia" || clase.tipo === "externa") return "";
  if (clase.tipo !== "gestionada") return MENSAJE_IMAGEN;
  if (!almacen?.origen || !referenciaCoincide(origen || almacen.origen, clase)) return MENSAJE_AJENA;
  const info = await almacen.info(clase.ruta);
  if (!info?.ok || !Number.isInteger(info.bytes)) return MENSAJE_FALTA;
  if (info.bytes > LIMITE_IMAGEN_COMERCIO) return MENSAJE_PESO;
  return "";
}

export async function prepararGuardadoComercio({ id, logo, banner, subidas, origen, almacen, leerPrevio, guardar }) {
  let lectura;
  try {
    lectura = await leerPrevio();
  } catch {
    return error(MENSAJE_INCERTIDUMBRE, { incierto: true });
  }
  if (!lectura?.ok || !lectura.ficha?.id) return error(MENSAJE_LECTURA);
  const previo = lectura.ficha;
  const anteriores = rutasGestionadasComercio(previo);
  const nuevas = rutasDeValores(id, logo, banner);
  const candidatas = propias(subidas, id);
  if ((anteriores.length || nuevas.length || candidatas.length) && typeof almacen?.borrar !== "function") {
    return error("Falta configurar el almacenamiento de publicidad.");
  }

  for (const [rol, url] of [["logo", logo], ["banner", banner]]) {
    const clase = clasificarImagenComercio(url, id, rol);
    if (!clase) return error(MENSAJE_IMAGEN);
    if (clase.tipo !== "gestionada") continue;
    let mensaje = "";
    try {
      mensaje = await afirmarGestionada(almacen, origen, clase);
    } catch {
      return error(MENSAJE_INCERTIDUMBRE, { incierto: true });
    }
    if (mensaje) {
      const huerfanas = candidatas.filter((ruta) => !anteriores.includes(ruta));
      const limpieza = await descartar(almacen, huerfanas);
      if (!limpieza.ok) return error(MENSAJE_INCERTIDUMBRE, { incierto: true });
      return error(mensaje);
    }
  }

  let resultado;
  try {
    resultado = await guardar();
  } catch {
    return error(MENSAJE_INCERTIDUMBRE, { incierto: true });
  }
  if (!resultado?.ok) {
    const huerfanas = candidatas.filter((ruta) => !anteriores.includes(ruta));
    const limpieza = await descartar(almacen, huerfanas);
    if (!limpieza.ok) return error(MENSAJE_INCERTIDUMBRE, { incierto: true });
    const base = resultado.error || "No se pudo guardar el comercio.";
    const aviso = huerfanas.length ? `${base} Los archivos nuevos de este intento se descartaron. Elegilos de nuevo.` : base;
    return error(aviso);
  }

  const vigentes = new Set(nuevas);
  const sobrantes = propias([...anteriores, ...candidatas], id).filter((ruta) => !vigentes.has(ruta));
  const limpieza = await descartar(almacen, sobrantes);
  if (!limpieza.ok) {
    return { ok: true, aviso: "El comercio quedó guardado. Una imagen anterior no se pudo retirar todavía." };
  }
  return { ok: true, aviso: "" };
}

export async function vistasAdminComercio(comercio, almacen) {
  async function vista(rol) {
    const clase = clasificarImagenComercio(comercio?.[rol === "logo" ? "logo_url" : "banner_url"], comercio?.id, rol);
    if (!clase || clase.tipo === "vacia") return "";
    if (clase.tipo === "externa") return clase.url;
    if (!almacen) return "";
    try {
      const firma = await almacen.firmar(clase.ruta);
      return firma?.ok ? firma.url : "";
    } catch {
      return "";
    }
  }
  const [logo, banner] = await Promise.all([vista("logo"), vista("banner")]);
  return { logo, banner };
}
