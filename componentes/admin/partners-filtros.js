"use client";

import { useState } from "react";
import { Selector } from "@/componentes/selector";
import { SelectorFecha } from "@/componentes/selector-fecha";

const PERIODOS = [
  { valor: "7", etiqueta: "Últimos 7 días" },
  { valor: "30", etiqueta: "Últimos 30 días" },
  { valor: "90", etiqueta: "Últimos 90 días" },
  { valor: "personalizado", etiqueta: "Período personalizado" },
];

export function FiltroSelectorAdmin({ id, nombre, etiqueta, valor, opciones, className = "" }) {
  const [actual, setActual] = useState(valor);

  return (
    <Selector
      id={id}
      nombre={nombre}
      etiqueta={etiqueta}
      valor={actual}
      onChange={(siguiente) => setActual(siguiente || valor)}
      opciones={opciones}
      className={className}
    />
  );
}

export function FiltrosPeriodoPartners({ periodo = "30", desde = "", hasta = "" }) {
  const [periodoActual, setPeriodoActual] = useState(periodo || "30");
  const [desdeActual, setDesdeActual] = useState(desde);
  const [hastaActual, setHastaActual] = useState(hasta);

  return (
    <form className="admin-planes__filtros" method="get">
      <Selector
        id="partners-periodo"
        nombre="periodo"
        etiqueta="Período de medición"
        valor={periodoActual}
        onChange={(siguiente) => setPeriodoActual(siguiente || "30")}
        opciones={PERIODOS}
      />
      <SelectorFecha
        id="partners-desde"
        etiqueta="Desde"
        nombre="desde"
        valor={desdeActual}
        onChange={setDesdeActual}
      />
      <SelectorFecha
        id="partners-hasta"
        etiqueta="Hasta"
        nombre="hasta"
        valor={hastaActual}
        onChange={setHastaActual}
        fechaMinima={desdeActual}
      />
      <button className="admin-dash__actualizar" type="submit">
        Actualizar
      </button>
    </form>
  );
}
