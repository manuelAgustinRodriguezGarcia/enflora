import "server-only";

import { armarArbolAdn, esquemaEsquejesAusente } from "@/lib/esquejes-adn";
import { firmarRutas, SEGUNDOS_URL_MINIATURA } from "@/lib/fotos-servidor";

function rutaPlanta(espacioId, unidadId, plantaId) {
  if (!espacioId || !unidadId || !plantaId) return "";
  return `/cultivos/${espacioId}/unidades/${unidadId}/plantas/${plantaId}`;
}

export async function leerProcedenciaPlanta(supabase, plantaId) {
  const { data, error } = await supabase
    .from("procedencia_plantas")
    .select(
      "planta_id, planta_madre_id, adn_habilitado, generacion, fecha_procedencia, madre_nombre, madre_genetica, madre_fecha_inicio, madre_estado, madre_espacio_nombre, madre_unidad_nombre, linaje"
    )
    .eq("planta_id", plantaId)
    .maybeSingle();

  if (error) {
    if (esquemaEsquejesAusente(error)) return { ausente: true, procedencia: null, error: "" };
    return { ausente: false, procedencia: null, error: "No se pudo cargar la procedencia." };
  }
  return { ausente: false, procedencia: data || null, error: "" };
}

async function cargarPlantasVivas(supabase, ids) {
  const unicos = [...new Set((ids || []).filter(Boolean))];
  if (!unicos.length) return {};

  const { data, error } = await supabase
    .from("plantas")
    .select("id, nombre, genetica, fecha_inicio, estado, unidad_cultivo_id")
    .in("id", unicos);

  if (error || !data?.length) return {};

  const unidadIds = [...new Set(data.map((fila) => fila.unidad_cultivo_id).filter(Boolean))];
  const { data: unidades } = await supabase
    .from("unidades_cultivo")
    .select("id, nombre, espacio_id, espacios(nombre)")
    .in("id", unidadIds);

  const unidadPorId = new Map((unidades || []).map((unidad) => [unidad.id, unidad]));
  const vivas = {};
  for (const planta of data) {
    const unidad = unidadPorId.get(planta.unidad_cultivo_id);
    vivas[planta.id] = {
      ...planta,
      unidadId: unidad?.id || planta.unidad_cultivo_id,
      espacioId: unidad?.espacio_id || "",
      unidadNombre: unidad?.nombre || "",
      espacioNombre: unidad?.espacios?.nombre || "",
    };
  }
  return vivas;
}

async function cargarFotosRepresentativas(supabase, ids) {
  const unicos = [...new Set((ids || []).filter(Boolean))];
  if (!unicos.length) return {};

  const { data, error } = await supabase
    .from("registro_plantas")
    .select("planta_id, registros(fecha_evento, registro_fotos(ruta_miniatura, orden))")
    .in("planta_id", unicos);

  if (error || !data?.length) return {};

  const mejor = {};
  for (const fila of data) {
    const fotos = [...(fila.registros?.registro_fotos || [])].sort(
      (a, b) => (a.orden || 0) - (b.orden || 0)
    );
    const ruta = fotos[0]?.ruta_miniatura;
    if (!ruta) continue;
    const fecha = String(fila.registros?.fecha_evento || "");
    if (!mejor[fila.planta_id] || fecha > mejor[fila.planta_id].fecha) {
      mejor[fila.planta_id] = { fecha, ruta };
    }
  }

  const rutas = Object.values(mejor).map((item) => item.ruta);
  const urls = await firmarRutas(supabase, rutas, SEGUNDOS_URL_MINIATURA);
  const fotos = {};
  for (const [plantaId, item] of Object.entries(mejor)) {
    fotos[plantaId] = urls.get(item.ruta) || "";
  }
  return fotos;
}

export async function cargarArbolAdnCanabico(supabase, planta) {
  if (!planta?.id) return { arbol: [], procedencia: null, ausente: false };

  const lectura = await leerProcedenciaPlanta(supabase, planta.id);
  if (lectura.ausente || lectura.error || !lectura.procedencia?.adn_habilitado) {
    return { arbol: [], procedencia: lectura.procedencia, ausente: lectura.ausente };
  }

  const idsLinaje = (lectura.procedencia.linaje || []).map((item) => item?.planta_id).filter(Boolean);
  const ids = [...idsLinaje, planta.id];
  const [vivas, fotos] = await Promise.all([
    cargarPlantasVivas(supabase, ids),
    cargarFotosRepresentativas(supabase, ids),
  ]);

  const rutas = {};
  for (const viva of Object.values(vivas)) {
    rutas[viva.id] = rutaPlanta(viva.espacioId, viva.unidadId, viva.id);
  }

  const plantaActual = {
    ...planta,
    espacioId: vivas[planta.id]?.espacioId || planta.espacioId,
    unidadId: vivas[planta.id]?.unidadId || planta.unidad_cultivo_id,
    espacioNombre: vivas[planta.id]?.espacioNombre || planta.espacioNombre,
    unidadNombre: vivas[planta.id]?.unidadNombre || planta.unidadNombre,
  };

  return {
    arbol: armarArbolAdn({
      procedencia: lectura.procedencia,
      plantaActual,
      vivas,
      fotos,
      rutas,
    }),
    procedencia: lectura.procedencia,
    ausente: false,
  };
}

export async function cargarEspaciosParaEsqueje(supabase) {
  const [{ data: espacios, error: errorEspacios }, { data: unidades, error: errorUnidades }] = await Promise.all([
    supabase.from("espacios").select("id, nombre, tipo").order("fecha_creacion", { ascending: true }),
    supabase
      .from("unidades_cultivo")
      .select("id, nombre, tipo, tipo_personalizado, espacio_id, numero")
      .order("numero", { ascending: true }),
  ]);

  if (errorEspacios || errorUnidades) {
    return { error: "No se pudieron cargar los espacios.", espacios: [], unidades: [] };
  }

  return { error: "", espacios: espacios || [], unidades: unidades || [] };
}
