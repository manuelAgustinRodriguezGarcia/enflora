import { DESTINO_PLUS, leerSegmentos } from "@/lib/promociones";

export const PASOS_CAMPANA = Object.freeze([
  { id: 1, titulo: "Configuración" },
  { id: 2, titulo: "Anuncios" },
  { id: 3, titulo: "Revisar y publicar" },
]);

export const UBICACIONES_ASISTENTE = Object.freeze([
  {
    id: "inicio",
    nombre: "Inicio",
    descripcion: "Banner horizontal en la pantalla de inicio.",
    formato: "banner",
  },
  {
    id: "listado_cultivos",
    nombre: "Cultivos",
    descripcion: "Banner horizontal en el listado de cultivos.",
    formato: "banner",
  },
  {
    id: "menu_mas",
    nombre: "Menú Más",
    descripcion: "Banner horizontal dentro del menú de navegación expandido.",
    formato: "banner",
  },
  {
    id: "intersticial",
    nombre: "Pantalla completa",
    descripcion: "Publicidad vertical durante la navegación.",
    formato: "intersticial",
  },
]);

export const SEGMENTOS_ASISTENTE = Object.freeze([
  { id: "gratuito", etiqueta: "Gratuito" },
  { id: "plus", etiqueta: "Plus" },
  { id: "licencia", etiqueta: "Pago único por cultivo" },
]);

const MESES = Object.freeze([
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
]);

function urlHttps(valor, obligatoria = false) {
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

export function hoyArgentina(ahora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}

export function nombreSugeridoCampana(nombreComercio, ahora = new Date()) {
  const dia = hoyArgentina(ahora);
  const mes = MESES[Number(dia.slice(5, 7)) - 1] || "";
  const anio = dia.slice(0, 4);
  const base = String(nombreComercio || "").trim();
  if (!base) return "";
  return `${base} — ${mes} ${anio}`.slice(0, 120);
}

export function destinoComercioCampana(comercio) {
  const enlace = urlHttps(comercio?.banner_enlace || comercio?.enlace || "");
  if (enlace) return enlace;
  return urlHttps(comercio?.sitio_web || comercio?.sitio || "") || "";
}

export function ubicacionFichaCampana({ tipo, formato, piezas, ubicacionActual }) {
  if (tipo === "interna" && formato === "modal") return "inicio";
  const lista = Array.isArray(piezas) ? piezas : [];
  if (lista.some((pieza) => pieza.ubicacion === "inicio")) return "inicio";
  if (lista.some((pieza) => pieza.ubicacion === "listado_cultivos")) return "listado_cultivos";
  if (ubicacionActual === "inicio" || ubicacionActual === "listado_cultivos") return ubicacionActual;
  return "listado_cultivos";
}

export function formatoFichaCampana({ tipo, formato, ubicacion }) {
  if (ubicacion === "listado_cultivos") return "banner";
  if (tipo === "interna" && formato === "modal") return "modal";
  return formato === "modal" ? "modal" : "banner";
}

export function enlaceCampanaDesdeAnuncios({ tipo, enlace, piezas, comercio, upsell }) {
  if (tipo === "interna" && upsell) return DESTINO_PLUS;
  const actual = typeof enlace === "string" ? enlace.trim() : "";
  if (actual) return actual;
  const lista = Array.isArray(piezas) ? piezas : [];
  for (const pieza of lista) {
    const destino = typeof pieza?.enlace === "string" ? pieza.enlace.trim() : "";
    if (destino) return destino;
  }
  return destinoComercioCampana(comercio);
}

export function motivosActivacionCampana(entrada = {}) {
  const motivos = [];
  const tipo = entrada.tipo || "comercial";
  const hoy = entrada.hoy || hoyArgentina();
  if (entrada.fin && entrada.fin < hoy) motivos.push("La fecha de finalización ya pasó.");
  if (tipo === "interna") {
    if (!entrada.titulo || String(entrada.titulo).trim().length < 2) motivos.push("Falta el título de la promoción interna.");
    if (!entrada.cta || String(entrada.cta).trim().length < 2) motivos.push("Falta el texto del botón.");
    const segmentos = leerSegmentos(entrada.segmentos || ["gratuito"]);
    if (entrada.esUpsellPlus && segmentos.includes("plus")) motivos.push("Una oferta de Plus no puede mostrarse a usuarios Plus.");
    if (entrada.esUpsellPlus && (entrada.enlace || DESTINO_PLUS) !== DESTINO_PLUS) {
      motivos.push("La oferta de Plus tiene que llevar a /pagos/plus.");
    }
    if (!entrada.esUpsellPlus && !entrada.enlace) motivos.push("Falta el destino de la promoción.");
    return motivos;
  }
  if (tipo !== "comercial" && tipo !== "beneficio") {
    motivos.push("El tipo de campaña no se puede activar.");
    return motivos;
  }
  if (!entrada.comercioId) motivos.push("Falta asociar un comercio.");
  if (entrada.aprobado !== true || entrada.revision !== "aprobado") motivos.push("El comercio todavía no está aprobado.");
  if (entrada.activo !== true) motivos.push("El comercio está inactivo.");
  if (entrada.plan === "presencia") motivos.push("El comercio necesita el plan Visibilidad o Inteligente.");
  else if (entrada.plan && entrada.plan !== "visibilidad" && entrada.plan !== "inteligente") {
    motivos.push("El comercio necesita el plan Visibilidad o Inteligente.");
  }
  if (entrada.inicioComercio && entrada.inicioComercio > hoy) motivos.push("La vigencia del comercio todavía no empezó.");
  if (entrada.finComercio && entrada.finComercio < hoy) motivos.push("La vigencia del comercio ya terminó.");
  if (!urlHttps(entrada.enlace, true)) motivos.push("Falta un destino https para el clic.");
  const preparadas = entrada.piezasPreparadas === true;
  const piezasActivas = Number(entrada.piezasActivas);
  if (preparadas) {
    if (!Number.isInteger(piezasActivas) || piezasActivas < 1) motivos.push("Hace falta al menos un anuncio activo con imagen.");
  } else if (!urlHttps(entrada.pieza, true)) {
    motivos.push("Hace falta al menos un anuncio con imagen.");
  }
  return motivos;
}

export function textoContadorAnuncios(cantidad) {
  return `${cantidad} de 3 anuncios`;
}

export function pasoCampanaValido(valor) {
  const paso = Number(valor);
  return paso === 1 || paso === 2 || paso === 3 ? paso : 1;
}
