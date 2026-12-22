"use client";

import { useEffect, useRef, useState } from "react";
import { EnlaceBanner, medirCampana } from "@/componentes/enlace-banner";
import { condicionesImpresion, ESPERA_IMPRESION_MS } from "@/lib/publicidad/visibilidad";
import { etiquetaPieza } from "@/lib/promociones";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UMBRALES = [0, 0.25, 0.5, 0.75, 1];

export function PiezaPublicitaria({ campaña, sutil = false, enlace = "", externo = false, variante = "pagina" }) {
  const caja = useRef(null);
  const imagenRef = useRef(null);
  const [url, setUrl] = useState(campaña?.bannerUrl || "");
  const [visible, setVisible] = useState(true);
  const [cargada, setCargada] = useState(false);
  const renovada = useRef(false);
  const campanaId = campaña?.campanaId || "";

  useEffect(() => {
    const nodo = imagenRef.current;
    if (nodo?.complete && nodo.naturalWidth > 0) setCargada(true);
  }, [url]);

  useEffect(() => {
    const nodo = caja.current;
    if (!nodo || !visible || !url || !campanaId) return undefined;
    let ratio = 0;
    let temporizador = 0;
    let contada = false;
    let documentoVisible = typeof document === "undefined" || document.visibilityState === "visible";

    const cortar = () => {
      window.clearTimeout(temporizador);
      temporizador = 0;
    };
    const evaluar = () => {
      if (contada) return;
      const sigue = condicionesImpresion({
        cargada,
        fallida: false,
        ratio,
        documentoVisible,
        menuAbierto: true,
      });
      if (!sigue) {
        cortar();
        return;
      }
      if (temporizador) return;
      temporizador = window.setTimeout(() => {
        temporizador = 0;
        if (contada) return;
        contada = true;
        medirCampana(campanaId, "impresion", campaña?.piezaId || "");
      }, ESPERA_IMPRESION_MS);
    };

    let observer = null;
    if (typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver((entradas) => {
        ratio = entradas[0]?.intersectionRatio || 0;
        evaluar();
      }, { threshold: UMBRALES });
      observer.observe(nodo);
    }
    const alDocumento = () => {
      documentoVisible = document.visibilityState === "visible";
      evaluar();
    };
    document.addEventListener("visibilitychange", alDocumento);
    evaluar();

    return () => {
      cortar();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", alDocumento);
    };
  }, [campanaId, campaña?.piezaId, cargada, url, visible]);

  if (!visible || !url) return null;

  const etiqueta = etiquetaPieza(campaña?.tipo);
  const alt = campaña?.textoAlt || `${etiqueta} de ${campaña?.nombre || "ENFLORA"}`;
  const menu = variante === "menu";
  const imagen = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={imagenRef}
      className="banner-publicitario__img"
      src={url}
      alt={alt}
      width={menu ? 1200 : 640}
      height={menu ? 300 : 160}
      loading={menu ? "eager" : "lazy"}
      decoding={menu ? "sync" : "async"}
      fetchPriority={menu ? "high" : "auto"}
      onLoad={() => setCargada(true)}
      onError={() => {
        const piezaId = campaña?.renovable ? campaña.piezaId : "";
        if (!UUID.test(String(piezaId || "")) || renovada.current) {
          setVisible(false);
          return;
        }
        renovada.current = true;
        fetch("/api/publicidad/vista", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ pieza: piezaId }),
        })
          .then((respuesta) => (respuesta.ok ? respuesta.json() : null))
          .then((cuerpo) => {
            if (typeof cuerpo?.url === "string" && cuerpo.url.startsWith("https://")) {
              setCargada(false);
              setUrl(cuerpo.url);
            } else setVisible(false);
          })
          .catch(() => setVisible(false));
      }}
    />
  );
  const clases = [
    "banner-publicitario",
    sutil ? "banner-publicitario--sutil" : "",
    menu ? "banner-publicitario--menu" : "",
  ].filter(Boolean).join(" ");

  return (
    <aside ref={caja} className={clases} aria-label={etiqueta}>
      {enlace && campanaId ? (
        <EnlaceBanner href={enlace} campanaId={campanaId} piezaId={campaña?.piezaId || ""} externo={externo} medirAlMontar={false}>
          {imagen}
        </EnlaceBanner>
      ) : enlace ? (
        <a className="banner-publicitario__enlace" href={enlace} target="_blank" rel="noopener noreferrer sponsored">
          {imagen}
        </a>
      ) : (
        <div className="banner-publicitario__enlace">{imagen}</div>
      )}
    </aside>
  );
}
