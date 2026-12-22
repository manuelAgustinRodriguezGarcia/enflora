"use client";

import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Droplets, Eye, PenLine, Scissors, Shovel, X } from "lucide-react";
import { motion } from "motion/react";
import { transicionRapida, transicionVista } from "@/lib/animaciones";
import { formatearFecha } from "@/lib/etapas";

const ICONOS = {
  riego: Droplets,
  trasplante: Shovel,
  fertilizacion: Shovel,
  poda: Scissors,
  revision: Eye,
  personalizada: PenLine,
};

const panelAbierto = { opacity: 1, y: 0, scale: 1 };
const panelCerrado = { opacity: 0, y: 12, scale: 0.98 };

export function ModalDiaCalendario({ fecha, tareas, onCerrar }) {
  const abierto = Boolean(fecha);
  const [visto, setVisto] = useState({ fecha: "", tareas: [] });
  if (fecha && (fecha !== visto.fecha || tareas !== visto.tareas)) {
    setVisto({ fecha, tareas });
  }
  const fechaVisible = fecha || visto.fecha;
  const tareasVisibles = fecha ? tareas : visto.tareas;

  return (
    <Dialog.Root open={abierto} onOpenChange={(siguiente) => { if (!siguiente) onCerrar(); }}>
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
                className="modal__panel modal__panel--con-cerrar calendario__modal calendario__modal-dia"
                initial={panelCerrado}
                animate={abierto ? panelAbierto : panelCerrado}
                transition={transicionVista}
              />
            }
          >
            <Dialog.Close className="flora-modal-fotos__cerrar" aria-label="Cerrar">
              <X strokeWidth={2} aria-hidden="true" />
            </Dialog.Close>
            <div className="calendario__dia-modal">
              <Dialog.Title className="calendario__modal-titulo">
                {fechaVisible ? `Tareas del ${formatearFecha(fechaVisible)}` : "Tareas del día"}
              </Dialog.Title>
              {tareasVisibles.length ? (
                <ul>
                  {tareasVisibles.map((tarea) => {
                    const Icono = ICONOS[tarea.tipo] || PenLine;
                    const hecha = tarea.estado === "completada";
                    return (
                      <li key={tarea.id} className={hecha ? "calendario__dia-modal-item calendario__dia-modal-item--hecha" : "calendario__dia-modal-item"}>
                        <span className="calendario__icono" aria-hidden="true">
                          <Icono size={12} strokeWidth={2.4} />
                        </span>
                        <div>
                          <p>{tarea.descripcion || "Tarea"}</p>
                          <span>
                            {tarea.hora || ""}
                            {hecha ? " · Completada" : " · Pendiente"}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="calendario__vacio">Sin tareas</p>
              )}
            </div>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
