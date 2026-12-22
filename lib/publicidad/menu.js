export const FRANJA_MENU_MS = 30 * 60 * 1000;

/** Tope controlado: la ficha de esqueje mide 145 caracteres. 200 cubre esa ruta y un segmento extra. */
export const SUPERFICIE_MENU_MAX = 200;

const RUTA_MENU = /^\/[A-Za-z0-9/_-]{0,199}$/;

export function superficieMenuValida(superficie) {
  if (typeof superficie !== "string") return false;
  if (superficie.length < 1 || superficie.length > SUPERFICIE_MENU_MAX) return false;
  if (superficie.includes("..") || superficie.includes("//") || superficie.includes("\\")) return false;
  return RUTA_MENU.test(superficie);
}

export function cuerpoMenuValido(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const claves = Object.keys(body);
  return claves.length === 1 && claves[0] === "superficie" && superficieMenuValida(body.superficie);
}

export function menuMasVisibleEnPantalla(entorno = globalThis) {
  const ventana = entorno?.window ?? entorno;
  const documento = entorno?.document;
  if (!ventana || typeof ventana.matchMedia !== "function") return false;
  if (documento && typeof documento.querySelector === "function") {
    const barra = documento.querySelector(".bottom-nav:not(.demo-nav)");
    const estilo = barra && typeof ventana.getComputedStyle === "function" ? ventana.getComputedStyle(barra) : null;
    if (estilo) return estilo.display !== "none";
    if (documento.querySelector(".app-sidebar") && ventana.matchMedia("(min-width: 64rem)").matches) return false;
  }
  return ventana.matchMedia("(min-width: 64rem)").matches !== true;
}

export function franjaMenu(ahora) {
  const momento = Number.isFinite(ahora) && ahora > 0 ? ahora : 0;
  return Math.floor(momento / FRANJA_MENU_MS);
}

export function guardarReservaMenu({ superficie, anuncio, sutil, ahora }) {
  const franja = franjaMenu(ahora);
  return {
    superficie,
    anuncio: anuncio || null,
    sutil: sutil === true,
    franja,
    expiraEn: (franja + 1) * FRANJA_MENU_MS,
  };
}

export function decidirReservaMenu(reserva, { superficie, ahora } = {}) {
  if (!reserva || reserva.superficie !== superficie) return { usar: false };
  if (!Number.isFinite(ahora) || ahora >= reserva.expiraEn || reserva.franja !== franjaMenu(ahora)) return { usar: false };
  return { usar: true, anuncio: reserva.anuncio || null, sutil: reserva.sutil === true };
}

export function precargarImagenMenu(url) {
  return new Promise((resolver) => {
    if (typeof url !== "string" || !url.startsWith("https://") || typeof Image !== "function") {
      resolver(false);
      return;
    }
    const imagen = new Image();
    let terminado = false;
    const terminar = (ok) => {
      if (terminado) return;
      terminado = true;
      resolver(ok);
    };
    imagen.onload = () => terminar(true);
    imagen.onerror = () => terminar(false);
    imagen.src = url;
    if (imagen.complete && imagen.naturalWidth > 0) terminar(true);
  });
}
