import {
  contarRegistrosCierre,
  duracionDias,
  fechaHoyArgentina,
  registroEnPeriodo,
} from "@/lib/comparacion-cultivos";
import { diasEntre, esEtapa, etiquetaEtapa, fechaValida } from "@/lib/etapas";

export const VIGENCIAS_COMPARTIR = Object.freeze([
  { horas: 24, etiqueta: "24 horas" },
  { horas: 168, etiqueta: "7 días" },
  { horas: 720, etiqueta: "30 días" },
]);

export const VIGENCIA_PREDETERMINADA = 168;

export const CATEGORIAS_COMPARTIR = Object.freeze([
  { clave: "nombre", campo: "mostrar_nombre", etiqueta: "Nombre personalizado del cultivo" },
  { clave: "fotos", campo: "mostrar_fotos", etiqueta: "Fotografías seleccionadas" },
  { clave: "dias", campo: "mostrar_dias", etiqueta: "Días de seguimiento" },
  { clave: "etapa", campo: "mostrar_etapa", etiqueta: "Etapa actual" },
  { clave: "plantas", campo: "mostrar_plantas", etiqueta: "Cantidad de plantas" },
  { clave: "geneticas", campo: "mostrar_geneticas", etiqueta: "Genéticas" },
  { clave: "riegos", campo: "mostrar_riegos", etiqueta: "Cantidad de riegos registrados" },
  { clave: "fertilizaciones", campo: "mostrar_fertilizaciones", etiqueta: "Cantidad de fertilizaciones" },
  { clave: "podas", campo: "mostrar_podas", etiqueta: "Cantidad de podas" },
  { clave: "produccion", campo: "mostrar_produccion", etiqueta: "Producción final" },
]);

export const TOKEN_COMPARTIR = /^[A-Za-z0-9_-]{43}$/;
export const HASH_TOKEN_COMPARTIR = /^[0-9a-f]{64}$/;
export const MAX_FOTOS_COMPARTIR = 80;
export const MAX_NOMBRE_COMPARTIR = 80;

const ORDEN_ETAPAS = ["germinacion", "plantula", "vegetativo", "enflora", "secado", "finalizado"];

export function tokenCompartirValido(token) {
  return TOKEN_COMPARTIR.test(String(token || ""));
}

export function hashTokenCompartirValido(hash) {
  return HASH_TOKEN_COMPARTIR.test(String(hash || ""));
}

export function vigenciaCompartirValida(horas) {
  return VIGENCIAS_COMPARTIR.some((item) => item.horas === Number(horas));
}

export function normalizarVigencia(horas) {
  const valor = Number(horas);
  return vigenciaCompartirValida(valor) ? valor : VIGENCIA_PREDETERMINADA;
}

export function configuracionPredeterminada() {
  return {
    mostrarNombre: true,
    mostrarFotos: true,
    mostrarDias: true,
    mostrarEtapa: true,
    mostrarPlantas: true,
    mostrarGeneticas: true,
    mostrarRiegos: false,
    mostrarFertilizaciones: false,
    mostrarPodas: false,
    mostrarProduccion: false,
  };
}

export function configuracionCompletaCompartir(terminado = false) {
  return {
    mostrarNombre: true,
    mostrarFotos: true,
    mostrarDias: true,
    mostrarEtapa: true,
    mostrarPlantas: true,
    mostrarGeneticas: true,
    mostrarRiegos: true,
    mostrarFertilizaciones: true,
    mostrarPodas: true,
    mostrarProduccion: Boolean(terminado),
  };
}

export function leerConfiguracion(fila = {}) {
  const base = configuracionPredeterminada();
  return {
    mostrarNombre: fila.mostrar_nombre ?? fila.mostrarNombre ?? base.mostrarNombre,
    mostrarFotos: fila.mostrar_fotos ?? fila.mostrarFotos ?? base.mostrarFotos,
    mostrarDias: fila.mostrar_dias ?? fila.mostrarDias ?? base.mostrarDias,
    mostrarEtapa: fila.mostrar_etapa ?? fila.mostrarEtapa ?? base.mostrarEtapa,
    mostrarPlantas: fila.mostrar_plantas ?? fila.mostrarPlantas ?? base.mostrarPlantas,
    mostrarGeneticas: fila.mostrar_geneticas ?? fila.mostrarGeneticas ?? base.mostrarGeneticas,
    mostrarRiegos: fila.mostrar_riegos ?? fila.mostrarRiegos ?? base.mostrarRiegos,
    mostrarFertilizaciones:
      fila.mostrar_fertilizaciones ?? fila.mostrarFertilizaciones ?? base.mostrarFertilizaciones,
    mostrarPodas: fila.mostrar_podas ?? fila.mostrarPodas ?? base.mostrarPodas,
    mostrarProduccion: fila.mostrar_produccion ?? fila.mostrarProduccion ?? base.mostrarProduccion,
  };
}

export function normalizarNombreCompartir(valor, respaldo = "") {
  const texto = String(valor || "").trim().slice(0, MAX_NOMBRE_COMPARTIR);
  if (texto) return texto;
  return String(respaldo || "").trim().slice(0, MAX_NOMBRE_COMPARTIR);
}

export function normalizarFotoIds(ids) {
  if (!Array.isArray(ids)) return [];
  const vistos = new Set();
  const lista = [];
  for (const item of ids) {
    const id = String(item || "").trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) continue;
    if (vistos.has(id)) continue;
    vistos.add(id);
    lista.push(id);
    if (lista.length >= MAX_FOTOS_COMPARTIR) break;
  }
  return lista;
}

export function etapaActualDePlantas(plantas = []) {
  const etapas = (plantas || [])
    .map((planta) => String(planta?.etapa || "").trim())
    .filter((etapa) => esEtapa(etapa));
  if (!etapas.length) return "";
  const unicas = [...new Set(etapas)];
  if (unicas.length === 1) return etiquetaEtapa(unicas[0]);
  const vivas = unicas.filter((etapa) => etapa !== "finalizado");
  const fuente = vivas.length ? vivas : unicas;
  fuente.sort((a, b) => ORDEN_ETAPAS.indexOf(a) - ORDEN_ETAPAS.indexOf(b));
  return fuente.map((etapa) => etiquetaEtapa(etapa)).join(" · ");
}

export function geneticasDePlantas(plantas = []) {
  const unicos = [...new Set((plantas || []).map((planta) => String(planta?.genetica || "").trim()).filter(Boolean))];
  return unicos.join(" · ");
}

export function diasSeguimiento({ fechaInicio, fechaFin, hoy = fechaHoyArgentina() } = {}) {
  const inicio = fechaValida(fechaInicio) ? fechaInicio : "";
  if (!inicio) return null;
  const fin = fechaValida(fechaFin) ? fechaFin : hoy;
  if (!fechaValida(fin) || fin < inicio) return null;
  const dias = diasEntre(inicio, fin);
  return Number.isFinite(dias) && dias >= 0 ? dias : null;
}

export function plantasDeGeneracionActual(plantas = []) {
  const lista = Array.isArray(plantas) ? plantas : [];
  const activas = lista.filter((planta) => planta?.estado !== "finalizada");
  if (activas.length) return activas;
  return lista.filter((planta) => planta?.estado === "finalizada");
}

export function inicioGeneracion(plantas = []) {
  const fechas = (plantas || [])
    .map((planta) => String(planta?.fecha_inicio || "").slice(0, 10))
    .filter((fecha) => fechaValida(fecha))
    .sort();
  return fechas[0] || "";
}

function plantasDelContextoFoto(contexto = {}) {
  if (Array.isArray(contexto.plantas) && contexto.plantas.length) return contexto.plantas;
  return (contexto.plantaIds || []).filter(Boolean).map((planta_id) => ({ planta_id }));
}

function idsVivosGeneracion(plantas) {
  return new Set((plantas || []).map((planta) => planta?.planta_id || planta?.id).filter(Boolean));
}

function vinculoFotoCoincideSnapshot(vinculo, plantas) {
  const nombre = String(vinculo?.nombre_planta || "").trim();
  const numero = vinculo?.numero_planta;
  if (!nombre && (numero == null || numero === "")) return false;
  const candidatos = (plantas || []).filter((planta) => {
    const nombrePlanta = String(planta?.nombre_planta || planta?.nombre || "").trim();
    const numeroPlanta = planta?.numero_planta ?? planta?.numero;
    const mismoNombre = !nombre || nombrePlanta === nombre;
    const mismoNumero = numero == null || numero === "" || Number(numeroPlanta) === Number(numero);
    return mismoNombre && mismoNumero && (nombre || numero != null);
  });
  return candidatos.length === 1;
}

export function fotoPerteneceAGeneracion(foto, contexto = {}) {
  if (!foto?.id) return false;
  const registro = {
    id: foto.registro_id || foto.id,
    fecha_evento: foto.fecha_evento,
    aplica_a: foto.aplica_a,
    alcance: foto.alcance,
    unidad_cultivo_id: foto.unidad_cultivo_id,
    registro_plantas: foto.registro_plantas || [],
  };
  if (!registroEnPeriodo(registro.fecha_evento, contexto.fechaInicio, contexto.fechaFin)) return false;
  if (registro.aplica_a === "ambiente") return false;
  if (contexto.unidadId && registro.unidad_cultivo_id && registro.unidad_cultivo_id !== contexto.unidadId) {
    return false;
  }

  const plantas = plantasDelContextoFoto(contexto);
  const ids = idsVivosGeneracion(plantas);
  const vinculos = registro.registro_plantas;
  if (!vinculos.length) return false;

  return vinculos.every((fila) => {
    if (fila?.planta_id) return ids.has(fila.planta_id);
    return vinculoFotoCoincideSnapshot(fila, plantas);
  });
}

export function filtrarFotosGeneracion(fotos, contexto) {
  return (fotos || []).filter((foto) => fotoPerteneceAGeneracion(foto, contexto));
}

export function armarContenidoCompartido({
  nombre,
  plantas = [],
  registros = [],
  fechaInicio = "",
  fechaFin = "",
  produccionGramos = null,
  unidadId = "",
  terminado = false,
} = {}) {
  const conteos = contarRegistrosCierre(registros, {
    plantas,
    unidadId,
    fechaInicio,
    fechaFin,
  });
  const produccion =
    produccionGramos === null || produccionGramos === undefined || produccionGramos === ""
      ? null
      : Number(produccionGramos);

  return {
    nombre: normalizarNombreCompartir(nombre),
    dias: diasSeguimiento({ fechaInicio, fechaFin: terminado ? fechaFin : "" }),
    etapa: etapaActualDePlantas(plantas),
    plantas: plantas.length || 0,
    geneticas: geneticasDePlantas(plantas),
    riegos: conteos.riegos,
    fertilizaciones: conteos.fertilizaciones,
    podas: conteos.podas,
    produccionGramos: Number.isFinite(produccion) ? produccion : null,
    terminado: Boolean(terminado),
    fechaInicio: fechaValida(fechaInicio) ? fechaInicio : "",
    fechaFin: fechaValida(fechaFin) ? fechaFin : "",
    duracionDias: duracionDias(fechaInicio, fechaFin),
  };
}

export function contenidoPublico(fila, fotos = []) {
  if (!fila) return null;
  const config = leerConfiguracion(fila);
  const contenido = fila.contenido && typeof fila.contenido === "object" ? fila.contenido : {};
  const nombre = config.mostrarNombre
    ? normalizarNombreCompartir(fila.nombre_personalizado || fila.nombrePersonalizado, contenido.nombre)
    : "";
  const fotosPublicas = config.mostrarFotos
    ? (fotos || [])
        .filter((foto) => foto?.id)
        .map((foto) => ({
          id: foto.id,
          fecha: foto.fecha_evento || foto.fecha || "",
        }))
    : [];

  return {
    nombre,
    dias: config.mostrarDias ? contenido.dias ?? null : null,
    etapa: config.mostrarEtapa ? String(contenido.etapa || "") : "",
    plantas: config.mostrarPlantas ? contenido.plantas ?? null : null,
    geneticas: config.mostrarGeneticas ? String(contenido.geneticas || "") : "",
    riegos: config.mostrarRiegos ? contenido.riegos ?? null : null,
    fertilizaciones: config.mostrarFertilizaciones ? contenido.fertilizaciones ?? null : null,
    podas: config.mostrarPodas ? contenido.podas ?? null : null,
    produccionGramos:
      config.mostrarProduccion && contenido.terminado ? contenido.produccionGramos ?? null : null,
    terminado: Boolean(contenido.terminado),
    fotos: fotosPublicas,
    mostrarFotos: config.mostrarFotos && fotosPublicas.length > 0,
  };
}

export function enlaceVigente(fila, ahora = new Date()) {
  if (!fila?.id) return false;
  if (fila.revocado_en || fila.revocadoEn) return false;
  const vence = fila.fecha_vencimiento || fila.fechaVencimiento;
  if (!vence) return true;
  return new Date(vence).getTime() > ahora.getTime();
}

export function urlWhatsAppCompartir(url) {
  return `https://wa.me/?text=${encodeURIComponent(String(url || ""))}`;
}

export function rutaPublicaCompartir(token) {
  return `/compartir/${encodeURIComponent(String(token || ""))}`;
}

export function recortarTokenParaLog(token) {
  const texto = String(token || "");
  if (texto.length < 8) return "[token]";
  return `${texto.slice(0, 4)}…`;
}

const CAMPOS_PRIVADOS = [
  "email",
  "correo",
  "usuario_id",
  "usuarioId",
  "ubicacion",
  "observaciones",
  "notas",
  "adn",
  "madre",
  "linaje",
  "ruta",
  "ruta_miniatura",
  "token",
  "token_hash",
  "token_cifrado",
];

export function payloadPublicoSeguro(payload) {
  const texto = JSON.stringify(payload || {});
  return CAMPOS_PRIVADOS.every((campo) => !new RegExp(`"${campo}"\\s*:`).test(texto));
}
