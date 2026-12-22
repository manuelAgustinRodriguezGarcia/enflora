"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CargaVista } from "@/componentes/carga-vista";
import { RecordarUnidadHistorial } from "@/componentes/recordar-unidad-historial";
import { SelectorUnidadHistorial, VistaHistorialCultivo } from "@/componentes/vista-historial-cultivo";
import { hrefHistorial } from "@/lib/historial-registros";

export function PaginaHistorialCultivo({
  unidades,
  filtros,
  mensajeFiltro = "",
  datosVista = null,
  geneticas = [],
  registroDestinoId = "",
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const unidadSeleccionada = filtros?.unidadId || "";
  const [unidadCargando, setUnidadCargando] = useState("");
  const cargandoUnidad = Boolean(unidadCargando) && unidadCargando !== unidadSeleccionada;

  function cambiarUnidad(valor) {
    if (!valor || valor === unidadSeleccionada) return;
    setUnidadCargando(valor);
    iniciar(() => {
      router.push(hrefHistorial({ unidadId: valor }));
    });
  }

  return (
    <>
      {unidadSeleccionada ? <RecordarUnidadHistorial unidadId={unidadSeleccionada} /> : null}
      <SelectorUnidadHistorial
        unidades={unidades}
        valor={unidadCargando || unidadSeleccionada}
        onChange={cambiarUnidad}
        pendiente={cargandoUnidad}
      />

      {cargandoUnidad ? <CargaVista etiqueta="Cargando historial" /> : null}

      {!cargandoUnidad && unidadSeleccionada && datosVista ? (
        <VistaHistorialCultivo
          key={[
            filtros.unidadId,
            filtros.plantaId || "",
            filtros.genetica || "",
            filtros.desde || "",
            filtros.hasta || "",
            (filtros.contenidos || []).join(","),
            filtros.sinContenido ? "vacio" : "contenido",
            registroDestinoId || "",
          ].join("|")}
          filtrosIniciales={filtros}
          mensajeFiltro={mensajeFiltro}
          geneticas={geneticas}
          registroDestinoId={registroDestinoId}
          {...datosVista}
        />
      ) : null}

      {!cargandoUnidad && unidadSeleccionada && !datosVista && mensajeFiltro ? (
        <p className="historial__error" role="alert">{mensajeFiltro}</p>
      ) : null}
    </>
  );
}
