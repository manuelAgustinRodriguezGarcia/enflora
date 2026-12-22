import assert from "node:assert/strict";
import test from "node:test";

import {
  destinoNavegacionPerfil,
  esNavegacionSalidaPerfil,
} from "../lib/perfil/salida-sin-guardar.js";

test("detecta salida desde /perfil hacia otra sección", () => {
  assert.equal(esNavegacionSalidaPerfil("/perfil", "/inicio"), true);
  assert.equal(esNavegacionSalidaPerfil("/perfil", "/cultivos"), true);
  assert.equal(esNavegacionSalidaPerfil("/perfil", "/perfil/feedback"), true);
  assert.equal(esNavegacionSalidaPerfil("/perfil", "/perfil"), false);
  assert.equal(esNavegacionSalidaPerfil("/perfil", "/perfil#clima"), false);
  assert.equal(esNavegacionSalidaPerfil("/perfil", "#clima"), false);
  assert.equal(esNavegacionSalidaPerfil("/cultivos", "/inicio"), false);
});

test("arma el destino de navegación desde el href", () => {
  assert.equal(destinoNavegacionPerfil("/cultivos"), "/cultivos");
  assert.equal(destinoNavegacionPerfil("/perfil/feedback"), "/perfil/feedback");
  assert.equal(destinoNavegacionPerfil("https://enflora.local/inicio"), "/inicio");
});
