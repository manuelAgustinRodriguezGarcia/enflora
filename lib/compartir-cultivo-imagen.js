import { tipoPorFirma } from "@/lib/fotos";

function quitarExifJpeg(bytes) {
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const salida = [0xff, 0xd8];
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) {
      salida.push(...bytes.slice(i));
      break;
    }
    const marcador = bytes[i + 1];
    if (marcador === 0xda) {
      salida.push(...bytes.slice(i));
      break;
    }
    if (marcador === 0xd9) {
      salida.push(0xff, 0xd9);
      break;
    }
    if (marcador === 0x00 || (marcador >= 0xd0 && marcador <= 0xd7)) {
      salida.push(0xff, marcador);
      i += 2;
      continue;
    }
    if (i + 3 >= bytes.length) break;
    const largo = (bytes[i + 2] << 8) | bytes[i + 3];
    const siguiente = i + 2 + largo;
    const esMetadato = marcador === 0xe1 || marcador === 0xe2 || marcador === 0xed || marcador === 0xfe;
    if (!esMetadato) {
      salida.push(...bytes.slice(i, Math.min(siguiente, bytes.length)));
    }
    i = siguiente;
  }
  return Uint8Array.from(salida);
}

function quitarMetadatosPng(bytes) {
  if (!bytes || bytes.length < 8) return bytes;
  const firma = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (firma.some((valor, indice) => bytes[indice] !== valor)) return bytes;
  const salida = [...firma];
  let i = 8;
  const prohibidos = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);
  while (i + 12 <= bytes.length) {
    const largo = (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
    const tipo = String.fromCharCode(bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7]);
    const total = 12 + largo;
    if (largo < 0 || i + total > bytes.length) break;
    if (!prohibidos.has(tipo)) salida.push(...bytes.slice(i, i + total));
    i += total;
    if (tipo === "IEND") break;
  }
  return Uint8Array.from(salida);
}

function quitarMetadatosWebp(bytes) {
  if (!bytes || bytes.length < 16) return bytes;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== "RIFF" || webp !== "WEBP") return bytes;
  const chunks = [];
  let i = 12;
  while (i + 8 <= bytes.length) {
    const tipo = String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
    const largo = bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24);
    const total = 8 + largo + (largo % 2);
    if (largo < 0 || i + 8 + largo > bytes.length) break;
    if (tipo !== "EXIF" && tipo !== "XMP ") {
      chunks.push(bytes.slice(i, Math.min(i + total, bytes.length)));
    }
    i += total;
  }
  const cuerpo = chunks.reduce((suma, chunk) => suma + chunk.length, 0);
  const salida = new Uint8Array(12 + cuerpo);
  salida.set(bytes.slice(0, 12), 0);
  let offset = 12;
  for (const chunk of chunks) {
    salida.set(chunk, offset);
    offset += chunk.length;
  }
  const tamano = salida.length - 8;
  salida[4] = tamano & 0xff;
  salida[5] = (tamano >> 8) & 0xff;
  salida[6] = (tamano >> 16) & 0xff;
  salida[7] = (tamano >> 24) & 0xff;
  return salida;
}

export function sanitizarImagenCompartida(bytes) {
  const buffer = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const tipo = tipoPorFirma(buffer);
  if (tipo === "image/jpeg") return { tipo, bytes: quitarExifJpeg(buffer) };
  if (tipo === "image/png") return { tipo, bytes: quitarMetadatosPng(buffer) };
  if (tipo === "image/webp") return { tipo, bytes: quitarMetadatosWebp(buffer) };
  return { tipo: "", bytes: null };
}

export function cabecerasImagenPublica(tipo) {
  return {
    "content-type": tipo,
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex, nofollow",
    "x-content-type-options": "nosniff",
  };
}
