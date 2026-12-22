import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { hashTokenCompartirValido, tokenCompartirValido } from "@/lib/compartir-cultivo";

const PREFIJO = "v1";

export function generarTokenCompartir() {
  return randomBytes(32).toString("base64url");
}

export function hashTokenCompartir(token) {
  if (!tokenCompartirValido(token)) return "";
  return createHash("sha256").update(String(token), "utf8").digest("hex");
}

function secretoCifradoNuevo(env = process.env) {
  return String(env.ENFLORA_COMPARTIR_CLAVE || "").trim();
}

function secretosDescifrado(env = process.env) {
  const propia = secretoCifradoNuevo(env);
  const legado = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const lista = [];
  if (propia) lista.push(propia);
  if (legado && legado !== propia) lista.push(legado);
  return lista;
}

function claveDesdeSecreto(secreto) {
  if (!secreto) return null;
  return scryptSync(secreto, "enflora-compartir-cultivo", 32);
}

function descifrarConClave(partes, clave) {
  try {
    const iv = Buffer.from(partes[1], "base64url");
    const tag = Buffer.from(partes[2], "base64url");
    const cifrado = Buffer.from(partes[3], "base64url");
    const decipher = createDecipheriv("aes-256-gcm", clave, iv);
    decipher.setAuthTag(tag);
    const token = Buffer.concat([decipher.update(cifrado), decipher.final()]).toString("utf8");
    return tokenCompartirValido(token) ? token : "";
  } catch {
    return "";
  }
}

export function cifrarTokenCompartir(token, env = process.env) {
  if (!tokenCompartirValido(token)) return "";
  const clave = claveDesdeSecreto(secretoCifradoNuevo(env));
  if (!clave) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", clave, iv);
  const cifrado = Buffer.concat([cipher.update(String(token), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIJO}.${iv.toString("base64url")}.${tag.toString("base64url")}.${cifrado.toString("base64url")}`;
}

export function descifrarTokenCompartir(valor, env = process.env) {
  const partes = String(valor || "").split(".");
  if (partes.length !== 4 || partes[0] !== PREFIJO) return "";
  for (const secreto of secretosDescifrado(env)) {
    const token = descifrarConClave(partes, claveDesdeSecreto(secreto));
    if (token) return token;
  }
  return "";
}

export function hashesIguales(a, b) {
  if (!hashTokenCompartirValido(a) || !hashTokenCompartirValido(b)) return false;
  const izquierda = Buffer.from(a, "hex");
  const derecha = Buffer.from(b, "hex");
  if (izquierda.length !== derecha.length) return false;
  return izquierda.equals(derecha);
}
