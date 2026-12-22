import Link from "next/link";
import { Plus } from "lucide-react";
import { FiltroSelectorAdmin } from "@/componentes/admin/partners-filtros";
import { AvisoPartners, MarcoPartners, PaginacionPartners, TablaCampanas } from "@/componentes/admin/partners-marco";
import { leerCampanasAsistente } from "@/lib/admin/campana-carga";
import { LIMITE_PARTNERS, interpretarCampanas } from "@/lib/admin/partners-reglas";
import { credencialPartners } from "../acceso";

export const dynamic = "force-dynamic";
export const metadata = { title: "Campañas", robots: { index: false, follow: false } };

function enlace(consulta, offset) {
  const params = new URLSearchParams();
  if (consulta.estado !== "todos") params.set("estado", consulta.estado);
  if (offset) params.set("offset", String(offset));
  const texto = params.toString();
  return texto ? `/admin/partners/campanas?${texto}` : "/admin/partners/campanas";
}

export default async function PaginaCampanas({ searchParams }) {
  const parametros = await searchParams;
  const credencial = await credencialPartners();
  const interpretado = interpretarCampanas(parametros);
  const listado = interpretado.ok
    ? await leerCampanasAsistente(credencial, interpretado.consulta)
    : { ok: false, estado: "consulta", error: interpretado.error };
  const consulta = interpretado.ok ? interpretado.consulta : { estado: "todos", offset: 0 };
  const siguiente = listado.estado === "listo" && consulta.offset + listado.lista.filas.length < listado.lista.total
    ? enlace(consulta, consulta.offset + LIMITE_PARTNERS)
    : "";
  return (
    <MarcoPartners titulo="Campañas" intro="Creá, revisá y publicá campañas desde el asistente." aviso={AvisoPartners(listado)}>
      <p className="admin-planes__accion">
        <Link className="boton" href="/admin/partners/campanas/nueva">
          <Plus aria-hidden="true" />
          Nueva campaña
        </Link>
      </p>
      <form className="admin-planes__filtros" method="get">
        <FiltroSelectorAdmin
          id="campanas-estado"
          nombre="estado"
          etiqueta="Estado"
          valor={consulta.estado}
          opciones={[
            { valor: "todos", etiqueta: "Todos" },
            { valor: "borrador", etiqueta: "Borrador" },
            { valor: "programada", etiqueta: "Programada" },
            { valor: "activa", etiqueta: "Activa" },
            { valor: "pausada", etiqueta: "Pausada" },
            { valor: "finalizada", etiqueta: "Finalizada" },
          ]}
        />
        <button className="admin-dash__actualizar" type="submit">Filtrar</button>
      </form>
      {listado.estado === "listo" ? <TablaCampanas filas={listado.lista.filas} /> : null}
      <PaginacionPartners anterior={consulta.offset > 0 ? enlace(consulta, Math.max(0, consulta.offset - LIMITE_PARTNERS)) : ""} siguiente={siguiente} />
    </MarcoPartners>
  );
}
