"use client";

import { useEffect } from "react";
import { tokenDePieza } from "@/lib/publicidad/medicion";

const CLAVE = "enflora-publicidad-token";

function tokenSesion() {
  try {
    const actual = sessionStorage.getItem(CLAVE);
    if (typeof actual === "string" && /^[a-f0-9]{32}$/.test(actual)) return actual;
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const nuevo = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(CLAVE, nuevo);
    return nuevo;
  } catch {
    return "";
  }
}

function registrar(campanaId, tipo, token, piezaId) {
  if (!campanaId || !token) return;
  const cuerpo = { campana: campanaId, tipo, token };
  if (piezaId) cuerpo.pieza = piezaId;
  fetch("/api/publicidad/evento", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
    keepalive: true,
  }).catch(() => {});
}

export function medirCampana(campanaId, tipo, piezaId = "") {
  const base = tokenSesion();
  const pieza = String(piezaId || "").toLowerCase();
  registrar(campanaId, tipo, tokenDePieza(base, pieza), pieza);
}

export function RegistroImpresion({ campanaId }) {
  useEffect(() => {
    medirCampana(campanaId, "impresion");
  }, [campanaId]);
  return null;
}

export function EnlaceBanner({ href, campanaId, piezaId = "", children, externo = true, className = "banner-publicitario__enlace", medirAlMontar = true }) {
  useEffect(() => {
    if (!medirAlMontar) return;
    medirCampana(campanaId, "impresion", piezaId);
  }, [campanaId, medirAlMontar, piezaId]);

  return (
    <a
      className={className}
      href={href}
      target={externo ? "_blank" : undefined}
      rel={externo ? "noopener noreferrer sponsored" : undefined}
      onClick={() => medirCampana(campanaId, "clic", piezaId)}
    >
      {children}
    </a>
  );
}
