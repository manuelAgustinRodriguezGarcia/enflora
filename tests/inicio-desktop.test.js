import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const RAIZ = path.resolve(import.meta.dirname, "..");

function leer(relativo) {
  return fs.readFileSync(path.join(RAIZ, relativo), "utf8");
}

test("Inicio conserva las acciones de cultivo", () => {
  const panel = leer("componentes/inicio/panel-inicio.js");

  assert.match(panel, /ACCIONES_CULTIVO/);
  assert.match(panel, /className="inicio__apoyo"/);
  assert.match(panel, /className="inicio__principal"/);
  assert.match(panel, /inicio__seccion--cultivos/);
  assert.match(panel, /No tenés ningún cultivo activo\./);
  assert.match(panel, /IconoNavegacion clave="cultivos"/);
  assert.equal(panel.includes("userAgent"), false);
  assert.equal(panel.includes("innerWidth"), false);
});

test("el CSS de Inicio adapta escritorio sin reponer un tope global", () => {
  const inicio = leer("estilos/paginas/_inicio.scss");
  const shell = leer("estilos/secciones/_shell-app.scss");
  const base = leer("estilos/base/_base.scss");

  assert.match(inicio, /\.inicio__apoyo,\s*\.inicio__principal \{\s*display: contents;/);
  assert.match(inicio, /@media \(min-width: 64rem\)/);
  assert.match(inicio, /container-name: inicio-pagina/);
  assert.match(inicio, /@container inicio-pagina \(min-width: 56rem\)/);
  assert.match(inicio, /max-width: 88rem/);
  assert.match(inicio, /repeat\(auto-fill, minmax\(min\(100%, 17\.75rem\), 1fr\)\)/);
  assert.match(shell, /max-width: none/);
  assert.match(base, /max-width: 40rem/);
  assert.equal(inicio.includes("userAgent"), false);
});

test("los modales de Inicio no quedan debajo de la sidebar", () => {
  const shell = leer("estilos/secciones/_shell-app.scss");

  assert.match(shell, /body:has\(\.app-sidebar\) \.modal__fondo/);
  assert.match(shell, /body:has\(\.app-sidebar\) \.promo-modal/);
  assert.match(shell, /left: var\(--sidebar-ancho\)/);
});
