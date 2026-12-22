import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { leerResumenPartners } from "../lib/admin/partners.js";
import {
  RPC_ALTA_CAMPANA,
  RPC_RESUMEN_PARTNERS,
  UBICACION_BANNER,
  argumentosAltaCampana,
  argumentosResumenPartners,
  campanaPuedeActivarse,
  clasificarErrorPartners,
  interpretarPeriodoPartners,
  presentarResumenPartners,
  tasaClics,
  transicionCampanaPermitida,
  urlPartners,
  validarAltaComercio,
} from "../lib/admin/partners-reglas.js";
import { obtenerAdmin } from "../lib/admin/autorizacion.js";
import { ACCESO_DATOS_ADMIN, evaluarSolicitudAdmin } from "../lib/admin/politica.js";
import { destinoAdminPermitido } from "../lib/admin/secciones.js";
import { decidirEnvioSolicitud } from "../lib/partners.js";
import { deduplicarCampañasBanner, elegirRotacion } from "../lib/publicidad.js";
import { afirmarSqlAdministrativo, cuerpoSql, hallazgosSqlAdministrativo } from "./ayudas/sintaxis-sql-admin.js";
import { conSupabaseFalso } from "./ayudas/supabase-falso.js";

const RAIZ = path.resolve(import.meta.dirname, "..");
const ID_ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ID_COMERCIO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ORIGEN = "https://proyecto-falso.supabase.test";
const AHORA = new Date("2026-11-05T15:00:00.000Z");

function usuario() {
  return { id: ID_ADMIN, email: "persona@example.com", email_confirmed_at: "2026-01-01T00:00:00Z", is_anonymous: false };
}

function json(cuerpo, estado = 200) {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: { "content-type": "application/json" } });
}

function consultaDe() {
  const interpretado = interpretarPeriodoPartners({ periodo: "7" }, AHORA);
  assert.equal(interpretado.ok, true);
  return interpretado.consulta;
}

function resumenDe(consulta) {
  return {
    ok: true,
    publicidad_en_flora: false,
    desde: consulta.desde,
    hasta: consulta.hasta,
    medido_en: "2026-11-05T15:00:00.000Z",
    comercios: 0,
    aprobados: 0,
    pendientes: 0,
    rechazados: 0,
    activos: 0,
    solicitudes: 0,
    solicitudes_recibidas: 0,
    campanas_borrador: 0,
    campanas_programadas: 0,
    campanas_activas: 0,
    campanas_pausadas: 0,
    campanas_finalizadas: 0,
    impresiones: 0,
    clics: 0,
    serie: consulta.dias.map((dia) => ({ dia, impresiones: 0, clics: 0 })),
    por_ubicacion: [{ ubicacion: UBICACION_BANNER, impresiones: 0, clics: 0 }],
  };
}

test("el SQL de partners no borra comercios ni abre las solicitudes al público", () => {
  const archivo = "supabase/admin-partners.sql";
  const texto = fs.readFileSync(path.join(RAIZ, archivo), "utf8");
  afirmarSqlAdministrativo(texto, archivo);
  const cuerpo = cuerpoSql(texto);
  assert.equal(/drop table public\.comercios_asociados/.test(cuerpo), false);
  assert.match(cuerpo, /estado', 'borrador'/);
  assert.match(cuerpo, /grant execute on function public\.resumen_partners_admin\(timestamptz, timestamptz\) to service_role/);
  assert.equal(/grant select on public\.partners_solicitudes/.test(cuerpo), false);
  assert.match(cuerpo, /publicidad_en_flora', false/);
  assert.equal(/from public\.flora_/.test(cuerpo), false);
});

test("valida https, no publica una campaña nueva y no duplica el correo", () => {
  assert.equal(urlPartners("javascript:alert(1)"), null);
  assert.equal(urlPartners("https://marca.example/banner.webp"), "https://marca.example/banner.webp");
  assert.equal(urlPartners(""), "");
  assert.equal(validarAltaComercio({ nombre: "Marca", rubro: "", sitio: "http://marca.example", plan: "presencia", inicio: "2026-11-05", fin: "" }).ok, false);
  assert.equal(transicionCampanaPermitida("finalizada", "activa"), false);
  assert.equal(transicionCampanaPermitida("borrador", "activa"), true);
  assert.equal(campanaPuedeActivarse({ plan: "presencia", revision: "aprobado", pieza: "https://marca.example/a.webp", enlace: "https://marca.example", fin: "", hoy: "2026-11-05" }), false);
  const alta = argumentosAltaCampana(ID_ADMIN, {
    comercio: ID_COMERCIO,
    nombre: "Lanzamiento",
    pieza: "",
    ubicacion: UBICACION_BANNER,
    enlace: "",
    inicio: "2026-11-05",
    fin: "",
    prioridad: 0,
  });
  assert.equal("p_estado" in alta, false);
  assert.equal(decidirEnvioSolicitud({ ok: true, repetida: true }).enviar, false);
  assert.equal(decidirEnvioSolicitud({ ok: false, codigo: "limite" }).estado, 429);
  assert.equal(decidirEnvioSolicitud(null).enviar, true);
  assert.equal(tasaClics(0, 0), null);
  assert.equal(tasaClics(4, 1), 0.25);
});

test("partners solo lee y escribe sus RPC, y el resumen vacío no trae contactos", () => {
  const consulta = consultaDe();
  const destino = { origen: ORIGEN };
  const cuerpo = JSON.stringify(argumentosResumenPartners(consulta));
  assert.equal(evaluarSolicitudAdmin(ACCESO_DATOS_ADMIN.partners, {
    metodo: "POST",
    url: `${ORIGEN}/rest/v1/rpc/${RPC_RESUMEN_PARTNERS}`,
    cabeceras: new Headers({ accept: "application/json", "content-type": "application/json" }),
    cuerpo,
  }, destino).ok, true);
  assert.equal(evaluarSolicitudAdmin(ACCESO_DATOS_ADMIN.partners, {
    metodo: "GET",
    url: `${ORIGEN}/rest/v1/partners_solicitudes?select=correo`,
    cabeceras: new Headers({ accept: "application/json" }),
  }, destino).ok, false);
  assert.equal(evaluarSolicitudAdmin(ACCESO_DATOS_ADMIN.flora_ia, {
    metodo: "POST",
    url: `${ORIGEN}/rest/v1/rpc/${RPC_ALTA_CAMPANA}`,
    cabeceras: new Headers({ accept: "application/json", "content-type": "application/json" }),
    cuerpo: "{}",
  }, destino).motivo, "rpc_no_permitida");
  const presentado = presentarResumenPartners(resumenDe(consulta), consulta);
  assert.equal(presentado.ok, true);
  assert.equal(presentado.resumen.publicidad_en_flora, false);
  const conCorreo = resumenDe(consulta);
  conCorreo.correo = "persona@example.com";
  assert.equal(presentarResumenPartners(conCorreo, consulta).ok, false);
  assert.equal(destinoAdminPermitido(`/admin/partners/comercios/${ID_COMERCIO}`), `/admin/partners/comercios/${ID_COMERCIO}`);
  assert.equal(destinoAdminPermitido("/admin/partners/comercios/nuevo"), "/admin/partners/comercios/nuevo");
});

test("con permiso se lee el resumen; otro módulo no llega a la base", async () => {
  const consulta = consultaDe();
  await conSupabaseFalso({
    usuario: usuario(),
    entorno: { ADMIN_IDS_PARTNERS: ID_ADMIN },
    rest: () => json(resumenDe(consulta)),
  }, async (entorno) => {
    const autorizacion = await obtenerAdmin("partners");
    const resultado = await leerResumenPartners(autorizacion.credencial, consulta);
    assert.equal(resultado.estado, "listo");
    assert.equal(resultado.resumen.comercios, 0);
    assert.equal(JSON.stringify(resultado).includes("persona@"), false);
    assert.deepEqual(entorno.rest.map((item) => item.url.pathname), [`/rest/v1/rpc/${RPC_RESUMEN_PARTNERS}`]);
  });

  await conSupabaseFalso({ usuario: usuario(), entorno: { ADMIN_IDS_PLANES: ID_ADMIN } }, async (entorno) => {
    const planes = await obtenerAdmin("planes");
    assert.equal((await leerResumenPartners(planes.credencial, consulta)).estado, "denegado");
    assert.equal(entorno.rest.length, 0);
  });
});

test("una migración pendiente no inventa cifras ni copia el mensaje de la base", async () => {
  const consulta = consultaDe();
  await conSupabaseFalso({
    usuario: usuario(),
    entorno: { ADMIN_IDS_PARTNERS: ID_ADMIN },
    rest: () => json({ code: "PGRST202", message: "Could not find the function public.resumen_partners_admin in the schema cache" }, 404),
  }, async () => {
    const autorizacion = await obtenerAdmin("partners");
    const resultado = await leerResumenPartners(autorizacion.credencial, consulta);
    assert.equal(resultado.estado, "migracion");
    assert.equal(resultado.resumen, undefined);
    assert.equal(String(resultado.error).includes("schema cache"), false);
    assert.match(resultado.error, /admin-partners\.sql/);
    assert.equal(clasificarErrorPartners({ code: "XX000", message: "persona@example.com" }), "error");
  });
});

test("el banner existente sigue identificando la publicidad y Flora no lo importa", () => {
  const banner = [
    fs.readFileSync(path.join(RAIZ, "componentes/banner-publicitario.js"), "utf8"),
    fs.readFileSync(path.join(RAIZ, "componentes/pieza-publicitaria.js"), "utf8"),
  ].join("\n");
  assert.match(banner, /etiquetaPieza/);
  assert.match(banner, /sponsored/);
  assert.match(fs.readFileSync(path.join(RAIZ, "lib/promociones.js"), "utf8"), /Publicidad/);
  const flora = fs.readdirSync(path.join(RAIZ, "componentes/flora")).join("\n");
  assert.equal(flora.includes("banner-publicitario"), false);
  const publicidad = fs.readFileSync(path.join(RAIZ, "lib/publicidad.js"), "utf8");
  assert.match(publicidad, /PLANES_BANNER/);
  assert.match(publicidad, /partners_campanas/);
});

test("un comercio con banner y campaña aparece una sola vez y se mide la campaña", () => {
  const banner = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    nombre: "Marca",
    bannerUrl: "https://marca.example/banner.webp",
    enlace: "https://marca.example",
  };
  const baja = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    campanaId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    comercioId: banner.id,
    nombre: "Marca",
    bannerUrl: "https://marca.example/baja.webp",
    enlace: "https://marca.example/baja",
    prioridad: 1,
  };
  const alta = {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    campanaId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    comercioId: banner.id,
    nombre: "Marca",
    bannerUrl: "https://marca.example/alta.webp",
    enlace: "https://marca.example/alta",
    prioridad: 5,
  };
  const otro = {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    nombre: "Otra",
    bannerUrl: "https://otra.example/banner.webp",
    enlace: "https://otra.example",
  };
  const visible = deduplicarCampañasBanner([banner, otro], [baja, alta]);
  assert.equal(visible.length, 2);
  assert.equal(visible[0].campanaId, alta.campanaId);
  assert.equal(visible[0].comercioId, banner.id);
  assert.equal(visible[1].id, otro.id);
  assert.equal(visible[1].campanaId, undefined);
  assert.equal(elegirRotacion(visible, 0).campanaId, alta.campanaId);
  assert.deepEqual(deduplicarCampañasBanner([banner], []), [banner]);
});

test("el comercio del admin muestra activo o inactivo, y la solicitud se acepta o rechaza", () => {
  const formulario = fs.readFileSync(path.join(RAIZ, "componentes/admin/partners-formularios.js"), "utf8");
  const sql = fs.readFileSync(path.join(RAIZ, "supabase/comercios-alta-admin.sql"), "utf8");
  const retirado = fs.readFileSync(path.join(RAIZ, "supabase/comercios-alta-activa.sql"), "utf8");
  assert.deepEqual(hallazgosSqlAdministrativo(sql), []);
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = ''/);
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
  assert.match(sql, /true, true, 'aprobado'/);
  assert.equal(/update\s+public\.comercios_asociados/i.test(sql), false);
  assert.equal(/where estado_revision = 'pendiente'/.test(sql), false);
  assert.match(retirado, /no debe ejecutarse/);
  assert.match(retirado, /raise exception/);
  assert.match(formulario, /comercio-estado__badge/);
  assert.match(formulario, /Desactivar/);
  assert.match(formulario, /PowerOff/);
  assert.match(formulario, /Aceptar/);
  assert.match(formulario, /Rechazar/);
  assert.equal(formulario.includes("Activar exige que ya esté aprobado"), false);
  assert.equal(formulario.includes("Crear comercio en revisión"), false);
  assert.match(fs.readFileSync(path.join(RAIZ, "app/admin/partners/acciones.js"), "utf8"), /accion: "aprobar"/);
});

test("PostgreSQL deja activo el comercio creado por administración", async (t) => {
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
  await db.exec(fs.readFileSync(path.join(RAIZ, "supabase/partners.sql"), "utf8"));
  await db.exec(fs.readFileSync(path.join(RAIZ, "supabase/admin-partners.sql"), "utf8"));
  const pendiente = await db.query(
    "select public.alta_comercio_partners_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as dato",
    [ID_ADMIN, "Pendiente", "Plantas", "https://marca.example", "presencia", "2026-12-01", "", "", "", ""],
  );
  const pendienteId = (typeof pendiente.rows[0].dato === "string" ? JSON.parse(pendiente.rows[0].dato) : pendiente.rows[0].dato).id;
  await db.exec(fs.readFileSync(path.join(RAIZ, "supabase/comercios-alta-admin.sql"), "utf8"));
  await db.exec(fs.readFileSync(path.join(RAIZ, "supabase/comercios-alta-admin.sql"), "utf8"));
  const recuperado = await db.query("select estado_revision, aprobado, activo from public.comercios_asociados where id = $1", [pendienteId]);
  assert.deepEqual(recuperado.rows[0], { estado_revision: "pendiente", aprobado: false, activo: false });
  const alta = await db.query(
    "select public.alta_comercio_partners_admin($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as dato",
    [ID_ADMIN, "Nuevo", "Growshop", "https://marca.example", "visibilidad", "2026-12-01", "", "", "", ""],
  );
  const nuevoId = (typeof alta.rows[0].dato === "string" ? JSON.parse(alta.rows[0].dato) : alta.rows[0].dato).id;
  const creado = await db.query("select estado_revision, aprobado, activo from public.comercios_asociados where id = $1", [nuevoId]);
  assert.deepEqual(creado.rows[0], { estado_revision: "aprobado", aprobado: true, activo: true });
  await db.query("select public.estado_comercio_partners_admin($1,$2,'desactivar')", [ID_ADMIN, nuevoId]);
  const inactivo = await db.query("select activo from public.comercios_asociados where id = $1", [nuevoId]);
  assert.equal(inactivo.rows[0].activo, false);
  await db.query("select public.estado_comercio_partners_admin($1,$2,'activar')", [ID_ADMIN, nuevoId]);
  const otraVez = await db.query("select estado_revision, aprobado, activo from public.comercios_asociados where id = $1", [nuevoId]);
  assert.deepEqual(otraVez.rows[0], { estado_revision: "aprobado", aprobado: true, activo: true });
  await db.close();
});
