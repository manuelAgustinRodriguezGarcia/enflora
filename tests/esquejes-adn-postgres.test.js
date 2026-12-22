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
      planta_id uuid
    );
    create table public.registro_acciones (
      id uuid primary key default gen_random_uuid(),
      registro_id uuid not null references public.registros (id) on delete cascade,
      clave_nativa text
    );

    alter table public.espacios enable row level security;
    alter table public.unidades_cultivo enable row level security;
    alter table public.plantas enable row level security;
    create policy usuario_gestiona_sus_espacios on public.espacios
      for all to authenticated using (auth.uid() = usuario_id) with check (auth.uid() = usuario_id);
    create policy usuario_gestiona_sus_unidades on public.unidades_cultivo
      for all to authenticated using (
        exists (select 1 from public.espacios where espacios.id = unidades_cultivo.espacio_id and espacios.usuario_id = auth.uid())
      ) with check (
        exists (select 1 from public.espacios where espacios.id = unidades_cultivo.espacio_id and espacios.usuario_id = auth.uid())
      );
    create policy usuario_gestiona_plantas_de_sus_unidades on public.plantas
      for all to authenticated using (
        exists (
          select 1 from public.unidades_cultivo
          join public.espacios on espacios.id = unidades_cultivo.espacio_id
          where unidades_cultivo.id = plantas.unidad_cultivo_id and espacios.usuario_id = auth.uid()
        )
      ) with check (
        exists (
          select 1 from public.unidades_cultivo
          join public.espacios on espacios.id = unidades_cultivo.espacio_id
          where unidades_cultivo.id = plantas.unidad_cultivo_id and espacios.usuario_id = auth.uid()
        )
      );
    grant select, insert, update, delete on public.espacios, public.unidades_cultivo, public.plantas, public.historial_etapas, public.registros, public.registro_plantas, public.registro_acciones to authenticated;
  `);
  await db.exec(leer("comparacion-cultivos.sql"));
  await db.exec(leer("esquejes-adn.sql"));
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

test("PostgreSQL crea esquejes, aísla usuarios y conserva cierres", async (t) => {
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
    const madre = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, metodo, etapa, fecha_inicio, estado)
         values ($1, 1, 'Planta A', 'Norte', 'Maceta', 'vegetativo', '2026-01-01', 'activa') returning id`,
        [unidad]
      )
    ).rows[0].id;
    await db.query(
      `insert into public.historial_etapas (planta_id, etapa, fecha_inicio) values ($1, 'vegetativo', '2026-01-01')`,
      [madre]
    );
    const registro = (
      await db.query(
        `insert into public.registros (usuario_id, alcance, aplica_a, unidad_cultivo_id, fecha_evento)
         values ($1, 'plantas', 'plantas', $2, '2026-02-01T15:00:00Z') returning id`,
        [USUARIO, unidad]
      )
    ).rows[0].id;
    await db.query("insert into public.registro_plantas (registro_id, planta_id) values ($1, $2)", [registro, madre]);

    await identificar(db, USUARIO);
    const creado = await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`,
      [madre, "Planta B", "2026-03-01", "plantula", true, "clave-aaaa-1111", 9, unidad]
    );
    const resultadoB = creado.rows[0].resultado;
    assert.equal(resultadoB.ok, true);
    const hija = resultadoB.planta_id;

    const plantaB = await db.query("select nombre, genetica, metodo, unidad_cultivo_id from public.plantas where id = $1", [
      hija,
    ]);
    assert.equal(plantaB.rows[0].nombre, "Planta B");
    assert.equal(plantaB.rows[0].genetica, "Norte");
    assert.equal(plantaB.rows[0].unidad_cultivo_id, unidad);

    const registrosHija = await db.query("select id from public.registro_plantas where planta_id = $1", [hija]);
    assert.equal(registrosHija.rows.length, 0);
    const historialMadre = await db.query("select id from public.historial_etapas where planta_id = $1", [madre]);
    const historialHija = await db.query("select etapa from public.historial_etapas where planta_id = $1", [hija]);
    assert.equal(historialMadre.rows.length, 1);
    assert.equal(historialHija.rows[0].etapa, "plantula");

    const reintento = await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`,
      [madre, "Planta B", "2026-03-01", "plantula", true, "clave-aaaa-1111", 9, unidad]
    );
    assert.equal(reintento.rows[0].resultado.planta_id, hija);
    const totalTrasReintento = await db.query("select count(*)::int as total from public.plantas");
    assert.equal(totalTrasReintento.rows[0].total, 2);

    const otraUnidad = (
      await db.query(
        "insert into public.unidades_cultivo (espacio_id, nombre, tipo, numero) values ($1, 'Carpa 2', 'carpa', 2) returning id",
        [espacio]
      )
    ).rows[0].id;
    const enOtra = await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`,
      [hija, "Planta C", "2026-06-01", "plantula", true, "clave-bbbb-2222", 9, otraUnidad]
    );
    const nieta = enOtra.rows[0].resultado.planta_id;
    const procedenciaC = await db.query(
      "select generacion, adn_habilitado, jsonb_array_length(linaje) as gens from public.procedencia_plantas where planta_id = $1",
      [nieta]
    );
    assert.equal(procedenciaC.rows[0].generacion, 2);
    assert.equal(procedenciaC.rows[0].adn_habilitado, true);
    assert.equal(procedenciaC.rows[0].gens, 2);

    const sinAdn = await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`,
      [madre, "Planta D", "2026-06-02", "plantula", false, "clave-cccc-3333", 9, unidad]
    );
    const procedenciaD = await db.query("select adn_habilitado from public.procedencia_plantas where planta_id = $1", [
      sinAdn.rows[0].resultado.planta_id,
    ]);
    assert.equal(procedenciaD.rows[0].adn_habilitado, false);

    const nuevaUnidad = await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1,$2,$3,$4,$5,$6,$7,null,$8,$9,$10) as resultado`,
      [madre, "Planta U", "2026-06-03", "plantula", true, "clave-unidad-8888", 9, espacio, "Sala nueva", "sala"]
    );
    assert.equal(nuevaUnidad.rows[0].resultado.ok, true);
    const unidadesIndoor = await db.query(
      "select count(*)::int as total from public.unidades_cultivo where espacio_id = $1",
      [espacio]
    );
    assert.equal(unidadesIndoor.rows[0].total, 3);

    const nuevoEspacio = await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1,$2,$3,$4,$5,$6,$7,null,null,$8,$9,null,$10,$11) as resultado`,
      [madre, "Planta E", "2026-06-03", "plantula", true, "clave-dddd-4444", 9, "Carpa nueva", "carpa", "Patio", "exterior"]
    );
    assert.equal(nuevoEspacio.rows[0].resultado.ok, true);
    const espacios = await db.query("select count(*)::int as total from public.espacios where usuario_id = $1", [USUARIO]);
    assert.equal(espacios.rows[0].total, 2);

    await assert.rejects(
      () =>
        db.query(
          `insert into public.procedencia_plantas (
             planta_id, usuario_id, planta_madre_id, adn_habilitado, generacion, fecha_procedencia,
             madre_nombre, linaje, clave_idempotencia
           ) values ($1, $2, $3, true, 1, '2026-06-04', 'X', '[]'::jsonb, 'clave-ciclo-9999')`,
          [madre, USUARIO, nieta]
        ),
      /circular|propia madre/
    );

    await db.query("delete from public.plantas where id = $1", [hija]);
    const sigueNieta = await db.query("select id from public.plantas where id = $1", [nieta]);
    assert.equal(sigueNieta.rows.length, 1);
    const madreNieta = await db.query(
      "select planta_madre_id, madre_nombre, linaje from public.procedencia_plantas where planta_id = $1",
      [nieta]
    );
    assert.equal(madreNieta.rows[0].planta_madre_id, null);
    assert.equal(madreNieta.rows[0].madre_nombre, "Planta B");
    assert.equal(madreNieta.rows[0].linaje[1].nombre, "Planta B");

    await identificar(db, OTRO);
    const ajenos = await como(db, "authenticated", "select planta_id from public.procedencia_plantas");
    assert.equal(ajenos.rows.length, 0);
    await assert.rejects(
      () =>
        como(db, "authenticated", `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`, [
          madre,
          "Intruso",
          "2026-06-05",
          "plantula",
          true,
          "clave-otro-5555",
          9,
          unidad,
        ]),
      /planta madre|unidad/
    );

    await identificar(db, USUARIO);
    await db.query("update public.plantas set estado = 'finalizada', etapa = 'finalizado' where unidad_cultivo_id = $1", [
      unidad,
    ]);
    await db.query(
      `insert into public.historial_etapas (planta_id, etapa, fecha_inicio)
       select id, 'finalizado', '2026-07-01' from public.plantas where unidad_cultivo_id = $1`,
      [unidad]
    );
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const cierresAntes = await db.query(
      "select id, fecha_inicio, produccion_gramos from public.cierres_cultivo where unidad_cultivo_id = $1",
      [unidad]
    );
    assert.ok(cierresAntes.rows.length >= 1);
    const cierreId = cierresAntes.rows[0].id;
    await como(db, "authenticated", "select public.guardar_resultado_cierre($1, $2, $3, $4)", [
      cierreId,
      "2026-07-01",
      80,
      "Cierre madre",
    ]);

    const madreViva = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, etapa, fecha_inicio, estado)
         values ($1, 20, 'Planta F', 'Norte', 'vegetativo', '2026-08-01', 'activa') returning id`,
        [unidad]
      )
    ).rows[0].id;
    await como(
      db,
      "authenticated",
      `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`,
      [madreViva, "Planta G", "2026-08-10", "plantula", true, "clave-eeee-6666", 9, unidad]
    );
    const cierreDespues = await db.query("select produccion_gramos, observaciones from public.cierres_cultivo where id = $1", [
      cierreId,
    ]);
    assert.equal(Number(cierreDespues.rows[0].produccion_gramos), 80);
    const plantasCierre = await db.query("select planta_id from public.cierre_cultivo_plantas where cierre_id = $1", [
      cierreId,
    ]);
    assert.equal(
      plantasCierre.rows.some((fila) => fila.planta_id === madreViva),
      false
    );

    await assert.rejects(
      () =>
        como(db, "authenticated", `select public.crear_esqueje($1, $2, $3, $4, $5, $6, $7, $8) as resultado`, [
          madreViva,
          "Planta H",
          "2026-08-11",
          "plantula",
          false,
          "clave-ffff-7777",
          1,
          otraUnidad,
        ]),
      /máximo de plantas/
    );
  } finally {
    await db.close();
  }
});
