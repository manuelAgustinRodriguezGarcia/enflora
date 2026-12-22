import Link from "next/link";
import { ListaEntrada } from "@/componentes/lista-entrada";
import { PillProduccion } from "@/componentes/pill-produccion";
import { PortadaUnidad } from "@/componentes/portada-unidad";
import { PillPlantas } from "@/componentes/resumen-configuracion";
import { textoPeriodoTarjeta } from "@/lib/generaciones-cultivo";
import { etiquetaTipoUnidad } from "@/lib/unidades";

export function ListaUnidadesEspacio({ espacioId, unidades, tarjetas, portadas, cantidades }) {
  const lista = Array.isArray(tarjetas) && tarjetas.length ? tarjetas : unidades || [];
  if (!lista.length) return null;

  return (
    <ListaEntrada className="lista lista--unidades">
      {lista.map((item) => {
        const unidadId = item.unidadId || item.id;
        const clave = item.clave || unidadId;
        const cantidad = item.cantidad ?? cantidades?.[unidadId] ?? 0;
        const href = item.href || `/cultivos/${espacioId}/unidades/${unidadId}`;
        const periodo = textoPeriodoTarjeta(item);

        return (
          <li key={clave}>
            <Link className="tarjeta tarjeta--unidad" href={href}>
              <PortadaUnidad
                url={portadas.get(unidadId)?.miniatura || ""}
                className="tarjeta__portada"
              />
              <div className="tarjeta__info">
                <div className="tarjeta__cabecera">
                  <span className="tarjeta__nombre">{item.nombre}</span>
                  <span className="tarjeta__tipo">
                    {etiquetaTipoUnidad(item.tipo, item.tipo_personalizado)}
                  </span>
                </div>
                <div className="tarjeta__metricas tarjeta__metricas--pills">
                  {item.finalizado ? <PillProduccion gramos={item.produccionGramos} /> : null}
                  <PillPlantas cantidad={cantidad} mostrarCero />
                </div>
                {periodo ? <span className="tarjeta__periodo">{periodo}</span> : null}
              </div>
            </Link>
          </li>
        );
      })}
    </ListaEntrada>
  );
}
