"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { IconoCajas } from "@/componentes/iconos-ui";
import { ModalConfirmacion } from "@/componentes/modal-confirmacion";
import { TEXTO_AYUDA_CANTIDAD_UNIDADES } from "@/lib/unidades";

export function InfoUnidades({
  etiqueta = "¿Qué es una unidad de cultivo?",
  compacto = false,
}) {
  const [abierto, setAbierto] = useState(false);
  const clases = compacto
    ? "asistente__info-unidades asistente__info-unidades--compacto"
    : "asistente__info-unidades";

  return (
    <>
      <button type="button" className={clases} onClick={() => setAbierto(true)}>
        <Info size={18} strokeWidth={1.9} aria-hidden="true" />
        {etiqueta}
      </button>
      <ModalConfirmacion
        abierto={abierto}
        onCerrar={() => setAbierto(false)}
        className="modal--ayuda-unidades"
        icono={<IconoCajas />}
        titulo="¿Qué son las unidades de cultivo?"
        descripcion={TEXTO_AYUDA_CANTIDAD_UNIDADES}
        textoConfirmar="Entendido"
        mostrarCancelar={false}
        onConfirmar={() => setAbierto(false)}
      >
        <div className="modal-ayuda-unidades__faq">
          <h3 className="modal-ayuda-unidades__subtitulo">¿Puedo reutilizar mi unidad?</h3>
          <p className="modal-ayuda-unidades__respuesta">
            Sí, podés reutilizar unidades de cultivo para no estar configurando siempre una
            nueva a la hora de empezar un nuevo cultivo.
          </p>
        </div>
      </ModalConfirmacion>
    </>
  );
}
