import "server-only";

import { createClient } from "@supabase/supabase-js";
import { rutaAlmacenPublicidadValida } from "@/lib/publicidad/comercio-imagenes";
import { BUCKET_PUBLICIDAD } from "@/lib/publicidad/reglas";

export const SEGUNDOS_LECTURA_PUBLICIDAD = 60 * 60;

export function crearFirmadorPublicidad(env = process.env, crear = createClient) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return async () => ({ ok: false });
  const supabase = crear(url, clave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return async function firmar(ruta) {
    if (!rutaAlmacenPublicidadValida(ruta)) return { ok: false };
    const { data, error } = await supabase.storage.from(BUCKET_PUBLICIDAD).createSignedUrl(ruta, SEGUNDOS_LECTURA_PUBLICIDAD);
    if (error || typeof data?.signedUrl !== "string" || !data.signedUrl.startsWith("https://")) return { ok: false };
    return { ok: true, url: data.signedUrl, expiraEn: Date.now() + SEGUNDOS_LECTURA_PUBLICIDAD * 1000 };
  };
}
