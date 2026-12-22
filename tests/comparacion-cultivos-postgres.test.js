import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const RAIZ = path.resolve(import.meta.dirname, "..");
const USUARIO = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";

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
    create policy usuario_gestiona_sus_espacios on public.espacios
      for all to authenticated using (auth.uid() = usuario_id) with check (auth.uid() = usuario_id);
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

test("PostgreSQL cierra generaciones, guarda producción y aísla usuarios", async (t) => {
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
    const plantaVieja = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, metodo, etapa, fecha_inicio, estado)
         values ($1, 1, 'Planta 1', 'Norte', 'Maceta', 'finalizado', '2025-01-01', 'finalizada') returning id`,
        [unidad]
      )
    ).rows[0].id;
    await db.query(
      `insert into public.historial_etapas (planta_id, etapa, fecha_inicio, fecha_fin)
       values ($1, 'vegetativo', '2025-01-01', '2025-03-01'), ($1, 'finalizado', '2025-06-01', null)`,
      [plantaVieja]
    );

    await identificar(db, USUARIO);
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");

    const cierresIniciales = await db.query("select id, fecha_inicio, fecha_fin, produccion_gramos from public.cierres_cultivo");
    assert.equal(cierresIniciales.rows.length, 1);
    assert.equal(cierresIniciales.rows[0].produccion_gramos, null);
    const cierreViejo = cierresIniciales.rows[0].id;

    await como(db, "authenticated", "select public.guardar_resultado_cierre($1, $2, $3, $4)", [
      cierreViejo,
      "2025-06-01",
      95,
      "Primera cosecha",
    ]);
    const editado = await db.query("select produccion_gramos, observaciones from public.cierres_cultivo where id = $1", [
      cierreViejo,
    ]);
    assert.equal(Number(editado.rows[0].produccion_gramos), 95);

    const plantaNueva = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, metodo, etapa, fecha_inicio, estado)
         values ($1, 2, 'Planta 2', 'Sur', 'Coco', 'vegetativo', '2026-01-10', 'activa') returning id`,
        [unidad]
      )
    ).rows[0].id;

    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const despuesReuso = await db.query("select id from public.cierres_cultivo");
    assert.equal(despuesReuso.rows.length, 1);

    await db.query("update public.plantas set estado = 'finalizada', etapa = 'finalizado' where id = $1", [plantaNueva]);
    await db.query(
      `insert into public.historial_etapas (planta_id, etapa, fecha_inicio) values ($1, 'finalizado', '2026-05-01')`,
      [plantaNueva]
    );
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const dosPeriodos = await db.query(
      "select id, fecha_inicio, fecha_fin from public.cierres_cultivo order by fecha_inicio"
    );
    assert.equal(dosPeriodos.rows.length, 2);
    const fecha = (valor) => (valor instanceof Date ? valor.toISOString().slice(0, 10) : String(valor).slice(0, 10));
    assert.equal(fecha(dosPeriodos.rows[0].fecha_inicio), "2025-01-01");
    assert.equal(fecha(dosPeriodos.rows[1].fecha_inicio), "2026-01-10");

    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const sinDuplicar = await db.query("select count(*)::int as total from public.cierres_cultivo");
    assert.equal(sinDuplicar.rows[0].total, 2);

    await identificar(db, OTRO);
    const ajenos = await como(db, "authenticated", "select id from public.cierres_cultivo");
    assert.equal(ajenos.rows.length, 0);
    await assert.rejects(
      () =>
        como(db, "authenticated", "select public.guardar_resultado_cierre($1, $2, $3, $4)", [
          cierreViejo,
          "2025-06-01",
          10,
          "",
        ]),
      /No se encontró el cultivo terminado/
    );

    const espacioOtro = (
      await db.query(
        "insert into public.espacios (usuario_id, nombre, tipo) values ($1, 'Patio', 'exterior') returning id",
        [OTRO]
      )
    ).rows[0].id;
    const unidadOtro = (
      await db.query(
        "insert into public.unidades_cultivo (espacio_id, nombre, tipo, numero) values ($1, 'Aire libre', 'aire_libre', 1) returning id",
        [espacioOtro]
      )
    ).rows[0].id;
    await db.query(
      `insert into public.plantas (unidad_cultivo_id, numero, nombre, etapa, fecha_inicio, estado)
       values ($1, 1, 'Planta X', 'vegetativo', '2026-02-01', 'activa')`,
      [unidadOtro]
    );
    await identificar(db, OTRO);
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const activos = await como(db, "authenticated", "select id from public.cierres_cultivo");
    assert.equal(activos.rows.length, 0);
  } finally {
    await db.close();
  }
});
