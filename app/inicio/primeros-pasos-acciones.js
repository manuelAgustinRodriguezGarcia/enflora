"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { funcionDeHitosAusente } from "@/lib/primeros-pasos/cargar";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";

export async function ocultarPrimerosPasos() {
  if (!configuracionLista()) {
    return { error: "Falta la configuración de Supabase." };
  }

  const user = await obtenerSesionRapida();
  if (!user) redirect("/ingreso");

  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("ocultar_primeros_pasos");

  if (error) {
    console.error("ocultar-primeros-pasos", error.code || "", error.message || "");
    if (funcionDeHitosAusente(error)) {
      return {
        error: "No se pudo guardar esa preferencia. Primeros pasos sigue visible hasta actualizar la base.",
      };
    }
    return { error: "No se pudo ocultar Primeros pasos." };
  }

  revalidatePath("/inicio");
  return { ok: true };
}
