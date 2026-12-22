"use client";

import { useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { FormularioReceta } from "@/componentes/mezclas/formulario-receta";
import { ModalConfirmacion } from "@/componentes/modal-confirmacion";

export function ModalReceta({
  abierto = false,
  receta = null,
  productos = [],
  onCerrar,
  onGuardado,
}) {
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  const estadoRef = useRef({ sucio: false, guardando: false });

  function recordarEstado(estado) {
    estadoRef.current = estado;
  }

  function cerrarEditor() {
    estadoRef.current = { sucio: false, guardando: false };
    setConfirmarDescarte(false);
    onCerrar?.();
  }

  function pedirCierre(detalles) {
    if (estadoRef.current.guardando || confirmarDescarte) {
      detalles?.cancel?.();
      return;
    }
    if (estadoRef.current.sucio) {
      detalles?.cancel?.();
      setConfirmarDescarte(true);
      return;
    }
    cerrarEditor();
  }

  function alCambiarApertura(siguiente, detalles) {
    if (siguiente) return;
    pedirCierre(detalles);
  }

  return (
    <>
      <Dialog.Root open={abierto} onOpenChange={alCambiarApertura}>
        <Dialog.Portal>
          <Dialog.Backdrop className="modal__fondo" />
          <Dialog.Viewport className="modal__vista">
            <Dialog.Popup className="modal__panel mezclas__modal">
              {abierto ? (
                <FormularioReceta
                  key={receta?.id || "nueva"}
                  receta={receta}
                  productos={productos}
                  titulo={receta ? "Editar mezcla" : "Crear mezcla"}
                  onEstado={recordarEstado}
                  onCancelar={() => pedirCierre()}
                  onGuardado={(guardada) => {
                    estadoRef.current = { sucio: false, guardando: false };
                    onGuardado?.(guardada);
                    onCerrar?.();
                  }}
                />
              ) : null}
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
      <ModalConfirmacion
        abierto={confirmarDescarte}
        encima
        onCerrar={() => setConfirmarDescarte(false)}
        titulo="¿Descartar los cambios?"
        descripcion="Si salís ahora, se pierde lo que modificaste en esta mezcla."
        textoConfirmar="Descartar"
        textoCancelar="Seguir editando"
        varianteConfirmar="destructivo"
        onConfirmar={cerrarEditor}
      />
    </>
  );
}
