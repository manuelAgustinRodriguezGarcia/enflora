export const TAREAS_PRIMEROS_PASOS = Object.freeze([
  Object.freeze({ id: "espacio", titulo: "Creá tu primer espacio de cultivo" }),
  Object.freeze({ id: "planta", titulo: "Creá tus plantas dentro del espacio creado" }),
  Object.freeze({ id: "registro", titulo: "Creá tu primer registro sobre tu cultivo" }),
  Object.freeze({ id: "recordatorio", titulo: "Creá un recordatorio de prueba" }),
]);

const IDS = TAREAS_PRIMEROS_PASOS.map((tarea) => tarea.id);

export function destinoTarea(id, contexto = {}) {
  const espacioId = String(contexto.espacioId || "").trim();
  const unidadId = String(contexto.unidadId || "").trim();

  switch (id) {
    case "espacio":
      return "/cultivos/nuevo";
    case "planta":
      if (!espacioId) return "/cultivos/nuevo";
      if (!unidadId) return `/cultivos/${espacioId}/unidades/nueva`;
      return `/cultivos/${espacioId}/unidades/${unidadId}`;
    case "registro":
      return "/registros";
    case "recordatorio":
      return "/calendario?nueva=1&prueba=1";
    default: {
      const pendiente = id;
      throw new Error(`Tarea de primeros pasos no contemplada: ${pendiente}`);
    }
  }
}

function hecho(hitos, senales, id) {
  return Boolean(hitos?.[id]) || Boolean(senales?.[id]);
}

export function evaluarPrimerosPasos({ hitos = null, senales = null, contexto = null } = {}) {
  const hechos = {
    espacio: hecho(hitos, senales, "espacio"),
    planta: hecho(hitos, senales, "planta"),
    registro: hecho(hitos, senales, "registro"),
    recordatorio: hecho(hitos, senales, "recordatorio"),
  };
  const completadas = IDS.filter((id) => hechos[id]).length;
  const porcentaje = completadas * 25;

  return {
    oculto: Boolean(hitos?.oculto),
    completo: completadas === IDS.length,
    completadas,
    total: IDS.length,
    porcentaje,
    contador: `${completadas} de ${IDS.length} tareas`,
    tareas: TAREAS_PRIMEROS_PASOS.map((tarea) => {
      const lista = hechos[tarea.id];
      return {
        id: tarea.id,
        titulo: tarea.titulo,
        hecha: lista,
        porcentaje: lista ? 100 : 0,
        href: lista ? "" : destinoTarea(tarea.id, contexto || {}),
      };
    }),
  };
}
