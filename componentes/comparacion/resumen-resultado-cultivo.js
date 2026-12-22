import { EditarResultadoCultivo } from "@/componentes/comparacion/editar-resultado-cultivo";
import { IconoEtapa } from "@/componentes/icono-etapa";
import { SIN_DATOS } from "@/lib/comparacion-cultivos";
import { formatearFecha } from "@/lib/etapas";

export function ResumenResultadoCultivo({
  cierreId = "",
  fechaInicio = "",
  fechaFin = "",
  produccionGramos = null,
  observaciones = "",
  espacioId = "",
  unidadId = "",
}) {
  const tieneProduccion = produccionGramos != null && produccionGramos !== "";
  const produccion = tieneProduccion
    ? `${String(produccionGramos).replace(".", ",")} g`
    : SIN_DATOS;
  const fecha = fechaFin ? formatearFecha(fechaFin) : SIN_DATOS;
  const notas = String(observaciones || "").trim();

  return (
    <section className="comparacion__resultado comparacion__resultado--lectura">
      <header className="comparacion__resultado-cabecera">
        <div className="comparacion__resultado-identidad">
          <h2>Producción final</h2>
          <time
            className="comparacion__resultado-fecha"
            dateTime={fechaFin || undefined}
            aria-label={`Fecha de finalización ${fecha}`}
          >
            {fecha}
          </time>
        </div>
        {cierreId ? (
          <EditarResultadoCultivo
            cierreId={cierreId}
            fechaInicio={fechaInicio}
            fechaFin={fechaFin}
            produccionGramos={produccionGramos}
            observaciones={observaciones}
            espacioId={espacioId}
            unidadId={unidadId}
          />
        ) : null}
      </header>
      <div className="comparacion__resultado-cosecha">
        <span className="comparacion__resultado-icono" aria-hidden="true">
          <IconoEtapa etapa="finalizado" />
        </span>
        <p className="comparacion__resultado-gramos" aria-label={`Producción final ${produccion}`}>
          {produccion}
        </p>
      </div>
      {notas ? (
        <p className="comparacion__resultado-notas" aria-label={`Observaciones finales: ${notas}`}>
          {notas}
        </p>
      ) : null}
    </section>
  );
}
