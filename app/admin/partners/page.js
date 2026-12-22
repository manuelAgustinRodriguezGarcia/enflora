import { FiltrosPeriodoPartners } from "@/componentes/admin/partners-filtros";
import { AvisoPartners, MarcoPartners, ResumenPartners } from "@/componentes/admin/partners-marco";
import { leerResumenPartners } from "@/lib/admin/partners";
import { interpretarPeriodoPartners } from "@/lib/admin/partners-reglas";
import { credencialPartners } from "./acceso";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Partners y publicidad",
  robots: { index: false, follow: false },
};

export default async function PaginaPartners({ searchParams }) {
  const parametros = await searchParams;
  const credencial = await credencialPartners();
  const interpretado = interpretarPeriodoPartners(parametros);
  const resumen = interpretado.ok
    ? await leerResumenPartners(credencial, interpretado.consulta)
    : { ok: false, estado: "consulta", error: interpretado.error };
  const periodo = interpretado.ok ? interpretado.consulta.periodo : "30";
  const desde = typeof parametros?.desde === "string" ? parametros.desde : "";
  const hasta = typeof parametros?.hasta === "string" ? parametros.hasta : "";
  return (
    <MarcoPartners
      titulo="Partners y publicidad"
      intro="Comercios, solicitudes y campañas. Los banners públicos siguen saliendo del directorio y del listado de cultivos, marcados como publicidad."
      aviso={AvisoPartners(resumen)}
    >
      <FiltrosPeriodoPartners periodo={periodo} desde={desde} hasta={hasta} />
      {resumen.estado === "listo" ? <ResumenPartners resumen={resumen.resumen} /> : null}
    </MarcoPartners>
  );
}
