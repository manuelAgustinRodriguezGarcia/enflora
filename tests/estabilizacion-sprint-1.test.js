import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { comercioVisiblePublicamente } from "../lib/publicidad/comercio-imagenes.js";
import { hallazgosSqlAdministrativo } from "./ayudas/sintaxis-sql-admin.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const HOY = "2026-12-20";

function leer(relativo) {
  return fs.readFileSync(path.join(RAIZ, relativo), "utf8");
}

function json(valor) {
  return typeof valor === "string" ? JSON.parse(valor) : valor;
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
  const marcas = params.map((_, i) => `$${i + 1}`).join(", ");
  const resultado = await como(db, "service_role", `select public.${nombre}(${marcas}) as dato`, params);
  return json(resultado.rows[0].dato);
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
  await db.exec(leer("supabase/partners.sql"));
  await db.exec(leer("supabase/admin-partners.sql"));
  await db.exec(leer("supabase/promociones.sql"));
  return db;
}

test("las migraciones del sprint 1 son incrementales y no reescriben filas", () => {
  const alta = leer("supabase/comercios-alta-admin.sql");
  const lectura = leer("supabase/comercios-lectura-publica.sql");
  const retirado = leer("supabase/comercios-alta-activa.sql");
  const verificacion = leer("auditorias/VERIFICACION-SPRINT-1.sql");
  assert.deepEqual(hallazgosSqlAdministrativo(alta), []);
  assert.deepEqual(hallazgosSqlAdministrativo(lectura), []);
  assert.match(alta, /^begin;$/m);
  assert.match(alta, /^commit;$/m);
  assert.match(lectura, /^begin;$/m);
  assert.match(lectura, /^commit;$/m);
  assert.match(alta, /true, true, 'aprobado'/);
  assert.equal(/update\s+public\.comercios_asociados/i.test(alta), false);
  assert.equal(/insert into public\.comercios_asociados/i.test(lectura), false);
  assert.equal(/update\s+public\.comercios_asociados/i.test(lectura), false);
  assert.match(lectura, /grant select \(/);
  assert.equal(/grant select on table public\.comercios_asociados to anon, authenticated/i.test(lectura), false);
  assert.match(lectura, /fecha_creacion queda fuera/);
  assert.match(retirado, /no debe ejecutarse/);
  assert.equal(/\b(insert|update|delete|alter|drop|grant|revoke|create)\b/i.test(verificacion.replace(/--.*$/gm, "")), false);
  assert.equal(leer("lib/publicidad.js").includes("fecha_creacion"), false);
  assert.equal(leer("app/api/publicidad/comercios/[id]/[rol]/route.js").includes("fecha_creacion"), false);
  assert.equal(leer("app/api/publicidad/comercios/[id]/[rol]/route.js").includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.match(leer("supabase/publicidad-storage.sql"), /enflora-publicidad/);
  assert.match(leer("lib/publicidad.js"), /id, nombre, logo_url, rubro, sitio_web, plan, fecha_inicio, fecha_fin, banner_url, banner_enlace, activo, aprobado/);
  assert.match(leer("app/api/publicidad/comercios/[id]/[rol]/route.js"), /id, logo_url, banner_url, activo, aprobado, fecha_inicio, fecha_fin/);
});

test("PostgreSQL distingue el alta admin, la solicitud pendiente y la lectura pública", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = await preparar(PGlite);
  const pendiente = await rpc(db, "alta_comercio_partners_admin", [
    ADMIN, "Pendiente", "Plantas", "https://marca.example", "presencia", HOY, "", "", "", "",
  ]);
  assert.equal(pendiente.ok, true);
  await db.query(
    `insert into public.partners_solicitudes (comercio, representante, correo, plan, clave_idempotencia)
     values ('Marca Pedido', 'Ana', 'ana@marca.example', 'presencia', 'sprint-1-solicitud')`,
  );
  const antes = await db.query(
    "select estado_revision, aprobado, activo from public.comercios_asociados where id = $1",
    [pendiente.id],
  );
  assert.deepEqual(antes.rows[0], { estado_revision: "pendiente", aprobado: false, activo: false });

  await assert.rejects(() => db.exec(leer("supabase/comercios-alta-activa.sql")), /no debe ejecutarse/);
  await db.exec("rollback");
  const siguePendiente = await db.query(
    "select estado_revision, aprobado, activo from public.comercios_asociados where id = $1",
    [pendiente.id],
  );
  assert.deepEqual(siguePendiente.rows[0], { estado_revision: "pendiente", aprobado: false, activo: false });

  await db.exec(leer("supabase/comercios-alta-admin.sql"));
  await db.exec(leer("supabase/comercios-lectura-publica.sql"));
  const noReescrito = await db.query(
    "select estado_revision, aprobado, activo from public.comercios_asociados where id = $1",
    [pendiente.id],
  );
  assert.deepEqual(noReescrito.rows[0], { estado_revision: "pendiente", aprobado: false, activo: false });
  const solicitud = await db.query("select estado from public.partners_solicitudes where clave_idempotencia = 'sprint-1-solicitud'");
  assert.equal(solicitud.rows[0].estado, "recibida");

  const alta = await rpc(db, "alta_comercio_partners_admin", [
    ADMIN, "Vivero Norte", "Plantas", "https://marca.example", "visibilidad", HOY, "", "https://marca.example/logo.webp", "https://marca.example/banner.webp", "https://marca.example/tienda",
  ]);
  assert.equal(alta.ok, true);
  const creado = await db.query(
    "select estado_revision, aprobado, activo, banner_url from public.comercios_asociados where id = $1",
    [alta.id],
  );
  assert.deepEqual(creado.rows[0], {
    estado_revision: "aprobado",
    aprobado: true,
    activo: true,
    banner_url: "https://marca.example/banner.webp",
  });

  const activarPendiente = await rpc(db, "estado_comercio_partners_admin", [ADMIN, pendiente.id, "activar"]);
  assert.equal(activarPendiente.ok, false);
  assert.equal(activarPendiente.codigo, "no_aprobado");
  assert.equal((await rpc(db, "estado_comercio_partners_admin", [ADMIN, pendiente.id, "aprobar"])).ok, true);
  assert.equal((await rpc(db, "estado_comercio_partners_admin", [ADMIN, pendiente.id, "activar"])).ok, true);

  const rechazado = await rpc(db, "alta_comercio_partners_admin", [
    ADMIN, "Rechazado", "Plantas", "https://marca.example", "presencia", HOY, "", "", "", "",
  ]);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, rechazado.id, "rechazar"]);
  const inactivo = await rpc(db, "alta_comercio_partners_admin", [
    ADMIN, "Inactivo", "Plantas", "https://marca.example", "visibilidad", HOY, "", "https://marca.example/inactivo.webp", "https://marca.example/inactivo-banner.webp", "",
  ]);
  await rpc(db, "estado_comercio_partners_admin", [ADMIN, inactivo.id, "desactivar"]);

  const publicos = await como(
    db,
    "anon",
    `select id, nombre, logo_url, rubro, sitio_web, plan, fecha_inicio, fecha_fin, banner_url, banner_enlace, activo, aprobado
     from public.comercios_asociados
     order by nombre`,
  );
  const ids = publicos.rows.map((fila) => fila.id).sort();
  assert.deepEqual(ids, [alta.id, pendiente.id].sort());
  assert.equal(publicos.rows.every((fila) => fila.activo === true && fila.aprobado === true), true);
  const hoy = (await db.query("select current_date::text as hoy")).rows[0].hoy;
  const visibles = publicos.rows.filter((fila) => comercioVisiblePublicamente({
    ...fila,
    fecha_inicio: fila.fecha_inicio instanceof Date ? fila.fecha_inicio.toISOString().slice(0, 10) : String(fila.fecha_inicio).slice(0, 10),
    fecha_fin: fila.fecha_fin
      ? (fila.fecha_fin instanceof Date ? fila.fecha_fin.toISOString().slice(0, 10) : String(fila.fecha_fin).slice(0, 10))
      : null,
  }, hoy));
  assert.equal(visibles.some((fila) => fila.id === alta.id), true);

  const imagen = await como(
    db,
    "authenticated",
    "select id, logo_url, banner_url, activo, aprobado, fecha_inicio, fecha_fin from public.comercios_asociados where id = $1",
    [alta.id],
  );
  assert.equal(imagen.rows.length, 1);
  assert.equal(imagen.rows[0].logo_url, "https://marca.example/logo.webp");
  assert.equal(imagen.rows[0].banner_url, "https://marca.example/banner.webp");

  await assert.rejects(
    () => como(db, "anon", "select fecha_creacion from public.comercios_asociados"),
    /permission denied/i,
  );
  await assert.rejects(
    () => como(db, "authenticated", "select fecha_creacion from public.comercios_asociados"),
    /permission denied/i,
  );
  const ocultos = await como(
    db,
    "anon",
    "select id from public.comercios_asociados where id in ($1, $2)",
    [rechazado.id, inactivo.id],
  );
  assert.equal(ocultos.rows.length, 0);

  const campana = await rpc(db, "alta_campana_partners_admin", [
    ADMIN, alta.id, "Primavera", "https://marca.example/pieza.webp", "listado_cultivos", "https://marca.example/tienda", HOY, "", 3,
    "comercial", "banner", "gratuito,plus,licencia", "Primavera", "Plantines", "Ver", 0, "no", "no",
  ]);
  if (campana.ok) {
    await rpc(db, "estado_campana_partners_admin", [ADMIN, campana.id, "activa"]);
    const publica = await como(db, "anon", "select id from public.partners_campanas where id = $1", [campana.id]);
    assert.equal(publica.rows.length, 1);
  }

  await db.close();
});
