"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { BannerMenuMas } from "@/componentes/banner-menu-mas";
import { CerrarSesion } from "@/componentes/cerrar-sesion";
import { IconoNavegacion } from "@/componentes/icono-navegacion";
import { PerfilMenuMas, precargarPerfilMenuMas } from "@/componentes/perfil-menu-mas";
import { toque, transicionRapida, transicionToque } from "@/lib/animaciones";
import { DESTINOS_MAS, DESTINOS_NAVEGACION, destinoActivo, esRutaApp } from "@/lib/navegacion";
import { decidirReservaMenu, guardarReservaMenu, menuMasVisibleEnPantalla, precargarImagenMenu } from "@/lib/publicidad/menu";
import { superficiePermitePublicidad } from "@/lib/promociones";

const Enlace = motion.create(Link);
const CURVA_PANEL = [0.22, 1, 0.36, 1];

export function BottomNav({ oculto = false }) {
  const ruta = usePathname();
  const reducido = useReducedMotion();
  const [destinoPendiente, setDestinoPendiente] = useState(null);
  const [masAbierto, setMasAbierto] = useState(false);
  const [avisoMenu, setAvisoMenu] = useState(null);
  const [avisoSutil, setAvisoSutil] = useState(false);
  const [rutaVista, setRutaVista] = useState(ruta);
  const panelId = useId();
  const masRef = useRef(null);
  const panelRef = useRef(null);
  const reservaMenu = useRef(null);
  const pedidoMenu = useRef(0);
  const rutaMenu = useRef(ruta);
  const cargaMenu = useRef(null);
  const avisoListo = useRef(null);
  const masAbiertoRef = useRef(false);
  const omitirAvisoTarde = useRef(false);

  if (ruta !== rutaVista) {
    setRutaVista(ruta);
    setDestinoPendiente(null);
    setMasAbierto(false);
    setAvisoMenu(null);
    setAvisoSutil(false);
  }

  useEffect(() => {
    if (!destinoPendiente) return undefined;
    const id = window.setTimeout(() => setDestinoPendiente(null), 1000);
    return () => window.clearTimeout(id);
  }, [destinoPendiente]);

  useEffect(() => {
    if (!masAbierto) return undefined;

    const panel = panelRef.current;
    const cerrar = panel?.querySelector("[data-cerrar-mas]");
    if (cerrar instanceof HTMLElement) cerrar.focus();

    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const enfocar = (evento) => {
      if (evento.key === "Escape") {
        evento.preventDefault();
        omitirAvisoTarde.current = false;
        masAbiertoRef.current = false;
        setMasAbierto(false);
        masRef.current?.focus();
        return;
      }
      if (evento.key !== "Tab" || !panel) return;
      const focos = [...panel.querySelectorAll("a, button")];
      const primero = focos[0];
      const ultimo = focos[focos.length - 1];
      if (!primero || !ultimo) return;
      if (evento.shiftKey && document.activeElement === primero) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault();
        primero.focus();
      }
    };

    document.addEventListener("keydown", enfocar);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", enfocar);
    };
  }, [masAbierto]);

  const aplicarAvisoMenu = useCallback((superficie, anuncio, sutil) => {
    if (rutaMenu.current !== superficie) return;
    avisoListo.current = { superficie, anuncio: anuncio || null, sutil: sutil === true };
    if (masAbiertoRef.current && omitirAvisoTarde.current) return;
    setAvisoMenu(anuncio || null);
    setAvisoSutil(sutil === true);
  }, []);

  const asegurarAvisoMenu = useCallback((superficie) => {
    if (!superficiePermitePublicidad(superficie)) {
      aplicarAvisoMenu(superficie, null, false);
      return Promise.resolve();
    }
    const listo = avisoListo.current;
    if (listo?.superficie === superficie) {
      aplicarAvisoMenu(superficie, listo.anuncio, listo.sutil);
      return Promise.resolve();
    }
    if (cargaMenu.current?.superficie === superficie && cargaMenu.current.promesa) {
      return cargaMenu.current.promesa;
    }

    const decision = decidirReservaMenu(reservaMenu.current, { superficie, ahora: Date.now() });
    const pedido = pedidoMenu.current + 1;
    pedidoMenu.current = pedido;
    const promesa = (async () => {
      let anuncio = decision.usar ? decision.anuncio : null;
      let sutil = decision.usar ? decision.sutil : false;
      if (!decision.usar) {
        try {
          const respuesta = await fetch("/api/publicidad/menu", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ superficie }),
          });
          const cuerpo = respuesta.ok ? await respuesta.json() : null;
          if (pedido !== pedidoMenu.current || !cuerpo || cuerpo.ok !== true) return;
          anuncio = cuerpo.anuncio || null;
          sutil = cuerpo.sutil === true;
          reservaMenu.current = guardarReservaMenu({ superficie, anuncio, sutil, ahora: Date.now() });
        } catch {
          return;
        }
      }
      if (anuncio?.bannerUrl) {
        const cargo = await precargarImagenMenu(anuncio.bannerUrl);
        if (pedido !== pedidoMenu.current) return;
        if (!cargo) anuncio = null;
      }
      if (pedido !== pedidoMenu.current) return;
      aplicarAvisoMenu(superficie, anuncio, sutil);
      if (cargaMenu.current?.superficie === superficie) cargaMenu.current.listo = true;
    })();
    cargaMenu.current = { superficie, promesa, listo: false };
    return promesa;
  }, [aplicarAvisoMenu]);

  useEffect(() => {
    masAbiertoRef.current = masAbierto;
  }, [masAbierto]);

  useEffect(() => {
    rutaMenu.current = ruta;
    omitirAvisoTarde.current = false;
    if (!esRutaApp(ruta)) {
      reservaMenu.current = null;
      avisoListo.current = null;
      cargaMenu.current = null;
      return undefined;
    }
    if (oculto) return undefined;
    const pedirSiVisible = () => {
      if (!menuMasVisibleEnPantalla()) return;
      precargarPerfilMenuMas();
      if (avisoListo.current?.superficie !== rutaMenu.current) avisoListo.current = null;
      asegurarAvisoMenu(rutaMenu.current || "");
    };
    pedirSiVisible();
    const medio = window.matchMedia("(min-width: 64rem)");
    medio.addEventListener("change", pedirSiVisible);
    return () => medio.removeEventListener("change", pedirSiVisible);
  }, [ruta, oculto, asegurarAvisoMenu]);

  function alternarMenu() {
    if (masAbierto) {
      omitirAvisoTarde.current = false;
      masAbiertoRef.current = false;
      setMasAbierto(false);
      return;
    }
    const superficie = ruta || "";
    if (!menuMasVisibleEnPantalla()) return;
    const listo = avisoListo.current;
    const preparado = listo?.superficie === superficie;
    omitirAvisoTarde.current = !preparado;
    masAbiertoRef.current = true;
    if (preparado) {
      setAvisoMenu(listo.anuncio);
      setAvisoSutil(listo.sutil);
    } else {
      setAvisoMenu(null);
      setAvisoSutil(false);
    }
    setMasAbierto(true);
    asegurarAvisoMenu(superficie);
  }

  if (oculto || !esRutaApp(ruta)) return null;

  const masActivo = DESTINOS_MAS.some((destino) => destinoActivo(ruta, destino));
  const transicionPanel = reducido ? { duration: 0.01 } : { duration: 0.34, ease: CURVA_PANEL };

  return (
    <LayoutGroup id="bottom-nav">
      <nav className="bottom-nav" aria-label="Secciones">
        <AnimatePresence>
          {masAbierto ? (
            <motion.div
              key="velo-mas"
              className="bottom-nav__velo"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={transicionPanel}
              onClick={() => {
                omitirAvisoTarde.current = false;
                masAbiertoRef.current = false;
                setMasAbierto(false);
              }}
            />
          ) : null}
        </AnimatePresence>
        <AnimatePresence>
          {masAbierto ? (
            <motion.div
              key="panel-mas"
              ref={panelRef}
              id={panelId}
              className="bottom-nav__panel"
              role="dialog"
              aria-modal="true"
              aria-label="Más"
              initial={reducido ? { opacity: 0 } : { opacity: 0, y: "100%" }}
              animate={reducido ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={reducido ? { opacity: 0 } : { opacity: 0, y: "100%" }}
              transition={transicionPanel}
            >
              <div className="bottom-nav__panel-cabecera">
                <button
                  type="button"
                  className="bottom-nav__cerrar"
                  data-cerrar-mas=""
                  aria-label="Cerrar"
                  onClick={() => {
                    omitirAvisoTarde.current = false;
                    masAbiertoRef.current = false;
                    setMasAbierto(false);
                    masRef.current?.focus();
                  }}
                >
                  <X size={18} strokeWidth={2.25} aria-hidden="true" />
                </button>
              </div>
              <BannerMenuMas anuncio={avisoMenu} sutil={avisoSutil} />
              <ul className="bottom-nav__grilla">
                {DESTINOS_MAS.map((destino) => {
                  const activo = destinoActivo(ruta, destino);
                  return (
                    <li key={destino.clave}>
                      <Enlace
                        href={destino.href}
                        className={`bottom-nav__atajo${activo ? " bottom-nav__atajo--activo" : ""}`}
                        aria-current={activo ? "page" : undefined}
                        whileTap={toque}
                        transition={transicionToque}
                        onClick={() => {
                          omitirAvisoTarde.current = false;
                          masAbiertoRef.current = false;
                          setMasAbierto(false);
                        }}
                      >
                        <IconoNavegacion clave={destino.clave} />
                        <span>{destino.etiqueta}</span>
                      </Enlace>
                    </li>
                  );
                })}
              </ul>
              <PerfilMenuMas
                onIr={() => {
                  omitirAvisoTarde.current = false;
                  masAbiertoRef.current = false;
                  setMasAbierto(false);
                }}
              />
              <CerrarSesion className="bottom-nav__salir" />
            </motion.div>
          ) : null}
        </AnimatePresence>
        <div className="bottom-nav__capsula">
          <ul>
            {DESTINOS_NAVEGACION.map((destino) => {
              const activo = destinoActivo(ruta, destino);
              const esRegistro = destino.clave === "registro";
              const pendiente = destinoPendiente === destino.clave && !activo;
              const clases = [
                "bottom-nav__item",
                esRegistro ? "bottom-nav__item--registro" : null,
                activo ? "bottom-nav__item--activo" : null,
                esRegistro && activo ? "bottom-nav__item--registro-activo" : null,
                pendiente ? "bottom-nav__item--pendiente" : null,
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <li
                  key={destino.clave}
                  className={esRegistro ? "bottom-nav__celda bottom-nav__celda--registro" : "bottom-nav__celda"}
                >
                  <Enlace
                    href={destino.href}
                    className={clases}
                    aria-current={activo ? "page" : undefined}
                    onPointerDown={() => {
                      if (!activo) setDestinoPendiente(destino.clave);
                    }}
                    whileTap={toque}
                    whileFocus={{ scale: 1.02 }}
                    transition={transicionToque}
                  >
                    <span className="bottom-nav__icono">
                      {activo && !esRegistro ? (
                        <motion.span
                          className="bottom-nav__halo"
                          layoutId="bottom-nav-activo"
                          transition={transicionRapida}
                          aria-hidden="true"
                        />
                      ) : null}
                      <IconoNavegacion clave={destino.clave} />
                    </span>
                    <span className="bottom-nav__etiqueta">{destino.etiqueta}</span>
                  </Enlace>
                </li>
              );
            })}
            <li className="bottom-nav__celda">
              <motion.button
                ref={masRef}
                type="button"
                className={[
                  "bottom-nav__item",
                  masActivo ? "bottom-nav__item--activo" : null,
                  masAbierto ? "bottom-nav__item--abierto" : null,
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-expanded={masAbierto}
                aria-controls={panelId}
                aria-haspopup="dialog"
                aria-current={masActivo ? "page" : undefined}
                onPointerDown={() => {
                  if (!masAbierto && menuMasVisibleEnPantalla()) asegurarAvisoMenu(ruta || "");
                }}
                onClick={alternarMenu}
                whileTap={toque}
                whileFocus={{ scale: 1.02 }}
                transition={transicionToque}
              >
                <span className="bottom-nav__icono">
                  {masActivo ? (
                    <motion.span
                      className="bottom-nav__halo"
                      layoutId="bottom-nav-activo"
                      transition={transicionRapida}
                      aria-hidden="true"
                    />
                  ) : null}
                  <IconoNavegacion clave="mas" />
                </span>
                <span className="bottom-nav__etiqueta">Más</span>
              </motion.button>
            </li>
          </ul>
        </div>
      </nav>
    </LayoutGroup>
  );
}
