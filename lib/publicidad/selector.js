import "server-only";

import { elegirAnuncio, piezaVisibleParaAudiencia } from "@/lib/publicidad/espacios";
import { crearFirmadorPublicidad } from "@/lib/publicidad/firmas";
import { leerCandidatosPublicidad, leerReferenciaPieza } from "@/lib/publicidad/lectura";
import { hoyPublicidad, leerAudienciaPublicidad, leerMarcasIntersticial, leerMarcasModal } from "@/lib/publicidad/audiencia";
import { cargarComerciosPublicos } from "@/lib/publicidad";
import { urlVisibleComercio } from "@/lib/publicidad/comercio-imagenes";
import { origenDePagina } from "@/lib/publicidad/vistas-comercio";

async function pedido({ supabase, usuarioId, ubicacion, formato, superficie, ahora, semilla, campanas, bloqueos = [], comercios = [] }) {
  const audiencia = await leerAudienciaPublicidad(supabase, usuarioId, ahora);
  const pantalla = formato === "intersticial" ? await leerMarcasIntersticial(supabase) : null;
  const marcas = {
    modal: formato === "modal" ? await leerMarcasModal(supabase, usuarioId) : new Map(),
    intersticial: pantalla?.campanas || new Map(),
    intersticialCuenta: pantalla?.cuenta || null,
    intersticialDisponible: formato === "intersticial" ? pantalla?.disponible === true : true,
  };
  const anuncio = await elegirAnuncio({
    campanas,
    bloqueos,
    comercios,
    espacio: { ubicacion, formato },
    audiencia,
    marcas,
    hoy: hoyPublicidad(ahora),
    ahora,
    semilla,
    superficie,
  }, crearFirmadorPublicidad());
  return { anuncio, audiencia };
}

export async function seleccionarEspacioPublicitario(opciones) {
  const ahora = opciones.ahora instanceof Date ? opciones.ahora : new Date();
  const lectura = await leerCandidatosPublicidad();
  if (!lectura.ok) return { ok: false, codigo: lectura.codigo, anuncio: null, audiencia: null };
  try {
    const resultado = await pedido({ ...opciones, ahora, campanas: lectura.campanas, bloqueos: lectura.bloqueos });
    return { ok: true, anuncio: resultado.anuncio, audiencia: resultado.audiencia, origen: "selector" };
  } catch {
    return { ok: false, codigo: "error", anuncio: null, audiencia: null };
  }
}

export async function cargarPromocionesSeleccionadas(supabase, usuarioId, ahora = new Date()) {
  const lectura = await leerCandidatosPublicidad();
  if (!lectura.ok) return { ok: false, codigo: lectura.codigo };
  try {
    const audiencia = await leerAudienciaPublicidad(supabase, usuarioId, ahora);
    const marcas = { modal: await leerMarcasModal(supabase, usuarioId), intersticial: new Map() };
    const base = {
      campanas: lectura.campanas,
      bloqueos: lectura.bloqueos,
      comercios: [],
      audiencia,
      marcas,
      hoy: hoyPublicidad(ahora),
      ahora,
      semilla: ahora.getTime(),
      superficie: "/inicio",
    };
    const firmar = crearFirmadorPublicidad();
    const [banner, modal] = await Promise.all([
      elegirAnuncio({ ...base, espacio: { ubicacion: "inicio", formato: "banner" } }, firmar),
      elegirAnuncio({ ...base, espacio: { ubicacion: "inicio", formato: "modal" } }, firmar),
    ]);
    return {
      ok: true,
      banners: banner ? [banner] : [],
      modal,
      sutil: audiencia.plusActivo === true,
      origen: "selector",
    };
  } catch {
    return { ok: false, codigo: "error" };
  }
}

export async function cargarBannerCultivos({ supabase, usuarioId, ahora = new Date() } = {}) {
  try {
    const lectura = await leerCandidatosPublicidad();
    if (!lectura.ok) return { campañas: [], error: null, sutil: false, origen: "selector" };
    let comercios = [];
    try {
      const carga = await cargarComerciosPublicos();
      const origen = await origenDePagina();
      comercios = (Array.isArray(carga?.comercios) ? carga.comercios : []).map((comercio) => ({
        ...comercio,
        banner_url: urlVisibleComercio(origen, comercio, "banner"),
      }));
    } catch {
      comercios = [];
    }
    const resultado = await pedido({
      supabase,
      usuarioId,
      ubicacion: "listado_cultivos",
      formato: "banner",
      superficie: "/cultivos",
      ahora,
      semilla: ahora.getTime(),
      campanas: lectura.campanas,
      bloqueos: lectura.bloqueos,
      comercios,
    });
    return {
      campañas: resultado.anuncio ? [resultado.anuncio] : [],
      error: null,
      sutil: resultado.audiencia.plusActivo === true,
      origen: "selector",
    };
  } catch {
    return { campañas: [], error: null, sutil: false, origen: "selector" };
  }
}

export async function renovarVistaPieza({ supabase, usuarioId, piezaId, ahora = new Date() }) {
  const referencia = await leerReferenciaPieza(piezaId);
  if (!referencia.ok) return { ok: false };
  const audiencia = await leerAudienciaPublicidad(supabase, usuarioId, ahora);
  const imagen = piezaVisibleParaAudiencia(referencia.referencia, audiencia, "/inicio");
  if (!imagen) return { ok: false };
  if (imagen.tipo === "externa") return { ok: true, url: imagen.url };
  try {
    const firma = await crearFirmadorPublicidad()(imagen.ruta);
    if (!firma?.ok) return { ok: false };
    return { ok: true, url: firma.url, expiraEn: firma.expiraEn };
  } catch {
    return { ok: false };
  }
}
