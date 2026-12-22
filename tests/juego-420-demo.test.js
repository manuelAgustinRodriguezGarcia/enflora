import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { PREMIO_ASEGURADO } from "../lib/ruleta-420/configuracion.js";
import { buscarPregunta, crearPartida, estadoInicial, reducirRuleta, sectoresDePremios } from "../lib/ruleta-420/logica.js";
import {
  IDS_PREMIO_RULETA_DEMO,
  demoJuego420Habilitada,
  elegiblesPremioDemo,
  evaluarRespuestaDemo,
  planCategoriaDemo,
  planPremioDemo,
  preguntaPublicaDemo,
  sortearPremioDemo,
} from "../lib/demo/juego-420-demo.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ESPECIAL = "cultivo-enflora";

function leer(relativo) {
  return readFileSync(path.join(RAIZ, relativo), "utf8");
}

function jugar(estado, acertar, azar) {
  const plan = planCategoriaDemo(estado, azar);
  assert.ok(plan);
  assert.equal(Object.hasOwn(plan.pregunta, "correctAnswer"), false);
  let actual = reducirRuleta(estado, { type: "girar-categoria", plan });
  actual = reducirRuleta(actual, { type: "detener-categoria" });
  actual = reducirRuleta(actual, { type: "mostrar-pregunta" });
  const correcta = buscarPregunta(plan.preguntaId).correctAnswer;
  const indice = acertar ? correcta : (correcta + 1) % 4;
  const evaluacion = evaluarRespuestaDemo(actual, indice);
  actual = reducirRuleta(actual, { type: "responder", indice, ...evaluacion });
  return { plan, evaluacion, estado: reducirRuleta(actual, { type: "siguiente" }) };
}

test("la demostración del juego solo se habilita fuera de producción", () => {
  assert.equal(demoJuego420Habilitada({ NODE_ENV: "development" }), true);
  assert.equal(demoJuego420Habilitada({ NODE_ENV: "test" }), true);
  assert.equal(demoJuego420Habilitada({ NODE_ENV: "production" }), false);
  const pagina = leer("app/demo/juego-420/page.js");
  assert.match(pagina, /demoJuego420Habilitada\(\)/);
  assert.match(pagina, /notFound\(\)/);
});

test("la pregunta pública no revela la respuesta correcta", () => {
  const completa = buscarPregunta(ESPECIAL);
  const publica = preguntaPublicaDemo(completa);
  assert.equal(publica.question, completa.question);
  assert.equal(Object.hasOwn(publica, "correctAnswer"), false);
  assert.equal(Object.hasOwn(publica, "explanation"), false);
  assert.equal(evaluarRespuestaDemo({ preguntaId: ESPECIAL, aciertos: 0, vidas: 3 }, 1.5), null);
  assert.equal(evaluarRespuestaDemo({ preguntaId: ESPECIAL, aciertos: 0, vidas: 3 }, 4), null);
});

test("un acierto suma y un error resta una vida, sin pasar de cero", () => {
  const partida = crearPartida(() => 0);
  const bien = jugar(partida, true, () => 0.2);
  assert.equal(bien.evaluacion.acerto, true);
  assert.equal(bien.evaluacion.aciertos, 1);
  assert.equal(bien.evaluacion.vidas, 3);
  assert.equal(bien.estado.fase, "category-wheel");
  assert.notEqual(bien.plan.preguntaId, ESPECIAL);

  const mal = jugar(crearPartida(() => 0), false, () => 0.2);
  assert.equal(mal.evaluacion.acerto, false);
  assert.equal(mal.evaluacion.aciertos, 0);
  assert.equal(mal.evaluacion.vidas, 2);
  assert.equal(mal.estado.fase, "category-wheel");
});

test("tres errores cierran la demostración en derrota", () => {
  let estado = crearPartida(() => 0);
  for (let paso = 0; paso < 2; paso += 1) {
    estado = jugar(estado, false, () => 0.35).estado;
    assert.equal(estado.fase, "category-wheel");
    assert.equal(estado.vidas, 2 - paso);
  }
  estado = jugar(estado, false, () => 0.35).estado;
  assert.equal(estado.vidas, 0);
  assert.equal(estado.fase, "defeat");
});

test("tres aciertos abren la decisión y la tercera pregunta es la especial de Enflora", () => {
  let estado = crearPartida(() => 0);
  assert.equal(estado.rondaEspecial, 3);
  for (let paso = 0; paso < 2; paso += 1) {
    const jugada = jugar(estado, true, () => 0.15);
    assert.notEqual(jugada.plan.preguntaId, ESPECIAL);
    estado = jugada.estado;
  }
  const plan = planCategoriaDemo(estado, () => 0.95);
  assert.equal(plan.preguntaId, ESPECIAL);
  assert.equal(plan.categoriaId, "cultivo");
  estado = jugar(estado, true, () => 0.95).estado;
  assert.equal(estado.aciertos, 3);
  assert.equal(estado.fase, "prize-decision");
});

test("el premio seguro y la ruleta virtual no reservan stock y se pueden reiniciar", () => {
  let estado = crearPartida(() => 0);
  for (let paso = 0; paso < 3; paso += 1) estado = jugar(estado, true, () => 0.1).estado;
  const seguro = reducirRuleta(estado, { type: "asegurar", premioId: PREMIO_ASEGURADO });
  assert.equal(seguro.fase, "prize-result");
  assert.equal(seguro.premioId, "SAFE_PACK");
  assert.equal(seguro.modoPremio, "asegurado");

  let ruleta = reducirRuleta(estado, { type: "arriesgar" });
  assert.equal(ruleta.fase, "prize-confirmation");
  ruleta = reducirRuleta(ruleta, {
    type: "confirmar-riesgo",
    sectores: sectoresDePremios(),
    elegibles: elegiblesPremioDemo(),
  });
  const plan = planPremioDemo(ruleta, () => 0);
  assert.equal(plan.premioId, "GRINDER");
  assert.deepEqual(
    plan.elegibles.map((item) => item.id),
    IDS_PREMIO_RULETA_DEMO,
  );
  ruleta = reducirRuleta(ruleta, { type: "girar-premio", plan });
  ruleta = reducirRuleta(ruleta, { type: "detener-premio" });
  ruleta = reducirRuleta(ruleta, { type: "mostrar-resultado" });
  assert.equal(ruleta.fase, "prize-result");
  assert.equal(ruleta.premioId, "GRINDER");

  for (let indice = 0; indice < 20; indice += 1) {
    const id = sortearPremioDemo(() => indice / 20);
    assert.equal(IDS_PREMIO_RULETA_DEMO.includes(id), true);
    assert.notEqual(id, "SAFE_PACK");
  }

  const reinicio = reducirRuleta(ruleta, { type: "reiniciar", partida: crearPartida(() => 0) });
  assert.equal(reinicio.fase, "category-wheel");
  assert.equal(reinicio.vidas, 3);
  assert.equal(reinicio.aciertos, 0);
  assert.equal(reinicio.premioId, null);
  assert.equal(reducirRuleta(ruleta, { type: "volver-inicio" }).fase, estadoInicial().fase);
});

test("la demostración reutiliza las pantallas y no alcanza las API ni Supabase", () => {
  const { archivos, externos } = grafoImportaciones([
    "app/demo/juego-420/page.js",
    "componentes/demo/juego-420-demo.js",
    "lib/demo/juego-420-demo.js",
  ]);
  for (const reutilizado of [
    "lib/ruleta-420/logica.js",
    "lib/ruleta-420/preguntas.js",
    "componentes/ruleta-420/pantalla-bienvenida.js",
    "componentes/ruleta-420/pantalla-pregunta.js",
    "componentes/ruleta-420/pantalla-decision.js",
    "componentes/ruleta-420/pantalla-resultado-premio.js",
    "componentes/ruleta-420/pantalla-ruleta-categorias.js",
    "componentes/ruleta-420/pantalla-ruleta-premios.js",
    "componentes/ruleta-420/pantallas-cierre.js",
    "componentes/ruleta-420/marcador.js",
  ]) {
    assert.equal(archivos.includes(reutilizado), true, reutilizado);
  }
  for (const prohibido of archivos) {
    assert.equal(/^app\/api\//.test(prohibido), false, prohibido);
    assert.equal(prohibido.startsWith("lib/supabase/"), false, prohibido);
    assert.notEqual(prohibido, "lib/ruleta-420/servidor.js");
    assert.notEqual(prohibido, "componentes/ruleta-420/juego-ruleta.js");
    assert.notEqual(prohibido, "componentes/ruleta-420/modal-presentacion.js");
  }
  assert.equal(externos.some((nombre) => nombre.startsWith("@supabase/")), false);
  const fuente = leer("componentes/demo/juego-420-demo.js");
  assert.equal(/fetch\s*\(/.test(fuente), false);
  assert.equal(fuente.includes("sessionStorage"), false);
  assert.equal(fuente.includes("/api/expo-cannabis"), false);
  assert.equal(fuente.includes("modal-presentacion"), false);
  const original = leer("componentes/ruleta-420/juego-ruleta.js");
  assert.match(original, /\/api\/expo-cannabis\/ruleta/);
  assert.match(original, /\/api\/expo-cannabis\/participar/);
});

test("la landing y la demo de cultivos no enlazan la demostración del juego", () => {
  const landing = path.join(RAIZ, "componentes", "landing");
  for (const nombre of readdirSync(landing)) {
    if (!nombre.endsWith(".js")) continue;
    assert.equal(leer(`componentes/landing/${nombre}`).includes("/demo/juego-420"), false, nombre);
  }
  assert.equal(leer("app/demo/page.js").includes("/demo/juego-420"), false);
  assert.equal(leer("lib/navegacion.js").includes("/demo/juego-420"), false);
});

function resolverImport(desde, especificador) {
  let base;
  if (especificador.startsWith("@/")) base = path.join(RAIZ, especificador.slice(2));
  else if (especificador.startsWith(".")) base = path.resolve(path.dirname(desde), especificador);
  else return null;
  for (const candidato of [
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mjs`,
    path.join(base, "index.js"),
    `${base}.scss`,
    base,
  ]) {
    if (!existsSync(candidato)) continue;
    if (/\.scss$/.test(candidato)) return candidato;
    if (/\.(m?js|jsx)$/.test(candidato)) return candidato;
  }
  return undefined;
}

function grafoImportaciones(entradas) {
  const visitados = new Set();
  const externos = new Set();
  const pendientes = entradas.map((entrada) => path.join(RAIZ, entrada));
  const patron = /(?:import|export)\s[^"'`;]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;
  while (pendientes.length) {
    const archivo = pendientes.pop();
    if (visitados.has(archivo)) continue;
    visitados.add(archivo);
    if (/\.scss$/.test(archivo)) continue;
    const fuente = readFileSync(archivo, "utf8");
    for (const coincidencia of fuente.matchAll(patron)) {
      const especificador = coincidencia[1] || coincidencia[2] || coincidencia[3];
      const resuelto = resolverImport(archivo, especificador);
      if (resuelto === null) externos.add(especificador);
      else if (resuelto) pendientes.push(resuelto);
      else assert.fail(`No se pudo resolver ${especificador} desde ${archivo}`);
    }
  }
  return {
    archivos: [...visitados].map((archivo) => path.relative(RAIZ, archivo).split(path.sep).join("/")),
    externos: [...externos],
  };
}
