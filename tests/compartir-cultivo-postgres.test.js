import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const RAIZ = path.resolve(import.meta.dirname, "..");
const USUARIO = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const CIFRADO = "v1.aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbb.cccccccccccccccc";

function leer(nombre) {
  return fs.readFileSync(path.join(RAIZ, "supabase", nombre), "utf8");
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
      metodo text,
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
    alter table public.registro_fotos enable row level security;
    create policy usuario_gestiona_sus_espacios on public.espacios
      for all to authenticated using (auth.uid() = usuario_id) with check (auth.uid() = usuario_id);
    create policy usuario_lee_sus_fotos on public.registro_fotos
      for select to authenticated using (auth.uid() = usuario_id);
    grant select, insert, update, delete on public.espacios, public.unidades_cultivo, public.plantas, public.historial_etapas, public.registros, public.registro_plantas, public.registro_acciones, public.registro_fotos to authenticated;
  `);
  await db.exec(leer("comparacion-cultivos.sql"));
  await db.exec(leer("compartir-cultivo.sql"));
  await db.exec(leer("estabilizacion-compartir-comparacion.sql"));
  await db.exec(leer("estabilizacion-compartir-comparacion.sql"));
  await db.exec(leer("compartir-enlaces-permanentes.sql"));
  await db.exec(leer("compartir-enlaces-permanentes.sql"));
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

test("PostgreSQL crea, aísla, actualiza, revoca y regenera enlaces de compartir", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido ni una base de desarrollo local.");
    return;
  }

  const db = await preparar(PGlite);
  try {
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [
      USUARIO,
      "ana.perez@example.com",
      OTRO,
      "otro.usuario@example.com",
    ]);

    const espacio = (
      await db.query(
        "insert into public.espacios (usuario_id, nombre, tipo) values ($1, 'Indoor', 'interior') returning id",
        [USUARIO]
      )
    ).rows[0].id;
    const unidad = (
      await db.query(
        "insert into public.unidades_cultivo (espacio_id, nombre, tipo, numero) values ($1, 'Carpa 1', 'carpa', 1) returning id",
        [espacio]
      )
    ).rows[0].id;
    const planta = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, etapa, fecha_inicio, estado)
         values ($1, 1, 'Planta 1', 'Norte', 'vegetativo', '2026-01-10', 'activa') returning id`,
        [unidad]
      )
    ).rows[0].id;
    const registro = (
      await db.query(
        `insert into public.registros (usuario_id, alcance, aplica_a, unidad_cultivo_id, fecha_evento)
         values ($1, 'plantas', 'plantas', $2, '2026-02-01T15:00:00.000Z') returning id`,
        [USUARIO, unidad]
      )
    ).rows[0].id;
    await db.query("insert into public.registro_plantas (registro_id, planta_id) values ($1, $2)", [registro, planta]);
    const foto = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
    const fotoAjena = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
    await db.query(
      `insert into public.registro_fotos (id, usuario_id, registro_id, ruta, ruta_miniatura)
       values ($1, $2, $3, $4, $5)`,
      [foto, USUARIO, registro, `${USUARIO}/registros/${foto}.webp`, `${USUARIO}/registros/${foto}_m.webp`]
    );

    const espacioOtro = (
      await db.query(
        "insert into public.espacios (usuario_id, nombre, tipo) values ($1, 'Patio', 'exterior') returning id",
        [OTRO]
      )
    ).rows[0].id;
    const unidadOtro = (
      await db.query(
        "insert into public.unidades_cultivo (espacio_id, nombre, tipo, numero) values ($1, 'Aire', 'aire_libre', 1) returning id",
        [espacioOtro]
      )
    ).rows[0].id;
    const registroOtro = (
      await db.query(
        `insert into public.registros (usuario_id, alcance, aplica_a, unidad_cultivo_id, fecha_evento)
         values ($1, 'plantas', 'plantas', $2, '2026-02-02T15:00:00.000Z') returning id`,
        [OTRO, unidadOtro]
      )
    ).rows[0].id;
    await db.query(
      `insert into public.registro_fotos (id, usuario_id, registro_id, ruta, ruta_miniatura)
       values ($1, $2, $3, $4, $5)`,
      [fotoAjena, OTRO, registroOtro, `${OTRO}/registros/${fotoAjena}.webp`, `${OTRO}/registros/${fotoAjena}_m.webp`]
    );

    await identificar(db, USUARIO);
    const creado = await como(
      db,
      "authenticated",
      `select public.crear_enlace_compartir_cultivo(
        $1, null, '2026-01-10', $2, $3, 'Carpa compartida',
        true, true, true, true, true, true, false, false, false, false,
        '{"nombre":"Carpa compartida","dias":20}'::jsonb, 168, $4::uuid[]
      ) as id`,
      [unidad, HASH_A, CIFRADO, `{${foto}}`]
    );
    const compartirId = creado.rows[0].id;
    assert.ok(compartirId);

    const propio = await como(db, "authenticated", "select token_hash, token_cifrado, nombre_personalizado from public.compartir_cultivo");
    assert.equal(propio.rows.length, 1);
    assert.equal(propio.rows[0].token_hash, HASH_A);
    assert.equal(propio.rows[0].token_cifrado.includes("Carpa"), false);

    const fotos = await como(db, "authenticated", "select foto_id from public.compartir_cultivo_fotos");
    assert.equal(fotos.rows.length, 1);
    assert.equal(fotos.rows[0].foto_id, foto);

    await assert.rejects(
      () =>
        como(
          db,
          "authenticated",
          `select public.actualizar_contenido_compartir_cultivo(
            $1, 'Carpa compartida', true, true, true, true, true, true, false, false, false, false,
            '{"nombre":"Carpa compartida"}'::jsonb, $2::uuid[]
          )`,
          [compartirId, `{${fotoAjena}}`]
        ),
      /no pertenece/
    );

    await como(
      db,
      "authenticated",
      `select public.actualizar_contenido_compartir_cultivo(
        $1, 'Nombre nuevo', true, true, true, false, true, true, true, false, false, false,
        '{"nombre":"Nombre nuevo","dias":21}'::jsonb, $2::uuid[]
      )`,
      [compartirId, `{${foto}}`]
    );
    const actualizado = await db.query("select nombre_personalizado, token_hash, mostrar_etapa from public.compartir_cultivo where id = $1", [
      compartirId,
    ]);
    assert.equal(actualizado.rows[0].nombre_personalizado, "Nombre nuevo");
    assert.equal(actualizado.rows[0].token_hash, HASH_A);
    assert.equal(actualizado.rows[0].mostrar_etapa, false);

    await identificar(db, OTRO);
    const ajenos = await como(db, "authenticated", "select id from public.compartir_cultivo");
    assert.equal(ajenos.rows.length, 0);
    await assert.rejects(
      () => como(db, "authenticated", "select public.revocar_enlace_compartir_cultivo($1)", [compartirId]),
      /No se encontró el enlace/
    );
    await assert.rejects(() => como(db, "anon", "select id from public.compartir_cultivo"), /permission denied/i);

    await identificar(db, USUARIO);
    const regenerado = await como(
      db,
      "authenticated",
      "select public.regenerar_enlace_compartir_cultivo($1, $2, $3, 24) as id",
      [compartirId, HASH_B, CIFRADO]
    );
    const nuevoId = regenerado.rows[0].id;
    assert.notEqual(nuevoId, compartirId);
    const estados = await db.query("select id, token_hash, revocado_en from public.compartir_cultivo order by fecha_creacion");
    assert.equal(estados.rows.length, 2);
    assert.equal(estados.rows[0].revocado_en == null, false);
    assert.equal(estados.rows[1].token_hash, HASH_B);
    assert.equal(estados.rows[1].revocado_en, null);

    await como(db, "authenticated", "select public.revocar_enlace_compartir_cultivo($1)", [nuevoId]);
    const revocado = await db.query("select revocado_en from public.compartir_cultivo where id = $1", [nuevoId]);
    assert.equal(revocado.rows[0].revocado_en == null, false);

    await db.query("delete from public.registro_fotos where id = $1", [foto]);
    const fotosRestantes = await db.query("select foto_id from public.compartir_cultivo_fotos");
    assert.equal(fotosRestantes.rows.length, 0);

    await db.query("update public.plantas set estado = 'finalizada', etapa = 'finalizado' where id = $1", [planta]);
    await db.query(
      `insert into public.historial_etapas (planta_id, etapa, fecha_inicio) values ($1, 'finalizado', '2026-05-01')`,
      [planta]
    );
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const cierre = (await db.query("select id from public.cierres_cultivo")).rows[0].id;
    const cierreCreado = await como(
      db,
      "authenticated",
      `select public.crear_enlace_compartir_cultivo(
        $1, $2, '2026-01-10', $3, $4, 'Cosecha',
        true, false, true, true, true, true, false, false, false, true,
        '{"nombre":"Cosecha","terminado":true,"produccionGramos":90}'::jsonb, 720, array[]::uuid[]
      ) as id`,
      [unidad, cierre, "c".repeat(64), CIFRADO]
    );
    assert.ok(cierreCreado.rows[0].id);
  } finally {
    await db.close();
  }
});

test("PostgreSQL reutiliza enlaces permanentes y conserva los vencimientos anteriores", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido ni una base de desarrollo local.");
    return;
  }

  const db = await preparar(PGlite);
  try {
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [
      USUARIO,
      "ana.perez@example.com",
      OTRO,
      "otro.usuario@example.com",
    ]);

    const espacio = (
      await db.query(
        "insert into public.espacios (usuario_id, nombre, tipo) values ($1, 'Indoor', 'interior') returning id",
        [USUARIO]
      )
    ).rows[0].id;
    const unidad = (
      await db.query(
        "insert into public.unidades_cultivo (espacio_id, nombre, tipo, numero) values ($1, 'Carpa 1', 'carpa', 1) returning id",
        [espacio]
      )
    ).rows[0].id;
    await db.query(
      `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, etapa, fecha_inicio, estado)
       values ($1, 1, 'Planta 1', 'Norte', 'vegetativo', '2026-01-10', 'activa')`,
      [unidad]
    );

    await identificar(db, USUARIO);
    const legado = await como(
      db,
      "authenticated",
      `select public.crear_enlace_compartir_cultivo(
        $1, null, '2026-01-10', $2, $3, 'Legado',
        true, true, true, true, true, true, false, false, false, false,
        '{"nombre":"Legado"}'::jsonb, 168, array[]::uuid[]
      ) as id`,
      [unidad, HASH_A, CIFRADO]
    );
    const legadoFila = await db.query(
      "select vigencia_horas, fecha_vencimiento, mostrar_riegos from public.compartir_cultivo where id = $1",
      [legado.rows[0].id]
    );
    assert.equal(legadoFila.rows[0].vigencia_horas, 168);
    assert.equal(legadoFila.rows[0].fecha_vencimiento == null, false);
    assert.equal(legadoFila.rows[0].mostrar_riegos, false);

    await como(db, "authenticated", "select public.revocar_enlace_compartir_cultivo($1)", [legado.rows[0].id]);

    const primero = await como(
      db,
      "authenticated",
      `select public.asegurar_enlace_compartir_cultivo(
        $1, null, '2026-01-10', $2, $3, 'Carpa 1',
        true, true, true, true, true, true, true, true, true, false,
        '{"nombre":"Carpa 1"}'::jsonb, array[]::uuid[]
      ) as id`,
      [unidad, HASH_B, CIFRADO]
    );
    const segundo = await como(
      db,
      "authenticated",
      `select public.asegurar_enlace_compartir_cultivo(
        $1, null, '2026-01-10', $2, $3, 'Carpa 1',
        true, true, true, true, true, true, true, true, true, false,
        '{"nombre":"Carpa 1"}'::jsonb, array[]::uuid[]
      ) as id`,
      [unidad, "d".repeat(64), CIFRADO]
    );
    assert.equal(segundo.rows[0].id, primero.rows[0].id);

    const permanente = await db.query(
      "select token_hash, vigencia_horas, fecha_vencimiento, mostrar_riegos, revocado_en from public.compartir_cultivo where id = $1",
      [primero.rows[0].id]
    );
    assert.equal(permanente.rows[0].token_hash, HASH_B);
    assert.equal(permanente.rows[0].vigencia_horas, null);
    assert.equal(permanente.rows[0].fecha_vencimiento, null);
    assert.equal(permanente.rows[0].mostrar_riegos, true);
    assert.equal(permanente.rows[0].revocado_en, null);

    const activos = await db.query(
      "select id from public.compartir_cultivo where usuario_id = $1 and revocado_en is null",
      [USUARIO]
    );
    assert.equal(activos.rows.length, 1);

    await identificar(db, OTRO);
    await assert.rejects(
      () =>
        como(
          db,
          "authenticated",
          `select public.asegurar_enlace_compartir_cultivo(
            $1, null, '2026-01-10', $2, $3, 'Ajeno',
            true, true, true, true, true, true, true, true, true, false,
            '{"nombre":"Ajeno"}'::jsonb, array[]::uuid[]
          )`,
          [unidad, "e".repeat(64), CIFRADO]
        ),
      /No se encontró el cultivo/
    );

    await identificar(db, USUARIO);
    await como(db, "authenticated", "select public.revocar_enlace_compartir_cultivo($1)", [primero.rows[0].id]);
    const revocado = await db.query("select revocado_en from public.compartir_cultivo where id = $1", [
      primero.rows[0].id,
    ]);
    assert.equal(revocado.rows[0].revocado_en == null, false);

    const nuevo = await como(
      db,
      "authenticated",
      `select public.asegurar_enlace_compartir_cultivo(
        $1, null, '2026-01-10', $2, $3, 'Carpa 1',
        true, true, true, true, true, true, true, true, true, false,
        '{"nombre":"Carpa 1"}'::jsonb, array[]::uuid[]
      ) as id`,
      [unidad, "f".repeat(64), CIFRADO]
    );
    assert.notEqual(nuevo.rows[0].id, primero.rows[0].id);
    const regenerado = await como(
      db,
      "authenticated",
      "select public.regenerar_enlace_compartir_cultivo($1, $2, $3, null) as id",
      [nuevo.rows[0].id, "1".repeat(64), CIFRADO]
    );
    const nuevoFila = await db.query(
      "select fecha_vencimiento, vigencia_horas, revocado_en from public.compartir_cultivo where id = $1",
      [regenerado.rows[0].id]
    );
    assert.equal(nuevoFila.rows[0].fecha_vencimiento, null);
    assert.equal(nuevoFila.rows[0].vigencia_horas, null);
    const anterior = await db.query("select revocado_en from public.compartir_cultivo where id = $1", [
      nuevo.rows[0].id,
    ]);
    assert.equal(anterior.rows[0].revocado_en == null, false);
  } finally {
    await db.close();
  }
});
