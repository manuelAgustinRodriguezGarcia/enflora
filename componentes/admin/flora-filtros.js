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

const OPERACIONES = [
  { valor: "todos", etiqueta: "Todas" },
  { valor: "chat", etiqueta: "Chat" },
  { valor: "chat_imagen", etiqueta: "Chat con imagen" },
];

export function FormularioFlora({ consulta }) {
  const periodoInicial = consulta.periodo || "30";
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [operacion, setOperacion] = useState(consulta.operacion || "todos");
  const [desde, setDesde] = useState(consulta.periodo === "personalizado" ? consulta.desdeDia : "");
  const [hasta, setHasta] = useState(consulta.periodo === "personalizado" ? consulta.hastaDia : "");

  return (
    <form className="admin-planes__filtros" method="get" action="/admin/flora">
      <Selector
        id="flora-periodo"
        nombre="periodo"
        etiqueta="Período"
        valor={periodo}
        onChange={(siguiente) => setPeriodo(siguiente || periodoInicial)}
        opciones={PERIODOS}
      />
      <label className="admin-planes__campo">
        <span>Modelo</span>
        <input
          type="text"
          name="modelo"
          defaultValue={consulta.modelo === "todos" ? "" : consulta.modelo}
          maxLength={64}
          placeholder="Todos"
          autoComplete="off"
        />
      </label>
      <Selector
        id="flora-operacion"
        nombre="operacion"
        etiqueta="Operación"
        valor={operacion}
        onChange={(siguiente) => setOperacion(siguiente || "todos")}
        opciones={OPERACIONES}
      />
      <SelectorFecha id="flora-desde" etiqueta="Desde" nombre="desde" valor={desde} onChange={setDesde} />
      <SelectorFecha
        id="flora-hasta"
        etiqueta="Hasta"
        nombre="hasta"
        valor={hasta}
        onChange={setHasta}
        fechaMinima={desde}
      />
      <button className="admin-dash__actualizar" type="submit">
        Aplicar filtros
      </button>
      <p className="admin-planes__contexto">
        Las cifras empiezan cuando la telemetría está activa. Un día en cero no reconstruye el uso anterior. El costo es
        una estimación con la tarifa guardada en cada solicitud. El importe facturado no está en esta base.
      </p>
    </form>
  );
}
