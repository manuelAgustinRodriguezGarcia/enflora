"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { IndicadorEtapa } from "@/componentes/indicador-etapa";
import { TextoConMarca } from "@/componentes/marca-enflora";
import { transicionRapida } from "@/lib/animaciones";
import { esEtapa, etiquetaEtapa } from "@/lib/etapas";

const CONSULTA_MOBILE = "(max-width: 63.99rem)";

function diasVisibles(dias) {
  const lista = Array.isArray(dias) ? dias : [];
  return lista.filter((dia) => Number.isFinite(dia));
}

function detalleEtapa(conteo, dias) {
  const partes = [];
  if (Number.isInteger(conteo) && conteo > 0) {
    partes.push(conteo === 1 ? "1 planta" : `${conteo} plantas`);
  }
  const lista = diasVisibles(dias);
  if (lista.length === 1) partes.push(`Día ${Math.max(0, lista[0])}`);
  else if (lista.length > 1) partes.push(lista.map((dia) => `Día ${Math.max(0, dia)}`).join(", "));
  return partes.join(" · ");
}

export function EtapaInicio({ etapa, conteo = null, dias = null }) {
  const [abierto, setAbierto] = useState(false);
  const [esMobile, setEsMobile] = useState(false);
  const raizRef = useRef(null);
  const tituloId = useId();
  const reducirMovimiento = useReducedMotion();
  const nombre = esEtapa(etapa) ? etiquetaEtapa(etapa) : "Sin etapa";
  const detalle = detalleEtapa(conteo, dias);
  const transicionTitulo = reducirMovimiento ? { duration: 0 } : transicionRapida;

  useEffect(() => {
    const consulta = window.matchMedia(CONSULTA_MOBILE);

    function actualizar() {
      setEsMobile(consulta.matches);
      if (!consulta.matches) setAbierto(false);
    }

    actualizar();
    consulta.addEventListener("change", actualizar);
    return () => consulta.removeEventListener("change", actualizar);
  }, []);

  useEffect(() => {
    if (!abierto) return undefined;

    function cerrarSiAfuera(evento) {
      if (!raizRef.current?.contains(evento.target)) setAbierto(false);
    }

    function cerrarConEscape(evento) {
      if (evento.key === "Escape") setAbierto(false);
    }

    document.addEventListener("pointerdown", cerrarSiAfuera);
    document.addEventListener("keydown", cerrarConEscape);
    return () => {
      document.removeEventListener("pointerdown", cerrarSiAfuera);
      document.removeEventListener("keydown", cerrarConEscape);
    };
  }, [abierto]);

  function alTocar(evento) {
    if (!esMobile) return;
    evento.preventDefault();
    evento.stopPropagation();
    setAbierto((valor) => !valor);
  }

  return (
    <span className={`inicio__etapa${abierto ? " inicio__etapa--abierta" : ""}`} ref={raizRef}>
      <button
        type="button"
        className="inicio__etapa-boton"
        tabIndex={esMobile ? 0 : -1}
        aria-expanded={esMobile ? abierto : undefined}
        aria-controls={esMobile ? tituloId : undefined}
        aria-label={detalle ? `${nombre}, ${detalle}` : nombre}
        onClick={alTocar}
      >
        <IndicadorEtapa etapa={etapa} tamano="compacto" conteo={conteo} dias={dias} iconoConteo={false} />
      </button>
      <AnimatePresence>
        {abierto && esMobile ? (
          <span className="inicio__etapa-titulo-ancla">
            <motion.span
              className="inicio__etapa-titulo"
              id={tituloId}
              role="tooltip"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={transicionTitulo}
            >
              <span className="inicio__etapa-titulo-nombre">
                <TextoConMarca texto={nombre} />
              </span>
            </motion.span>
          </span>
        ) : null}
      </AnimatePresence>
    </span>
  );
}
