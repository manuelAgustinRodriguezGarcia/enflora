import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { DESTINOS_MAS, DESTINOS_NAVEGACION } from "../lib/navegacion.js";

const RAIZ = path.resolve(import.meta.dirname, "..");

function leer(relativo) {
  return fs.readFileSync(path.join(RAIZ, relativo), "utf8");
}

test("el shell autenticado monta sidebar y bottom nav sin duplicar rutas", () => {
  const layout = leer("app/layout.js");
  const sidebar = leer("componentes/sidebar-app.js");
  const nav = leer("componentes/bottom-nav.js");

  assert.match(layout, /SidebarApp/);
  assert.match(layout, /BottomNav/);
  assert.match(layout, /id="contenido-principal"/);
  assert.match(sidebar, /DESTINOS_NAVEGACION/);
  assert.match(sidebar, /DESTINOS_MAS/);
  assert.match(sidebar, /destinoActivo/);
  assert.match(sidebar, /esRutaApp/);
  assert.match(sidebar, /href="\/perfil"/);
  assert.match(nav, /DESTINOS_NAVEGACION/);
  assert.match(nav, /PerfilMenuMas/);
  assert.equal(sidebar.includes("userAgent"), false);
  assert.equal(layout.includes("userAgent"), false);
});

test("el menú Más muestra el perfil debajo de la grilla", () => {
  const nav = leer("componentes/bottom-nav.js");
  const perfil = leer("componentes/perfil-menu-mas.js");
  const css = leer("estilos/secciones/_bottom-nav.scss");
  assert.match(nav, /<PerfilMenuMas/);
  assert.match(perfil, /Ir a mi perfil/);
  assert.match(perfil, /href="\/perfil"/);
  assert.match(css, /&__perfil \{[\s\S]*background: var\(--brand-accent\);/);
  assert.match(css, /&__perfil-foto \{[\s\S]*border-radius: 50%;/);
});

test("la sidebar reutiliza las mismas secciones que la navegación existente", () => {
  assert.deepEqual(
    DESTINOS_NAVEGACION.map((item) => item.clave),
    ["inicio", "cultivos", "registro", "flora"]
  );
  assert.deepEqual(
    DESTINOS_MAS.map((item) => item.clave),
    ["historial", "galeria", "geneticas", "mezclas", "productos", "calendario"]
  );
});

test("el CSS oculta la bottom nav desde 64rem y conserva el shell mobile", () => {
  const shell = leer("estilos/secciones/_shell-app.scss");
  const sidebar = leer("estilos/secciones/_sidebar-app.scss");
  const base = leer("estilos/base/_base.scss");
  const tokens = leer("estilos/base/_tokens.scss");

  assert.match(sidebar, /\.app-sidebar \{\s*display: none;/);
  assert.match(shell, /@media \(min-width: 64rem\)/);
  assert.match(shell, /\.bottom-nav:not\(\.demo-nav\) \{\s*display: none;/);
  assert.match(shell, /max-width: none/);
  assert.match(shell, /--space-bottom-nav:/);
  assert.match(base, /max-width: 40rem/);
  assert.match(tokens, /--bp-desktop: 64rem/);
  assert.match(tokens, /--bp-tablet: 48rem/);
  assert.match(tokens, /--bp-desktop-amplio: 90rem/);
  assert.equal(shell.includes("userAgent"), false);
});

test("la grilla del menú Más se ve completa en mobile sin scroll interno", () => {
  const nav = leer("estilos/secciones/_bottom-nav.scss");
  assert.match(nav, /ul#\{\&\}__grilla \{[\s\S]*overflow: visible;/);
  assert.equal(nav.includes("max-height: min(28rem, 70svh)"), false);
  assert.match(nav, /100svh - var\(--enflora-altura-barra-inferior/);
});
