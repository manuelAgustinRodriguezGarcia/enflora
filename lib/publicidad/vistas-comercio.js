import "server-only";

import { headers } from "next/headers";
import { URL_SITIO } from "@/lib/seo";
import { urlVisibleComercio } from "@/lib/publicidad/comercio-imagenes";

export async function origenDePagina() {
  try {
    const lista = await headers();
    const host = String(lista.get("x-forwarded-host") || lista.get("host") || "");
    if (!/^[A-Za-z0-9.:-]+$/.test(host)) return URL_SITIO;
    const proto = lista.get("x-forwarded-proto") === "http" ? "http" : "https";
    return `${proto}://${host}`;
  } catch {
    return URL_SITIO;
  }
}

export function comerciosConLogoVisible(origen, comercios) {
  return (Array.isArray(comercios) ? comercios : []).map((comercio) => ({
    ...comercio,
    logo_url: urlVisibleComercio(origen, comercio, "logo"),
  }));
}
