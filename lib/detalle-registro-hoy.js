import { textoDecimalParametro } from "./registros.js";
import {
  componentesDeMezcla,
  mezclaDeRegistro,
  textoComponenteHistorial,
  textoVolumenHistorial,
} from "./mezclas/presentacion.js";

function textoLleno(valor) {
  return String(valor ?? "").trim();
}

export function textoParametroHoy(fila) {
  if (!fila) return "";
  if (fila.tipo_valor === "numero") {
    const valor = textoDecimalParametro(fila.valor_numero);
    if (!valor) return "";
    return fila.unidad ? `${valor} ${fila.unidad}` : valor;
  }
  return textoLleno(fila.valor_texto);
}

export function fotosDeRegistroHoy(registro) {
  return [...(registro?.registro_fotos || [])].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
}

export function detalleRegistroHoy(registro) {
  const parametros = (registro?.registro_parametros || [])
    .map((fila) => {
      const valor = textoParametroHoy(fila);
      if (!valor) return null;
      return {
        id: fila.id || `${fila.origen || "param"}:${fila.clave_nativa || fila.opcion_id || fila.nombre}`,
        nombre: fila.nombre || "Parámetro",
        valor,
      };
    })
    .filter(Boolean);

  const acciones = (registro?.registro_acciones || []).map((item) => item.nombre).filter(Boolean);
  const observacion = textoLleno(registro?.observacion);
  const fotos = fotosDeRegistroHoy(registro);
  const mezcla = mezclaDeRegistro(registro);
  const mezclaResumen = mezcla
    ? {
        titulo: mezcla.nombre_receta || "Agua preparada",
        volumen: textoVolumenHistorial(mezcla),
        componentes: componentesDeMezcla(mezcla)
          .map((item) => textoComponenteHistorial(item))
          .filter(Boolean),
      }
    : null;

  return {
    parametros,
    acciones,
    observacion,
    fotos,
    mezcla: mezclaResumen,
    vacio:
      parametros.length === 0 &&
      fotos.length === 0 &&
      acciones.length === 0 &&
      !observacion &&
      !mezclaResumen,
  };
}
