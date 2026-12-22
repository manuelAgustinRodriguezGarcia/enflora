import { ETAPAS_ESQUEJE, fechaHoy, fechaValida } from "@/lib/etapas";
import { datosTipoUnidad } from "@/lib/unidades";

export const TEXTO_AYUDA_ADN =
  "El ADN canábico es el árbol de procedencia de este esqueje. No es un análisis de laboratorio: muestra de qué planta viene y las generaciones anteriores, si siguen en tu cuenta.";

export const TEXTO_AYUDA_ESQUEJE =
  "El esqueje queda como una planta nueva, con su propio seguimiento. No se copian registros, fotos ni tareas de la planta madre.";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function esUuidEsqueje(valor) {
  return UUID_RE.test(String(valor || "").trim());
}

export function etiquetaGeneracion(generacion) {
  const n = Number(generacion);
  if (!Number.isFinite(n) || n <= 0) return "Generación original";
  if (n === 1) return "Primera generación";
  if (n === 2) return "Segunda generación";
  if (n === 3) return "Tercera generación";
  return `Generación ${n}`;
}

export function etiquetaEstadoHistorico(estado, disponible) {
  if (!disponible) return "Ya no está en tu cuenta";
  if (estado === "finalizada") return "Finalizada";
  if (estado === "activa") return "Activa";
  return estado || "Sin estado";
}

export function esquemaEsquejesAusente(error) {
  const texto = `${error?.code || ""} ${error?.message || ""} ${error?.details || ""}`;
  return /42P01|PGRST205|PGRST202|42883|procedencia_plantas|crear_esqueje/i.test(texto);
}

export function mensajeErrorEsqueje(error) {
  const texto = String(error?.message || error || "");
  if (esquemaEsquejesAusente(error)) return "Falta aplicar la actualización de esquejes en la base.";
  if (texto.includes("propia madre")) return "Una planta no puede ser su propia madre.";
  if (texto.includes("circular")) return "La procedencia no puede ser circular.";
  if (texto.includes("máximo de plantas")) return "Llegaste al máximo de plantas de esta unidad.";
  if (texto.includes("20 unidades")) return "Se pueden crear hasta 20 unidades.";
  if (texto.includes("planta madre")) return "No se encontró la planta madre.";
  if (texto.includes("No se encontró la unidad")) return "No se encontró la unidad.";
  if (texto.includes("No se encontró el espacio")) return "No se encontró el espacio.";
  if (texto.includes("nombre de la planta")) return "El nombre de la planta es obligatorio.";
  if (texto.includes("nombre es obligatorio") || texto.includes("El nombre es obligatorio")) {
    return "El nombre es obligatorio.";
  }
  if (texto.includes("fecha de inicio")) return "La fecha de inicio no es válida.";
  if (texto.includes("Seleccioná una etapa")) return "Seleccioná una etapa.";
  if (texto.includes("tipo de espacio")) return "Seleccioná un tipo de espacio.";
  if (texto.includes("tipo de unidad")) return "Seleccioná un tipo de unidad.";
  if (texto.includes("No hay sesión")) return "Tenés que ingresar de nuevo.";
  return "No se pudo crear el esqueje.";
}

export function validarAltaEsqueje(entrada = {}) {
  const nombre = String(entrada.nombre || "").trim();
  const fechaInicio = String(entrada.fechaInicio || "").trim();
  const etapa = String(entrada.etapa || "").trim() || "plantula";
  const destino = String(entrada.destino || "").trim();
  const madreId = String(entrada.plantaMadreId || "").trim();
  const clave = String(entrada.claveIdempotencia || "").trim();

  if (!esUuidEsqueje(madreId)) return { error: "No se encontró la planta madre." };
  if (!nombre) return { error: "El nombre de la planta es obligatorio." };
  if (!fechaValida(fechaInicio)) return { error: "La fecha de inicio no es válida." };
  if (fechaInicio > fechaHoy()) return { error: "La fecha de inicio no puede ser futura." };
  if (!ETAPAS_ESQUEJE.some((item) => item.valor === etapa)) {
    return { error: "Seleccioná una etapa." };
  }
  if (clave.length < 8 || clave.length > 80) return { error: "No se pudo crear el esqueje." };

  if (destino === "unidad") {
    const unidadId = String(entrada.unidadId || "").trim();
    if (!esUuidEsqueje(unidadId)) return { error: "Seleccioná una unidad." };
    return {
      error: "",
      datos: {
        nombre,
        fechaInicio,
        etapa,
        destino,
        plantaMadreId: madreId,
        claveIdempotencia: clave,
        adnHabilitado: true,
        unidadId,
        espacioId: "",
        nombreUnidad: "",
        tipoUnidad: "",
        tipoPersonalizado: "",
        nombreEspacio: "",
        tipoEspacio: "",
      },
    };
  }

  if (destino === "nueva_unidad") {
    const espacioId = String(entrada.espacioId || "").trim();
    const nombreUnidad = String(entrada.nombreUnidad || "").trim();
    const tipoEspacio = String(entrada.tipoEspacio || "").trim();
    if (!esUuidEsqueje(espacioId)) return { error: "Seleccioná un espacio." };
    if (!nombreUnidad) return { error: "El nombre es obligatorio." };
    const tipo = datosTipoUnidad(tipoEspacio, entrada.tipoUnidad, entrada.tipoPersonalizado);
    if (tipo.error) return { error: tipo.error };
    return {
      error: "",
      datos: {
        nombre,
        fechaInicio,
        etapa,
        destino,
        plantaMadreId: madreId,
        claveIdempotencia: clave,
        adnHabilitado: true,
        unidadId: "",
        espacioId,
        nombreUnidad,
        tipoUnidad: tipo.tipo,
        tipoPersonalizado: tipo.tipo_personalizado || "",
        nombreEspacio: "",
        tipoEspacio,
      },
    };
  }

  if (destino === "nuevo_espacio") {
    const nombreEspacio = String(entrada.nombreEspacio || "").trim();
    const tipoEspacio = String(entrada.tipoEspacio || "").trim();
    const nombreUnidad = String(entrada.nombreUnidad || "").trim();
    if (!nombreEspacio) return { error: "El nombre es obligatorio." };
    if (tipoEspacio !== "interior" && tipoEspacio !== "exterior") {
      return { error: "Seleccioná un tipo de espacio." };
    }
    if (!nombreUnidad) return { error: "El nombre es obligatorio." };
    const tipo = datosTipoUnidad(tipoEspacio, entrada.tipoUnidad, entrada.tipoPersonalizado);
    if (tipo.error) return { error: tipo.error };
    return {
      error: "",
      datos: {
        nombre,
        fechaInicio,
        etapa,
        destino,
        plantaMadreId: madreId,
        claveIdempotencia: clave,
        adnHabilitado: true,
        unidadId: "",
        espacioId: "",
        nombreUnidad,
        tipoUnidad: tipo.tipo,
        tipoPersonalizado: tipo.tipo_personalizado || "",
        nombreEspacio,
        tipoEspacio,
      },
    };
  }

  return { error: "Elegí dónde va a estar el esqueje." };
}

export function normalizarNodoLinaje(nodo = {}, extras = {}) {
  return {
    plantaId: nodo.planta_id || nodo.plantaId || extras.plantaId || "",
    generacion: Number.isFinite(Number(nodo.generacion)) ? Number(nodo.generacion) : extras.generacion || 0,
    nombre: String(nodo.nombre || extras.nombre || "Planta"),
    genetica: nodo.genetica || extras.genetica || "",
    fechaInicio: String(nodo.fecha_inicio || nodo.fechaInicio || extras.fechaInicio || "").slice(0, 10),
    fechaProcedencia: String(nodo.fecha_procedencia || nodo.fechaProcedencia || extras.fechaProcedencia || "").slice(
      0,
      10
    ),
    espacioNombre: nodo.espacio_nombre || nodo.espacioNombre || extras.espacioNombre || "",
    unidadNombre: nodo.unidad_nombre || nodo.unidadNombre || extras.unidadNombre || "",
    estado: nodo.estado || extras.estado || "",
    disponible: extras.disponible !== false,
    actual: Boolean(extras.actual),
    fotoUrl: extras.fotoUrl || "",
    href: extras.href || "",
    espacioId: extras.espacioId || "",
    unidadId: extras.unidadId || "",
  };
}

export function armarArbolAdn({ procedencia, plantaActual, vivas = {}, fotos = {}, rutas = {} } = {}) {
  if (!procedencia?.adn_habilitado) return [];

  const linaje = Array.isArray(procedencia.linaje) ? procedencia.linaje : [];
  const nodos = linaje.map((item) => {
    const id = item?.planta_id || "";
    const viva = id ? vivas[id] : null;
    const disponible = Boolean(viva);
    return normalizarNodoLinaje(item, {
      disponible,
      nombre: viva?.nombre,
      genetica: viva?.genetica,
      fechaInicio: viva?.fecha_inicio,
      estado: viva?.estado,
      espacioNombre: viva?.espacioNombre,
      unidadNombre: viva?.unidadNombre,
      espacioId: viva?.espacioId,
      unidadId: viva?.unidadId,
      fotoUrl: disponible ? fotos[id] || "" : "",
      href: disponible ? rutas[id] || "" : "",
    });
  });

  if (plantaActual?.id) {
    const viva = vivas[plantaActual.id] || plantaActual;
    nodos.push(
      normalizarNodoLinaje(
        {
          planta_id: plantaActual.id,
          generacion: procedencia.generacion,
          nombre: plantaActual.nombre,
          genetica: plantaActual.genetica,
          fecha_inicio: plantaActual.fecha_inicio,
          fecha_procedencia: procedencia.fecha_procedencia,
          espacio_nombre: plantaActual.espacioNombre,
          unidad_nombre: plantaActual.unidadNombre,
          estado: plantaActual.estado,
        },
        {
          disponible: true,
          actual: true,
          fotoUrl: fotos[plantaActual.id] || "",
          href: rutas[plantaActual.id] || "",
          espacioId: viva.espacioId || plantaActual.espacioId,
          unidadId: viva.unidadId || plantaActual.unidadId,
          espacioNombre: viva.espacioNombre || plantaActual.espacioNombre,
          unidadNombre: viva.unidadNombre || plantaActual.unidadNombre,
        }
      )
    );
  }

  return nodos;
}

export function contextoAdnParaFlora({ procedencia, plantaActual, vivas = {}, incluirHistorial = false, historiales = {} } = {}) {
  if (!procedencia) {
    return {
      adn_canabico: false,
      motivo: "Esta planta no proviene de un esqueje.",
    };
  }
  if (!procedencia.adn_habilitado) {
    return {
      adn_canabico: false,
      motivo: "El ADN canábico no está habilitado en esta planta.",
    };
  }

  const arbol = armarArbolAdn({ procedencia, plantaActual, vivas });
  const generaciones = arbol.map((nodo) => {
    const base = {
      rol: nodo.actual ? "planta_actual" : nodo.generacion === 0 ? "generacion_original" : "generacion_anterior",
      generacion: nodo.generacion,
      etiqueta_generacion: etiquetaGeneracion(nodo.generacion),
      nombre: nodo.nombre,
      genetica_registrada: nodo.genetica || null,
      fecha_inicio: nodo.fechaInicio || null,
      fecha_procedencia: nodo.fechaProcedencia || null,
      espacio_origen: nodo.espacioNombre || null,
      unidad_origen: nodo.unidadNombre || null,
      estado_historico: etiquetaEstadoHistorico(nodo.estado, nodo.disponible),
      disponible_en_cuenta: nodo.disponible,
      planta_id: nodo.disponible ? nodo.plantaId : null,
    };
    if (!incluirHistorial) return base;
    if (!nodo.disponible || !nodo.plantaId) {
      return {
        ...base,
        historial: null,
        nota_historial: "No hay historial consultable: la planta ya no está en la cuenta.",
      };
    }
    const historial = historiales[nodo.plantaId] || null;
    return {
      ...base,
      historial: historial
        ? {
            alcance: nodo.actual ? "historial_propio_planta_actual" : "historial_antecesora",
            etapas: historial.etapas || [],
            registros_recientes: historial.registros || [],
          }
        : { alcance: nodo.actual ? "historial_propio_planta_actual" : "historial_antecesora", etapas: [], registros_recientes: [] },
    };
  });

  return {
    adn_canabico: true,
    aviso:
      "El ADN canábico describe procedencia e historial. No es un análisis genético de laboratorio ni anticipa resultados.",
    planta_actual: generaciones.find((item) => item.rol === "planta_actual") || null,
    planta_madre: [...generaciones].reverse().find((item) => item.rol !== "planta_actual") || null,
    generaciones,
    historial_incluido: Boolean(incluirHistorial),
  };
}
