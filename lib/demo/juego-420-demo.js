import { PREMIOS } from "@/lib/ruleta-420/configuracion";
import { buscarPregunta, elegirPorPeso, planificarRonda, rotacionHasta, sectoresDePremios } from "@/lib/ruleta-420/logica";

export const DURACION_GIRO_DEMO_MS = 1200;

export const PAUSA_RESULTADO_DEMO_MS = 700;

export const IDS_PREMIO_RULETA_DEMO = ["GRINDER", "TUBE", "BONUS_PACK", "CONSOLATION"];

export function demoJuego420Habilitada(entorno = process.env) {
  return entorno?.NODE_ENV !== "production";
}

export function preguntaPublicaDemo(pregunta) {
  if (!pregunta) return null;
  return {
    id: pregunta.id,
    category: pregunta.category,
    difficulty: pregunta.difficulty,
    question: pregunta.question,
    options: pregunta.options,
    image: pregunta.image,
    isSpecial: Boolean(pregunta.isSpecial),
  };
}

export function planCategoriaDemo(estado, azar = Math.random) {
  const plan = planificarRonda(estado, azar);
  if (!plan) return null;
  const completa = buscarPregunta(plan.preguntaId);
  if (!completa) return null;
  return {
    ronda: estado.ronda + 1,
    categoriaId: plan.categoriaId,
    preguntaId: plan.preguntaId,
    pregunta: preguntaPublicaDemo(completa),
    rotacion: plan.rotacion,
    usadas: [...(estado.usadas || []), plan.preguntaId],
  };
}

export function evaluarRespuestaDemo(estado, indice) {
  if (!Number.isInteger(indice) || indice < 0 || indice > 3) return null;
  const completa = buscarPregunta(estado.preguntaId || estado.pregunta?.id);
  if (!completa || !Number.isInteger(completa.correctAnswer)) return null;
  const acerto = indice === completa.correctAnswer;
  return {
    acerto,
    correcta: completa.correctAnswer,
    aciertos: acerto ? estado.aciertos + 1 : estado.aciertos,
    vidas: acerto ? estado.vidas : Math.max(0, estado.vidas - 1),
    explanation: completa.explanation || "",
  };
}

export function elegiblesPremioDemo() {
  return PREMIOS.map((premio) => ({ id: premio.id, peso: premio.peso }));
}

export function sortearPremioDemo(azar = Math.random) {
  const elegido = elegirPorPeso(PREMIOS, azar);
  if (!elegido || !IDS_PREMIO_RULETA_DEMO.includes(elegido.id)) return null;
  return elegido.id;
}

export function planPremioDemo(estado, azar = Math.random) {
  const premioId = sortearPremioDemo(azar);
  const sectores = sectoresDePremios();
  if (!premioId || !sectores.some((sector) => sector.id === premioId)) return null;
  return {
    premioId,
    rotacion: rotacionHasta(estado.rotacionPremio, sectores, premioId, azar),
    sectores,
    elegibles: elegiblesPremioDemo(),
  };
}
