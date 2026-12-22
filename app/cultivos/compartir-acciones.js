"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  enlaceVigente,
  leerConfiguracion,
  normalizarVigencia,
  rutaPublicaCompartir,
} from "@/lib/compartir-cultivo";
import { cifrarTokenCompartir, generarTokenCompartir, hashTokenCompartir } from "@/lib/compartir-cultivo-cripto";
import { permitirSolicitudCompartir } from "@/lib/compartir-cultivo-limites";
import {
  cargarContextoCompartir,
  esquemaCompartirAusente,
  leerEnlaceActivo,
  parametrosCrearEnlace,
  parametrosEnlaceAutomatico,
  prepararCompartirCultivo,
} from "@/lib/compartir-cultivo-servicio";
import { esUuid } from "@/lib/historial-registros";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";

async function sesion() {
  if (!configuracionLista()) return { error: "Falta la configuración de Supabase." };
  const supabase = await crearClienteServidor();
  const user = await obtenerSesionRapida();
  if (!user) redirect("/ingreso");
  if (!permitirSolicitudCompartir("gestion", user.id)) {
    return { error: "Hay demasiados intentos. Esperá un momento." };
  }
  return { supabase, user };
}

function destinoDesde(datos = {}) {
  const unidadId = String(datos.unidadId || datos.unidad_id || "").trim();
  const cierreId = String(datos.cierreId || datos.cierre_id || "").trim();
  return {
    unidadId: esUuid(unidadId) ? unidadId : "",
    cierreId: esUuid(cierreId) ? cierreId : "",
  };
}

function configDesde(datos = {}) {
  return leerConfiguracion({
    mostrarNombre: datos.mostrarNombre,
    mostrarFotos: datos.mostrarFotos,
    mostrarDias: datos.mostrarDias,
    mostrarEtapa: datos.mostrarEtapa,
    mostrarPlantas: datos.mostrarPlantas,
    mostrarGeneticas: datos.mostrarGeneticas,
    mostrarRiegos: datos.mostrarRiegos,
    mostrarFertilizaciones: datos.mostrarFertilizaciones,
    mostrarPodas: datos.mostrarPodas,
    mostrarProduccion: datos.mostrarProduccion,
  });
}

async function urlAbsoluta(ruta) {
  const cabeceras = await headers();
  const host = cabeceras.get("x-forwarded-host") || cabeceras.get("host") || "";
  const proto = cabeceras.get("x-forwarded-proto") || "http";
  if (!host) return ruta;
  return `${proto}://${host}${ruta}`;
}

function tokensNuevos() {
  const token = generarTokenCompartir();
  const tokenHash = hashTokenCompartir(token);
  const tokenCifrado = cifrarTokenCompartir(token);
  if (!tokenHash || !tokenCifrado) return null;
  return { token, tokenHash, tokenCifrado };
}

async function urlDesdePanel(panel) {
  if (!panel?.enlace?.url) return "";
  if (panel.enlace.url.startsWith("http")) return panel.enlace.url;
  return urlAbsoluta(panel.enlace.url);
}

export async function cargarPanelCompartir(datos) {
  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };
  const destino = destinoDesde(datos);
  if (!destino.unidadId && !destino.cierreId) return { error: "No se encontró el cultivo." };
  return prepararCompartirCultivo(acceso.supabase, acceso.user.id, destino);
}

export async function obtenerEnlaceCompartir(datos) {
  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };

  const destino = destinoDesde(datos);
  if (!destino.unidadId && !destino.cierreId) return { error: "No se encontró el cultivo." };

  const panel = await prepararCompartirCultivo(acceso.supabase, acceso.user.id, destino);
  if (panel.error) return { error: panel.error, esquemaAusente: Boolean(panel.esquemaAusente) };
  if (panel.esquemaAusente) {
    return { error: "Falta aplicar la actualización para compartir cultivos.", esquemaAusente: true };
  }
  if (panel.enlace?.url) {
    return {
      error: "",
      id: panel.enlace.id,
      url: await urlDesdePanel(panel),
      unidadId: panel.unidadId,
      cierreId: panel.cierreId,
    };
  }
  if (panel.enlace && !panel.enlace.tokenDisponible) {
    return { error: "No se pudo recuperar el enlace actual." };
  }

  const contexto = await cargarContextoCompartir(acceso.supabase, acceso.user.id, destino);
  if (contexto.error) return { error: contexto.error };
  if (contexto.requiereSeleccion) return { error: "No se pudo determinar la generación del cultivo." };
  if (!contexto.generacionInicio) return { error: "No se pudo determinar la generación del cultivo." };

  const tokens = tokensNuevos();
  if (!tokens) {
    return { error: "No se pudo generar el enlace. Falta ENFLORA_COMPARTIR_CLAVE en el servidor." };
  }

  const { error } = await acceso.supabase.rpc(
    "asegurar_enlace_compartir_cultivo",
    parametrosEnlaceAutomatico({
      contexto,
      tokenHash: tokens.tokenHash,
      tokenCifrado: tokens.tokenCifrado,
    })
  );
  if (error) {
    if (esquemaCompartirAusente(error)) {
      return { error: "Falta aplicar la actualización para compartir cultivos.", esquemaAusente: true };
    }
    return { error: "No se pudo generar el enlace." };
  }

  const recarga = await prepararCompartirCultivo(acceso.supabase, acceso.user.id, destino);
  if (recarga.error) return { error: recarga.error };
  if (!recarga.enlace?.url) {
    return { error: "No se pudo recuperar el enlace actual." };
  }

  revalidatePath("/cultivos");
  return {
    error: "",
    id: recarga.enlace.id,
    url: await urlDesdePanel(recarga),
    unidadId: recarga.unidadId,
    cierreId: recarga.cierreId,
  };
}

export async function generarEnlaceCompartir(datos) {
  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };

  const destino = destinoDesde(datos);
  const contexto = await cargarContextoCompartir(acceso.supabase, acceso.user.id, destino);
  if (contexto.error) return { error: contexto.error };
  if (contexto.requiereSeleccion) return { error: "Elegí qué generación querés compartir." };
  if (!contexto.generacionInicio) return { error: "No se pudo determinar la generación del cultivo." };

  const tokens = tokensNuevos();
  if (!tokens) {
    return { error: "No se pudo generar el enlace. Falta ENFLORA_COMPARTIR_CLAVE en el servidor." };
  }

  const parametros = parametrosCrearEnlace({
    contexto,
    config: configDesde(datos),
    nombre: datos.nombre,
    vigenciaHoras: datos.vigenciaHoras == null ? null : normalizarVigencia(datos.vigenciaHoras),
    fotoIds: datos.fotoIds,
    tokenHash: tokens.tokenHash,
    tokenCifrado: tokens.tokenCifrado,
  });

  const { data, error } = await acceso.supabase.rpc("crear_enlace_compartir_cultivo", parametros);
  if (error) {
    if (esquemaCompartirAusente(error)) {
      return { error: "Falta aplicar la actualización para compartir cultivos." };
    }
    return { error: "No se pudo generar el enlace." };
  }

  revalidatePath("/cultivos");
  const ruta = rutaPublicaCompartir(tokens.token);
  return {
    error: "",
    id: data,
    token: tokens.token,
    url: await urlAbsoluta(ruta),
    ruta,
  };
}

export async function actualizarContenidoCompartir(datos) {
  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };

  const compartirId = String(datos.compartirId || "").trim();
  if (!esUuid(compartirId)) return { error: "No se encontró el enlace." };

  const destino = destinoDesde(datos);
  const contexto = await cargarContextoCompartir(acceso.supabase, acceso.user.id, destino);
  if (contexto.error) return { error: contexto.error };
  if (contexto.requiereSeleccion) return { error: "Elegí qué generación querés compartir." };

  const config = configDesde(datos);
  const parametros = parametrosCrearEnlace({
    contexto,
    config,
    nombre: datos.nombre,
    vigenciaHoras: datos.vigenciaHoras,
    fotoIds: datos.fotoIds,
    tokenHash: "0".repeat(64),
    tokenCifrado: "xxxxxxxxxxxxxxxx",
  });

  const { error } = await acceso.supabase.rpc("actualizar_contenido_compartir_cultivo", {
    p_compartir_id: compartirId,
    p_nombre: parametros.p_nombre,
    p_mostrar_nombre: parametros.p_mostrar_nombre,
    p_mostrar_fotos: parametros.p_mostrar_fotos,
    p_mostrar_dias: parametros.p_mostrar_dias,
    p_mostrar_etapa: parametros.p_mostrar_etapa,
    p_mostrar_plantas: parametros.p_mostrar_plantas,
    p_mostrar_geneticas: parametros.p_mostrar_geneticas,
    p_mostrar_riegos: parametros.p_mostrar_riegos,
    p_mostrar_fertilizaciones: parametros.p_mostrar_fertilizaciones,
    p_mostrar_podas: parametros.p_mostrar_podas,
    p_mostrar_produccion: parametros.p_mostrar_produccion,
    p_contenido: parametros.p_contenido,
    p_foto_ids: parametros.p_foto_ids,
  });

  if (error) {
    if (esquemaCompartirAusente(error)) {
      return { error: "Falta aplicar la actualización para compartir cultivos." };
    }
    return { error: error.message || "No se pudo actualizar el contenido." };
  }

  revalidatePath("/cultivos");
  return { error: "" };
}

async function enlaceActivoDelCultivo(supabase, usuarioId, destino) {
  const contexto = await cargarContextoCompartir(supabase, usuarioId, destino);
  if (contexto.error) return { error: contexto.error };
  if (contexto.requiereSeleccion || !contexto.generacionInicio) {
    return { error: "No se pudo determinar la generación del cultivo." };
  }
  const activo = await leerEnlaceActivo(supabase, usuarioId, {
    unidadId: contexto.unidadId,
    cierreId: contexto.cierreId,
    generacionInicio: contexto.generacionInicio,
  });
  if (activo.error && esquemaCompartirAusente(activo.error)) {
    return { error: "Falta aplicar la actualización para compartir cultivos.", esquemaAusente: true };
  }
  if (activo.error) return { error: "No se pudo leer el enlace actual." };
  const enlace = activo.enlace && enlaceVigente(activo.enlace) ? activo.enlace : null;
  return { error: "", contexto, enlace };
}

export async function revocarEnlaceCompartir(datos) {
  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };
  const compartirId = String(datos.compartirId || "").trim();
  if (!esUuid(compartirId)) return { error: "No se encontró el enlace." };

  const { error } = await acceso.supabase.rpc("revocar_enlace_compartir_cultivo", {
    p_compartir_id: compartirId,
  });
  if (error) {
    if (esquemaCompartirAusente(error)) {
      return { error: "Falta aplicar la actualización para compartir cultivos." };
    }
    return { error: "No se pudo revocar el enlace." };
  }
  revalidatePath("/cultivos");
  return { error: "" };
}

export async function revocarEnlaceCompartirCultivo(datos) {
  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };
  const destino = destinoDesde(datos);
  if (!destino.unidadId && !destino.cierreId) return { error: "No se encontró el cultivo." };

  const actual = await enlaceActivoDelCultivo(acceso.supabase, acceso.user.id, destino);
  if (actual.error) return { error: actual.error, esquemaAusente: Boolean(actual.esquemaAusente) };
  if (!actual.enlace) return { error: "No hay un enlace activo para revocar." };

  const { error } = await acceso.supabase.rpc("revocar_enlace_compartir_cultivo", {
    p_compartir_id: actual.enlace.id,
  });
  if (error) {
    if (esquemaCompartirAusente(error)) {
      return { error: "Falta aplicar la actualización para compartir cultivos." };
    }
    return { error: "No se pudo revocar el enlace." };
  }
  revalidatePath("/cultivos");
  return { error: "" };
}

export async function regenerarEnlaceCompartir(datos) {
  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };
  const compartirId = String(datos.compartirId || "").trim();
  if (!esUuid(compartirId)) return { error: "No se encontró el enlace." };

  const tokens = tokensNuevos();
  if (!tokens) {
    return { error: "No se pudo generar el enlace. Falta ENFLORA_COMPARTIR_CLAVE en el servidor." };
  }

  const vigencia =
    datos.vigenciaHoras == null || datos.vigenciaHoras === ""
      ? null
      : normalizarVigencia(datos.vigenciaHoras);

  const { data, error } = await acceso.supabase.rpc("regenerar_enlace_compartir_cultivo", {
    p_compartir_id: compartirId,
    p_token_hash: tokens.tokenHash,
    p_token_cifrado: tokens.tokenCifrado,
    p_vigencia_horas: vigencia,
  });
  if (error) {
    if (esquemaCompartirAusente(error)) {
      return { error: "Falta aplicar la actualización para compartir cultivos." };
    }
    return { error: "No se pudo generar un enlace nuevo." };
  }

  revalidatePath("/cultivos");
  const ruta = rutaPublicaCompartir(tokens.token);
  return { error: "", id: data, token: tokens.token, url: await urlAbsoluta(ruta), ruta };
}

export async function regenerarEnlaceCompartirCultivo(datos) {
  const acceso = await sesion();
  if (acceso.error) return { error: acceso.error };
  const destino = destinoDesde(datos);
  if (!destino.unidadId && !destino.cierreId) return { error: "No se encontró el cultivo." };

  const actual = await enlaceActivoDelCultivo(acceso.supabase, acceso.user.id, destino);
  if (actual.error) return { error: actual.error, esquemaAusente: Boolean(actual.esquemaAusente) };
  if (!actual.enlace) {
    const tokens = tokensNuevos();
    if (!tokens) {
      return { error: "No se pudo generar el enlace. Falta ENFLORA_COMPARTIR_CLAVE en el servidor." };
    }
    const { error } = await acceso.supabase.rpc(
      "asegurar_enlace_compartir_cultivo",
      parametrosEnlaceAutomatico({
        contexto: actual.contexto,
        tokenHash: tokens.tokenHash,
        tokenCifrado: tokens.tokenCifrado,
      })
    );
    if (error) {
      if (esquemaCompartirAusente(error)) {
        return { error: "Falta aplicar la actualización para compartir cultivos." };
      }
      return { error: "No se pudo generar el enlace." };
    }
    revalidatePath("/cultivos");
    const ruta = rutaPublicaCompartir(tokens.token);
    return { error: "", url: await urlAbsoluta(ruta), ruta };
  }

  const tokens = tokensNuevos();
  if (!tokens) {
    return { error: "No se pudo generar el enlace. Falta ENFLORA_COMPARTIR_CLAVE en el servidor." };
  }

  const { data, error } = await acceso.supabase.rpc("regenerar_enlace_compartir_cultivo", {
    p_compartir_id: actual.enlace.id,
    p_token_hash: tokens.tokenHash,
    p_token_cifrado: tokens.tokenCifrado,
    p_vigencia_horas: null,
  });
  if (error) {
    if (esquemaCompartirAusente(error)) {
      return { error: "Falta aplicar la actualización para compartir cultivos." };
    }
    return { error: "No se pudo generar un enlace nuevo." };
  }

  revalidatePath("/cultivos");
  const ruta = rutaPublicaCompartir(tokens.token);
  return { error: "", id: data, url: await urlAbsoluta(ruta), ruta };
}
