import { enlaceExternoSeguro } from "@/lib/publicidad";
import { clasificarImagenPublicidad } from "@/lib/publicidad/reglas";
import {
  DESTINO_PLUS,
  FRECUENCIA_INTERSTICIAL_DIAS,
  destinoPromocion,
  diasEsperaModal,
  leerSegmentos,
  modalEnVentana,
  superficieIntersticialPermitida,
  superficiePermitePublicidad,
  textoPrometeSinAnuncios,
} from "@/lib/promociones";

/**
 * Rotación por franjas de 30 minutos.
 *
 * Primero se elige un comercio (o una campaña interna) y después una sola pieza
 * de ese elegido. La cantidad de imágenes no suma turnos.
 *
 * La pieza usa la cantidad de veces que ese comercio ya fue elegido
 * (`floor(franja / comercios)`), no la franja contra el total de imágenes.
 * Si las dos cuentas usaran el mismo módulo, un comercio con 2 imágenes y
 * otro comercio en la misma franja par no mostrarían nunca la segunda imagen.
 *
 * La prioridad elige la campaña dentro del comercio y ordena empates. No
 * multiplica las apariciones entre comercios: eso ya era así en el listado.
 * Un empate de prioridad queda por id, siempre en el mismo sentido.
 * La misma franja vuelve a elegir lo mismo: recargar no baraja.
 */

export const FRANJA_PUBLICIDAD_MS = 30 * 60 * 1000;

export const ESPACIOS_PUBLICIDAD = Object.freeze([
  Object.freeze({ ubicacion: "listado_cultivos", formato: "banner" }),
  Object.freeze({ ubicacion: "inicio", formato: "banner" }),
  Object.freeze({ ubicacion: "inicio", formato: "modal" }),
  Object.freeze({ ubicacion: "menu_mas", formato: "banner" }),
  Object.freeze({ ubicacion: "intersticial", formato: "intersticial" }),
]);

const PLANES_CON_PUBLICIDAD = new Set(["visibilidad", "inteligente"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const CLAVES_ANUNCIO = Object.freeze([
  "id",
  "campanaId",
  "piezaId",
  "nombre",
  "tipo",
  "formato",
  "bannerUrl",
  "enlace",
  "titulo",
  "descripcion",
  "cta",
  "anunciarFuturos",
  "esUpsellPlus",
  "renovable",
  "textoAlt",
]);

export function espacioPublicitario(ubicacion, formato) {
  return ESPACIOS_PUBLICIDAD.find((item) => item.ubicacion === ubicacion && item.formato === formato) || null;
}

export function franjaPublicidad(semilla = Date.now()) {
  const momento = typeof semilla === "number" && Number.isFinite(semilla) && semilla > 0 ? semilla : Date.now();
  return Math.floor(momento / FRANJA_PUBLICIDAD_MS);
}

export function indiceRotacion(franja, unidades, piezas) {
  const grupos = Number.isInteger(unidades) && unidades > 0 ? unidades : 0;
  const imagenes = Number.isInteger(piezas) && piezas > 0 ? piezas : 0;
  const turno = Number.isInteger(franja) && franja > 0 ? franja : 0;
  if (!grupos || !imagenes) return { unidad: 0, pieza: 0 };
  return {
    unidad: turno % grupos,
    pieza: Math.floor(turno / grupos) % imagenes,
  };
}

export function audienciaDesdeHechos({ plusActivo = null, licenciaVigente = null } = {}) {
  const plusConocido = plusActivo === true || plusActivo === false;
  const licenciaConocida = licenciaVigente === true || licenciaVigente === false;
  const segmentos = [];
  if (plusActivo === true) segmentos.push("plus");
  else if (plusActivo === false && licenciaVigente === false) segmentos.push("gratuito");
  if (licenciaVigente === true) segmentos.push("licencia");
  return {
    plusActivo: plusConocido ? plusActivo : null,
    licenciaVigente: licenciaConocida ? licenciaVigente : null,
    segmentos,
    confiable: plusConocido && licenciaConocida,
  };
}

export function audienciaIndeterminada() {
  return audienciaDesdeHechos({ plusActivo: null, licenciaVigente: null });
}

function uuid(valor) {
  const texto = String(valor || "").toLowerCase();
  return UUID.test(texto) ? texto : "";
}

function dia(valor) {
  const texto = typeof valor === "string" ? valor.slice(0, 10) : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? texto : "";
}

function entero(valor) {
  const numero = Number(valor);
  return Number.isInteger(numero) ? numero : 0;
}

function limpiarTexto(valor, maximo) {
  const texto = typeof valor === "string" ? valor.trim() : "";
  return texto.length <= maximo ? texto : "";
}

export function normalizarCampana(fila) {
  if (!fila || typeof fila !== "object") return null;
  const id = uuid(fila.id);
  const tipo = fila.tipo;
  if (!id || !["interna", "comercial", "beneficio"].includes(tipo)) return null;
  const comercioId = uuid(fila.comercioId || fila.comercio_id);
  if (tipo === "interna" && comercioId) return null;
  const piezas = [];
  for (const item of Array.isArray(fila.piezas) ? fila.piezas : []) {
    const piezaId = uuid(item?.id);
    if (!piezaId || item?.activa === false) continue;
    if (!espacioPublicitario(item?.ubicacion, item?.formato)) continue;
    piezas.push({
      id: piezaId,
      posicion: entero(item.posicion),
      imagenUrl: limpiarTexto(item.imagenUrl || item.imagen_url, 500),
      textoAlt: limpiarTexto(item.textoAlt || item.texto_alt, 160),
      ubicacion: item.ubicacion,
      formato: item.formato,
      enlace: limpiarTexto(item.enlace, 500),
      activa: true,
    });
  }
  return {
    id,
    comercioId,
    nombre: limpiarTexto(fila.anunciante || fila.nombre, 120),
    tipo,
    formato: limpiarTexto(fila.formato, 20),
    ubicacion: limpiarTexto(fila.ubicacion, 40),
    piezaUrl: limpiarTexto(fila.piezaUrl || fila.pieza_url, 500),
    enlace: limpiarTexto(fila.enlace, 500),
    inicio: dia(fila.inicio),
    fin: dia(fila.fin),
    estado: limpiarTexto(fila.estado, 20),
    prioridad: entero(fila.prioridad),
    segmentos: leerSegmentos(fila.segmentos),
    titulo: limpiarTexto(fila.titulo, 80),
    descripcion: limpiarTexto(fila.descripcion, 400),
    cta: limpiarTexto(fila.cta, 40),
    frecuenciaDias: entero(fila.frecuenciaDias ?? fila.frecuencia_dias),
    anunciarFuturos: fila.anunciarFuturos === true || fila.anunciar_futuros === true,
    esUpsellPlus: fila.esUpsellPlus === true || fila.es_upsell_plus === true,
    piezasPreparadas: fila.piezasPreparadas === true || fila.piezas_preparadas === true,
    comercioHabilitado: (fila.comercioHabilitado === true || fila.comercioHabilitado === false)
      ? fila.comercioHabilitado === true
      : tipo !== "interna" && Boolean(comercioId),
    plan: limpiarTexto(fila.plan, 20),
    comercio: fila.comercio && typeof fila.comercio === "object" ? fila.comercio : null,
    piezas,
  };
}

export function normalizarCandidatos(lectura) {
  const filas = Array.isArray(lectura?.campanas) ? lectura.campanas : [];
  return filas.map((fila) => normalizarCampana(fila)).filter(Boolean);
}

function comercioVigente(comercio, hoy) {
  if (!comercio?.aprobado || !comercio?.activo) return false;
  if (comercio.estado_revision && comercio.estado_revision !== "aprobado") return false;
  if (!PLANES_CON_PUBLICIDAD.has(comercio.plan)) return false;
  if (!comercio.fecha_inicio || comercio.fecha_inicio > hoy) return false;
  if (comercio.fecha_fin && comercio.fecha_fin < hoy) return false;
  return true;
}

function campanaOperativa(campana, hoy) {
  if (!campana || campana.estado !== "activa") return false;
  if (!campana.inicio || campana.inicio > hoy || (campana.fin && campana.fin < hoy)) return false;
  if (textoPrometeSinAnuncios(campana.titulo) || textoPrometeSinAnuncios(campana.descripcion) || textoPrometeSinAnuncios(campana.cta)) {
    return false;
  }
  if (campana.tipo === "interna") return !campana.comercioId;
  if (campana.tipo !== "comercial" && campana.tipo !== "beneficio") return false;
  if (campana.plan && !PLANES_CON_PUBLICIDAD.has(campana.plan)) return false;
  if (campana.comercio) return comercioVigente(campana.comercio, hoy);
  return campana.comercioHabilitado === true;
}

function segmentoCoincide(campana, audiencia) {
  if (campana.esUpsellPlus && audiencia.plusActivo !== false) return false;
  const segmentos = leerSegmentos(campana.segmentos);
  if (!segmentos.length) return false;
  if (audiencia.plusActivo === null && audiencia.licenciaVigente === null) {
    return !campana.esUpsellPlus && segmentos.includes("gratuito") && segmentos.includes("plus") && segmentos.includes("licencia");
  }
  if (audiencia.plusActivo === false && audiencia.licenciaVigente === null) {
    return segmentos.includes("gratuito") && segmentos.includes("licencia");
  }
  if (audiencia.plusActivo === null && audiencia.licenciaVigente === false) {
    return !campana.esUpsellPlus && segmentos.includes("gratuito") && segmentos.includes("plus");
  }
  if (audiencia.plusActivo === null && audiencia.licenciaVigente === true) {
    return !campana.esUpsellPlus && segmentos.includes("plus") && segmentos.includes("licencia");
  }
  const propios = leerSegmentos(audiencia.segmentos);
  return propios.some((item) => segmentos.includes(item));
}

function formatoPermitido(formato, audiencia, superficie) {
  if (!superficiePermitePublicidad(superficie)) return false;
  if (formato === "banner") return true;
  if (formato === "modal") return audiencia.plusActivo !== null && audiencia.licenciaVigente !== null;
  if (formato === "intersticial") {
    return audiencia.plusActivo === false
      && audiencia.licenciaVigente === false
      && audiencia.segmentos.includes("gratuito")
      && superficieIntersticialPermitida(superficie);
  }
  return false;
}

function frecuenciaPermite(campana, formato, audiencia, marcas, ahora) {
  if (formato === "banner") return true;
  if (formato === "modal") {
    const dias = diasEsperaModal({ formato: "modal", frecuencia_dias: campana.frecuenciaDias }, audiencia.segmentos);
    const marca = marcas?.modal?.get?.(campana.id) || null;
    return modalEnVentana({ marca, dias, ahora });
  }
  if (formato === "intersticial") {
    if (marcas?.intersticialDisponible === false) return false;
    const cuenta = marcas?.intersticialCuenta || null;
    if (!modalEnVentana({ marca: cuenta ? { impresion_en: cuenta } : null, dias: FRECUENCIA_INTERSTICIAL_DIAS, ahora })) return false;
    const dias = entero(campana.frecuenciaDias);
    if (dias > FRECUENCIA_INTERSTICIAL_DIAS) {
      const marca = marcas?.intersticial?.get?.(campana.id) || null;
      return modalEnVentana({ marca, dias, ahora });
    }
    return true;
  }
  return false;
}

function imagenDe(url, campanaId) {
  const clase = clasificarImagenPublicidad(url, campanaId);
  if (!clase) return null;
  if (clase.tipo === "externa") return { tipo: "externa", url: clase.url };
  if (clase.tipo === "gestionada") return { tipo: "gestionada", ruta: clase.ruta };
  return null;
}

function enlaceDe(campana, crudo) {
  const base = crudo || campana.enlace || (campana.esUpsellPlus ? DESTINO_PLUS : "");
  return destinoPromocion(base, { interno: campana.tipo === "interna" }) || "";
}

function creatividad(campana, pieza, imagen, espacio) {
  const enlace = enlaceDe(campana, pieza?.enlace);
  if (campana.esUpsellPlus && enlace !== DESTINO_PLUS) return null;
  if (espacio.formato === "modal" && !enlace) return null;
  if (textoPrometeSinAnuncios(pieza?.textoAlt)) return null;
  return {
    id: pieza?.id || "",
    posicion: pieza?.posicion || 1,
    imagen,
    enlace,
    textoAlt: pieza?.textoAlt || "",
    titulo: campana.titulo,
    descripcion: campana.descripcion,
    cta: campana.cta,
  };
}

function creatividadesDe(campana, espacio) {
  if (campana.piezasPreparadas) {
    return campana.piezas
      .filter((pieza) => pieza.ubicacion === espacio.ubicacion && pieza.formato === espacio.formato)
      .map((pieza) => creatividad(campana, pieza, imagenDe(pieza.imagenUrl, campana.id), espacio))
      .filter((pieza) => pieza?.imagen)
      .sort((a, b) => a.posicion - b.posicion || String(a.id).localeCompare(String(b.id)));
  }
  if (campana.ubicacion !== espacio.ubicacion || campana.formato !== espacio.formato) return [];
  const imagen = imagenDe(campana.piezaUrl, campana.id);
  if (imagen) {
    const pieza = creatividad(campana, null, imagen, espacio);
    return pieza ? [pieza] : [];
  }
  if (campana.tipo !== "interna" || (!campana.titulo && !campana.esUpsellPlus)) return [];
  const textual = creatividad(campana, null, null, espacio);
  return textual ? [textual] : [];
}

function preferirCampana(nueva, actual) {
  if (nueva.prioridad !== actual.prioridad) return nueva.prioridad > actual.prioridad;
  return String(nueva.id) < String(actual.id);
}

function bloqueaHeredada(campana, comercioId, espacio, hoy) {
  if (!campanaOperativa(campana, hoy) || campana.piezasPreparadas || campana.comercioId !== comercioId) return false;
  return campana.ubicacion === espacio.ubicacion && campana.formato === espacio.formato;
}

function agregarBloqueo(lista, vistos, comercioId, ubicacion, formato) {
  const id = uuid(comercioId);
  if (!id || !espacioPublicitario(ubicacion, formato)) return;
  const clave = `${id}:${ubicacion}:${formato}`;
  if (vistos.has(clave)) return;
  vistos.add(clave);
  lista.push({ comercioId: id, ubicacion, formato });
}

export function bloqueosPublicitarios(campanas, explicitos = []) {
  const lista = [];
  const vistos = new Set();
  for (const item of Array.isArray(explicitos) ? explicitos : []) {
    agregarBloqueo(lista, vistos, item?.comercioId || item?.comercio_id, item?.ubicacion, item?.formato);
  }
  for (const campana of campanas) {
    if (!campana?.piezasPreparadas || !campana.comercioId) continue;
    if (!["activa", "pausada", "finalizada"].includes(campana.estado)) continue;
    for (const pieza of campana.piezas) agregarBloqueo(lista, vistos, campana.comercioId, pieza.ubicacion, pieza.formato);
  }
  return lista;
}

function bannerComercio(comercio, hoy) {
  if (!uuid(comercio?.id) || !comercioVigente(comercio, hoy)) return null;
  const url = enlaceExternoSeguro(typeof comercio.banner_url === "string" ? comercio.banner_url.trim() : "");
  if (!url) return null;
  const enlace = enlaceExternoSeguro(comercio.banner_enlace || comercio.sitio_web) || "";
  return {
    clave: `comercio:${uuid(comercio.id)}`,
    prioridad: 0,
    campanaId: "",
    piezaSuelta: true,
    nombre: limpiarTexto(comercio.nombre, 120),
    tipo: "",
    titulo: "",
    descripcion: "",
    cta: "",
    anunciarFuturos: false,
    esUpsellPlus: false,
    piezas: [{ id: "", posicion: 1, imagen: { tipo: "externa", url }, enlace, textoAlt: "", titulo: "", descripcion: "", cta: "" }],
  };
}

function unidadDe(campana, piezas) {
  return {
    clave: campana.tipo === "interna" ? `interna:${campana.id}` : `comercio:${campana.comercioId}`,
    prioridad: campana.prioridad,
    campanaId: campana.id,
    piezaSuelta: false,
    nombre: campana.nombre,
    tipo: campana.tipo,
    titulo: campana.titulo,
    descripcion: campana.descripcion,
    cta: campana.cta,
    anunciarFuturos: campana.anunciarFuturos,
    esUpsellPlus: campana.esUpsellPlus,
    piezas,
  };
}

function compararUnidades(a, b) {
  if (a.prioridad !== b.prioridad) return b.prioridad - a.prioridad;
  return String(a.clave).localeCompare(String(b.clave));
}

function armarUnidades({ campanas, comercios, bloqueos, espacio, audiencia, hoy, ahora, marcas }) {
  const grupos = new Map();
  for (const campana of campanas) {
    if (!campanaOperativa(campana, hoy) || !segmentoCoincide(campana, audiencia)) continue;
    if (!frecuenciaPermite(campana, espacio.formato, audiencia, marcas, ahora)) continue;
    const piezas = creatividadesDe(campana, espacio);
    if (!piezas.length) continue;
    const clave = campana.tipo === "interna" ? `interna:${campana.id}` : `comercio:${campana.comercioId}`;
    const actual = grupos.get(clave);
    if (actual && !preferirCampana(campana, { prioridad: actual.prioridad, id: actual.campanaId })) continue;
    grupos.set(clave, unidadDe(campana, piezas));
  }
  if (espacio.ubicacion === "listado_cultivos" && espacio.formato === "banner") {
    for (const comercio of comercios) {
      const comercioId = uuid(comercio?.id);
      const clave = `comercio:${comercioId}`;
      if (!comercioId || grupos.has(clave)) continue;
      if (bloqueos.some((item) => item.comercioId === comercioId && item.ubicacion === espacio.ubicacion && item.formato === espacio.formato)) continue;
      if (campanas.some((campana) => bloqueaHeredada(campana, comercioId, espacio, hoy))) continue;
      const banner = bannerComercio(comercio, hoy);
      if (banner) grupos.set(clave, banner);
    }
  }
  const unidades = [...grupos.values()].sort(compararUnidades);
  if (espacio.formato === "banner" && unidades.some((unidad) => unidad.piezas.some((pieza) => pieza.imagen))) {
    return unidades.filter((unidad) => unidad.piezas.some((pieza) => pieza.imagen));
  }
  return unidades;
}

function presentar(unidad, pieza, bannerUrl, renovable) {
  return {
    id: unidad.campanaId || unidad.clave.replace("comercio:", ""),
    campanaId: unidad.campanaId || "",
    piezaId: pieza.id || "",
    nombre: unidad.nombre || "Publicidad",
    tipo: unidad.tipo || "",
    formato: pieza.formato || "",
    bannerUrl,
    enlace: pieza.enlace || "",
    titulo: pieza.titulo || unidad.titulo || "",
    descripcion: pieza.descripcion || unidad.descripcion || "",
    cta: pieza.cta || unidad.cta || "",
    anunciarFuturos: unidad.anunciarFuturos === true,
    esUpsellPlus: unidad.esUpsellPlus === true,
    renovable: renovable === true,
    textoAlt: pieza.textoAlt || "",
  };
}

async function materializar(unidad, pieza, formato, firmar) {
  const lista = { ...pieza, formato };
  if (pieza.imagen?.tipo === "externa") return presentar(unidad, lista, pieza.imagen.url, false);
  if (pieza.imagen?.tipo === "gestionada") {
    if (!unidad.campanaId || !pieza.imagen.ruta.startsWith(`${unidad.campanaId}/`)) return null;
    let firma = null;
    try {
      firma = await firmar(pieza.imagen.ruta);
    } catch {
      return null;
    }
    if (!firma?.ok || typeof firma.url !== "string" || !firma.url.startsWith("https://")) return null;
    return presentar(unidad, lista, firma.url, true);
  }
  if (pieza.imagen) return null;
  return presentar(unidad, lista, "", false);
}

export async function elegirAnuncio(pedido, firmar = async () => ({ ok: false })) {
  const espacio = espacioPublicitario(pedido?.espacio?.ubicacion, pedido?.espacio?.formato);
  if (!espacio) return null;
  const audiencia = pedido?.audiencia || audienciaIndeterminada();
  const hoy = dia(pedido?.hoy);
  if (!hoy || !formatoPermitido(espacio.formato, audiencia, pedido?.superficie || "")) return null;
  const campanas = (Array.isArray(pedido.campanas) ? pedido.campanas : [])
    .map((fila) => normalizarCampana(fila))
    .filter(Boolean);
  const unidades = armarUnidades({
    campanas,
    comercios: Array.isArray(pedido.comercios) ? pedido.comercios : [],
    bloqueos: bloqueosPublicitarios(campanas, pedido.bloqueos),
    espacio,
    audiencia,
    hoy,
    ahora: pedido.ahora instanceof Date ? pedido.ahora : new Date(),
    marcas: pedido.marcas || {},
  });
  if (!unidades.length) return null;
  const textuales = !unidades.some((unidad) => unidad.piezas.some((pieza) => pieza.imagen));
  const orden = espacio.formato === "modal" || textuales ? unidades.slice(0, 1) : unidades;
  const franja = franjaPublicidad(pedido.semilla);
  const inicio = indiceRotacion(franja, orden.length, 1).unidad;
  for (let salto = 0; salto < orden.length; salto += 1) {
    const unidad = orden[(inicio + salto) % orden.length];
    const pieza = unidad.piezas[indiceRotacion(franja, orden.length, unidad.piezas.length).pieza];
    if (!pieza) continue;
    const listo = await materializar(unidad, pieza, espacio.formato, firmar);
    if (listo) return listo;
  }
  return null;
}

export function piezaVisibleParaAudiencia(referencia, audiencia, superficie = "/inicio") {
  const campana = normalizarCampana({
    ...referencia,
    id: referencia?.campanaId || referencia?.campana_id,
    piezas_preparadas: true,
    estado: "activa",
    inicio: "1970-01-01",
    comercioHabilitado: referencia?.tipo !== "interna",
    piezas: [
      {
        id: referencia?.piezaId || referencia?.pieza_id,
        posicion: 1,
        imagen_url: referencia?.imagenUrl || referencia?.imagen_url,
        texto_alt: referencia?.textoAlt || referencia?.texto_alt,
        ubicacion: referencia?.ubicacion,
        formato: referencia?.formato,
        enlace: referencia?.enlace || "",
        activa: true,
      },
    ],
  });
  if (!campana) return null;
  const espacio = espacioPublicitario(campana.piezas[0]?.ubicacion, campana.piezas[0]?.formato);
  if (!espacio || !formatoPermitido(espacio.formato, audiencia, superficie)) return null;
  if (!segmentoCoincide(campana, audiencia)) return null;
  const imagen = imagenDe(campana.piezas[0].imagenUrl, campana.id);
  if (!imagen) return null;
  return imagen;
}
