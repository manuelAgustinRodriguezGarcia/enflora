"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useActionState, useEffect, useMemo, useState } from "react";
import { cambiarEtapaMasiva } from "@/app/cultivos/[id]/acciones";
import { Aparecer } from "@/componentes/aparecer";
import { Boton } from "@/componentes/boton";
import { ContenidoTarjetaPlanta as ContenidoTarjeta } from "@/componentes/contenido-tarjeta-planta";
import { IndicadorEtapa } from "@/componentes/indicador-etapa";
import { ListaEntrada } from "@/componentes/lista-entrada";
import { ModalConfirmacion } from "@/componentes/modal-confirmacion";
import { TextoConMarca } from "@/componentes/marca-enflora";
import { OpcionesEtapa } from "@/componentes/opciones-etapa";
import { SelectorFecha } from "@/componentes/selector-fecha";
import {
  ETAPAS,
  datosEtapaActual,
  esEtapa,
  etiquetaEtapa,
  fechaHoy,
  formatearFecha,
} from "@/lib/etapas";
import { transicionVista } from "@/lib/animaciones";
import { agruparPlantasPorGenetica } from "@/lib/registros";

function textoSeleccion(cantidad) {
  if (cantidad === 1) return "1 planta seleccionada";
  return `${cantidad} plantas seleccionadas`;
}

export function SeleccionPlantasUnidad({
  espacioId,
  unidadId,
  plantas,
  inicioPorPlanta = {},
  hoy = fechaHoy(),
  iniciarEtapa = false,
  titulo = "Plantas",
  seleccionable = true,
  cierreId = "",
}) {
  const router = useRouter();
  const reducido = useReducedMotion();
  const [seleccionando, setSeleccionando] = useState(false);
  const [modo, setModo] = useState("manual");
  const [ids, setIds] = useState(() => new Set());
  const [formAbierto, setFormAbierto] = useState(false);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [etapa, setEtapa] = useState("");
  const [fecha, setFecha] = useState(fechaHoy);
  const [resultado, accion, pendiente] = useActionState(cambiarEtapaMasiva, null);
  const [arranque, setArranque] = useState(false);
  const [resultadoVisto, setResultadoVisto] = useState(null);

  if (iniciarEtapa && !arranque && plantas.length > 0) {
    setArranque(true);
    setSeleccionando(true);
    setModo("unidad");
    setIds(new Set(plantas.map((planta) => planta.id)));
    setFormAbierto(true);
    setModalAbierto(false);
    setEtapa("");
    setFecha(fechaHoy());
  }

  if (resultado?.ok && resultado !== resultadoVisto) {
    setResultadoVisto(resultado);
    setSeleccionando(false);
    setModo("manual");
    setIds(new Set());
    setFormAbierto(false);
    setModalAbierto(false);
    setEtapa("");
    setFecha(fechaHoy());
  }

  const gruposGenetica = useMemo(() => agruparPlantasPorGenetica(plantas), [plantas]);
  const cantidad = ids.size;
  const idsLista = useMemo(() => [...ids], [ids]);
  const etapasOrigen = useMemo(() => {
    const orden = ETAPAS.map((item) => item.valor);
    const presentes = new Set();
    for (const planta of plantas) {
      if (!ids.has(planta.id)) continue;
      presentes.add(esEtapa(planta.etapa) ? planta.etapa : "");
    }
    return [...presentes].sort((a, b) => {
      const indiceA = orden.indexOf(a);
      const indiceB = orden.indexOf(b);
      return (indiceA === -1 ? orden.length : indiceA) - (indiceB === -1 ? orden.length : indiceB);
    });
  }, [plantas, ids]);

  useEffect(() => {
    if (!resultado?.ok) return;
    router.refresh();
  }, [resultado, router]);

  function entrarSeleccion() {
    setSeleccionando(true);
    setModo("manual");
    setIds(new Set());
    setFormAbierto(false);
    setModalAbierto(false);
    setEtapa("");
    setFecha(fechaHoy());
  }

  function salirSeleccion() {
    if (pendiente) return;
    setSeleccionando(false);
    setModo("manual");
    setIds(new Set());
    setFormAbierto(false);
    setModalAbierto(false);
  }

  function aplicarUnidad() {
    setModo("unidad");
    setIds(new Set(plantas.map((planta) => planta.id)));
  }

  function aplicarGenetica() {
    setModo("genetica");
    setIds(new Set());
  }

  function limpiarSeleccion() {
    setModo("manual");
    setIds(new Set());
  }

  function elegirGenetica(clave) {
    const grupo = gruposGenetica.find((item) => item.clave === clave);
    if (!grupo) return;
    setModo("genetica");
    setIds(new Set(grupo.plantas.map((planta) => planta.id)));
  }

  function alternarPlanta(plantaId) {
    setIds((actual) => {
      const siguiente = new Set(actual);
      if (siguiente.has(plantaId)) siguiente.delete(plantaId);
      else siguiente.add(plantaId);
      return siguiente;
    });
    if (modo === "unidad" || modo === "genetica") setModo("manual");
  }

  function abrirCambioEtapa() {
    if (!cantidad || pendiente) return;
    setFormAbierto((actual) => !actual);
  }

  function pedirConfirmacion(evento) {
    evento.preventDefault();
    if (!etapa || !fecha || !cantidad || pendiente) return;
    setModalAbierto(true);
  }

  const errorForm = resultado?.ok ? "" : resultado?.error || "";

  return (
    <div className={`seleccion-plantas${seleccionando ? " seleccion-plantas--activo" : ""}`}>
      {titulo || (seleccionable && plantas.length > 0) ? (
        <div className="seleccion-plantas__cabecera">
          {titulo ? <h2>{titulo}</h2> : <span />}
          {seleccionable && plantas.length > 0 ? (
            seleccionando ? (
              <Boton type="button" variante="ghost" onClick={salirSeleccion} disabled={pendiente}>
                Salir
              </Boton>
            ) : (
              <Boton type="button" variante="secundario" onClick={entrarSeleccion}>
                Seleccionar plantas
              </Boton>
            )
          ) : null}
        </div>
      ) : null}

      {plantas.length === 0 ? (
        <div className="vacio">
          <p>Todavía no hay plantas en esta unidad.</p>
        </div>
      ) : (
        <>
          <Aparecer visible={seleccionando}>
            <div className="seleccion-plantas__chips" role="group" aria-label="Atajos de selección">
              <button
                type="button"
                className={`seleccion-plantas__chip${modo === "unidad" ? " seleccion-plantas__chip--activo" : ""}`}
                onClick={aplicarUnidad}
                disabled={pendiente}
                aria-pressed={modo === "unidad"}
              >
                Toda la unidad
              </button>
              <button
                type="button"
                className={`seleccion-plantas__chip${modo === "genetica" ? " seleccion-plantas__chip--activo" : ""}`}
                onClick={aplicarGenetica}
                disabled={pendiente}
                aria-pressed={modo === "genetica"}
              >
                Por genética
              </button>
              <button
                type="button"
                className="seleccion-plantas__chip"
                onClick={limpiarSeleccion}
                disabled={pendiente || cantidad === 0}
              >
                Limpiar
              </button>
            </div>

            <Aparecer visible={modo === "genetica" && gruposGenetica.length > 0}>
              <div className="seleccion-plantas__geneticas" role="group" aria-label="Genéticas de la unidad">
                {gruposGenetica.map((grupo) => {
                  const activo =
                    ids.size === grupo.plantas.length &&
                    grupo.plantas.every((planta) => ids.has(planta.id));
                  return (
                    <button
                      key={grupo.clave}
                      type="button"
                      className={`seleccion-plantas__pill${activo ? " seleccion-plantas__pill--activa" : ""}`}
                      onClick={() => elegirGenetica(grupo.clave)}
                      disabled={pendiente}
                      aria-pressed={activo}
                    >
                      <span>{grupo.etiqueta}</span>
                      <span className="seleccion-plantas__pill-cuenta">{grupo.plantas.length}</span>
                    </button>
                  );
                })}
              </div>
            </Aparecer>

            <Aparecer visible={modo === "genetica" && gruposGenetica.length === 0}>
              <p className="seleccion-plantas__ayuda">
                No hay genéticas cargadas en esta unidad. Seleccioná plantas a mano.
              </p>
            </Aparecer>
          </Aparecer>

          <ListaEntrada className="lista lista--plantas">
            {plantas.map((planta) => {
              const abierta = inicioPorPlanta[planta.id];
              const datos = datosEtapaActual(planta.etapa, abierta ? [abierta] : [], hoy);
              const claseTarjeta = esEtapa(planta.etapa)
                ? `tarjeta tarjeta--planta tarjeta--${planta.etapa}`
                : "tarjeta tarjeta--planta";
              const seleccionada = ids.has(planta.id);
              const href = cierreId
                ? `/cultivos/${espacioId}/unidades/${unidadId}/plantas/${planta.id}?cierre=${cierreId}`
                : `/cultivos/${espacioId}/unidades/${unidadId}/plantas/${planta.id}`;

              if (seleccionando) {
                return (
                  <li key={planta.id}>
                    <button
                      type="button"
                      className={`${claseTarjeta} seleccion-plantas__item${seleccionada ? " seleccion-plantas__item--activa" : ""}`}
                      onClick={() => alternarPlanta(planta.id)}
                      disabled={pendiente}
                      aria-pressed={seleccionada}
                    >
                      <span
                        className={`seleccion-plantas__marca${seleccionada ? " seleccion-plantas__marca--on" : ""}`}
                        aria-hidden="true"
                      />
                      <div className="seleccion-plantas__cuerpo">
                        <ContenidoTarjeta planta={planta} datos={datos} />
                      </div>
                    </button>
                  </li>
                );
              }

              return (
                <li key={planta.id}>
                  <Link className={claseTarjeta} href={href}>
                    <ContenidoTarjeta planta={planta} datos={datos} />
                  </Link>
                </li>
              );
            })}
          </ListaEntrada>

        </>
      )}

      {seleccionando ? (
        <div
          className={`seleccion-plantas__barra${formAbierto ? " seleccion-plantas__barra--abierta" : ""}`}
          role="region"
          aria-label="Acciones de selección"
        >
          <AnimatePresence initial={false}>
            {formAbierto ? (
              <motion.div
                key="cambio-etapa"
                className="seleccion-plantas__revelar"
                initial={reducido ? { opacity: 0 } : { height: 0, opacity: 0 }}
                animate={reducido ? { opacity: 1 } : { height: "auto", opacity: 1 }}
                exit={reducido ? { opacity: 0 } : { height: 0, opacity: 0 }}
                transition={transicionVista}
              >
                <form className="seleccion-plantas__panel" onSubmit={pedirConfirmacion}>
                  {errorForm && !modalAbierto ? <p className="formulario__error">{errorForm}</p> : null}
                  <p className="seleccion-plantas__resumen">{textoSeleccion(cantidad)}</p>
                  <OpcionesEtapa nombre="etapa_ui" valor={etapa} onChange={setEtapa} />
                  <SelectorFecha
                    etiqueta="Fecha"
                    nombre="fecha_ui"
                    valor={fecha}
                    onChange={setFecha}
                    fechaMaxima={fechaHoy()}
                  />
                  <div className="seleccion-plantas__form-acciones">
                    <Boton type="button" variante="ghost" onClick={() => setFormAbierto(false)} disabled={pendiente}>
                      Cancelar
                    </Boton>
                    <Boton type="submit" disabled={pendiente || !etapa || !fecha || cantidad === 0}>
                      Continuar
                    </Boton>
                  </div>
                </form>
              </motion.div>
            ) : null}
          </AnimatePresence>
          <p className="seleccion-plantas__conteo">{textoSeleccion(cantidad)}</p>
          <div className="seleccion-plantas__barra-acciones">
            <Boton type="button" variante="ghost" onClick={salirSeleccion} disabled={pendiente}>
              Salir
            </Boton>
            <Boton
              type="button"
              onClick={abrirCambioEtapa}
              disabled={pendiente || cantidad === 0}
              aria-expanded={formAbierto}
            >
              Cambiar etapa
            </Boton>
          </div>
        </div>
      ) : null}

      <ModalConfirmacion
        abierto={modalAbierto}
        onCerrar={() => {
          if (!pendiente) setModalAbierto(false);
        }}
        titulo="Cambiando de etapa..."
        descripcion={
          <span className="cambio-etapa-aviso">
            <span className="cambio-etapa-aviso__transicion">
              {etapasOrigen.map((origen) => (
                <IndicadorEtapa key={origen || "sin-etapa"} etapa={origen} tamano="compacto" />
              ))}
              <ArrowRight className="cambio-etapa-aviso__flecha" strokeWidth={1.75} aria-hidden="true" />
              <IndicadorEtapa etapa={etapa} tamano="compacto" />
            </span>
            <span className="cambio-etapa-aviso__texto">
              Vas a cambiar {cantidad} {cantidad === 1 ? "planta" : "plantas"} a{" "}
              <TextoConMarca texto={etiquetaEtapa(etapa)} />.
              <br />
              Fecha: {formatearFecha(fecha)}
            </span>
          </span>
        }
        className="modal--cambio-etapa"
        textoConfirmar="Confirmar"
        pendiente={pendiente}
        error={errorForm}
        accion={accion}
      >
        <input type="hidden" name="unidad_id" value={unidadId} />
        <input type="hidden" name="espacio_id" value={espacioId} />
        <input type="hidden" name="etapa" value={etapa} />
        <input type="hidden" name="fecha_inicio" value={fecha} />
        {idsLista.map((id) => (
          <input key={id} type="hidden" name="planta_id" value={id} />
        ))}
      </ModalConfirmacion>
    </div>
  );
}
