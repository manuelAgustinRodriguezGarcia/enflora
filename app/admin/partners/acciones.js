"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { obtenerAdmin } from "@/lib/admin/autorizacion";
import {
  almacenPublicidad,
  cambiarEstadoCampanaPartners,
  cambiarEstadoComercioPartners,
  crearCampanaPartners,
  crearComercioPartners,
  editarCampanaPartners,
  editarComercioPartners,
  gestionarSolicitudPartners,
  guardarPiezasPartners,
  leerDetalleCampana,
  leerDetalleComercio,
  leerPiezasPartners,
} from "@/lib/admin/partners";
import { motivosActivacionCampana, hoyArgentina } from "@/lib/publicidad/asistente-campana";
import { prepararGuardadoComercio } from "@/lib/admin/comercio-imagenes";
import { vistasDePiezas } from "@/lib/admin/publicidad-almacen";
import { ejecutarDescartePiezas, ejecutarGuardadoPiezas } from "@/lib/admin/publicidad-operaciones";
import {
  mensajePartners,
  validarAltaComercio,
  validarCampana,
  validarEdicionComercio,
  validarEstadoComercio,
  validarGestionSolicitud,
} from "@/lib/admin/partners-reglas";

async function credencial() {
  const autorizacion = await obtenerAdmin("partners");
  if (!autorizacion.ok) return null;
  return autorizacion.credencial;
}

function campos(formulario) {
  return Object.fromEntries([...formulario.keys()].map((clave) => [clave, String(formulario.get(clave) ?? "")]));
}

function listaSubidas(formulario) {
  const crudo = String(formulario.get("subidas") ?? "[]");
  try {
    const valor = JSON.parse(crudo || "[]");
    if (!Array.isArray(valor) || valor.some((item) => typeof item !== "string")) return null;
    return valor;
  } catch {
    return null;
  }
}

export async function guardarComercio(_previo, formulario) {
  const entrada = campos(formulario);
  const sesion = await credencial();
  if (!sesion) return { ok: false, error: "No tenés permiso para cambiar partners." };
  const validado = entrada.id ? validarEdicionComercio(entrada) : validarAltaComercio(entrada);
  if (!validado.ok) return { ok: false, error: validado.error };
  const subidas = listaSubidas(formulario);
  if (!subidas) return { ok: false, error: "No se pudieron leer las imágenes nuevas. No se guardó nada." };
  const almacen = almacenPublicidad();
  if (entrada.id) {
    let cierre;
    try {
      cierre = await prepararGuardadoComercio({
        id: validado.id,
        logo: validado.logo,
        banner: validado.banner,
        subidas,
        origen: almacen?.origen || "",
        almacen,
        leerPrevio: () => leerDetalleComercio(sesion, validado.id),
        guardar: () => editarComercioPartners(sesion, validado),
      });
    } catch {
      return { ok: false, error: "No se pudo confirmar el guardado. No se borró ninguna imagen. Recargá el comercio antes de reintentar." };
    }
    if (!cierre.ok) return { ok: false, error: cierre.error || mensajePartners("error") };
    revalidatePath("/admin/partners");
    revalidatePath("/admin/partners/comercios");
    revalidatePath(`/admin/partners/comercios/${validado.id}`);
    revalidatePath("/partners");
    return { ok: true, aviso: cierre.aviso || "" };
  }
  const resultado = await crearComercioPartners(sesion, validado);
  if (!resultado.ok) return { ok: false, error: resultado.error || mensajePartners("error") };
  revalidatePath("/admin/partners");
  revalidatePath("/admin/partners/comercios");
  revalidatePath("/partners");
  if (resultado.id && formulario.get("devolver_id") === "si") return { ok: true, id: resultado.id };
  if (resultado.id) redirect(`/admin/partners/comercios/${resultado.id}`);
  return { ok: true };
}

export async function cambiarEstadoComercio(_previo, formulario) {
  const entrada = campos(formulario);
  const sesion = await credencial();
  if (!sesion) return { ok: false, error: "No tenés permiso para cambiar partners." };
  const validado = validarEstadoComercio(entrada);
  if (!validado.ok) return { ok: false, error: validado.error };
  if (validado.accion === "activar") {
    const aprobado = await cambiarEstadoComercioPartners(sesion, { ...validado, accion: "aprobar" });
    if (!aprobado.ok) return { ok: false, error: aprobado.error || mensajePartners("error") };
  }
  const resultado = await cambiarEstadoComercioPartners(sesion, validado);
  if (!resultado.ok) return { ok: false, error: resultado.error || mensajePartners("error") };
  revalidatePath("/admin/partners");
  revalidatePath("/admin/partners/comercios");
  revalidatePath(`/admin/partners/comercios/${validado.id}`);
  revalidatePath("/partners");
  return { ok: true };
}

export async function guardarSolicitudPartners(_previo, formulario) {
  const entrada = { ...campos(formulario), nota: String(formulario.get("nota") ?? "") };
  const sesion = await credencial();
  if (!sesion) return { ok: false, error: "No tenés permiso para cambiar partners." };
  const validado = validarGestionSolicitud(entrada);
  if (!validado.ok) return { ok: false, error: validado.error };
  const resultado = await gestionarSolicitudPartners(sesion, validado);
  if (!resultado.ok) return { ok: false, error: resultado.error || mensajePartners("error") };
  revalidatePath("/admin/partners/solicitudes");
  revalidatePath(`/admin/partners/solicitudes/${validado.id}`);
  return { ok: true };
}

export async function guardarCampana(_previo, formulario) {
  const entrada = campos(formulario);
  const sesion = await credencial();
  if (!sesion) return { ok: false, error: "No tenés permiso para cambiar partners." };
  const validado = validarCampana(
    {
      ...entrada,
      comercio: entrada.comercio,
      segmentos: formulario.getAll("segmento").map((valor) => String(valor)),
      anunciar_futuros: formulario.get("anunciar_futuros") === "si" ? "si" : "no",
      es_upsell_plus: formulario.get("es_upsell_plus") === "si" ? "si" : "no",
    },
    Boolean(entrada.id),
  );
  if (!validado.ok) return { ok: false, error: validado.error };
  const resultado = entrada.id ? await editarCampanaPartners(sesion, validado) : await crearCampanaPartners(sesion, validado);
  if (!resultado.ok) return { ok: false, error: resultado.error || mensajePartners("error") };
  if (!entrada.id && resultado.estadoCampana && resultado.estadoCampana !== "borrador") {
    return { ok: false, error: "La campaña no quedó en borrador." };
  }
  revalidatePath("/admin/partners");
  revalidatePath("/admin/partners/campanas");
  if (!entrada.id && resultado.id && formulario.get("devolver_id") === "si") {
    return { ok: true, id: resultado.id };
  }
  if (!entrada.id && resultado.id) redirect(`/admin/partners/campanas/${resultado.id}`);
  revalidatePath(`/admin/partners/campanas/${entrada.id}`);
  return { ok: true };
}

function almacenPiezas() {
  return almacenPublicidad() || {
    async subir() {
      return { ok: false, error: "Falta configurar el almacenamiento de publicidad." };
    },
    async firmar() {
      return { ok: false, error: "Falta configurar el almacenamiento de publicidad." };
    },
    async info() {
      return { ok: false, error: "Falta configurar el almacenamiento de publicidad." };
    },
    async borrar() {
      return { ok: true };
    },
  };
}

function jsonFormulario(formulario, clave, vacio) {
  try {
    const valor = JSON.parse(String(formulario.get(clave) || vacio));
    return Array.isArray(valor) ? valor : null;
  } catch {
    return null;
  }
}

export async function guardarPiezasCampana(_previo, formulario) {
  const sesion = await credencial();
  if (!sesion) return { ok: false, error: "No tenés permiso para cambiar partners.", conservar: true };
  const piezas = jsonFormulario(formulario, "piezas", "");
  const subidas = jsonFormulario(formulario, "subidas", "[]");
  if (!piezas || !subidas) {
    return { ok: false, error: "No se pudieron leer las piezas del formulario. No se guardó nada.", conservar: true };
  }
  const campana = String(formulario.get("campana") || "");
  const almacen = almacenPiezas();
  const resultado = await ejecutarGuardadoPiezas({
    entrada: {
      lecturaOk: formulario.get("lectura_ok") === "si",
      campana,
      version: Number(formulario.get("version")),
      tipo: String(formulario.get("tipo") || ""),
      piezas,
      subidas,
      confirmarRetiro: formulario.get("confirmar_retiro") === "si",
    },
    leer: () => leerPiezasPartners(sesion, campana),
    guardar: (validado) => guardarPiezasPartners(sesion, validado),
    almacen,
  });
  if (!resultado.ok) return resultado;
  revalidatePath("/admin/partners/campanas");
  revalidatePath(`/admin/partners/campanas/${campana}`);
  return {
    ok: true,
    aviso: resultado.aviso || "",
    version: resultado.ficha?.version,
    piezas: await vistasDePiezas(resultado.ficha, almacenPublicidad()),
  };
}

export async function descartarArchivosPiezas(campana, subidas) {
  const sesion = await credencial();
  if (!sesion) return { ok: false, error: "No tenés permiso para cambiar partners." };
  return ejecutarDescartePiezas({
    campanaId: String(campana || ""),
    subidas: Array.isArray(subidas) ? subidas : [],
    leer: () => leerPiezasPartners(sesion, campana),
    almacen: almacenPiezas(),
  });
}

export async function cambiarEstadoCampana(_previo, formulario) {
  const entrada = campos(formulario);
  const sesion = await credencial();
  if (!sesion) return { ok: false, error: "No tenés permiso para cambiar partners." };
  if (!entrada.id || !entrada.estado) return { ok: false, error: mensajePartners("consulta") };
  if (entrada.estado === "activa") {
    const detalle = await leerDetalleCampana(sesion, entrada.id);
    const piezas = await leerPiezasPartners(sesion, entrada.id);
    const campana = detalle.estado === "listo" ? detalle.ficha : null;
    const comercio = campana?.comercio_id ? await leerDetalleComercio(sesion, campana.comercio_id) : null;
    const fichaComercio = comercio?.estado === "listo" ? comercio.ficha : null;
    const lista = piezas?.ok ? piezas.ficha.piezas : [];
    const motivos = campana
      ? motivosActivacionCampana({
        tipo: campana.tipo,
        comercioId: campana.comercio_id,
        aprobado: fichaComercio?.aprobado === true,
        activo: fichaComercio?.activo === true,
        revision: fichaComercio?.estado_revision,
        plan: fichaComercio?.plan,
        inicioComercio: String(fichaComercio?.fecha_inicio || "").slice(0, 10),
        finComercio: String(fichaComercio?.fecha_fin || "").slice(0, 10),
        enlace: campana.enlace,
        pieza: campana.pieza_url,
        piezasPreparadas: piezas?.ok ? piezas.ficha.piezas_preparadas === true : false,
        piezasActivas: lista.filter((pieza) => pieza.activa !== false && pieza.imagen_url).length,
        titulo: campana.titulo,
        cta: campana.cta,
        segmentos: campana.segmentos,
        esUpsellPlus: campana.es_upsell_plus === true,
        fin: String(campana.fin || "").slice(0, 10),
        hoy: hoyArgentina(),
      })
      : ["No se pudo leer la campaña para activarla."];
    if (motivos.length) return { ok: false, error: motivos.join(" ") };
  }
  const resultado = await cambiarEstadoCampanaPartners(sesion, { id: entrada.id, estado: entrada.estado });
  if (!resultado.ok) {
    if (resultado.estado === "incompleta") {
      return { ok: false, error: "La campaña todavía no se puede activar. Revisá comercio, destino, fechas y anuncios." };
    }
    return { ok: false, error: resultado.error || mensajePartners("error") };
  }
  revalidatePath("/admin/partners");
  revalidatePath(`/admin/partners/campanas/${entrada.id}`);
  return { ok: true };
}
