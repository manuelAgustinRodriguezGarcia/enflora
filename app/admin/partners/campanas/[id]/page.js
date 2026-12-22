import { notFound } from "next/navigation";
import Link from "next/link";
import { AsistenteCampana } from "@/componentes/admin/asistente-campana";
import { BotonesCampana } from "@/componentes/admin/partners-formularios";
import { AvisoPartners, MarcoPartners, MetricasCampana, NotaMetricas } from "@/componentes/admin/partners-marco";
import { leerComerciosAsistente } from "@/lib/admin/campana-carga";
import { pasoCampanaValido } from "@/lib/publicidad/asistente-campana";
import { almacenPublicidad, leerDetalleCampana, leerMetricasCampana, leerPiezasPartners } from "@/lib/admin/partners";
import { vistasDePiezas } from "@/lib/admin/publicidad-almacen";
import { esUuid } from "@/lib/admin/reglas";
import { textoEntero } from "@/componentes/admin/formato-dashboard";
import { tasaClics } from "@/lib/admin/partners-reglas";
import { credencialPartners } from "../../acceso";

export const dynamic = "force-dynamic";
export const metadata = { title: "Campaña", robots: { index: false, follow: false } };

export default async function PaginaCampana({ params, searchParams }) {
  const { id } = await params;
  const parametros = await searchParams;
  if (!esUuid(id)) notFound();
  const credencial = await credencialPartners();
  const detalle = await leerDetalleCampana(credencial, id);
  if (detalle.estado === "no_encontrado") notFound();
  const campana = detalle.estado === "listo" ? detalle.ficha : null;
  const comercios = campana ? await leerComerciosAsistente(credencial) : { estado: "vacio", lista: { filas: [] } };
  const filas = comercios.estado === "listo" ? comercios.lista.filas : [];
  const comerciosFormulario = campana?.comercio_id && filas.some((fila) => fila.id === campana.comercio_id)
    ? filas
    : campana?.comercio_id
      ? [{ id: campana.comercio_id, nombre: campana.comercio, logoVista: "", bannerVista: "", estado_revision: "", plan: "", activo: false, aprobado: false }, ...filas]
      : filas;
  const lecturaPiezas = campana ? await leerPiezasPartners(credencial, id) : null;
  const piezasIniciales = lecturaPiezas?.ok ? await vistasDePiezas(lecturaPiezas.ficha, almacenPublicidad()) : [];
  const metricas = campana ? await leerMetricasCampana(credencial, id) : null;
  const tasa = campana ? tasaClics(campana.impresiones, campana.clics) : null;
  const paso = pasoCampanaValido(parametros?.paso);
  return (
    <MarcoPartners titulo="Campaña" intro="Editá la configuración, los anuncios y la publicación desde el mismo asistente." aviso={AvisoPartners(detalle)}>
      <p><Link href="/admin/partners/campanas">Volver a campañas</Link></p>
      {detalle.estado === "listo" ? (
        <>
          <p>
            Estado {campana.estado}. Impresiones {textoEntero(campana.impresiones)}. Clics {textoEntero(campana.clics)}.{" "}
            {tasa == null ? "Sin CTR porque no hay impresiones." : `CTR ${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(tasa * 100)} %.`}
            {Number.isInteger(campana.cierres) ? ` Cierres ${textoEntero(campana.cierres)}.` : ""}
            {campana.inicio ? ` Vigencia desde ${String(campana.inicio).slice(0, 10)}` : ""}
            {campana.fin ? ` hasta ${String(campana.fin).slice(0, 10)}` : ""}.
          </p>
          {metricas?.estado === "listo" ? <MetricasCampana metricas={metricas.metricas} vistas={piezasIniciales} /> : <NotaMetricas resultado={metricas} />}
          <BotonesCampana id={campana.id} estadoActual={campana.estado} />
          <AsistenteCampana
            campana={campana}
            comercios={comerciosFormulario}
            pasoInicial={paso}
            piezasIniciales={piezasIniciales}
            versionInicial={lecturaPiezas?.ok ? lecturaPiezas.ficha.version : 0}
            lecturaPiezasOk={lecturaPiezas?.ok === true}
            mensajeLectura={lecturaPiezas?.error || ""}
            origenPiezas={lecturaPiezas?.ok ? lecturaPiezas.ficha.origen : ""}
          />
        </>
      ) : null}
    </MarcoPartners>
  );
}
