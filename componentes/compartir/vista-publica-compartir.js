"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Dialog } from "@base-ui/react/dialog";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { formatearFecha } from "@/lib/etapas";
import { diaArgentina } from "@/lib/historial-registros";

function urlFoto(token, fotoId, original = false) {
  const base = `/api/compartir/${encodeURIComponent(token)}/foto/${encodeURIComponent(fotoId)}`;
  return original ? `${base}?tamano=original` : base;
}

function Indicador({ etiqueta, valor }) {
  if (valor == null || valor === "") return null;
  return (
    <article className="compartir-publico__indicador">
      <p>{etiqueta}</p>
      <strong>{valor}</strong>
    </article>
  );
}

function VisorPublico({ fotos, token, indice, onCambiar, onCerrar }) {
  const foto = indice !== null ? fotos[indice] : null;
  if (!foto) return null;
  const dia = foto.fecha ? diaArgentina(foto.fecha) : "";
  const hayVarias = fotos.length > 1;

  return (
    <Dialog.Root open onOpenChange={(siguiente) => !siguiente && onCerrar?.()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="visor-fotos__fondo" />
        <Dialog.Viewport className="visor-fotos__vista">
          <Dialog.Popup className="visor-fotos__panel">
            <Dialog.Title className="visor-fotos__titulo">
              {dia ? formatearFecha(dia) : "Foto"}
            </Dialog.Title>
            <Dialog.Description className="visor-fotos__descripcion">
              Foto del cultivo compartido.
            </Dialog.Description>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="visor-fotos__imagen"
              src={urlFoto(token, foto.id, true)}
              alt="Foto del cultivo"
              decoding="async"
            />
            <div className="visor-fotos__barra">
              {hayVarias ? (
                <button
                  type="button"
                  className="visor-fotos__boton"
                  onClick={() => onCambiar?.((indice - 1 + fotos.length) % fotos.length)}
                  aria-label="Foto anterior"
                >
                  <ChevronLeft strokeWidth={2} aria-hidden="true" />
                </button>
              ) : null}
              {hayVarias ? (
                <button
                  type="button"
                  className="visor-fotos__boton"
                  onClick={() => onCambiar?.((indice + 1) % fotos.length)}
                  aria-label="Foto siguiente"
                >
                  <ChevronRight strokeWidth={2} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <Dialog.Close className="visor-fotos__cerrar" aria-label="Cerrar">
              <X strokeWidth={2} aria-hidden="true" />
            </Dialog.Close>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function VistaPublicaCompartir({ disponible, contenido, token }) {
  const [abierta, setAbierta] = useState(null);
  const fotos = contenido?.fotos || [];
  const indicadores = useMemo(() => {
    if (!contenido) return [];
    return [
      contenido.dias != null ? { etiqueta: "Días de seguimiento", valor: String(contenido.dias) } : null,
      contenido.etapa ? { etiqueta: "Etapa", valor: contenido.etapa } : null,
      contenido.plantas != null ? { etiqueta: "Plantas", valor: String(contenido.plantas) } : null,
      contenido.geneticas ? { etiqueta: "Genéticas", valor: contenido.geneticas } : null,
      contenido.riegos != null ? { etiqueta: "Riegos registrados", valor: String(contenido.riegos) } : null,
      contenido.fertilizaciones != null
        ? { etiqueta: "Fertilizaciones", valor: String(contenido.fertilizaciones) }
        : null,
      contenido.podas != null ? { etiqueta: "Podas", valor: String(contenido.podas) } : null,
    ].filter(Boolean);
  }, [contenido]);

  if (!disponible) {
    return (
      <section className="compartir-publico compartir-publico--vacio">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="compartir-publico__logo"
          src="/logos/enflora-logo-apaisado.svg"
          alt="ENFLORA"
          width={220}
          height={66}
        />
        <h1>Este contenido ya no está disponible</h1>
        <p>El enlace venció, fue revocado o no es válido.</p>
        <Link className="compartir-publico__cta" href="/">
          Conocé ENFLORA
        </Link>
      </section>
    );
  }

  return (
    <section className="compartir-publico">
      <header className="compartir-publico__cabecera">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="compartir-publico__logo"
          src="/logos/enflora-logo-apaisado.svg"
          alt="ENFLORA"
          width={220}
          height={66}
        />
        {contenido.nombre ? <h1>{contenido.nombre}</h1> : <h1>Cultivo compartido</h1>}
        {contenido.terminado ? <p className="compartir-publico__estado">Cultivo terminado</p> : null}
      </header>

      {indicadores.length ? (
        <div className="compartir-publico__indicadores">
          {indicadores.map((item) => (
            <Indicador key={item.etiqueta} etiqueta={item.etiqueta} valor={item.valor} />
          ))}
        </div>
      ) : null}

      {contenido.mostrarFotos ? (
        <>
          <section className="compartir-publico__bloque">
            <h2>Galería</h2>
            <ul className="compartir-publico__galeria">
              {fotos.map((foto, indice) => {
                const dia = foto.fecha ? diaArgentina(foto.fecha) : "";
                return (
                  <li key={foto.id}>
                    <button
                      type="button"
                      className="compartir-publico__foto"
                      onClick={() => setAbierta(indice)}
                      aria-label={`Ver foto${dia ? ` del ${formatearFecha(dia)}` : ""}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={urlFoto(token, foto.id)} alt="" loading="lazy" decoding="async" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="compartir-publico__bloque">
            <h2>Línea temporal</h2>
            <ol className="compartir-publico__linea">
              {fotos.map((foto, indice) => {
                const dia = foto.fecha ? diaArgentina(foto.fecha) : "";
                return (
                  <li key={`t-${foto.id}`}>
                    <button type="button" onClick={() => setAbierta(indice)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={urlFoto(token, foto.id)} alt="" loading="lazy" decoding="async" />
                      <span>{dia ? formatearFecha(dia) : "Foto"}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        </>
      ) : null}

      {contenido.produccionGramos != null ? (
        <section className="compartir-publico__bloque compartir-publico__resultado">
          <h2>Resultados finales</h2>
          <p>
            Producción final: <strong>{String(contenido.produccionGramos).replace(".", ",")} g</strong>
          </p>
        </section>
      ) : null}

      <footer className="compartir-publico__pie">
        <Link className="compartir-publico__cta" href="/">
          Conocé ENFLORA
        </Link>
      </footer>

      <VisorPublico
        fotos={fotos}
        token={token}
        indice={abierta}
        onCambiar={setAbierta}
        onCerrar={() => setAbierta(null)}
      />
    </section>
  );
}
