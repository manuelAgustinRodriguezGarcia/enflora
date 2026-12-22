import { nombreUnidadVisible } from "@/lib/comparacion-cultivos";
import { plantasDeGeneracionActual, inicioGeneracion } from "@/lib/compartir-cultivo";
import { fechaValida, formatearFecha } from "@/lib/etapas";
import { esUuid } from "@/lib/historial-registros";

export function leerCierreConsulta(valor) {
  const crudo = Array.isArray(valor) ? valor[0] : valor;
  const id = String(crudo || "").trim();
  return esUuid(id) ? id : "";
}

export function hrefFichaCultivo({ espacioId, unidadId, cierreId = "" } = {}) {
  if (!espacioId || !unidadId) return "/cultivos";
  const base = `/cultivos/${espacioId}/unidades/${unidadId}`;
  return cierreId ? `${base}?cierre=${encodeURIComponent(cierreId)}` : base;
}

export function hrefPlantaCultivo({ espacioId, unidadId, plantaId, cierreId = "" } = {}) {
  if (!espacioId || !unidadId || !plantaId) return "/cultivos";
  const base = `/cultivos/${espacioId}/unidades/${unidadId}/plantas/${plantaId}`;
  return cierreId ? `${base}?cierre=${encodeURIComponent(cierreId)}` : base;
}

export function textoEstadoCultivo(finalizado) {
  return finalizado ? "Finalizado" : "Activo";
}

export function gramosProduccionCierre(valor) {
  if (valor == null || valor === "") return null;
  const gramos = Number(valor);
  return Number.isFinite(gramos) ? gramos : null;
}

export function textoPeriodoTarjeta({ finalizado = false, fechaInicio = "", fechaFin = "" } = {}) {
  const inicio = fechaValida(fechaInicio) ? formatearFecha(fechaInicio) : "";
  const fin = fechaValida(fechaFin) ? formatearFecha(fechaFin) : "";
  if (finalizado) {
    if (inicio && fin) return `${inicio} – ${fin}`;
    return inicio || fin;
  }
  return inicio ? `Inicio ${inicio}` : "";
}

export function idsPlantasEnCierre(vinculos = []) {
  return new Set((vinculos || []).map((fila) => fila?.planta_id).filter(Boolean));
}

export function plantasFueraDeCierre(plantas = [], idsEnCierre = new Set()) {
  const ocupadas = idsEnCierre instanceof Set ? idsEnCierre : new Set(idsEnCierre || []);
  return (plantas || []).filter((planta) => planta?.id && !ocupadas.has(planta.id));
}

export function plantasDeGeneracionVigente(plantas = [], idsEnCierre = new Set()) {
  const vigentes = plantasFueraDeCierre(plantas, idsEnCierre);
  if (vigentes.length) return vigentes;
  return plantasDeGeneracionActual(plantas);
}

export function unidadTieneCultivoActivo(plantas = []) {
  const lista = Array.isArray(plantas) ? plantas : [];
  return !lista.length || lista.some((planta) => planta?.estado !== "finalizada");
}

export function plantasDeCierre(plantasUnidad = [], vinculos = []) {
  const porId = new Map((plantasUnidad || []).map((planta) => [planta.id, planta]));
  const lista = [];
  for (const vinculo of vinculos || []) {
    const viva = vinculo?.planta_id ? porId.get(vinculo.planta_id) : null;
    if (viva) {
      lista.push(viva);
      continue;
    }
    if (!vinculo?.planta_id && !vinculo?.nombre_planta) continue;
    lista.push({
      id: vinculo.planta_id || vinculo.id,
      nombre: vinculo.nombre_planta || vinculo.nombre || "Planta",
      genetica: vinculo.genetica || "",
      metodo: vinculo.metodo || "",
      sustrato: vinculo.sustrato || "",
      etapa: "finalizado",
      fecha_inicio: vinculo.fecha_inicio || "",
      fecha_creacion: "",
      estado: "finalizada",
      numero: vinculo.numero_planta ?? vinculo.numero ?? null,
    });
  }
  return lista.sort((a, b) => (Number(a.numero) || 0) - (Number(b.numero) || 0));
}

function tarjetaActiva(unidad, plantas, espacioId) {
  const vigentes = plantas || [];
  return {
    clave: `activa:${unidad.id}`,
    unidadId: unidad.id,
    cierreId: "",
    nombre: unidad.nombre,
    tipo: unidad.tipo,
    tipo_personalizado: unidad.tipo_personalizado,
    cantidad: vigentes.length,
    finalizado: false,
    fechaInicio: inicioGeneracion(vigentes),
    fechaFin: "",
    produccionGramos: null,
    href: hrefFichaCultivo({ espacioId, unidadId: unidad.id }),
  };
}

export function ordenarCierresRecientes(cierres = []) {
  return [...(cierres || [])].sort((a, b) => {
    const fin = String(b.fecha_fin || "").localeCompare(String(a.fecha_fin || ""));
    if (fin) return fin;
    const inicio = String(b.fecha_inicio || "").localeCompare(String(a.fecha_inicio || ""));
    if (inicio) return inicio;
    return String(b.id || "").localeCompare(String(a.id || ""));
  });
}

export function cierreTieneGeneracionPosterior(cierre, { cierresUnidad = [], hayActivas = false } = {}) {
  if (!cierre?.id) return false;
  if (hayActivas) return true;
  const ultimo = ordenarCierresRecientes(cierresUnidad)[0];
  return Boolean(ultimo?.id && ultimo.id !== cierre.id);
}

export function unidadConIdentidadDeCierre(unidad, cierre, hayPosterior = false) {
  if (!unidad || !cierre || !hayPosterior) return unidad;
  return {
    ...unidad,
    nombre: nombreUnidadVisible(cierre, unidad.nombre, true) || unidad.nombre,
    tipo: cierre.tipo_unidad || unidad.tipo,
    tipo_personalizado:
      cierre.tipo_personalizado != null && String(cierre.tipo_personalizado).trim()
        ? cierre.tipo_personalizado
        : unidad.tipo_personalizado,
  };
}

function tarjetaCierre(unidad, cierre, cantidad, espacioId, hayPosterior = false) {
  const unidadId = cierre.unidad_cultivo_id || unidad?.id || "";
  return {
    clave: `cierre:${cierre.id}`,
    unidadId,
    cierreId: cierre.id,
    nombre: nombreUnidadVisible(cierre, unidad?.nombre, hayPosterior) || "Unidad",
    tipo: cierre.tipo_unidad || unidad?.tipo || "",
    tipo_personalizado: cierre.tipo_personalizado || unidad?.tipo_personalizado || "",
    cantidad,
    finalizado: true,
    fechaInicio: cierre.fecha_inicio || "",
    fechaFin: cierre.fecha_fin || "",
    produccionGramos: gramosProduccionCierre(cierre.produccion_gramos),
    href: unidadId
      ? hrefFichaCultivo({ espacioId, unidadId, cierreId: cierre.id })
      : `/cultivos/${espacioId}`,
  };
}

export function armarGeneracionesEspacio({
  espacioId,
  unidades = [],
  plantas = [],
  cierres = [],
  plantasPorCierre = new Map(),
} = {}) {
  const plantasPorUnidad = new Map();
  for (const planta of plantas || []) {
    const lista = plantasPorUnidad.get(planta.unidad_cultivo_id) || [];
    lista.push(planta);
    plantasPorUnidad.set(planta.unidad_cultivo_id, lista);
  }

  const idsEnCierre = new Set();
  for (const lista of plantasPorCierre.values()) {
    for (const fila of lista || []) {
      if (fila?.planta_id) idsEnCierre.add(fila.planta_id);
    }
  }

  const unidadPorId = new Map((unidades || []).map((unidad) => [unidad.id, unidad]));
  const activas = [];
  const finalizadas = [];
  const reutilizables = [];

  for (const unidad of unidades || []) {
    const plantasUnidad = plantasPorUnidad.get(unidad.id) || [];
    const vigentes = plantasDeGeneracionVigente(plantasUnidad, idsEnCierre);
    const hayActivas = vigentes.some((planta) => planta.estado !== "finalizada");
    const cierresUnidad = (cierres || []).filter((cierre) => cierre.unidad_cultivo_id === unidad.id);

    if (!plantasUnidad.length || hayActivas) {
      activas.push(tarjetaActiva(unidad, hayActivas ? vigentes : [], espacioId));
    } else if (!cierresUnidad.length && vigentes.length) {
      finalizadas.push({
        ...tarjetaActiva(unidad, vigentes, espacioId),
        clave: `finalizada:${unidad.id}`,
        finalizado: true,
        fechaFin: "",
      });
    }

    if (!hayActivas && plantasUnidad.length) {
      reutilizables.push(unidad);
    }
  }

  const cierresOrdenados = [...(cierres || [])].sort((a, b) => {
    const fin = String(b.fecha_fin || "").localeCompare(String(a.fecha_fin || ""));
    if (fin) return fin;
    return String(b.fecha_inicio || "").localeCompare(String(a.fecha_inicio || ""));
  });

  for (const cierre of cierresOrdenados) {
    const unidad = unidadPorId.get(cierre.unidad_cultivo_id) || null;
    if (cierre.espacio_id && cierre.espacio_id !== espacioId && !unidad) continue;
    const vinculos = plantasPorCierre.get(cierre.id) || [];
    const plantasUnidad = plantasPorUnidad.get(cierre.unidad_cultivo_id) || [];
    const vigentes = plantasDeGeneracionVigente(plantasUnidad, idsEnCierre);
    const hayActivas = vigentes.some((planta) => planta.estado !== "finalizada");
    const cierresUnidad = (cierres || []).filter((item) => item.unidad_cultivo_id === cierre.unidad_cultivo_id);
    const hayPosterior = cierreTieneGeneracionPosterior(cierre, { cierresUnidad, hayActivas });
    finalizadas.push(tarjetaCierre(unidad, cierre, vinculos.length, espacioId, hayPosterior));
  }

  return { activas, finalizadas, reutilizables, plantasPorUnidad, idsEnCierre };
}

export function plantasParaConsultaUnidad(plantas = [], idsEnCierre = new Set(), { desde = "", hasta = "", plantaId = "" } = {}) {
  const lista = Array.isArray(plantas) ? plantas : [];
  if (plantaId) return lista.filter((planta) => planta.id === plantaId);

  if (fechaValida(hasta)) {
    return lista.filter((planta) => {
      const inicio = String(planta?.fecha_inicio || "").slice(0, 10);
      if (fechaValida(inicio) && inicio > hasta) return false;
      if (fechaValida(desde) && fechaValida(inicio) && inicio < desde && !idsEnCierre.has(planta.id)) {
        return false;
      }
      return true;
    });
  }

  return plantasDeGeneracionVigente(lista, idsEnCierre);
}

export function unidadTieneGeneracionAnterior({ plantas = [], idsEnCierre = new Set() } = {}) {
  const ocupadas = idsEnCierre instanceof Set ? idsEnCierre : new Set(idsEnCierre || []);
  const hayHistorial = (plantas || []).some((planta) => ocupadas.has(planta.id));
  const hayVigentes = (plantas || []).some((planta) => planta?.id && !ocupadas.has(planta.id));
  return hayHistorial && hayVigentes;
}
