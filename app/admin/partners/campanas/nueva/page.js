import { AsistenteCampana } from "@/componentes/admin/asistente-campana";
import { AvisoPartners, MarcoPartners } from "@/componentes/admin/partners-marco";
import { leerComerciosAsistente } from "@/lib/admin/campana-carga";
import { esUuid } from "@/lib/admin/reglas";
import { credencialPartners } from "../../acceso";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nueva campaña", robots: { index: false, follow: false } };

export default async function PaginaNuevaCampana({ searchParams }) {
  const parametros = await searchParams;
  const credencial = await credencialPartners();
  const comercios = await leerComerciosAsistente(credencial);
  const comercio = typeof parametros?.comercio === "string" && esUuid(parametros.comercio) ? parametros.comercio : "";
  return (
    <MarcoPartners titulo="Nueva campaña" intro="Tres pasos: configuración, anuncios y publicación." aviso={AvisoPartners(comercios)}>
      {comercios.estado === "listo" ? (
        <AsistenteCampana comercios={comercios.lista.filas} comercioInicial={comercio} />
      ) : null}
    </MarcoPartners>
  );
}
