import { etiquetaEtapa, formatearFecha } from "@/lib/etapas";
import { etiquetaMetodo } from "@/lib/metodos";
import { cantidadAplicada, textoMedida } from "@/lib/mezclas/calculo";
import { accionesTienenMezcla } from "@/lib/mezclas/reglas";
import { partesFechaLocal, textoDecimalParametro } from "@/lib/registros";

function textoLleno(valor) {
  return String(valor ?? "").trim();
}

function textoParametro(fila) {
  if (!fila) return "";
  if (fila.tipo_valor === "numero") {
    const valor = textoDecimalParametro(fila.valor_numero);
    if (!valor) return "";
    return fila.unidad ? `${valor} ${fila.unidad}` : valor;
  }
  return textoLleno(fila.valor_texto);
}

function textoFechaRegistro(fechaIso) {
  if (!fechaIso) return "";
  const partes = partesFechaLocal(fechaIso);
  const fecha = formatearFecha(partes.fecha);
  if (!fecha || fecha === "—") return "";
  return partes.hora === "00:00" ? fecha : `${fecha} · ${partes.hora}`;
}

function textoAlcance(datos) {
  if (datos?.aplica_a === "ambiente") return "Ambiente del cultivo";
  if (datos?.alcance === "unidad") return "Todas las plantas";
  if (datos?.alcance === "genetica") return datos.genetica_etiqueta || "Genética";
  const plantas = datos?.plantas || [];
  if (plantas.length === 1) return plantas[0]?.nombre || "1 planta";
  if (plantas.length > 1) {
    const nombres = plantas.map((planta) => planta.nombre).filter(Boolean);
    if (nombres.length <= 3) return nombres.join(" · ");
    return `${nombres.slice(0, 3).join(" · ")} +${nombres.length - 3}`;
  }
  return "Plantas";
}

function nombreProducto(productos, id) {
  const producto = (productos || []).find((item) => item.id === id);
  if (!producto) return "Producto";
  return [producto.nombre, producto.fabricante].filter(Boolean).join(" · ");
}

function detalleComponente(componente, borrador) {
  const dosis = textoMedida(componente.cantidad, componente.unidad);
  const aplicada = cantidadAplicada({
    cantidad: componente.cantidad,
    unidad: componente.unidad,
    volumenAgua: borrador?.volumen,
    unidadVolumen: borrador?.unidadVolumen,
  });
  if (!aplicada || aplicada.unidad === componente.unidad) return dosis;
  const total = textoMedida(aplicada.cantidad, aplicada.unidad);
  if (dosis && total) return `${dosis} · ${total}`;
  return dosis || total;
}

export function resumenMezclaGuardada(borrador, catalogoMezclas = null) {
  if (!borrador?.incluir) return null;

  const receta = (catalogoMezclas?.recetas || []).find((item) => item.id === borrador.recetaId);
  const componentes = (borrador.componentes || [])
    .filter((item) => item?.productoId && textoLleno(item.cantidad))
    .map((item, indice) => ({
      id: `${item.productoId}-${indice}`,
      nombre: nombreProducto(catalogoMezclas?.productos, item.productoId),
      detalle: detalleComponente(item, borrador),
    }));

  const mediciones = [
    textoLleno(borrador.ph) ? { nombre: "pH", valor: textoDecimalParametro(borrador.ph) } : null,
    textoLleno(borrador.ec) ? { nombre: "EC", valor: textoDecimalParametro(borrador.ec) } : null,
    textoLleno(borrador.ppm)
      ? { nombre: "PPM", valor: `${textoDecimalParametro(borrador.ppm)} ppm` }
      : null,
  ].filter(Boolean);

  const extras = [
    textoLleno(borrador.metodo) ? etiquetaMetodo(borrador.metodo) : "",
    textoLleno(borrador.etapa) ? etiquetaEtapa(borrador.etapa) : "",
  ].filter((item) => item && item !== "—");

  const volumen = textoMedida(borrador.volumen, borrador.unidadVolumen);
  if (!volumen && componentes.length === 0 && mediciones.length === 0) return null;

  return {
    titulo: receta?.nombre || "Agua preparada",
    volumen,
    extras,
    componentes,
    mediciones,
  };
}

function bloqueDesdePayload(datos, extras) {
  const parametros = (datos?.parametros || [])
    .map((fila) => {
      const valor = textoParametro(fila);
      if (!valor) return null;
      return { nombre: fila.nombre || "Parámetro", valor };
    })
    .filter(Boolean);

  const acciones = (datos?.acciones || []).map((item) => item.nombre).filter(Boolean);
  const mostrarMezcla =
    datos?.aplica_a === "plantas" &&
    accionesTienenMezcla(datos?.acciones) &&
    extras.mezcla &&
    datos?.mezcla?.aplicar !== false;

  return {
    tipo: datos?.aplica_a === "ambiente" ? "Ambiente" : "Plantas",
    alcance: textoAlcance(datos),
    acciones,
    parametros,
    observacion: textoLleno(datos?.observacion),
    fotos: datos?.aplica_a === "plantas" ? extras.fotos : 0,
    mezcla: mostrarMezcla ? extras.mezcla : null,
  };
}

export function construirResumenRegistroGuardado({
  enviados = [],
  unidad = null,
  mezcla = null,
  catalogoMezclas = null,
  fotos = 0,
  editado = false,
} = {}) {
  const payloads = (enviados || [])
    .map((item) => item?.datos || item)
    .filter((datos) => datos && typeof datos === "object");

  const primero = payloads[0] || {};
  const cultivo = unidad?.nombre || "";
  const espacio = unidad?.espacio_nombre || "";
  const mezclaResumen = resumenMezclaGuardada(mezcla, catalogoMezclas);

  return {
    editado: Boolean(editado),
    titulo: editado ? "Registro actualizado con éxito" : "Registro guardado con éxito",
    cultivo: espacio ? `${cultivo} en ${espacio}` : cultivo,
    fecha: textoFechaRegistro(primero.fecha_evento),
    bloques: payloads.map((datos) =>
      bloqueDesdePayload(datos, {
        mezcla: mezclaResumen,
        fotos: Number(fotos) > 0 ? Number(fotos) : 0,
      })
    ),
  };
}
