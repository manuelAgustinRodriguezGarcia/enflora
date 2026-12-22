import Image from "next/image";
import Link from "next/link";
import {
  CalendarCheck,
  Check,
  Clock3,
  Crown,
  Mail,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { AcordeonSuscripcionPlus } from "@/componentes/pagos/acordeon-suscripcion-plus";
import { formatearFechaCotizacion } from "@/lib/cotizacion";
import {
  DIAS_ALERTA_COTIZACION,
  DIAS_VIGENCIA_COTIZACION,
  URL_BNA,
  obtenerCotizacionBilleteVendedor,
} from "@/lib/pagos/cotizacion-bna";
import { textoReferenciaCotizacion } from "@/lib/pagos/cotizacion-comercial";
import { PRECIO_PLUS_USD, ESTADOS_PLUS_INTERNO } from "@/lib/pagos/plus/constantes";
import { formatearCentavosArs, formatearCotizacion } from "@/lib/pagos/dinero";
import { importePlusCentavos } from "@/lib/pagos/plus/dinero";
import { leerResumenPlusUsuario } from "@/lib/pagos/plus/gestion-servidor";
import { crearClienteServidor, obtenerUsuario } from "@/lib/supabase/servidor";
import { redirect } from "next/navigation";
import { cancelarPlus, iniciarSuscripcionPlus } from "./acciones";

export const metadata = {
  title: "Mi suscripción",
  robots: { index: false, follow: false },
};

const ERRORES = {
  plus_ya_activo: "Ya tenés Plus activo en este ambiente.",
  suscripcion_en_curso: "Ya hay una suscripción en curso. Revisá el estado abajo.",
  cotizacion_no_disponible: "No pudimos leer la cotización BNA. Intentá más tarde.",
  importe_incoherente:
    "No pudimos calcular un importe coherente con el precio comercial. Intentá más tarde.",
  importe_invalido: "El importe en pesos no es válido. Intentá más tarde.",
  checkout: "No pudimos iniciar el checkout. No se activó Plus.",
  checkout_ausente: "Mercado Pago no devolvió enlace de suscripción.",
  comprador_prueba_invalido: "Configurá MERCADOPAGO_TEST_BUYER_EMAIL para pruebas.",
  comprador_invalido: "Falta un correo válido para el checkout.",
  correo_pago_invalido: "Ingresá un correo válido para pagar con Mercado Pago.",
  intento_pendiente:
    "Tenés un intento de pago pendiente. Continualo o cancelalo para empezar con otro correo.",
  intento_no_cancelable:
    "Ese intento ya fue autorizado en Mercado Pago, por lo que no se canceló automáticamente.",
  mp_cancel_fallido: "No pudimos cancelar en Mercado Pago. Probá de nuevo.",
  piloto_no_autorizado: "Las compras todavía no están habilitadas para tu cuenta.",
};

function pesos(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return "—";
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(numero);
}

function formatearNumeroArs(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return "—";
  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numero);
}

function etiquetaEstado(estado) {
  switch (estado) {
    case ESTADOS_PLUS_INTERNO.activa:
      return "Activa";
    case ESTADOS_PLUS_INTERNO.pendienteCheckout:
      return "Pendiente de autorización en Mercado Pago";
    case ESTADOS_PLUS_INTERNO.pausada:
      return "Pausada";
    case ESTADOS_PLUS_INTERNO.cancelada:
      return "Cancelada";
    case ESTADOS_PLUS_INTERNO.pastDue:
      return "Cobro pendiente o rechazado";
    case ESTADOS_PLUS_INTERNO.vencida:
      return "Vencida";
    case ESTADOS_PLUS_INTERNO.borrador:
      return "Borrador";
    default:
      return estado || "Sin suscripción";
  }
}

function etiquetaEstadoCorta(estado) {
  switch (estado) {
    case ESTADOS_PLUS_INTERNO.activa:
      return "Activa";
    case ESTADOS_PLUS_INTERNO.pendienteCheckout:
      return "Pendiente";
    case ESTADOS_PLUS_INTERNO.pausada:
      return "Pausada";
    case ESTADOS_PLUS_INTERNO.cancelada:
      return "Cancelada";
    case ESTADOS_PLUS_INTERNO.pastDue:
      return "Cobro pendiente";
    case ESTADOS_PLUS_INTERNO.vencida:
      return "Vencida";
    case ESTADOS_PLUS_INTERNO.borrador:
      return "Borrador";
    default:
      return estado ? etiquetaEstado(estado) : "Sin suscripción";
  }
}

function claseBadgeEstado(estado) {
  switch (estado) {
    case ESTADOS_PLUS_INTERNO.activa:
      return "suscripcion-plus__badge--activa";
    case ESTADOS_PLUS_INTERNO.cancelada:
      return "suscripcion-plus__badge--cancelada";
    case ESTADOS_PLUS_INTERNO.pendienteCheckout:
    case ESTADOS_PLUS_INTERNO.borrador:
      return "suscripcion-plus__badge--pendiente";
    case ESTADOS_PLUS_INTERNO.pausada:
      return "suscripcion-plus__badge--pausada";
    case ESTADOS_PLUS_INTERNO.pastDue:
      return "suscripcion-plus__badge--alerta";
    case ESTADOS_PLUS_INTERNO.vencida:
      return "suscripcion-plus__badge--vencida";
    default:
      return "suscripcion-plus__badge--neutro";
  }
}

function etiquetaCobro(estado) {
  switch (estado) {
    case "acreditado":
      return "Acreditado";
    case "pendiente":
      return "Pendiente";
    case "rechazado":
      return "Rechazado";
    case "reembolsado":
      return "Reembolsado";
    case "contracargo":
      return "Contracargo";
    default:
      return estado || "—";
  }
}

function claseBadgeCobro(estado) {
  switch (estado) {
    case "acreditado":
      return "suscripcion-plus__cobro--acreditado";
    case "pendiente":
      return "suscripcion-plus__cobro--pendiente";
    case "rechazado":
    case "contracargo":
      return "suscripcion-plus__cobro--alerta";
    case "reembolsado":
      return "suscripcion-plus__cobro--neutro";
    default:
      return "suscripcion-plus__cobro--neutro";
  }
}

async function leerSuscripcionParaVista(supabase, usuarioId, ambiente, abierta) {
  if (abierta) return abierta;

  const { data } = await supabase
    .from("plus_suscripciones")
    .select("*")
    .eq("usuario_id", usuarioId)
    .eq("ambiente", ambiente)
    .order("actualizado_en", { ascending: false })
    .limit(1)
    .maybeSingle();

  return data || null;
}

async function leerUltimoPagoParaVista(supabase, suscripcionId, ultimoPagoActual) {
  if (ultimoPagoActual || !suscripcionId) return ultimoPagoActual || null;

  const { data: pagos } = await supabase
    .from("plus_pagos_recurrentes")
    .select("estado_interno, importe_ars, importe_cobrado_ars, periodo_hasta, acreditado_en, creado_en")
    .eq("suscripcion_id", suscripcionId)
    .order("creado_en", { ascending: false })
    .limit(5);

  return pagos?.[0] || null;
}

function mensajeAlta({ vista, beneficios, periodoHasta }) {
  if (!vista) {
    return "Activá el Plan 420 para usar todas las funciones pagas en tus espacios, unidades y cultivos.";
  }

  if (vista.estado_interno === ESTADOS_PLUS_INTERNO.cancelada && beneficios) {
    return "La renovación está cancelada en Mercado Pago. Conservás tus beneficios hasta que termine el período que ya pagaste.";
  }

  if (vista.estado_interno === ESTADOS_PLUS_INTERNO.cancelada && periodoHasta) {
    return `La renovación está cancelada en Mercado Pago. El período pagado terminó el ${periodoHasta}.`;
  }

  if (vista.estado_interno === ESTADOS_PLUS_INTERNO.cancelada) {
    return "La renovación está cancelada en Mercado Pago. El período que habías pagado ya terminó.";
  }

  if (vista.estado_interno === ESTADOS_PLUS_INTERNO.vencida && periodoHasta) {
    return `Tu Plan 420 venció el ${periodoHasta}. Podés volver a suscribirte cuando quieras.`;
  }

  if (vista.estado_interno === ESTADOS_PLUS_INTERNO.vencida) {
    return "Tu Plan 420 ya no está vigente. Podés volver a suscribirte cuando quieras.";
  }

  return "Activá el Plan 420 para usar todas las funciones pagas en tus espacios, unidades y cultivos.";
}

export default async function PaginaPlus({ searchParams }) {
  const usuario = await obtenerUsuario();
  if (!usuario) redirect("/ingreso?siguiente=/pagos/plus");

  const params = await searchParams;
  const supabase = await crearClienteServidor();
  const [resumen, cotizacion] = await Promise.all([
    leerResumenPlusUsuario(supabase, usuario.id),
    obtenerCotizacionBilleteVendedor(),
  ]);

  const errorClave = params?.error;
  const cancelada = params?.cancelada === "1";
  const referenciaCotizacion = textoReferenciaCotizacion(
    cotizacion.ok
      ? {
          ok: true,
          ventaEscala4: cotizacion.cotizacion.venta,
          fecha: cotizacion.cotizacion.publicadaEn,
          advertenciaAntigua: cotizacion.advertenciaAntigua,
        }
      : { ok: false },
  );

  const importeReferenciaCentavos =
    cotizacion.ok && importePlusCentavos(cotizacion.cotizacion.venta);

  if (!resumen.ok) {
    return (
      <section className="suscripcion-plus">
        <h1 className="suscripcion-plus__titulo">Mi suscripción</h1>
        <p>No pudimos leer el ambiente de pagos ({resumen.codigo}).</p>
      </section>
    );
  }

  const abierta = resumen.suscripcion;
  const vista = await leerSuscripcionParaVista(
    supabase,
    usuario.id,
    resumen.ambiente,
    abierta,
  );
  const ultimoPago = await leerUltimoPagoParaVista(supabase, vista?.id, resumen.ultimoPago);
  const beneficios = resumen.beneficiosActivos;
  const pendiente = abierta?.estado_interno === ESTADOS_PLUS_INTERNO.pendienteCheckout;
  const mostrarRenovacion = Boolean(abierta && !pendiente);
  const mostrarPendiente = Boolean(pendiente);
  const mostrarAlta = !mostrarRenovacion && !mostrarPendiente;
  const puedeContratar = !beneficios && (!abierta || pendiente);
  const periodoHasta = vista?.periodo_vigente_hasta
    ? formatearFechaCotizacion(vista.periodo_vigente_hasta)
    : null;
  const estadoBadge = vista?.estado_interno || "";
  const precioUsd = `US$ ${PRECIO_PLUS_USD.toFixed(2).replace(".", ",")}`;
  const cotizacionTexto = cotizacion.ok ? `$ ${formatearCotizacion(cotizacion.cotizacion.venta)}` : null;
  const importeTexto = importeReferenciaCentavos
    ? formatearCentavosArs(importeReferenciaCentavos)
    : null;
  const fechaCotizacion = cotizacion.ok
    ? formatearFechaCotizacion(cotizacion.cotizacion.publicadaEn)
    : null;
  const renovacionCancelada =
    vista?.estado_interno === ESTADOS_PLUS_INTERNO.cancelada ||
    vista?.estado_interno === ESTADOS_PLUS_INTERNO.vencida;
  const ultimoCobroImporte = ultimoPago
    ? pesos(ultimoPago.importe_cobrado_ars || ultimoPago.importe_ars)
    : null;
  const tituloAlta = vista ? "Volvé a suscribirte" : "Empezá con el Plan 420";
  const IconoAlta = vista ? RefreshCw : Crown;

  return (
    <section
      className={`suscripcion-plus${mostrarAlta ? " suscripcion-plus--alta" : ""}`}
    >
      <h1 className="suscripcion-plus__titulo">Mi suscripción</h1>

      {errorClave ? (
        <p className="suscripcion-plus__alerta" role="alert">
          {ERRORES[errorClave] || ERRORES.checkout}
        </p>
      ) : null}
      {cancelada ? (
        <p className="suscripcion-plus__aviso" role="status">
          La suscripción quedó cancelada en Mercado Pago. Los beneficios siguen hasta el fin del
          período pagado.
        </p>
      ) : null}

      <article className="suscripcion-plus__hero">
        <div className="suscripcion-plus__hero-texto">
          <div className="suscripcion-plus__hero-fila">
            <Crown className="suscripcion-plus__corona" size={28} strokeWidth={2.1} aria-hidden="true" />
            <h2 className="suscripcion-plus__plan">PLAN 420</h2>
            <span className={`suscripcion-plus__badge ${claseBadgeEstado(estadoBadge)}`}>
              {etiquetaEstadoCorta(estadoBadge)}
            </span>
          </div>
          <p className="suscripcion-plus__precio">
            <span className="suscripcion-plus__precio-valor">{precioUsd}</span>
            <span className="suscripcion-plus__precio-periodo">/ mes</span>
          </p>
          <p className="suscripcion-plus__hero-bajada">
            Para todos tus espacios, unidades y cultivos.
          </p>
        </div>
        <div className="suscripcion-plus__hero-arte" aria-hidden="true">
          <svg className="suscripcion-plus__formas" viewBox="0 0 280 210" focusable="false">
            <ellipse cx="198" cy="168" rx="118" ry="78" fill="#19563D" />
            <ellipse cx="232" cy="128" rx="86" ry="70" fill="#2E7047" />
            <ellipse cx="168" cy="188" rx="74" ry="52" fill="#528A47" />
            <ellipse cx="248" cy="186" rx="58" ry="46" fill="#79A647" />
          </svg>
          <span className="suscripcion-plus__destello suscripcion-plus__destello--1" />
          <span className="suscripcion-plus__destello suscripcion-plus__destello--2" />
          <span className="suscripcion-plus__destello suscripcion-plus__destello--3" />
          <span className="suscripcion-plus__destello suscripcion-plus__destello--4" />
          <span className="suscripcion-plus__destello suscripcion-plus__destello--5" />
          <Image
            className="suscripcion-plus__flora"
            src="/images/flora-saluda.png"
            alt=""
            width={1129}
            height={1176}
            priority
          />
        </div>
      </article>

      {resumen.ambiente === "prueba" ? (
        <p className="suscripcion-plus__ambiente">Ambiente de prueba de Mercado Pago.</p>
      ) : null}

      <div className="suscripcion-plus__grilla">
        {mostrarRenovacion ? (
          <article className="suscripcion-plus__tarjeta suscripcion-plus__tarjeta--gestion">
            <header className="suscripcion-plus__tarjeta-cabeza">
              <span className="suscripcion-plus__icono suscripcion-plus__icono--verde">
                <CalendarCheck size={20} strokeWidth={2.1} aria-hidden="true" />
              </span>
              <h2>Renovación automática</h2>
            </header>

            <dl className="suscripcion-plus__datos">
              <div className="suscripcion-plus__fila">
                <dt>Próximo cobro</dt>
                <dd>
                  {abierta.proxima_renovacion
                    ? formatearFechaCotizacion(abierta.proxima_renovacion)
                    : "—"}
                </dd>
              </div>
              <div className="suscripcion-plus__fila">
                <dt>Medio de pago</dt>
                <dd>Mercado Pago</dd>
              </div>
              <div className="suscripcion-plus__fila suscripcion-plus__fila--cobro">
                {ultimoPago ? (
                  <AcordeonSuscripcionPlus
                    className="suscripcion-plus__acordeon--cobro"
                    triggerClassName="suscripcion-plus__acordeon-trigger--cobro"
                    titulo={
                      <>
                        <span className="suscripcion-plus__cobro-etiqueta">Último cobro</span>
                        <span className="suscripcion-plus__cobro-valor">
                          <strong>{ultimoCobroImporte}</strong>
                          <span
                            className={`suscripcion-plus__cobro ${claseBadgeCobro(ultimoPago.estado_interno)}`}
                          >
                            {ultimoPago.estado_interno === "acreditado" ? (
                              <Check size={14} strokeWidth={2.4} aria-hidden="true" />
                            ) : null}
                            {etiquetaCobro(ultimoPago.estado_interno)}
                          </span>
                        </span>
                      </>
                    }
                  >
                    <dl className="suscripcion-plus__detalle">
                      <div>
                        <dt>Importe registrado</dt>
                        <dd>{vista?.importe_ars != null ? pesos(vista.importe_ars) : "—"}</dd>
                      </div>
                      <div>
                        <dt>Cotización al alta</dt>
                        <dd>
                          {vista?.cotizacion_valor
                            ? `$ ${formatearNumeroArs(vista.cotizacion_valor)}`
                            : "—"}
                        </dd>
                      </div>
                    </dl>
                  </AcordeonSuscripcionPlus>
                ) : (
                  <>
                    <dt>Último cobro</dt>
                    <dd>
                      {abierta.estado_interno === ESTADOS_PLUS_INTERNO.activa && !beneficios
                        ? "Esperamos el primer cobro acreditado"
                        : "—"}
                    </dd>
                  </>
                )}
              </div>
            </dl>

            {abierta.estado_interno === ESTADOS_PLUS_INTERNO.activa && !beneficios && ultimoPago ? (
              <p className="suscripcion-plus__nota">
                Mercado Pago autorizó la suscripción; esperamos el primer cobro acreditado.
              </p>
            ) : null}

            {vista?.vigente_hasta_fin_periodo && periodoHasta ? (
              <p className="suscripcion-plus__nota">Beneficios hasta: {periodoHasta}</p>
            ) : null}

            {abierta.estado_interno !== ESTADOS_PLUS_INTERNO.cancelada ? (
              <form action={cancelarPlus} className="suscripcion-plus__acciones">
                <input type="hidden" name="suscripcionId" value={abierta.id} />
                <button type="submit" className="suscripcion-plus__boton suscripcion-plus__boton--linea">
                  Cancelar renovaciones
                </button>
              </form>
            ) : null}
          </article>
        ) : null}

        {mostrarPendiente ? (
          <article className="suscripcion-plus__tarjeta suscripcion-plus__tarjeta--gestion">
            <header className="suscripcion-plus__tarjeta-cabeza">
              <span className="suscripcion-plus__icono suscripcion-plus__icono--verde">
                <Clock3 size={20} strokeWidth={2.1} aria-hidden="true" />
              </span>
              <h2>Checkout pendiente</h2>
            </header>
            <p className="suscripcion-plus__mensaje">
              Hay una suscripción pendiente de autorización en Mercado Pago.
            </p>
            <dl className="suscripcion-plus__datos">
              <div className="suscripcion-plus__fila">
                <dt>Estado</dt>
                <dd>{etiquetaEstado(abierta.estado_interno)}</dd>
              </div>
              {vista?.importe_ars != null ? (
                <div className="suscripcion-plus__fila">
                  <dt>Importe registrado</dt>
                  <dd>{pesos(vista.importe_ars)}</dd>
                </div>
              ) : null}
            </dl>
            {puedeContratar ? (
              <form action={iniciarSuscripcionPlus} className="suscripcion-plus__acciones">
                <input type="hidden" name="continuar" value="1" />
                <button type="submit" className="suscripcion-plus__boton suscripcion-plus__boton--principal">
                  Continuar checkout Mercado Pago
                </button>
                <p className="suscripcion-plus__nota">
                  ¿Te equivocaste de correo? Usá «Cancelar intento pendiente» y empezá de nuevo con
                  otro.
                </p>
              </form>
            ) : null}
            <form action={cancelarPlus} className="suscripcion-plus__acciones">
              <input type="hidden" name="suscripcionId" value={abierta.id} />
              <input type="hidden" name="intentoPendiente" value="1" />
              <button type="submit" className="suscripcion-plus__boton suscripcion-plus__boton--linea">
                Cancelar intento pendiente
              </button>
            </form>
          </article>
        ) : null}

        {mostrarAlta ? (
          <article className="suscripcion-plus__tarjeta suscripcion-plus__tarjeta--gestion">
            <header className="suscripcion-plus__tarjeta-cabeza">
              <span className="suscripcion-plus__icono suscripcion-plus__icono--verde">
                <IconoAlta size={20} strokeWidth={2.1} aria-hidden="true" />
              </span>
              <h2>{tituloAlta}</h2>
            </header>
            <p className="suscripcion-plus__mensaje">
              {mensajeAlta({ vista, beneficios, periodoHasta })}
            </p>
            {beneficios && periodoHasta ? (
              <p className="suscripcion-plus__nota">Vigencia del período: hasta {periodoHasta}</p>
            ) : null}

            {puedeContratar && !pendiente ? (
              <form action={iniciarSuscripcionPlus} className="suscripcion-plus__formulario">
                <label className="suscripcion-plus__campo" htmlFor="correoPago">
                  Correo de Mercado Pago
                  <span className="suscripcion-plus__input-marco">
                    <Mail size={18} strokeWidth={2.1} aria-hidden="true" />
                    <input
                      id="correoPago"
                      className="suscripcion-plus__input"
                      name="correoPago"
                      type="email"
                      required
                      maxLength={254}
                      defaultValue={usuario.email || ""}
                      autoComplete="email"
                    />
                  </span>
                </label>
                <button type="submit" className="suscripcion-plus__boton suscripcion-plus__boton--principal">
                  Suscribirme al Plan 420
                </button>
                <p className="suscripcion-plus__ayuda">
                  Renovación mensual automática con Mercado Pago.
                </p>
              </form>
            ) : null}
          </article>
        ) : null}

        <article className="suscripcion-plus__tarjeta suscripcion-plus__tarjeta--estimado">
          <header className="suscripcion-plus__tarjeta-cabeza">
            <span className="suscripcion-plus__icono suscripcion-plus__icono--amarillo">
              <Wallet size={20} strokeWidth={2.1} aria-hidden="true" />
            </span>
            <h2>Estimado en pesos</h2>
          </header>

          {importeTexto ? (
            <p className="suscripcion-plus__estimado">
              <span className="suscripcion-plus__estimado-valor">{importeTexto}</span>
              <span className="suscripcion-plus__estimado-moneda">ARS</span>
            </p>
          ) : (
            <p className="suscripcion-plus__estimado suscripcion-plus__estimado--vacio">
              Cotización no disponible
            </p>
          )}

          <p className="suscripcion-plus__mensaje">
            {renovacionCancelada
              ? "No hay cobros programados. Este es el valor de referencia si volvés a suscribirte."
              : !vista
                ? "Este es el valor de referencia si te suscribís. El monto puede cambiar si varía el dólar del Banco Nación."
                : "Es una referencia para este mes. El monto puede cambiar al renovar si varía el dólar del Banco Nación."}
          </p>

          <div className="suscripcion-plus__fila suscripcion-plus__fila--suelta">
            <span>Dólar BNA vendedor</span>
            <strong>{cotizacionTexto || "No disponible"}</strong>
          </div>

          <AcordeonSuscripcionPlus titulo="¿Cómo se calcula el importe?">
            {importeTexto && cotizacionTexto ? (
              <p className="suscripcion-plus__calculo">
                {precioUsd} × {cotizacionTexto} = {importeTexto}
              </p>
            ) : (
              <p className="suscripcion-plus__calculo">{referenciaCotizacion}</p>
            )}
            <p>Pagás en pesos argentinos. Antes de cada renovación se actualiza el importe según el dólar billete vendedor del Banco Nación.</p>
            <p>
              Los fines de semana y feriados se toma la última cotización publicada. Tiene una
              vigencia máxima de {DIAS_VIGENCIA_COTIZACION} días desde su publicación.
            </p>
            <p>
              Al iniciar el pago, Mercado Pago recibe el mismo importe que ves en pantalla. El monto
              de esa compra queda fijo cuando la confirmás.
            </p>
            {fechaCotizacion ? (
              <p>
                Última publicación usada: {fechaCotizacion}. Fuente:{" "}
                <a href={URL_BNA}>Banco Nación</a>.
              </p>
            ) : null}
            {cotizacion.ok && cotizacion.advertenciaAntigua ? (
              <p>
                La publicación del Banco Nación tiene más de {DIAS_ALERTA_COTIZACION} días; el
                importe final se confirma al pagar.
              </p>
            ) : null}
            {!cotizacion.ok ? <p>{referenciaCotizacion}</p> : null}
          </AcordeonSuscripcionPlus>
        </article>
      </div>

      {!resumen.dbDisponible ? (
        <p className="suscripcion-plus__alerta" role="alert">
          Las tablas Plus no están disponibles en esta base. Contactá soporte si acabás de migrar.
        </p>
      ) : null}

      <p className="suscripcion-plus__alternativa">
        ¿Preferís pagar por un solo ciclo?{" "}
        <Link href="/pagos/licencia">Conocé el Pago único</Link>
      </p>
    </section>
  );
}
