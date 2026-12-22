"use client";

import { useActionState } from "react";
import { guardarResultadoCultivo } from "@/app/cultivos/comparar/acciones";
import { Boton } from "@/componentes/boton";
import { SelectorFecha } from "@/componentes/selector-fecha";
import { fechaHoyArgentina, fechaMinimaFinalizacion } from "@/lib/comparacion-cultivos";

export function FormularioResultadoCultivo({
  cierreId,
  fechaInicio = "",
  fechaFin = "",
  fechaUltimoRegistro = "",
  produccionGramos = null,
  observaciones = "",
  espacioId = "",
  unidadId = "",
  compacto = false,
}) {
  const [estado, accion, pendiente] = useActionState(guardarResultadoCultivo, null);
  const hoy = fechaHoyArgentina();
  const fechaMinima = fechaMinimaFinalizacion({ fechaInicio, fechaUltimoRegistro });
  const fechaInicial = fechaFin || hoy;
  const fechaSegura =
    fechaInicial < fechaMinima ? fechaMinima : fechaInicial > hoy ? hoy : fechaInicial;
  const produccionInicial =
    produccionGramos === null || produccionGramos === undefined ? "" : String(produccionGramos);

  return (
    <form className={`formulario comparacion__resultado${compacto ? " comparacion__resultado--compacto" : ""}`} action={accion}>
      <input type="hidden" name="cierre_id" value={cierreId} />
      <input type="hidden" name="fecha_inicio" value={fechaInicio} />
      <input type="hidden" name="espacio_id" value={espacioId} />
      <input type="hidden" name="unidad_id" value={unidadId} />
      <h2>{produccionGramos == null && !observaciones ? "Resultados finales" : "Editar resultados finales"}</h2>
      <p className="comparacion__ayuda">
        La producción es opcional. Si todavía no la tenés, podés dejarla vacía.
      </p>
      <SelectorFecha
        etiqueta="Fecha de finalización"
        nombre="fecha_fin"
        valor={estado?.fechaFin || fechaSegura}
        fechaMinima={fechaMinima}
        fechaMaxima={hoy}
      />
      <label className="formulario__campo">
        Producción final (gramos secos)
        <input
          type="number"
          name="produccion_gramos"
          min="0"
          step="0.01"
          inputMode="decimal"
          defaultValue={estado?.produccion ?? produccionInicial}
          placeholder="Opcional"
        />
      </label>
      <label className="formulario__campo">
        Observaciones finales
        <textarea
          name="observaciones"
          rows={compacto ? 2 : 3}
          maxLength={4000}
          defaultValue={estado?.observaciones ?? observaciones}
          placeholder="Opcional"
        />
      </label>
      {estado?.error ? (
        <p className="formulario__error" role="alert">
          {estado.error}
        </p>
      ) : null}
      {estado?.ok ? <p className="comparacion__ok">Resultados guardados.</p> : null}
      <Boton type="submit" disabled={pendiente}>
        {pendiente ? "Guardando…" : "Guardar resultados"}
      </Boton>
    </form>
  );
}
