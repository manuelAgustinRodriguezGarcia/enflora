import { diasEntre, esEtapa, etiquetaEtapa, fechaValida } from "@/lib/etapas";
import { diaArgentina, ZONA_HISTORIAL } from "@/lib/historial-registros";
import { etiquetaTipoUnidad } from "@/lib/unidades";

export const SIN_DATOS = "Sin datos";
export const ZONA_COMPARACION = ZONA_HISTORIAL;

const ACCIONES_RIEGO = new Set(["riego"]);
const ACCIONES_FERTILIZACION = new Set(["fertilizacion"]);
const ACCIONES_PODA = new Set(["poda"]);

export function fechaHoyArgentina(ahora = new Date()) {
  return diaArgentina(ahora.toISOString());
}

export function esCierreTerminado(cierre, plantas = []) {
  if (!cierre?.id) return false;
  const lista = Array.isArray(plantas) ? plantas : [];
  if (!lista.length) return Boolean(cierre.fecha_inicio);
  return lista.every((planta) => !planta?.planta_id || planta.estado === "finalizada" || planta.estado == null);
}

export function fechaFinPlanta(historial = []) {
  const filas = Array.isArray(historial) ? historial : [];
  const finalizado = filas
    .filter((fila) => fila?.etapa === "finalizado" && fechaValida(String(fila.fecha_inicio || "").slice(0, 10)))
    .map((fila) => String(fila.fecha_inicio).slice(0, 10))
    .sort()
    .at(-1);
  if (finalizado) return finalizado;
  const cierres = filas
    .map((fila) => String(fila?.fecha_fin || "").slice(0, 10))
    .filter((fecha) => fechaValida(fecha))
    .sort();
  return cierres.at(-1) || "";
}

export function plantasDeGeneracionTerminada({ plantas = [], historialPorPlanta = {}, plantasEnCierre = [] } = {}) {
  const ocupadas = new Set((plantasEnCierre || []).filter(Boolean));
  const libres = (plantas || []).filter((planta) => planta?.id && !ocupadas.has(planta.id));
  if (!libres.length) return { actuales: [], previas: [] };

  const activas = libres.filter((planta) => planta.estado !== "finalizada");
  const finalizadas = libres.filter((planta) => planta.estado === "finalizada");

  if (!activas.length) {
    return { actuales: finalizadas, previas: [] };
  }

  const iniciosActivos = activas
    .map((planta) => String(planta.fecha_inicio || "").slice(0, 10))
    .filter((fecha) => fechaValida(fecha))
    .sort();
  const inicioActual = iniciosActivos[0] || "";
  if (!inicioActual) return { actuales: [], previas: [] };

  const previas = finalizadas.filter((planta) => {
    const fin = fechaFinPlanta(historialPorPlanta[planta.id] || []);
    const inicio = String(planta.fecha_inicio || "").slice(0, 10);
    if (!fin) return false;
    if (fin < inicioActual) return true;
    return fin <= inicioActual && fechaValida(inicio) && inicio < inicioActual;
  });

  return { actuales: [], previas };
}

export function periodoCultivo({ fechaInicio, fechaFin } = {}) {
  const inicio = fechaValida(fechaInicio) ? fechaInicio : "";
  const fin = fechaValida(fechaFin) ? fechaFin : "";
  return { inicio, fin };
}

export function duracionDias(fechaInicio, fechaFin) {
  if (!fechaValida(fechaInicio) || !fechaValida(fechaFin)) return null;
  const dias = diasEntre(fechaInicio, fechaFin);
  return Number.isFinite(dias) && dias >= 0 ? dias : null;
}

export function registroEnPeriodo(fechaEvento, fechaInicio, fechaFin) {
  const dia = diaArgentina(fechaEvento);
  if (!dia) return false;
  if (fechaValida(fechaInicio) && dia < fechaInicio) return false;
  if (fechaValida(fechaFin) && dia > fechaFin) return false;
  return true;
}

function plantasDelContexto(contexto = {}) {
  if (Array.isArray(contexto.plantas) && contexto.plantas.length) return contexto.plantas;
  return (contexto.plantaIds || []).filter(Boolean).map((planta_id) => ({ planta_id }));
}

function idsVivosDelCierre(plantas) {
  return new Set(
    (plantas || [])
      .map((planta) => planta?.planta_id || planta?.id)
      .filter(Boolean)
  );
}

function vinculoCoincideSnapshot(vinculo, plantas) {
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

export function registroPerteneceAlCierre(registro, contexto = {}) {
  if (!registro?.id) return false;
  if (!registroEnPeriodo(registro.fecha_evento, contexto.fechaInicio, contexto.fechaFin)) return false;
  if (registro.aplica_a === "ambiente") return false;

  const plantas = plantasDelContexto(contexto);
  const idsCierre = idsVivosDelCierre(plantas);
  const unidadId = contexto.unidadId || "";
  if (unidadId && registro.unidad_cultivo_id && registro.unidad_cultivo_id !== unidadId) {
    return false;
  }

  const vinculos = Array.isArray(registro.registro_plantas) ? registro.registro_plantas : [];
  if (!vinculos.length) return false;

  if (vinculos.some((fila) => fila?.planta_id && idsCierre.has(fila.planta_id))) {
    return true;
  }

  const historicos = vinculos.filter((fila) => !fila?.planta_id);
  if (!historicos.length) return false;
  return historicos.some((fila) => vinculoCoincideSnapshot(fila, plantas));
}

function clavesAccion(registro) {
  const claves = new Set();
  for (const accion of registro?.registro_acciones || []) {
    const clave = String(accion?.clave_nativa || "").trim().toLowerCase();
    if (clave) claves.add(clave);
  }
  return claves;
}

export function contarRegistrosCierre(registros, contexto) {
  const vistos = new Set();
  let riegos = 0;
  let fertilizaciones = 0;
  let podas = 0;
  let total = 0;

  for (const registro of registros || []) {
    if (!registro?.id || vistos.has(registro.id)) continue;
    if (!registroPerteneceAlCierre(registro, contexto)) continue;
    vistos.add(registro.id);
    total += 1;
    const claves = clavesAccion(registro);
    if ([...claves].some((clave) => ACCIONES_RIEGO.has(clave))) riegos += 1;
    if ([...claves].some((clave) => ACCIONES_FERTILIZACION.has(clave))) fertilizaciones += 1;
    if ([...claves].some((clave) => ACCIONES_PODA.has(clave))) podas += 1;
  }

  return { riegos, fertilizaciones, podas, total };
}

export function diasPorEtapa({ plantas = [], historialPorPlanta = {}, fechaInicio = "", fechaFin = "" } = {}) {
  const acumulado = new Map();
  const lista = Array.isArray(plantas) ? plantas : [];
  if (!lista.length) return [];

  for (const planta of lista) {
    const historial = historialPorPlanta[planta.planta_id || planta.id] || [];
    const porEtapa = new Map();
    for (const fila of historial) {
      const etapa = fila?.etapa;
      if (!esEtapa(etapa) || etapa === "finalizado") continue;
      const inicio = String(fila.fecha_inicio || "").slice(0, 10);
      if (!fechaValida(inicio)) continue;
      let fin = String(fila.fecha_fin || "").slice(0, 10);
      if (!fechaValida(fin)) fin = fechaValida(fechaFin) ? fechaFin : "";
      if (!fechaValida(fin)) continue;
      const desde = fechaValida(fechaInicio) && inicio < fechaInicio ? fechaInicio : inicio;
      const hasta = fechaValida(fechaFin) && fin > fechaFin ? fechaFin : fin;
      if (hasta < desde) continue;
      const dias = duracionDias(desde, hasta);
      if (dias == null) continue;
      porEtapa.set(etapa, (porEtapa.get(etapa) || 0) + dias);
    }
    for (const [etapa, dias] of porEtapa.entries()) {
      const actual = acumulado.get(etapa) || { suma: 0, plantas: 0 };
      actual.suma += dias;
      actual.plantas += 1;
      acumulado.set(etapa, actual);
    }
  }

  return [...acumulado.entries()]
    .map(([etapa, dato]) => ({
      etapa,
      etiqueta: etiquetaEtapa(etapa),
      dias: dato.plantas ? Math.round(dato.suma / dato.plantas) : null,
    }))
    .filter((item) => item.dias != null);
}

function textoLista(valores) {
  const unicos = [...new Set((valores || []).map((item) => String(item || "").trim()).filter(Boolean))];
  if (!unicos.length) return "";
  if (unicos.length <= 2) return unicos.join(" · ");
  return `${unicos.slice(0, 2).join(" · ")} +${unicos.length - 2}`;
}

export function nombreUnidadVisible(cierre, nombreActual = "", hayPosterior = false) {
  const actual = String(nombreActual || "").trim();
  const guardado = String(cierre?.nombre_unidad || cierre?.nombreUnidad || "").trim();
  if (hayPosterior) return guardado || actual;
  if (actual) return actual;
  return guardado;
}

export function etiquetaCultivoTerminado(cultivo) {
  const partes = [
    cultivo?.nombreUnidad || cultivo?.nombre_unidad,
    cultivo?.nombreEspacio || cultivo?.nombre_espacio,
    cultivo?.geneticas,
  ].filter(Boolean);
  const fechas = [cultivo?.fechaInicio || cultivo?.fecha_inicio, cultivo?.fechaFin || cultivo?.fecha_fin]
    .filter((fecha) => fechaValida(fecha))
    .join(" → ");
  if (fechas) partes.push(fechas);
  return partes.join(" · ") || "Cultivo terminado";
}

export function calcularIndicadoresCultivo({
  cierre,
  plantas = [],
  historialPorPlanta = {},
  registros = [],
} = {}) {
  const fechaInicio = String(cierre?.fecha_inicio || cierre?.fechaInicio || "").slice(0, 10);
  const fechaFin = String(cierre?.fecha_fin || cierre?.fechaFin || "").slice(0, 10);
  const cantidadPlantas = (plantas || []).length || null;
  const produccion =
    cierre?.produccion_gramos === null || cierre?.produccion_gramos === undefined || cierre?.produccion_gramos === ""
      ? null
      : Number(cierre.produccion_gramos);
  const produccionValida = Number.isFinite(produccion) ? produccion : null;
  const promedio =
    produccionValida != null && cantidadPlantas
      ? Math.round((produccionValida / cantidadPlantas) * 100) / 100
      : null;
  const conteos = contarRegistrosCierre(registros, {
    plantas,
    unidadId: cierre?.unidad_cultivo_id || cierre?.unidadId || "",
    fechaInicio,
    fechaFin,
  });
  const geneticas = textoLista((plantas || []).map((planta) => planta.genetica));
  const metodos = textoLista((plantas || []).map((planta) => planta.metodo));
  const tipoUnidad = etiquetaTipoUnidad(
    cierre?.tipo_unidad || cierre?.tipoUnidad,
    cierre?.tipo_personalizado || cierre?.tipoPersonalizado
  );

  return {
    id: cierre?.id || "",
    nombreUnidad: cierre?.nombre_unidad || cierre?.nombreUnidad || "",
    nombreEspacio: cierre?.nombre_espacio || cierre?.nombreEspacio || "",
    tipoUnidad,
    geneticas,
    metodos,
    fechaInicio: fechaValida(fechaInicio) ? fechaInicio : "",
    fechaFin: fechaValida(fechaFin) ? fechaFin : "",
    produccionGramos: produccionValida,
    observaciones: String(cierre?.observaciones || "").trim(),
    duracionDias: duracionDias(fechaInicio, fechaFin),
    cantidadPlantas,
    promedioPorPlanta: promedio,
    riegos: conteos.riegos,
    fertilizaciones: conteos.fertilizaciones,
    podas: conteos.podas,
    totalRegistros: conteos.total,
    etapas: diasPorEtapa({ plantas, historialPorPlanta, fechaInicio, fechaFin }),
    unidadId: cierre?.unidad_cultivo_id || cierre?.unidadId || "",
    espacioId: cierre?.espacio_id || cierre?.espacioId || "",
    fechaUltimoRegistro: fechaUltimoRegistroCultivo({
      registros,
      historialPorPlanta,
      plantas,
      fechaInicio,
      unidadId: cierre?.unidad_cultivo_id || cierre?.unidadId || "",
    }),
  };
}

export function diferenciaNumerica(valorA, valorB) {
  if (valorA == null || valorB == null || !Number.isFinite(valorA) || !Number.isFinite(valorB)) {
    return { absoluta: null, porcentual: null };
  }
  const absoluta = Math.round((valorB - valorA) * 100) / 100;
  if (valorA === 0) return { absoluta, porcentual: null };
  return { absoluta, porcentual: Math.round((absoluta / valorA) * 1000) / 10 };
}

function fraseDiferencia(valorA, valorB, { mas, menos, unidad, igual }) {
  const diff = diferenciaNumerica(valorA, valorB);
  if (diff.absoluta == null) return "";
  if (diff.absoluta === 0) return igual;
  const cantidad = Math.abs(diff.absoluta);
  const textoCantidad = Number.isInteger(cantidad) ? String(cantidad) : String(cantidad).replace(".", ",");
  const unidadTexto = unidad ? ` ${unidad}` : "";
  return diff.absoluta > 0 ? `${textoCantidad}${unidadTexto} ${mas}` : `${textoCantidad}${unidadTexto} ${menos}`;
}

export function resumenComparacion(cultivoA, cultivoB) {
  if (!cultivoA || !cultivoB) return "";
  const partes = [];

  const produccion = fraseDiferencia(cultivoA.produccionGramos, cultivoB.produccionGramos, {
    mas: "más",
    menos: "menos",
    unidad: "g",
    igual: "la misma producción",
  });
  if (produccion) {
    partes.push(
      produccion === "la misma producción"
        ? "registró la misma producción"
        : `produjo ${produccion}`
    );
  }

  const duracion = fraseDiferencia(cultivoA.duracionDias, cultivoB.duracionDias, {
    mas: "más",
    menos: "menos",
    unidad: "",
    igual: "la misma duración",
  });
  if (duracion) {
    if (duracion === "la misma duración") {
      partes.push("duró lo mismo");
    } else {
      const dias = Math.abs(diferenciaNumerica(cultivoA.duracionDias, cultivoB.duracionDias).absoluta);
      const etiqueta = dias === 1 ? "día" : "días";
      const sentido = cultivoB.duracionDias > cultivoA.duracionDias ? "más" : "menos";
      partes.push(`duró ${dias} ${etiqueta} ${sentido}`);
    }
  }

  const riegos = fraseDiferencia(cultivoA.riegos, cultivoB.riegos, {
    mas: "más",
    menos: "menos",
    unidad: "",
    igual: "los mismos riegos",
  });
  if (cultivoA.totalRegistros || cultivoB.totalRegistros || cultivoA.riegos || cultivoB.riegos) {
    if (riegos === "los mismos riegos") {
      partes.push("tuvo los mismos riegos registrados");
    } else if (riegos) {
      const cantidad = Math.abs(diferenciaNumerica(cultivoA.riegos, cultivoB.riegos).absoluta);
      const etiqueta = cantidad === 1 ? "riego registrado" : "riegos registrados";
      const sentido = cultivoB.riegos > cultivoA.riegos ? "más" : "menos";
      partes.push(`tuvo ${cantidad} ${etiqueta} ${sentido}`);
    }
  }

  if (!partes.length) {
    return "No hay suficientes datos para resumir diferencias de producción, duración o riegos.";
  }

  if (partes.length === 1) return `Tu segundo cultivo ${partes[0]}.`;
  if (partes.length === 2) return `Tu segundo cultivo ${partes[0]} y ${partes[1]}.`;
  return `Tu segundo cultivo ${partes[0]}, ${partes[1]} y ${partes[2]}.`;
}

export function textoIndicador(valor, unidad = "") {
  if (valor == null || valor === "") return SIN_DATOS;
  if (typeof valor === "number" && !Number.isFinite(valor)) return SIN_DATOS;
  const texto = typeof valor === "number" ? String(valor).replace(".", ",") : String(valor);
  return unidad ? `${texto} ${unidad}` : texto;
}

export function fechaMinimaFinalizacion({ fechaInicio = "", fechaUltimoRegistro = "" } = {}) {
  const candidatas = [fechaInicio, fechaUltimoRegistro]
    .map((fecha) => String(fecha || "").slice(0, 10))
    .filter((fecha) => fechaValida(fecha))
    .sort();
  return candidatas.at(-1) || "";
}

export function fechaUltimoRegistroCultivo({
  registros = [],
  historialPorPlanta = {},
  plantas = [],
  fechaInicio = "",
  unidadId = "",
} = {}) {
  const fechas = [];

  for (const registro of registros || []) {
    if (!registroPerteneceAlCierre(registro, { plantas, fechaInicio, fechaFin: "", unidadId })) continue;
    const dia = diaArgentina(registro.fecha_evento);
    if (fechaValida(dia)) fechas.push(dia);
  }

  for (const planta of plantas || []) {
    const inicioPlanta = String(planta?.fecha_inicio || planta?.fechaInicio || "").slice(0, 10);
    if (fechaValida(inicioPlanta)) fechas.push(inicioPlanta);
    const historial = historialPorPlanta[planta?.planta_id || planta?.id] || [];
    for (const fila of historial) {
      const inicio = String(fila?.fecha_inicio || "").slice(0, 10);
      const fin = String(fila?.fecha_fin || "").slice(0, 10);
      if (fechaValida(inicio)) fechas.push(inicio);
      if (fechaValida(fin)) fechas.push(fin);
    }
  }

  return fechas.sort().at(-1) || "";
}

export function validarResultadoCierre({
  fechaFin,
  produccion,
  observaciones,
  fechaInicio,
  fechaUltimoRegistro = "",
  fechaHoy = fechaHoyArgentina(),
} = {}) {
  const fecha = String(fechaFin || "").trim();
  if (!fechaValida(fecha)) return { error: "Seleccioná la fecha de finalización." };
  if (fechaValida(fechaHoy) && fecha > fechaHoy) {
    return { error: "La fecha de finalización no puede ser futura." };
  }
  if (fechaValida(fechaInicio) && fecha < fechaInicio) {
    return { error: "La fecha de finalización no puede ser anterior al inicio." };
  }
  const minima = fechaMinimaFinalizacion({ fechaInicio, fechaUltimoRegistro });
  if (fechaValida(minima) && fecha < minima) {
    return { error: "La fecha de finalización no puede ser anterior al último registro del cultivo." };
  }

  const crudo = String(produccion ?? "").trim().replace(",", ".");
  let gramos = null;
  if (crudo) {
    gramos = Number(crudo);
    if (!Number.isFinite(gramos) || gramos < 0) {
      return { error: "La producción tiene que ser un número mayor o igual a 0." };
    }
  }

  const nota = String(observaciones || "").trim();
  if (nota.length > 4000) return { error: "Las observaciones son demasiado largas." };

  return { error: "", fechaFin: fecha, produccionGramos: gramos, observaciones: nota };
}

export function proporcionBarra(valor, maximo) {
  if (valor == null || !Number.isFinite(valor) || valor < 0) return 0;
  if (!maximo || !Number.isFinite(maximo) || maximo <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((valor / maximo) * 1000) / 10));
}

const DEMO_COMPARACION = {
  a: { riegos: 100, podas: 5 },
  b: { riegos: 87, podas: 8 },
};

function cultivoDemoPrincipal(cultivoA, cultivoB) {
  const registrosA = cultivoA?.totalRegistros || 0;
  const registrosB = cultivoB?.totalRegistros || 0;
  if (registrosA !== registrosB) return registrosA > registrosB ? "a" : "b";
  return String(cultivoA?.id || "") <= String(cultivoB?.id || "") ? "a" : "b";
}

export function completarIndicadoresDemoComparacion(cultivo, lado) {
  if (!cultivo) return cultivo;
  const demo = lado === "b" ? DEMO_COMPARACION.b : DEMO_COMPARACION.a;
  return {
    ...cultivo,
    riegos: cultivo.riegos ? cultivo.riegos : demo.riegos,
    podas: cultivo.podas ? cultivo.podas : demo.podas,
  };
}

export function completarParDemoComparacion(cultivoA, cultivoB) {
  if (!cultivoA || !cultivoB) return [cultivoA, cultivoB];
  const principal = cultivoDemoPrincipal(cultivoA, cultivoB);
  return [
    completarIndicadoresDemoComparacion(cultivoA, principal === "a" ? "a" : "b"),
    completarIndicadoresDemoComparacion(cultivoB, principal === "b" ? "a" : "b"),
  ];
}
