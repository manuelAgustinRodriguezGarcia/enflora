import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { crearAlmacenPublicidadCon } from "../lib/admin/publicidad-almacen.js";
import { incorporarArchivoComercio, prepararGuardadoComercio } from "../lib/admin/comercio-imagenes.js";
import { validarAltaComercio, validarEdicionComercio } from "../lib/admin/partners-reglas.js";
import {
  clasificarImagenComercio,
  comercioVisiblePublicamente,
  rutaComercioValida,
  urlVisibleComercio,
  validarArchivoComercio,
} from "../lib/publicidad/comercio-imagenes.js";
import { rutaPublicidadValida as rutaDeCampana } from "../lib/publicidad/reglas.js";
import { hallazgosSqlAdministrativo } from "./ayudas/sintaxis-sql-admin.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const ORIGEN = "https://proyecto-falso.supabase.test";
const COMERCIO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTRO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ARCHIVO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const NUEVO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CAMPANA = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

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

function webp(tamaño) {
  const bytes = new Uint8Array(tamaño);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  return bytes;
}

function referencia(comercio, rol, archivo, extension = "jpg") {
  return `${ORIGEN}/storage/v1/object/enflora-publicidad/comercios/${comercio}/${rol}/${archivo}.${extension}`;
}

function base(extra = {}) {
  return {
    nombre: "Vivero Norte",
    rubro: "Plantas",
    sitio: "https://marca.example",
    plan: "presencia",
    inicio: "2026-12-01",
    fin: "",
    logo: "https://marca.example/logo.png?v=1",
    banner: "https://marca.example/banner.webp",
    enlace: "https://marca.example/tienda",
    ...extra,
  };
}

function memoria(opciones = {}) {
  const archivos = new Map();
  const borrados = [];
  return {
    origen: ORIGEN,
    archivos,
    borrados,
    async subir(ruta, bytes) {
      if (opciones.fallarSubida) return { ok: false, error: "No se pudo guardar la imagen. El comercio no cambió." };
      archivos.set(ruta, bytes);
      return { ok: true };
    },
    async firmar(ruta) {
      if (opciones.fallarFirma || !archivos.has(ruta)) return { ok: false };
      return { ok: true, url: `${ORIGEN}/storage/v1/object/sign/enflora-publicidad/${ruta}?token=temporal` };
    },
    async info(ruta) {
      if (opciones.fallarInfo) throw new Error("storage");
      const bytes = archivos.get(ruta);
      if (!bytes) return { ok: false, error: "No se encontró la imagen cargada." };
      return { ok: true, bytes: opciones.peso || bytes.length };
    },
    async borrar(rutas) {
      if (opciones.fallarBorrado) throw new Error("borrar");
      for (const ruta of rutas) {
        borrados.push(ruta);
        archivos.delete(ruta);
      }
      return { ok: true };
    },
  };
}

test("acepta JPG, JPEG, PNG y WEBP de hasta 1 MiB y rechaza el resto", () => {
  assert.equal(validarArchivoComercio({ nombre: "logo.jpg", mime: "image/jpeg", bytes: jpeg(128) }).ok, true);
  assert.equal(validarArchivoComercio({ nombre: "logo.jpeg", mime: "image/jpeg", bytes: jpeg(128) }).extension, "jpg");
  assert.equal(validarArchivoComercio({ nombre: "logo.png", mime: "image/png", bytes: png(128) }).ok, true);
  assert.equal(validarArchivoComercio({ nombre: "banner.webp", mime: "image/webp", bytes: webp(128) }).ok, true);
  assert.equal(validarArchivoComercio({ nombre: "logo.svg", mime: "image/svg+xml", bytes: jpeg(128) }).ok, false);
  assert.equal(validarArchivoComercio({ nombre: "logo.jpg", mime: "image/jpeg", bytes: png(128) }).ok, false);
  assert.equal(validarArchivoComercio({ nombre: "logo.html", mime: "text/html", bytes: jpeg(64) }).ok, false);
  assert.match(validarArchivoComercio({ nombre: "logo.jpg", mime: "image/jpeg", bytes: jpeg(1024 * 1024 + 1) }).error, /1 MiB/);
  assert.match(validarArchivoComercio({ nombre: "logo.exe", mime: "image/jpeg", bytes: new Uint8Array([0x4d, 0x5a, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) }).error, /JPEG, PNG o WEBP|contenido/i);
});

test("distingue la imagen del comercio, la URL externa y la pieza de campaña", () => {
  const propia = referencia(COMERCIO, "logo", ARCHIVO);
  assert.equal(clasificarImagenComercio(propia, COMERCIO, "logo")?.tipo, "gestionada");
  assert.equal(clasificarImagenComercio("https://marca.example/nota?tema=enflora-publicidad", COMERCIO, "logo")?.tipo, "externa");
  assert.equal(clasificarImagenComercio("http://marca.example/logo.jpg", COMERCIO, "logo")?.tipo, "externa");
  assert.equal(clasificarImagenComercio(`${propia}?token=temporal`, COMERCIO, "logo"), null);
  assert.equal(clasificarImagenComercio(`${ORIGEN}/storage/v1/object/sign/enflora-publicidad/comercios/${COMERCIO}/logo/${ARCHIVO}.jpg`, COMERCIO, "logo"), null);
  assert.equal(clasificarImagenComercio(referencia(OTRO, "logo", ARCHIVO), COMERCIO, "logo"), null);
  assert.equal(clasificarImagenComercio(referencia(COMERCIO, "banner", ARCHIVO), COMERCIO, "logo"), null);
  assert.equal(clasificarImagenComercio(`${ORIGEN}/storage/v1/object/enflora-publicidad/${CAMPANA}/${ARCHIVO}.jpg`, COMERCIO, "logo"), null);
  assert.equal(clasificarImagenComercio("blob:https://enflora.com.ar/123", COMERCIO, "logo"), null);
  assert.equal(rutaDeCampana(`comercios/${COMERCIO}/logo/${ARCHIVO}.jpg`), false);
  assert.equal(rutaComercioValida(`comercios/${COMERCIO}/logo/${ARCHIVO}.jpg`, COMERCIO, "logo"), true);
  assert.equal(rutaComercioValida(`comercios/${COMERCIO}/../logo/${ARCHIVO}.jpg`, COMERCIO, "logo"), false);
});

test("el alta acepta imágenes vacías o externas y la edición conserva las que ya estaban", () => {
  assert.equal(validarAltaComercio(base()).ok, true);
  assert.equal(validarAltaComercio(base({ logo: "", banner: "", sitio: "", enlace: "" })).ok, true);
  assert.equal(validarAltaComercio(base({ sitio: "http://marca.example" })).ok, false);
  assert.equal(validarAltaComercio(base({ logo: referencia(COMERCIO, "logo", ARCHIVO) })).ok, false);
  const editada = validarEdicionComercio({ ...base(), id: COMERCIO, logo: referencia(COMERCIO, "logo", ARCHIVO) });
  assert.equal(editada.ok, true);
  assert.equal(editada.logo, referencia(COMERCIO, "logo", ARCHIVO));
  assert.equal(editada.banner, "https://marca.example/banner.webp");
  assert.equal(validarEdicionComercio({ ...base(), id: COMERCIO, logo: `${referencia(COMERCIO, "logo", ARCHIVO)}?token=temporal` }).ok, false);
  assert.equal(validarEdicionComercio({ ...base(), id: COMERCIO, banner: referencia(OTRO, "banner", ARCHIVO) }).ok, false);
  assert.equal(validarEdicionComercio({ ...base(), id: COMERCIO, sitio: referencia(COMERCIO, "logo", ARCHIVO) }).ok, false);
  assert.equal(validarEdicionComercio({ ...base(), id: COMERCIO, enlace: "" }).ok, true);
});

test("la vista pública deja la URL externa igual y no publica una firma", () => {
  const externa = { id: COMERCIO, logo_url: "https://marca.example/logo.png", banner_url: "http://marca.example/tienda.jpg" };
  assert.equal(urlVisibleComercio("https://enflora.com.ar", externa, "logo"), "https://marca.example/logo.png");
  assert.equal(urlVisibleComercio("https://enflora.com.ar", externa, "banner"), "http://marca.example/tienda.jpg");
  const propia = {
    id: COMERCIO,
    banner_url: referencia(COMERCIO, "banner", ARCHIVO),
  };
  assert.equal(
    urlVisibleComercio("https://enflora.com.ar", propia, "banner"),
    `https://enflora.com.ar/api/publicidad/comercios/${COMERCIO}/banner`,
  );
  assert.equal(urlVisibleComercio("https://enflora.com.ar", { id: COMERCIO, logo_url: `${referencia(COMERCIO, "logo", ARCHIVO)}?token=abc` }, "logo"), "");
  const visible = { activo: true, aprobado: true, fecha_inicio: "2020-01-01", fecha_fin: null };
  assert.equal(comercioVisiblePublicamente(visible, "2026-12-18"), true);
  assert.equal(comercioVisiblePublicamente({ ...visible, activo: false }, "2026-12-18"), false);
  assert.equal(comercioVisiblePublicamente({ ...visible, aprobado: false }, "2026-12-18"), false);
  assert.equal(comercioVisiblePublicamente({ ...visible, fecha_inicio: "2027-01-01" }, "2026-12-18"), false);
  assert.equal(comercioVisiblePublicamente({ ...visible, fecha_fin: "2026-12-17" }, "2026-12-18"), false);
  const rutaPublica = leer("app/api/publicidad/comercios/[id]/[rol]/route.js");
  assert.match(rutaPublica, /comercioVisiblePublicamente/);
  assert.match(rutaPublica, /rutaComercioValida/);
  assert.equal(rutaPublica.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.equal(leer("lib/publicidad/espacios.js").includes("urlVisibleComercio"), false);
  assert.equal(leer("lib/publicidad/espacios.js").includes("comercio-imagenes"), false);
  assert.match(leer("lib/publicidad/selector.js"), /urlVisibleComercio/);
});

test("el adaptador acepta la ruta del comercio y sigue rechazando una ruta elegida por el cliente", async () => {
  const llamadas = [];
  const almacen = crearAlmacenPublicidadCon({
    origen: ORIGEN,
    async operar(_bucket, metodo, ruta) {
      llamadas.push({ metodo, ruta });
      return { ok: true, url: "https://proyecto-falso.supabase.test/firma", bytes: 20 };
    },
  });
  const ruta = `comercios/${COMERCIO}/banner/${ARCHIVO}.webp`;
  assert.equal((await almacen.subir(ruta, webp(32), "image/webp")).ok, true);
  assert.equal((await almacen.subir(`../enflora-fotos/${ARCHIVO}.jpg`, jpeg(32), "image/jpeg")).ok, false);
  assert.equal((await almacen.subir(`${CAMPANA}/${ARCHIVO}.jpg`, jpeg(32), "image/jpeg")).ok, true);
  assert.deepEqual(llamadas.map((item) => item.ruta), [ruta, `${CAMPANA}/${ARCHIVO}.jpg`]);
});

test("sube el archivo del comercio sin guardar la vista firmada", async () => {
  const almacen = memoria();
  const subida = await incorporarArchivoComercio({
    comercioId: COMERCIO,
    rol: "logo",
    nombre: "marca.jpeg",
    mime: "image/jpeg",
    bytes: jpeg(80),
    origen: ORIGEN,
    almacen,
  });
  assert.equal(subida.ok, true);
  assert.equal(subida.imagenUrl.includes("token="), false);
  assert.equal(subida.vista.includes("token="), true);
  assert.match(subida.ruta, new RegExp(`^comercios/${COMERCIO}/logo/`));
  assert.equal(clasificarImagenComercio(subida.imagenUrl, COMERCIO, "logo")?.tipo, "gestionada");
  assert.equal(clasificarImagenComercio(subida.vista, COMERCIO, "logo"), null);
  const fallo = await incorporarArchivoComercio({
    comercioId: COMERCIO,
    rol: "banner",
    nombre: "banner.jpg",
    mime: "image/jpeg",
    bytes: jpeg(40),
    origen: ORIGEN,
    almacen: memoria({ fallarSubida: true }),
  });
  assert.equal(fallo.ok, false);
  assert.equal(fallo.falloStorage, true);
  const sinFirma = memoria({ fallarFirma: true });
  const sinVista = await incorporarArchivoComercio({
    comercioId: COMERCIO,
    rol: "banner",
    nombre: "banner.jpg",
    mime: "image/jpeg",
    bytes: jpeg(40),
    origen: ORIGEN,
    almacen: sinFirma,
  });
  assert.equal(sinVista.ok, false);
  assert.equal(sinFirma.archivos.size, 0);
  assert.equal(sinFirma.borrados.length, 1);
});

test("reemplazar borra la imagen anterior recién después de guardar, y un error la conserva", async () => {
  const anterior = `comercios/${COMERCIO}/logo/${ARCHIVO}.jpg`;
  const almacen = memoria();
  almacen.archivos.set(anterior, jpeg(40));
  const subida = await incorporarArchivoComercio({
    comercioId: COMERCIO,
    rol: "logo",
    nombre: "nuevo.png",
    mime: "image/png",
    bytes: png(50),
    origen: ORIGEN,
    almacen,
  });
  const llamadas = [];
  const guardado = await prepararGuardadoComercio({
    id: COMERCIO,
    logo: subida.imagenUrl,
    banner: "https://marca.example/banner.webp?v=2",
    subidas: [subida.ruta],
    origen: ORIGEN,
    almacen,
    leerPrevio: async () => ({ ok: true, ficha: { id: COMERCIO, logo_url: referencia(COMERCIO, "logo", ARCHIVO), banner_url: "https://marca.example/banner.webp?v=2" } }),
    guardar: async () => {
      llamadas.push("guardar");
      return { ok: true };
    },
  });
  assert.equal(guardado.ok, true);
  assert.deepEqual(llamadas, ["guardar"]);
  assert.deepEqual(almacen.borrados, [anterior]);
  assert.equal(almacen.archivos.has(subida.ruta), true);

  const nuevo = `comercios/${COMERCIO}/logo/${NUEVO}.jpg`;
  const fallido = memoria();
  fallido.archivos.set(anterior, jpeg(40));
  fallido.archivos.set(nuevo, jpeg(40));
  const error = await prepararGuardadoComercio({
    id: COMERCIO,
    logo: referencia(COMERCIO, "logo", NUEVO),
    banner: "",
    subidas: [nuevo, `comercios/../${ARCHIVO}.jpg`, `${CAMPANA}/${ARCHIVO}.jpg`],
    origen: ORIGEN,
    almacen: fallido,
    leerPrevio: async () => ({ ok: true, ficha: { id: COMERCIO, logo_url: referencia(COMERCIO, "logo", ARCHIVO), banner_url: "" } }),
    guardar: async () => ({ ok: false, error: "No se pudo guardar el comercio." }),
  });
  assert.equal(error.ok, false);
  assert.match(error.error, /descartaron/);
  assert.deepEqual(fallido.borrados, [nuevo]);
  assert.equal(fallido.archivos.has(anterior), true);

  const vacio = memoria();
  vacio.archivos.set(anterior, jpeg(20));
  const quitado = await prepararGuardadoComercio({
    id: COMERCIO,
    logo: "",
    banner: "",
    subidas: [],
    origen: ORIGEN,
    almacen: vacio,
    leerPrevio: async () => ({ ok: true, ficha: { id: COMERCIO, logo_url: referencia(COMERCIO, "logo", ARCHIVO), banner_url: "" } }),
    guardar: async () => ({ ok: true }),
  });
  assert.equal(quitado.ok, true);
  assert.deepEqual(vacio.borrados, [anterior]);
});

test("un fallo de almacenamiento o una interrupción no borra la imagen que ya estaba", async () => {
  const anterior = `comercios/${COMERCIO}/logo/${ARCHIVO}.jpg`;
  const nuevo = `comercios/${COMERCIO}/logo/${NUEVO}.jpg`;
  const pesado = memoria({ peso: 1024 * 1024 + 5 });
  pesado.archivos.set(anterior, jpeg(20));
  pesado.archivos.set(nuevo, jpeg(20));
  let guardo = false;
  const peso = await prepararGuardadoComercio({
    id: COMERCIO,
    logo: referencia(COMERCIO, "logo", NUEVO),
    banner: "",
    subidas: [nuevo],
    origen: ORIGEN,
    almacen: pesado,
    leerPrevio: async () => ({ ok: true, ficha: { id: COMERCIO, logo_url: referencia(COMERCIO, "logo", ARCHIVO), banner_url: "" } }),
    guardar: async () => {
      guardo = true;
      return { ok: true };
    },
  });
  assert.equal(peso.ok, false);
  assert.match(peso.error, /1 MiB/);
  assert.equal(guardo, false);
  assert.equal(pesado.archivos.has(anterior), true);
  assert.equal(pesado.archivos.has(nuevo), false);

  const inestable = memoria();
  inestable.archivos.set(anterior, jpeg(20));
  const corte = await prepararGuardadoComercio({
    id: COMERCIO,
    logo: referencia(COMERCIO, "logo", ARCHIVO),
    banner: "",
    subidas: [],
    origen: ORIGEN,
    almacen: inestable,
    leerPrevio: async () => {
      throw new Error("red");
    },
    guardar: async () => ({ ok: true }),
  });
  assert.equal(corte.ok, false);
  assert.match(corte.error, /No se borró ninguna imagen/);
  assert.deepEqual(inestable.borrados, []);

  const excepcion = memoria();
  excepcion.archivos.set(anterior, jpeg(20));
  excepcion.archivos.set(nuevo, jpeg(20));
  const interrumpido = await prepararGuardadoComercio({
    id: COMERCIO,
    logo: referencia(COMERCIO, "logo", NUEVO),
    banner: "",
    subidas: [nuevo],
    origen: ORIGEN,
    almacen: excepcion,
    leerPrevio: async () => ({ ok: true, ficha: { id: COMERCIO, logo_url: referencia(COMERCIO, "logo", ARCHIVO), banner_url: "" } }),
    guardar: async () => {
      throw new Error("corte");
    },
  });
  assert.equal(interrumpido.incierto, true);
  assert.deepEqual(excepcion.borrados, []);
  assert.equal(excepcion.archivos.has(anterior), true);
  assert.equal(excepcion.archivos.has(nuevo), true);
});

test("el formulario diferencia comercio y campaña, y el reintento no vuelve a crear", () => {
  const formulario = leer("componentes/admin/partners-formularios.js");
  const carga = leer("componentes/admin/carga-imagen-comercio.js");
  const acciones = leer("app/admin/partners/acciones.js");
  assert.match(formulario, /Sitio web del comercio/);
  assert.match(formulario, /Destino al hacer clic en el banner/);
  assert.match(formulario, /Información del comercio/);
  assert.match(formulario, /Growshop/);
  assert.match(formulario, /Banco de semillas/);
  assert.match(formulario, /Distribuidora/);
  assert.match(formulario, /Rubro específico/);
  assert.match(formulario, /Plan y vigencia/);
  assert.match(formulario, /SelectorFecha/);
  assert.match(formulario, /nombre="plan"/);
  assert.match(formulario, /Identidad visual/);
  assert.match(formulario, /Enlaces/);
  assert.equal(formulario.includes("Logo https"), false);
  assert.equal(formulario.includes("Banner https"), false);
  assert.match(formulario, /enflora-alta-comercio/);
  assert.match(formulario, /enflora-alta-comercio-rutas/);
  assert.match(formulario, /devolver_id/);
  assert.match(formulario, /no se duplicó/);
  const medidas = leer("lib/publicidad/comercio-imagenes.js");
  assert.match(carga, /Seleccionar imagen/);
  assert.match(carga, /textoMedidaComercio/);
  assert.match(medidas, /512 × 512/);
  assert.match(medidas, /1200 × 300/);
  assert.match(medidas, /1 MiB/);
  assert.match(carga, /Usar una URL externa/);
  assert.equal(carga.includes("SERVICE_ROLE"), false);
  assert.equal(carga.includes("object-fit: cover"), false);
  assert.match(acciones, /if \(entrada\.id\)/);
  assert.ok(acciones.indexOf("prepararGuardadoComercio") < acciones.indexOf("crearComercioPartners(sesion, validado)"));
  assert.match(leer("app/api/admin/partners/comercios/archivo/route.js"), /obtenerAdmin\("partners"\)/);
  assert.equal(leer("app/api/publicidad/comercios/[id]/[rol]/route.js").includes("SUPABASE_SERVICE_ROLE_KEY"), false);
  assert.equal(leer("lib/publicidad/espacios.js").includes("comercios/"), false);
});

test("la migración es incremental, privada y no toca las piezas", () => {
  const sql = leer("supabase/comercios-imagenes.sql");
  assert.deepEqual(hallazgosSqlAdministrativo(sql), []);
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
  assert.match(sql, /enflora-publicidad/);
  assert.match(sql, /comercios_asociados_revisar_imagenes/);
  assert.equal(/create policy/i.test(sql), false);
  assert.equal(/grant .* to anon/i.test(sql), false);
  assert.equal(sql.includes("drop table"), false);
  assert.equal(sql.includes("insert into storage.buckets"), false);
  assert.equal(leer("supabase/publicidad-storage.sql").includes("comercios_revisar_imagenes"), false);
  assert.equal(leer("supabase/publicidad-piezas.sql").includes("comercios_afirmar_imagen"), false);
  assert.equal(leer("supabase/publicidad-selector.sql").includes("comercios_revisar_imagenes"), false);
});

test("PostgreSQL acepta la URL externa y la imagen propia, y rechaza la firmada o la de otro comercio", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = new PGlite();
  await db.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
    end $$;
  `);
  await db.exec(leer("supabase/partners.sql"));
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
    values ('enflora-publicidad', 'enflora-publicidad', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']);
  `);
  await db.exec(leer("supabase/comercios-imagenes.sql"));
  await db.exec(leer("supabase/comercios-imagenes.sql"));
  const alta = await db.query(
    `insert into public.comercios_asociados (nombre, plan, fecha_inicio, logo_url, banner_url, sitio_web, banner_enlace)
     values ('Vivero', 'presencia', '2026-12-01', 'https://marca.example/logo.png?v=1', 'http://marca.example/viejo.jpg', 'https://marca.example', 'https://marca.example/tienda')
     returning id::text as id, logo_url, banner_url`,
  );
  const id = alta.rows[0].id;
  assert.equal(alta.rows[0].logo_url, "https://marca.example/logo.png?v=1");
  assert.equal(alta.rows[0].banner_url, "http://marca.example/viejo.jpg");
  const propia = `${ORIGEN}/storage/v1/object/enflora-publicidad/comercios/${id}/logo/${ARCHIVO}.png`;
  await db.query("update public.comercios_asociados set logo_url = $1 where id = $2", [propia, id]);
  const guardada = await db.query("select logo_url from public.comercios_asociados where id = $1", [id]);
  assert.equal(guardada.rows[0].logo_url, propia);
  await assert.rejects(
    () => db.query("update public.comercios_asociados set logo_url = $1 where id = $2", [`${propia}?token=temporal`, id]),
    /firmada|temporal/,
  );
  const sigue = await db.query("select logo_url from public.comercios_asociados where id = $1", [id]);
  assert.equal(sigue.rows[0].logo_url, propia);
  const ajena = `${ORIGEN}/storage/v1/object/enflora-publicidad/comercios/${OTRO}/logo/${ARCHIVO}.png`;
  await assert.rejects(
    () => db.query("update public.comercios_asociados set logo_url = $1 where id = $2", [ajena, id]),
    /no pertenece/,
  );
  const deCampana = `${ORIGEN}/storage/v1/object/enflora-publicidad/${CAMPANA}/${ARCHIVO}.jpg`;
  await assert.rejects(
    () => db.query("update public.comercios_asociados set banner_url = $1 where id = $2", [deCampana, id]),
    /no pertenece/,
  );
  await assert.rejects(
    () => db.query("update public.comercios_asociados set sitio_web = $1 where id = $2", [propia, id]),
    /no pueden apuntar al almacenamiento/,
  );
  await db.exec(leer("supabase/comercios-imagenes.sql"));
  const final = await db.query("select logo_url, banner_url, sitio_web from public.comercios_asociados where id = $1", [id]);
  assert.equal(final.rows[0].logo_url, propia);
  assert.equal(final.rows[0].banner_url, "http://marca.example/viejo.jpg");
  assert.equal(final.rows[0].sitio_web, "https://marca.example");
  await db.close();
});

test("un bucket público aborta la migración y no crea el control", async (t) => {
  let PGlite;
  try {
    ({ PGlite } = await import("@electric-sql/pglite"));
  } catch {
    t.skip("No hay PostgreSQL embebido.");
    return;
  }
  const db = new PGlite();
  await db.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
    end $$;
  `);
  await db.exec(leer("supabase/partners.sql"));
  await db.exec(`
    create schema if not exists storage;
    create table if not exists storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('enflora-publicidad', 'enflora-publicidad', true, 2097152);
  `);
  await assert.rejects(() => db.exec(leer("supabase/comercios-imagenes.sql")), /privado/);
  try {
    await db.exec("rollback");
  } catch (error) {
    if (!/no transaction in progress/i.test(String(error?.message || ""))) throw error;
  }
  const bucket = await db.query("select public from storage.buckets where id = 'enflora-publicidad'");
  assert.equal(bucket.rows[0].public, true);
  const funcion = await db.query("select to_regprocedure('public.comercios_revisar_imagenes()') as firma");
  assert.equal(funcion.rows[0].firma, null);
  await db.close();
});
