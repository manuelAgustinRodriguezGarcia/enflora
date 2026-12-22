export const ETAPAS = [
  { valor: "germinacion", etiqueta: "Germinación", icono: "germinacion" },
  { valor: "plantula", etiqueta: "Plántula", icono: "plantula" },
  { valor: "vegetativo", etiqueta: "Vegetativo", icono: "vegetativo" },
  { valor: "enflora", etiqueta: "Enflora", icono: "enflora" },
  { valor: "secado", etiqueta: "Secado", icono: "secado" },
  { valor: "finalizado", etiqueta: "Finalizado", icono: "finalizado" },
];

export function esEtapa(valor) {
  return ETAPAS.some((etapa) => etapa.valor === valor);
}

export const ETAPAS_ESQUEJE = ETAPAS.filter((etapa) => etapa.valor !== "germinacion");

export function etapasParaCambio(etapaActual) {
  const indice = ETAPAS.findIndex((etapa) => etapa.valor === etapaActual);
  if (indice < 0) return ETAPAS;
  return ETAPAS.filter((_, posicion) => Math.abs(posicion - indice) <= 1);
}

export function etiquetaEtapa(valor) {
  if (!valor) return "—";
  const etapa = ETAPAS.find((item) => item.valor === valor);
  return etapa ? etapa.etiqueta : valor;
}

export function estadoPorEtapa(etapa) {
  return etapa === "finalizado" ? "finalizada" : "activa";
}

export const ZONA_FECHA = "America/Argentina/Buenos_Aires";

export function fechaHoy(ahora = new Date()) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_FECHA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(ahora);
  const mapa = Object.fromEntries(partes.map((parte) => [parte.type, parte.value]));
  return `${mapa.year}-${mapa.month}-${mapa.day}`;
}

export function fechaCalendario(valor) {
  const texto = String(valor || "").slice(0, 10);
  return fechaValida(texto) ? texto : "";
}

export function fechaMasTemprana(fechas) {
  const validas = (Array.isArray(fechas) ? fechas : [])
    .map((fecha) => fechaCalendario(fecha))
    .filter(Boolean)
    .sort();
  return validas[0] || "";
}

export function fechaInicioPlanta(planta) {
  const inicio = fechaCalendario(planta?.fecha_inicio);
  if (inicio) return inicio;
  if (!planta?.fecha_creacion) return "";
  const fecha = new Date(planta.fecha_creacion);
  if (Number.isNaN(fecha.getTime())) return "";
  return fechaHoy(fecha);
}

export function fechaInicioConEtapas(fechaInicio, etapas = []) {
  return fechaMasTemprana([
    fechaInicio,
    ...(Array.isArray(etapas) ? etapas : []).map((etapa) => etapa?.fecha_inicio || etapa?.fechaInicio),
  ]);
}

export function fechaValida(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(valor || ""))) return false;
  const [anio, mes, dia] = valor.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia;
}

export function validarEtapaInicial(etapa, fecha) {
  if (!esEtapa(etapa)) return "Seleccioná una etapa.";
  if (!fecha) return "Seleccioná la fecha de inicio de la etapa.";
  if (!fechaValida(fecha)) return "La fecha de inicio no es válida.";
  return "";
}

export function formatearFecha(fecha) {
  if (!fecha) return "—";
  const [anio, mes, dia] = String(fecha).split("-");
  if (!anio || !mes || !dia) return fecha;
  return `${dia}/${mes}/${anio}`;
}

export function diasEntre(inicio, fin) {
  const [anioInicio, mesInicio, diaInicio] = String(inicio).split("-").map(Number);
  const [anioFin, mesFin, diaFin] = String(fin).split("-").map(Number);
  const desde = Date.UTC(anioInicio, mesInicio - 1, diaInicio);
  const hasta = Date.UTC(anioFin, mesFin - 1, diaFin);
  return Math.round((hasta - desde) / 86400000);
}

export function textoDias(dias) {
  const valor = Number(dias);
  const n = Number.isFinite(valor) ? Math.max(0, valor) : 0;
  return n === 1 ? "1 día" : `${n} días`;
}

export function esEtapaFinalizado(etapa) {
  return etapa === "finalizado";
}

export function fechaCierreEtapa(fechaInicio, fechaFin) {
  return fechaFin || fechaInicio || "";
}

export function textosTarjetaHistorialEtapa({
  etapa,
  fechaInicio,
  fechaFin = null,
  duracion = null,
  actual = false,
  hoy = "",
} = {}) {
  if (esEtapaFinalizado(etapa)) {
    return {
      principal: formatearFecha(fechaCierreEtapa(fechaInicio, fechaFin)),
      periodo: "",
    };
  }

  const cierre = fechaFin || hoy;
  const dias =
    duracion === null || duracion === undefined
      ? Math.max(0, diasEntre(fechaInicio, cierre))
      : Math.max(0, Number(duracion) || 0);
  const inicio = formatearFecha(fechaInicio);
  return {
    principal: `${textoDias(dias)}${actual ? " y contando" : ""}`,
    periodo: fechaFin ? `${inicio} → ${formatearFecha(fechaFin)}` : `Desde ${inicio}`,
  };
}

export function diaDeEtapa(fechaInicio, hoy) {
  if (!fechaInicio || !hoy) return null;
  const dias = diasEntre(fechaInicio, hoy);
  if (!Number.isFinite(dias)) return null;
  return Math.max(0, dias);
}

export function datosEtapaActual(etapa, historial, hoy) {
  const abierta = (historial || []).find((item) => !item.fecha_fin && item.fecha_inicio);
  const inicio = abierta && abierta.etapa === etapa ? abierta.fecha_inicio : "";
  return {
    etapa: etapa || "",
    inicio,
    dia: inicio ? diaDeEtapa(inicio, hoy) : null,
  };
}

export function estadoEnCiclo(valor, etapaActual, historial) {
  if (valor && valor === etapaActual) return "actual";
  if ((historial || []).some((item) => item.etapa === valor)) return "registrada";
  return "pendiente";
}

export function filasDeHistorial(creadas, origenes) {
  return creadas.map((creada) => {
    const origen = origenes.find(
      (item) => item.unidad_cultivo_id === creada.unidad_cultivo_id && item.numero === creada.numero
    );
    if (!origen) return null;
    return {
      planta_id: creada.id,
      etapa: origen.etapa,
      fecha_inicio: origen.fechaInicioEtapa,
    };
  });
}
