"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ImageUp } from "lucide-react";
import { textoAyudaImagenComercio, textoMedidaComercio, validarArchivoComercio } from "@/lib/publicidad/comercio-imagenes";

function vistaInicialDe(url, vista) {
  if (vista) return vista;
  return /^https?:\/\//i.test(url) ? url : "";
}

export function CargaImagenComercio({ rol, titulo, urlInicial = "", vistaInicial = "", ocupado = false, anunciar = false, onCambio }) {
  const campo = useId();
  const entrada = useRef(null);
  const local = useRef("");
  const [url, setUrl] = useState(urlInicial);
  const [vista, setVista] = useState(() => vistaInicialDe(urlInicial, vistaInicial));
  const [archivo, setArchivo] = useState(null);
  const [error, setError] = useState("");
  const [arrastre, setArrastre] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [borrador, setBorrador] = useState("");
  const firma = `${urlInicial}\n${vistaInicial}`;
  const [firmaVista, setFirmaVista] = useState(firma);

  if (firma !== firmaVista && !archivo) {
    setFirmaVista(firma);
    setUrl(urlInicial);
    setVista(vistaInicialDe(urlInicial, vistaInicial));
    setError("");
  }

  useEffect(() => {
    onCambio({ url, archivo, leyendo });
  }, [url, archivo, leyendo, onCambio]);

  useEffect(() => () => {
    if (local.current) URL.revokeObjectURL(local.current);
  }, []);

  async function elegir(nuevo) {
    if (!nuevo || ocupado || leyendo) return;
    setLeyendo(true);
    setError("");
    try {
      if (nuevo.size > 1024 * 1024) {
        setError("El archivo supera el máximo de 1 MiB.");
        return;
      }
      const bytes = new Uint8Array(await nuevo.arrayBuffer());
      const resultado = validarArchivoComercio({ nombre: nuevo.name, mime: nuevo.type, bytes });
      if (!resultado.ok) {
        setError(resultado.error || "Elegí un JPG, PNG o WEBP.");
        return;
      }
      if (local.current) URL.revokeObjectURL(local.current);
      const objeto = URL.createObjectURL(nuevo);
      local.current = objeto;
      setArchivo(nuevo);
      setVista(objeto);
    } catch {
      setError("No se pudo leer el archivo.");
    } finally {
      setLeyendo(false);
    }
  }

  function quitar() {
    if (ocupado) return;
    if (local.current) URL.revokeObjectURL(local.current);
    local.current = "";
    setArchivo(null);
    setUrl("");
    setVista("");
    setError("");
    setBorrador("");
  }

  function usarExterna() {
    if (ocupado) return;
    const limpia = borrador.trim();
    if (!limpia) {
      setError("Pegá una URL https o cerrá esta opción.");
      return;
    }
    let parsed;
    try {
      parsed = new URL(limpia);
    } catch {
      setError("Esa URL no se puede usar.");
      return;
    }
    if (parsed.protocol !== "https:") {
      setError("La URL externa tiene que empezar con https://.");
      return;
    }
    if (parsed.href.includes("/object/sign/") || parsed.href.toLowerCase().includes("token=") || parsed.href.startsWith("blob:") || parsed.href.startsWith("data:")) {
      setError("Ese enlace es temporal. Subí el archivo o pegá la dirección pública de la imagen.");
      return;
    }
    if (local.current) URL.revokeObjectURL(local.current);
    local.current = "";
    setArchivo(null);
    setUrl(limpia);
    setVista(limpia);
    setBorrador("");
    setError("");
  }

  const nombre = rol === "logo" ? "logo" : "banner";
  const ocupada = ocupado || leyendo;

  return (
    <div className={`comercio-imagen comercio-imagen--${rol}`}>
      <input type="hidden" name={nombre} value={url} />
      <p className="comercio-imagen__titulo">{titulo}</p>
      <p className="comercio-imagen__ayuda" id={`${campo}-ayuda`}>{textoAyudaImagenComercio(rol)}</p>
      <div
        className={arrastre ? "comercio-imagen__zona comercio-imagen__zona--activa" : "comercio-imagen__zona"}
        onDragEnter={(evento) => {
          evento.preventDefault();
          setArrastre(true);
        }}
        onDragOver={(evento) => {
          evento.preventDefault();
          setArrastre(true);
        }}
        onDragLeave={() => setArrastre(false)}
        onDrop={(evento) => {
          evento.preventDefault();
          setArrastre(false);
          void elegir(evento.dataTransfer.files?.[0]);
        }}
      >
        <ImageUp aria-hidden="true" size={28} />
        {vista ? (
          <div className={`comercio-imagen__vista comercio-imagen__vista--${rol}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={vista} alt="" />
          </div>
        ) : (
          <p className="comercio-imagen__vacio">Soltá la imagen acá o elegila desde el dispositivo.</p>
        )}
        <input
          ref={entrada}
          id={campo}
          className="comercio-imagen__archivo"
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          aria-describedby={`${campo}-ayuda ${campo}-medida`}
          disabled={ocupada}
          onChange={(evento) => {
            const elegido = evento.target.files?.[0];
            evento.target.value = "";
            void elegir(elegido);
          }}
        />
        <div className="comercio-imagen__acciones">
          <button className="admin-dash__actualizar" type="button" disabled={ocupada} onClick={() => entrada.current?.click()}>
            {vista ? "Reemplazar" : "Seleccionar imagen"}
          </button>
          {vista ? (
            <button className="admin-dash__actualizar" type="button" disabled={ocupada} onClick={quitar}>
              Quitar
            </button>
          ) : null}
        </div>
        {leyendo || anunciar ? <p role="status">{leyendo ? "Leyendo imagen…" : "Subiendo imagen…"}</p> : null}
        {error ? <p className="admin-dash__aviso" role="alert">{error}</p> : null}
        <p className="comercio-imagen__medida" id={`${campo}-medida`}>{textoMedidaComercio(rol)} JPG, JPEG, PNG o WEBP.</p>
      </div>
      <details className="comercio-imagen__externa">
        <summary>Usar una URL externa</summary>
        <label className="admin-planes__campo">
          Dirección https
          <input value={borrador} onChange={(evento) => setBorrador(evento.target.value)} maxLength={500} placeholder="https://" disabled={ocupada} />
        </label>
        <button className="admin-dash__actualizar" type="button" disabled={ocupada} onClick={usarExterna}>
          Usar esta URL
        </button>
      </details>
    </div>
  );
}
