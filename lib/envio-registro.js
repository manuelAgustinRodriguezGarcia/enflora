// Decisiones del envío de un registro que tienen que poder probarse sin el formulario ni la base.
// El planificador reparte el contenido. Acá solo se respeta ese reparto y se interpreta
// el error «Las fotos ya fueron guardadas.» sin tratarlo, por sí solo, como éxito.

export const MENSAJE_FOTOS_YA_GUARDADAS = "Las fotos ya fueron guardadas.";

const MENSAJE_REINTENTO =
  "Este registro ya se había guardado. Revisalo en el historial antes de volver a enviarlo.";
const MENSAJE_COLISION =
  "Esas fotos ya pertenecen a otro registro. Este registro no se guardó. Reintentá para subirlas de nuevo sin borrar las que ya quedaron asociadas.";
const MENSAJE_NO_ACREDITADO =
  "No se pudo confirmar que este registro se haya guardado. Las fotos no se borraron porque pueden pertenecer a un registro válido. Revisá el historial.";

// En un alta, las fotos nuevas son contenido de plantas. En una edición hay una sola fila
// y las fotos nuevas van a esa fila, aunque sea un registro ambiental viejo.
export function payloadRecibeFotosNuevas(item, editando) {
  if (!item) return false;
  if (editando) return true;
  return item.tipo === "plantas";
}

export function asignarFotosEnviadas(payloads, fotos, { editando = false } = {}) {
  const lista = Array.isArray(fotos) && fotos.length > 0 ? fotos : null;
  return (payloads || []).map((item) => {
    const datos = { ...(item?.datos || {}) };
    delete datos.fotos;
    if (lista && payloadRecibeFotosNuevas(item, editando)) {
      datos.fotos = lista;
    }
    return { ...item, datos };
  });
}

function idsDeFotos(fotoIds) {
  return [...new Set((fotoIds || []).map((id) => String(id || "").trim()).filter(Boolean))];
}

// Junta la foto visible con el registro visible. Si la foto se lee y el registro no,
// no se puede acreditar: devolver error evita tomar la ausencia como «no existe».
export function unirDuenosDeFotos(fotosFilas, registros) {
  const porRegistro = new Map((registros || []).map((fila) => [fila.id, fila]));
  const filas = [];
  for (const foto of fotosFilas || []) {
    const registro = porRegistro.get(foto.registro_id);
    if (!registro) return { error: true, filas: [] };
    filas.push({
      id: foto.id,
      registro_id: foto.registro_id,
      aplica_a: registro.aplica_a,
      unidad_cultivo_id: registro.unidad_cultivo_id,
    });
  }
  return { error: false, filas };
}

// El contrato actual no dice qué registro es dueño del id. Esta lectura usa filas ya visibles
// por RLS. No reemplaza una clave de idempotencia: si el formulario cambió la nota y reintenta
// con los mismos ids, se acredita la fila que ya tiene esas fotos, no se reescribe el payload.
export function clasificarFotosYaGuardadas({
  fotoIds,
  filas = [],
  consultaFallida = false,
  aplicaA,
  unidadCultivoId,
  registroId = null,
}) {
  if (consultaFallida) {
    return { tipo: "no_acreditado", conservarArchivos: true, registroId: null };
  }

  const ids = idsDeFotos(fotoIds);
  if (ids.length === 0) {
    return { tipo: "no_acreditado", conservarArchivos: true, registroId: null };
  }

  const porId = new Map(
    (filas || []).filter((fila) => fila?.id).map((fila) => [String(fila.id), fila])
  );
  if (!ids.every((id) => porId.has(id))) {
    return { tipo: "no_acreditado", conservarArchivos: true, registroId: null };
  }

  const duenos = new Set(ids.map((id) => String(porId.get(id).registro_id || "")));
  if (duenos.size !== 1 || duenos.has("")) {
    return { tipo: "colision", conservarArchivos: true, registroId: null };
  }

  const dueno = porId.get(ids[0]);
  const registroDueno = String(dueno.registro_id);

  if (registroId) {
    if (registroDueno === String(registroId)) {
      return { tipo: "reintento", conservarArchivos: true, registroId: registroDueno };
    }
    return { tipo: "colision", conservarArchivos: true, registroId: registroDueno };
  }

  const mismaAplicacion = dueno.aplica_a === aplicaA;
  const mismaUnidad = String(dueno.unidad_cultivo_id || "") === String(unidadCultivoId || "");
  if (mismaAplicacion && mismaUnidad) {
    return { tipo: "reintento", conservarArchivos: true, registroId: registroDueno };
  }
  return { tipo: "colision", conservarArchivos: true, registroId: registroDueno };
}

export function decidirRespuestaFotosYaGuardadas(clasificacion) {
  switch (clasificacion?.tipo) {
    case "reintento":
      return {
        error: MENSAJE_REINTENTO,
        yaGuardado: true,
        conservarArchivos: true,
        registroId: clasificacion.registroId,
      };
    case "colision":
      return {
        error: MENSAJE_COLISION,
        yaGuardado: false,
        conservarArchivos: true,
        reintentarConFotosNuevas: true,
      };
    case "no_acreditado":
      return {
        error: MENSAJE_NO_ACREDITADO,
        yaGuardado: false,
        conservarArchivos: true,
      };
    default: {
      const tipoNoContemplado = clasificacion?.tipo;
      throw new Error(`Clasificación de fotos no contemplada: ${String(tipoNoContemplado)}`);
    }
  }
}

export function resolverErrorFotosYaGuardadas(mensaje, contexto) {
  if (mensaje !== MENSAJE_FOTOS_YA_GUARDADAS) return null;
  return decidirRespuestaFotosYaGuardadas(clasificarFotosYaGuardadas(contexto));
}

function marcaDeTipo(tipo) {
  if (tipo === "ambiente" || tipo === "plantas") return tipo;
  return null;
}

// Recorre los payloads ya armados. `guardar` es la acción (crear o editar), inyectada.
export async function ejecutarEnvioRegistros({
  payloads,
  fotosSubidas = null,
  editando = false,
  manejoLocal = true,
  creadoParcial = { ambiente: false, plantas: false },
  guardar,
}) {
  const marcas = {
    ambiente: Boolean(creadoParcial.ambiente),
    plantas: Boolean(creadoParcial.plantas),
  };
  const asignados = asignarFotosEnviadas(payloads, fotosSubidas, { editando });
  const enviados = [];
  let guardados = 0;

  for (const item of asignados) {
    const resultado = await guardar(item.datos);
    enviados.push({ tipo: item.tipo, datos: item.datos, resultado });

    if (resultado?.error) {
      const marca = resultado.yaGuardado ? marcaDeTipo(item.tipo) : null;
      if (marca) marcas[marca] = true;
      const error =
        !resultado.yaGuardado && marcas.ambiente && item.tipo === "plantas"
          ? `Se guardó el registro de ambiente, pero falló el de plantas: ${resultado.error} Reintentá para completar solo plantas.`
          : resultado.error;
      return {
        error,
        marcas,
        enviados,
        guardados,
        limpiar: false,
        delegado: false,
        descartarFotosLocales: Boolean(
          resultado.archivosLimpiados || resultado.reintentarConFotosNuevas
        ),
      };
    }

    if (!manejoLocal) {
      return {
        error: "",
        marcas,
        enviados,
        guardados: 0,
        limpiar: false,
        delegado: true,
        descartarFotosLocales: false,
      };
    }

    const marca = marcaDeTipo(item.tipo);
    if (marca) marcas[marca] = true;
    guardados += 1;
  }

  const completo = asignados.length > 0 && guardados === asignados.length;
  return {
    error: "",
    marcas: completo ? { ambiente: false, plantas: false } : marcas,
    enviados,
    guardados,
    limpiar: completo,
    delegado: false,
    descartarFotosLocales: false,
  };
}
