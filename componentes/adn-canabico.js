import { EnlaceBoton } from "@/componentes/boton";
import { etiquetaEstadoHistorico, etiquetaGeneracion, TEXTO_AYUDA_ADN } from "@/lib/esquejes-adn";
import { formatearFecha } from "@/lib/etapas";

export function AdnCanabico({ arbol = [] }) {
  if (!arbol.length) return null;

  return (
    <details className="adn-canabico">
      <summary className="adn-canabico__resumen">ADN canábico</summary>
      <p className="adn-canabico__ayuda">{TEXTO_AYUDA_ADN}</p>
      <ol className="adn-canabico__arbol">
        {arbol.map((nodo, indice) => (
          <li
            key={`${nodo.plantaId || nodo.nombre}-${nodo.generacion}-${indice}`}
            className={`adn-canabico__nodo${nodo.actual ? " adn-canabico__nodo--actual" : ""}`}
          >
            <article className="adn-canabico__tarjeta">
              {nodo.fotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="adn-canabico__foto" src={nodo.fotoUrl} alt="" />
              ) : (
                <div className="adn-canabico__foto adn-canabico__foto--vacia" aria-hidden="true" />
              )}
              <div className="adn-canabico__datos">
                <p className="adn-canabico__generacion">{etiquetaGeneracion(nodo.generacion)}</p>
                <h3 className="adn-canabico__nombre">
                  {nodo.nombre}
                  {nodo.actual ? " (actual)" : ""}
                </h3>
                <p>Genética: {nodo.genetica || "—"}</p>
                <p>Inicio: {nodo.fechaInicio ? formatearFecha(nodo.fechaInicio) : "—"}</p>
                {nodo.fechaProcedencia ? <p>Procedencia: {formatearFecha(nodo.fechaProcedencia)}</p> : null}
                <p>
                  Origen: {[nodo.espacioNombre, nodo.unidadNombre].filter(Boolean).join(" · ") || "—"}
                </p>
                <p>Estado: {etiquetaEstadoHistorico(nodo.estado, nodo.disponible)}</p>
                {nodo.href ? (
                  <EnlaceBoton className="boton boton--secundario" href={nodo.href}>
                    Ver historial
                  </EnlaceBoton>
                ) : null}
              </div>
            </article>
          </li>
        ))}
      </ol>
    </details>
  );
}
