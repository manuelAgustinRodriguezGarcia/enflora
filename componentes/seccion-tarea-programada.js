"use client";

import { useEffect, useRef, useState } from "react";
import { Boton } from "@/componentes/boton";
import { IconoNavegacion } from "@/componentes/icono-navegacion";
import { SelectorFecha } from "@/componentes/selector-fecha";
import { Aparecer } from "@/componentes/aparecer";
import { fechaHoy } from "@/lib/etapas";
import {
  etiquetaCuandoTareaAgendada,
  fechaMananaLocal,
  plantasIdsParaTarea,
} from "@/lib/tareas-programadas";

async function agendarTareaEnPantalla(formulario) {
  try {
    const respuesta = await fetch("/api/tareas/agendar", {
      method: "POST",
      body: formulario,
    });
    const datos = await respuesta.json().catch(() => null);
    if (!respuesta.ok) {
      return { error: datos?.error || "No se pudo agendar la tarea." };
    }
    return datos?.ok ? datos : { error: datos?.error || "No se pudo agendar la tarea." };
  } catch {
    return { error: "No se pudo agendar la tarea." };
  }
}

export function SeccionTareaProgramada({
  agendarTarea,
  unidadId = "",
  aplicaA = "plantas",
  plantasSeleccionadas = [],
  plantasUnidad = [],
  modoSeleccion = "unidad",
  deshabilitado = false,
}) {
  const hoy = fechaHoy();
  const [descripcion, setDescripcion] = useState("");
  const [fecha, setFecha] = useState(hoy);
  const [estado, setEstado] = useState(null);
  const [pendiente, setPendiente] = useState(false);
  const enviandoRef = useRef(false);

  useEffect(() => {
    if (!estado?.ok) return;
    // Tras agendar, se limpia el formulario de tarea sin tocar el registro principal.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- confirmación del servidor
    setDescripcion("");
    setFecha(hoy);
  }, [estado?.ok, hoy]);

  function armarDatos(fechaElegida) {
    const datos = new FormData();
    datos.set("unidad_id", unidadId);
    datos.set("descripcion", descripcion.trim());
    datos.set("fecha", fechaElegida);
    datos.set(
      "planta_ids",
      JSON.stringify(
        plantasIdsParaTarea({
          aplicaA,
          plantasSeleccionadas,
          plantasUnidad,
          modoSeleccion,
        })
      )
    );
    return datos;
  }

  async function enviar(fechaElegida) {
    if (!agendarTarea || !unidadId || pendiente || enviandoRef.current) return;
    if (!descripcion.trim()) return;
    enviandoRef.current = true;
    setPendiente(true);
    setEstado(null);
    const resultado = await agendarTareaEnPantalla(armarDatos(fechaElegida));
    setEstado(resultado);
    setPendiente(false);
    enviandoRef.current = false;
  }

  if (!agendarTarea) return null;

  const bloqueado = deshabilitado || pendiente || !unidadId;
  const sinTexto = bloqueado || !descripcion.trim();

  return (
    <section
      className="registro-crear__seccion registro-crear__tarea"
      aria-labelledby="tarea-programada-titulo"
    >
      <h2 id="tarea-programada-titulo" className="registro-crear__etiqueta">
        Tarea para otro día
      </h2>

      <div className="registro-crear__tarea-form">
        <label className="formulario__campo registro-crear__tarea-campo">
          <span className="registro-crear__sr">Tarea</span>
          <input
            type="text"
            value={descripcion}
            onChange={(evento) => setDescripcion(evento.target.value)}
            placeholder="Defoliación sobre OG Kush"
            maxLength={500}
            disabled={bloqueado}
            autoComplete="off"
          />
        </label>

        <div className="registro-crear__tarea-fecha-bloque">
          <label className="registro-crear__etiqueta registro-crear__etiqueta--campo" htmlFor="tarea-fecha">
            Fecha
          </label>
          <div
            className="registro-crear__tarea-fecha-fila"
            role="group"
            aria-label="Elegí una fecha o agendá para mañana"
          >
            <div className="registro-crear__tarea-fecha">
              <SelectorFecha
                id="tarea-fecha"
                valor={fecha}
                onChange={setFecha}
                fechaMinima={hoy}
                deshabilitado={bloqueado}
                sinIcono
              />
            </div>
            <span className="registro-crear__tarea-o" aria-hidden="true">o</span>
            <Boton
              type="button"
              className="registro-crear__tarea-manana"
              variante="secundario"
              disabled={sinTexto}
              onClick={() => enviar(fechaMananaLocal())}
            >
              Para mañana
            </Boton>
          </div>
        </div>

        <Boton
          type="button"
          className="registro-crear__tarea-agendar boton--ancho"
          variante="ghost"
          disabled={sinTexto}
          onClick={() => enviar(fecha)}
        >
          <IconoNavegacion clave="calendario" />
          Agendar tarea
        </Boton>
      </div>

      {estado?.error ? (
        <p className="formulario__error" role="alert">
          {estado.error}
        </p>
      ) : null}

      <Aparecer visible={Boolean(estado?.ok) && !pendiente}>
        <div className="registro-crear__exito" role="status">
          {estado?.descripcion ? (
            <p className="registro-crear__exito-nombre">{estado.descripcion}</p>
          ) : null}
          <p className="registro-crear__exito-cuando">
            Agendada para: {etiquetaCuandoTareaAgendada(estado?.fecha, hoy)}
          </p>
        </div>
      </Aparecer>
    </section>
  );
}
