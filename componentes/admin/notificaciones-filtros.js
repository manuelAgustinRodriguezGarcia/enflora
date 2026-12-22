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

const ESTADOS = [
  { valor: "todos", etiqueta: "Todos los estados" },
  { valor: "borrador", etiqueta: "Borrador" },
  { valor: "programada", etiqueta: "Programada" },
  { valor: "en_curso", etiqueta: "En curso" },
  { valor: "completada", etiqueta: "Completada" },
  { valor: "cancelada", etiqueta: "Cancelada" },
  { valor: "error", etiqueta: "Error" },
];

export function FormularioNotificaciones({ consulta }) {
  const periodoInicial = consulta.periodo || "30";
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [estado, setEstado] = useState(consulta.estado || "todos");
  const [desde, setDesde] = useState(consulta.periodo === "personalizado" ? consulta.desdeDia : "");
  const [hasta, setHasta] = useState(consulta.periodo === "personalizado" ? consulta.hastaDia : "");

  return (
    <form className="admin-planes__filtros" method="get" action="/admin/notificaciones">
      <Selector
        id="notificaciones-periodo"
        nombre="periodo"
        etiqueta="Período"
        valor={periodo}
        onChange={(siguiente) => setPeriodo(siguiente || periodoInicial)}
        opciones={PERIODOS}
      />
      <SelectorFecha
        id="notificaciones-desde"
        etiqueta="Desde"
        nombre="desde"
        valor={desde}
        onChange={setDesde}
      />
      <SelectorFecha
        id="notificaciones-hasta"
        etiqueta="Hasta"
        nombre="hasta"
        valor={hasta}
        onChange={setHasta}
        fechaMinima={desde}
      />
      <Selector
        id="notificaciones-estado"
        nombre="estado"
        etiqueta="Estado de campaña"
        valor={estado}
        onChange={(siguiente) => setEstado(siguiente || "todos")}
        opciones={ESTADOS}
      />
      <button className="admin-dash__actualizar" type="submit">
        Actualizar
      </button>
      <p className="admin-planes__contexto">
        Las suscripciones activas son las de ahora. El período filtra altas, envíos y campañas. Un día en cero es un día
        sin filas nuevas, no un historial reconstruido. Aceptado significa que el servicio push recibió el aviso.
      </p>
    </form>
  );
}
