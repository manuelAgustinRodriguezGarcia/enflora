const VENTANA_MS = 60 * 1000;
const TOPE_PUBLICO = 60;
const TOPE_IMAGEN = 120;
const TOPE_GESTION = 30;

const cubetas = new Map();

function claveCubeta(tipo, id) {
  return `${tipo}:${id}`;
}

function limpiar(ahora) {
  if (cubetas.size < 4000) return;
  for (const [clave, item] of cubetas.entries()) {
    if (ahora - item.inicio > VENTANA_MS) cubetas.delete(clave);
  }
}

export function permitirSolicitudCompartir(tipo, id, ahora = Date.now()) {
  const tope = tipo === "imagen" ? TOPE_IMAGEN : tipo === "gestion" ? TOPE_GESTION : TOPE_PUBLICO;
  const clave = claveCubeta(tipo, String(id || "anon"));
  limpiar(ahora);
  const actual = cubetas.get(clave);
  if (!actual || ahora - actual.inicio > VENTANA_MS) {
    cubetas.set(clave, { inicio: ahora, cuenta: 1 });
    return true;
  }
  if (actual.cuenta >= tope) return false;
  actual.cuenta += 1;
  return true;
}

export function reiniciarLimitesCompartir() {
  cubetas.clear();
}

export function ipDeSolicitud(request) {
  const reenviada = String(request?.headers?.get?.("x-forwarded-for") || "")
    .split(",")[0]
    .trim();
  if (reenviada) return reenviada.slice(0, 80);
  const real = String(request?.headers?.get?.("x-real-ip") || "").trim();
  return real.slice(0, 80) || "local";
}
