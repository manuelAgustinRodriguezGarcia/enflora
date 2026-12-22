import "server-only";

import { diaArgentina } from "@/lib/admin/partners-reglas";
import { leerAmbientePagos } from "@/lib/pagos/ambiente";
import { licenciaHabilita } from "@/lib/pagos/cobertura";
import { consultarPlusActivo } from "@/lib/pagos/plus/leer-plus-activo";
import { audienciaDesdeHechos, audienciaIndeterminada } from "@/lib/publicidad/espacios";

async function licenciaDeCuenta(supabase, usuarioId) {
  const lectura = leerAmbientePagos();
  if (!lectura.ok) return { vigente: false, conocida: false };
  const { data: licencias, error } = await supabase
    .from("licencias_cultivo")
    .select("ciclo_cultivo_id, pago_id, estado, usuario_id")
    .eq("usuario_id", usuarioId)
    .eq("estado", "activa")
    .limit(20);
  if (error) return { vigente: false, conocida: false };
  if (!licencias?.length) return { vigente: false, conocida: true };
  const pagoIds = [...new Set(licencias.map((licencia) => licencia.pago_id).filter(Boolean))];
  if (!pagoIds.length) return { vigente: false, conocida: true };
  const { data: pagos, error: errorPagos } = await supabase
    .from("pagos")
    .select("id, estado, ambiente, usuario_id, ciclo_cultivo_id")
    .in("id", pagoIds);
  if (errorPagos || !pagos) return { vigente: false, conocida: false };
  const pagosPorId = new Map(pagos.map((pago) => [pago.id, pago]));
  const vigente = licencias.some((licencia) =>
    licenciaHabilita({
      licencia,
      pago: pagosPorId.get(licencia.pago_id),
      ambiente: lectura.ambiente,
      usuarioId,
    }),
  );
  return { vigente, conocida: true };
}

export async function leerAudienciaPublicidad(supabase, usuarioId, ahora = new Date()) {
  if (!supabase || !usuarioId) return audienciaIndeterminada();
  let plusActivo = null;
  let licenciaVigente = null;
  try {
    const plus = await consultarPlusActivo(supabase, usuarioId, process.env, ahora);
    plusActivo = plus.dbDisponible === true ? plus.activo === true : null;
  } catch {
    plusActivo = null;
  }
  try {
    const licencia = await licenciaDeCuenta(supabase, usuarioId);
    licenciaVigente = licencia.conocida ? licencia.vigente === true : null;
  } catch {
    licenciaVigente = null;
  }
  return audienciaDesdeHechos({ plusActivo, licenciaVigente });
}

export async function leerMarcasIntersticial(supabase) {
  const vacio = { disponible: false, cuenta: null, campanas: new Map() };
  if (!supabase) return vacio;
  try {
    const { data, error } = await supabase.rpc("leer_marcas_intersticial");
    if (error || !data || data.ok !== true) return vacio;
    const campanas = new Map();
    for (const marca of Array.isArray(data.campanas) ? data.campanas : []) {
      if (marca?.campana_id && marca.impresion_en) campanas.set(marca.campana_id, { impresion_en: marca.impresion_en });
    }
    return {
      disponible: true,
      cuenta: typeof data.cuenta === "string" ? data.cuenta : null,
      campanas,
    };
  } catch {
    return vacio;
  }
}

export async function leerMarcasModal(supabase, usuarioId) {
  const marcas = new Map();
  if (!supabase || !usuarioId) return marcas;
  const { data, error } = await supabase
    .from("partners_frecuencia")
    .select("campana_id, impresion_en, cierre_en")
    .eq("usuario_id", usuarioId);
  if (error || !Array.isArray(data)) return marcas;
  for (const marca of data) {
    if (marca?.campana_id) marcas.set(marca.campana_id, marca);
  }
  return marcas;
}

export function hoyPublicidad(ahora = new Date()) {
  return diaArgentina(ahora);
}
