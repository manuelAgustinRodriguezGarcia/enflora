import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { tokenDePieza } from "../lib/publicidad/medicion.js";
import { hallazgosSqlAdministrativo } from "./ayudas/sintaxis-sql-admin.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const ADMIN = "33333333-3333-4333-8333-333333333333";
const USUARIO = "99999999-9999-4999-8999-999999999999";
const TOKEN_A = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const TOKEN_B = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const TOKEN_C = "cccccccccccccccccccccccccccccccc";
const CUPO = "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd";

function leer(nombre) {
  return fs.readFileSync(path.join(RAIZ, nombre), "utf8");
}

function json(valor) {
  return typeof valor === "string" ? JSON.parse(valor) : valor;
}

test("el token de una pieza es estable y no choca con el de otra", () => {
  const base = "0123456789abcdef0123456789abcdef";
  assert.equal(tokenDePieza(base, ""), base);
  const primera = tokenDePieza(base, "11111111-1111-4111-8111-111111111111");
  const segunda = tokenDePieza(base, "22222222-2222-4222-8222-222222222222");
  assert.match(primera, /^[a-f0-9]{32}$/);
  assert.notEqual(primera, base);
  assert.notEqual(primera, segunda);
  assert.equal(tokenDePieza(base, "11111111-1111-4111-8111-111111111111"), primera);
  assert.equal(tokenDePieza("corto", "11111111-1111-4111-8111-111111111111"), "");
});

test("la pantalla completa no cuenta el cierre como clic y no pide el anuncio en la carga", () => {
  const vista = leer("componentes/intersticial-publicitario.js");
  const ruta = leer("app/api/publicidad/intersticial/route.js");
  assert.match(vista, /intersticial__anunciante/);
  assert.match(vista, /role="dialog"/);
  assert.equal(vista.includes("intersticial__etiqueta"), false);
  assert.match(vista, /Cerrar/);
  assert.match(vista, /Escape/);
  assert.equal(vista.includes("medirCampana(pieza.campanaId, \"clic\""), true);
  assert.equal(/onClick=\{\(\) => setSaliendo\(true\)\}/.test(vista), true);
  assert.match(vista, /precargar/);
  assert.match(ruta, /plusActivo === false/);
  assert.match(ruta, /licenciaVigente === false/);
  assert.match(ruta, /reclamar_intersticial/);
  assert.equal(ruta.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
});

test("la migración final es incremental y no reescribe el historial", () => {
  const sql = leer("supabase/publicidad-final.sql");
  assert.deepEqual(hallazgosSqlAdministrativo(sql), []);
  assert.match(sql, /^begin;/m);
  assert.match(sql, /^commit;/m);
  assert.equal(sql.includes("delete from public.partners_eventos"), false);
  assert.equal(sql.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.match(sql, /pieza_id uuid/);
  assert.match(sql, /partners_intersticial_cuenta/);
});

async function preparar(PGlite) {
  const db = new PGlite();
  await db.exec(`
    create schema if not exists auth;
    create or replace function auth.uid()
    returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
    end
    $$;
    grant anon, authenticated, service_role to current_user;
    grant usage on schema public to anon, authenticated, service_role;
  `);
  await db.exec(leer("supabase/partners.sql"));
  await db.exec(leer("supabase/admin-partners.sql"));
  await db.exec(leer("supabase/promociones.sql"));
  await db.exec("grant select on table public.comercios_asociados to anon, authenticated");
  await db.exec(leer("supabase/publicidad-piezas.sql"));
  await db.exec(`
    create schema if not exists storage;
    create table if not exists storage.buckets (
      id text primary key,
      name text,
      public boolean,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
  `);
  await db.exec(leer("supabase/publicidad-storage.sql"));
  await db.exec(leer("supabase/publicidad-selector.sql"));
  await db.exec(leer("supabase/publicidad-final.sql"));
  await db.exec(leer("supabase/publicidad-final.sql"));
  return db;
}

async function como(db, rol, sql, params = []) {
  await db.exec(`set role ${rol}`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}

async function rpc(db, nombre, params) {
  const resultado = await como(db, "service_role", `select public.${nombre}(${params.map((_, i) => `$${i + 1}`).join(", ")}) as dato`, params);
  return json(resultado.rows[0].dato);
}

test("PostgreSQL separa las piezas, conserva el historial y frena la pantalla completa", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = await preparar(PGlite);
  const fechas = (await db.query("select current_date::text as hoy")).rows[0];
  const comercio = await rpc(db, "alta_comercio_partners_admin", [
    ADMIN, "Vivero Norte", "Plantas", "https://marca.example", "visibilidad", fechas.hoy, "", "", "https://marca.example/logo.webp", "https://marca.example/vivero",
  ]);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, comercio.id, "aprobar"]);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, comercio.id, "activar"]);
  const campana = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, comercio.id, "Mixta", "", "inicio", "https://marca.example/mixta", fechas.hoy, "", 4,
    "comercial", "banner", "gratuito", "Plantines", "Una promo", "Conocer", 14, "no", "no",
  ]);
  const guardada = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    0,
    JSON.stringify([
      { id: null, posicion: 1, imagen_url: "https://marca.example/mas-a.webp", texto_alt: "Banner Menú Más A", ubicacion: "menu_mas", formato: "banner", enlace: "https://marca.example/a", activa: true },
      { id: null, posicion: 2, imagen_url: "https://marca.example/mas-b.webp", texto_alt: "Banner Menú Más B", ubicacion: "menu_mas", formato: "banner", enlace: "https://marca.example/b", activa: true },
      { id: null, posicion: 3, imagen_url: "https://marca.example/full.webp", texto_alt: "Pantalla completa", ubicacion: "intersticial", formato: "intersticial", enlace: "https://marca.example/full", activa: true },
    ]),
  ]);
  assert.equal(guardada.ok, true);
  assert.equal((await rpc(db, "estado_campana_partners_admin", [ADMIN, campana.id, "activa"])).estado, "activa");
  const piezas = (await rpc(db, "listar_piezas_partners_admin", [ADMIN, campana.id])).piezas;
  assert.equal(piezas.length, 3);
  const menuA = piezas.find((pieza) => pieza.texto_alt === "Banner Menú Más A");
  const menuB = piezas.find((pieza) => pieza.texto_alt === "Banner Menú Más B");
  const pantalla = piezas.find((pieza) => pieza.ubicacion === "intersticial");

  const historico = await como(db, "anon", "select public.registrar_evento_publicidad($1, 'impresion', $2, $3) as dato", [campana.id, TOKEN_A, CUPO]);
  assert.equal(json(historico.rows[0].dato).contado, true);
  const clicA = await como(db, "anon", "select public.registrar_evento_publicidad($1, 'clic', $2, $3, $4) as dato", [campana.id, TOKEN_B, CUPO, menuA.id]);
  const clicB = await como(db, "anon", "select public.registrar_evento_publicidad($1, 'impresion', $2, $3, $4) as dato", [campana.id, TOKEN_C, CUPO, menuB.id]);
  const pantallaEvento = await como(db, "anon", "select public.registrar_evento_publicidad($1, 'clic', $2, $3, $4) as dato", [
    campana.id, "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", CUPO, pantalla.id,
  ]);
  assert.equal(json(clicA.rows[0].dato).contado, true);
  assert.equal(json(clicB.rows[0].dato).contado, true);
  assert.equal(json(pantallaEvento.rows[0].dato).contado, true);
  const repetido = await como(db, "anon", "select public.registrar_evento_publicidad($1, 'clic', $2, $3, $4) as dato", [campana.id, TOKEN_B, CUPO, menuA.id]);
  assert.equal(json(repetido.rows[0].dato).contado, false);
  const ajena = await como(db, "anon", "select public.registrar_evento_publicidad($1, 'clic', $2, $3, $4) as dato", [
    campana.id, "ffffffffffffffffffffffffffffffff", CUPO, "11111111-1111-4111-8111-111111111111",
  ]);
  assert.equal(json(ajena.rows[0].dato).codigo, "no_visible");

  const metricas = await rpc(db, "metricas_campana_partners_admin", [ADMIN, campana.id]);
  assert.equal(metricas.impresiones, 2);
  assert.equal(metricas.clics, 2);
  assert.equal(metricas.piezas.find((pieza) => pieza.id === menuA.id).clics, 1);
  assert.equal(metricas.piezas.find((pieza) => pieza.id === menuB.id).impresiones, 1);
  assert.equal(metricas.piezas.find((pieza) => pieza.id === pantalla.id).clics, 1);
  const comercioMetricas = await rpc(db, "metricas_comercio_partners_admin", [ADMIN, comercio.id]);
  assert.equal(comercioMetricas.impresiones, 2);
  assert.equal(comercioMetricas.clics, 2);
  assert.equal(comercioMetricas.por_ubicacion.find((fila) => fila.ubicacion === "intersticial").clics, 1);
  assert.equal(comercioMetricas.por_ubicacion.find((fila) => fila.ubicacion === "menu_mas").impresiones, 1);
  assert.equal(JSON.stringify(metricas).includes(USUARIO), false);

  const ventana = (await db.query("select now() - interval '1 day' as desde, now() + interval '1 day' as hasta")).rows[0];
  const resumen = await rpc(db, "resumen_partners_admin", [ventana.desde, ventana.hasta]);
  assert.equal(resumen.por_ubicacion.length, 4);
  assert.equal(resumen.por_ubicacion.find((fila) => fila.ubicacion === "inicio").impresiones, 1);

  await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    guardada.version,
    JSON.stringify([
      { id: menuA.id, posicion: 2, imagen_url: menuA.imagen_url, texto_alt: menuA.texto_alt, ubicacion: "menu_mas", formato: "banner", enlace: menuA.enlace, activa: true },
      { id: menuB.id, posicion: 1, imagen_url: menuB.imagen_url, texto_alt: menuB.texto_alt, ubicacion: "menu_mas", formato: "banner", enlace: menuB.enlace, activa: true },
    ]),
  ]);
  const despues = await rpc(db, "metricas_campana_partners_admin", [ADMIN, campana.id]);
  const retirada = despues.piezas.find((pieza) => pieza.id === pantalla.id);
  assert.equal(retirada.retirada, true);
  assert.equal(retirada.clics, 1);
  assert.equal(despues.impresiones, 2);

  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [USUARIO]);
  const primero = json((await como(db, "authenticated", "select public.reclamar_intersticial($1, $2) as dato", [campana.id, pantalla.id])).rows[0].dato);
  assert.equal(primero.reclamado, false);
  const restaurada = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    guardada.version + 1,
    JSON.stringify([
      { id: menuA.id, posicion: 1, imagen_url: menuA.imagen_url, texto_alt: menuA.texto_alt, ubicacion: "menu_mas", formato: "banner", enlace: menuA.enlace, activa: true },
      { id: null, posicion: 2, imagen_url: "https://marca.example/full.webp", texto_alt: "Pantalla completa", ubicacion: "intersticial", formato: "intersticial", enlace: "https://marca.example/full", activa: true },
    ]),
  ]);
  assert.equal(restaurada.ok, true);
  const pantallaNueva = restaurada.piezas.find((pieza) => pieza.ubicacion === "intersticial");
  const reclamada = json((await como(db, "authenticated", "select public.reclamar_intersticial($1, $2) as dato", [campana.id, pantallaNueva.id])).rows[0].dato);
  assert.equal(reclamada.reclamado, true);
  const seguida = json((await como(db, "authenticated", "select public.reclamar_intersticial($1, $2) as dato", [campana.id, pantallaNueva.id])).rows[0].dato);
  assert.equal(seguida.reclamado, false);
  await db.query("update public.partners_intersticial_cuenta set impresion_en = now() - interval '8 days' where usuario_id = $1", [USUARIO]);
  const estricta = json((await como(db, "authenticated", "select public.reclamar_intersticial($1, $2) as dato", [campana.id, pantallaNueva.id])).rows[0].dato);
  assert.equal(estricta.reclamado, false);
  await db.query("update public.partners_intersticial_campana set impresion_en = now() - interval '15 days' where usuario_id = $1", [USUARIO]);
  const libre = json((await como(db, "authenticated", "select public.reclamar_intersticial($1, $2) as dato", [campana.id, pantallaNueva.id])).rows[0].dato);
  assert.equal(libre.reclamado, true);
  await assert.rejects(() => como(db, "anon", "select public.reclamar_intersticial($1, $2)", [campana.id, pantallaNueva.id]));

  await rpc(db, "estado_campana_partners_admin", [ADMIN, campana.id, "pausada"]);
  await db.query("update public.partners_intersticial_cuenta set impresion_en = now() - interval '8 days' where usuario_id = $1", [USUARIO]);
  await db.query("update public.partners_intersticial_campana set impresion_en = now() - interval '15 days' where usuario_id = $1", [USUARIO]);
  const pausada = json((await como(db, "authenticated", "select public.reclamar_intersticial($1, $2) as dato", [campana.id, pantallaNueva.id])).rows[0].dato);
  assert.equal(pausada.reclamado, false);
});
