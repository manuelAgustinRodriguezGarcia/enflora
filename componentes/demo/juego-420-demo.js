"use client";

import Link from "next/link";
import { useEffect, useReducer, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { BotonRuleta } from "@/componentes/ruleta-420/boton-ruleta";
import { Marcador } from "@/componentes/ruleta-420/marcador";
import { ModalRuleta } from "@/componentes/ruleta-420/modal-ruleta";
import { PantallaBienvenida } from "@/componentes/ruleta-420/pantalla-bienvenida";
import { PantallaDecision } from "@/componentes/ruleta-420/pantalla-decision";
import { PantallaPregunta } from "@/componentes/ruleta-420/pantalla-pregunta";
import { PantallaResultadoPremio } from "@/componentes/ruleta-420/pantalla-resultado-premio";
import { PantallaRuletaCategorias } from "@/componentes/ruleta-420/pantalla-ruleta-categorias";
import { PantallaRuletaPremios } from "@/componentes/ruleta-420/pantalla-ruleta-premios";
import { PantallaDerrota } from "@/componentes/ruleta-420/pantallas-cierre";
import {
  ACIERTOS_PARA_GANAR,
  DURACION_GIRO_REDUCIDO_MS,
  PREMIO_ASEGURADO,
  VIDAS_INICIALES,
} from "@/lib/ruleta-420/configuracion";
import {
  DURACION_GIRO_DEMO_MS,
  PAUSA_RESULTADO_DEMO_MS,
  elegiblesPremioDemo,
  evaluarRespuestaDemo,
  planCategoriaDemo,
  planPremioDemo,
} from "@/lib/demo/juego-420-demo";
import {
  FASES_PARTIDA,
  buscarCategoria,
  crearPartida,
  estadoInicial,
  pantallaDeFase,
  reducirRuleta,
  sectoresDePremios,
} from "@/lib/ruleta-420/logica";

const PAUSA_REDUCIDA_MS = 450;

export function Juego420Demo() {
  const [estado, despachar] = useReducer(reducirRuleta, undefined, estadoInicial);
  const [confirmarReinicio, setConfirmarReinicio] = useState(false);
  const [aviso, setAviso] = useState("");
  const reducido = useReducedMotion();
  const duracionGiro = reducido ? DURACION_GIRO_REDUCIDO_MS : DURACION_GIRO_DEMO_MS;
  const pausa = reducido ? PAUSA_REDUCIDA_MS : PAUSA_RESULTADO_DEMO_MS;
  const pantalla = pantallaDeFase(estado.fase);

  useEffect(() => {
    const pasos = {
      "spinning-category": ["detener-categoria", duracionGiro],
      "spinning-prize": ["detener-premio", duracionGiro],
      "prize-reveal": ["mostrar-resultado", pausa],
    };
    const paso = pasos[estado.fase];
    if (!paso) return undefined;
    const temporizador = window.setTimeout(() => despachar({ type: paso[0] }), paso[1]);
    return () => window.clearTimeout(temporizador);
  }, [estado.fase, duracionGiro, pausa]);

  const empezar = () => {
    if (estado.fase !== "welcome" && estado.fase !== "rules") return;
    setAviso("");
    despachar({ type: "empezar", partida: crearPartida() });
  };

  const partidaNueva = () => {
    setAviso("");
    setConfirmarReinicio(false);
    despachar({ type: "reiniciar", partida: crearPartida() });
  };

  const volverInicio = () => {
    setAviso("");
    despachar({ type: "volver-inicio" });
  };

  const girarCategoria = () => {
    if (estado.fase !== "category-wheel") return;
    const plan = planCategoriaDemo(estado);
    if (!plan) {
      setAviso("No hay más preguntas disponibles.");
      return;
    }
    setAviso("");
    despachar({ type: "girar-categoria", plan });
  };

  const responder = (indice) => {
    if (estado.fase !== "question") return;
    const evaluacion = evaluarRespuestaDemo(estado, indice);
    if (!evaluacion) {
      setAviso("La respuesta no es válida.");
      return;
    }
    setAviso("");
    despachar({ type: "responder", indice, ...evaluacion });
  };

  const asegurar = () => {
    if (estado.fase !== "prize-decision" && estado.fase !== "prize-confirmation") return;
    setAviso("");
    despachar({ type: "asegurar", premioId: PREMIO_ASEGURADO });
  };

  const confirmarRiesgo = () => {
    if (estado.fase !== "prize-confirmation") return;
    setAviso("");
    despachar({
      type: "confirmar-riesgo",
      sectores: sectoresDePremios(),
      elegibles: elegiblesPremioDemo(),
    });
  };

  const girarPremio = () => {
    if (estado.fase !== "prize-wheel" || estado.premioId) return;
    const plan = planPremioDemo(estado);
    if (!plan) {
      setAviso("No hay un premio virtual para mostrar.");
      return;
    }
    setAviso("");
    despachar({ type: "girar-premio", plan });
  };

  let contenido = null;
  switch (pantalla) {
    case "bienvenida":
      contenido = (
        <PantallaBienvenida
          reglasAbiertas={estado.fase === "rules"}
          onJugar={empezar}
          onAbrirReglas={() => despachar({ type: "abrir-reglas" })}
          onCerrarReglas={() => despachar({ type: "cerrar-reglas" })}
        />
      );
      break;
    case "ruleta":
      contenido = (
        <PantallaRuletaCategorias
          fase={estado.fase}
          ronda={estado.ronda}
          categoriaId={estado.categoriaId}
          rotacion={estado.rotacionCategoria}
          duracion={duracionGiro}
          onGirar={girarCategoria}
          onResponder={() => despachar({ type: "mostrar-pregunta" })}
        />
      );
      break;
    case "pregunta": {
      const categoria = buscarCategoria(estado.categoriaId);
      contenido =
        estado.pregunta && categoria ? (
          <PantallaPregunta
            pregunta={estado.pregunta}
            categoria={categoria}
            fase={estado.fase}
            respuesta={estado.respuesta}
            acerto={estado.acerto}
            terminada={estado.aciertos >= ACIERTOS_PARA_GANAR || estado.vidas <= 0}
            onResponder={responder}
            onSiguiente={() => despachar({ type: "siguiente" })}
          />
        ) : null;
      break;
    }
    case "defeat":
      contenido = <PantallaDerrota aciertos={estado.aciertos} onReintentar={partidaNueva} />;
      break;
    case "decision":
      contenido = (
        <PantallaDecision
          fase={estado.fase}
          seguroDisponible
          onAsegurar={asegurar}
          onArriesgar={() => despachar({ type: "arriesgar" })}
          onConfirmar={confirmarRiesgo}
          onCancelar={() => despachar({ type: "cancelar-riesgo" })}
        />
      );
      break;
    case "ruleta-premios":
      contenido = (
        <PantallaRuletaPremios
          fase={estado.fase}
          premioId={estado.premioId}
          rotacion={estado.rotacionPremio}
          duracion={duracionGiro}
          sectores={estado.sectoresPremio}
          onGirar={girarPremio}
        />
      );
      break;
    case "prize-result":
      contenido = <PantallaResultadoPremio premioId={estado.premioId} onVolver={volverInicio} />;
      break;
    default:
      contenido = null;
  }

  const enPartida = FASES_PARTIDA.has(estado.fase);
  const enRuleta = pantalla === "ruleta";
  const huboIntento = estado.ronda > 0 || estado.aciertos > 0 || estado.vidas < VIDAS_INICIALES;

  return (
    <div
      className={`ruleta-juego${pantalla === "decision" ? " ruleta-juego--decision" : ""}${pantalla === "ruleta-premios" ? " ruleta-juego--premios" : ""}`}
      data-demo="juego-420"
    >
      <div className="ruleta-juego__contenedor">
        <header className="ruleta-juego__cabecera">
          <Link href="/" className="ruleta-juego__marca" aria-label="Ir al inicio">
            <span className="ruleta-juego__logo-demo" />
          </Link>
          {enRuleta ? (
            <BotonRuleta
              variante="secundario"
              className="ruleta-juego__reiniciar"
              onClick={() => setConfirmarReinicio(true)}
              disabled={!huboIntento || estado.fase === "spinning-category"}
            >
              Reiniciar
            </BotonRuleta>
          ) : null}
        </header>

        <p className="ruleta-demo-aviso" role="status">
          Demostración académica · premio virtual
        </p>

        {aviso ? (
          <p className="ruleta-aviso" role="alert">
            {aviso}
          </p>
        ) : null}

        <AnimatePresence mode="wait" initial={false}>
          <motion.section
            key={pantalla}
            className="ruleta-juego__pantalla"
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {contenido}
          </motion.section>
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {enPartida ? (
            <motion.div
              key="marcador"
              className="ruleta-juego__marcador"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
            >
              <Marcador vidas={estado.vidas} aciertos={estado.aciertos} />
            </motion.div>
          ) : null}
        </AnimatePresence>
        <ModalRuleta
          abierto={confirmarReinicio}
          onCerrar={() => setConfirmarReinicio(false)}
          titulo="¿REINICIAR INTENTO?"
          descripcion="Se pierde el progreso de esta demostración y empezás de cero. No se guarda ninguna partida."
          className="ruleta-modal__panel--alerta"
        >
          <div className="ruleta-acciones">
            <BotonRuleta onClick={partidaNueva}>SÍ, REINICIAR</BotonRuleta>
            <BotonRuleta variante="secundario" onClick={() => setConfirmarReinicio(false)}>
              SEGUIR JUGANDO
            </BotonRuleta>
          </div>
        </ModalRuleta>
      </div>
    </div>
  );
}
