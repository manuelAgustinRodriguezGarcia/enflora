import "server-only";

import { createClient } from "@supabase/supabase-js";
import {
  armarContenidoCompartido,
  configuracionCompletaCompartir,
  contenidoPublico,
  enlaceVigente,
  filtrarFotosGeneracion,
  fotoPerteneceAGeneracion,
  inicioGeneracion,
  leerConfiguracion,
  normalizarFotoIds,
  normalizarNombreCompartir,
  plantasDeGeneracionActual,
} from "@/lib/compartir-cultivo";
import { descifrarTokenCompartir } from "@/lib/compartir-cultivo-cripto";
import { sanitizarImagenCompartida } from "@/lib/compartir-cultivo-imagen";
import { nombreUnidadVisible } from "@/lib/comparacion-cultivos";
import { cierreTieneGeneracionPosterior } from "@/lib/generaciones-cultivo";
import { fechaValida } from "@/lib/etapas";
import { BUCKET_FOTOS, rutaFotoValida, rutaPerteneceAUsuario } from "@/lib/fotos";
import { firmarRutas } from "@/lib/fotos-servidor";
import { esUuid, rangoDiaArgentina } from "@/lib/historial-registros";

const TAMANO_PAGINA = 500;

function faltaEsquema(error) {
  const texto = `${error?.code || ""} ${error?.message || ""} ${error?.details || ""}`;
  return /42P01|PGRST205|PGRST202|42883|compartir_cultivo|crear_enlace_compartir_cultivo|asegurar_enlace_compartir_cultivo/i.test(
    texto
  );
}

export function esquemaCompartirAusente(error) {
  return faltaEsquema(error);
}

export function crearClienteServicioCompartir(env = process.env, crear = createClient) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return null;
  return crear(url, clave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function leerUnidadPropia(supabase, usuarioId, unidadId) {
  if (!esUuid(unidadId)) return null;
  const { data: unidad } = await supabase
    .from("unidades_cultivo")
    .select("id, nombre, espacio_id, tipo, tipo_personalizado")
    .eq("id", unidadId)
    .maybeSingle();
  if (!unidad) return null;
  const { data: espacio } = await supabase
    .from("espacios")
    .select("id, usuario_id, nombre")
    .eq("id", unidad.espacio_id)
    .maybeSingle();
  if (!espacio || espacio.usuario_id !== usuarioId) return null;
  return { unidad, espacio };
}

async function leerPlantasUnidad(supabase, unidadId) {
  const { data, error } = await supabase
    .from("plantas")
    .select("id, nombre, genetica, metodo, etapa, fecha_inicio, estado, numero")
    .eq("unidad_cultivo_id", unidadId)
    .order("numero", { ascending: true });
  if (error) return [];
  return data || [];
}

async function leerCierrePropio(supabase, usuarioId, cierreId) {
  if (!esUuid(cierreId)) return null;
  const { data } = await supabase
    .from("cierres_cultivo")
    .select(
      "id, usuario_id, espacio_id, unidad_cultivo_id, nombre_espacio, nombre_unidad, fecha_inicio, fecha_fin, produccion_gramos"
    )
    .eq("id", cierreId)
    .eq("usuario_id", usuarioId)
    .maybeSingle();
  if (!data || data.usuario_id !== usuarioId) return null;
  return data;
}

async function leerPlantasCierre(supabase, cierreId) {
  const { data } = await supabase
    .from("cierre_cultivo_plantas")
    .select("planta_id, nombre_planta, numero_planta, genetica, metodo, fecha_inicio")
    .eq("cierre_id", cierreId);
  return (data || []).map((fila) => ({
    id: fila.planta_id,
    planta_id: fila.planta_id,
    nombre: fila.nombre_planta,
    nombre_planta: fila.nombre_planta,
    numero: fila.numero_planta,
    numero_planta: fila.numero_planta,
    genetica: fila.genetica,
    metodo: fila.metodo,
    fecha_inicio: fila.fecha_inicio,
    etapa: "finalizado",
    estado: "finalizada",
  }));
}

async function leerRegistrosUnidad(supabase, { unidadId, fechaInicio, fechaFin }) {
  if (!unidadId) return [];
  const inicio = fechaValida(fechaInicio) ? rangoDiaArgentina(fechaInicio)?.desde : null;
  const fin = fechaValida(fechaFin) ? rangoDiaArgentina(fechaFin)?.hasta : null;
  const acumulado = [];
  let desde = 0;
  while (desde < 8000) {
    let consulta = supabase
      .from("registros")
      .select(
        `
        id,
        alcance,
        aplica_a,
        unidad_cultivo_id,
        fecha_evento,
        registro_plantas ( planta_id, nombre_planta, numero_planta ),
        registro_acciones ( clave_nativa, origen ),
        registro_fotos ( id, ruta_miniatura, orden )
      `
      )
      .eq("unidad_cultivo_id", unidadId)
      .order("fecha_evento", { ascending: true })
      .range(desde, desde + TAMANO_PAGINA - 1);
    if (inicio) consulta = consulta.gte("fecha_evento", inicio);
    if (fin) consulta = consulta.lte("fecha_evento", fin);
    const { data, error } = await consulta;
    if (error) break;
    const filas = data || [];
    acumulado.push(...filas);
    if (filas.length < TAMANO_PAGINA) break;
    desde += TAMANO_PAGINA;
  }
  return acumulado;
}

function fotosDeRegistros(registros, contexto) {
  const fotos = [];
  for (const registro of registros || []) {
    const ordenadas = [...(registro.registro_fotos || [])].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
    for (const foto of ordenadas) {
      fotos.push({
        id: foto.id,
        registro_id: registro.id,
        fecha_evento: registro.fecha_evento,
        aplica_a: registro.aplica_a,
        alcance: registro.alcance,
        unidad_cultivo_id: registro.unidad_cultivo_id,
        registro_plantas: registro.registro_plantas || [],
        ruta_miniatura: foto.ruta_miniatura,
        orden: foto.orden ?? 0,
      });
    }
  }
  return filtrarFotosGeneracion(fotos, contexto).sort((a, b) =>
    String(a.fecha_evento || "").localeCompare(String(b.fecha_evento || ""))
  );
}

export async function listarCierresDeUnidad(supabase, usuarioId, unidadId) {
  if (!usuarioId || !esUuid(unidadId)) return [];
  const { data, error } = await supabase
    .from("cierres_cultivo")
    .select("id, nombre_unidad, fecha_inicio, fecha_fin, produccion_gramos, unidad_cultivo_id")
    .eq("usuario_id", usuarioId)
    .eq("unidad_cultivo_id", unidadId)
    .order("fecha_inicio", { ascending: false });
  if (error) return [];
  return data || [];
}

async function contarPlantasCierres(supabase, cierreIds) {
  const ids = [...new Set((cierreIds || []).filter(Boolean))];
  const conteos = new Map();
  if (!ids.length) return conteos;
  const { data } = await supabase.from("cierre_cultivo_plantas").select("cierre_id").in("cierre_id", ids);
  for (const fila of data || []) {
    conteos.set(fila.cierre_id, (conteos.get(fila.cierre_id) || 0) + 1);
  }
  return conteos;
}

export async function listarOpcionesCompartir(supabase, usuarioId, { unidadId = "", cierreId = "" } = {}) {
  let unidad = unidadId;
  if (!unidad && cierreId) {
    const cierre = await leerCierrePropio(supabase, usuarioId, cierreId);
    unidad = cierre?.unidad_cultivo_id || "";
  }
  if (!unidad) return [];

  const propia = await leerUnidadPropia(supabase, usuarioId, unidad);
  if (!propia) return [];

  const plantasUnidad = await leerPlantasUnidad(supabase, propia.unidad.id);
  const actuales = plantasDeGeneracionActual(plantasUnidad);
  const hayActivas = plantasUnidad.some((planta) => planta.estado !== "finalizada");
  const cierres = await listarCierresDeUnidad(supabase, usuarioId, propia.unidad.id);
  const conteos = await contarPlantasCierres(
    supabase,
    cierres.map((cierre) => cierre.id)
  );

  const opciones = [];
  if (hayActivas && actuales.length) {
    opciones.push({
      clave: `activa:${propia.unidad.id}`,
      unidadId: propia.unidad.id,
      cierreId: "",
      nombre: propia.unidad.nombre,
      fechaInicio: inicioGeneracion(actuales),
      fechaFin: "",
      estado: "En curso",
      cantidadPlantas: actuales.length,
      terminado: false,
    });
  }

  for (const cierre of cierres) {
    const hayPosterior = cierreTieneGeneracionPosterior(cierre, {
      cierresUnidad: cierres,
      hayActivas,
    });
    opciones.push({
      clave: `cierre:${cierre.id}`,
      unidadId: propia.unidad.id,
      cierreId: cierre.id,
      nombre: nombreUnidadVisible(cierre, propia.unidad.nombre, hayPosterior),
      fechaInicio: cierre.fecha_inicio,
      fechaFin: cierre.fecha_fin || "",
      estado: "Terminada",
      cantidadPlantas: conteos.get(cierre.id) || 0,
      terminado: true,
    });
  }

  if (!opciones.length && actuales.length) {
    opciones.push({
      clave: `activa:${propia.unidad.id}`,
      unidadId: propia.unidad.id,
      cierreId: "",
      nombre: propia.unidad.nombre,
      fechaInicio: inicioGeneracion(actuales),
      fechaFin: "",
      estado: "En curso",
      cantidadPlantas: actuales.length,
      terminado: false,
    });
  }

  return opciones;
}

function opcionElegida(opciones, { unidadId = "", cierreId = "" } = {}) {
  if (cierreId) return opciones.find((opcion) => opcion.cierreId === cierreId) || null;
  if (opciones.length === 1) return opciones[0];
  const activa = opciones.find((opcion) => !opcion.terminado);
  if (activa && unidadId) return activa;
  return opciones[0] || null;
}

export async function cargarContextoCompartir(supabase, usuarioId, { unidadId = "", cierreId = "" } = {}) {
  if (!usuarioId) return { error: "Tenés que iniciar sesión.", esquemaAusente: false };

  const opciones = await listarOpcionesCompartir(supabase, usuarioId, { unidadId, cierreId });
  const elegida = opcionElegida(opciones, { unidadId, cierreId });
  if (!elegida) {
    if (opciones.length > 1) {
      return {
        error: "",
        esquemaAusente: false,
        requiereSeleccion: true,
        opciones,
        unidadId: unidadId || opciones[0]?.unidadId || "",
        cierreId: "",
      };
    }
    return { error: cierreId ? "No se encontró el cultivo terminado." : "No se encontró el cultivo.", esquemaAusente: false };
  }

  if (elegida.cierreId) {
    const cierre = await leerCierrePropio(supabase, usuarioId, elegida.cierreId);
    if (!cierre) return { error: "No se encontró el cultivo terminado.", esquemaAusente: false };
    const propiaCierre = cierre.unidad_cultivo_id
      ? await leerUnidadPropia(supabase, usuarioId, cierre.unidad_cultivo_id)
      : null;
    const cierresUnidad = cierre.unidad_cultivo_id
      ? await listarCierresDeUnidad(supabase, usuarioId, cierre.unidad_cultivo_id)
      : [];
    const plantasUnidadCierre = cierre.unidad_cultivo_id
      ? await leerPlantasUnidad(supabase, cierre.unidad_cultivo_id)
      : [];
    const hayPosterior = cierreTieneGeneracionPosterior(cierre, {
      cierresUnidad,
      hayActivas: plantasUnidadCierre.some((planta) => planta.estado !== "finalizada"),
    });
    const nombreUnidad = nombreUnidadVisible(cierre, propiaCierre?.unidad?.nombre, hayPosterior);
    const plantas = await leerPlantasCierre(supabase, cierre.id);
    const registros = await leerRegistrosUnidad(supabase, {
      unidadId: cierre.unidad_cultivo_id,
      fechaInicio: cierre.fecha_inicio,
      fechaFin: cierre.fecha_fin,
    });
    const contexto = {
      plantas,
      plantaIds: plantas.map((planta) => planta.id).filter(Boolean),
      unidadId: cierre.unidad_cultivo_id || "",
      fechaInicio: cierre.fecha_inicio,
      fechaFin: cierre.fecha_fin || "",
    };
    const fotos = fotosDeRegistros(registros, contexto);
    const contenido = armarContenidoCompartido({
      nombre: nombreUnidad,
      plantas,
      registros,
      fechaInicio: cierre.fecha_inicio,
      fechaFin: cierre.fecha_fin,
      produccionGramos: cierre.produccion_gramos,
      unidadId: cierre.unidad_cultivo_id,
      terminado: true,
    });
    return {
      error: "",
      esquemaAusente: false,
      requiereSeleccion: false,
      opciones,
      unidadId: cierre.unidad_cultivo_id || "",
      cierreId: cierre.id,
      generacionInicio: cierre.fecha_inicio,
      terminado: true,
      nombreSugerido: nombreUnidad,
      contenido,
      fotos,
      plantas,
    };
  }

  const propia = await leerUnidadPropia(supabase, usuarioId, elegida.unidadId);
  if (!propia) return { error: "No se encontró el cultivo.", esquemaAusente: false };

  const plantasUnidad = await leerPlantasUnidad(supabase, propia.unidad.id);
  const actuales = plantasDeGeneracionActual(plantasUnidad);
  const fechaInicio = inicioGeneracion(actuales);
  const registros = await leerRegistrosUnidad(supabase, {
    unidadId: propia.unidad.id,
    fechaInicio,
    fechaFin: "",
  });
  const contexto = {
    plantas: actuales,
    plantaIds: actuales.map((planta) => planta.id).filter(Boolean),
    unidadId: propia.unidad.id,
    fechaInicio,
    fechaFin: "",
  };
  const fotos = fotosDeRegistros(registros, contexto);
  const contenido = armarContenidoCompartido({
    nombre: propia.unidad.nombre,
    plantas: actuales,
    registros,
    fechaInicio,
    fechaFin: "",
    unidadId: propia.unidad.id,
    terminado: false,
  });

  return {
    error: "",
    esquemaAusente: false,
    requiereSeleccion: false,
    opciones,
    unidadId: propia.unidad.id,
    cierreId: "",
    generacionInicio: fechaInicio,
    terminado: false,
    nombreSugerido: propia.unidad.nombre,
    contenido,
    fotos,
    plantas: actuales,
  };
}

async function firmarFotosContexto(supabase, fotos) {
  const urls = await firmarRutas(
    supabase,
    (fotos || []).map((foto) => foto.ruta_miniatura)
  );
  return (fotos || []).map((foto) => ({
    id: foto.id,
    fecha_evento: foto.fecha_evento,
    url_miniatura: urls.get(foto.ruta_miniatura) || "",
  }));
}

export async function leerEnlaceActivo(supabase, usuarioId, { unidadId = "", cierreId = "", generacionInicio = "" } = {}) {
  let consulta = supabase
    .from("compartir_cultivo")
    .select(
      "id, usuario_id, unidad_cultivo_id, cierre_id, generacion_inicio, token_cifrado, nombre_personalizado, mostrar_nombre, mostrar_fotos, mostrar_dias, mostrar_etapa, mostrar_plantas, mostrar_geneticas, mostrar_riegos, mostrar_fertilizaciones, mostrar_podas, mostrar_produccion, contenido, vigencia_horas, fecha_creacion, fecha_vencimiento, fecha_actualizacion, revocado_en"
    )
    .eq("usuario_id", usuarioId)
    .is("revocado_en", null)
    .order("fecha_creacion", { ascending: false })
    .limit(1);

  if (cierreId) consulta = consulta.eq("cierre_id", cierreId);
  else {
    consulta = consulta.eq("unidad_cultivo_id", unidadId).is("cierre_id", null);
    if (generacionInicio) consulta = consulta.eq("generacion_inicio", generacionInicio);
  }

  const { data, error } = await consulta.maybeSingle();
  if (error) return { error, enlace: null, fotos: [] };
  if (!data || data.usuario_id !== usuarioId) return { error: null, enlace: null, fotos: [] };

  const { data: fotos } = await supabase
    .from("compartir_cultivo_fotos")
    .select("foto_id, orden, fecha_evento")
    .eq("compartir_id", data.id)
    .order("orden", { ascending: true });

  return { error: null, enlace: data, fotos: fotos || [] };
}

export async function prepararCompartirCultivo(supabase, usuarioId, destino) {
  const contexto = await cargarContextoCompartir(supabase, usuarioId, destino);
  if (contexto.error) return contexto;
  if (contexto.requiereSeleccion) {
    return {
      error: "",
      esquemaAusente: false,
      requiereSeleccion: true,
      opciones: contexto.opciones || [],
      unidadId: contexto.unidadId,
      cierreId: "",
      fotos: [],
      enlace: null,
    };
  }

  const activo = await leerEnlaceActivo(supabase, usuarioId, {
    unidadId: contexto.unidadId,
    cierreId: contexto.cierreId,
    generacionInicio: contexto.generacionInicio,
  });
  if (activo.error && faltaEsquema(activo.error)) {
    return { error: "Falta aplicar la actualización para compartir cultivos.", esquemaAusente: true };
  }
  if (activo.error) return { error: "No se pudo leer el enlace actual.", esquemaAusente: false };

  const fotos = await firmarFotosContexto(supabase, contexto.fotos);
  const enlace = activo.enlace && enlaceVigente(activo.enlace) ? activo.enlace : null;
  const token = enlace ? descifrarTokenCompartir(enlace.token_cifrado) : "";

  return {
    error: "",
    esquemaAusente: false,
    requiereSeleccion: false,
    opciones: contexto.opciones || [],
    unidadId: contexto.unidadId,
    cierreId: contexto.cierreId,
    generacionInicio: contexto.generacionInicio,
    terminado: contexto.terminado,
    nombreSugerido: contexto.nombreSugerido,
    contenido: contexto.contenido,
    fotos,
    enlace: enlace
      ? {
          id: enlace.id,
          nombre: enlace.nombre_personalizado || contexto.nombreSugerido,
          configuracion: leerConfiguracion(enlace),
          vigenciaHoras: enlace.vigencia_horas,
          fechaVencimiento: enlace.fecha_vencimiento,
          fotoIds: (activo.fotos || [])
            .map((foto) => foto.foto_id)
            .filter((id) => fotos.some((foto) => foto.id === id)),
          url: token ? `/compartir/${token}` : "",
          tokenDisponible: Boolean(token),
        }
      : null,
  };
}

export function fotosAutorizadas(fotoIds, fotosDisponibles) {
  const permitidas = new Set((fotosDisponibles || []).map((foto) => foto.id));
  return normalizarFotoIds(fotoIds).filter((id) => permitidas.has(id));
}

export function parametrosCrearEnlace({ contexto, config, nombre, vigenciaHoras, fotoIds, tokenHash, tokenCifrado }) {
  return {
    p_unidad_id: contexto.unidadId || null,
    p_cierre_id: contexto.cierreId || null,
    p_generacion_inicio: contexto.generacionInicio,
    p_token_hash: tokenHash,
    p_token_cifrado: tokenCifrado,
    p_nombre: normalizarNombreCompartir(nombre, contexto.nombreSugerido),
    p_mostrar_nombre: Boolean(config.mostrarNombre),
    p_mostrar_fotos: Boolean(config.mostrarFotos),
    p_mostrar_dias: Boolean(config.mostrarDias),
    p_mostrar_etapa: Boolean(config.mostrarEtapa),
    p_mostrar_plantas: Boolean(config.mostrarPlantas),
    p_mostrar_geneticas: Boolean(config.mostrarGeneticas),
    p_mostrar_riegos: Boolean(config.mostrarRiegos),
    p_mostrar_fertilizaciones: Boolean(config.mostrarFertilizaciones),
    p_mostrar_podas: Boolean(config.mostrarPodas),
    p_mostrar_produccion: Boolean(config.mostrarProduccion) && Boolean(contexto.terminado),
    p_contenido: contexto.contenido,
    p_vigencia_horas: vigenciaHoras == null ? null : vigenciaHoras,
    p_foto_ids: fotosAutorizadas(fotoIds, contexto.fotos),
  };
}

export function parametrosEnlaceAutomatico({ contexto, tokenHash, tokenCifrado }) {
  const config = configuracionCompletaCompartir(contexto.terminado);
  const parametros = parametrosCrearEnlace({
    contexto,
    config,
    nombre: contexto.nombreSugerido,
    vigenciaHoras: null,
    fotoIds: (contexto.fotos || []).map((foto) => foto.id),
    tokenHash,
    tokenCifrado,
  });
  return {
    p_unidad_id: parametros.p_unidad_id,
    p_cierre_id: parametros.p_cierre_id,
    p_generacion_inicio: parametros.p_generacion_inicio,
    p_token_hash: parametros.p_token_hash,
    p_token_cifrado: parametros.p_token_cifrado,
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
  };
}

export async function leerCompartidoPublico(tokenHash) {
  const servicio = crearClienteServicioCompartir();
  if (!servicio) return { estado: "no_disponible" };

  const { data, error } = await servicio
    .from("compartir_cultivo")
    .select(
      "id, usuario_id, nombre_personalizado, mostrar_nombre, mostrar_fotos, mostrar_dias, mostrar_etapa, mostrar_plantas, mostrar_geneticas, mostrar_riegos, mostrar_fertilizaciones, mostrar_podas, mostrar_produccion, contenido, fecha_vencimiento, revocado_en, unidad_cultivo_id, cierre_id, generacion_inicio"
    )
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error || !data) return { estado: "no_disponible" };
  if (!enlaceVigente(data)) return { estado: "no_disponible" };
  if (!data.unidad_cultivo_id && !data.cierre_id) return { estado: "no_disponible" };

  let fotos = [];
  if (data.mostrar_fotos) {
    const { data: filas } = await servicio
      .from("compartir_cultivo_fotos")
      .select("foto_id, orden, fecha_evento")
      .eq("compartir_id", data.id)
      .order("orden", { ascending: true });
    const ids = (filas || []).map((fila) => fila.foto_id);
    if (ids.length) {
      const { data: existentes } = await servicio.from("registro_fotos").select("id").in("id", ids);
      const vivos = new Set((existentes || []).map((fila) => fila.id));
      const autorizadas = [];
      for (const fila of filas || []) {
        if (!vivos.has(fila.foto_id)) continue;
        if (!(await fotoSigueAutorizada(servicio, data, fila.foto_id))) continue;
        autorizadas.push({ id: fila.foto_id, fecha_evento: fila.fecha_evento });
      }
      fotos = autorizadas;
    }
  }

  return { estado: "ok", contenido: contenidoPublico(data, fotos) };
}

async function contextoPublicoDeEnlace(servicio, enlace) {
  if (enlace.cierre_id) {
    const { data: cierre } = await servicio
      .from("cierres_cultivo")
      .select("id, unidad_cultivo_id, fecha_inicio, fecha_fin")
      .eq("id", enlace.cierre_id)
      .maybeSingle();
    if (!cierre) return null;
    const { data: plantas } = await servicio
      .from("cierre_cultivo_plantas")
      .select("planta_id, nombre_planta, numero_planta")
      .eq("cierre_id", cierre.id);
    return {
      plantas: plantas || [],
      plantaIds: (plantas || []).map((fila) => fila.planta_id).filter(Boolean),
      unidadId: cierre.unidad_cultivo_id || enlace.unidad_cultivo_id || "",
      fechaInicio: cierre.fecha_inicio,
      fechaFin: cierre.fecha_fin || "",
    };
  }

  if (!enlace.unidad_cultivo_id) return null;
  const { data: plantas } = await servicio
    .from("plantas")
    .select("id, nombre, numero, fecha_inicio, estado")
    .eq("unidad_cultivo_id", enlace.unidad_cultivo_id);
  const actuales = plantasDeGeneracionActual(plantas || []);
  return {
    plantas: actuales,
    plantaIds: actuales.map((planta) => planta.id).filter(Boolean),
    unidadId: enlace.unidad_cultivo_id,
    fechaInicio: enlace.generacion_inicio || inicioGeneracion(actuales),
    fechaFin: "",
  };
}

async function fotoSigueAutorizada(servicio, enlace, fotoId) {
  const contexto = await contextoPublicoDeEnlace(servicio, enlace);
  if (!contexto) return false;
  const { data: foto } = await servicio
    .from("registro_fotos")
    .select("id, usuario_id, registro_id")
    .eq("id", fotoId)
    .maybeSingle();
  if (!foto || foto.usuario_id !== enlace.usuario_id) return false;
  const { data: registro } = await servicio
    .from("registros")
    .select("id, aplica_a, alcance, unidad_cultivo_id, fecha_evento, registro_plantas ( planta_id, nombre_planta, numero_planta )")
    .eq("id", foto.registro_id)
    .maybeSingle();
  if (!registro) return false;
  return fotoPerteneceAGeneracion(
    {
      id: foto.id,
      registro_id: registro.id,
      fecha_evento: registro.fecha_evento,
      aplica_a: registro.aplica_a,
      alcance: registro.alcance,
      unidad_cultivo_id: registro.unidad_cultivo_id,
      registro_plantas: registro.registro_plantas || [],
    },
    contexto
  );
}

export async function leerFotoCompartida(tokenHash, fotoId, { miniatura = true } = {}) {
  if (!esUuid(fotoId)) return null;
  const servicio = crearClienteServicioCompartir();
  if (!servicio) return null;

  const { data: enlace } = await servicio
    .from("compartir_cultivo")
    .select("id, mostrar_fotos, fecha_vencimiento, revocado_en, usuario_id, unidad_cultivo_id, cierre_id, generacion_inicio")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!enlace || !enlaceVigente(enlace) || !enlace.mostrar_fotos) return null;
  if (!enlace.unidad_cultivo_id && !enlace.cierre_id) return null;

  const { data: autorizada } = await servicio
    .from("compartir_cultivo_fotos")
    .select("foto_id")
    .eq("compartir_id", enlace.id)
    .eq("foto_id", fotoId)
    .maybeSingle();
  if (!autorizada) return null;
  if (!(await fotoSigueAutorizada(servicio, enlace, fotoId))) return null;

  const { data: foto } = await servicio
    .from("registro_fotos")
    .select("id, usuario_id, ruta, ruta_miniatura, tipo_mime")
    .eq("id", fotoId)
    .maybeSingle();
  if (!foto || foto.usuario_id !== enlace.usuario_id) return null;

  const ruta = miniatura ? foto.ruta_miniatura : foto.ruta;
  if (!rutaFotoValida(ruta) || !rutaPerteneceAUsuario(ruta, foto.usuario_id)) return null;

  const { data: archivo, error } = await servicio.storage.from(BUCKET_FOTOS).download(ruta);
  if (error || !archivo) return null;
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const limpia = sanitizarImagenCompartida(bytes);
  if (!limpia.tipo || !limpia.bytes) return null;
  return limpia;
}
