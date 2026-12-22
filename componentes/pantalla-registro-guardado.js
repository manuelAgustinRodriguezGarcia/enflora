"use client";

import Image from "next/image";
import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { Boton } from "@/componentes/boton";

const curva = [0.22, 1, 0.36, 1];

function BloqueResumen({ bloque }) {
  const hayDetalle =
    bloque.acciones.length > 0 ||
    bloque.parametros.length > 0 ||
    Boolean(bloque.observacion) ||
    bloque.fotos > 0 ||
    Boolean(bloque.mezcla);

  return (
    <section className="registro-exito__bloque">
      <header className="registro-exito__bloque-cabecera">
        <h2>{bloque.tipo}</h2>
        <p>{bloque.alcance}</p>
      </header>

      {bloque.acciones.length > 0 ? (
        <div className="registro-exito__grupo">
          <h3>Acciones</h3>
          <ul className="registro-exito__pills">
            {bloque.acciones.map((accion) => (
              <li key={accion}>{accion}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {bloque.parametros.length > 0 ? (
        <div className="registro-exito__grupo">
          <h3>Parámetros</h3>
          <dl className="registro-exito__params">
            {bloque.parametros.map((item) => (
              <div key={`${item.nombre}-${item.valor}`} className="registro-exito__param">
                <dt>{item.nombre}</dt>
                <dd>{item.valor}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {bloque.mezcla ? (
        <div className="registro-exito__grupo registro-exito__mezcla">
          <h3>Mezcla del riego</h3>
          <p className="registro-exito__mezcla-titulo">
            {bloque.mezcla.titulo}
            {bloque.mezcla.volumen ? ` · ${bloque.mezcla.volumen} de agua` : ""}
          </p>
          {bloque.mezcla.extras.length > 0 ? (
            <p className="registro-exito__meta">{bloque.mezcla.extras.join(" · ")}</p>
          ) : null}
          {bloque.mezcla.componentes.length > 0 ? (
            <ul className="registro-exito__lista">
              {bloque.mezcla.componentes.map((item) => (
                <li key={item.id}>
                  <span>{item.nombre}</span>
                  {item.detalle ? <strong>{item.detalle}</strong> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {bloque.mezcla.mediciones.length > 0 ? (
            <dl className="registro-exito__params">
              {bloque.mezcla.mediciones.map((item) => (
                <div key={item.nombre} className="registro-exito__param">
                  <dt>{item.nombre}</dt>
                  <dd>{item.valor}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      ) : null}

      {bloque.observacion ? (
        <div className="registro-exito__grupo">
          <h3>Notas</h3>
          <p className="registro-exito__nota">{bloque.observacion}</p>
        </div>
      ) : null}

      {bloque.fotos > 0 ? (
        <p className="registro-exito__meta">
          {bloque.fotos === 1 ? "1 foto guardada" : `${bloque.fotos} fotos guardadas`}
        </p>
      ) : null}

      {!hayDetalle ? <p className="registro-exito__meta">Quedó guardado en tu historial.</p> : null}
    </section>
  );
}

export function PantallaRegistroGuardado({ resumen, onVolverInicio, onOtroRegistro }) {
  const reducido = useReducedMotion();
  const entrada = reducido
    ? { duration: 0 }
    : { duration: 0.42, ease: curva };
  const item = (retraso) =>
    reducido
      ? { duration: 0 }
      : { duration: 0.38, delay: retraso, ease: curva };

  return (
    <motion.section
      className="registro-exito"
      aria-labelledby="registro-exito-titulo"
      initial={reducido ? { opacity: 1 } : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducido ? { opacity: 0 } : { opacity: 0, y: -12 }}
      transition={entrada}
    >
      <motion.p
        className="registro-exito__estado"
        role="status"
        initial={reducido ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={item(0.04)}
      >
        <Check className="registro-exito__estado-icono" size={16} strokeWidth={2.5} aria-hidden="true" />
        {resumen.titulo}
      </motion.p>

      <motion.div
        className="registro-exito__figura"
        initial={reducido ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={item(0.08)}
      >
        <Image
          src="/images/flora-landing.png"
          alt="Flora descansando en una reposera"
          width={1129}
          height={1152}
          sizes="(min-width: 48rem) 16rem, 12.5rem"
          className="registro-exito__imagen"
          priority
        />
      </motion.div>

      <motion.h1
        id="registro-exito-titulo"
        className="registro-exito__listo"
        initial={reducido ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={item(0.14)}
      >
        Todo listo por hoy.
      </motion.h1>

      <motion.div
        className="registro-exito__resumen"
        initial={reducido ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={item(0.2)}
      >
        {resumen.cultivo || resumen.fecha ? (
          <p className="registro-exito__contexto">
            {[resumen.cultivo, resumen.fecha].filter(Boolean).join(" · ")}
          </p>
        ) : null}
        {resumen.bloques.map((bloque) => (
          <BloqueResumen key={`${bloque.tipo}-${bloque.alcance}`} bloque={bloque} />
        ))}
      </motion.div>

      <motion.div
        className="registro-exito__acciones"
        initial={reducido ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={item(0.26)}
      >
        <Boton type="button" variante="secundario" className="boton boton--secundario boton--ancho" onClick={onVolverInicio}>
          Volver a inicio
        </Boton>
        <Boton type="button" className="boton boton--cta boton--ancho" onClick={onOtroRegistro}>
          Hacer otro registro
        </Boton>
      </motion.div>
    </motion.section>
  );
}
