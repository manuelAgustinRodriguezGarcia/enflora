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

export function FormularioAlmacenamiento({ consulta }) {
  const periodoInicial = consulta.periodo || "30";
  const desdeInicial = consulta.periodo === "personalizado" ? consulta.desdeDia : "";
  const hastaInicial = consulta.periodo === "personalizado" ? consulta.hastaDia : "";
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [desde, setDesde] = useState(desdeInicial);
  const [hasta, setHasta] = useState(hastaInicial);

  return (
    <form className="admin-planes__filtros" method="get" action="/admin/almacenamiento">
      <Selector
        id="almacenamiento-periodo"
        nombre="periodo"
        etiqueta="Período de archivos nuevos"
        valor={periodo}
        onChange={(siguiente) => setPeriodo(siguiente || periodoInicial)}
        opciones={PERIODOS}
        className="admin-almacenamiento__filtro-periodo"
      />
      <SelectorFecha
        id="almacenamiento-desde"
        etiqueta="Desde"
        nombre="desde"
        valor={desde}
        onChange={setDesde}
      />
      <SelectorFecha
        id="almacenamiento-hasta"
        etiqueta="Hasta"
        nombre="hasta"
        valor={hasta}
        onChange={setHasta}
        fechaMinima={desde}
      />
      <button className="admin-dash__actualizar" type="submit">
        Actualizar
      </button>
      <p className="admin-planes__contexto">
        El período cuenta archivos nuevos y bytes añadidos. La ocupación de arriba es la que hay ahora. Un día en cero
        no reconstruye la ocupación de ese día.
      </p>
    </form>
  );
}
