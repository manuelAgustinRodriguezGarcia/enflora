/**
 * Consulta, validación y forma pública del módulo de partners.
 * Puro: no habla con Supabase y no publica una campaña por sí solo.
 */

import {
  clasificarImagenComercio,
  esReferenciaAlmacenPublicidad,
} from "@/lib/publicidad/comercio-imagenes";
import {
  DESTINO_PLUS,
  FORMATOS_CAMPANA,
  TIPOS_CAMPANA,
  UBICACIONES_CAMPANA,
  destinoPromocion,
  leerSegmentos,
  textoPrometeSinAnuncios,
} from "@/lib/promociones";

const ZONA = "America/Argentina/Buenos_Aires";
const DESPLAZAMIENTO = "-03:00";
const RE_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAXIMO_DIAS = 366;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TEXTO = /^[\p{L}\p{M}\p{N}\p{P}\p{S}\p{Z}\n\r\t]*$/u;

export const RPC_RESUMEN_PARTNERS = "resumen_partners_admin";
export const RPC_METRICAS_CAMPANA = "metricas_campana_partners_admin";
export const RPC_METRICAS_COMERCIO = "metricas_comercio_partners_admin";
export const RPC_LISTAR_COMERCIOS = "listar_comercios_partners_admin";
export const RPC_DETALLE_COMERCIO = "detalle_comercio_partners_admin";
export const RPC_ALTA_COMERCIO = "alta_comercio_partners_admin";
export const RPC_EDITAR_COMERCIO = "editar_comercio_partners_admin";
export const RPC_ESTADO_COMERCIO = "estado_comercio_partners_admin";
export const RPC_LISTAR_SOLICITUDES = "listar_solicitudes_partners_admin";
export const RPC_DETALLE_SOLICITUD = "detalle_solicitud_partners_admin";
export const RPC_GESTIONAR_SOLICITUD = "gestionar_solicitud_partners_admin";
export const RPC_LISTAR_CAMPANAS = "listar_campanas_partners_admin";
export const RPC_DETALLE_CAMPANA = "detalle_campana_partners_admin";
export const RPC_ALTA_CAMPANA = "alta_campana_partners_admin";
export const RPC_EDITAR_CAMPANA = "editar_campana_partners_admin";
export const RPC_ESTADO_CAMPANA = "estado_campana_partners_admin";

export const LIMITE_PARTNERS = 20;
export const PLANES_COMERCIO = Object.freeze(["presencia", "visibilidad", "inteligente"]);
export const ESTADOS_COMERCIO = Object.freeze(["todos", "pendiente", "aprobado", "rechazado", "activo", "inactivo"]);
export const ACCIONES_COMERCIO = Object.freeze(["aprobar", "rechazar", "activar", "desactivar"]);
export const ESTADOS_SOLICITUD = Object.freeze(["todos", "recibida", "en_revision", "aprobada", "rechazada", "cerrada"]);
export const ESTADOS_CAMPANA = Object.freeze(["borrador", "programada", "activa", "pausada", "finalizada"]);
export const ESTADOS_CAMPANA_FILTRO = Object.freeze(["todos", ...ESTADOS_CAMPANA]);
export const UBICACION_BANNER = "listado_cultivos";
export const PERIODOS_PARTNERS = Object.freeze(["7", "30", "90", "personalizado"]);
export const RPC_LISTAR_PIEZAS = "listar_piezas_partners_admin";
export const RPC_GUARDAR_PIEZAS = "guardar_piezas_partners_admin";
export const MAXIMO_PIEZAS = 3;
export const LIMITE_JSON_PIEZAS = 4000;
export const ALT_PIEZA_MAXIMO = 160;
export const UBICACIONES_PIEZA = Object.freeze(["listado_cultivos", "inicio", "menu_mas", "intersticial"]);
export const FORMATOS_PIEZA = Object.freeze(["banner", "modal", "intersticial"]);

const COMBINACIONES_PIEZA = Object.freeze({
  listado_cultivos: Object.freeze(["banner"]),
  inicio: Object.freeze(["banner", "modal"]),
  menu_mas: Object.freeze(["banner"]),
  intersticial: Object.freeze(["intersticial"]),
});

const TRANSICIONES = Object.freeze({
  borrador: Object.freeze(["programada", "activa"]),
  programada: Object.freeze(["borrador", "activa", "pausada", "finalizada"]),
  activa: Object.freeze(["pausada", "finalizada"]),
  pausada: Object.freeze(["activa", "finalizada"]),
  finalizada: Object.freeze([]),
});

const CLAVES_RESUMEN = Object.freeze([
  "activos",
  "aprobados",
  "campanas_activas",
  "campanas_borrador",
  "campanas_finalizadas",
  "campanas_pausadas",
  "campanas_programadas",
  "clics",
  "comercios",
  "desde",
  "hasta",
  "impresiones",
  "medido_en",
  "ok",
  "pendientes",
  "por_ubicacion",
  "publicidad_en_flora",
  "rechazados",
  "serie",
  "solicitudes",
  "solicitudes_recibidas",
]);

const MENSAJE_MIGRACION =
  "Partners todavía no está operativo en el panel: falta aplicar supabase/admin-partners.sql, supabase/promociones.sql y supabase/publicidad-piezas.sql. Hasta entonces no se muestran cifras ni se guardan cambios.";
const MENSAJE_ERROR = "No pudimos completar la operación de partners. No se muestran datos parciales.";
const MENSAJE_CONSULTA = "Revisá los datos. Las direcciones nuevas tienen que empezar con https://.";
const MENSAJE_CONFLICTO = "Otro cambio de piezas se guardó antes. Volvé a cargar la campaña.";

export function mensajePartners(estado) {
  if (estado === "migracion") return MENSAJE_MIGRACION;
  if (estado === "consulta" || estado === "incompleta" || estado === "transicion" || estado === "no_aprobado") return MENSAJE_CONSULTA;
  if (estado === "conflicto") return MENSAJE_CONFLICTO;
  if (estado === "error") return MENSAJE_ERROR;
  return "";
}

export function clasificarErrorPartners(error) {
  const codigo = String(error?.code || "");
  const mensaje = String(error?.message || "");
  if (codigo === "PGRST202" || /could not find the function|schema cache/i.test(mensaje)) return "migracion";
  return "error";
}

export function codigoPartnersConocido(data) {
  if (!data || typeof data !== "object" || data.ok !== false) return "";
  if (["consulta_invalida", "no_encontrado", "no_aprobado", "incompleta", "transicion", "limite", "no_visible", "conflicto"].includes(data.codigo)) {
    return data.codigo;
  }
  return "desconocido";
}

export function urlPartners(valor, obligatoria = false) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (!limpio) return obligatoria ? null : "";
  if (limpio.length > 500 || !limpio.toLowerCase().startsWith("https://")) return null;
  if (limpio.includes("@") || limpio.includes("\\") || /\s/.test(limpio)) return null;
  try {
    const parsed = new URL(limpio);
    if (parsed.protocol !== "https:" || !parsed.hostname.includes(".")) return null;
  } catch {
    return null;
  }
  return limpio;
}

export function transicionCampanaPermitida(actual, siguiente) {
  return Array.isArray(TRANSICIONES[actual]) && TRANSICIONES[actual].includes(siguiente);
}

export function campanaPuedeActivarse(entrada = {}) {
  const tipo = entrada.tipo || "comercial";
  if (entrada.fin && entrada.fin < entrada.hoy) return false;
  if (tipo === "interna") {
    if (!entrada.titulo || String(entrada.titulo).trim().length < 2) return false;
    if (!entrada.cta || String(entrada.cta).trim().length < 2) return false;
    const segmentos = leerSegmentos(entrada.segmentos || ["gratuito"]);
    if (entrada.esUpsellPlus) return !segmentos.includes("plus") && (entrada.enlace || DESTINO_PLUS) === DESTINO_PLUS;
    return Boolean(destinoPromocion(entrada.enlace || "", { interno: true }));
  }
  if (tipo !== "comercial" && tipo !== "beneficio") return false;
  if (entrada.esUpsellPlus) return false;
  if (!entrada.comercioId || entrada.aprobado !== true || entrada.activo !== true) return false;
  if (entrada.revision !== "aprobado" || !PLANES_COMERCIO.slice(1).includes(entrada.plan)) return false;
  if (!entrada.inicioComercio || entrada.inicioComercio > entrada.hoy) return false;
  if (entrada.finComercio && entrada.finComercio < entrada.hoy) return false;
  if (!urlPartners(entrada.enlace, true)) return false;
  const preparadas = entrada.piezasPreparadas === true;
  const piezasActivas = Number(entrada.piezasActivas);
  if (preparadas) return Number.isInteger(piezasActivas) && piezasActivas > 0;
  return Boolean(urlPartners(entrada.pieza, true));
}

export function tasaClics(impresiones, clics) {
  if (!impresiones) return null;
  return clics / impresiones;
}

function filaMedicion(item, exigirId) {
  if (!item || typeof item !== "object") return null;
  if (exigirId && !UUID.test(String(item.id || ""))) return null;
  if (item.ubicacion && !UBICACIONES_PIEZA.includes(item.ubicacion)) return null;
  if (!entero(item.impresiones) || !entero(item.clics)) return null;
  return {
    id: item.id || "",
    nombre: typeof item.nombre === "string" ? item.nombre.slice(0, 120) : "",
    estado: typeof item.estado === "string" ? item.estado : "",
    ubicacion: item.ubicacion || "",
    formato: typeof item.formato === "string" ? item.formato : "",
    activa: item.activa === true,
    retirada: item.retirada === true,
    textoAlt: typeof item.texto_alt === "string" ? item.texto_alt.slice(0, 160) : "",
    impresiones: item.impresiones,
    clics: item.clics,
  };
}

export function presentarMetricasCampana(data) {
  if (!data || data.ok !== true || prohibido(data)) return { ok: false };
  if (!entero(data.impresiones) || !entero(data.clics) || !Array.isArray(data.piezas)) return { ok: false };
  const piezas = [];
  for (const item of data.piezas) {
    const fila = filaMedicion(item, true);
    if (!fila) return { ok: false };
    piezas.push(fila);
  }
  return { ok: true, metricas: { impresiones: data.impresiones, clics: data.clics, piezas } };
}

export function presentarMetricasComercio(data) {
  if (!data || data.ok !== true || prohibido(data)) return { ok: false };
  if (!entero(data.impresiones) || !entero(data.clics) || !Array.isArray(data.campanas) || !porUbicacionValida(data.por_ubicacion)) return { ok: false };
  const campanas = [];
  for (const item of data.campanas) {
    const fila = filaMedicion(item, true);
    if (!fila || !item.nombre) return { ok: false };
    campanas.push(fila);
  }
  return {
    ok: true,
    metricas: {
      impresiones: data.impresiones,
      clics: data.clics,
      campanas,
      porUbicacion: data.por_ubicacion,
    },
  };
}

function fallo(error) {
  return { ok: false, error };
}

function texto(valor, maximo = 80) {
  if (valor === undefined || valor === null || valor === "") return "";
  if (typeof valor === "string") return valor.length <= maximo ? valor : null;
  if (Array.isArray(valor) && valor.length === 1 && typeof valor[0] === "string" && valor[0].length <= maximo) return valor[0];
  return null;
}

function plano(valor, maximo) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (limpio.length > maximo || !TEXTO.test(limpio) || limpio.includes("\0")) return null;
  return limpio;
}

export function diaArgentina(fecha) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(fecha);
}

export function sumarDiasCalendario(dia, cantidad) {
  const coincidencia = RE_DIA.exec(dia);
  if (!coincidencia) return null;
  const fecha = new Date(Date.UTC(Number(coincidencia[1]), Number(coincidencia[2]) - 1, Number(coincidencia[3]) + cantidad));
  return fecha.toISOString().slice(0, 10);
}

function inicioDiaArgentina(dia) {
  if (!RE_DIA.test(dia)) return null;
  const fecha = new Date(`${dia}T00:00:00.000${DESPLAZAMIENTO}`);
  if (Number.isNaN(fecha.getTime()) || diaArgentina(fecha) !== dia) return null;
  return fecha.toISOString();
}

function listarDias(desdeDia, hastaDia) {
  const dias = [];
  let cursor = desdeDia;
  while (cursor <= hastaDia) {
    dias.push(cursor);
    cursor = sumarDiasCalendario(cursor, 1);
    if (!cursor || dias.length > MAXIMO_DIAS) return null;
  }
  return dias;
}

function rango(desdeDia, hastaDia) {
  const dias = listarDias(desdeDia, hastaDia);
  if (!dias) return null;
  const desde = inicioDiaArgentina(desdeDia);
  const hasta = inicioDiaArgentina(sumarDiasCalendario(hastaDia, 1));
  if (!desde || !hasta) return null;
  return { desdeDia, hastaDia, desde, hasta, dias };
}

export function interpretarPeriodoPartners(parametros, ahora = new Date()) {
  const fuente = parametros && typeof parametros === "object" ? parametros : {};
  const periodo = texto(fuente.periodo) === "" ? "30" : texto(fuente.periodo);
  if (periodo === null || !PERIODOS_PARTNERS.includes(periodo)) return fallo(MENSAJE_CONSULTA);
  if (periodo !== "personalizado") {
    const hoy = diaArgentina(ahora);
    const calculado = rango(sumarDiasCalendario(hoy, -(Number(periodo) - 1)), hoy);
    if (!calculado) return fallo(MENSAJE_CONSULTA);
    return { ok: true, consulta: { periodo, ...calculado } };
  }
  const desde = texto(fuente.desde);
  const hasta = texto(fuente.hasta);
  if (!RE_DIA.test(desde || "") || !RE_DIA.test(hasta || "")) return fallo(MENSAJE_CONSULTA);
  const calculado = rango(desde, hasta);
  if (!calculado) return fallo(MENSAJE_CONSULTA);
  return { ok: true, consulta: { periodo, ...calculado } };
}

function paginacion(fuente) {
  const estado = texto(fuente.estado);
  const offsetTexto = texto(fuente.offset);
  const busqueda = texto(fuente.q, 80);
  if (estado === null || busqueda === null || offsetTexto === null) return null;
  const offset = offsetTexto === "" ? 0 : Number(offsetTexto);
  if (!/^[0-9]{0,6}$/.test(offsetTexto) || !Number.isInteger(offset) || offset > 100000) return null;
  return { estado: estado === "" ? "todos" : estado, offset, busqueda };
}

export function interpretarComercios(parametros) {
  const pagina = paginacion(parametros || {});
  if (!pagina || !ESTADOS_COMERCIO.includes(pagina.estado)) return fallo(MENSAJE_CONSULTA);
  return { ok: true, consulta: pagina };
}

export function interpretarSolicitudes(parametros) {
  const pagina = paginacion(parametros || {});
  if (!pagina || !ESTADOS_SOLICITUD.includes(pagina.estado)) return fallo(MENSAJE_CONSULTA);
  return { ok: true, consulta: pagina };
}

export function interpretarCampanas(parametros) {
  const pagina = paginacion(parametros || {});
  if (!pagina || !ESTADOS_CAMPANA_FILTRO.includes(pagina.estado)) return fallo(MENSAJE_CONSULTA);
  return { ok: true, consulta: { estado: pagina.estado, offset: pagina.offset } };
}

export function preparar(interpretar, parametros, ahora) {
  const interpretado = interpretar(parametros, ahora);
  const consulta = interpretado.ok ? interpretado.consulta : interpretar({}, ahora).consulta;
  return { interpretado, consulta };
}

function imagenComercio(valor, comercioId, rol) {
  const clase = clasificarImagenComercio(valor, comercioId, rol);
  if (!clase) return null;
  if (clase.tipo === "vacia") return "";
  if (clase.tipo === "externa") return urlPartners(typeof valor === "string" ? valor : "");
  if (!comercioId) return null;
  return clase.url;
}

function destinoComercio(valor) {
  const url = urlPartners(valor || "");
  if (url === null) return null;
  if (url && esReferenciaAlmacenPublicidad(url)) return null;
  return url;
}

function comercioCampos(entrada, comercioId = "") {
  const nombre = plano(entrada.nombre, 120);
  const rubro = plano(entrada.rubro, 80);
  const sitio = destinoComercio(entrada.sitio || "");
  const logo = imagenComercio(entrada.logo || "", comercioId, "logo");
  const banner = imagenComercio(entrada.banner || "", comercioId, "banner");
  const enlace = destinoComercio(entrada.enlace || "");
  const plan = entrada.plan;
  const inicio = typeof entrada.inicio === "string" ? entrada.inicio : "";
  const fin = typeof entrada.fin === "string" ? entrada.fin : "";
  if (logo === null || banner === null) {
    return fallo("Revisá el logo y el banner. Podés subir una imagen o pegar una URL https. No uses un enlace temporal.");
  }
  if (nombre === null || nombre.length < 2 || rubro === null || sitio === null || enlace === null) {
    return fallo(MENSAJE_CONSULTA);
  }
  if (!PLANES_COMERCIO.includes(plan) || !RE_DIA.test(inicio) || (fin !== "" && !RE_DIA.test(fin)) || (fin && fin < inicio)) {
    return fallo(MENSAJE_CONSULTA);
  }
  return { ok: true, nombre, rubro, sitio, logo, banner, enlace, plan, inicio, fin };
}

export function validarAltaComercio(entrada) {
  return comercioCampos(entrada || {}, "");
}

export function validarEdicionComercio(entrada) {
  if (!UUID.test(String(entrada?.id || ""))) return fallo(MENSAJE_CONSULTA);
  const campos = comercioCampos(entrada, entrada.id);
  if (!campos.ok) return campos;
  return { ...campos, id: entrada.id };
}

export function validarEstadoComercio(entrada) {
  if (!UUID.test(String(entrada?.id || "")) || !ACCIONES_COMERCIO.includes(entrada?.accion)) return fallo(MENSAJE_CONSULTA);
  return { ok: true, id: entrada.id, accion: entrada.accion };
}

function segmentosCampana(entrada) {
  if (entrada?.segmentos === undefined) return ["gratuito", "plus", "licencia"];
  if (Array.isArray(entrada.segmentos)) return entrada.segmentos;
  if (typeof entrada.segmentos === "string" && entrada.segmentos) return entrada.segmentos.split(",");
  return [];
}

export function validarCampana(entrada, edicion) {
  const tipo = entrada?.tipo || "comercial";
  const formato = entrada?.formato || "banner";
  const ubicacion = entrada?.ubicacion;
  const nombre = plano(entrada?.nombre, 120);
  const titulo = plano(entrada?.titulo || "", 80);
  const descripcion = plano(entrada?.descripcion || "", 400);
  const cta = plano(entrada?.cta || "", 40);
  const inicio = typeof entrada?.inicio === "string" ? entrada.inicio : "";
  const fin = typeof entrada?.fin === "string" ? entrada.fin : "";
  const prioridad = Number(entrada?.prioridad);
  const frecuencia = entrada?.frecuencia === undefined || entrada?.frecuencia === "" ? 0 : Number(entrada.frecuencia);
  const crudos = segmentosCampana(entrada).map((item) => String(item).trim()).filter(Boolean);
  const segmentos = leerSegmentos(crudos);
  const anunciarFuturos = entrada?.anunciar_futuros === "si" || entrada?.anunciarFuturos === true;
  const esUpsellPlus = entrada?.es_upsell_plus === "si" || entrada?.esUpsellPlus === true;
  const pieza = urlPartners(entrada?.pieza || "");
  const enlaceCrudo = typeof entrada?.enlace === "string" ? entrada.enlace.trim() : "";
  const enlace = enlaceCrudo.startsWith("/") ? destinoPromocion(enlaceCrudo, { interno: tipo === "interna" }) : urlPartners(enlaceCrudo);
  if (!TIPOS_CAMPANA.includes(tipo) || !FORMATOS_CAMPANA.includes(formato) || !UBICACIONES_CAMPANA.includes(ubicacion)) {
    return fallo(MENSAJE_CONSULTA);
  }
  if (ubicacion === UBICACION_BANNER && formato !== "banner") return fallo(MENSAJE_CONSULTA);
  if (nombre === null || nombre.length < 2 || titulo === null || descripcion === null || cta === null || pieza === null || enlace === null) {
    return fallo(MENSAJE_CONSULTA);
  }
  if (!segmentos.length || segmentos.length !== crudos.length) return fallo(MENSAJE_CONSULTA);
  if (textoPrometeSinAnuncios(titulo) || textoPrometeSinAnuncios(descripcion) || textoPrometeSinAnuncios(cta)) return fallo(MENSAJE_CONSULTA);
  if (!RE_DIA.test(inicio) || (fin !== "" && !RE_DIA.test(fin)) || (fin && fin < inicio)) return fallo(MENSAJE_CONSULTA);
  if (!Number.isInteger(prioridad) || prioridad < 0 || prioridad > 100) return fallo(MENSAJE_CONSULTA);
  if (!Number.isInteger(frecuencia) || frecuencia < 0 || frecuencia > 366) return fallo(MENSAJE_CONSULTA);
  if (edicion && !UUID.test(String(entrada?.id || ""))) return fallo(MENSAJE_CONSULTA);
  let comercio = "";
  let destino = enlace;
  if (tipo === "interna") {
    if (String(entrada?.comercio || "").trim() !== "" || titulo.length < 2 || cta.length < 2) return fallo(MENSAJE_CONSULTA);
    if (esUpsellPlus) {
      if (segmentos.includes("plus") || (destino !== "" && destino !== DESTINO_PLUS)) return fallo(MENSAJE_CONSULTA);
      destino = DESTINO_PLUS;
    }
  } else if (esUpsellPlus || !UUID.test(String(entrada?.comercio || ""))) {
    return fallo(MENSAJE_CONSULTA);
  } else {
    comercio = entrada.comercio;
  }
  return {
    ok: true,
    id: entrada?.id,
    comercio,
    nombre,
    pieza,
    enlace: destino,
    ubicacion,
    inicio,
    fin,
    prioridad,
    tipo,
    formato,
    segmentos,
    titulo,
    descripcion,
    cta,
    frecuencia,
    anunciarFuturos,
    esUpsellPlus,
  };
}

export function combinacionPiezaPermitida(ubicacion, formato) {
  return Boolean(COMBINACIONES_PIEZA[ubicacion]?.includes(formato));
}

function enlacePieza(valor, tipo) {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (!limpio) return "";
  if (limpio.startsWith("/")) {
    if (tipo !== "interna" || limpio.startsWith("//") || !/^\/[A-Za-z0-9/_-]{1,120}$/.test(limpio)) return null;
    if (limpio.includes("..") || limpio === "/admin" || limpio.startsWith("/admin/") || limpio === "/api" || limpio.startsWith("/api/")) return null;
    return limpio;
  }
  return urlPartners(limpio, true);
}

function normalizarPieza(entrada, tipo) {
  const id = entrada?.id == null || entrada.id === "" ? "" : String(entrada.id);
  const posicion = Number(entrada?.posicion);
  const imagen = urlPartners(entrada?.imagen_url ?? entrada?.imagen ?? "", true);
  const alt = plano(entrada?.texto_alt ?? entrada?.textoAlt ?? "", ALT_PIEZA_MAXIMO);
  if ((id && !UUID.test(id)) || !Number.isInteger(posicion) || posicion < 1 || posicion > MAXIMO_PIEZAS) return null;
  if (!imagen || !alt || textoPrometeSinAnuncios(alt) || !combinacionPiezaPermitida(entrada?.ubicacion, entrada?.formato)) return null;
  if (typeof entrada?.activa !== "boolean") return null;
  const enlace = enlacePieza(entrada?.enlace ?? "", tipo);
  if (enlace === null) return null;
  return {
    id,
    posicion,
    imagen,
    textoAlt: alt,
    ubicacion: entrada.ubicacion,
    formato: entrada.formato,
    enlace,
    activa: entrada.activa,
  };
}

/**
 * El conjunto completo de piezas de una campaña. Una lista vacía es un retiro
 * explícito: no vuelve a publicar el banner heredado cuando el selector lea
 * piezas_preparadas. No cambia el estado de la campaña.
 */
export function validarGuardadoPiezas(entrada) {
  const campana = String(entrada?.campana || entrada?.campanaId || "");
  const version = Number(entrada?.version);
  const tipo = entrada?.tipo === undefined || entrada?.tipo === "" ? "" : entrada.tipo;
  if (!UUID.test(campana) || !Number.isInteger(version) || version < 0 || version > 100000) return fallo(MENSAJE_CONSULTA);
  if (tipo !== "" && !TIPOS_CAMPANA.includes(tipo)) return fallo(MENSAJE_CONSULTA);
  if (!Array.isArray(entrada?.piezas) || entrada.piezas.length > MAXIMO_PIEZAS) return fallo(MENSAJE_CONSULTA);
  const piezas = [];
  const posiciones = new Set();
  const ids = new Set();
  for (const item of entrada.piezas) {
    const pieza = normalizarPieza(item, tipo);
    if (!pieza || posiciones.has(pieza.posicion)) return fallo(MENSAJE_CONSULTA);
    if (pieza.id) {
      if (ids.has(pieza.id)) return fallo(MENSAJE_CONSULTA);
      ids.add(pieza.id);
    }
    posiciones.add(pieza.posicion);
    piezas.push(pieza);
  }
  return { ok: true, campana, version, tipo, piezas };
}

export function argumentosListarPiezas(adminId, campanaId) {
  return { p_admin: adminId, p_campana: campanaId };
}

export function textoGuardadoPiezas(guardado) {
  return JSON.stringify(guardado.piezas.map((pieza) => ({
    id: pieza.id || null,
    posicion: pieza.posicion,
    imagen_url: pieza.imagen,
    texto_alt: pieza.textoAlt,
    ubicacion: pieza.ubicacion,
    formato: pieza.formato,
    enlace: pieza.enlace,
    activa: pieza.activa,
  })));
}

export function cabeJsonPiezas(guardado) {
  return textoGuardadoPiezas(guardado).length <= LIMITE_JSON_PIEZAS;
}

export function argumentosGuardarPiezas(adminId, guardado) {
  return {
    p_admin: adminId,
    p_campana: guardado.campana,
    p_piezas: textoGuardadoPiezas(guardado),
    p_version: guardado.version,
  };
}

export function presentarPiezas(data) {
  if (!data || data.ok !== true || prohibido(data)) return { ok: false };
  if (!UUID.test(String(data.campana_id || "")) || !ESTADOS_CAMPANA.includes(data.estado)) return { ok: false };
  if (typeof data.piezas_preparadas !== "boolean" || !entero(data.version) || data.version > 100000) return { ok: false };
  const origen = data.piezas_preparadas ? "piezas" : "heredada";
  if (data.origen !== origen || !Array.isArray(data.piezas) || data.piezas.length > MAXIMO_PIEZAS) return { ok: false };
  const posiciones = new Set();
  for (const pieza of data.piezas) {
    if (!pieza || !UUID.test(String(pieza.id || "")) || !entero(pieza.posicion) || pieza.posicion < 1 || pieza.posicion > MAXIMO_PIEZAS) return { ok: false };
    if (posiciones.has(pieza.posicion) || !combinacionPiezaPermitida(pieza.ubicacion, pieza.formato)) return { ok: false };
    if (typeof pieza.imagen_url !== "string" || !pieza.imagen_url.startsWith("https://")) return { ok: false };
    if (typeof pieza.texto_alt !== "string" || !pieza.texto_alt.trim() || typeof pieza.enlace !== "string") return { ok: false };
    if (typeof pieza.activa !== "boolean" || textoPrometeSinAnuncios(pieza.texto_alt)) return { ok: false };
    posiciones.add(pieza.posicion);
  }
  return { ok: true, ficha: data };
}

export function validarGestionSolicitud(entrada) {
  const nota = plano(entrada?.nota ?? "", 2000);
  const estado = entrada?.estado;
  if (!UUID.test(String(entrada?.id || "")) || nota === null || !ESTADOS_SOLICITUD.slice(1).includes(estado)) return fallo(MENSAJE_CONSULTA);
  return { ok: true, id: entrada.id, estado, nota };
}

export function argumentosResumenPartners(consulta) {
  return { p_desde: consulta.desde, p_hasta: consulta.hasta };
}

export function argumentosListarComercios(adminId, consulta) {
  return { p_admin: adminId, p_busqueda: consulta.busqueda, p_estado: consulta.estado, p_limite: LIMITE_PARTNERS, p_offset: consulta.offset };
}

export function argumentosDetalle(adminId, id) {
  return { p_admin: adminId, p_id: id };
}

export function argumentosAltaComercio(adminId, comercio) {
  return {
    p_admin: adminId,
    p_nombre: comercio.nombre,
    p_rubro: comercio.rubro,
    p_sitio: comercio.sitio,
    p_plan: comercio.plan,
    p_inicio: comercio.inicio,
    p_fin: comercio.fin,
    p_logo: comercio.logo,
    p_banner: comercio.banner,
    p_enlace: comercio.enlace,
  };
}

export function argumentosEditarComercio(adminId, comercio) {
  return { ...argumentosAltaComercio(adminId, comercio), p_id: comercio.id };
}

export function argumentosEstadoComercio(adminId, cambio) {
  return { p_admin: adminId, p_id: cambio.id, p_accion: cambio.accion };
}

export function argumentosListarSolicitudes(adminId, consulta) {
  return argumentosListarComercios(adminId, consulta);
}

export function argumentosGestionSolicitud(adminId, gestion) {
  return { p_admin: adminId, p_id: gestion.id, p_estado: gestion.estado, p_nota: gestion.nota };
}

export function argumentosListarCampanas(adminId, consulta) {
  return { p_admin: adminId, p_estado: consulta.estado, p_limite: LIMITE_PARTNERS, p_offset: consulta.offset };
}

export function argumentosAltaCampana(adminId, campana) {
  const segmentos = Array.isArray(campana.segmentos) && campana.segmentos.length ? campana.segmentos : ["gratuito", "plus", "licencia"];
  return {
    p_admin: adminId,
    p_anunciar: campana.anunciarFuturos ? "si" : "no",
    p_comercio: campana.comercio || "",
    p_cta: campana.cta || "",
    p_descripcion: campana.descripcion || "",
    p_enlace: campana.enlace || "",
    p_fin: campana.fin || "",
    p_formato: campana.formato || "banner",
    p_frecuencia: Number.isInteger(campana.frecuencia) ? campana.frecuencia : 0,
    p_inicio: campana.inicio,
    p_nombre: campana.nombre,
    p_pieza: campana.pieza || "",
    p_prioridad: campana.prioridad,
    p_segmentos: segmentos.join(","),
    p_tipo: campana.tipo || "comercial",
    p_titulo: campana.titulo || "",
    p_ubicacion: campana.ubicacion,
    p_upsell: campana.esUpsellPlus ? "si" : "no",
  };
}

export function argumentosEditarCampana(adminId, campana) {
  return { ...argumentosAltaCampana(adminId, campana), p_id: campana.id };
}

export function argumentosEstadoCampana(adminId, cambio) {
  return { p_admin: adminId, p_id: cambio.id, p_estado: cambio.estado };
}

function clavesExactas(dato, claves) {
  if (!dato || typeof dato !== "object" || Array.isArray(dato)) return false;
  const presentes = Object.keys(dato);
  return presentes.length === claves.length && claves.every((clave) => Object.hasOwn(dato, clave));
}

function porUbicacionValida(lista) {
  if (!Array.isArray(lista) || lista.length < 1 || lista.length > UBICACIONES_PIEZA.length) return false;
  const vistas = new Set();
  for (const item of lista) {
    if (!item || !UBICACIONES_PIEZA.includes(item.ubicacion) || vistas.has(item.ubicacion)) return false;
    if (!entero(item.impresiones) || !entero(item.clics)) return false;
    vistas.add(item.ubicacion);
  }
  return vistas.has(UBICACION_BANNER);
}

function entero(valor) {
  return typeof valor === "number" && Number.isInteger(valor) && valor >= 0 && valor <= Number.MAX_SAFE_INTEGER;
}

function mismoInstante(valor, esperado) {
  const leido = Date.parse(valor);
  const pedido = Date.parse(esperado);
  return Number.isFinite(leido) && leido === pedido;
}

function prohibido(valor) {
  if (!valor || typeof valor !== "object") return false;
  if (Array.isArray(valor)) return valor.some((item) => prohibido(item));
  return Object.keys(valor).some((clave) => ["endpoint", "usuario_id", "ip", "nota_interna", "mensaje", "correo"].includes(clave) || prohibido(valor[clave]));
}

export function presentarResumenPartners(data, consulta) {
  if (!data || data.ok !== true || data.publicidad_en_flora !== false || prohibido(data) || !clavesExactas(data, CLAVES_RESUMEN)) return { ok: false };
  if (!mismoInstante(data.desde, consulta.desde) || !mismoInstante(data.hasta, consulta.hasta)) return { ok: false };
  const numeros = CLAVES_RESUMEN.filter((clave) => !["desde", "hasta", "medido_en", "ok", "por_ubicacion", "publicidad_en_flora", "serie"].includes(clave));
  if (numeros.some((clave) => !entero(data[clave]))) return { ok: false };
  if (data.aprobados + data.pendientes + data.rechazados !== data.comercios || data.activos > data.aprobados) return { ok: false };
  if (data.solicitudes_recibidas > data.solicitudes) return { ok: false };
  if (!Array.isArray(data.serie) || data.serie.length !== consulta.dias.length) return { ok: false };
  for (let i = 0; i < data.serie.length; i += 1) {
    const punto = data.serie[i];
    if (!punto || punto.dia !== consulta.dias[i] || !entero(punto.impresiones) || !entero(punto.clics)) return { ok: false };
  }
  const impresiones = data.serie.reduce((total, punto) => total + punto.impresiones, 0);
  const clics = data.serie.reduce((total, punto) => total + punto.clics, 0);
  if (impresiones !== data.impresiones || clics !== data.clics) return { ok: false };
  if (!porUbicacionValida(data.por_ubicacion)) return { ok: false };
  return { ok: true, resumen: data };
}

function listaValida(data, consulta, filaValida) {
  if (!data || data.ok !== true || !entero(data.total) || data.limite !== LIMITE_PARTNERS || data.offset !== consulta.offset) return { ok: false };
  if (!Array.isArray(data.filas) || data.filas.some((fila) => !filaValida(fila))) return { ok: false };
  if (consulta.offset >= data.total && data.filas.length !== 0) return { ok: false };
  if (consulta.offset < data.total && data.filas.length !== Math.min(LIMITE_PARTNERS, data.total - consulta.offset)) return { ok: false };
  return { ok: true, lista: data };
}

function diaONulo(valor, obligatorio) {
  if (valor === null) return !obligatorio;
  return typeof valor === "string" && RE_DIA.test(valor.slice(0, 10));
}

export function presentarComercios(data, consulta) {
  return listaValida(data, consulta, (fila) => {
    return UUID.test(String(fila?.id || "")) && typeof fila.nombre === "string" && PLANES_COMERCIO.includes(fila.plan)
      && ["pendiente", "aprobado", "rechazado"].includes(fila.estado_revision)
      && typeof fila.activo === "boolean" && typeof fila.aprobado === "boolean"
      && diaONulo(fila.fecha_inicio, true) && diaONulo(fila.fecha_fin, false)
      && !prohibido(fila);
  });
}

export function presentarSolicitudes(data, consulta) {
  return listaValida(data, consulta, (fila) => UUID.test(String(fila?.id || "")) && typeof fila.correo === "string" && fila.correo.includes("@") && ESTADOS_SOLICITUD.slice(1).includes(fila.estado));
}

export function presentarCampanas(data, consulta) {
  return listaValida(data, consulta, (fila) => {
    return UUID.test(String(fila?.id || "")) && ESTADOS_CAMPANA.includes(fila.estado) && UBICACIONES_CAMPANA.includes(fila.ubicacion)
      && (fila.formato === undefined || FORMATOS_CAMPANA.includes(fila.formato))
      && (fila.tipo === undefined || TIPOS_CAMPANA.includes(fila.tipo))
      && entero(fila.impresiones) && entero(fila.clics) && !("correo" in fila);
  });
}

export function presentarAlta(data) {
  if (!data || data.ok !== true || !UUID.test(String(data.id || ""))) return { ok: false };
  if (Object.hasOwn(data, "estado") && data.estado !== "borrador") return { ok: false };
  return { ok: true, id: data.id, estado: data.estado || "" };
}
