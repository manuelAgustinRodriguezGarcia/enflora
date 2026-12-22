import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { esRutaApp, esRutaPublica } from "../lib/navegacion.js";
import { superficiePermitePublicidad } from "../lib/promociones.js";

function leer(ruta) {
  return readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");
}

test("el login muestra el olvido de contraseña debajo del botón de entrar", () => {
  const login = leer("componentes/formulario-entrar.js");
  const boton = login.indexOf("formulario__enviar formulario__enviar--escritorio");
  const deslizar = login.indexOf("formulario__deslizar");
  const olvido = login.indexOf('href="/recuperar"');
  const alta = login.indexOf('href="/registro"');

  assert.ok(boton > 0);
  assert.ok(deslizar > boton);
  assert.ok(olvido > deslizar);
  assert.ok(alta > olvido);
  assert.match(login, /¿Olvidaste tu contraseña\?/);
});

test("la recuperación pide el email y no revela si la cuenta existe", () => {
  const accion = leer("app/acciones/sesion.js");
  const pagina = leer("app/recuperar/page.js");
  const formulario = leer("componentes/formulario-recuperar.js");

  assert.match(accion, /export async function recuperarContrasena/);
  assert.match(accion, /resetPasswordForEmail/);
  assert.match(accion, /\/correo\/recuperar/);
  assert.match(accion, /Si hay una cuenta con ese email/);
  assert.match(pagina, /FormularioRecuperar/);
  assert.match(formulario, /useActionState\(recuperarContrasena, null\)/);
});

test("el enlace del correo conserva la sesión para elegir la nueva contraseña", () => {
  const recuperar = leer("app/correo/recuperar/route.js");
  const confirmar = leer("app/correo/confirmar/route.js");
  const nueva = leer("app/nueva-contrasena/page.js");
  const accion = leer("app/acciones/sesion.js");
  const proxy = leer("proxy.js");
  const inicio = leer("app/page.js");

  assert.match(recuperar, /exchangeCodeForSession/);
  assert.match(recuperar, /\/nueva-contrasena/);
  assert.doesNotMatch(recuperar, /signOut/);
  assert.match(confirmar, /tipo === "recovery"/);
  assert.match(nueva, /FormularioNuevaContrasena/);
  assert.match(accion, /export async function actualizarContrasena/);
  assert.match(accion, /updateUser\(\{ password: contrasena \}\)/);
  assert.match(proxy, /\/correo\/recuperar/);
  assert.match(proxy, /ruta === "\/recuperar"/);
  assert.match(proxy, /ruta === "\/nueva-contrasena"/);
  assert.match(inicio, /\/correo\/recuperar/);
});

test("las pantallas de recuperación quedan fuera de la app y de la publicidad", () => {
  assert.equal(esRutaPublica("/recuperar"), true);
  assert.equal(esRutaPublica("/nueva-contrasena"), true);
  assert.equal(esRutaApp("/recuperar"), false);
  assert.equal(esRutaApp("/nueva-contrasena"), false);
  assert.equal(superficiePermitePublicidad("/recuperar"), false);
  assert.equal(superficiePermitePublicidad("/nueva-contrasena"), false);
});
