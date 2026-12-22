const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function tokenDePieza(base, piezaId = "") {
  if (!/^[a-f0-9]{32}$/.test(base)) return "";
  const pieza = String(piezaId || "").toLowerCase();
  if (!pieza) return base;
  if (!UUID.test(pieza)) return "";
  const material = `${base}:${pieza}`;
  const semillas = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
  return semillas.map((semilla) => {
    let hash = semilla;
    for (let i = 0; i < material.length; i += 1) {
      hash ^= material.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }).join("");
}
