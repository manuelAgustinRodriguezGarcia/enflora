import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const RAIZ = path.resolve(import.meta.dirname, "..");

function leer(relativo) {
  return fs.readFileSync(path.join(RAIZ, relativo), "utf8");
}

test("Cultivos conserva acciones y navegación entre niveles", () => {
  const lista = leer("componentes/espacios/contenido-lista-espacios.js");
  const cultivos = leer("app/cultivos/page.js");
  const espacio = leer("app/cultivos/[id]/page.js");
  const unidad = leer("app/cultivos/[id]/unidades/[unidadId]/page.js");
  const planta = leer("app/cultivos/[id]/unidades/[unidadId]/plantas/[plantaId]/page.js");
  const plantas = leer("componentes/seleccion-plantas-unidad.js");

  assert.match(lista, /lista lista--espacios/);
  assert.match(cultivos, /Comparar cultivos/);
  assert.match(cultivos, /espacios__cabecera/);
  assert.match(cultivos, /Scale/);
  assert.match(espacio, /Cultivos activos/);
  assert.match(espacio, /Cultivos finalizados/);
  assert.match(leer("componentes/espacios/lista-unidades-espacio.js"), /lista lista--unidades/);
  assert.match(espacio, /Volver a espacios/);
  assert.match(unidad, /unidad__principal/);
  assert.match(unidad, /unidad__apoyo/);
  assert.match(unidad, /Volver al espacio/);
  assert.match(plantas, /lista lista--plantas/);
  assert.match(plantas, /Seleccionar plantas/);
  assert.match(planta, /planta__principal/);
  assert.match(planta, /planta__apoyo/);
  assert.match(planta, /Volver a la unidad/);
  assert.equal(lista.includes("userAgent"), false);
  assert.equal(unidad.includes("innerWidth"), false);
  assert.equal(planta.includes("innerWidth"), false);
});

test("el CSS de Cultivos adapta escritorio sin reponer un tope global", () => {
  const espacios = leer("estilos/paginas/_espacios.scss");
  const shell = leer("estilos/secciones/_shell-app.scss");
  const base = leer("estilos/base/_base.scss");

  assert.match(espacios, /\.unidad__apoyo,\s*\.unidad__principal,\s*\.planta__principal,\s*\.planta__apoyo,\s*\.planta__acciones \{\s*display: contents;/);
  assert.match(espacios, /@media \(min-width: 64rem\)/);
  assert.match(espacios, /container-name: cultivos-pagina/);
  assert.match(espacios, /@container cultivos-pagina \(min-width: 56rem\)/);
  assert.match(espacios, /max-width: 88rem/);
  assert.match(espacios, /\.espacio\.espacio--formulario:not\(\.demo-modulo\)/);
  assert.match(espacios, /max-width: 40rem/);
  assert.match(espacios, /repeat\(auto-fill, minmax\(min\(100%, 20\.5rem\), 1fr\)\)/);
  assert.match(espacios, /repeat\(auto-fill, minmax\(min\(100%, 17\.75rem\), 1fr\)\)/);
  assert.match(shell, /max-width: none/);
  assert.match(base, /max-width: 40rem/);
  assert.equal(espacios.includes("userAgent"), false);
});

test("los modales y el visor de Cultivos no quedan debajo de la sidebar", () => {
  const shell = leer("estilos/secciones/_shell-app.scss");

  assert.match(shell, /body:has\(\.app-sidebar\) \.modal__fondo/);
  assert.match(shell, /body:has\(\.app-sidebar\) \.visor-fotos__fondo/);
  assert.match(shell, /body:has\(\.app-sidebar\) \.visor-fotos__vista/);
  assert.match(shell, /left: var\(--sidebar-ancho\)/);
});
