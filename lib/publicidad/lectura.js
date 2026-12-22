import "server-only";

import { createClient } from "@supabase/supabase-js";
import { cache } from "react";

const RPC_CANDIDATOS = "listar_candidatos_publicidad";
const RPC_REFERENCIA = "referencia_pieza_publica";

function clienteLectura(env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return null;
  return createClient(url, clave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function migracion(error) {
  const codigo = String(error?.code || "");
  const mensaje = String(error?.message || "");
  return codigo === "PGRST202" || /could not find the function|schema cache/i.test(mensaje);
}

async function leerRpc(nombre, argumentos, env) {
  const supabase = clienteLectura(env);
  if (!supabase) return { ok: false, codigo: "no_disponible" };
  try {
    const { data, error } = await supabase.rpc(nombre, argumentos);
    if (error) return { ok: false, codigo: migracion(error) ? "migracion" : "error" };
    if (!data || data.ok !== true) return { ok: false, codigo: data?.codigo || "error" };
    return { ok: true, data };
  } catch {
    return { ok: false, codigo: "error" };
  }
}

export const leerCandidatosPublicidad = cache(async () => {
  const lectura = await leerRpc(RPC_CANDIDATOS, {}, process.env);
  if (!lectura.ok) return lectura;
  if (!Array.isArray(lectura.data.campanas) || !Array.isArray(lectura.data.bloqueos)) return { ok: false, codigo: "error" };
  return { ok: true, campanas: lectura.data.campanas, bloqueos: lectura.data.bloqueos };
});

export async function leerReferenciaPieza(piezaId) {
  const lectura = await leerRpc(RPC_REFERENCIA, { p_pieza: piezaId }, process.env);
  if (!lectura.ok) return lectura;
  return { ok: true, referencia: lectura.data };
}
