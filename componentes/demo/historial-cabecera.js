"use client";

import Image from "next/image";
import { IconoInstagram } from "@/componentes/iconos-ui";
import { IndicadorEtapa } from "@/componentes/indicador-etapa";
import { textoDiaCultivo, textoEstadoCultivo } from "@/lib/demo/historial/historial-demo";
import { formatearFecha } from "@/lib/etapas";
import { etiquetaTipoEspacio } from "@/lib/unidades";

const CREDITO_CULTIVO = {
  usuario: "@astutalaplanta",
  url: "https://www.instagram.com/astutalaplanta/",
};

export function HistorialCabecera({ historial, modoApp = false }) {
  const { cultivo, fechaCorte } = historial;
  const mostrarCredito = !modoApp && !historial.modoApp;

  return (
    <header className="historial-cabecera">
      <div className="historial-portada">
        {cultivo.portada ? (
          <Image
            src={cultivo.portada.url}
            alt={`Portada del cultivo ${cultivo.nombre}`}
            width={cultivo.portada.ancho}
            height={cultivo.portada.alto}
            unoptimized
            priority
            className="historial-portada__imagen"
          />
        ) : (
          <div className="historial-portada__vacia" aria-hidden="true" />
        )}
        <div className="historial-portada__velo" aria-hidden="true" />
        {cultivo.tipoEspacio === "interior" || cultivo.tipoEspacio === "exterior" ? (
          <span className={`historial-portada__tipo historial-portada__tipo--${cultivo.tipoEspacio}`}>
            {etiquetaTipoEspacio(cultivo.tipoEspacio)}
          </span>
        ) : null}
        <div className="historial-portada__texto">
          <h1 className="historial-portada__titulo">{cultivo.nombre}</h1>
          {cultivo.espacioNombre ? (
            <p className="historial-portada__espacio">{`en ${cultivo.espacioNombre}`}</p>
          ) : null}
          {mostrarCredito ? (
            <a
              className="historial-credito"
              href={CREDITO_CULTIVO.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <IconoInstagram className="historial-credito__icono" />
              <span>
                Planta de los amigos de <strong>{CREDITO_CULTIVO.usuario}</strong>
              </span>
            </a>
          ) : null}
          <div className="historial-portada__chips">
            {cultivo.estado === "finalizado" ? (
              <IndicadorEtapa etapa="finalizado" tamano="compacto" />
            ) : (
              <span className="historial-chip historial-chip--oscuro">{textoEstadoCultivo(cultivo.estado)}</span>
            )}
            <span className="historial-chip historial-chip--oscuro">{textoDiaCultivo(cultivo.diaActual)}</span>
          </div>
        </div>
      </div>
      <dl className="tarjeta historial-datos">
        <div className="historial-datos__item">
          <dt>Inicio</dt>
          <dd>{formatearFecha(cultivo.fechaInicio)}</dd>
        </div>
        <div className="historial-datos__item">
          <dt>Último registro</dt>
          <dd>{formatearFecha(fechaCorte)}</dd>
        </div>
        <div className="historial-datos__item">
          <dt>Método</dt>
          <dd>{cultivo.metodo || "—"}</dd>
        </div>
        <div className="historial-datos__item">
          <dt>Genética</dt>
          <dd>{cultivo.genetica || "—"}</dd>
        </div>
      </dl>
    </header>
  );
}
