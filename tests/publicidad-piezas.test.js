import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { guardarPiezasPartners, leerPiezasPartners } from "../lib/admin/partners.js";
import { obtenerAdmin } from "../lib/admin/autorizacion.js";
import { ACCESO_DATOS_ADMIN, evaluarSolicitudAdmin } from "../lib/admin/politica.js";
import {
  RPC_GUARDAR_PIEZAS,
  RPC_LISTAR_PIEZAS,
  argumentosGuardarPiezas,
  combinacionPiezaPermitida,
  mensajePartners,
  presentarPiezas,
  validarGuardadoPiezas,
} from "../lib/admin/partners-reglas.js";
import { hallazgosSqlAdministrativo, cuerpoSql } from "./ayudas/sintaxis-sql-admin.js";
import { conSupabaseFalso } from "./ayudas/supabase-falso.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const ADMIN = "33333333-3333-4333-8333-333333333333";
const ORIGEN = "https://proyecto-falso.supabase.test";
const IMAGEN_A = "https://marca.example/mas-a.webp";
const IMAGEN_B = "https://marca.example/mas-b.webp";
const IMAGEN_C = "https://marca.example/pantalla.webp";

function leer(nombre) {
  return fs.readFileSync(path.join(RAIZ, "supabase", nombre), "utf8");
}

function json(valor) {
  return typeof valor === "string" ? JSON.parse(valor) : valor;
}

function usuario() {
  return { id: ADMIN, email: "persona@example.com", email_confirmed_at: "2026-01-01T00:00:00Z", is_anonymous: false };
}

function respuesta(cuerpo, estado = 200) {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: { "content-type": "application/json" } });
}

function pieza(extra) {
  return {
    posicion: 1,
    imagen_url: IMAGEN_A,
    texto_alt: "Banner del vivero",
    ubicacion: "menu_mas",
    formato: "banner",
    enlace: "https://marca.example/vivero",
    activa: true,
    ...extra,
  };
}

function ficha(extra = {}) {
  return {
    ok: true,
    campana_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    estado: "borrador",
    piezas_preparadas: true,
    version: 1,
    origen: "piezas",
    piezas: [],
    ...extra,
  };
}

test("la migración de piezas no toca el historial ni abre eventos al público", () => {
  const texto = leer("publicidad-piezas.sql");
  const cuerpo = cuerpoSql(texto);
  assert.deepEqual(hallazgosSqlAdministrativo(texto), []);
  assert.equal(/drop table/.test(cuerpo), false);
  assert.equal(/insert into storage\.buckets/.test(cuerpo), false);
  assert.equal(/alter table public\.partners_eventos|insert into public\.partners_eventos|update public\.partners_eventos/.test(cuerpo), false);
  assert.equal(/alter table public\.partners_frecuencia|insert into public\.partners_frecuencia|update public\.partners_frecuencia/.test(cuerpo), false);
  assert.equal(/pieza_url\s*=/.test(cuerpo), false);
  assert.equal(/set estado/.test(cuerpo), false);
  assert.match(cuerpo, /piezas_preparadas boolean not null default false/);
  assert.match(cuerpo, /unique \(campana_id, posicion\) deferrable initially deferred/);
  assert.match(cuerpo, /menu_mas' and formato = 'banner'/);
  assert.match(cuerpo, /intersticial' and formato = 'intersticial'/);
  assert.match(cuerpo, /revoke all on table public\.partners_piezas from public, anon, authenticated, service_role/);
  assert.match(cuerpo, /grant execute on function public\.guardar_piezas_partners_admin\(uuid, uuid, integer, text\) to service_role/);
  assert.equal(/grant .* on table public\.partners_piezas to anon/.test(cuerpo), false);
  assert.match(cuerpo, /^begin;$/m);
  assert.match(cuerpo, /^commit;$/m);
  assert.equal((cuerpo.match(/^begin;$/gm) || []).length, 1);
  assert.equal((cuerpo.match(/^commit;$/gm) || []).length, 1);
  assert.match(cuerpo, /partners_admin_url\(text,boolean\)/);
  assert.match(cuerpo, /partners_admin_auditar\(uuid,text,text,uuid,text,text\)/);
  assert.match(cuerpo, /left\(v_crudo, 2\) = '\/\/'/);
  assert.equal(texto.includes("fallo_inyectado"), false);
  assert.match(texto, /no debe reaparecer el banner heredado/);
  assert.match(texto, /enflora-fotos/);
  assert.equal(fs.readFileSync(path.join(RAIZ, "supabase/admin-partners.sql"), "utf8").includes("partners_piezas"), false);
  assert.equal(fs.readFileSync(path.join(RAIZ, "supabase/promociones.sql"), "utf8").includes("partners_piezas"), false);
  assert.equal(fs.readFileSync(path.join(RAIZ, "componentes/bottom-nav.js"), "utf8").includes("partners_piezas"), false);
});

test("valida tres piezas, rechaza la cuarta y no publica la campaña", () => {
  assert.equal(combinacionPiezaPermitida("menu_mas", "banner"), true);
  assert.equal(combinacionPiezaPermitida("menu_mas", "intersticial"), false);
  assert.equal(combinacionPiezaPermitida("intersticial", "intersticial"), true);
  assert.equal(combinacionPiezaPermitida("listado_cultivos", "modal"), false);
  const campana = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const valido = validarGuardadoPiezas({
    campana,
    version: 0,
    tipo: "comercial",
    piezas: [
      pieza({ posicion: 1 }),
      pieza({ posicion: 2, imagen_url: IMAGEN_B, texto_alt: "Segundo banner" }),
      pieza({ posicion: 3, imagen_url: IMAGEN_C, texto_alt: "Pantalla completa", ubicacion: "intersticial", formato: "intersticial" }),
    ],
  });
  assert.equal(valido.ok, true);
  const argumentos = argumentosGuardarPiezas(ADMIN, valido);
  assert.equal(typeof argumentos.p_piezas, "string");
  assert.equal(argumentos.p_piezas.startsWith("["), true);
  assert.equal("p_estado" in argumentos, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, piezas: [] }).ok, true);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, piezas: [pieza(), pieza({ posicion: 1, imagen_url: IMAGEN_B })] }).ok, false);
  assert.equal(validarGuardadoPiezas({
    campana,
    version: 0,
    piezas: [pieza(), pieza({ posicion: 2 }), pieza({ posicion: 3, ubicacion: "intersticial", formato: "intersticial" }), pieza({ posicion: 3 })],
  }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, piezas: [pieza({ posicion: 4 })] }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, piezas: [pieza({ enlace: "http://marca.example" })] }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, tipo: "comercial", piezas: [pieza({ enlace: "/pagos/plus" })] }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, tipo: "interna", piezas: [pieza({ enlace: "/pagos/plus" })] }).ok, true);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, tipo: "interna", piezas: [pieza({ enlace: "//pagos/plus" })] }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, tipo: "interna", piezas: [pieza({ enlace: "/admin" })] }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, tipo: "interna", piezas: [pieza({ enlace: "/admin/partners" })] }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, tipo: "interna", piezas: [pieza({ enlace: "/api" })] }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, tipo: "interna", piezas: [pieza({ enlace: "/api/publicidad" })] }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, piezas: [pieza({ formato: "intersticial" })] }).ok, false);
  assert.equal(validarGuardadoPiezas({ campana, version: 0, piezas: [pieza({ texto_alt: "sin publicidad" })] }).ok, false);
  assert.equal(presentarPiezas(ficha()).ok, true);
  assert.equal(presentarPiezas(ficha({ origen: "heredada", piezas_preparadas: true })).ok, false);
  assert.equal(presentarPiezas(ficha({ origen: "heredada", piezas_preparadas: false })).ok, true);
  assert.match(mensajePartners("conflicto"), /Volvé a cargar/);
});

test("el módulo partners puede guardar piezas y otro módulo no llega a la base", async () => {
  const campana = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const destino = { origen: ORIGEN };
  const validado = validarGuardadoPiezas({ campana, version: 2, piezas: [pieza()] });
  const cuerpo = JSON.stringify(argumentosGuardarPiezas(ADMIN, validado));
  assert.equal(evaluarSolicitudAdmin(ACCESO_DATOS_ADMIN.partners, {
    metodo: "POST",
    url: `${ORIGEN}/rest/v1/rpc/${RPC_GUARDAR_PIEZAS}`,
    cabeceras: new Headers({ accept: "application/json", "content-type": "application/json" }),
    cuerpo,
  }, destino).ok, true);
  assert.equal(evaluarSolicitudAdmin(ACCESO_DATOS_ADMIN.partners, {
    metodo: "POST",
    url: `${ORIGEN}/rest/v1/rpc/${RPC_GUARDAR_PIEZAS}`,
    cabeceras: new Headers({ accept: "application/json", "content-type": "application/json" }),
    cuerpo: JSON.stringify({ p_admin: ADMIN, p_campana: campana, p_piezas: [{ posicion: 1 }], p_version: 0 }),
  }, destino).ok, false);
  assert.equal(evaluarSolicitudAdmin(ACCESO_DATOS_ADMIN.partners, {
    metodo: "GET",
    url: `${ORIGEN}/rest/v1/partners_piezas?select=imagen_url`,
    cabeceras: new Headers({ accept: "application/json" }),
  }, destino).ok, false);
  assert.equal(evaluarSolicitudAdmin(ACCESO_DATOS_ADMIN.flora_ia, {
    metodo: "POST",
    url: `${ORIGEN}/rest/v1/rpc/${RPC_LISTAR_PIEZAS}`,
    cabeceras: new Headers({ accept: "application/json", "content-type": "application/json" }),
    cuerpo: JSON.stringify({ p_admin: ADMIN, p_campana: campana }),
  }, destino).motivo, "rpc_no_permitida");

  const guardada = ficha({
    piezas: [{
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      posicion: 1,
      imagen_url: IMAGEN_A,
      texto_alt: "Banner del vivero",
      ubicacion: "menu_mas",
      formato: "banner",
      enlace: "https://marca.example/vivero",
      activa: true,
    }],
  });
  await conSupabaseFalso({
    usuario: usuario(),
    entorno: { ADMIN_IDS_PARTNERS: ADMIN },
    rest: () => respuesta(guardada),
  }, async (entorno) => {
    const autorizacion = await obtenerAdmin("partners");
    const resultado = await guardarPiezasPartners(autorizacion.credencial, { campana, version: 0, piezas: [pieza()] });
    assert.equal(resultado.estado, "listo");
    assert.equal(resultado.ficha.estado, "borrador");
    assert.equal(entorno.rest[0].url.pathname, `/rest/v1/rpc/${RPC_GUARDAR_PIEZAS}`);
    const enviado = JSON.parse(entorno.rest[0].cuerpo);
    assert.equal(enviado.p_estado, undefined);
    assert.equal(typeof enviado.p_piezas, "string");
  });
  await conSupabaseFalso({
    usuario: usuario(),
    entorno: { ADMIN_IDS_PARTNERS: ADMIN },
    rest: () => respuesta({ ok: false, codigo: "conflicto" }),
  }, async (entorno) => {
    const autorizacion = await obtenerAdmin("partners");
    const resultado = await guardarPiezasPartners(autorizacion.credencial, { campana, version: 0, piezas: [pieza()] });
    assert.equal(resultado.estado, "conflicto");
    assert.equal(entorno.rest.length, 1);
  });
  await conSupabaseFalso({ usuario: usuario(), entorno: { ADMIN_IDS_PLANES: ADMIN } }, async (entorno) => {
    const planes = await obtenerAdmin("planes");
    assert.equal((await leerPiezasPartners(planes.credencial, campana)).estado, "denegado");
    assert.equal(entorno.rest.length, 0);
  });
  await conSupabaseFalso({
    usuario: usuario(),
    entorno: { ADMIN_IDS_PARTNERS: ADMIN },
    rest: () => respuesta(guardada),
  }, async (entorno) => {
    const autorizacion = await obtenerAdmin("partners");
    const invalido = await guardarPiezasPartners(autorizacion.credencial, { campana, version: 0, piezas: [pieza({ posicion: 4 })] });
    assert.equal(invalido.estado, "consulta");
    assert.equal(entorno.rest.length, 0);
  });
});

function esPermiso(error) {
  return error?.code === "42501" || /permission denied/i.test(String(error?.message || ""));
}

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
  await db.exec(leer("partners.sql"));
  await db.exec(leer("admin-partners.sql"));
  await db.exec(leer("promociones.sql"));
  // Los scripts históricos no repiten el GRANT que Supabase da por defecto.
  // Sin eso, la política pública no puede leer el comercio al evaluar la campaña.
  await db.exec("grant select on table public.comercios_asociados to anon, authenticated");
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

function piezasJson(piezas) {
  return JSON.stringify(piezas.map((item) => ({
    id: item.id ?? null,
    posicion: item.posicion,
    imagen_url: item.imagen_url,
    texto_alt: item.texto_alt,
    ubicacion: item.ubicacion,
    formato: item.formato,
    enlace: item.enlace ?? "",
    activa: item.activa,
  })));
}

test("PostgreSQL guarda piezas sin publicar la campaña y distingue la herencia", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = await preparar(PGlite);
  const eventosAntes = (await db.query("select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'public.partners_eventos'::regclass and contype = 'u'")).rows.map((fila) => fila.def).sort();
  const ubicacionAntes = (await db.query("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'partners_campanas_ubicacion_valida'")).rows[0].def;

  await db.exec(leer("publicidad-piezas.sql"));
  const comercio = await rpc(db, "alta_comercio_partners_admin", [
    ADMIN, "Vivero Norte", "Plantas", "https://marca.example", "visibilidad", "2026-12-01", "", "", IMAGEN_A, "https://marca.example/vivero",
  ]);
  assert.equal(comercio.ok, true);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, comercio.id, "aprobar"]);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, comercio.id, "activar"]);
  const campana = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, comercio.id, "Primavera", IMAGEN_A, "listado_cultivos", "https://marca.example/vivero", "2026-12-01", "", 10,
    "comercial", "banner", "gratuito,plus", "Primavera", "Plantines", "Ver", 0, "no", "no",
  ]);
  assert.equal(campana.estado, "borrador");
  const activa = await rpc(db, "estado_campana_partners_admin", [ADMIN, campana.id, "activa"]);
  assert.equal(activa.estado, "activa");
  const interna = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, "", "Solo texto", "", "inicio", "/pagos/plus", "2026-12-01", "", 1,
    "interna", "modal", "gratuito", "Sumate", "Cuenta Plus", "Ver Plus", 7, "no", "si",
  ]);
  assert.equal(interna.estado, "borrador");
  await db.query(
    "insert into public.partners_eventos (campana_id, tipo, token) values ($1, 'impresion', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')",
    [campana.id],
  );

  const publica = await como(
    db,
    "anon",
    "select pieza_url, ubicacion, estado, tipo, formato from public.partners_campanas where id = $1",
    [campana.id],
  );
  assert.equal(publica.rows.length, 1);
  assert.equal(publica.rows[0].pieza_url, IMAGEN_A);
  assert.equal(publica.rows[0].ubicacion, "listado_cultivos");
  assert.equal(publica.rows[0].estado, "activa");
  const heredada = await rpc(db, "listar_piezas_partners_admin", [ADMIN, campana.id]);
  assert.equal(heredada.origen, "heredada");
  assert.equal(heredada.piezas_preparadas, false);
  assert.deepEqual(heredada.piezas, []);
  assert.equal(heredada.estado, "activa");

  const altaPiezas = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    0,
    piezasJson([
      pieza({ posicion: 1, texto_alt: "Primer banner" }),
      pieza({ posicion: 2, imagen_url: IMAGEN_B, texto_alt: "Segundo banner" }),
      pieza({ posicion: 3, imagen_url: IMAGEN_C, texto_alt: "Pantalla del vivero", ubicacion: "intersticial", formato: "intersticial" }),
    ]),
  ]);
  assert.equal(altaPiezas.ok, true);
  assert.equal(altaPiezas.estado, "activa");
  assert.equal(altaPiezas.origen, "piezas");
  assert.equal(altaPiezas.version, 1);
  assert.deepEqual(altaPiezas.piezas.map((item) => item.posicion), [1, 2, 3]);
  const ids = altaPiezas.piezas.map((item) => item.id);
  const intercambio = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    1,
    piezasJson([
      { ...altaPiezas.piezas[0], posicion: 2 },
      { ...altaPiezas.piezas[1], posicion: 1 },
      altaPiezas.piezas[2],
    ]),
  ]);
  assert.equal(intercambio.ok, true);
  assert.equal(intercambio.piezas.find((item) => item.posicion === 1).id, ids[1]);
  assert.equal(intercambio.piezas.find((item) => item.posicion === 2).id, ids[0]);
  assert.equal(intercambio.piezas.find((item) => item.posicion === 3).id, ids[2]);
  const enUno = intercambio.piezas.find((item) => item.posicion === 1);
  const enDos = intercambio.piezas.find((item) => item.posicion === 2);
  await db.exec("begin");
  await db.query("update public.partners_piezas set posicion = 2 where id = $1", [enUno.id]);
  await db.query("update public.partners_piezas set posicion = 1 where id = $1", [enDos.id]);
  await db.exec("commit");
  const cruzadas = await db.query(
    "select id, posicion, imagen_url from public.partners_piezas where id in ($1, $2) order by posicion",
    [enUno.id, enDos.id],
  );
  assert.deepEqual(cruzadas.rows, [
    { id: enDos.id, posicion: 1, imagen_url: enDos.imagen_url },
    { id: enUno.id, posicion: 2, imagen_url: enUno.imagen_url },
  ]);
  await db.exec("begin");
  await db.query("update public.partners_piezas set posicion = 1 where id = $1", [enUno.id]);
  await db.query("update public.partners_piezas set posicion = 2 where id = $1", [enDos.id]);
  await db.exec("commit");

  const cuarto = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    intercambio.version,
    piezasJson([
      ...intercambio.piezas,
      pieza({ posicion: 1, imagen_url: IMAGEN_A, texto_alt: "Repetida" }),
    ].slice(0, 3).map((item, indice) => ({ ...item, posicion: indice === 2 ? 1 : item.posicion })).concat([
      pieza({ posicion: 4, texto_alt: "Cuarta" }),
    ])),
  ]);
  assert.equal(cuarto.codigo, "consulta_invalida");
  const repetida = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    intercambio.version,
    piezasJson(intercambio.piezas.map((item) => ({ ...item, posicion: 1 }))),
  ]);
  assert.equal(repetida.codigo, "consulta_invalida");
  const ajena = await rpc(db, "guardar_piezas_partners_admin", [ADMIN, interna.id, 0, piezasJson([{ ...intercambio.piezas[0], posicion: 1 }])]);
  assert.equal(ajena.codigo, "consulta_invalida");
  const enlace = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    intercambio.version,
    piezasJson([{ ...intercambio.piezas[0], enlace: "javascript:alert(1)" }]),
  ]);
  assert.equal(enlace.codigo, "consulta_invalida");
  const formato = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    intercambio.version,
    piezasJson([{ ...intercambio.piezas[0], ubicacion: "menu_mas", formato: "intersticial" }]),
  ]);
  assert.equal(formato.codigo, "consulta_invalida");
  const despues = await rpc(db, "listar_piezas_partners_admin", [ADMIN, campana.id]);
  assert.equal(despues.version, intercambio.version);
  assert.deepEqual(despues.piezas.map((item) => [item.id, item.posicion, item.activa]), intercambio.piezas.map((item) => [item.id, item.posicion, item.activa]));

  const conflicto = await rpc(db, "guardar_piezas_partners_admin", [ADMIN, campana.id, 0, piezasJson(intercambio.piezas)]);
  assert.equal(conflicto.codigo, "conflicto");
  const apagada = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    campana.id,
    intercambio.version,
    piezasJson(intercambio.piezas.map((item) => ({ ...item, activa: false }))),
  ]);
  assert.equal(apagada.ok, true);
  assert.equal(apagada.piezas.every((item) => item.activa === false), true);
  const vacia = await rpc(db, "guardar_piezas_partners_admin", [ADMIN, interna.id, 0, "[]"]);
  assert.equal(vacia.ok, true);
  assert.equal(vacia.estado, "borrador");
  assert.equal(vacia.origen, "piezas");
  assert.deepEqual(vacia.piezas, []);
  const textoSigue = await rpc(db, "listar_piezas_partners_admin", [ADMIN, interna.id]);
  assert.equal(textoSigue.origen, "piezas");
  assert.equal(textoSigue.piezas.length, 0);
  assert.equal((await rpc(db, "listar_piezas_partners_admin", [ADMIN, campana.id])).origen, "piezas");
  const auditoriasAntesRuta = (await db.query("select count(*)::int as total from public.partners_auditoria")).rows[0].total;
  const rutaInterna = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    interna.id,
    textoSigue.version,
    piezasJson([pieza({ enlace: "/pagos/plus", ubicacion: "inicio", formato: "modal", texto_alt: "Cuenta Plus" })]),
  ]);
  assert.equal(rutaInterna.ok, true);
  assert.equal(rutaInterna.estado, "borrador");
  assert.equal(rutaInterna.piezas[0].enlace, "/pagos/plus");
  const dobleBarra = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    interna.id,
    rutaInterna.version,
    piezasJson([{ ...rutaInterna.piezas[0], enlace: "//pagos/plus" }]),
  ]);
  assert.equal(dobleBarra.codigo, "consulta_invalida");
  const rutaAdmin = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    interna.id,
    rutaInterna.version,
    piezasJson([{ ...rutaInterna.piezas[0], enlace: "/admin/partners" }]),
  ]);
  assert.equal(rutaAdmin.codigo, "consulta_invalida");
  const rutaApi = await rpc(db, "guardar_piezas_partners_admin", [
    ADMIN,
    interna.id,
    rutaInterna.version,
    piezasJson([{ ...rutaInterna.piezas[0], enlace: "/api/publicidad" }]),
  ]);
  assert.equal(rutaApi.codigo, "consulta_invalida");
  const rutaSigue = await rpc(db, "listar_piezas_partners_admin", [ADMIN, interna.id]);
  assert.equal(rutaSigue.version, rutaInterna.version);
  assert.deepEqual(rutaSigue.piezas, rutaInterna.piezas);
  assert.equal((await db.query("select count(*)::int as total from public.partners_auditoria")).rows[0].total, auditoriasAntesRuta + 1);

  await assert.rejects(() => como(db, "anon", "select imagen_url from public.partners_piezas"), esPermiso);
  await assert.rejects(() => como(db, "authenticated", "select imagen_url from public.partners_piezas"), esPermiso);
  await assert.rejects(() => como(db, "service_role", "select imagen_url from public.partners_piezas"), esPermiso);
  await assert.rejects(() => como(db, "anon", "select public.listar_piezas_partners_admin($1::uuid, $2::uuid)", [ADMIN, campana.id]), esPermiso);
  await assert.rejects(() => como(db, "authenticated", "select public.listar_piezas_partners_admin($1::uuid, $2::uuid)", [ADMIN, campana.id]), esPermiso);
  await assert.rejects(() => como(db, "anon", "select public.guardar_piezas_partners_admin($1::uuid, $2::uuid, 0, '[]')", [ADMIN, campana.id]), esPermiso);
  await assert.rejects(() => como(db, "authenticated", "select public.guardar_piezas_partners_admin($1::uuid, $2::uuid, 0, '[]')", [ADMIN, campana.id]), esPermiso);
  await assert.rejects(() => como(db, "service_role", "select public.partners_admin_ficha_piezas($1::uuid)", [campana.id]), esPermiso);
  const porServicio = await rpc(db, "listar_piezas_partners_admin", [ADMIN, campana.id]);
  assert.equal(porServicio.ok, true);
  assert.equal(porServicio.estado, "activa");
  const borradorPublico = await como(db, "anon", "select id from public.partners_campanas where id = $1", [interna.id]);
  assert.equal(borradorPublico.rows.length, 0);
  const publicaDespues = await como(db, "anon", "select pieza_url, ubicacion, estado, tipo, formato from public.partners_campanas where id = $1", [campana.id]);
  assert.deepEqual(publicaDespues.rows, publica.rows);

  const antesSegunda = {
    piezas: (await db.query("select id, campana_id, posicion, activa, imagen_url, enlace from public.partners_piezas order by id")).rows,
    eventos: (await db.query("select count(*)::int as total from public.partners_eventos")).rows[0].total,
    estados: (await db.query("select id, estado, pieza_url, piezas_preparadas from public.partners_campanas order by id")).rows,
    auditoria: (await db.query("select id, accion, entidad, antes, despues from public.partners_auditoria order by id")).rows,
  };
  await db.exec(leer("publicidad-piezas.sql"));
  const despuesSegunda = {
    piezas: (await db.query("select id, campana_id, posicion, activa, imagen_url, enlace from public.partners_piezas order by id")).rows,
    eventos: (await db.query("select count(*)::int as total from public.partners_eventos")).rows[0].total,
    estados: (await db.query("select id, estado, pieza_url, piezas_preparadas from public.partners_campanas order by id")).rows,
    auditoria: (await db.query("select id, accion, entidad, antes, despues from public.partners_auditoria order by id")).rows,
  };
  assert.deepEqual(despuesSegunda, antesSegunda);
  assert.equal(despuesSegunda.eventos, 1);
  const comerciales = despuesSegunda.piezas.filter((fila) => fila.campana_id === campana.id);
  assert.equal(comerciales.length, 3);
  assert.equal(comerciales.some((fila) => fila.activa === true), false);
  assert.equal(despuesSegunda.piezas.some((fila) => fila.enlace === "/pagos/plus" && fila.activa === true), true);
  const eventosDespues = (await db.query("select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = 'public.partners_eventos'::regclass and contype = 'u'")).rows.map((fila) => fila.def).sort();
  assert.deepEqual(eventosDespues, eventosAntes);
  assert.equal((await db.query("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'partners_campanas_ubicacion_valida'")).rows[0].def, ubicacionAntes);
  await assert.rejects(
    () => db.query("update public.partners_campanas set ubicacion = 'menu_mas' where id = $1", [campana.id]),
    (error) => error?.code === "23514",
  );
});

test("una tabla de piezas incompatible aborta sin cambios parciales", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = await preparar(PGlite);
  await db.exec("create table public.partners_piezas (id integer primary key)");
  await assert.rejects(() => db.exec(leer("publicidad-piezas.sql")), /estructura incompatible/);
  await restaurar(db);
  const columnas = await db.query("select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = 'partners_piezas' order by column_name");
  assert.deepEqual(columnas.rows, [{ column_name: "id", data_type: "integer" }]);
  const marca = await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'partners_campanas' and column_name = 'piezas_preparadas'");
  assert.equal(marca.rows.length, 0);
  const funcion = await db.query("select proname from pg_proc join pg_namespace on pg_namespace.oid = pg_proc.pronamespace where nspname = 'public' and proname = 'guardar_piezas_partners_admin'");
  assert.equal(funcion.rows.length, 0);
});

async function restaurar(db) {
  try {
    await db.exec("rollback");
  } catch (error) {
    if (!/no transaction in progress/i.test(String(error?.message || ""))) throw error;
  }
}

async function sinEsquemaNuevo(db) {
  const marca = await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'partners_campanas' and column_name in ('piezas_preparadas', 'piezas_version')");
  assert.equal(marca.rows.length, 0);
  const funcion = await db.query("select proname from pg_proc join pg_namespace on pg_namespace.oid = pg_proc.pronamespace where nspname = 'public' and proname in ('guardar_piezas_partners_admin', 'listar_piezas_partners_admin', 'partners_admin_ficha_piezas')");
  assert.equal(funcion.rows.length, 0);
}

function migracionConFallo(sql) {
  const marca = "\ncommit;";
  const indice = sql.lastIndexOf(marca);
  if (indice < 0) throw new Error("la migración no termina en commit");
  return `${sql.slice(0, indice)}\ndo $fallo_inyectado$ begin raise exception 'fallo_inyectado'; end $fallo_inyectado$;${sql.slice(indice)}`;
}

function tablaPiezas(conPrimaria) {
  const id = conPrimaria
    ? "id uuid primary key default pg_catalog.gen_random_uuid()"
    : "id uuid not null default pg_catalog.gen_random_uuid()";
  return `create table public.partners_piezas (
    ${id},
    campana_id uuid not null,
    posicion integer not null,
    imagen_url text not null,
    texto_alt text not null,
    ubicacion text not null,
    formato text not null,
    enlace text,
    activa boolean not null default true,
    creada_en timestamptz not null default pg_catalog.now(),
    actualizada_en timestamptz not null default pg_catalog.now()
  )`;
}

async function conPg(t, prueba) {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = await preparar(PGlite);
  try {
    await prueba(db);
  } finally {
    await db.close();
  }
}

test("un fallo antes del commit no deja columnas, tabla ni funciones nuevas", async (t) => {
  await conPg(t, async (db) => {
    const entidad = "11111111-1111-4111-8111-111111111111";
    await db.query(
      "insert into public.partners_auditoria (administrador_id, accion, entidad, entidad_id, antes, despues) values ($1, 'alta_comercio', 'comercio', $2, 'previo', 'previo')",
      [ADMIN, entidad],
    );
    const restriccionAntes = (await db.query("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'partners_auditoria_accion_valida'")).rows[0].def;
    const auditoriaAntes = (await db.query("select accion, entidad, antes, despues from public.partners_auditoria order by id")).rows;
    assert.equal(restriccionAntes.includes("guardado_piezas"), false);
    const inyectada = migracionConFallo(leer("publicidad-piezas.sql"));
    assert.equal(leer("publicidad-piezas.sql").includes("fallo_inyectado"), false);
    await assert.rejects(() => db.exec(inyectada), /fallo_inyectado/);
    await restaurar(db);
    assert.equal((await db.query("select to_regclass('public.partners_piezas') as tabla")).rows[0].tabla, null);
    await sinEsquemaNuevo(db);
    assert.equal((await db.query("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'partners_auditoria_accion_valida'")).rows[0].def, restriccionAntes);
    assert.deepEqual((await db.query("select accion, entidad, antes, despues from public.partners_auditoria order by id")).rows, auditoriaAntes);
  });
});

test("la migración rechaza un auxiliar ausente y una tabla sin clave o sin referencia", async (t) => {
  await conPg(t, async (db) => {
    await db.exec("drop function public.partners_admin_url(text, boolean)");
    await assert.rejects(() => db.exec(leer("publicidad-piezas.sql")), /partners_admin_url/);
    await restaurar(db);
    await sinEsquemaNuevo(db);
    assert.equal((await db.query("select to_regprocedure('public.partners_admin_url(text,boolean)') as firma")).rows[0].firma, null);
  });
  await conPg(t, async (db) => {
    await db.exec(tablaPiezas(false));
    await assert.rejects(() => db.exec(leer("publicidad-piezas.sql")), /clave primaria/);
    await restaurar(db);
    await sinEsquemaNuevo(db);
    const claves = await db.query("select contype from pg_constraint where conrelid = 'public.partners_piezas'::regclass and contype in ('p', 'f')");
    assert.equal(claves.rows.length, 0);
  });
  await conPg(t, async (db) => {
    await db.exec(tablaPiezas(true));
    await assert.rejects(() => db.exec(leer("publicidad-piezas.sql")), /clave primaria/);
    await restaurar(db);
    await sinEsquemaNuevo(db);
    const claves = await db.query("select contype from pg_constraint where conrelid = 'public.partners_piezas'::regclass and contype in ('p', 'f') order by contype");
    assert.deepEqual(claves.rows, [{ contype: "p" }]);
  });
});
