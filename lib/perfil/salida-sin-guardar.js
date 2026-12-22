export const CLAVE_SALIDA_PERFIL = "enflora-perfil-continuar-salida";
export const MARCA_GUARDIA_PERFIL = "enfloraPerfilGuardiaSalida";

function urlDesdeHref(href) {
  const limpio = String(href || "").trim();
  if (!limpio) return null;
  try {
    return new URL(limpio, "https://enflora.local");
  } catch {
    return null;
  }
}

export function esNavegacionSalidaPerfil(pathnameActual, href) {
  if (pathnameActual !== "/perfil") return false;
  const limpio = String(href || "").trim();
  if (!limpio || limpio.startsWith("#") || limpio.startsWith("mailto:") || limpio.startsWith("tel:")) {
    return false;
  }

  const url = urlDesdeHref(limpio);
  if (!url) return false;

  const esAbsoluta = /^https?:\/\//i.test(limpio);
  if (esAbsoluta && url.origin !== "https://enflora.local") {
    if (url.pathname === "/perfil" && !url.search) return false;
    return true;
  }

  if (url.pathname === "/perfil" && !url.search) return false;
  return true;
}

export function destinoNavegacionPerfil(href) {
  const limpio = String(href || "").trim();
  if (!limpio) return "";
  if (limpio.startsWith("/")) return limpio;

  const url = urlDesdeHref(limpio);
  if (!url) return limpio;
  if (/^https?:\/\//i.test(limpio) && url.origin !== "https://enflora.local") {
    return limpio;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function esDestinoExterno(href) {
  const limpio = String(href || "").trim();
  if (!/^https?:\/\//i.test(limpio)) return false;
  try {
    const url = new URL(limpio);
    if (typeof window !== "undefined" && url.origin === window.location.origin) return false;
    return url.origin !== "https://enflora.local";
  } catch {
    return false;
  }
}

export function guardarSalidaPerfilPendiente(salida) {
  try {
    sessionStorage.setItem(CLAVE_SALIDA_PERFIL, JSON.stringify(salida || {}));
  } catch {
    // sessionStorage puede no estar disponible.
  }
}

export function consumirSalidaPerfilPendiente() {
  try {
    const crudo = sessionStorage.getItem(CLAVE_SALIDA_PERFIL);
    if (!crudo) return null;
    sessionStorage.removeItem(CLAVE_SALIDA_PERFIL);
    const salida = JSON.parse(crudo);
    if (!salida || typeof salida !== "object") return null;
    return {
      href: typeof salida.href === "string" ? salida.href : "",
      porRetroceso: salida.porRetroceso === true,
    };
  } catch {
    return null;
  }
}

export function limpiarSalidaPerfilPendiente() {
  try {
    sessionStorage.removeItem(CLAVE_SALIDA_PERFIL);
  } catch {
    // sessionStorage puede no estar disponible.
  }
}
