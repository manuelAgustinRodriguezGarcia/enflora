"use client";

import { useMemo, useState } from "react";
import { IndicadorEtapa } from "@/componentes/indicador-etapa";
import { ListaEntrada } from "@/componentes/lista-entrada";
import { Selector } from "@/componentes/selector";
import { etiquetaEtapaHistorial } from "@/lib/demo/historial/historial-demo";
import { esEtapa, esEtapaFinalizado, textosTarjetaHistorialEtapa } from "@/lib/etapas";

function rangoDias(etapa) {
  if (esEtapaFinalizado(etapa.etapa)) return "";
  if (etapa.diaInicio === null || etapa.diaInicio === undefined) return "";
  const inicio = Math.max(0, Number(etapa.diaInicio));
  if (etapa.diaFin === null) return `Desde el día ${inicio}`;
  return `Días ${inicio} a ${Math.max(0, Number(etapa.diaFin))}`;
}

export function HistorialEtapas({ historial }) {
  const grupos = historial.etapasPorPlanta;
  const [plantaId, setPlantaId] = useState(grupos?.[0]?.plantaId || "");
  const etapas = useMemo(() => {
    if (!grupos?.length) return historial.etapas || [];
    const grupo = grupos.find((item) => item.plantaId === plantaId) || grupos[0];
    return grupo?.etapas || [];
  }, [grupos, historial.etapas, plantaId]);

  if (!etapas.length) return null;

  return (
    <section className="historial-etapas" aria-labelledby="historial-etapas-titulo">
      <h2 id="historial-etapas-titulo">Etapas del cultivo</h2>
      {grupos?.length > 1 ? (
        <Selector
          etiqueta="Planta"
          id="historial-etapas-planta"
          className="historial-etapas__selector"
          valor={plantaId || grupos[0].plantaId}
          onChange={setPlantaId}
          opciones={grupos.map((grupo) => ({
            valor: grupo.plantaId,
            etiqueta: grupo.nombre || "Planta",
          }))}
        />
      ) : null}
      <ListaEntrada>
        {etapas.map((etapa) => {
          const clase = esEtapa(etapa.etapa)
            ? `tarjeta tarjeta--historial tarjeta--${etapa.etapa}`
            : "tarjeta tarjeta--historial";
          const origen =
            etapa.nombreOrigen && etapa.nombreOrigen !== etiquetaEtapaHistorial(etapa.etapa)
              ? `Registrada como «${etapa.nombreOrigen}»`
              : "";
          const textos = textosTarjetaHistorialEtapa({
            etapa: etapa.etapa,
            fechaInicio: etapa.fechaInicio,
            fechaFin: etapa.fechaFin,
            duracion: etapa.duracion,
            actual: Boolean(etapa.actual) && !esEtapaFinalizado(etapa.etapa),
          });
          const detalle = [rangoDias(etapa), origen].filter(Boolean).join(" · ");
          return (
            <li className={clase} key={etapa.id}>
              <IndicadorEtapa etapa={etapa.etapa} tamano="compacto" />
              <div className="tarjeta__historial-derecha">
                <span className="tarjeta__dias">{textos.principal}</span>
                {textos.periodo ? <span className="tarjeta__meta">{textos.periodo}</span> : null}
                {detalle ? <span className="tarjeta__meta">{detalle}</span> : null}
              </div>
            </li>
          );
        })}
      </ListaEntrada>
    </section>
  );
}
