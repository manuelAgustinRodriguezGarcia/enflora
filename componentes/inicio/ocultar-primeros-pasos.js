"use client";

import { useActionState } from "react";
import { ocultarPrimerosPasos } from "@/app/inicio/primeros-pasos-acciones";

export function OcultarPrimerosPasos({ etiqueta }) {
  const [estado, accion, pendiente] = useActionState(ocultarPrimerosPasos, null);

  return (
    <form className="primeros-pasos__ocultar" action={accion}>
      <button className="primeros-pasos__cerrar" type="submit" disabled={pendiente}>
        {etiqueta}
      </button>
      {estado?.error ? (
        <p className="formulario__error" role="alert">
          {estado.error}
        </p>
      ) : null}
    </form>
  );
}
