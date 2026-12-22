import {
  argumentosGuardarPiezas,
  cabeJsonPiezas,
  mensajePartners,
  validarGuardadoPiezas,
} from "@/lib/admin/partners-reglas";
import { tipoPorFirma } from "@/lib/fotos";
import {
  clasificarImagenComercio,
  esIdComercio,
  referenciaCoincide,
} from "@/lib/publicidad/comercio-imagenes";
import {
  clasificarImagenPublicidad,
  limiteBytesPublicidad,
  referenciaPublicidad,
  rutaPublicidad,
  rutaPublicidadValida,
  validarArchivoPublicidad,
} from "@/lib/publicidad/reglas";

const MENSAJE_LECTURA = "No se pudieron leer las piezas. No se guardó nada.";
const MENSAJE_VACIO = "Para retirar todas las piezas tenés que confirmarlo. No se guardó una lista vacía.";
const MENSAJE_LARGO = "El conjunto de piezas supera los 4000 caracteres que acepta el guardado. Acortá los enlaces o usá menos texto.";
const MENSAJE_STORAGE = "No se pudo guardar la imagen. La campaña no cambió.";
const MENSAJE_INCERTIDUMBRE = "No se pudo confirmar el guardado. No se borró ninguna imagen. Recargá la campaña antes de reintentar.";

function error(texto, extra = {}) {
  return { ok: false, error: texto, conservar: true, ...extra };
}

export async function incorporarArchivoPublicidad({ campanaId, formato, nombre, mime, bytes, origen, almacen, cantidad }) {
  if (cantidad >= 3) return error("Ya hay 3 piezas. No se agregó otra.", { conservar: false });
  const validado = validarArchivoPublicidad({ nombre, mime, bytes, formato });
  if (!validado.ok) return { ok: false, error: validado.error, conservar: false };
  const ruta = rutaPublicidad(campanaId, crypto.randomUUID(), validado.extension);
  if (!rutaPublicidadValida(ruta, campanaId)) return error("No se pudo preparar la ruta de la imagen.", { conservar: false });
  const subida = await almacen.subir(ruta, bytes, validado.tipo);
  if (!subida?.ok) return { ok: false, error: subida?.error || MENSAJE_STORAGE, falloStorage: true, conservar: false };
  let firma;
  try {
    firma = await almacen.firmar(ruta);
  } catch {
    firma = { ok: false };
  }
  if (!firma?.ok || !firma.url || firma.url.includes("blob:") || /^data:/i.test(firma.url)) {
    await almacen.borrar([ruta]);
    return { ok: false, error: "La imagen se subió, pero no se pudo preparar la vista previa. Se descartó el archivo nuevo.", conservar: false };
  }
  return {
    ok: true,
    imagenUrl: referenciaPublicidad(origen, ruta),
    vista: firma.url,
    ruta,
  };
}

export function rutasGestionadas(piezas, campanaId) {
  const rutas = [];
  for (const pieza of piezas) {
    const clase = clasificarImagenPublicidad(pieza.imagen_url || pieza.imagen || "", campanaId);
    if (clase?.tipo === "gestionada") rutas.push(clase.ruta);
  }
  return rutas;
}

export function rutasSinReferencia(candidatas, vigentes) {
  const usadas = new Set(vigentes);
  return [...new Set(candidatas.filter((ruta) => ruta && !usadas.has(ruta)))];
}

async function pesoPermitido(almacen, pieza, campanaId) {
  const clase = clasificarImagenPublicidad(pieza.imagen, campanaId);
  if (!clase) return "Hay una imagen que no se puede guardar. Usá https o volvé a subir el archivo.";
  if (clase.tipo === "externa") return "";
  let origen = "";
  try {
    origen = almacen?.origen ? new URL(almacen.origen).origin : "";
  } catch {
    origen = "";
  }
  const esperada = referenciaPublicidad(origen, clase.ruta);
  if (!almacen?.origen || clase.url.toLowerCase() !== esperada.toLowerCase()) {
    return "La imagen no pertenece al almacenamiento de esta campaña.";
  }
  const info = await almacen.info(clase.ruta);
  if (!info?.ok || !Number.isInteger(info.bytes)) return "No se pudo comprobar una imagen recién cargada. No se guardó nada.";
  if (info.bytes > limiteBytesPublicidad(pieza.formato)) {
    return pieza.formato === "banner"
      ? "Un banner supera 1 MiB. Elegí un archivo más liviano o cambialo de formato."
      : "Una imagen supera el máximo de 2 MiB.";
  }
  return "";
}

export async function ejecutarGuardadoPiezas({ entrada, leer, guardar, almacen }) {
  if (entrada?.lecturaOk !== true) return error(MENSAJE_LECTURA);
  if (!Array.isArray(entrada.piezas)) return error(MENSAJE_LECTURA);
  if (entrada.piezas.length === 0 && entrada.confirmarRetiro !== true) return error(MENSAJE_VACIO);
  const validado = validarGuardadoPiezas({
    campana: entrada.campana,
    version: entrada.version,
    tipo: entrada.tipo,
    piezas: entrada.piezas,
  });
  if (!validado.ok) return error(validado.error || mensajePartners("consulta"));
  if (!cabeJsonPiezas(validado)) return error(MENSAJE_LARGO);
  if (argumentosGuardarPiezas("00000000-0000-4000-8000-000000000001", validado).p_piezas.length > 4000) return error(MENSAJE_LARGO);

  let lectura;
  try {
    lectura = await leer();
  } catch {
    return error(MENSAJE_INCERTIDUMBRE, { incierto: true });
  }
  if (!lectura?.ok) return error(MENSAJE_LECTURA);

  for (const pieza of validado.piezas) {
    const mensaje = await pesoPermitido(almacen, pieza, validado.campana);
    if (mensaje) return error(mensaje);
  }

  let resultado;
  try {
    resultado = await guardar(validado);
  } catch {
    return error(MENSAJE_INCERTIDUMBRE, { incierto: true });
  }
  if (!resultado?.ok) {
    if (resultado.estado === "conflicto") {
      return error(mensajePartners("conflicto"), { estado: "conflicto" });
    }
    const vigentes = rutasGestionadas(lectura.ficha?.piezas || [], validado.campana);
    const huerfanas = rutasSinReferencia(entrada.subidas || [], vigentes).filter((ruta) => rutaPublicidadValida(ruta, validado.campana));
    if (huerfanas.length) {
      try {
        const limpieza = await almacen.borrar(huerfanas);
        if (!limpieza?.ok) return error(MENSAJE_INCERTIDUMBRE, { incierto: true });
      } catch {
        return error(MENSAJE_INCERTIDUMBRE, { incierto: true });
      }
    }
    const base = resultado.error || mensajePartners("error");
    const aviso = huerfanas.length ? `${base} Los archivos nuevos de este intento se descartaron. Elegilos de nuevo.` : base;
    return error(aviso, { estado: resultado.estado || "error", retiradas: huerfanas });
  }

  const vigentes = rutasGestionadas(resultado.ficha?.piezas || entrada.piezas, validado.campana);
  const anteriores = rutasGestionadas(lectura.ficha?.piezas || [], validado.campana);
  const sobrantes = rutasSinReferencia([...(entrada.subidas || []), ...anteriores], vigentes).filter((ruta) => rutaPublicidadValida(ruta, validado.campana));
  let aviso = "";
  if (sobrantes.length) {
    const limpieza = await almacen.borrar(sobrantes);
    if (!limpieza?.ok) aviso = "Las piezas quedaron guardadas. Un archivo reemplazado no se pudo retirar todavía.";
  }
  return { ok: true, ficha: resultado.ficha, aviso, conservar: false };
}

function nombreDesdeTipo(tipo) {
  if (tipo === "image/png") return "banner.png";
  if (tipo === "image/webp") return "banner.webp";
  return "banner.jpg";
}

function urlFirmaDelAlmacen(url, origen) {
  try {
    const parsed = new URL(url);
    const base = new URL(origen);
    return parsed.origin === base.origin && parsed.pathname.includes("/enflora-publicidad/");
  } catch {
    return false;
  }
}

async function leerBytesBannerComercio(almacen, ruta, origen) {
  if (typeof almacen?.descargar === "function") {
    try {
      const descarga = await almacen.descargar(ruta);
      if (descarga?.ok && descarga.bytes) return descarga;
    } catch {
      // Sigue con la vista firmada de un solo uso.
    }
  }
  if (typeof almacen?.firmar !== "function") return { ok: false };
  let firma;
  try {
    firma = await almacen.firmar(ruta);
  } catch {
    return { ok: false };
  }
  if (!firma?.ok || !firma.url || !urlFirmaDelAlmacen(firma.url, origen || almacen.origen)) {
    return { ok: false };
  }
  try {
    const respuesta = await fetch(firma.url);
    if (!respuesta.ok) return { ok: false };
    const bytes = new Uint8Array(await respuesta.arrayBuffer());
    if (!bytes.length) return { ok: false };
    return { ok: true, bytes, tipo: String(respuesta.headers.get("content-type") || "").split(";")[0] };
  } catch {
    return { ok: false };
  }
}

/**
 * Copia el banner del comercio a la carpeta de la campaña.
 * No borra ni modifica el archivo original. No acepta una ruta enviada por el cliente.
 */
export async function copiarBannerComercioACampana({
  campanaId,
  comercioId,
  formato,
  cantidad,
  origen,
  almacen,
  leerCampana,
  leerComercio,
}) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(campanaId || ""))) {
    return error("No se pudo identificar la campaña.", { conservar: false });
  }
  if (!esIdComercio(comercioId)) return error("Elegí el comercio de esta campaña.", { conservar: false });
  if (formato !== "banner") return error("El banner del comercio solo se usa en anuncios horizontales.", { conservar: false });
  if (cantidad > 3) return error("Ya hay 3 anuncios. No se agregó otro.", { conservar: false });

  let campana;
  let comercio;
  try {
    campana = await leerCampana();
    comercio = await leerComercio();
  } catch {
    return error("No se pudo leer el comercio. No se copió ninguna imagen.", { conservar: false });
  }
  if (!campana?.ok || String(campana.ficha?.id || "") !== String(campanaId)) {
    return error("No se pudo leer la campaña. No se copió ninguna imagen.", { conservar: false });
  }
  if (String(campana.ficha?.comercio_id || "") !== String(comercioId)) {
    return error("Ese comercio no pertenece a esta campaña.", { conservar: false });
  }
  if (!comercio?.ok || String(comercio.ficha?.id || "") !== String(comercioId)) {
    return error("No se pudo leer el comercio. No se copió ninguna imagen.", { conservar: false });
  }

  const banner = String(comercio.ficha.banner_url || "");
  const clase = clasificarImagenComercio(banner, comercioId, "banner");
  if (!clase || clase.tipo === "vacia") {
    return error("Este comercio todavía no tiene un banner cargado.", { conservar: false });
  }
  if (clase.tipo === "externa") {
    return {
      ok: true,
      imagenUrl: clase.url,
      vista: clase.url,
      ruta: "",
      enlace: String(comercio.ficha.banner_enlace || comercio.ficha.sitio_web || ""),
    };
  }
  if (clase.tipo !== "gestionada" || !referenciaCoincide(origen || almacen?.origen, clase)) {
    return error("El banner de este comercio no se puede reutilizar.", { conservar: false });
  }
  if (typeof almacen?.descargar !== "function" && typeof almacen?.firmar !== "function") {
    return error("Falta configurar el almacenamiento de publicidad.", { conservar: false });
  }

  const descarga = await leerBytesBannerComercio(almacen, clase.ruta, origen || almacen?.origen);
  if (!descarga?.ok || !descarga.bytes) {
    return error("No se pudo leer el banner del comercio. La imagen original no se modificó.", { conservar: false });
  }
  const tipo = tipoPorFirma(descarga.bytes) || descarga.tipo;
  const validado = validarArchivoPublicidad({
    nombre: nombreDesdeTipo(tipo),
    mime: tipo,
    bytes: descarga.bytes,
    formato: "banner",
  });
  if (!validado.ok) return { ok: false, error: validado.error, conservar: false };

  const subida = await incorporarArchivoPublicidad({
    campanaId,
    formato: "banner",
    nombre: nombreDesdeTipo(validado.tipo),
    mime: validado.tipo,
    bytes: descarga.bytes,
    origen,
    almacen,
    cantidad: 0,
  });
  if (!subida.ok) return subida;
  return {
    ...subida,
    enlace: String(comercio.ficha.banner_enlace || comercio.ficha.sitio_web || ""),
  };
}

export async function ejecutarDescartePiezas({ campanaId, subidas, leer, almacen }) {
  let lectura;
  try {
    lectura = await leer();
  } catch {
    return { ok: false, error: MENSAJE_INCERTIDUMBRE, incierto: true };
  }
  if (!lectura?.ok) return { ok: false, error: "No se pudo comprobar la campaña. No se borró ninguna imagen.", incierto: true };
  const vigentes = rutasGestionadas(lectura.ficha?.piezas || [], campanaId);
  const huerfanas = rutasSinReferencia(subidas || [], vigentes).filter((ruta) => rutaPublicidadValida(ruta, campanaId));
  if (!huerfanas.length) return { ok: true, borradas: [] };
  const limpieza = await almacen.borrar(huerfanas);
  if (!limpieza?.ok) return { ok: false, error: "No se pudieron retirar los archivos nuevos. La campaña no cambió." };
  return { ok: true, borradas: huerfanas };
}
