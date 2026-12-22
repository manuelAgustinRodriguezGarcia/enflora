"use client";

import { useState } from "react";
import { Selector } from "@/componentes/selector";
import { SelectorFecha } from "@/componentes/selector-fecha";
import { etiquetaAmbiente, textoPeriodo } from "@/componentes/admin/formato-planes";

const PERIODOS = [
  { valor: "7", etiqueta: "Últimos 7 días" },
  { valor: "30", etiqueta: "Últimos 30 días" },
  { valor: "90", etiqueta: "Últimos 90 días" },
  { valor: "personalizado", etiqueta: "Período personalizado" },
];

const PRODUCTOS = [
  { valor: "todos", etiqueta: "Todos los productos" },
  { valor: "plus", etiqueta: "Plus" },
  { valor: "pago_unico", etiqueta: "Pago único" },
];

const ESTADOS_OPERACION = [
  { valor: "todos", etiqueta: "Todos los estados" },
  { valor: "creada", etiqueta: "Creada" },
  { valor: "pendiente", etiqueta: "Pendiente" },
  { valor: "acreditado", etiqueta: "Acreditado" },
  { valor: "rechazado", etiqueta: "Rechazado" },
  { valor: "cancelado", etiqueta: "Cancelado" },
  { valor: "reembolsado", etiqueta: "Reembolsado" },
  { valor: "contracargo", etiqueta: "Contracargo" },
];

const AMBIENTES = [
  { valor: "produccion", etiqueta: "Producción" },
  { valor: "prueba", etiqueta: "Prueba" },
];

function aOpciones(lista) {
  return lista.map((item) => (Array.isArray(item) ? { valor: item[0], etiqueta: item[1] } : item));
}

export function FormularioPlanes({
  destino,
  consulta,
  variante,
  opcionesEstado = ESTADOS_OPERACION,
  nombreEstado = "estado",
  valorEstado = "todos",
}) {
  const conservaPeriodo = variante === "stock" || variante === "suscripciones" || variante === "licencias";
  const periodoInicial = consulta.periodo || "30";
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [ambiente, setAmbiente] = useState(consulta.ambiente || "produccion");
  const [producto, setProducto] = useState(consulta.producto || "todos");
  const [estado, setEstado] = useState(consulta.estado || "todos");
  const [estadoLista, setEstadoLista] = useState(valorEstado || "todos");
  const [desde, setDesde] = useState(consulta.periodo === "personalizado" ? consulta.desdeDia : "");
  const [hasta, setHasta] = useState(consulta.periodo === "personalizado" ? consulta.hastaDia : "");

  return (
    <form className="admin-planes__filtros" method="get" action={destino}>
      {conservaPeriodo ? <input type="hidden" name="periodo" value={consulta.periodo} /> : (
        <Selector
          id="planes-periodo"
          nombre="periodo"
          etiqueta="Período"
          valor={periodo}
          onChange={(siguiente) => setPeriodo(siguiente || periodoInicial)}
          opciones={PERIODOS}
        />
      )}
      {conservaPeriodo && consulta.periodo === "personalizado" ? (
        <>
          <input type="hidden" name="desde" value={consulta.desdeDia} />
          <input type="hidden" name="hasta" value={consulta.hastaDia} />
        </>
      ) : null}
      <Selector
        id="planes-ambiente"
        nombre="ambiente"
        etiqueta="Ambiente"
        valor={ambiente}
        onChange={(siguiente) => setAmbiente(siguiente || "produccion")}
        opciones={AMBIENTES}
      />
      {variante === "operaciones" ? (
        <Selector
          id="planes-producto"
          nombre="producto"
          etiqueta="Producto"
          valor={producto}
          onChange={(siguiente) => setProducto(siguiente || "todos")}
          opciones={PRODUCTOS}
        />
      ) : (
        <input type="hidden" name="producto" value={consulta.producto} />
      )}
      {variante === "operaciones" ? (
        <Selector
          id="planes-estado"
          nombre="estado"
          etiqueta="Estado"
          valor={estado}
          onChange={(siguiente) => setEstado(siguiente || "todos")}
          opciones={ESTADOS_OPERACION}
        />
      ) : (
        <input type="hidden" name="estado" value={consulta.estado} />
      )}
      {variante === "suscripciones" ? (
        <Selector
          id="planes-estado-suscripcion"
          nombre={nombreEstado}
          etiqueta="Estado"
          valor={estadoLista}
          onChange={(siguiente) => setEstadoLista(siguiente || "todos")}
          opciones={aOpciones(opcionesEstado)}
        />
      ) : (
        <input type="hidden" name="estado_suscripcion" value={consulta.estadoSuscripcion || "todos"} />
      )}
      {variante === "licencias" ? (
        <Selector
          id="planes-estado-licencia"
          nombre={nombreEstado}
          etiqueta="Estado"
          valor={estadoLista}
          onChange={(siguiente) => setEstadoLista(siguiente || "todos")}
          opciones={aOpciones(opcionesEstado)}
        />
      ) : (
        <input type="hidden" name="estado_licencia" value={consulta.estadoLicencia || "todos"} />
      )}
      {!conservaPeriodo ? (
        <>
          <SelectorFecha id="planes-desde" etiqueta="Desde" nombre="desde" valor={desde} onChange={setDesde} />
          <SelectorFecha
            id="planes-hasta"
            etiqueta="Hasta"
            nombre="hasta"
            valor={hasta}
            onChange={setHasta}
            fechaMinima={desde}
          />
        </>
      ) : null}
      <button className="admin-dash__actualizar" type="submit">
        Aplicar filtros
      </button>
      <p className="admin-planes__contexto">
        {conservaPeriodo
          ? `${etiquetaAmbiente(consulta.ambiente)}. Esta lista es el estado actual y no recorta por el período de ingresos.`
          : `${etiquetaAmbiente(consulta.ambiente)} · ${textoPeriodo(consulta.desdeDia, consulta.hastaDia)} · ARS. Los ingresos no mezclan prueba y producción.`}
      </p>
    </form>
  );
}
