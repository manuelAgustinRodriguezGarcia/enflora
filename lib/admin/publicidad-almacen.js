import "server-only";

import { rutaAlmacenPublicidadValida } from "@/lib/publicidad/comercio-imagenes";
import {
  BUCKET_PUBLICIDAD,
  SEGUNDOS_VISTA_PUBLICIDAD,
  clasificarImagenPublicidad,
} from "@/lib/publicidad/reglas";

function denegado() {
  return { ok: false, error: "Ruta no permitida." };
}

export function crearAlmacenPublicidadCon({ origen, operar }) {
  async function usar(metodo, ruta, extra) {
    if (!rutaAlmacenPublicidadValida(ruta)) return denegado();
    return operar(BUCKET_PUBLICIDAD, metodo, ruta, extra);
  }
  return {
    origen,
    subir(ruta, bytes, tipo) {
      return usar("subir", ruta, { bytes, tipo });
    },
    firmar(ruta) {
      return usar("firmar", ruta);
    },
    info(ruta) {
      return usar("info", ruta);
    },
    descargar(ruta) {
      return usar("descargar", ruta);
    },
    async borrar(rutas) {
      const seguras = [...new Set((rutas || []).filter((ruta) => rutaAlmacenPublicidadValida(ruta)))];
      if (!seguras.length) return { ok: true };
      return operar(BUCKET_PUBLICIDAD, "borrar", seguras);
    },
  };
}

export function crearAlmacenPublicidad(acceso) {
  if (!acceso?.origen || !acceso.storage || typeof acceso.storage.from !== "function") return null;
  return crearAlmacenPublicidadCon({
    origen: acceso.origen,
    async operar(bucket, metodo, ruta, extra) {
      if (bucket !== BUCKET_PUBLICIDAD) return { ok: false, error: "Bucket no permitido." };
      const storage = acceso.storage.from(bucket);
      if (metodo === "subir") {
        const { error } = await storage.upload(ruta, extra.bytes, { contentType: extra.tipo, upsert: false, cacheControl: "3600" });
        if (error) return { ok: false, error: "No se pudo guardar la imagen. La campaña no cambió." };
        return { ok: true };
      }
      if (metodo === "firmar") {
        const { data, error } = await storage.createSignedUrl(ruta, SEGUNDOS_VISTA_PUBLICIDAD);
        if (error || !data?.signedUrl) return { ok: false, error: "No se pudo preparar la vista previa." };
        return { ok: true, url: data.signedUrl };
      }
      if (metodo === "info") {
        const barra = ruta.lastIndexOf("/");
        const carpeta = ruta.slice(0, barra);
        const nombre = ruta.slice(barra + 1);
        const { data, error } = await storage.list(carpeta, { limit: 10, search: nombre });
        if (error) return { ok: false, error: "No se pudo comprobar la imagen." };
        const archivo = (data || []).find((item) => item.name === nombre);
        const bytes = Number(archivo?.metadata?.size);
        if (!archivo || !Number.isInteger(bytes)) return { ok: false, error: "No se encontró la imagen cargada." };
        return { ok: true, bytes };
      }
      if (metodo === "descargar") {
        const { data, error } = await storage.download(ruta);
        if (error || !data || typeof data.arrayBuffer !== "function") {
          return { ok: false, error: "No se pudo leer la imagen." };
        }
        const bytes = new Uint8Array(await data.arrayBuffer());
        return { ok: true, bytes, tipo: typeof data.type === "string" ? data.type : "" };
      }
      if (metodo === "borrar") {
        const { error } = await storage.remove(ruta);
        if (error) return { ok: false, error: "No se pudo retirar un archivo que ya no se usa." };
        return { ok: true };
      }
      return { ok: false, error: "Operación no permitida." };
    },
  });
}

export async function vistasDePiezas(ficha, almacen = null) {
  const piezas = [];
  for (const pieza of ficha?.piezas || []) {
    const clase = clasificarImagenPublicidad(pieza.imagen_url, ficha.campana_id);
    let vista = "";
    if (clase?.tipo === "externa") vista = clase.url;
    if (clase?.tipo === "gestionada" && almacen) {
      const firma = await almacen.firmar(clase.ruta);
      vista = firma?.ok ? firma.url : "";
    }
    piezas.push({ ...pieza, vista });
  }
  return piezas;
}
