"use client";

import { useActionState, useEffect, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { motion } from "motion/react";
import { guardarResultadoCultivo } from "@/app/cultivos/comparar/acciones";
import { Boton } from "@/componentes/boton";
import { IconoLapiz } from "@/componentes/iconos-ui";
import { transicionRapida, transicionVista } from "@/lib/animaciones";

const panelAbierto = { opacity: 1, scale: 1, y: 0 };
const panelCerrado = { opacity: 0, scale: 0.98, y: 8 };

function textoProduccion(gramos) {
  if (gramos === null || gramos === undefined || gramos === "") return "";
  return String(gramos);
}

export function EditarResultadoCultivo({
  cierreId,
  fechaInicio = "",
  fechaFin = "",
  produccionGramos = null,
  observaciones = "",
  espacioId = "",
  unidadId = "",
}) {
  const [abierto, setAbierto] = useState(false);
  const [estado, accion, pendiente] = useActionState(guardarResultadoCultivo, null);
  const [produccion, setProduccion] = useState(textoProduccion(produccionGramos));
  const [notas, setNotas] = useState(String(observaciones || ""));

  useEffect(() => {
    if (!abierto) return;
    setProduccion(estado?.produccion ?? textoProduccion(produccionGramos));
    setNotas(estado?.observaciones ?? String(observaciones || ""));
  }, [abierto, estado?.produccion, estado?.observaciones, produccionGramos, observaciones]);

  useEffect(() => {
    if (estado?.ok) setAbierto(false);
  }, [estado]);

  function cambiar(siguiente) {
    if (!siguiente && pendiente) return;
    setAbierto(Boolean(siguiente));
  }

  return (
    <>
      <Boton
        className="boton boton--secundario boton--icono comparacion__resultado-editar"
        type="button"
        aria-label="Editar producción final"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        onClick={() => setAbierto(true)}
      >
        <IconoLapiz />
      </Boton>
      <Dialog.Root open={abierto} onOpenChange={cambiar}>
        <Dialog.Portal>
          <Dialog.Backdrop
            render={
              <motion.div
                className="modal__fondo"
                initial={{ opacity: 0 }}
                animate={{ opacity: abierto ? 1 : 0 }}
                transition={transicionRapida}
              />
            }
          />
          <Dialog.Viewport className="modal__vista">
            <Dialog.Popup
              render={
                <motion.div
                  className="modal__panel modal--editar-resultado"
                  initial={panelCerrado}
                  animate={abierto ? panelAbierto : panelCerrado}
                  transition={transicionVista}
                />
              }
            >
              <div className="modal__barra">
                <Dialog.Title className="modal__titulo">Editar producción final</Dialog.Title>
                <Dialog.Close className="boton boton--ghost boton--icono" aria-label="Cerrar">
                  <X strokeWidth={1.75} aria-hidden="true" />
                </Dialog.Close>
              </div>
              <form className="formulario formulario--en-modal" action={accion}>
                <input type="hidden" name="cierre_id" value={cierreId} />
                <input type="hidden" name="fecha_inicio" value={fechaInicio} />
                <input type="hidden" name="fecha_fin" value={fechaFin} />
                <input type="hidden" name="espacio_id" value={espacioId} />
                <input type="hidden" name="unidad_id" value={unidadId} />
                <label className="formulario__campo">
                  Producción final (gramos secos)
                  <input
                    type="number"
                    name="produccion_gramos"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={produccion}
                    onChange={(evento) => setProduccion(evento.target.value)}
                    placeholder="Opcional"
                  />
                </label>
                <label className="formulario__campo">
                  Observaciones finales
                  <textarea
                    name="observaciones"
                    rows={3}
                    maxLength={4000}
                    value={notas}
                    onChange={(evento) => setNotas(evento.target.value)}
                    placeholder="Opcional"
                  />
                </label>
                {notas.trim() ? (
                  <Boton
                    type="button"
                    variante="secundario"
                    className="comparacion__resultado-borrar-notas"
                    onClick={() => setNotas("")}
                    disabled={pendiente}
                  >
                    Eliminar anotaciones
                  </Boton>
                ) : null}
                {estado?.error ? (
                  <p className="formulario__error" role="alert">
                    {estado.error}
                  </p>
                ) : null}
                <Boton type="submit" disabled={pendiente}>
                  {pendiente ? "Guardando…" : "Guardar"}
                </Boton>
              </form>
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
