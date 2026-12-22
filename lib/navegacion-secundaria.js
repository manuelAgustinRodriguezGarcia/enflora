function rutaDe(href) {
  const texto = typeof href === "string" ? href : "";
  const corte = texto.indexOf("?");
  const camino = corte === -1 ? texto : texto.slice(0, corte);
  if (camino.length > 1 && camino.endsWith("/")) return camino.slice(0, -1);
  return camino;
}

export function seccionSecundariaActiva(ruta, href, hermanas = []) {
  const actual = rutaDe(ruta);
  const propia = rutaDe(href);
  if (!actual || !propia) return false;
  if (actual === propia) return true;
  if (!actual.startsWith(`${propia}/`)) return false;
  return !hermanas.some((otra) => {
    const candidata = rutaDe(otra);
    if (!candidata || candidata.length <= propia.length) return false;
    return actual === candidata || actual.startsWith(`${candidata}/`);
  });
}
