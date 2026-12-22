"use client";

import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useId, useState } from "react";

const transicionAcordeon = { duration: 0.22, ease: [0.22, 1, 0.36, 1] };

export function AcordeonSuscripcionPlus({
  titulo,
  children,
  className = "",
  triggerClassName = "",
  panelClassName = "",
}) {
  const [abierto, setAbierto] = useState(false);
  const reducido = useReducedMotion();
  const baseId = useId();
  const panelId = `${baseId}-panel`;
  const botonId = `${baseId}-boton`;
  const transicion = reducido ? { duration: 0 } : transicionAcordeon;

  return (
    <div className={`suscripcion-plus__acordeon ${className}`.trim()}>
      <button
        type="button"
        id={botonId}
        className={`suscripcion-plus__acordeon-trigger ${triggerClassName}`.trim()}
        aria-expanded={abierto}
        aria-controls={panelId}
        onClick={() => setAbierto((valor) => !valor)}
      >
        <span className="suscripcion-plus__acordeon-titulo">{titulo}</span>
        <ChevronDown className="suscripcion-plus__chevron" size={20} strokeWidth={2.2} aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {abierto ? (
          <motion.div
            id={panelId}
            role="region"
            aria-labelledby={botonId}
            className={`suscripcion-plus__acordeon-panel ${panelClassName}`.trim()}
            initial={reducido ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reducido ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={reducido ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={transicion}
          >
            <div className="suscripcion-plus__acordeon-contenido">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
