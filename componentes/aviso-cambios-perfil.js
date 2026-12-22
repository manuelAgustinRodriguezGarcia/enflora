"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ModalConfirmacion } from "@/componentes/modal-confirmacion";
import {
  MARCA_GUARDIA_PERFIL,
  consumirSalidaPerfilPendiente,
  destinoNavegacionPerfil,
  esDestinoExterno,
  esNavegacionSalidaPerfil,
  guardarSalidaPerfilPendiente,
  limpiarSalidaPerfilPendiente,
} from "@/lib/perfil/salida-sin-guardar";

function guardiaPerfilActiva(estado = window.history.state) {
  return Boolean(estado?.[MARCA_GUARDIA_PERFIL]) && window.location.pathname === "/perfil";
}

function activarGuardiaPerfil() {
  if (typeof window === "undefined" || guardiaPerfilActiva()) return;
  const actual = window.history.state;
  const base = actual && typeof actual === "object" ? actual : {};
  window.history.pushState({ ...base, __NA: true, [MARCA_GUARDIA_PERFIL]: true }, "", window.location.href);
}

function destinoClicable(evento) {
  if (evento.defaultPrevented) return null;
  if (evento.button !== 0) return null;
  if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return null;
  const anchor = evento.target.closest?.("a[href]");
  if (!anchor) return null;
  if (anchor.target && anchor.target !== "_self") return null;
  if (anchor.hasAttribute("download")) return null;
  return anchor.getAttribute("href");
}

export function AvisoCambiosPerfil({ sucio, onGuardar, onDescartar }) {
  const router = useRouter();
  const saliendoRef = useRef(false);
  const [abierto, setAbierto] = useState(false);
  const [destinoHref, setDestinoHref] = useState("");
  const [porRetroceso, setPorRetroceso] = useState(false);
  const [pendiente, setPendiente] = useState(false);
  const [error, setError] = useState("");

  const navegarSalida = useCallback(
    (href, retroceso) => {
      limpiarSalidaPerfilPendiente();
      saliendoRef.current = true;
      if (retroceso) {
        router.back();
        return;
      }
      if (!href) return;
      if (esDestinoExterno(href)) {
        window.location.assign(href);
        return;
      }
      router.push(destinoNavegacionPerfil(href) || href);
    },
    [router],
  );

  const completarSalida = useCallback(
    (href, retroceso) => {
      setAbierto(false);
      setDestinoHref("");
      setPorRetroceso(false);
      setError("");
      setPendiente(false);
      navegarSalida(href, retroceso);
    },
    [navegarSalida],
  );

  const pedirSalida = useCallback((href, retroceso = false) => {
    setError("");
    setDestinoHref(href || "");
    setPorRetroceso(Boolean(retroceso));
    setAbierto(true);
  }, []);

  useEffect(() => {
    const pendienteSalida = consumirSalidaPerfilPendiente();
    if (!pendienteSalida) return;
    navegarSalida(pendienteSalida.href, pendienteSalida.porRetroceso);
  }, [navegarSalida]);

  useEffect(() => {
    function onClickCapture(evento) {
      if (!sucio || saliendoRef.current) return;
      const href = destinoClicable(evento);
      if (!esNavegacionSalidaPerfil(window.location.pathname, href)) return;
      evento.preventDefault();
      evento.stopPropagation();
      pedirSalida(href, false);
    }

    document.addEventListener("click", onClickCapture, true);
    return () => document.removeEventListener("click", onClickCapture, true);
  }, [pedirSalida, sucio]);

  useEffect(() => {
    if (!sucio) return undefined;

    activarGuardiaPerfil();

    function onPopState(evento) {
      if (saliendoRef.current || evento.state?.[MARCA_GUARDIA_PERFIL]) return;
      evento.stopImmediatePropagation?.();
      activarGuardiaPerfil();
      pedirSalida("", true);
    }

    window.addEventListener("popstate", onPopState, true);
    return () => window.removeEventListener("popstate", onPopState, true);
  }, [sucio, pedirSalida]);

  useEffect(() => {
    if (!sucio) return undefined;

    function onBeforeUnload(evento) {
      evento.preventDefault();
      evento.returnValue = "";
    }

    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [sucio]);

  async function guardarYSalir() {
    if (pendiente) return;
    setPendiente(true);
    setError("");
    guardarSalidaPerfilPendiente({ href: destinoHref, porRetroceso });
    const ok = await onGuardar?.();
    if (!ok) {
      limpiarSalidaPerfilPendiente();
      setPendiente(false);
      setError("No se pudieron guardar los cambios.");
      return;
    }
    completarSalida(destinoHref, porRetroceso);
  }

  function descartarYSalir() {
    if (pendiente) return;
    onDescartar?.();
    completarSalida(destinoHref, porRetroceso);
  }

  return (
    <ModalConfirmacion
      abierto={abierto}
      onCerrar={() => {
        if (pendiente) return;
        setAbierto(false);
        setDestinoHref("");
        setPorRetroceso(false);
        setError("");
      }}
      titulo="No guardaste tus cambios"
      className="modal--salida-perfil"
      mostrarCancelar={false}
      textoConfirmarSecundario="Descartar cambios"
      varianteConfirmarSecundario="gris"
      onConfirmarSecundario={descartarYSalir}
      textoConfirmar={pendiente ? "Guardando..." : "Guardar cambios"}
      onConfirmar={() => {
        void guardarYSalir();
      }}
      pendiente={pendiente}
      error={error}
    />
  );
}
