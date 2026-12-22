"use client";

import { FileChartColumn, Images, PlantPot } from "lucide-react";
import { fechaCorta, fechaLarga, tarjetasResumen } from "@/lib/demo/historial/historial-demo";

function IconoCifra({ clave }) {
  switch (clave) {
    case "dias":
      return <FileChartColumn className="historial-cifra__icono" strokeWidth={1.75} aria-hidden="true" />;
    case "fotos":
      return <Images className="historial-cifra__icono" strokeWidth={1.75} aria-hidden="true" />;
    case "plantas":
      return <PlantPot className="historial-cifra__icono" strokeWidth={1.75} aria-hidden="true" />;
    default:
      return null;
  }
}

export function HistorialResumen({ historial, modoApp = false }) {
  const tarjetas = tarjetasResumen(historial);
  const { resumen, cultivo } = historial;
  const esApp = modoApp || historial.modoApp;

  return (
    <section className="historial-resumen" aria-labelledby="historial-resumen-titulo">
      <h2 id="historial-resumen-titulo" className="demo__sr">
        Resumen del cultivo
      </h2>
      <ul className="historial-cifras">
        {tarjetas.map((tarjeta) => (
          <li key={tarjeta.clave} className="tarjeta historial-cifra">
            <IconoCifra clave={tarjeta.clave} />
            <span className="historial-cifra__texto">
              <span className="historial-cifra__etiqueta">{tarjeta.etiqueta}</span>
              <span className="historial-cifra__valor">{tarjeta.valor}</span>
            </span>
          </li>
        ))}
      </ul>
      {esApp ? (
        resumen.rango.desde && resumen.rango.hasta ? (
          <p className="historial-resumen__alcance">
            Estadísticas del alcance seleccionado: registros del {fechaCorta(resumen.rango.desde)} al{" "}
            {fechaLarga(resumen.rango.hasta)}
            {cultivo.fechaInicio ? ` · inicio del cultivo ${fechaLarga(cultivo.fechaInicio)}` : ""}.
          </p>
        ) : (
          <p className="historial-resumen__alcance">Todavía no hay registros en este alcance.</p>
        )
      ) : (
        <div className="historial-narrativa">
          <p>
            <strong>{cultivo.nombre}</strong> es un cultivo real de {cultivo.genetica || "una genética"} en{" "}
            {cultivo.metodo || "hidroponía"}, registrado día a día por su cultivador con fotos, mediciones y notas.
            Lo mostramos tal como fue cargado, en modo lectura: podés recorrerlo, pero no editarlo.
          </p>
          <p className="demo__aviso">
            Los registros van del {fechaCorta(resumen.rango.desde)} al {fechaLarga(resumen.rango.hasta)}. El cultivo
            empezó el {fechaLarga(cultivo.fechaInicio)}; los primeros días no tuvieron registros digitales.
          </p>
        </div>
      )}
    </section>
  );
}
