import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const RAIZ = path.resolve(import.meta.dirname, "..");
const USUARIO = "11111111-1111-4111-8111-111111111111";

function leer(nombre) {
  return fs.readFileSync(path.join(RAIZ, "supabase", nombre), "utf8");
}

function fecha(valor) {
  return valor instanceof Date ? valor.toISOString().slice(0, 10) : String(valor).slice(0, 10);
}

async function preparar(PGlite) {
  const db = new PGlite();
  await db.exec(`
    create schema if not exists auth;
    create table if not exists auth.users (
      id uuid primary key,
      email text
    );
    create or replace function auth.uid()
    returns uuid
    language sql
    stable
    as $$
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

    create table public.espacios (
      id uuid primary key default gen_random_uuid(),
      usuario_id uuid not null references auth.users (id) on delete cascade,
      nombre text not null,
      tipo text not null
    );
    create table public.unidades_cultivo (
      id uuid primary key default gen_random_uuid(),
      espacio_id uuid not null references public.espacios (id) on delete cascade,
      nombre text not null,
      tipo text not null,
      tipo_personalizado text,
      numero integer not null
    );
    create table public.plantas (
      id uuid primary key default gen_random_uuid(),
      unidad_cultivo_id uuid not null references public.unidades_cultivo (id) on delete cascade,
      numero integer,
      nombre text not null,
      genetica text,
      genetica_id uuid,
      metodo text,
      sustrato text,
      etapa text,
      fecha_inicio date,
      estado text not null default 'activa',
      fecha_creacion timestamptz not null default now()
    );
    create table public.historial_etapas (
      id uuid primary key default gen_random_uuid(),
      planta_id uuid not null references public.plantas (id) on delete cascade,
      etapa text not null,
      fecha_inicio date not null,
      fecha_fin date,
      fecha_creacion timestamptz not null default now()
    );
    create table public.registros (
      id uuid primary key default gen_random_uuid(),
      usuario_id uuid not null,
      alcance text not null,
      aplica_a text not null,
      unidad_cultivo_id uuid,
      fecha_evento timestamptz not null
    );
    create table public.registro_plantas (
      id uuid primary key default gen_random_uuid(),
      registro_id uuid not null references public.registros (id) on delete cascade,
      planta_id uuid,
      nombre_planta text,
      numero_planta integer
    );
    create table public.registro_acciones (
      id uuid primary key default gen_random_uuid(),
      registro_id uuid not null references public.registros (id) on delete cascade,
      clave_nativa text
    );
    create table public.registro_fotos (
      id uuid primary key,
      usuario_id uuid not null references auth.users (id) on delete cascade,
      registro_id uuid not null references public.registros (id) on delete cascade,
      ruta text not null,
      ruta_miniatura text not null,
      tipo_mime text not null default 'image/webp',
      tamano_bytes integer not null default 12,
      orden integer not null default 0
    );

    alter table public.espacios enable row level security;
    alter table public.unidades_cultivo enable row level security;
    alter table public.plantas enable row level security;
    create policy usuario_gestiona_sus_espacios on public.espacios
      for all to authenticated using (auth.uid() = usuario_id) with check (auth.uid() = usuario_id);
    grant select, insert, update, delete on public.espacios, public.unidades_cultivo, public.plantas, public.historial_etapas, public.registros, public.registro_plantas, public.registro_acciones, public.registro_fotos to authenticated;
  `);
  await db.exec(leer("comparacion-cultivos.sql"));
  await db.exec(leer("compartir-cultivo.sql"));
  await db.exec(leer("estabilizacion-compartir-comparacion.sql"));
  await db.exec(leer("esquejes-adn.sql"));
  await db.exec(leer("plantas-numero-ciclo.sql"));
  await db.exec(leer("generaciones-independientes.sql"));
  await db.exec(leer("generaciones-independientes.sql"));
  return db;
}

async function identificar(db, id) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id || ""]);
}

async function como(db, rol, sql, params = []) {
  await db.exec(`set role ${rol}`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}

async function crearRegistro(db, { usuario, unidad, planta, nombre, numero, fechaEvento, fotoId }) {
  const registro = (
    await db.query(
      `insert into public.registros (usuario_id, alcance, aplica_a, unidad_cultivo_id, fecha_evento)
       values ($1, 'plantas', 'plantas', $2, $3) returning id`,
      [usuario, unidad, fechaEvento]
    )
  ).rows[0].id;
  await db.query(
    `insert into public.registro_plantas (registro_id, planta_id, nombre_planta, numero_planta)
     values ($1, $2, $3, $4)`,
    [registro, planta, nombre, numero]
  );
  if (fotoId) {
    await db.query(
      `insert into public.registro_fotos (id, usuario_id, registro_id, ruta, ruta_miniatura)
       values ($1, $2, $3, $4, $5)`,
      [fotoId, usuario, registro, `${fotoId}.webp`, `${fotoId}-min.webp`]
    );
  }
  return registro;
}

test("PostgreSQL conserva generaciones independientes al reutilizar una unidad", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido ni una base de desarrollo local.");
    return;
  }

  const db = await preparar(PGlite);
  try {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [USUARIO, "delfi@example.com"]);
    const espacio = (
      await db.query(
        "insert into public.espacios (usuario_id, nombre, tipo) values ($1, 'Plantas Delfi', 'interior') returning id",
        [USUARIO]
      )
    ).rows[0].id;
    const unidad = (
      await db.query(
        "insert into public.unidades_cultivo (espacio_id, nombre, tipo, numero) values ($1, 'Carpa hidro', 'carpa', 1) returning id",
        [espacio]
      )
    ).rows[0].id;

    const planta1 = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, etapa, fecha_inicio, estado)
         values ($1, 1, 'Planta 1', 'Norte', 'finalizado', '2026-07-26', 'finalizada') returning id`,
        [unidad]
      )
    ).rows[0].id;
    const planta2 = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, etapa, fecha_inicio, estado)
         values ($1, 2, 'Planta 2', 'Norte', 'finalizado', '2026-07-26', 'finalizada') returning id`,
        [unidad]
      )
    ).rows[0].id;
    await db.query(
      `insert into public.historial_etapas (planta_id, etapa, fecha_inicio)
       values ($1, 'finalizado', '2026-11-27'), ($2, 'finalizado', '2026-11-27')`,
      [planta1, planta2]
    );

    const registro1 = await crearRegistro(db, {
      usuario: USUARIO,
      unidad,
      planta: planta1,
      nombre: "Planta 1",
      numero: 1,
      fechaEvento: "2026-08-01T15:00:00.000Z",
      fotoId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    });
    const registro2 = await crearRegistro(db, {
      usuario: USUARIO,
      unidad,
      planta: planta2,
      nombre: "Planta 2",
      numero: 2,
      fechaEvento: "2026-09-01T15:00:00.000Z",
      fotoId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    });

    await identificar(db, USUARIO);
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const cierre = (
      await db.query("select id, fecha_inicio, fecha_fin from public.cierres_cultivo where unidad_cultivo_id = $1", [
        unidad,
      ])
    ).rows[0];
    assert.equal(fecha(cierre.fecha_inicio), "2026-07-26");
    await como(db, "authenticated", "select public.guardar_resultado_cierre($1, $2, $3, $4)", [
      cierre.id,
      "2026-11-27",
      120,
      "Cosecha hidro",
    ]);

    const creado = await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`,
      [planta1, "Hija 1", "2026-12-22", "plantula", true, "clave-hija-1111", 9, unidad]
    );
    const hija = creado.rows[0].resultado.planta_id;
    assert.ok(hija);

    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");

    const plantas = await db.query(
      "select id, nombre, estado from public.plantas where unidad_cultivo_id = $1 order by nombre",
      [unidad]
    );
    assert.equal(plantas.rows.length, 3);

    const cierres = await db.query(
      "select id, produccion_gramos, observaciones from public.cierres_cultivo where unidad_cultivo_id = $1",
      [unidad]
    );
    assert.equal(cierres.rows.length, 1);
    assert.equal(Number(cierres.rows[0].produccion_gramos), 120);
    assert.equal(cierres.rows[0].observaciones, "Cosecha hidro");

    const plantasCierre = await db.query(
      "select planta_id from public.cierre_cultivo_plantas where cierre_id = $1 order by planta_id",
      [cierre.id]
    );
    assert.deepEqual(
      plantasCierre.rows.map((fila) => fila.planta_id).sort(),
      [planta1, planta2].sort()
    );
    assert.equal(
      plantasCierre.rows.some((fila) => fila.planta_id === hija),
      false
    );

    const registrosHija = await db.query("select id from public.registro_plantas where planta_id = $1", [hija]);
    assert.equal(registrosHija.rows.length, 0);
    const fotosCierre = await db.query(
      `select registro_fotos.id
       from public.registro_fotos
       join public.registro_plantas on registro_plantas.registro_id = registro_fotos.registro_id
       where registro_plantas.planta_id in ($1, $2)`,
      [planta1, planta2]
    );
    assert.equal(fotosCierre.rows.length, 2);
    const registrosPrevios = await db.query("select id from public.registros where id in ($1, $2)", [
      registro1,
      registro2,
    ]);
    assert.equal(registrosPrevios.rows.length, 2);

    await db.query("update public.plantas set estado = 'finalizada', etapa = 'finalizado' where id = $1", [hija]);
    await db.query(`insert into public.historial_etapas (planta_id, etapa, fecha_inicio) values ($1, 'finalizado', '2027-03-01')`, [
      hija,
    ]);
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const segunda = await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`,
      [hija, "Hija 2", "2027-03-10", "plantula", false, "clave-hija-2222", 9, unidad]
    );
    assert.equal(segunda.rows[0].resultado.ok, true);
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const cierresFinales = await db.query(
      "select id, fecha_inicio from public.cierres_cultivo where unidad_cultivo_id = $1 order by fecha_inicio",
      [unidad]
    );
    assert.equal(cierresFinales.rows.length, 2);
    assert.equal(fecha(cierresFinales.rows[0].fecha_inicio), "2026-07-26");
    assert.equal(fecha(cierresFinales.rows[1].fecha_inicio), "2026-12-22");
    const plantasVivas = await db.query(
      "select nombre from public.plantas where unidad_cultivo_id = $1 and estado is distinct from 'finalizada'",
      [unidad]
    );
    assert.deepEqual(
      plantasVivas.rows.map((fila) => fila.nombre),
      ["Hija 2"]
    );
  } finally {
    await db.close();
  }
});

test("PostgreSQL cierra la generación anterior aunque el esqueje nazca el mismo día", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido ni una base de desarrollo local.");
    return;
  }

  const db = await preparar(PGlite);
  try {
    await db.query("insert into auth.users (id, email) values ($1, $2)", [USUARIO, "delfi@example.com"]);
    const espacio = (
      await db.query(
        "insert into public.espacios (usuario_id, nombre, tipo) values ($1, 'Plantas Delfi', 'interior') returning id",
        [USUARIO]
      )
    ).rows[0].id;
    const unidad = (
      await db.query(
        "insert into public.unidades_cultivo (espacio_id, nombre, tipo, numero) values ($1, 'Carpa hidro', 'carpa', 1) returning id",
        [espacio]
      )
    ).rows[0].id;
    const madre = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, etapa, fecha_inicio, estado)
         values ($1, 1, 'Planta 1', 'Norte', 'finalizado', '2026-07-26', 'finalizada') returning id`,
        [unidad]
      )
    ).rows[0].id;
    await db.query(
      `insert into public.historial_etapas (planta_id, etapa, fecha_inicio) values ($1, 'finalizado', '2026-12-22')`,
      [madre]
    );

    await identificar(db, USUARIO);
    const creado = await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`,
      [madre, "Hija 1", "2026-12-22", "plantula", true, "clave-mismo-dia-1", 9, unidad]
    );
    const hija = creado.rows[0].resultado.planta_id;
    const cierres = await db.query("select id from public.cierres_cultivo where unidad_cultivo_id = $1", [unidad]);
    assert.equal(cierres.rows.length, 1);
    const vinculos = await db.query("select planta_id from public.cierre_cultivo_plantas where cierre_id = $1", [
      cierres.rows[0].id,
    ]);
    assert.deepEqual(
      vinculos.rows.map((fila) => fila.planta_id),
      [madre]
    );
    assert.equal(
      vinculos.rows.some((fila) => fila.planta_id === hija),
      false
    );
  } finally {
    await db.close();
  }
});
