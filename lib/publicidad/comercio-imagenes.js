import {
  MARCA_PUBLICIDAD,
  MIB,
  referenciaPublicidad,
  rutaPublicidadValida,
  validarArchivoPublicidad,
} from "@/lib/publicidad/reglas";

export const LIMITE_IMAGEN_COMERCIO = MIB;
export const ROLES_IMAGEN_COMERCIO = Object.freeze(["logo", "banner"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RUTA_COMERCIO = /^comercios\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/(logo|banner)\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.(jpg|jpeg|png|webp)$/i;

export function esIdComercio(valor) {
  return UUID.test(String(valor || ""));
}

export function esRolImagenComercio(rol) {
  return rol === "logo" || rol === "banner";
}

export function campoImagenComercio(rol) {
  switch (rol) {
    case "logo":
      return "logo_url";
    case "banner":
      return "banner_url";
    default: {
      const nunca = rol;
      throw new Error(`Rol de imagen no permitido: ${nunca}`);
    }
  }
}

export function textoMedidaComercio(rol) {
  switch (rol) {
    case "logo":
      return "Vista cuadrada. Una referencia útil es 512 × 512 px, hasta 1 MiB. Las medidas no son obligatorias: no se recorta ni se deforma.";
    case "banner":
      return "Vista horizontal 4:1. Una referencia útil es 1200 × 300 px, hasta 1 MiB. Las medidas no son obligatorias: no se recorta ni se deforma.";
    default: {
      const nunca = rol;
      throw new Error(`Rol de imagen no permitido: ${nunca}`);
    }
  }
}

export function textoAyudaImagenComercio(rol) {
  switch (rol) {
    case "logo":
      return "Aparece en el directorio público, junto al nombre del comercio. Es la marca del comercio, distinta de las piezas de una campaña.";
    case "banner":
      return "Puede mostrarse en el listado de cultivos cuando ninguna campaña de este comercio ocupa ese espacio. Las piezas de campaña se cargan en la campaña y tienen prioridad sobre este banner.";
    default: {
      const nunca = rol;
      throw new Error(`Rol de imagen no permitido: ${nunca}`);
    }
  }
}

export function validarArchivoComercio({ nombre, mime, bytes }) {
  const resultado = validarArchivoPublicidad({ nombre, mime, bytes, formato: "banner" });
  if (!resultado.ok && /ubicación|formato/i.test(resultado.error || "")) {
    return { ok: false, error: "Elegí un JPG, PNG o WEBP de hasta 1 MiB." };
  }
  return resultado;
}

export function rutaComercio(comercioId, rol, archivoId, extension) {
  return `comercios/${String(comercioId).toLowerCase()}/${rol}/${String(archivoId).toLowerCase()}.${extension}`;
}

export function rutaComercioValida(ruta, comercioId = "", rol = "") {
  const texto = String(ruta || "");
  if (!texto || texto.includes("..") || texto.includes("\\") || texto.includes("//") || texto.startsWith("/")) return false;
  const coincidencia = texto.match(RUTA_COMERCIO);
  if (!coincidencia || !UUID.test(coincidencia[1]) || !UUID.test(coincidencia[3])) return false;
  if (comercioId && coincidencia[1].toLowerCase() !== String(comercioId).toLowerCase()) return false;
  if (rol && coincidencia[2] !== rol) return false;
  return true;
}

export function rutaAlmacenPublicidadValida(ruta) {
  return rutaPublicidadValida(ruta) || rutaComercioValida(ruta);
}

function camino(url) {
  const baja = url.toLowerCase();
  const corte = baja.search(/[?#]/);
  return corte < 0 ? baja : baja.slice(0, corte);
}

export function esReferenciaAlmacenPublicidad(url) {
  const texto = typeof url === "string" ? url.trim() : "";
  if (!texto) return false;
  const via = camino(texto);
  if (!via.includes("/storage/v1/")) return false;
  return via.includes("/enflora-publicidad/") || via.endsWith("/enflora-publicidad");
}

function enlaceHttp(url) {
  if (typeof url !== "string") return null;
  const limpio = url.trim();
  if (!limpio) return null;
  try {
    const parsed = new URL(limpio);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function clasificarImagenComercio(url, comercioId = "", rol = "") {
  const crudo = typeof url === "string" ? url.trim() : "";
  if (!crudo) return { tipo: "vacia", url: "", ruta: "", rol: rol || "" };
  if (/^blob:/i.test(crudo) || /^data:/i.test(crudo)) return null;
  if (!esReferenciaAlmacenPublicidad(crudo)) {
    const externa = enlaceHttp(crudo);
    if (!externa) return null;
    return { tipo: "externa", url: externa, ruta: "", rol: rol || "" };
  }
  const via = camino(crudo);
  const baja = crudo.toLowerCase();
  if (
    crudo.includes("?")
    || crudo.includes("#")
    || via.includes("/object/sign/")
    || via.includes("/render/image/")
    || via.includes("/object/public/")
    || via.includes("/object/authenticated/")
    || baja.includes("token=")
  ) {
    return null;
  }
  const marca = baja.indexOf(MARCA_PUBLICIDAD);
  if (marca < 0) return null;
  const ruta = baja.slice(marca + MARCA_PUBLICIDAD.length);
  if (!rutaComercioValida(ruta, comercioId, rol)) return null;
  const rolRuta = ruta.split("/")[2];
  return {
    tipo: "gestionada",
    url: crudo.slice(0, marca) + MARCA_PUBLICIDAD + ruta,
    ruta,
    rol: rolRuta,
  };
}

export function comercioVisiblePublicamente(comercio, hoy) {
  const dia = typeof hoy === "string" ? hoy : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false;
  if (!comercio || comercio.activo !== true || comercio.aprobado !== true) return false;
  if (typeof comercio.fecha_inicio !== "string" || comercio.fecha_inicio > dia) return false;
  if (typeof comercio.fecha_fin === "string" && comercio.fecha_fin && comercio.fecha_fin < dia) return false;
  return true;
}

export function urlVisibleComercio(origen, comercio, rol) {
  if (!esRolImagenComercio(rol) || !comercio || typeof comercio !== "object") return "";
  const clase = clasificarImagenComercio(comercio[campoImagenComercio(rol)], comercio.id, rol);
  if (!clase || clase.tipo === "vacia") return "";
  if (clase.tipo === "externa") return clase.url;
  const base = String(origen || "").replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base) || !esIdComercio(comercio.id)) return "";
  return `${base}/api/publicidad/comercios/${String(comercio.id).toLowerCase()}/${rol}`;
}

export function referenciaCoincide(origen, clase) {
  if (!clase || clase.tipo !== "gestionada") return false;
  let base = "";
  try {
    base = new URL(origen).origin;
  } catch {
    return false;
  }
  return clase.url.toLowerCase() === referenciaPublicidad(base, clase.ruta).toLowerCase();
}
