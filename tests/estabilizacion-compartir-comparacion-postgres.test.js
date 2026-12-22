import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  calcularIndicadoresCultivo,
  registroPerteneceAlCierre,
} from "../lib/comparacion-cultivos.js";
import { fotoPerteneceAGeneracion } from "../lib/compartir-cultivo.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const USUARIO = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const HASH_G1 = "a".repeat(64);
const HASH_G2 = "b".repeat(64);
const HASH_G2B = "c".repeat(64);
const HASH_ACTIVA = "d".repeat(64);
const CIFRADO = "v1.aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbb.cccccccccccccccc";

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
      planta_id uuid references public.plantas (id) on delete set null,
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

async function crearRegistro(db, { usuario, unidad, planta, nombre, numero, fechaEvento, accion, fotoId }) {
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
  await db.query("insert into public.registro_acciones (registro_id, clave_nativa) values ($1, $2)", [
    registro,
    accion,
  ]);
  if (fotoId) {
    await db.query(
      `insert into public.registro_fotos (id, usuario_id, registro_id, ruta, ruta_miniatura)
       values ($1, $2, $3, $4, $5)`,
      [fotoId, usuario, registro, `${usuario}/registros/${fotoId}.webp`, `${usuario}/registros/${fotoId}_m.webp`]
    );
  }
  return registro;
}

test("PostgreSQL cubre generaciones, comparación, enlaces y borrado de plantas", async (t) => {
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

    const plantaG1 = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, etapa, fecha_inicio, estado)
         values ($1, 1, 'Planta 1', 'Norte', 'finalizado', '2025-01-01', 'finalizada') returning id`,
        [unidad]
      )
    ).rows[0].id;
    await db.query(
      `insert into public.historial_etapas (planta_id, etapa, fecha_inicio) values ($1, 'finalizado', '2025-06-01')`,
      [plantaG1]
    );

    await identificar(db, USUARIO);
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const cierreG1 = (await db.query("select id from public.cierres_cultivo")).rows[0].id;
    await como(db, "authenticated", "select public.guardar_resultado_cierre($1, $2, $3, $4)", [
      cierreG1,
      "2025-06-01",
      80,
      "Primera",
    ]);

    const plantaG2 = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, etapa, fecha_inicio, estado)
         values ($1, 2, 'Planta 2', 'Sur', 'finalizado', '2025-07-01', 'finalizada') returning id`,
        [unidad]
      )
    ).rows[0].id;
    await db.query(
      `insert into public.historial_etapas (planta_id, etapa, fecha_inicio) values ($1, 'finalizado', '2025-12-01')`,
      [plantaG2]
    );
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    const cierres = await db.query("select id, fecha_inicio, produccion_gramos from public.cierres_cultivo order by fecha_inicio");
    assert.equal(cierres.rows.length, 2);
    const cierreG2 = cierres.rows[1].id;
    await como(db, "authenticated", "select public.guardar_resultado_cierre($1, $2, $3, $4)", [
      cierreG2,
      "2025-12-01",
      140,
      "Segunda",
    ]);

    const plantaG3 = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, genetica, etapa, fecha_inicio, estado)
         values ($1, 3, 'Planta 3', 'Oeste', 'vegetativo', '2026-01-10', 'activa') returning id`,
        [unidad]
      )
    ).rows[0].id;
    await como(db, "authenticated", "select public.asegurar_cierres_cultivo()");
    assert.equal((await db.query("select count(*)::int as total from public.cierres_cultivo")).rows[0].total, 2);

    const fotoG1 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
    const fotoG2 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
    const fotoG3 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc3";
    const fotoAjena = "cccccccc-cccc-4ccc-8ccc-ccccccccccc4";

    await crearRegistro(db, {
      usuario: USUARIO,
      unidad,
      planta: plantaG1,
      nombre: "Planta 1",
      numero: 1,
      fechaEvento: "2025-03-01T15:00:00.000Z",
      accion: "riego",
      fotoId: fotoG1,
    });
    await crearRegistro(db, {
      usuario: USUARIO,
      unidad,
      planta: plantaG2,
      nombre: "Planta 2",
      numero: 2,
      fechaEvento: "2025-09-01T15:00:00.000Z",
      accion: "fertilizacion",
      fotoId: fotoG2,
    });
    await crearRegistro(db, {
      usuario: USUARIO,
      unidad,
      planta: plantaG3,
      nombre: "Planta 3",
      numero: 3,
      fechaEvento: "2026-02-01T15:00:00.000Z",
      accion: "riego",
      fotoId: fotoG3,
    });
    await db.query(
      `insert into public.registros (usuario_id, alcance, aplica_a, unidad_cultivo_id, fecha_evento)
       values ($1, 'unidad', 'ambiente', $2, '2025-03-02T15:00:00.000Z')`,
      [USUARIO, unidad]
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
    const plantaOtra = (
      await db.query(
        `insert into public.plantas (unidad_cultivo_id, numero, nombre, etapa, fecha_inicio, estado)
         values ($1, 1, 'Ajena', 'vegetativo', '2026-01-01', 'activa') returning id`,
        [unidadOtro]
      )
    ).rows[0].id;
    await crearRegistro(db, {
      usuario: OTRO,
      unidad: unidadOtro,
      planta: plantaOtra,
      nombre: "Ajena",
      numero: 1,
      fechaEvento: "2026-02-02T15:00:00.000Z",
      accion: "riego",
      fotoId: fotoAjena,
    });

    const plantasCierre = async (cierreId) =>
      (
        await db.query(
          "select planta_id, nombre_planta, numero_planta from public.cierre_cultivo_plantas where cierre_id = $1",
          [cierreId]
        )
      ).rows;

    const registrosUnidad = (
      await db.query(
        `select r.id, r.fecha_evento, r.aplica_a, r.alcance, r.unidad_cultivo_id,
                coalesce(json_agg(json_build_object(
                  'planta_id', rp.planta_id,
                  'nombre_planta', rp.nombre_planta,
                  'numero_planta', rp.numero_planta
                )) filter (where rp.id is not null), '[]') as registro_plantas,
                coalesce(json_agg(json_build_object('clave_nativa', ra.clave_nativa))
                  filter (where ra.id is not null), '[]') as registro_acciones
         from public.registros r
         left join public.registro_plantas rp on rp.registro_id = r.id
         left join public.registro_acciones ra on ra.registro_id = r.id
         where r.unidad_cultivo_id = $1
         group by r.id`,
        [unidad]
      )
    ).rows.map((fila) => ({
      ...fila,
      registro_plantas: fila.registro_plantas,
      registro_acciones: fila.registro_acciones,
    }));

    const contextoG1 = {
      plantas: await plantasCierre(cierreG1),
      unidadId: unidad,
      fechaInicio: "2025-01-01",
      fechaFin: "2025-06-01",
    };
    const contextoG2 = {
      plantas: await plantasCierre(cierreG2),
      unidadId: unidad,
      fechaInicio: "2025-07-01",
      fechaFin: "2025-12-01",
    };

    const indicadoresG1 = calcularIndicadoresCultivo({
      cierre: {
        id: cierreG1,
        fecha_inicio: "2025-01-01",
        fecha_fin: "2025-06-01",
        produccion_gramos: 80,
        unidad_cultivo_id: unidad,
      },
      plantas: contextoG1.plantas,
      registros: registrosUnidad,
    });
    const indicadoresG2 = calcularIndicadoresCultivo({
      cierre: {
        id: cierreG2,
        fecha_inicio: "2025-07-01",
        fecha_fin: "2025-12-01",
        produccion_gramos: 140,
        unidad_cultivo_id: unidad,
      },
      plantas: contextoG2.plantas,
      registros: registrosUnidad,
    });
    assert.equal(indicadoresG1.riegos, 1);
    assert.equal(indicadoresG1.fertilizaciones, 0);
    assert.equal(indicadoresG1.produccionGramos, 80);
    assert.equal(indicadoresG2.riegos, 0);
    assert.equal(indicadoresG2.fertilizaciones, 1);
    assert.equal(indicadoresG2.produccionGramos, 140);
    assert.equal(
      registrosUnidad.some(
        (registro) => registro.aplica_a === "ambiente" && registroPerteneceAlCierre(registro, contextoG1)
      ),
      false
    );

    assert.equal(
      fotoPerteneceAGeneracion(
        {
          id: fotoG1,
          fecha_evento: "2025-03-01T15:00:00.000Z",
          aplica_a: "plantas",
          alcance: "plantas",
          unidad_cultivo_id: unidad,
          registro_plantas: [{ planta_id: plantaG1, nombre_planta: "Planta 1", numero_planta: 1 }],
        },
        contextoG1
      ),
      true
    );
    assert.equal(
      fotoPerteneceAGeneracion(
        {
          id: fotoG2,
          fecha_evento: "2025-09-01T15:00:00.000Z",
          aplica_a: "plantas",
          alcance: "plantas",
          unidad_cultivo_id: unidad,
          registro_plantas: [{ planta_id: plantaG2, nombre_planta: "Planta 2", numero_planta: 2 }],
        },
        contextoG1
      ),
      false
    );

    await identificar(db, USUARIO);
    const enlaceG1 = await como(
      db,
      "authenticated",
      `select public.crear_enlace_compartir_cultivo(
        $1, $2, '2025-01-01', $3, $4, 'Gen 1',
        true, true, true, true, true, true, true, true, false, true,
        '{"nombre":"Gen 1","terminado":true,"produccionGramos":80}'::jsonb, 168, $5::uuid[]
      ) as id`,
      [unidad, cierreG1, HASH_G1, CIFRADO, `{${fotoG1}}`]
    );
    const enlaceG2 = await como(
      db,
      "authenticated",
      `select public.crear_enlace_compartir_cultivo(
        $1, $2, '2025-07-01', $3, $4, 'Gen 2',
        true, true, true, true, true, true, false, true, false, true,
        '{"nombre":"Gen 2","terminado":true,"produccionGramos":140}'::jsonb, 168, $5::uuid[]
      ) as id`,
      [unidad, cierreG2, HASH_G2, CIFRADO, `{${fotoG2}}`]
    );
    const enlaceActivo = await como(
      db,
      "authenticated",
      `select public.crear_enlace_compartir_cultivo(
        $1, null, '2026-01-10', $2, $3, 'Activa',
        true, true, true, true, true, true, false, false, false, false,
        '{"nombre":"Activa","terminado":false}'::jsonb, 24, $4::uuid[]
      ) as id`,
      [unidad, HASH_ACTIVA, CIFRADO, `{${fotoG3}}`]
    );
    assert.ok(enlaceG1.rows[0].id);
    assert.ok(enlaceG2.rows[0].id);
    assert.ok(enlaceActivo.rows[0].id);

    const fotosG1 = await db.query("select foto_id from public.compartir_cultivo_fotos where compartir_id = $1", [
      enlaceG1.rows[0].id,
    ]);
    assert.deepEqual(
      fotosG1.rows.map((fila) => fila.foto_id),
      [fotoG1]
    );

    await assert.rejects(
      () =>
        como(
          db,
          "authenticated",
          `select public.crear_enlace_compartir_cultivo(
            $1, $2, '2025-01-01', $3, $4, 'Gen 1',
            true, true, true, true, true, true, false, false, false, true,
            '{"nombre":"Gen 1"}'::jsonb, 168, $5::uuid[]
          )`,
          [unidad, cierreG1, "e".repeat(64), CIFRADO, `{${fotoG2}}`]
        ),
      /no pertenece/
    );
    await assert.rejects(
      () =>
        como(
          db,
          "authenticated",
          `select public.actualizar_contenido_compartir_cultivo(
            $1, 'Gen 2', true, true, true, true, true, true, false, true, false, true,
            '{"nombre":"Gen 2"}'::jsonb, $2::uuid[]
          )`,
          [enlaceG2.rows[0].id, `{${fotoG1}}`]
        ),
      /no pertenece/
    );

    await como(
      db,
      "authenticated",
      `select public.actualizar_contenido_compartir_cultivo(
        $1, 'Gen 2 actualizada', true, true, true, true, true, true, false, true, false, true,
        '{"nombre":"Gen 2 actualizada","terminado":true}'::jsonb, $2::uuid[]
      )`,
      [enlaceG2.rows[0].id, `{${fotoG2}}`]
    );

    await identificar(db, OTRO);
    assert.equal((await como(db, "authenticated", "select id from public.compartir_cultivo")).rows.length, 0);
    await assert.rejects(
      () => como(db, "authenticated", "select public.revocar_enlace_compartir_cultivo($1)", [enlaceG1.rows[0].id]),
      /No se encontró el enlace/
    );
    await assert.rejects(() => como(db, "anon", "select id from public.compartir_cultivo"), /permission denied/i);

    await identificar(db, USUARIO);
    const regenerado = await como(
      db,
      "authenticated",
      "select public.regenerar_enlace_compartir_cultivo($1, $2, $3, 24) as id",
      [enlaceG2.rows[0].id, HASH_G2B, CIFRADO]
    );
    const hashes = await db.query(
      "select token_hash, revocado_en from public.compartir_cultivo where cierre_id = $1 order by fecha_creacion",
      [cierreG2]
    );
    assert.equal(hashes.rows[0].token_hash, HASH_G2);
    assert.equal(hashes.rows[0].revocado_en == null, false);
    assert.equal(hashes.rows[1].token_hash, HASH_G2B);
    assert.equal(hashes.rows[1].revocado_en, null);
    const fotosRegeneradas = await db.query(
      "select foto_id from public.compartir_cultivo_fotos where compartir_id = $1",
      [regenerado.rows[0].id]
    );
    assert.deepEqual(
      fotosRegeneradas.rows.map((fila) => fila.foto_id),
      [fotoG2]
    );

    await como(db, "authenticated", "select public.revocar_enlace_compartir_cultivo($1)", [regenerado.rows[0].id]);
    const revocado = await db.query("select revocado_en from public.compartir_cultivo where id = $1", [
      regenerado.rows[0].id,
    ]);
    assert.equal(revocado.rows[0].revocado_en == null, false);

    await como(db, "authenticated", "select public.asegurar_cierre_unidad($1)", [unidad]);
    await db.query("delete from public.plantas where id = $1", [plantaG1]);
    await como(db, "authenticated", "select public.asegurar_cierre_unidad($1)", [unidad]);
    const cierreTrasBorrar = await db.query(
      "select id, produccion_gramos from public.cierres_cultivo where id = $1",
      [cierreG1]
    );
    assert.equal(cierreTrasBorrar.rows.length, 1);
    assert.equal(Number(cierreTrasBorrar.rows[0].produccion_gramos), 80);
    const snapshot = await db.query(
      "select planta_id, nombre_planta from public.cierre_cultivo_plantas where cierre_id = $1",
      [cierreG1]
    );
    assert.equal(snapshot.rows[0].planta_id, null);
    assert.equal(snapshot.rows[0].nombre_planta, "Planta 1");

    await como(db, "authenticated", "select public.asegurar_cierre_unidad($1)", [unidad]);
    await db.query("delete from public.plantas where id = $1", [plantaG3]);
    await como(db, "authenticated", "select public.asegurar_cierre_unidad($1)", [unidad]);
    const cierresTrasActiva = await db.query("select id from public.cierres_cultivo");
    assert.equal(cierresTrasActiva.rows.length, 2);
    const plantaActivaBorrada = await db.query("select id from public.plantas where id = $1", [plantaG3]);
    assert.equal(plantaActivaBorrada.rows.length, 0);
    const cierreInventado = await db.query(
      "select id from public.cierre_cultivo_plantas where nombre_planta = 'Planta 3'"
    );
    assert.equal(cierreInventado.rows.length, 0);

    await como(db, "authenticated", "select public.asegurar_cierre_unidad($1)", [unidad]);
    await db.query("delete from public.plantas where id = $1", [plantaG2]);
    await como(db, "authenticated", "select public.asegurar_cierre_unidad($1)", [unidad]);
    const unidadVacia = await db.query("select id from public.plantas where unidad_cultivo_id = $1", [unidad]);
    assert.equal(unidadVacia.rows.length, 0);
    const cierresFinales = await db.query(
      "select id, fecha_inicio, produccion_gramos from public.cierres_cultivo order by fecha_inicio"
    );
    assert.equal(cierresFinales.rows.length, 2);
    assert.equal(fecha(cierresFinales.rows[0].fecha_inicio), "2025-01-01");
    assert.equal(fecha(cierresFinales.rows[1].fecha_inicio), "2025-07-01");
    assert.equal(Number(cierresFinales.rows[0].produccion_gramos), 80);
    assert.equal(Number(cierresFinales.rows[1].produccion_gramos), 140);
    const plantasCierreG2 = await db.query(
      "select planta_id, nombre_planta from public.cierre_cultivo_plantas where cierre_id = $1",
      [cierreG2]
    );
    assert.equal(plantasCierreG2.rows[0].planta_id, null);
    assert.equal(plantasCierreG2.rows[0].nombre_planta, "Planta 2");
  } finally {
    await db.close();
  }
});
