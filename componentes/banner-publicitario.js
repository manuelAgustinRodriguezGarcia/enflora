import { PiezaPublicitaria } from "@/componentes/pieza-publicitaria";
import { destinoPromocion } from "@/lib/promociones";
import { elegirRotacion, enlaceExternoSeguro } from "@/lib/publicidad";

export function BannerPublicitario({ campañas = [], sutil = false }) {
  if (!Array.isArray(campañas) || campañas.length === 0) return null;

  const campaña = elegirRotacion(campañas);
  if (!campaña?.bannerUrl) return null;

  const enlace = campaña.tipo === "interna"
    ? destinoPromocion(campaña.enlace || "", { interno: true })
    : enlaceExternoSeguro(campaña.enlace);
  const externo = Boolean(enlace && !String(enlace).startsWith("/"));

  return (
    <PiezaPublicitaria
      campaña={campaña}
      sutil={sutil}
      enlace={enlace || ""}
      externo={externo}
    />
  );
}
