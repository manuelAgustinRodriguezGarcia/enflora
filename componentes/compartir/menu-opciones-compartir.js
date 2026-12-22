"use client";

import { useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { Ellipsis, Link2Off, RefreshCw } from "lucide-react";
import {
  regenerarEnlaceCompartirCultivo,
  revocarEnlaceCompartirCultivo,
} from "@/app/cultivos/compartir-acciones";

export function MenuOpcionesCompartirCultivo({
  unidadId = "",
  cierreId = "",
  onRegenerado,
  onRevocado,
  onAviso,
}) {
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  function avisar(mensaje) {
    onAviso?.(mensaje);
  }

  async function revocar() {
    setOcupado(true);
    avisar("");
    const resultado = await revocarEnlaceCompartirCultivo({ unidadId, cierreId });
    setOcupado(false);
    setAbierto(false);
    if (resultado.error) {
      avisar(resultado.error);
      return;
    }
    onRevocado?.();
    avisar("El acceso quedó revocado.");
  }

  async function regenerar() {
    setOcupado(true);
    avisar("");
    const resultado = await regenerarEnlaceCompartirCultivo({ unidadId, cierreId });
    setOcupado(false);
    setAbierto(false);
    if (resultado.error) {
      avisar(resultado.error);
      return;
    }
    if (resultado.url) onRegenerado?.(resultado.url);
    avisar("Se generó un enlace nuevo. El anterior ya no funciona.");
  }

  return (
    <div className="compartir-unidad__menu">
      <Popover.Root open={abierto} onOpenChange={setAbierto}>
        <Popover.Trigger
          type="button"
          className="tarjeta-acciones-menu__disparador boton boton--secundario boton--icono"
          aria-label="Opciones del cultivo"
          aria-haspopup="menu"
          aria-expanded={abierto}
          disabled={ocupado}
        >
          <Ellipsis strokeWidth={1.75} aria-hidden="true" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner
            className="tarjeta-acciones-menu__positioner"
            side="bottom"
            align="end"
            sideOffset={8}
          >
            <Popover.Popup className="tarjeta-acciones-menu__popup">
              <ul className="tarjeta-acciones-menu__lista" role="menu">
                <li role="none">
                  <button
                    type="button"
                    className="tarjeta-acciones-menu__opcion tarjeta-acciones-menu__opcion--destructivo"
                    role="menuitem"
                    disabled={ocupado}
                    onClick={revocar}
                  >
                    <Link2Off strokeWidth={1.75} aria-hidden="true" />
                    Revocar acceso
                  </button>
                </li>
                <li role="none">
                  <button
                    type="button"
                    className="tarjeta-acciones-menu__opcion"
                    role="menuitem"
                    disabled={ocupado}
                    onClick={regenerar}
                  >
                    <RefreshCw strokeWidth={1.75} aria-hidden="true" />
                    Generar otro enlace
                  </button>
                </li>
              </ul>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
