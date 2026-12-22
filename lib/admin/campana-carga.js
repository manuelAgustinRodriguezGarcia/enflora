import "server-only";

import { vistasAdminComercio } from "@/lib/admin/comercio-imagenes";
import { almacenPublicidad, leerCampanasPartners, leerComerciosPartners, leerDetalleCampana, leerDetalleComercio, leerPiezasPartners } from "@/lib/admin/partners";
import { LIMITE_PARTNERS } from "@/lib/admin/partners-reglas";
import { vistasDePiezas } from "@/lib/admin/publicidad-almacen";
import { clasificarImagenPublicidad } from "@/lib/publicidad/reglas";

export async function leerComerciosAsistente(credencial) {
  const filas = [];
  let offset = 0;
  for (let pagina = 0; pagina < 8; pagina += 1) {
    const listado = await leerComerciosPartners(credencial, { estado: "todos", busqueda: "", offset });
    if (listado.estado !== "listo") return listado;
    filas.push(...listado.lista.filas);
    if (offset + listado.lista.filas.length >= listado.lista.total) break;
    offset += LIMITE_PARTNERS;
  }
  const almacen = almacenPublicidad();
  const comercios = [];
  for (const fila of filas) {
    const detalle = await leerDetalleComercio(credencial, fila.id);
    const ficha = detalle.estado === "listo" ? detalle.ficha : fila;
    const vistas = detalle.estado === "listo" ? await vistasAdminComercio(ficha, almacen) : { logo: "", banner: "" };
    comercios.push({
      id: fila.id,
      nombre: ficha.nombre || fila.nombre,
      plan: ficha.plan || fila.plan,
      estado_revision: ficha.estado_revision || fila.estado_revision,
      activo: ficha.activo === true,
      aprobado: ficha.aprobado === true,
      fecha_inicio: ficha.fecha_inicio || fila.fecha_inicio,
      fecha_fin: ficha.fecha_fin || fila.fecha_fin || "",
      sitio_web: ficha.sitio_web || "",
      banner_enlace: ficha.banner_enlace || "",
      banner_url: ficha.banner_url || "",
      logoVista: vistas.logo || "",
      bannerVista: vistas.banner || "",
    });
  }
  return { ok: true, estado: "listo", error: "", lista: { filas: comercios } };
}

async function miniaturaCampana(campana, almacen) {
  const piezas = await leerPiezasPartners(campana.credencial, campana.id);
  if (piezas?.ok && piezas.ficha.piezas.length) {
    const vistas = await vistasDePiezas(piezas.ficha, almacen);
    const primera = vistas.find((pieza) => pieza.vista) || vistas[0];
    return {
      miniatura: primera?.vista || "",
      ubicaciones: [...new Set(piezas.ficha.piezas.map((pieza) => pieza.ubicacion).filter(Boolean))],
    };
  }
  const detalle = await leerDetalleCampana(campana.credencial, campana.id);
  const heredada = detalle.estado === "listo" ? String(detalle.ficha?.pieza_url || "") : "";
  if (heredada.startsWith("https://")) {
    const clase = clasificarImagenPublicidad(heredada, campana.id);
    if (clase?.tipo === "externa") {
      return { miniatura: heredada, ubicaciones: campana.ubicacion ? [campana.ubicacion] : [] };
    }
    if (clase?.tipo === "gestionada" && almacen) {
      const firma = await almacen.firmar(clase.ruta);
      return { miniatura: firma?.ok ? firma.url : "", ubicaciones: campana.ubicacion ? [campana.ubicacion] : [] };
    }
  }
  return { miniatura: "", ubicaciones: campana.ubicacion ? [campana.ubicacion] : [] };
}

export async function enriquecerListadoCampanas(credencial, listado) {
  if (listado?.estado !== "listo") return listado;
  const almacen = almacenPublicidad();
  const filas = [];
  for (const fila of listado.lista.filas) {
    const extra = await miniaturaCampana({ ...fila, credencial }, almacen);
    filas.push({ ...fila, ...extra });
  }
  return { ...listado, lista: { ...listado.lista, filas } };
}

export async function leerCampanasAsistente(credencial, consulta) {
  const listado = await leerCampanasPartners(credencial, consulta);
  return enriquecerListadoCampanas(credencial, listado);
}
