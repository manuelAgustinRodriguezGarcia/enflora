"use client";

import { PiezaPublicitaria } from "@/componentes/pieza-publicitaria";
import { destinoPromocion } from "@/lib/promociones";

function enlaceVisible(anuncio) {
  if (!anuncio) return "";
  if (anuncio.tipo === "interna") return destinoPromocion(anuncio.enlace || "", { interno: true }) || "";
  const texto = typeof anuncio.enlace === "string" ? anuncio.enlace.trim() : "";
  if (!texto) return "";
  try {
    const url = new URL(texto);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.href;
  } catch {
    return "";
  }
}

export function BannerMenuMas({ anuncio = null, sutil = false }) {
  if (!anuncio?.bannerUrl) return null;
  const enlace = enlaceVisible(anuncio);
  const externo = Boolean(enlace && !enlace.startsWith("/"));
  return (
    <div className="bottom-nav__aviso">
      <PiezaPublicitaria campaña={anuncio} sutil={sutil} enlace={enlace} externo={externo} variante="menu" />
    </div>
  );
}
