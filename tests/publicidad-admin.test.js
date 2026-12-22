import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { argumentosGuardarPiezas, cabeJsonPiezas, combinacionPiezaPermitida, validarGuardadoPiezas } from "../lib/admin/partners-reglas.js";
import { crearAlmacenPublicidadCon } from "../lib/admin/publicidad-almacen.js";
import { ejecutarDescartePiezas, ejecutarGuardadoPiezas, incorporarArchivoPublicidad } from "../lib/admin/publicidad-operaciones.js";
import {
  clasificarImagenPublicidad,
  formatosDeUbicacion,
  limiteBytesPublicidad,
  moverPieza,
  reconciliarPiezasRetiradas,
  revisarPiezasLocales,
  validarArchivoPublicidad,
} from "../lib/publicidad/reglas.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const CAMPANA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ARCHIVO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ADMIN = "33333333-3333-4333-8333-333333333333";
const ORIGEN = "https://proyecto-falso.supabase.test";
const IMAGEN = "https://marca.example/vivero.webp";

function leer(nombre) {
  return fs.readFileSync(path.join(RAIZ, nombre), "utf8");
}

function jpeg(tamaño) {
  const bytes = new Uint8Array(tamaño);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  return bytes;
}

function png(tamaño) {
  const bytes = new Uint8Array(tamaño);
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].forEach((valor, indice) => {
    bytes[indice] = valor;
  });
  return bytes;
}

function memoria() {
  const archivos = new Map();
  return {
    origen: ORIGEN,
    archivos,
    async subir(ruta, bytes) {
      archivos.set(ruta, bytes.length);
      return { ok: true };
    },
    async firmar(ruta) {
      if (!archivos.has(ruta)) return { ok: false };
      return { ok: true, url: `${ORIGEN}/storage/v1/object/sign/enflora-publicidad/${ruta}?token=temporal` };
    },
    async info(ruta) {
      if (!archivos.has(ruta)) return { ok: false };
      return { ok: true, bytes: archivos.get(ruta) };
    },
    async borrar(rutas) {
      for (const ruta of rutas) archivos.delete(ruta);
      return { ok: true };
    },
  };
}

function pieza(extra = {}) {
  return {
    id: "",
    posicion: 1,
    imagen_url: IMAGEN,
    texto_alt: "Banner del vivero",
    ubicacion: "menu_mas",
    formato: "banner",
    enlace: "https://marca.example/vivero",
    activa: true,
    ...extra,
  };
}

function referencia(campana, archivo = ARCHIVO) {
  return `${ORIGEN}/storage/v1/object/enflora-publicidad/${campana}/${archivo}.jpg`;
}

test("rechaza formatos, peso y contenido que no coinciden con el MIME", () => {
  assert.equal(validarArchivoPublicidad({ nombre: "foto.svg", mime: "image/svg+xml", bytes: jpeg(32), formato: "banner" }).ok, false);
  assert.equal(validarArchivoPublicidad({ nombre: "foto.html", mime: "text/html", bytes: new TextEncoder().encode("<html><body>hola mundo</body></html>"), formato: "banner" }).ok, false);
  assert.equal(validarArchivoPublicidad({ nombre: "foto.jpg", mime: "image/jpeg", bytes: new Uint8Array([0x4d, 0x5a, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), formato: "banner" }).ok, false);
  assert.equal(validarArchivoPublicidad({ nombre: "foto.jpg", mime: "image/jpeg", bytes: png(32), formato: "banner" }).ok, false);
  assert.equal(validarArchivoPublicidad({ nombre: "foto.jpg", mime: "image/jpeg", bytes: jpeg(limiteBytesPublicidad("banner") + 1), formato: "banner" }).ok, false);
  assert.equal(validarArchivoPublicidad({ nombre: "foto.jpg", mime: "image/jpeg", bytes: jpeg(limiteBytesPublicidad("banner") + 1), formato: "intersticial" }).ok, true);
  assert.equal(validarArchivoPublicidad({ nombre: "foto.png", mime: "image/png", bytes: png(limiteBytesPublicidad("modal") + 1), formato: "modal" }).ok, false);
  assert.equal(validarArchivoPublicidad({ nombre: "foto.jpg", mime: "image/jpeg", bytes: jpeg(128), formato: "banner" }).ok, true);
  for (const ubicacion of ["listado_cultivos", "inicio", "menu_mas", "intersticial", "otra"]) {
    for (const formato of ["banner", "modal", "intersticial"]) {
      assert.equal(formatosDeUbicacion(ubicacion).includes(formato), combinacionPiezaPermitida(ubicacion, formato));
    }
  }
});

test("el adaptador solo opera el bucket publicitario y no acepta una ruta elegida por el cliente", async () => {
  const llamadas = [];
  const almacen = crearAlmacenPublicidadCon({
    origen: ORIGEN,
    async operar(bucket, metodo, ruta) {
      llamadas.push({ bucket, metodo, ruta });
      return { ok: true, url: "https://proyecto-falso.supabase.test/firma", bytes: 10 };
    },
  });
  assert.equal((await almacen.subir("../enflora-fotos/secreto.jpg", jpeg(32), "image/jpeg")).ok, false);
  assert.equal((await almacen.subir(`${CAMPANA}/${ARCHIVO}.jpg`, jpeg(32), "image/jpeg")).ok, true);
  assert.deepEqual(llamadas, [{ bucket: "enflora-publicidad", metodo: "subir", ruta: `${CAMPANA}/${ARCHIVO}.jpg` }]);
  assert.equal(leer("lib/admin/politica.js").includes("enflora-publicidad"), false);
  assert.equal(leer("lib/admin/servicio.js").includes("enflora-publicidad"), false);
  assert.equal(leer("componentes/admin/asistente-campana.js").includes("SERVICE_ROLE"), false);
  assert.equal(leer("componentes/bottom-nav.js").includes("FormularioPiezas"), false);
  assert.equal(leer("app/inicio/page.js").includes("FormularioPiezas"), false);
  assert.equal(leer("app/cultivos/page.js").includes("enflora-publicidad"), false);
});

test("sube una imagen válida, rechaza la cuarta y no guarda una vista firmada", async () => {
  const almacen = memoria();
  const subida = await incorporarArchivoPublicidad({
    campanaId: CAMPANA,
    formato: "banner",
    nombre: "foto.jpeg",
    mime: "image/jpeg",
    bytes: jpeg(64),
    origen: ORIGEN,
    almacen,
    cantidad: 0,
  });
  assert.equal(subida.ok, true);
  assert.equal(subida.imagenUrl.includes("token="), false);
  assert.equal(clasificarImagenPublicidad(subida.vista, CAMPANA), null);
  assert.equal(clasificarImagenPublicidad(subida.imagenUrl, CAMPANA)?.tipo, "gestionada");
  const cuarta = await incorporarArchivoPublicidad({
    campanaId: CAMPANA,
    formato: "banner",
    nombre: "otra.jpg",
    mime: "image/jpeg",
    bytes: jpeg(64),
    origen: ORIGEN,
    almacen,
    cantidad: 3,
  });
  assert.equal(cuarta.ok, false);
  assert.equal(almacen.archivos.size, 1);
});

test("permite dos piezas en la misma ubicación, reordena sin cambiar identidades y apaga una", () => {
  const primera = pieza({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", posicion: 1, imagen_url: IMAGEN });
  const segunda = pieza({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", posicion: 2, imagen_url: "https://marca.example/otra.webp", texto_alt: "Segunda" });
  const valido = validarGuardadoPiezas({ campana: CAMPANA, version: 1, tipo: "comercial", piezas: [primera, segunda] });
  assert.equal(valido.ok, true);
  const movidas = moverPieza([primera, segunda], 0, 1);
  assert.equal(movidas[0].id, segunda.id);
  assert.equal(movidas[0].imagen_url, segunda.imagen_url);
  assert.equal(movidas[1].id, primera.id);
  assert.equal(validarGuardadoPiezas({
    campana: CAMPANA,
    version: 1,
    tipo: "comercial",
    piezas: [{ ...primera, activa: false }, { ...segunda, activa: true }],
  }).ok, true);
  assert.match(revisarPiezasLocales([{ ...primera, texto_alt: "" }], CAMPANA), /texto alternativo/);
});

test("no guarda si la lectura falló, si la lista vacía no está confirmada o si hay conflicto", async () => {
  let guardados = 0;
  const almacen = memoria();
  const sinLectura = await ejecutarGuardadoPiezas({
    entrada: { lecturaOk: false, campana: CAMPANA, version: 0, tipo: "comercial", piezas: [], confirmarRetiro: true },
    leer: async () => ({ ok: true, ficha: { piezas: [] } }),
    guardar: async () => {
      guardados += 1;
      return { ok: true, ficha: { piezas: [] } };
    },
    almacen,
  });
  assert.equal(sinLectura.ok, false);
  const vacio = await ejecutarGuardadoPiezas({
    entrada: { lecturaOk: true, campana: CAMPANA, version: 0, tipo: "comercial", piezas: [], confirmarRetiro: false },
    leer: async () => ({ ok: true, ficha: { piezas: [pieza({ id: ARCHIVO })] } }),
    guardar: async () => {
      guardados += 1;
      return { ok: true };
    },
    almacen,
  });
  assert.match(vacio.error, /confirmarlo/);
  const lectura = await ejecutarGuardadoPiezas({
    entrada: { lecturaOk: true, campana: CAMPANA, version: 0, tipo: "comercial", piezas: [pieza()], confirmarRetiro: false },
    leer: async () => ({ ok: false }),
    guardar: async () => {
      guardados += 1;
      return { ok: true };
    },
    almacen,
  });
  assert.match(lectura.error, /No se pudieron leer/);
  const conflicto = await ejecutarGuardadoPiezas({
    entrada: { lecturaOk: true, campana: CAMPANA, version: 1, tipo: "comercial", piezas: [pieza()], confirmarRetiro: false },
    leer: async () => ({ ok: true, ficha: { piezas: [] } }),
    guardar: async () => ({ ok: false, estado: "conflicto" }),
    almacen,
  });
  assert.equal(conflicto.estado, "conflicto");
  assert.equal(conflicto.conservar, true);
  assert.equal(guardados, 0);
});

test("si Storage falla no hay referencia nueva, y si PostgreSQL falla se conserva la imagen anterior", async () => {
  const almacen = memoria();
  const anterior = `${CAMPANA}/${ARCHIVO}.jpg`;
  almacen.archivos.set(anterior, 20);
  const falloStorage = await incorporarArchivoPublicidad({
    campanaId: CAMPANA,
    formato: "banner",
    nombre: "foto.jpg",
    mime: "image/jpeg",
    bytes: jpeg(32),
    origen: ORIGEN,
    almacen: { ...almacen, async subir() { return { ok: false, error: "sin red" }; } },
    cantidad: 0,
  });
  assert.equal(falloStorage.falloStorage, true);
  assert.equal(almacen.archivos.has(anterior), true);

  const nueva = await incorporarArchivoPublicidad({
    campanaId: CAMPANA,
    formato: "banner",
    nombre: "foto.jpg",
    mime: "image/jpeg",
    bytes: jpeg(40),
    origen: ORIGEN,
    almacen,
    cantidad: 0,
  });
  const falloBase = await ejecutarGuardadoPiezas({
    entrada: {
      lecturaOk: true,
      campana: CAMPANA,
      version: 1,
      tipo: "comercial",
      piezas: [pieza({ imagen_url: nueva.imagenUrl, texto_alt: "Nueva" })],
      subidas: [nueva.ruta],
      confirmarRetiro: false,
    },
    leer: async () => ({ ok: true, ficha: { piezas: [pieza({ id: ARCHIVO, imagen_url: referencia(CAMPANA) })] } }),
    guardar: async () => ({ ok: false, estado: "error", error: "La base no respondió." }),
    almacen,
  });
  assert.equal(falloBase.ok, false);
  assert.match(falloBase.error, /se descartaron/);
  assert.deepEqual(falloBase.retiradas, [nueva.ruta]);
  assert.equal(almacen.archivos.has(anterior), true);
  assert.equal(almacen.archivos.has(nueva.ruta), false);
  const recuperadas = reconciliarPiezasRetiradas(
    [pieza({ id: ARCHIVO, imagen_url: nueva.imagenUrl, texto_alt: "Editado" })],
    [pieza({ id: ARCHIVO, imagen_url: referencia(CAMPANA), vista: "https://vista.example/antes", texto_alt: "Original" })],
    falloBase.retiradas,
  );
  assert.equal(recuperadas[0].texto_alt, "Editado");
  assert.equal(recuperadas[0].imagen_url, referencia(CAMPANA));
  assert.equal(recuperadas[0].vista, "https://vista.example/antes");

  almacen.archivos.set(nueva.ruta, 40);
  const incierto = await ejecutarGuardadoPiezas({
    entrada: {
      lecturaOk: true,
      campana: CAMPANA,
      version: 1,
      tipo: "comercial",
      piezas: [pieza({ imagen_url: nueva.imagenUrl, texto_alt: "Nueva" })],
      subidas: [nueva.ruta],
    },
    leer: async () => ({ ok: true, ficha: { piezas: [pieza({ id: ARCHIVO, imagen_url: referencia(CAMPANA) })] } }),
    guardar: async () => {
      throw new Error("conexión cortada");
    },
    almacen,
  });
  assert.equal(incierto.incierto, true);
  assert.equal(almacen.archivos.has(nueva.ruta), true);
  assert.equal(almacen.archivos.has(anterior), true);
});

test("rechaza una imagen administrada alojada en otro host", async () => {
  const almacen = memoria();
  const anterior = `${CAMPANA}/${ARCHIVO}.jpg`;
  almacen.archivos.set(anterior, 20);
  let guardados = 0;
  const ajena = `https://otro.example/storage/v1/object/enflora-publicidad/${CAMPANA}/${ARCHIVO}.jpg`;
  const rechazo = await ejecutarGuardadoPiezas({
    entrada: {
      lecturaOk: true,
      campana: CAMPANA,
      version: 1,
      tipo: "comercial",
      piezas: [pieza({ imagen_url: ajena, texto_alt: "Ajena" })],
      subidas: [],
    },
    leer: async () => ({ ok: true, ficha: { piezas: [pieza({ id: ARCHIVO, imagen_url: referencia(CAMPANA) })] } }),
    guardar: async () => {
      guardados += 1;
      return { ok: true };
    },
    almacen,
  });
  assert.match(rechazo.error, /no pertenece al almacenamiento/);
  assert.equal(guardados, 0);
  assert.equal(almacen.archivos.has(anterior), true);
});

test("un guardado confirmado reemplaza el archivo viejo y el descarte no borra el que ya está referenciado", async () => {
  const almacen = memoria();
  const anterior = `${CAMPANA}/${ARCHIVO}.jpg`;
  almacen.archivos.set(anterior, 20);
  const nueva = await incorporarArchivoPublicidad({
    campanaId: CAMPANA,
    formato: "intersticial",
    nombre: "pantalla.jpg",
    mime: "image/jpeg",
    bytes: jpeg(80),
    origen: ORIGEN,
    almacen,
    cantidad: 1,
  });
  const guardado = await ejecutarGuardadoPiezas({
    entrada: {
      lecturaOk: true,
      campana: CAMPANA,
      version: 2,
      tipo: "comercial",
      subidas: [nueva.ruta],
      piezas: [pieza({
        id: ARCHIVO,
        imagen_url: nueva.imagenUrl,
        texto_alt: "Pantalla",
        ubicacion: "intersticial",
        formato: "intersticial",
      })],
    },
    leer: async () => ({ ok: true, ficha: { piezas: [pieza({ id: ARCHIVO, imagen_url: referencia(CAMPANA) })] } }),
    guardar: async (validado) => ({
      ok: true,
      ficha: { campana_id: CAMPANA, piezas: [{ id: ARCHIVO, imagen_url: validado.piezas[0].imagen, posicion: 1 }] },
    }),
    almacen,
  });
  assert.equal(guardado.ok, true);
  assert.equal(almacen.archivos.has(anterior), false);
  assert.equal(almacen.archivos.has(nueva.ruta), true);
  almacen.archivos.set(anterior, 20);
  const descarte = await ejecutarDescartePiezas({
    campanaId: CAMPANA,
    subidas: [anterior, nueva.ruta],
    leer: async () => ({ ok: true, ficha: { piezas: [{ imagen_url: referencia(CAMPANA, nueva.ruta.split("/")[1].replace(".jpg", "")) }] } }),
    almacen,
  });
  assert.equal(descarte.ok, true);
  assert.equal(almacen.archivos.has(nueva.ruta), true);
  assert.equal(descarte.borradas.includes(anterior), true);
});

test("tres piezas con enlaces largos se miden contra el máximo de 4000 caracteres", () => {
  const enlace = `https://marca.example/${"a".repeat(470)}`;
  const imagen = `https://marca.example/${"b".repeat(470)}`;
  const piezas = [1, 2, 3].map((posicion) => pieza({
    id: `dddddddd-dddd-4ddd-8ddd-ddddddddddd${posicion}`,
    posicion,
    imagen_url: imagen,
    enlace,
    texto_alt: "Texto alternativo de la pieza publicitaria",
    ubicacion: posicion === 3 ? "intersticial" : "menu_mas",
    formato: posicion === 3 ? "intersticial" : "banner",
  }));
  const validado = validarGuardadoPiezas({ campana: CAMPANA, version: 1, tipo: "comercial", piezas });
  assert.equal(validado.ok, true);
  const texto = argumentosGuardarPiezas(ADMIN, validado).p_piezas;
  assert.equal(texto.length <= 4000, true, `el máximo válido ocupa ${texto.length}`);
  assert.equal(cabeJsonPiezas(validado), true);
  const enorme = {
    piezas: [1, 2, 3].map((posicion) => ({
      id: `dddddddd-dddd-4ddd-8ddd-ddddddddddd${posicion}`,
      posicion,
      imagen: `${imagen}${"x".repeat(800)}`,
      textoAlt: "Texto",
      ubicacion: "menu_mas",
      formato: "banner",
      enlace,
      activa: true,
    })),
  };
  assert.equal(cabeJsonPiezas(enorme), false);
  const corta = validarGuardadoPiezas({
    campana: CAMPANA,
    version: 1,
    tipo: "comercial",
    piezas: [pieza({ imagen_url: referencia(CAMPANA) })],
  });
  assert.equal(cabeJsonPiezas(corta), true);
  assert.equal(argumentosGuardarPiezas(ADMIN, corta).p_piezas.length <= 4000, true);
});

test("la migración de storage es privada, separada y no abre el bucket al navegador", () => {
  const sql = leer("supabase/publicidad-storage.sql");
  assert.match(sql, /enflora-publicidad/);
  assert.equal(sql.includes("enflora-fotos"), true);
  assert.match(sql, /'enflora-publicidad', 'enflora-publicidad', false, 2097152/);
  assert.match(sql, /configuración incompatible/);
  assert.match(sql, /update of imagen_url, campana_id/i);
  assert.equal(/on conflict \(id\) do update/i.test(sql), false);
  assert.equal(/&(?:amp|lt|gt|quot|#\d+);/.test(sql), false);
  assert.match(sql, /2097152/);
  assert.match(sql, /image\/jpeg/);
  assert.match(sql, /image\/png/);
  assert.match(sql, /image\/webp/);
  assert.equal(/create policy/i.test(sql), false);
  assert.equal(/grant .* to anon/i.test(sql), false);
  assert.equal(sql.includes("drop table"), false);
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
  assert.equal(leer("supabase/publicidad-piezas.sql").includes("insert into storage.buckets"), false);
  assert.equal(leer("app/api/admin/partners/piezas/archivo/route.js").includes("obtenerAdmin"), true);
});

test("PostgreSQL rechaza una imagen administrada de otra campaña y una URL firmada", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = new PGlite();
  await db.exec("create schema if not exists auth; create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid; $$;");
  await db.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
    end $$;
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
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
  `);
  await db.exec(leer("supabase/publicidad-storage.sql"));
  await db.exec(leer("supabase/publicidad-storage.sql"));
  const buckets = await db.query("select id, public, file_size_limit from storage.buckets");
  assert.deepEqual(buckets.rows, [{ id: "enflora-publicidad", public: false, file_size_limit: 2097152 }]);

  const dato = (fila) => (typeof fila.dato === "string" ? JSON.parse(fila.dato) : fila.dato);
  const comercio = await db.query(
    "select public.alta_comercio_partners_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as dato",
    [ADMIN, "Vivero Norte", "Plantas", "https://marca.example", "visibilidad", "2026-12-01", "", "", IMAGEN, "https://marca.example/vivero"],
  );
  const comercioId = dato(comercio.rows[0]).id;
  await db.query("select public.estado_comercio_partners_admin($1,$2,'aprobar')", [ADMIN, comercioId]);
  await db.query("select public.estado_comercio_partners_admin($1,$2,'activar')", [ADMIN, comercioId]);
  const campana = await db.query(
    "select public.alta_campana_partners_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) as dato",
    [ADMIN, comercioId, "Primavera", IMAGEN, "listado_cultivos", "https://marca.example/vivero", "2026-12-01", "", 10, "comercial", "banner", "gratuito,plus", "Primavera", "Plantines", "Ver", 0, "no", "no"],
  );
  const campanaId = dato(campana.rows[0]).id;
  const propia = referencia(campanaId, ARCHIVO);
  const guardada = dato((await db.query("select public.guardar_piezas_partners_admin($1,$2,$3,$4) as dato", [
    ADMIN,
    campanaId,
    0,
    JSON.stringify([{ id: null, posicion: 1, imagen_url: propia, texto_alt: "Banner", ubicacion: "menu_mas", formato: "banner", enlace: "", activa: true }]),
  ])).rows[0]);
  assert.equal(guardada.ok, true);
  const ajena = referencia("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee");
  await assert.rejects(
    () => db.query("select public.guardar_piezas_partners_admin($1,$2,$3,$4) as dato", [
      ADMIN,
      campanaId,
      1,
      JSON.stringify([{ id: guardada.piezas[0].id, posicion: 1, imagen_url: ajena, texto_alt: "Banner", ubicacion: "menu_mas", formato: "banner", enlace: "", activa: false }]),
    ]),
    /no pertenece a esta campaña/,
  );
  const firmada = `${ORIGEN}/storage/v1/object/sign/enflora-publicidad/${campanaId}/${ARCHIVO}.jpg`;
  await assert.rejects(
    () => db.query("update public.partners_piezas set imagen_url = $1 where campana_id = $2", [firmada, campanaId]),
    /URL firmada/,
  );
  const transformada = `${ORIGEN}/storage/v1/render/image/sign/enflora-publicidad/${campanaId}/${ARCHIVO}.jpg?token=abc&width=200`;
  await assert.rejects(
    () => db.query("update public.partners_piezas set imagen_url = $1 where campana_id = $2", [transformada, campanaId]),
    /URL firmada/,
  );
  const token = `${propia}?token=temporal`;
  await assert.rejects(
    () => db.query("update public.partners_piezas set imagen_url = $1 where campana_id = $2", [token, campanaId]),
    /URL firmada/,
  );
  const otra = dato((await db.query(
    "select public.alta_campana_partners_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) as dato",
    [ADMIN, comercioId, "Otoño", IMAGEN, "inicio", "https://marca.example/vivero", "2026-12-01", "", 10, "comercial", "banner", "gratuito,plus", "Otoño", "Plantines", "Ver", 0, "no", "no"],
  )).rows[0]).id;
  await assert.rejects(
    () => db.query("update public.partners_piezas set campana_id = $1 where campana_id = $2", [otra, campanaId]),
    /no pertenece a esta campaña/,
  );
  const externa = "https://marca.example/banner.webp?v=2&utm=primavera";
  const conParametro = dato((await db.query("select public.guardar_piezas_partners_admin($1,$2,$3,$4) as dato", [
    ADMIN,
    campanaId,
    1,
    JSON.stringify([{ id: guardada.piezas[0].id, posicion: 1, imagen_url: externa, texto_alt: "Banner", ubicacion: "menu_mas", formato: "banner", enlace: "", activa: true }]),
  ])).rows[0]);
  assert.equal(conParametro.ok, true);
  assert.equal(conParametro.piezas[0].imagen_url, externa);
  const antes = await db.query("select id, campana_id, imagen_url, activa from public.partners_piezas where campana_id = $1", [campanaId]);
  await db.exec(leer("supabase/publicidad-storage.sql"));
  const sigue = await db.query("select id, campana_id, imagen_url, activa from public.partners_piezas where campana_id = $1", [campanaId]);
  assert.deepEqual(sigue.rows, antes.rows);
  assert.equal(sigue.rows[0].imagen_url, externa);
  assert.equal(sigue.rows[0].activa, true);
  const bucketsFinal = await db.query("select id, public, file_size_limit from storage.buckets");
  assert.deepEqual(bucketsFinal.rows, [{ id: "enflora-publicidad", public: false, file_size_limit: 2097152 }]);
  await db.close();
});

test("un bucket incompatible aborta y la segunda lectura conserva esa configuración", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = new PGlite();
  await db.exec("create schema if not exists auth; create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid; $$;");
  await db.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
    end $$;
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
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('enflora-publicidad', 'enflora-publicidad', true, 100, array['image/gif']);
  `);
  await assert.rejects(() => db.exec(leer("supabase/publicidad-storage.sql")), /configuración incompatible/);
  try {
    await db.exec("rollback");
  } catch (error) {
    if (!/no transaction in progress/i.test(String(error?.message || ""))) throw error;
  }
  const bucket = await db.query("select id, public, file_size_limit, allowed_mime_types from storage.buckets");
  assert.equal(bucket.rows[0].public, true);
  assert.equal(Number(bucket.rows[0].file_size_limit), 100);
  const funcion = await db.query("select to_regprocedure('public.partners_piezas_revisar_imagen()') as firma");
  assert.equal(funcion.rows[0].firma, null);
  await db.close();
});

test("distingue la referencia permanente, la URL firmada y una https externa con parámetros", () => {
  const propia = referencia(CAMPANA);
  assert.equal(clasificarImagenPublicidad(propia, CAMPANA)?.tipo, "gestionada");
  assert.equal(clasificarImagenPublicidad(`${ORIGEN}/storage/v1/object/sign/enflora-publicidad/${CAMPANA}/${ARCHIVO}.jpg`, CAMPANA), null);
  assert.equal(clasificarImagenPublicidad(`${ORIGEN}/storage/v1/render/image/sign/enflora-publicidad/${CAMPANA}/${ARCHIVO}.jpg?token=abc&width=200`, CAMPANA), null);
  assert.equal(clasificarImagenPublicidad(`${propia}?token=temporal`, CAMPANA), null);
  assert.equal(clasificarImagenPublicidad(referencia("dddddddd-dddd-4ddd-8ddd-dddddddddddd"), CAMPANA), null);
  const externa = clasificarImagenPublicidad("https://marca.example/banner.webp?v=2&utm=primavera", CAMPANA);
  assert.equal(externa?.tipo, "externa");
  assert.equal(externa.url, "https://marca.example/banner.webp?v=2&utm=primavera");
  assert.equal(clasificarImagenPublicidad("https://marca.example/nota?tema=enflora-publicidad", CAMPANA)?.tipo, "externa");
});
