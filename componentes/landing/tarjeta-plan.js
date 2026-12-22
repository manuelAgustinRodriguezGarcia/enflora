"use client";

import { Check, DollarSign, RefreshCw } from "lucide-react";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { gsap } from "@/componentes/landing/gsap";
import { formatearArs } from "@/lib/cotizacion";
import { convertirUsdAArs } from "@/lib/pagos/cotizacion-comercial";
import { textoBeneficioPlan } from "@/lib/planes";
import { lanzamientoPendiente } from "@/lib/lanzamiento";

function PrecioFlip({ usd, ars, mostrarArs, reducido }) {
  const cara = useRef(null);
  const mostrado = useRef(usd);
  const pedido = useRef(usd);
  const token = useRef(null);
  const [texto, setTexto] = useState(usd);
  const objetivo = mostrarArs ? ars : usd;
  const etiqueta = reducido ? objetivo : texto;
  const enPesos = etiqueta === ars;
  const monto = enPesos ? etiqueta.replace(/[^\d.,]/g, "") : etiqueta;

  useEffect(() => {
    pedido.current = objetivo;
    const nodo = cara.current;
    if (!nodo) return;
    if (mostrado.current === objetivo) return;

    if (reducido) {
      gsap.killTweensOf(nodo);
      gsap.set(nodo, { rotateX: 0 });
      mostrado.current = objetivo;
      return;
    }

    const turno = {};
    token.current = turno;
    gsap.killTweensOf(nodo);
    gsap.to(nodo, {
      rotateX: -90,
      duration: 0.16,
      ease: "power2.in",
      transformOrigin: "center center",
      onComplete() {
        if (token.current !== turno) return;
        const destino = pedido.current;
        mostrado.current = destino;
        setTexto(destino);
        requestAnimationFrame(() => {
          const el = cara.current;
          if (!el || token.current !== turno) return;
          gsap.fromTo(
            el,
            { rotateX: 90 },
            {
              rotateX: 0,
              duration: 0.22,
              ease: "power2.out",
              transformOrigin: "center center",
            },
          );
        });
      },
    });
  }, [objetivo, reducido]);

  return (
    <span className="precios__precio-flip">
      <strong ref={cara} className={`precios__precio-cara${enPesos ? " precios__precio-cara--ars" : ""}`}>
        {enPesos ? <DollarSign className="precios__precio-icono" strokeWidth={2.2} aria-hidden="true" /> : null}
        {monto}
      </strong>
    </span>
  );
}

function AccionesPlan({ plan, hrefRegistro, onAbrirEquivalencia, onPrelanzamiento }) {
  return (
    <div className="precios__acciones">
      <Link
        className={`landing__accion ${
          plan.ctaVariante === "principal"
            ? "landing__accion--acento"
            : "landing__accion--linea"
        } precios__cta`}
        href={
          plan.id === "por-cultivo"
            ? "/pagos/licencia"
            : plan.id === "plus"
              ? "/pagos/plus"
              : hrefRegistro
        }
        onClick={(evento) => {
          if (!onPrelanzamiento || !lanzamientoPendiente()) return;
          evento.preventDefault();
          onPrelanzamiento(plan.id);
        }}
      >
        {plan.cta}
      </Link>
      {plan.mostrarCtaSecundario && plan.ctaSecundario ? (
        <button type="button" className="precios__link" onClick={onAbrirEquivalencia}>
          {plan.ctaSecundario}
        </button>
      ) : null}
    </div>
  );
}

function ListaBeneficios({ items }) {
  return (
    <ul className="precios__lista">
      {items.map((item) => {
        const texto = textoBeneficioPlan(item);
        return (
          <li key={texto}>
            <Check size={16} strokeWidth={2.5} aria-hidden="true" />
            <span>{texto}</span>
          </li>
        );
      })}
    </ul>
  );
}

function DetallesPlan({ plan, beneficios }) {
  return (
    <>
      <ListaBeneficios items={beneficios} />
      {plan.aclaracion ? <p className="precios__aclaracion">{plan.aclaracion}</p> : null}
    </>
  );
}

export function TarjetaPlan({ plan, cotizacion, hrefRegistro, onAbrirEquivalencia, onPrelanzamiento }) {
  const reducido = useReducedMotion();
  const [hoverFino, setHoverFino] = useState(false);
  const [sobreTarjeta, setSobreTarjeta] = useState(false);
  const [enPesos, setEnPesos] = useState(false);
  const ars = plan.mostrarArs ? convertirUsdAArs(plan.precioUsd, cotizacion) : null;
  const arsTexto = ars == null ? null : formatearArs(ars);
  const conPesos = Boolean(arsTexto);
  const puedeFlip = conPesos && hoverFino;
  const conBotonFlip = conPesos && !hoverFino;
  const mostrarArs = puedeFlip ? sobreTarjeta : conBotonFlip && enPesos;

  useEffect(() => {
    const consulta = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sincronizar = () => setHoverFino(consulta.matches);
    sincronizar();
    consulta.addEventListener("change", sincronizar);
    return () => consulta.removeEventListener("change", sincronizar);
  }, []);

  const clase = [
    "precios__card",
    `precios__card--${plan.variante}`,
    plan.destacado ? "precios__card--destacada" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <article className={clase}>
      <div
        className="precios__shell"
        onMouseEnter={puedeFlip ? () => setSobreTarjeta(true) : undefined}
        onMouseLeave={
          puedeFlip
            ? (evento) => {
                const nodo = evento.currentTarget;
                const destino = evento.relatedTarget;
                if (destino instanceof Node && nodo.contains(destino)) return;
                requestAnimationFrame(() => {
                  if (nodo.isConnected && nodo.matches(":hover")) return;
                  setSobreTarjeta(false);
                });
              }
            : undefined
        }
      >
        <header className={`precios__card-cabecera${conBotonFlip ? " precios__card-cabecera--con-flip" : ""}`}>
          <h3>{plan.titulo}</h3>
          {plan.badge ? <span className="precios__badge">{plan.badge}</span> : null}
          {conBotonFlip ? (
            <button
              type="button"
              className={`precios__flip-boton${enPesos ? " precios__flip-boton--girado" : ""}`}
              aria-label={enPesos ? "Ver precio en dólares" : "Ver precio en pesos"}
              aria-pressed={enPesos}
              onClick={() => setEnPesos((valor) => !valor)}
            >
              <RefreshCw size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>
          ) : null}
        </header>

        <div className="precios__card-cuerpo">
          <div className="precios__precio">
            {conPesos ? (
              <PrecioFlip
                usd={plan.precioEtiqueta}
                ars={arsTexto}
                mostrarArs={mostrarArs}
                reducido={reducido}
              />
            ) : (
              <strong>{plan.precioEtiqueta}</strong>
            )}
            {mostrarArs ? (
              <span className="precios__periodo">
                EN PESOS
                {plan.periodicidad ? ` · ${plan.periodicidad}` : ""}
              </span>
            ) : plan.periodicidad ? (
              <span className="precios__periodo">{plan.periodicidad}</span>
            ) : null}
          </div>
          {plan.modalidad ? <p className="precios__modalidad">{plan.modalidad}</p> : null}
          {plan.modalidadExtra ? (
            <p className="precios__modalidad precios__modalidad--extra">{plan.modalidadExtra}</p>
          ) : null}
          {arsTexto ? (
            <p className={`precios__ars${mostrarArs ? " precios__ars--reserva" : ""}`} aria-hidden={mostrarArs || undefined}>
              ≈ {arsTexto}
            </p>
          ) : null}

          <p className="precios__frase">{plan.frase}</p>
          {plan.notaComercial ? (
            <p className="precios__aclaracion precios__aclaracion--nota">{plan.notaComercial}</p>
          ) : null}

          <div className="precios__detalles">
            <DetallesPlan plan={plan} beneficios={plan.beneficios} />
            <AccionesPlan
              plan={plan}
              hrefRegistro={hrefRegistro}
              onAbrirEquivalencia={onAbrirEquivalencia}
              onPrelanzamiento={onPrelanzamiento}
            />
          </div>
        </div>
      </div>
    </article>
  );
}
