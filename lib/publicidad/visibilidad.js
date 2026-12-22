export const UMBRAL_IMPRESION = 0.5;
export const ESPERA_IMPRESION_MS = 1000;

export function condicionesImpresion({
  cargada = false,
  fallida = false,
  ratio = 0,
  documentoVisible = false,
  menuAbierto = true,
} = {}) {
  return cargada === true
    && fallida !== true
    && documentoVisible === true
    && menuAbierto !== false
    && typeof ratio === "number"
    && ratio >= UMBRAL_IMPRESION;
}

export function avanzarImpresion(estado, ahora, condiciones) {
  const actual = estado || { inicio: null, contada: false };
  if (actual.contada) return { inicio: actual.inicio, contada: true, lista: false };
  if (!condiciones || !Number.isFinite(ahora)) return { inicio: null, contada: false, lista: false };
  if (actual.inicio == null) return { inicio: ahora, contada: false, lista: false };
  if (ahora - actual.inicio >= ESPERA_IMPRESION_MS) return { inicio: actual.inicio, contada: true, lista: true };
  return { inicio: actual.inicio, contada: false, lista: false };
}
