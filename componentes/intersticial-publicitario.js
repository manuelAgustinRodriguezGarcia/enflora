"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { medirCampana } from "@/componentes/enlace-banner";
import { superficieIntersticialPermitida } from "@/lib/promociones";

const ESPERA_MS = 600;
const SALIDA_MS = 180;

function capaAbierta() {
  return Boolean(document.querySelector("[role='dialog'], [aria-modal='true']"));
}

function formularioEnCurso() {
  const activo = document.activeElement;
  if (!activo || activo === document.body) return false;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(activo.tagName) || activo.isContentEditable;
}

function precargar(url) {
  return new Promise((resolver) => {
    const imagen = new Image();
    imagen.onload = () => resolver(true);
    imagen.onerror = () => resolver(false);
    imagen.src = url;
  });
}

export function IntersticialPublicitario() {
  const pathname = usePathname();
  const carga = useRef(pathname);
  const previo = useRef(null);
  const cierre = useRef(null);
  const medido = useRef("");
  const [pieza, setPieza] = useState(null);
  const [visible, setVisible] = useState(false);
  const [saliendo, setSaliendo] = useState(false);

  useEffect(() => {
    if (!pathname || pathname === carga.current || !superficieIntersticialPermitida(pathname) || visible) return undefined;
    let cancelado = false;
    const id = window.setTimeout(async () => {
      if (cancelado || document.visibilityState !== "visible" || capaAbierta() || formularioEnCurso()) return;
      let respuesta;
      try {
        respuesta = await fetch(`/api/publicidad/intersticial?superficie=${encodeURIComponent(pathname)}`, { cache: "no-store" });
      } catch {
        return;
      }
      if (!respuesta.ok || cancelado) return;
      const cuerpo = await respuesta.json().catch(() => null);
      const anuncio = cuerpo?.anuncio;
      if (!anuncio?.bannerUrl || !anuncio.campanaId || !anuncio.piezaId) return;
      const cargo = await precargar(anuncio.bannerUrl);
      if (!cargo || cancelado || capaAbierta() || formularioEnCurso()) return;
      let reclamo;
      try {
        reclamo = await fetch("/api/publicidad/intersticial", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ campana: anuncio.campanaId, pieza: anuncio.piezaId }),
        });
      } catch {
        return;
      }
      const cuerpoReclamo = await reclamo.json().catch(() => null);
      if (!cuerpoReclamo?.reclamado || cancelado) return;
      previo.current = document.activeElement;
      setPieza(anuncio);
      setVisible(true);
    }, ESPERA_MS);
    return () => {
      cancelado = true;
      window.clearTimeout(id);
    };
  }, [pathname, visible]);

  useEffect(() => {
    if (!visible || !pieza || medido.current === pieza.piezaId) return;
    medido.current = pieza.piezaId;
    medirCampana(pieza.campanaId, "impresion", pieza.piezaId);
  }, [visible, pieza]);

  useEffect(() => {
    if (!visible) return undefined;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    cierre.current?.focus();
    function tecla(evento) {
      if (evento.key === "Escape") {
        evento.preventDefault();
        setSaliendo(true);
      }
      if (evento.key !== "Tab" || !cierre.current) return;
      const nodos = [...document.querySelectorAll(".intersticial a, .intersticial button")];
      if (!nodos.length) return;
      const primero = nodos[0];
      const ultimo = nodos[nodos.length - 1];
      if (evento.shiftKey && document.activeElement === primero) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault();
        primero.focus();
      }
    }
    document.addEventListener("keydown", tecla);
    return () => {
      document.body.style.overflow = anterior;
      document.removeEventListener("keydown", tecla);
      if (previo.current instanceof HTMLElement) previo.current.focus();
    };
  }, [visible]);

  useEffect(() => {
    if (!saliendo) return undefined;
    const id = window.setTimeout(() => {
      setVisible(false);
      setPieza(null);
      setSaliendo(false);
    }, SALIDA_MS);
    return () => window.clearTimeout(id);
  }, [saliendo]);

  if (!visible || !pieza) return null;

  const externo = pieza.enlace.startsWith("https://");
  const interno = pieza.enlace.startsWith("/");

  return (
    <div className={saliendo ? "intersticial intersticial--sale" : "intersticial"} role="dialog" aria-modal="true" aria-labelledby="intersticial-titulo">
      <div className="intersticial__pieza">
        <button ref={cierre} className="intersticial__cerrar" type="button" onClick={() => setSaliendo(true)}>
          Cerrar
        </button>
        <p id="intersticial-titulo" className="intersticial__anunciante">{pieza.nombre}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="intersticial__imagen" src={pieza.bannerUrl} alt={pieza.textoAlt || pieza.titulo || "Publicidad"} />
        {pieza.titulo ? <p className="intersticial__titulo">{pieza.titulo}</p> : null}
        {pieza.descripcion ? <p className="intersticial__descripcion">{pieza.descripcion}</p> : null}
        {pieza.cta && (externo || interno) ? (
          <a
            className="intersticial__cta"
            href={pieza.enlace}
            target={externo ? "_blank" : undefined}
            rel={externo ? "noopener noreferrer sponsored" : undefined}
            onClick={() => medirCampana(pieza.campanaId, "clic", pieza.piezaId)}
          >
            {pieza.cta}
          </a>
        ) : null}
      </div>
    </div>
  );
}
