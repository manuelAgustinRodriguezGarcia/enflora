"use client";

import { useEffect, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Check, Copy, Share2, X } from "lucide-react";
import { motion } from "motion/react";
import { obtenerEnlaceCompartir } from "@/app/cultivos/compartir-acciones";
import { Boton } from "@/componentes/boton";
import { MenuOpcionesCompartirCultivo } from "@/componentes/compartir/menu-opciones-compartir";
import { transicionRapida, transicionVista } from "@/lib/animaciones";

const panelAbierto = { opacity: 1, scale: 1, y: 0 };
const panelCerrado = { opacity: 0, scale: 0.98, y: 8 };

export function BotonCompartirCultivo({ unidadId = "", cierreId = "", etiqueta = "Compartir cultivo" }) {
  const [abierto, setAbierto] = useState(false);

  return (
    <div className="compartir-unidad__acciones">
      <Boton type="button" className="boton boton--ancho" onClick={() => setAbierto(true)}>
        <Share2 aria-hidden="true" />
        {etiqueta}
      </Boton>
      {abierto ? (
        <ModalCompartirCultivo
          key={`${unidadId}:${cierreId}`}
          abierto={abierto}
          onCerrar={() => setAbierto(false)}
          unidadId={unidadId}
          cierreId={cierreId}
        />
      ) : null}
    </div>
  );
}

export function ModalCompartirCultivo({ abierto, onCerrar, unidadId = "", cierreId = "" }) {
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [url, setUrl] = useState("");
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!abierto) return undefined;
    let vivo = true;
    obtenerEnlaceCompartir({ unidadId, cierreId }).then((resultado) => {
      if (!vivo) return;
      setCargando(false);
      if (resultado.error) {
        setError(resultado.error);
        setUrl("");
        return;
      }
      setError("");
      setUrl(resultado.url || "");
    });
    return () => {
      vivo = false;
    };
  }, [abierto, unidadId, cierreId]);

  useEffect(() => {
    if (!copiado) return undefined;
    const temporizador = window.setTimeout(() => setCopiado(false), 2200);
    return () => window.clearTimeout(temporizador);
  }, [copiado]);

  async function copiar() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
    } catch {
      setCopiado(false);
      setError("No se pudo copiar el enlace.");
    }
  }

  return (
    <Dialog.Root open={abierto} onOpenChange={(siguiente) => !siguiente && onCerrar?.()}>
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
                className="modal__panel modal--compartir-cultivo"
                initial={panelCerrado}
                animate={abierto ? panelAbierto : panelCerrado}
                transition={transicionVista}
              />
            }
          >
            <div className="modal__barra">
              <Dialog.Title className="modal__titulo">Compartir cultivo</Dialog.Title>
              <div className="compartir-modal__barra-acciones">
                {!cargando && url ? (
                  <MenuOpcionesCompartirCultivo
                    unidadId={unidadId}
                    cierreId={cierreId}
                    onAviso={setAviso}
                    onRegenerado={(nuevaUrl) => {
                      setUrl(nuevaUrl);
                      setCopiado(false);
                      setError("");
                    }}
                    onRevocado={() => {
                      setUrl("");
                      setCopiado(false);
                      setError("");
                    }}
                  />
                ) : null}
                <Dialog.Close className="boton boton--ghost boton--icono" aria-label="Cerrar">
                  <X strokeWidth={1.75} aria-hidden="true" />
                </Dialog.Close>
              </div>
            </div>

            {cargando ? (
              <div className="compartir-modal" role="status" aria-live="polite" aria-busy="true">
                <span className="compartir-modal__etiqueta">Preparando enlace…</span>
                <span className="compartir-modal__esqueleto compartir-modal__esqueleto--campo" aria-hidden="true" />
                <span className="compartir-modal__esqueleto compartir-modal__esqueleto--boton" aria-hidden="true" />
              </div>
            ) : null}
            {error ? (
              <p className="compartir-modal__error" role="alert">
                {error}
              </p>
            ) : null}
            {aviso ? (
              <p className="compartir-unidad__aviso" role="status">
                {aviso}
              </p>
            ) : null}

            {!cargando && url ? (
              <div className="compartir-modal">
                <label className="formulario__campo compartir-modal__enlace">
                  <span className="compartir-modal__etiqueta">Enlace generado</span>
                  <input type="text" readOnly value={url} aria-label="Enlace generado" />
                </label>
                <Boton type="button" onClick={copiar} disabled={!url}>
                  {copiado ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {copiado ? "¡Enlace copiado!" : "Copiar enlace"}
                </Boton>
              </div>
            ) : null}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
