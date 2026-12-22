"use client";

import { useState } from "react";
import { Selector } from "@/componentes/selector";
import { SelectorFecha } from "@/componentes/selector-fecha";

const PERIODOS = [
  { valor: "todos", etiqueta: "Desde enero de 2015" },
  { valor: "7", etiqueta: "Altas de los últimos 7 días" },
  { valor: "30", etiqueta: "Altas de los últimos 30 días" },
  { valor: "90", etiqueta: "Altas de los últimos 90 días" },
  { valor: "personalizado", etiqueta: "Rango de alta" },
];

const CONFIRMACIONES = [
  { valor: "todos", etiqueta: "Todas" },
  { valor: "confirmado", etiqueta: "Correo confirmado" },
  { valor: "sin_confirmar", etiqueta: "Sin confirmar" },
];

const PLANES_FILTRO = [
  { valor: "todos", etiqueta: "Todos los planes" },
  { valor: "gratuito", etiqueta: "Gratuito" },
  { valor: "plus", etiqueta: "Plus" },
  { valor: "licencia", etiqueta: "Licencia por cultivo" },
];

export function FormularioUsuarios({ consulta }) {
  const periodoInicial = consulta.periodo || "todos";
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [confirmacion, setConfirmacion] = useState(consulta.confirmacion || "todos");
  const [plan, setPlan] = useState(consulta.plan || "todos");
  const [desde, setDesde] = useState(consulta.periodo === "personalizado" ? consulta.desdeDia : "");
  const [hasta, setHasta] = useState(consulta.periodo === "personalizado" ? consulta.hastaDia : "");

  return (
    <form className="admin-planes__filtros" method="get" action="/admin/usuarios">
      <label className="admin-planes__campo">
        <span>Nombre o correo</span>
        <input type="search" name="q" defaultValue={consulta.busqueda} maxLength={80} autoComplete="off" />
      </label>
      <Selector
        id="usuarios-periodo"
        nombre="periodo"
        etiqueta="Fecha de alta"
        valor={periodo}
        onChange={(siguiente) => setPeriodo(siguiente || periodoInicial)}
        opciones={PERIODOS}
      />
      <Selector
        id="usuarios-confirmacion"
        nombre="confirmacion"
        etiqueta="Confirmación"
        valor={confirmacion}
        onChange={(siguiente) => setConfirmacion(siguiente || "todos")}
        opciones={CONFIRMACIONES}
      />
      <Selector
        id="usuarios-plan"
        nombre="plan"
        etiqueta="Plan"
        valor={plan}
        onChange={(siguiente) => setPlan(siguiente || "todos")}
        opciones={PLANES_FILTRO}
      />
      <SelectorFecha id="usuarios-desde" etiqueta="Desde" nombre="desde" valor={desde} onChange={setDesde} />
      <SelectorFecha
        id="usuarios-hasta"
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
        La última conexión es el último inicio de sesión. La última actividad es el
        registro de cultivo más reciente. El rango de fechas filtra la fecha de alta.
      </p>
    </form>
  );
}
