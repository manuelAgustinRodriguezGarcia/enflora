import "server-only";

import { evaluarPrimerosPasos } from "@/lib/primeros-pasos/estado";

function textoError(error) {
  return `${error?.code || ""} ${error?.message || ""} ${error?.details || ""}`;
}

export function funcionDeHitosAusente(error) {
  return /PGRST202|42883|registrar_hitos_primeros_pasos|does not exist|schema cache/i.test(textoError(error));
}

function leerHitos(data) {
  const fila = Array.isArray(data) ? data[0] : data;
  if (!fila || typeof fila !== "object") return null;
  return {
    espacio: Boolean(fila.espacio),
    planta: Boolean(fila.planta),
    registro: Boolean(fila.registro),
    recordatorio: Boolean(fila.recordatorio),
    oculto: Boolean(fila.oculto),
  };
}

async function existe(supabase, tabla, filtro) {
  let consulta = supabase.from(tabla).select("id").limit(1);
  for (const [columna, valor] of filtro) consulta = consulta.eq(columna, valor);
  const { data, error } = await consulta;
  if (error) return { ok: false, existe: false };
  return { ok: true, existe: Boolean(data?.length) };
}

async function senalesEnVivo(supabase, usuarioId) {
  const [espacio, planta, registro, recordatorio] = await Promise.all([
    existe(supabase, "espacios", [["usuario_id", usuarioId]]),
    existe(supabase, "plantas", []),
    existe(supabase, "registros", [["usuario_id", usuarioId]]),
    existe(supabase, "tareas_programadas", [["usuario_id", usuarioId]]),
  ]);

  if (!espacio.ok || !planta.ok || !registro.ok || !recordatorio.ok) return null;

  return {
    espacio: espacio.existe,
    planta: planta.existe,
    registro: registro.existe,
    recordatorio: recordatorio.existe,
    oculto: false,
  };
}

async function contextoPlanta(supabase, usuarioId) {
  const { data: espacios, error } = await supabase
    .from("espacios")
    .select("id")
    .eq("usuario_id", usuarioId)
    .order("fecha_creacion", { ascending: true })
    .limit(1);

  if (error || !espacios?.length) return { espacioId: "", unidadId: "" };

  const espacioId = espacios[0].id;
  const { data: unidades } = await supabase
    .from("unidades_cultivo")
    .select("id")
    .eq("espacio_id", espacioId)
    .order("numero", { ascending: true })
    .limit(1);

  return { espacioId, unidadId: unidades?.[0]?.id || "" };
}

export async function cargarPrimerosPasos(supabase, usuarioId) {
  if (!usuarioId) return null;

  const { data, error } = await supabase.rpc("registrar_hitos_primeros_pasos");
  let hitos = null;
  let senales = null;
  let persistente = true;

  if (!error) {
    hitos = leerHitos(data);
  } else if (funcionDeHitosAusente(error)) {
    persistente = false;
    senales = await senalesEnVivo(supabase, usuarioId);
    if (!senales) return null;
  } else {
    console.error("primeros-pasos", error.code || "", error.message || "");
    return null;
  }

  const vista = evaluarPrimerosPasos({ hitos, senales });
  if (vista.oculto) return null;

  const planta = vista.tareas.find((tarea) => tarea.id === "planta");
  const contexto = planta && !planta.hecha ? await contextoPlanta(supabase, usuarioId) : {};
  const completa = evaluarPrimerosPasos({ hitos, senales, contexto });

  return { ...completa, persistente };
}
