import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { OcultarPrimerosPasos } from "@/componentes/inicio/ocultar-primeros-pasos";

function Barra({ porcentaje, etiqueta }) {
  return (
    <span
      className="primeros-pasos__barra"
      role="progressbar"
      aria-label={etiqueta}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={porcentaje}
    >
      <span className="primeros-pasos__relleno" style={{ width: `${porcentaje}%` }} />
    </span>
  );
}

function Marca({ hecha }) {
  if (hecha) {
    return (
      <span className="primeros-pasos__marca primeros-pasos__marca--hecha">
        <Check strokeWidth={2.5} aria-hidden="true" />
        <span className="primeros-pasos__sr">Completada</span>
      </span>
    );
  }

  return <span className="primeros-pasos__marca" aria-hidden="true" />;
}

export function PrimerosPasos({ datos }) {
  if (!datos || datos.oculto) return null;

  return (
    <section className="primeros-pasos" aria-labelledby="primeros-pasos-titulo" data-ayuda="primeros-pasos">
      <header className="primeros-pasos__cabecera">
        <div className="primeros-pasos__intro">
          <h2 id="primeros-pasos-titulo">Primeros pasos</h2>
          <p>
            {datos.completo
              ? "Ya creaste tu espacio, tus plantas, un registro y un recordatorio."
              : "Completá estas tareas para comenzar a usar Enflora."}
          </p>
        </div>
        {datos.completo ? null : <OcultarPrimerosPasos etiqueta="Ocultar" />}
      </header>

      {datos.completo ? <p className="primeros-pasos__logro">¡Completaste tus primeros pasos!</p> : null}

      <div className="primeros-pasos__resumen">
        <Barra porcentaje={datos.porcentaje} etiqueta="Progreso de primeros pasos" />
        <p>{datos.contador}</p>
      </div>

      <ol className="primeros-pasos__lista">
        {datos.tareas.map((tarea) => (
          <li key={tarea.id} className={tarea.hecha ? "primeros-pasos__item primeros-pasos__item--hecha" : "primeros-pasos__item"}>
            {tarea.hecha ? (
              <div className="primeros-pasos__tarea">
                <span className="primeros-pasos__texto">
                  <span className="primeros-pasos__titulo">{tarea.titulo}</span>
                  <Barra porcentaje={100} etiqueta={`${tarea.titulo}: completa`} />
                </span>
                <Marca hecha />
              </div>
            ) : (
              <Link className="primeros-pasos__tarea" href={tarea.href}>
                <span className="primeros-pasos__texto">
                  <span className="primeros-pasos__titulo">{tarea.titulo}</span>
                  <Barra porcentaje={0} etiqueta={`${tarea.titulo}: pendiente`} />
                </span>
                <Marca hecha={false} />
                <ChevronRight className="primeros-pasos__ir" strokeWidth={2.25} aria-hidden="true" />
              </Link>
            )}
          </li>
        ))}
      </ol>

      {datos.completo ? <OcultarPrimerosPasos etiqueta="Cerrar" /> : null}
    </section>
  );
}
