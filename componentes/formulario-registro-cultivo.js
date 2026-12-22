"use client";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CirclePile, PlantPot, Save, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Aparecer } from "@/componentes/aparecer";
import { Boton } from "@/componentes/boton";
import { PantallaRegistroGuardado } from "@/componentes/pantalla-registro-guardado";
import { EditorPlantasRegistro } from "@/componentes/editor-plantas-registro";
import { IconoPreferencia } from "@/componentes/icono-preferencia";
import { IconoBasura, IconoLapiz } from "@/componentes/iconos-ui";
import { IconoNavegacion } from "@/componentes/icono-navegacion";
import { ModalConfirmacion } from "@/componentes/modal-confirmacion";
import { SeccionMezclaRegistro } from "@/componentes/seccion-mezcla-registro";
import { PillPlantas } from "@/componentes/resumen-configuracion";
import { SeccionParametrosRegistro } from "@/componentes/seccion-parametros-registro";
import { Selector } from "@/componentes/selector";
import { SelectorFecha } from "@/componentes/selector-fecha";
import { SeccionTareaProgramada } from "@/componentes/seccion-tarea-programada";
import { SelectorFotos } from "@/componentes/selector-fotos";
import { VisorFotos } from "@/componentes/visor-fotos";
import { toque, transicionToque } from "@/lib/animaciones";
import { unidadTieneCultivoActivo } from "@/lib/generaciones-cultivo";
import { aplicarPlantasIniciales, claveAccionPrecargada, itemPrecargaVisible } from "@/lib/calendario/modelo";
import { fechaHoy } from "@/lib/etapas";
import { MAX_FOTOS_POR_REGISTRO } from "@/lib/fotos";
import { liberarVista, procesarFoto } from "@/lib/fotos-cliente";
import { mezclaDeRegistro } from "@/lib/mezclas/presentacion";
import {
  borradorDesdeSnapshot,
  construirPayloadMezcla,
  firmaMezcla,
  MEDICIONES_MEZCLA,
  mezclaVacia,
} from "@/lib/mezclas/reglas";
import { ejecutarEnvioRegistros, payloadRecibeFotosNuevas } from "@/lib/envio-registro";
import { planificarCreacionRegistros } from "@/lib/registro-formulario";
import { detalleRegistroHoy } from "@/lib/detalle-registro-hoy";
import { construirResumenRegistroGuardado } from "@/lib/resumen-registro-guardado";
import { RUTA_INICIO } from "@/lib/navegacion";
import {
  agruparPlantasPorGenetica,
  claveParametroRegistro,
  aplicarConservacionEdicion,
  catalogoParametrosGrupo,
  fechaEventoAlEditar,
  fechaEventoDesdeDia,
  ordenarAccionesRegistro,
  parametrosDesdeValores,
  partesFechaLocal,
  prepararPlantasRegistro,
  resolverAlcanceRegistro,
  seccionParametrosGrupoVisible,
  textoDecimalParametro,
  valoresDesdeRegistroParametros,
} from "@/lib/registros";
function claveAccion(item) {
  return item.origen === "nativa" ? `nativa:${item.clave}` : `personalizada:${item.clave}`;
}

function iconoAccion(item) {
  return item.origen === "nativa" ? item.clave : "personalizado";
}

function etiquetaHora(fechaIso) {
  if (!fechaIso) return "";
  const fecha = new Date(fechaIso);
  if (Number.isNaN(fecha.getTime())) return "";
  const partes = partesFechaLocal(fecha);
  if (partes.hora === "00:00") return "";
  return fecha.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
}

function TextoUnidadRegistro({ nombre, espacio }) {
  return (
    <span className="selector__opcion-texto">
      <span className="registro-crear__unidad-nombre">{nombre}</span>
      {espacio ? <span className="registro-crear__unidad-lugar">{` en ${espacio}`}</span> : null}
    </span>
  );
}

function BotonAccion({ item, activa, disabled, onClick }) {
  return (
    <motion.button
      type="button"
      className={`registro-crear__accion${activa ? " registro-crear__accion--activa" : ""}`}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={activa}
      whileTap={disabled ? undefined : toque}
      transition={transicionToque}
    >
      <IconoPreferencia clave={iconoAccion(item)} />
      <span>{item.etiqueta}</span>
    </motion.button>
  );
}

function bloqueadoPorEdicion(editandoId, aplicaEdicion, grupo) {
  if (!editandoId) return false;
  return aplicaEdicion !== grupo;
}

function DetalleHoy({ detalle, cargando, error, onAbrirFoto }) {
  if (cargando && detalle.vacio) {
    return <p className="registro-crear__lista-estado">Cargando detalle…</p>;
  }

  return (
    <div className="registro-crear__lista-detalle">
      {detalle.parametros.length ? (
        <dl className="registro-crear__lista-params">
          {detalle.parametros.map((item) => (
            <div key={item.id}>
              <dt>{item.nombre}</dt>
              <dd>{item.valor}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {detalle.acciones.length ? (
        <ul className="registro-crear__lista-chips" aria-label="Acciones">
          {detalle.acciones.map((nombre) => (
            <li key={nombre}>{nombre}</li>
          ))}
        </ul>
      ) : null}

      {detalle.mezcla ? (
        <div className="registro-crear__lista-mezcla">
          <p className="registro-crear__lista-mezcla-titulo">
            {detalle.mezcla.titulo}
            {detalle.mezcla.volumen ? ` · ${detalle.mezcla.volumen}` : ""}
          </p>
          {detalle.mezcla.componentes.length ? (
            <ul>
              {detalle.mezcla.componentes.map((texto) => (
                <li key={texto}>{texto}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {detalle.observacion ? (
        <p className="registro-crear__lista-nota">{detalle.observacion}</p>
      ) : null}

      {detalle.fotos.length ? (
        <ul className="registro-crear__lista-fotos" aria-label="Fotos del registro">
          {detalle.fotos.map((foto, indice) => (
            <li key={foto.id}>
              <button
                type="button"
                className="registro-crear__lista-foto"
                onClick={() => onAbrirFoto(indice)}
                aria-label={`Ver foto ${indice + 1} de ${detalle.fotos.length}`}
              >
                {foto.url_miniatura ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={foto.url_miniatura} alt="" loading="lazy" decoding="async" />
                ) : (
                  <span className="registro-crear__lista-foto-vacia">Foto</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : cargando ? (
        <p className="registro-crear__lista-estado">Cargando fotos…</p>
      ) : null}

      {error ? <p className="registro-crear__lista-estado registro-crear__lista-estado--error">{error}</p> : null}

      {!cargando && !error && detalle.vacio ? (
        <p className="registro-crear__lista-estado">Este registro no tiene parámetros ni fotos.</p>
      ) : null}
    </div>
  );
}

const SIN_ACCIONES_OCULTAS = [];

async function sinPersistencia() {
  return { error: "No hay un destino configurado para guardar el registro." };
}

function seleccionDeInicio(unidades, seleccion) {
  const vacia = { unidadId: "", modo: "unidad", ids: new Set() };
  const unidad = seleccion ? unidades.find((item) => item.id === seleccion.unidadId) : null;
  if (!unidad) return vacia;
  const todas = (unidad.plantas || []).map((planta) => planta.id);
  const elegidas = (seleccion.plantaIds || []).filter((id) => todas.includes(id));
  if (!elegidas.length || elegidas.length === todas.length) {
    return { unidadId: unidad.id, modo: "unidad", ids: new Set(todas) };
  }
  return { unidadId: unidad.id, modo: "manual", ids: new Set(elegidas) };
}

const SIN_PLANTAS = [];
const SIN_CATALOGO = [];

export function FormularioRegistroCultivo({
  unidades = [],
  seguimientoInicial,
  registrosHoy = [],
  accionGuardar = sinPersistencia,
  cargarRegistro = null,
  eliminarRegistro = null,
  EditorSeguimiento = null,
  registrosHoyControlados = false,
  seleccionInicial = null,
  plantaIdsIniciales = [],
  accionInicial = "",
  onReportarProblema = null,
  onGuardado = null,
  accionesOcultas = SIN_ACCIONES_OCULTAS,
  registroInicialId = "",
  usuarioId = "",
  // La subida a Storage la inyecta el contenedor de producción; la demo no la recibe.
  subirFoto,
  borrarArchivos,
  obtenerUrlFoto,
  agendarTarea = null,
  catalogoMezclas = null,
  hrefInicio = RUTA_INICIO,
  onVolverInicio = null,
}) {
  const inicial = partesFechaLocal();
  const reducido = useReducedMotion();
  const router = useRouter();
  // Si falla la red, la acción no devuelve estado: se convierte en un error visible y reintentable.
  const guardarSeguro = useCallback(
    async (previo, datos) => {
      try {
        return await accionGuardar(previo, datos);
      } catch {
        return { error: "No se pudo guardar. Revisá tu conexión y volvé a intentar.", sinRespuesta: true };
      }
    },
    [accionGuardar]
  );
  const [estado, accion, pendiente] = useActionState(guardarSeguro, null);
  const permitirFotos = Boolean(usuarioId && subirFoto);
  const [fotosNuevas, setFotosNuevas] = useState([]);
  const [fotosExistentes, setFotosExistentes] = useState([]);
  const [fotosQuitar, setFotosQuitar] = useState(() => new Set());
  const [fotoPorQuitar, setFotoPorQuitar] = useState(null);
  const [visorIndice, setVisorIndice] = useState(null);
  const [subiendo, setSubiendo] = useState(false);
  // clave de foto nueva -> metadatos ya subidos a Storage (se reutilizan si hay que reintentar).
  const anclaCultivo = useRef(null);
  const subidasRef = useRef(new Map());
  const fotosNuevasRef = useRef(fotosNuevas);
  const enviandoRef = useRef(false);
  const [inicio] = useState(() => {
    const base = seleccionDeInicio(unidades, seleccionInicial);
    const unidad = unidades.find((item) => item.id === base.unidadId);
    return aplicarPlantasIniciales(base, plantaIdsIniciales, unidad?.plantas || []);
  });
  const [unidadId, setUnidadId] = useState(inicio.unidadId);
  const [aplicaEdicion, setAplicaEdicion] = useState("");
  const [modoSeleccion, setModoSeleccion] = useState(inicio.modo);
  const [idsSeleccionados, setIdsSeleccionados] = useState(inicio.ids);
  const accionRapida =
    accionInicial === "foto" || accionInicial === "problema" || accionInicial === "riego" ? accionInicial : "";
  const clavePrecargada = claveAccionPrecargada(accionInicial);
  const [accionesElegidas, setAccionesElegidas] = useState(
    () => new Set(clavePrecargada ? [clavePrecargada] : [])
  );
  const [valoresParametros, setValoresParametros] = useState({});
  const [paramsHistoricos, setParamsHistoricos] = useState([]);
  const [accionesHistoricas, setAccionesHistoricas] = useState([]);
  const [editorPlantas, setEditorPlantas] = useState(inicio.modo !== "unidad");
  const [observacion, setObservacion] = useState("");
  const [mezcla, setMezcla] = useState(() => mezclaVacia());
  const firmaMezclaRef = useRef("");
  const habiaMezclaRef = useRef(false);
  const [fecha, setFecha] = useState(inicial.fecha);
  const [configurar, setConfigurar] = useState(false);
  const [editandoId, setEditandoId] = useState("");
  const [cargandoEdicion, setCargandoEdicion] = useState(false);
  const creadoParcialRef = useRef({ ambiente: false, plantas: false });
  const manejoExitoLocalRef = useRef(false);
  const [accionesPrioritarias, setAccionesPrioritarias] = useState(
    seguimientoInicial?.acciones || []
  );
  const [parametrosPrioritarios, setParametrosPrioritarios] = useState(
    seguimientoInicial?.parametros || []
  );
  const [opciones, setOpciones] = useState(seguimientoInicial?.opciones || []);
  const [tipoSeguimiento, setTipoSeguimiento] = useState(seguimientoInicial?.tipo || "");
  const [exitosLocales, setExitosLocales] = useState([]);
  const [eliminadosLocales, setEliminadosLocales] = useState(() => new Set());
  const [registroPorEliminar, setRegistroPorEliminar] = useState(null);
  const [eliminandoRegistro, setEliminandoRegistro] = useState(false);
  const [errorEliminar, setErrorEliminar] = useState("");
  const [errorLocal, setErrorLocal] = useState("");
  const [hoyExpandidoId, setHoyExpandidoId] = useState("");
  const [detallesHoy, setDetallesHoy] = useState({});
  const [cargandoDetalleHoy, setCargandoDetalleHoy] = useState("");
  const [errorDetalleHoy, setErrorDetalleHoy] = useState("");
  const [visorHoy, setVisorHoy] = useState({ fotos: [], indice: null });
  const ultimoPayload = useRef(null);
  const ultimoExito = useRef(null);
  const enviadosExitoRef = useRef([]);
  const instantaneaExitoRef = useRef(null);
  const limpiarFormularioRef = useRef(null);
  const mostrarConfirmacionRef = useRef(null);
  const [confirmacion, setConfirmacion] = useState(null);
  const [saliendoInicio, setSaliendoInicio] = useState(false);
  const huboConfirmacionRef = useRef(false);
  const baseEdicion = useRef(null);
  const edicionSolicitada = useRef("");
  const onGuardadoRef = useRef(onGuardado);
  const seguimientoRef = useRef(null);

  useEffect(() => {
    onGuardadoRef.current = onGuardado;
  }, [onGuardado]);

  useEffect(() => {
    fotosNuevasRef.current = fotosNuevas;
  }, [fotosNuevas]);

  useEffect(() => {
    if (accionRapida !== "foto") return undefined;
    const nodo = document.getElementById("registro-fotos");
    if (!nodo) return undefined;
    nodo.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "center" });
    return undefined;
  }, [accionRapida, reducido]);

  useEffect(() => {
    if (!configurar) return undefined;
    const nodo = seguimientoRef.current;
    if (!nodo) return undefined;
    const timer = window.setTimeout(() => {
      nodo.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [configurar]);

  const unidad = useMemo(
    () => unidades.find((item) => item.id === unidadId) || null,
    [unidades, unidadId]
  );
  const plantas = unidad?.plantas ?? SIN_PLANTAS;
  const gruposGenetica = useMemo(() => agruparPlantasPorGenetica(plantas), [plantas]);
  const accionesOrdenadas = useMemo(() => {
    const orden = ordenarAccionesRegistro(accionesPrioritarias, opciones, accionesHistoricas);
    if (!accionesOcultas.length) return orden;
    const visible = (item) => !(item.origen === "nativa" && accionesOcultas.includes(item.clave));
    return {
      prioritarias: orden.prioritarias.filter(visible),
      secundarias: orden.secundarias.filter(visible),
    };
  }, [accionesPrioritarias, opciones, accionesOcultas, accionesHistoricas]);
  const catalogoAmbiente = useMemo(
    () => catalogoParametrosGrupo(parametrosPrioritarios, opciones, paramsHistoricos, "ambiente"),
    [parametrosPrioritarios, opciones, paramsHistoricos]
  );
  const catalogoPlantas = useMemo(
    () => catalogoParametrosGrupo(parametrosPrioritarios, opciones, paramsHistoricos, "plantas"),
    [parametrosPrioritarios, opciones, paramsHistoricos]
  );
  const mostrarSeccionAmbiente = catalogoAmbiente.prioritarias.length > 0;
  const mostrarSeccionPlantas = seccionParametrosGrupoVisible(catalogoPlantas);

  const plantasSeleccionadas = plantas.filter((planta) => idsSeleccionados.has(planta.id));
  const todasLasPlantas = modoSeleccion === "unidad" && !editorPlantas;
  const precarga = itemPrecargaVisible(accionInicial);
  const precargaVisible =
    precarga &&
    !accionesOrdenadas.prioritarias.some((item) => claveAccion(item) === `nativa:${precarga.clave}`);
  const accionesVisibles = precargaVisible
    ? [{ origen: "nativa", clave: precarga.clave, etiqueta: precarga.etiqueta }, ...accionesOrdenadas.prioritarias]
    : accionesOrdenadas.prioritarias;

  const onSeguimientoActualizado = useCallback((datos) => {
    if (datos.acciones) setAccionesPrioritarias(datos.acciones);
    if (datos.parametros) setParametrosPrioritarios(datos.parametros);
    if (datos.opciones) setOpciones(datos.opciones);
    if (datos.tipo) setTipoSeguimiento(datos.tipo);
    setConfigurar(false);
  }, []);

  function limpiarFormulario(mantenerFecha = true) {
    setAccionesElegidas(new Set());
    setValoresParametros({});
    setParamsHistoricos([]);
    setAccionesHistoricas([]);
    setObservacion("");
    if (mantenerFecha) setFecha(partesFechaLocal().fecha);
    setErrorLocal("");
    setEditorPlantas(false);
    setEditandoId("");
    setAplicaEdicion("");
    baseEdicion.current = null;
    setMezcla(mezclaVacia());
    firmaMezclaRef.current = "";
    habiaMezclaRef.current = false;
    creadoParcialRef.current = { ambiente: false, plantas: false };
    reiniciarFotos();
  }

  function cambiarValorParametro(clave, valor) {
    setValoresParametros((actual) => ({ ...actual, [clave]: valor }));
    const medicion = MEDICIONES_MEZCLA.find((item) => item.clave === clave);
    if (!medicion) return;
    setMezcla((actual) => (actual.incluir ? { ...actual, [medicion.campo]: valor } : actual));
  }

  function datosConMezcla(armado, acciones) {
    if (armado.error) return armado;
    const decision = construirPayloadMezcla({
      borrador: mezcla,
      firmaInicial: firmaMezclaRef.current,
      acciones,
      aplicaA: armado.datos.aplica_a,
      habiaMezcla: habiaMezclaRef.current && armado.datos.aplica_a === "plantas",
    });
    if (decision.error) return { error: decision.error };
    return { error: "", datos: { ...armado.datos, mezcla: decision.mezcla } };
  }

  function aplicarExitoGuardado(datos, registro) {
    if (!registro?.id) return;
    setExitosLocales((lista) => [
      {
        id: registro.id,
        fecha_evento: datos?.fecha_evento || registro.fecha_evento,
        observacion: datos?.observacion || registro.observacion || "",
        alcance: datos?.alcance || registro.alcance,
        aplica_a: datos?.aplica_a || registro.aplica_a,
        espacio_id: datos?.espacio_id || registro.espacio_id || "",
        unidad_cultivo_id: datos?.unidad_cultivo_id || registro.unidad_cultivo_id,
        registro_acciones: (datos?.acciones || []).map((item) => ({
          origen: item.origen,
          clave_nativa: item.clave_nativa,
          opcion_id: item.opcion_id,
          nombre: item.nombre,
        })),
        registro_parametros: (datos?.parametros || []).map((item) => ({
          origen: item.origen,
          clave_nativa: item.clave_nativa,
          opcion_id: item.opcion_id,
          nombre: item.nombre,
          tipo_valor: item.tipo_valor,
          valor_numero: item.valor_numero,
          valor_texto: item.valor_texto,
          unidad: item.unidad,
        })),
        registro_plantas: (datos?.plantas || []).map((planta) => ({
          planta_id: planta.id,
          nombre_planta: planta.nombre,
        })),
      },
      ...lista.filter((item) => item.id !== registro.id),
    ]);
    setDetallesHoy((actual) => {
      if (!actual[registro.id]) return actual;
      const siguiente = { ...actual };
      delete siguiente[registro.id];
      return siguiente;
    });
    onGuardadoRef.current?.(registro);
  }

  function cantidadFotosConfirmacion() {
    const existentesRestantes = fotosExistentes.filter((foto) => !fotosQuitar.has(foto.id)).length;
    const nuevas = fotosNuevas.filter((foto) => foto.estado === "lista").length;
    return existentesRestantes + nuevas;
  }

  function mostrarConfirmacionGuardado({ enviados, editado }) {
    const resumen = construirResumenRegistroGuardado({
      enviados,
      unidad,
      mezcla: instantaneaExitoRef.current?.mezcla || mezcla,
      catalogoMezclas,
      fotos: instantaneaExitoRef.current?.fotos ?? cantidadFotosConfirmacion(),
      editado,
    });
    setSaliendoInicio(false);
    huboConfirmacionRef.current = true;
    setConfirmacion(resumen);
    window.scrollTo({ top: 0, left: 0, behavior: reducido ? "auto" : "smooth" });
  }

  function volverAlInicio() {
    setSaliendoInicio(true);
  }

  function hacerOtroRegistro() {
    setConfirmacion(null);
    setSaliendoInicio(false);
    limpiarFormulario(true);
    setUnidadId("");
    setModoSeleccion("unidad");
    setIdsSeleccionados(new Set());
    setEditorPlantas(false);
    window.scrollTo({ top: 0, left: 0, behavior: reducido ? "auto" : "smooth" });
  }

  function alTerminarSalida() {
    if (!saliendoInicio) return;
    if (onVolverInicio) {
      onVolverInicio();
      return;
    }
    router.push(hrefInicio);
  }

  // Descarta fotos locales sin tocar Storage (después de guardar, los archivos ya pertenecen al registro).
  function reiniciarFotos() {
    for (const foto of fotosNuevasRef.current) liberarVista(foto);
    subidasRef.current = new Map();
    setFotosNuevas([]);
    setFotosExistentes([]);
    setFotosQuitar(new Set());
    setFotoPorQuitar(null);
    setVisorIndice(null);
  }

  // Si el servidor rechazó el registro y borró los archivos, hay que volver a subirlos.
  // yaGuardado solo llega cuando las fotos acreditan el registro pedido.
  useEffect(() => {
    if (!estado?.error) return;
    if (estado.archivosLimpiados || estado.reintentarConFotosNuevas) {
      subidasRef.current = new Map();
    }
    if (estado.yaGuardado) {
      reiniciarFotos();
    }
  }, [estado]);

  async function seleccionarFotos(archivos) {
    const cupo = MAX_FOTOS_POR_REGISTRO - fotosExistentes.length + fotosQuitar.size - fotosNuevas.length;
    if (cupo <= 0) {
      setErrorLocal(`Un registro admite hasta ${MAX_FOTOS_POR_REGISTRO} fotos.`);
      return;
    }
    setErrorLocal("");
    const aceptados = archivos.slice(0, cupo);
    if (archivos.length > cupo) {
      setErrorLocal(`Solo se agregaron ${cupo}: un registro admite hasta ${MAX_FOTOS_POR_REGISTRO} fotos.`);
    }

    const marcadores = aceptados.map((archivo) => ({
      clave: globalThis.crypto.randomUUID(),
      archivo,
      estado: "procesando",
      url: "",
    }));
    setFotosNuevas((lista) => [...lista, ...marcadores]);

    for (const marcador of marcadores) {
      const resultado = await procesarFoto(marcador.archivo);
      if (resultado.error) {
        setErrorLocal(resultado.error);
        setFotosNuevas((lista) => lista.filter((item) => item.clave !== marcador.clave));
        continue;
      }
      setFotosNuevas((lista) =>
        lista.map((item) =>
          item.clave === marcador.clave
            ? { clave: item.clave, estado: "lista", url: resultado.foto.vista, procesada: resultado.foto, vista: resultado.foto.vista }
            : item
        )
      );
    }
  }

  function quitarFotoNueva(item) {
    const subida = subidasRef.current.get(item.clave);
    if (subida) {
      // Ya estaba en Storage pero todavía no asociada a ningún registro: se borra para no dejar huérfanos.
      borrarArchivos?.(subida.rutas);
      subidasRef.current.delete(item.clave);
    }
    liberarVista(item);
    setFotosNuevas((lista) => lista.filter((foto) => foto.clave !== item.clave));
  }

  function confirmarQuitarExistente() {
    if (!fotoPorQuitar) return;
    setFotosQuitar((actual) => new Set(actual).add(fotoPorQuitar.id));
    setFotoPorQuitar(null);
  }

  function deshacerQuitarExistente(id) {
    setFotosQuitar((actual) => {
      const siguiente = new Set(actual);
      siguiente.delete(id);
      return siguiente;
    });
  }

  useEffect(() => {
    limpiarFormularioRef.current = limpiarFormulario;
    mostrarConfirmacionRef.current = mostrarConfirmacionGuardado;
  });

  useEffect(() => {
    if (manejoExitoLocalRef.current) return;
    if (!estado?.ok || !estado.registro?.id) return;
    if (ultimoExito.current === estado) return;
    ultimoExito.current = estado;

    aplicarExitoGuardado(ultimoPayload.current, estado.registro);
    mostrarConfirmacionRef.current?.({
      enviados: [{ datos: ultimoPayload.current }],
      editado: Boolean(ultimoPayload.current?.id),
    });
    limpiarFormularioRef.current?.(true);
  }, [estado]);

  function elegirUnidad(siguienteId) {
    setUnidadId(siguienteId);
    setErrorLocal("");
    const siguiente = unidades.find((item) => item.id === siguienteId);
    const lista = siguiente?.plantas || [];
    if (modoSeleccion === "unidad") {
      setEditorPlantas(false);
      setIdsSeleccionados(new Set(lista.map((planta) => planta.id)));
      return;
    }
    setEditorPlantas(true);
    setIdsSeleccionados(new Set());
  }

  function elegirTodasLasPlantas() {
    setEditorPlantas(false);
    aplicarModoSeleccion("unidad");
  }

  function abrirEleccionPlantas() {
    setErrorLocal("");
    setEditorPlantas(true);
    if (modoSeleccion === "unidad") setModoSeleccion("manual");
  }

  function aplicarModoSeleccion(siguiente) {
    setModoSeleccion(siguiente);
    setErrorLocal("");
    if (siguiente === "unidad") {
      setIdsSeleccionados(new Set(plantas.map((planta) => planta.id)));
      return;
    }
    if (siguiente === "manual" || siguiente === "genetica") {
      setIdsSeleccionados(new Set());
    }
  }

  function elegirGenetica(clave) {
    const grupo = gruposGenetica.find((item) => item.clave === clave);
    if (!grupo) return;
    setIdsSeleccionados(new Set(grupo.plantas.map((planta) => planta.id)));
    setErrorLocal("");
  }

  function alternarPlanta(plantaId) {
    if (bloqueoPlantas) return;
    setIdsSeleccionados((actual) => {
      const siguiente = new Set(actual);
      if (siguiente.has(plantaId)) siguiente.delete(plantaId);
      else siguiente.add(plantaId);
      return siguiente;
    });
    if (modoSeleccion === "unidad" || modoSeleccion === "genetica") {
      setModoSeleccion("manual");
    }
    setErrorLocal("");
  }

  function alternarAccion(item) {
    const clave = claveAccion(item);
    setAccionesElegidas((actual) => {
      const siguiente = new Set(actual);
      if (siguiente.has(clave)) siguiente.delete(clave);
      else siguiente.add(clave);
      return siguiente;
    });
    setErrorLocal("");
  }

  function aplicarRegistroEnFormulario(registro) {
    if (!registro?.id) return;
    setEditandoId(registro.id);
    setErrorLocal("");
    setConfigurar(false);

    if (registro.unidad_cultivo_id) {
      setUnidadId(registro.unidad_cultivo_id);
    }

    const aplica = registro.aplica_a === "ambiente" ? "ambiente" : "plantas";
    setAplicaEdicion(aplica);

    const idsSnapshot = (registro.registro_plantas || [])
      .map((fila) => fila.planta_id)
      .filter(Boolean);
    const unidadReg = unidades.find((item) => item.id === registro.unidad_cultivo_id);
    const idsUnidad = (unidadReg?.plantas || []).map((planta) => planta.id);
    const idsEnUnidad = idsSnapshot.filter((id) => idsUnidad.includes(id));

    let mostrarEditor = false;
    if (aplica === "ambiente") {
      setModoSeleccion("unidad");
      setIdsSeleccionados(new Set());
    } else if (
      idsUnidad.length > 0 &&
      idsEnUnidad.length === idsUnidad.length &&
      idsSnapshot.length === idsUnidad.length
    ) {
      setModoSeleccion("unidad");
      setIdsSeleccionados(new Set(idsEnUnidad));
    } else if (registro.alcance === "genetica") {
      setModoSeleccion("genetica");
      setIdsSeleccionados(new Set(idsEnUnidad));
      mostrarEditor = true;
    } else {
      setModoSeleccion("manual");
      setIdsSeleccionados(new Set(idsEnUnidad));
      mostrarEditor = true;
    }
    baseEdicion.current = registro;

    const partes = partesFechaLocal(registro.fecha_evento);
    setFecha(partes.fecha);
    setObservacion(registro.observacion || "");

    const acciones = new Set();
    for (const fila of registro.registro_acciones || []) {
      if (fila.origen === "nativa" && fila.clave_nativa) {
        acciones.add(`nativa:${fila.clave_nativa}`);
      } else if (fila.opcion_id) {
        acciones.add(`personalizada:${fila.opcion_id}`);
      }
    }
    setAccionesElegidas(acciones);
    setAccionesHistoricas(registro.registro_acciones || []);
    setValoresParametros(valoresDesdeRegistroParametros(registro.registro_parametros));
    const borradorMezcla = borradorDesdeSnapshot(mezclaDeRegistro(registro));
    if (borradorMezcla) {
      setMezcla(borradorMezcla);
      firmaMezclaRef.current = firmaMezcla(borradorMezcla);
      habiaMezclaRef.current = true;
      setValoresParametros((actual) => {
        const siguiente = { ...actual };
        for (const medicion of MEDICIONES_MEZCLA) {
          if (borradorMezcla[medicion.campo] !== "" && !String(siguiente[medicion.clave] || "").trim()) {
            siguiente[medicion.clave] = textoDecimalParametro(borradorMezcla[medicion.campo]);
          }
        }
        return siguiente;
      });
    } else {
      setMezcla(mezclaVacia());
      firmaMezclaRef.current = "";
      habiaMezclaRef.current = false;
    }
    setParamsHistoricos(registro.registro_parametros || []);
    setEditorPlantas(mostrarEditor);
    for (const foto of fotosNuevasRef.current) liberarVista(foto);
    subidasRef.current = new Map();
    setFotosNuevas([]);
    setFotosQuitar(new Set());
    setFotosExistentes(
      [...(registro.registro_fotos || [])].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
    );
  }

  async function cargarEdicion(registro) {
    if (!registro?.id || cargandoEdicion || !cargarRegistro) return;
    setCargandoEdicion(true);
    setErrorLocal("");
    try {
      const respuesta = await cargarRegistro(registro.id);
      if (respuesta.error || !respuesta.registro) {
        setErrorLocal(respuesta.error || "No se pudo cargar el registro completo.");
        return;
      }
      aplicarRegistroEnFormulario(respuesta.registro);
    } catch {
      setErrorLocal("No se pudo cargar el registro completo.");
    } finally {
      setCargandoEdicion(false);
    }
  }

  async function confirmarEliminarRegistro() {
    if (!registroPorEliminar?.id || !eliminarRegistro || eliminandoRegistro) return;
    setEliminandoRegistro(true);
    setErrorEliminar("");
    const datos = new FormData();
    datos.set("registro_id", registroPorEliminar.id);
    datos.set("espacio_id", registroPorEliminar.espacio_id || "");
    datos.set("unidad_id", registroPorEliminar.unidad_cultivo_id || "");
    try {
      const resultado = await eliminarRegistro(null, datos);
      if (!resultado?.ok) {
        setErrorEliminar(resultado?.error || "No se pudo eliminar el registro.");
        return;
      }
      const id = registroPorEliminar.id;
      setEliminadosLocales((actual) => new Set(actual).add(id));
      setExitosLocales((lista) => lista.filter((item) => item.id !== id));
      setDetallesHoy((actual) => {
        if (!actual[id]) return actual;
        const siguiente = { ...actual };
        delete siguiente[id];
        return siguiente;
      });
      if (hoyExpandidoId === id) setHoyExpandidoId("");
      if (editandoId === id) limpiarFormulario(true);
      setRegistroPorEliminar(null);
    } catch {
      setErrorEliminar("No se pudo eliminar. Revisá tu conexión y volvé a intentar.");
    } finally {
      setEliminandoRegistro(false);
    }
  }

  useEffect(() => {
    if (!registroInicialId || edicionSolicitada.current === registroInicialId) return;
    edicionSolicitada.current = registroInicialId;
    cargarEdicion({ id: registroInicialId });
    // El id de la URL dispara una sola carga. cargarEdicion cambia en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registroInicialId]);

  function fechaEventoFormulario() {
    const base = editandoId && baseEdicion.current?.id === editandoId ? baseEdicion.current : null;
    if (base) {
      return fechaEventoAlEditar({
        fechaSeleccionada: fecha,
        fechaOriginalIso: base.fecha_evento,
      });
    }
    return fechaEventoDesdeDia(fecha);
  }

  function recogerAcciones({ incluirHistoricas }) {
    const catalogoAcciones = [
      ...accionesOrdenadas.prioritarias,
      ...accionesOrdenadas.secundarias,
    ];
    let acciones = catalogoAcciones
      .filter((item) => accionesElegidas.has(claveAccion(item)))
      .map((item) =>
        item.origen === "nativa"
          ? {
              origen: "nativa",
              clave_nativa: item.clave,
              nombre: item.etiqueta,
            }
          : {
              origen: "personalizada",
              opcion_id: item.opcion_id,
              nombre: item.etiqueta,
            }
      );

    if (incluirHistoricas && editandoId && accionesHistoricas.length > 0) {
      const claves = new Set(
        acciones.map((item) =>
          item.origen === "nativa"
            ? `nativa:${item.clave_nativa}`
            : `personalizada:${item.opcion_id}`
        )
      );
      for (const fila of accionesHistoricas) {
        const clave =
          fila.origen === "nativa" && fila.clave_nativa
            ? `nativa:${fila.clave_nativa}`
            : fila.opcion_id
              ? `personalizada:${fila.opcion_id}`
              : "";
        if (!clave || !accionesElegidas.has(clave) || claves.has(clave)) continue;
        acciones.push({
          origen: fila.origen,
          clave_nativa: fila.clave_nativa || null,
          opcion_id: fila.opcion_id || null,
          nombre: fila.nombre || "Acción",
        });
        claves.add(clave);
      }
    }
    return acciones;
  }

  function fotosEnFormulario() {
    const existentesRestantes = fotosExistentes.filter((foto) => !fotosQuitar.has(foto.id)).length;
    const hayFotos = permitirFotos && (fotosNuevas.length > 0 || existentesRestantes > 0);
    return { existentesRestantes, hayFotos };
  }

  function armarDatosRegistro(aplicaA, parametros, extras = {}) {
    const alcanceResuelto =
      aplicaA === "ambiente"
        ? resolverAlcanceRegistro({ aplicaA, plantasSeleccionadas: [], plantasUnidad: plantas })
        : resolverAlcanceRegistro({
            aplicaA,
            plantasSeleccionadas,
            plantasUnidad: plantas,
          });

    if (!alcanceResuelto) {
      return { error: "Seleccioná al menos una planta." };
    }

    if (fecha > fechaHoy()) {
      return { error: "La fecha del registro no puede ser futura." };
    }

    const fechaEvento = fechaEventoFormulario();
    if (!fechaEvento) {
      return { error: "La fecha del evento no es válida." };
    }

    const datos = {
      alcance: alcanceResuelto.alcance,
      aplica_a: aplicaA,
      espacio_id: unidad.espacio_id,
      unidad_cultivo_id: unidad.id,
      genetica_clave: alcanceResuelto.genetica_clave,
      genetica_etiqueta: alcanceResuelto.genetica_etiqueta,
      fecha_evento: fechaEvento,
      plantas:
        aplicaA === "ambiente" ? [] : prepararPlantasRegistro(plantasSeleccionadas, unidad),
      acciones: extras.acciones || [],
      parametros,
      observacion: extras.observacion ?? null,
      fotos_quitar: extras.fotos_quitar || [],
      fotos_restantes: extras.fotos_restantes ?? 0,
      ...extras.datosExtra,
    };

    if (editandoId) datos.id = editandoId;
    const base = editandoId && baseEdicion.current?.id === editandoId ? baseEdicion.current : null;
    return {
      error: "",
      datos: aplicarConservacionEdicion(datos, {
        base,
        idsSeleccionados,
        idsPlantasUnidad: plantas.map((planta) => planta.id),
      }),
    };
  }

  function armarPayload() {
    if (!unidad) {
      return { error: "Seleccioná una unidad." };
    }
    if (fotosNuevas.some((foto) => foto.estado === "procesando")) {
      return { error: "Esperá a que termine de prepararse la foto." };
    }

    const { existentesRestantes, hayFotos } = fotosEnFormulario();
    const observacionLimpia = observacion.trim();

    if (editandoId) {
      const aplicaA = aplicaEdicion === "ambiente" ? "ambiente" : "plantas";
      const catalogo =
        aplicaA === "ambiente"
          ? [...catalogoAmbiente.prioritarias, ...catalogoAmbiente.secundarias]
          : [...catalogoPlantas.prioritarias, ...catalogoPlantas.secundarias];
      const parametrosOk = parametrosDesdeValores(valoresParametros, catalogo);
      if (parametrosOk.error) return { error: parametrosOk.error };

      const acciones =
        aplicaA === "plantas" ? recogerAcciones({ incluirHistoricas: true }) : [];
      const observacionFinal = observacionLimpia || null;

      if (
        acciones.length === 0 &&
        parametrosOk.parametros.length === 0 &&
        !observacionFinal &&
        !(permitirFotos && hayFotos)
      ) {
        return {
          error: "El registro necesita una acción, un parámetro, una observación o una foto.",
        };
      }

      if (aplicaA === "plantas" && plantasSeleccionadas.length < 1) {
        return { error: "Seleccioná al menos una planta." };
      }

      const armado = datosConMezcla(
        armarDatosRegistro(aplicaA, parametrosOk.parametros, {
          acciones,
          observacion: observacionFinal,
          fotos_quitar: [...fotosQuitar],
          fotos_restantes: existentesRestantes,
        }),
        acciones
      );
      if (armado.error) return armado;
      return { error: "", payloads: [{ tipo: aplicaA, datos: armado.datos }] };
    }

    const acciones = recogerAcciones({ incluirHistoricas: false });
    const plan = planificarCreacionRegistros({
      valoresParametros,
      catalogoAmbiente,
      catalogoPlantas,
      cantidadAcciones: acciones.length,
      observacion,
      hayFotos: permitirFotos && hayFotos,
      plantasSeleccionadas: plantasSeleccionadas.length,
      yaGuardadoAmbiente: creadoParcialRef.current.ambiente,
      yaGuardadoPlantas: creadoParcialRef.current.plantas,
    });
    if (plan.error) return { error: plan.error };

    const payloads = [];
    for (const tipo of plan.tipos) {
      if (tipo === "ambiente") {
        const armado = armarDatosRegistro("ambiente", plan.parametrosAmbiente, {
          acciones: [],
          observacion: null,
          fotos_quitar: [],
          fotos_restantes: 0,
        });
        if (armado.error) return armado;
        payloads.push({ tipo: "ambiente", datos: armado.datos });
        continue;
      }

      const armado = datosConMezcla(
        armarDatosRegistro("plantas", plan.parametrosPlantas, {
          acciones,
          observacion: plan.observacionLimpia,
          fotos_quitar: [],
          fotos_restantes: existentesRestantes,
        }),
        acciones
      );
      if (armado.error) return armado;
      payloads.push({ tipo: "plantas", datos: armado.datos });
    }

    return { error: "", payloads };
  }

  // Sube a Storage las fotos que todavía no se subieron. Un reintento del mismo registro
  // reutiliza el id. Un choque con otro registro descarta ese id local y sube archivos nuevos.
  async function subirFotosPendientes() {
    const resultado = [];
    for (const item of fotosNuevasRef.current) {
      let subida = subidasRef.current.get(item.clave);
      if (!subida) {
        subida = await subirFoto(usuarioId, item.procesada);
        if (subida.error) return { error: subida.error };
        subidasRef.current.set(item.clave, subida);
      }
      resultado.push(subida.foto);
    }
    return { fotos: resultado };
  }

  async function enviar(formData) {
    if (enviandoRef.current) return;
    setErrorLocal("");
    const armado = armarPayload();
    if (armado.error) {
      setErrorLocal(armado.error);
      return;
    }

    const payloads = armado.payloads || [];
    if (!payloads.length) {
      setErrorLocal("No hay datos para guardar.");
      return;
    }

    enviandoRef.current = true;
    manejoExitoLocalRef.current = payloads.length > 1 || !editandoId;
    instantaneaExitoRef.current = {
      mezcla: { ...mezcla, componentes: [...(mezcla.componentes || [])] },
      fotos: cantidadFotosConfirmacion(),
    };
    enviadosExitoRef.current = [];

    try {
      const editando = Boolean(editandoId);
      let fotosSubidas = null;
      const necesitaFotos =
        permitirFotos &&
        fotosNuevasRef.current.length > 0 &&
        payloads.some((item) => payloadRecibeFotosNuevas(item, editando));
      if (necesitaFotos) {
        setSubiendo(true);
        const subidas = await subirFotosPendientes();
        setSubiendo(false);
        if (subidas.error) {
          setErrorLocal(subidas.error);
          return;
        }
        fotosSubidas = subidas.fotos;
      }

      const corrida = await ejecutarEnvioRegistros({
        payloads,
        fotosSubidas,
        editando,
        manejoLocal: manejoExitoLocalRef.current,
        creadoParcial: creadoParcialRef.current,
        guardar: async (datos) => {
          ultimoPayload.current = datos;
          formData.set("registro", JSON.stringify(datos));
          return manejoExitoLocalRef.current
            ? await guardarSeguro(null, formData)
            : await accion(formData);
        },
      });

      if (!corrida.delegado) {
        for (const item of corrida.enviados) {
          if (item.resultado && !item.resultado.error) {
            aplicarExitoGuardado(item.datos, item.resultado.registro);
            enviadosExitoRef.current.push({ datos: item.datos });
          }
        }
      }
      if (corrida.descartarFotosLocales) subidasRef.current = new Map();
      creadoParcialRef.current = corrida.limpiar
        ? { ambiente: false, plantas: false }
        : corrida.marcas;
      if (corrida.error) {
        setErrorLocal(corrida.error);
        return;
      }
      if (corrida.delegado) return;
      if (corrida.limpiar) {
        mostrarConfirmacionGuardado({
          enviados: enviadosExitoRef.current,
          editado: Boolean(editandoId),
        });
        limpiarFormulario(true);
      }
    } finally {
      setSubiendo(false);
      enviandoRef.current = false;
      manejoExitoLocalRef.current = false;
    }
  }

  const listaHoy = (
    registrosHoyControlados
      ? registrosHoy
      : [
          ...exitosLocales,
          ...registrosHoy.filter((item) => !exitosLocales.some((local) => local.id === item.id)),
        ]
  ).filter((item) => !eliminadosLocales.has(item.id));
  const numeroRegistroHoy = new Map(
    [...listaHoy]
      .sort((a, b) => {
        const diferencia = new Date(a.fecha_evento).getTime() - new Date(b.fecha_evento).getTime();
        if (diferencia) return diferencia;
        return String(a.fecha_creacion || a.id).localeCompare(String(b.fecha_creacion || b.id));
      })
      .map((item, indice) => [item.id, indice + 1])
  );

  const opcionesUnidad = unidades
    .filter((item) => unidadTieneCultivoActivo(item.plantas) || item.id === unidadId)
    .map((item) => ({
      valor: item.id,
      nombre: item.nombre,
      espacio: item.espacio_nombre || "",
      etiqueta: item.espacio_nombre ? `${item.nombre} en ${item.espacio_nombre}` : item.nombre,
      cantidadPlantas: Array.isArray(item.plantas) ? item.plantas.length : 0,
    }));

  async function alternarDetalleHoy(item) {
    const id = item?.id;
    if (!id) return;
    if (hoyExpandidoId === id) {
      setHoyExpandidoId("");
      setErrorDetalleHoy("");
      return;
    }
    setHoyExpandidoId(id);
    setErrorDetalleHoy("");
    if (detallesHoy[id] || !cargarRegistro) return;
    setCargandoDetalleHoy(id);
    try {
      const respuesta = await cargarRegistro(id);
      if (respuesta?.error || !respuesta?.registro) {
        setErrorDetalleHoy(respuesta?.error || "No se pudo cargar el detalle.");
        return;
      }
      setDetallesHoy((actual) => ({ ...actual, [id]: respuesta.registro }));
    } catch {
      setErrorDetalleHoy("No se pudo cargar el detalle.");
    } finally {
      setCargandoDetalleHoy((actual) => (actual === id ? "" : actual));
    }
  }

  const bloqueado = pendiente || cargandoEdicion || subiendo || eliminandoRegistro;
  const bloqueoAmbiente = bloqueado || bloqueadoPorEdicion(editandoId, aplicaEdicion, "ambiente");
  const bloqueoPlantas = bloqueado || bloqueadoPorEdicion(editandoId, aplicaEdicion, "plantas");
  const cantidadParametros = useMemo(() => {
    const catalogo = [
      ...catalogoAmbiente.prioritarias,
      ...catalogoAmbiente.secundarias,
      ...catalogoPlantas.prioritarias,
      ...catalogoPlantas.secundarias,
    ];
    return catalogo.filter((item) => {
      const valor = valoresParametros[claveParametroRegistro(item)];
      return String(valor ?? "").trim() !== "";
    }).length;
  }, [catalogoAmbiente, catalogoPlantas, valoresParametros]);

  const accionesPill = useMemo(() => {
    const catalogo = [
      ...accionesOrdenadas.prioritarias,
      ...accionesOrdenadas.secundarias,
    ];
    return catalogo
      .filter((item) => accionesElegidas.has(claveAccion(item)))
      .map((item) => item.etiqueta);
  }, [accionesOrdenadas, accionesElegidas]);

  const vistaExito = Boolean(confirmacion) || saliendoInicio;

  return (
    <div className={`registro-crear${vistaExito ? " registro-crear--exito" : ""}`}>
      <AnimatePresence mode="wait" onExitComplete={alTerminarSalida}>
        {saliendoInicio ? null : confirmacion ? (
          <PantallaRegistroGuardado
            key="exito"
            resumen={confirmacion}
            onVolverInicio={volverAlInicio}
            onOtroRegistro={hacerOtroRegistro}
          />
        ) : (
          <motion.div
            key="formulario"
            className="registro-crear__vista"
            initial={reducido || !huboConfirmacionRef.current ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducido ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={reducido ? { duration: 0 } : { duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
      {unidad ? (
        <div className="registro-crear__pill" role="status">
          <span className="registro-crear__pill-icono" aria-hidden="true">
            <IconoNavegacion clave="registro" />
          </span>
          <p className="registro-crear__pill-texto">
            Registro en: <strong>{unidad.nombre}</strong>
            {" · "}plantas: {plantasSeleccionadas.length}
            {cantidadParametros > 0 ? ` · parámetros: ${cantidadParametros}` : null}
            {accionesPill.length > 0 ? ` · ${accionesPill.join(" · ")}` : null}
          </p>
        </div>
      ) : null}

      <form className="formulario registro-crear__formulario" action={enviar}>
        {estado?.error ? <p className="formulario__error">{estado.error}</p> : null}
        {errorLocal ? <p className="formulario__error">{errorLocal}</p> : null}
        {editandoId ? (
          <p className="registro-crear__editando">
            Editando un registro existente.{" "}
            <button
              type="button"
              className="registro-crear__enlace"
              onClick={() => limpiarFormulario(true)}
              disabled={bloqueado}
            >
              Cancelar edición
            </button>
          </p>
        ) : null}

        <section className="registro-crear__seccion">
          <div className="registro-crear__cultivo-fecha" ref={anclaCultivo}>
            <div className="registro-crear__cultivo">
              <h2 className="registro-crear__etiqueta" id="registro-unidad-titulo">
                ¿Qué cultivo vas a registrar?
              </h2>
              <Selector
                valor={unidadId || null}
                onChange={elegirUnidad}
                opciones={opcionesUnidad}
                placeholder="Elegí un cultivo"
                id="registro-unidad"
                ancla={anclaCultivo}
                alinear="start"
                renderValor={(opcion) =>
                  opcion ? <TextoUnidadRegistro nombre={opcion.nombre} espacio={opcion.espacio} /> : null
                }
                renderOpcion={(opcion) => (
                  <>
                    <TextoUnidadRegistro nombre={opcion.nombre} espacio={opcion.espacio} />
                    <PillPlantas cantidad={opcion.cantidadPlantas} mostrarCero />
                  </>
                )}
              />
            </div>
            <div className="registro-crear__cuando">
              <h2 className="registro-crear__etiqueta" id="registro-fecha-titulo">
                Fecha
              </h2>
              <SelectorFecha
                valor={fecha}
                onChange={setFecha}
                id="registro-fecha"
                deshabilitado={bloqueado}
                sinIcono
                fechaMaxima={fechaHoy()}
              />
            </div>
          </div>
        </section>

        <section className="registro-crear__seccion">
            <div className="registro-crear__seccion-texto">
              <h2 className="registro-crear__etiqueta">¿Sobre qué plantas?</h2>
              <p className="registro-crear__ayuda">
                Podés elegir todo tu cultivo o algunas plantas en particular.
              </p>
            </div>
            <div className={`registro-crear__eleccion${editorPlantas ? " registro-crear__eleccion--abierta" : ""}`}>
            <div className="registro-crear__resumen-wrap">
              <AnimatePresence>
                {!unidadId ? (
                  <motion.div
                    key="bloqueo-cultivo"
                    className="registro-crear__overlay"
                    initial={reducido ? { opacity: 1 } : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={reducido ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <p className="registro-crear__overlay-texto">Primero seleccioná un cultivo</p>
                  </motion.div>
                ) : null}
              </AnimatePresence>
              <div
                className={`registro-crear__resumen${!unidadId ? " registro-crear__resumen--bloqueado" : ""}`}
                role="group"
                aria-label="Sobre qué plantas"
                inert={!unidadId || undefined}
                aria-hidden={!unidadId}
              >
                <button
                  type="button"
                  className={`registro-crear__chip registro-crear__chip--alcance${todasLasPlantas ? " registro-crear__chip--activo" : ""}`}
                  onClick={elegirTodasLasPlantas}
                  disabled={bloqueoPlantas || !unidadId}
                  aria-pressed={todasLasPlantas}
                >
                  <CirclePile strokeWidth={1.75} aria-hidden="true" />
                  <span>Todas las plantas</span>
                </button>
                <button
                  type="button"
                  className={`registro-crear__chip registro-crear__chip--alcance${!todasLasPlantas ? " registro-crear__chip--activo" : ""}`}
                  onClick={abrirEleccionPlantas}
                  disabled={bloqueoPlantas || !unidadId}
                  aria-pressed={!todasLasPlantas}
                >
                  <PlantPot strokeWidth={1.75} aria-hidden="true" />
                  <span>Elegir las plantas</span>
                </button>
              </div>
            </div>

            <Aparecer visible={editorPlantas}>
              <EditorPlantasRegistro
                modo={modoSeleccion}
                grupos={gruposGenetica}
                plantas={plantas}
                idsSeleccionados={idsSeleccionados}
                disabled={bloqueoPlantas}
                onModo={aplicarModoSeleccion}
                onElegirGenetica={elegirGenetica}
                onAlternarPlanta={alternarPlanta}
              />
            </Aparecer>
            </div>
          </section>

        {mostrarSeccionAmbiente ? (
          <SeccionParametrosRegistro
            titulo="Parámetros ambiente"
            prioritarias={catalogoAmbiente.prioritarias}
            secundarias={catalogoAmbiente.secundarias}
            valores={valoresParametros}
            onChange={cambiarValorParametro}
            pendiente={bloqueoAmbiente}
            deshabilitado={bloqueoAmbiente}
            accionCabecera={
              EditorSeguimiento ? (
                <button
                  type="button"
                  className="registro-crear__editar"
                  aria-label={configurar ? "Cerrar" : "Editar"}
                  onClick={() => setConfigurar((valor) => !valor)}
                  disabled={bloqueoAmbiente}
                >
                  <IconoLapiz />
                </button>
              ) : null
            }
          />
        ) : null}

        {mostrarSeccionPlantas ? (
          <SeccionParametrosRegistro
            titulo="Parámetros plantas"
            prioritarias={catalogoPlantas.prioritarias}
            secundarias={catalogoPlantas.secundarias}
            valores={valoresParametros}
            onChange={cambiarValorParametro}
            pendiente={bloqueoPlantas}
            deshabilitado={bloqueoPlantas}
            accionCabecera={
              EditorSeguimiento ? (
                <button
                  type="button"
                  className="registro-crear__editar"
                  aria-label={configurar ? "Cerrar" : "Editar"}
                  onClick={() => setConfigurar((valor) => !valor)}
                  disabled={bloqueoPlantas}
                >
                  <IconoLapiz />
                </button>
              ) : null
            }
          />
        ) : null}

          <section className="registro-crear__seccion">
            <div className="registro-crear__seccion-cabecera">
              <h2 className="registro-crear__etiqueta">Acciones</h2>
              {EditorSeguimiento ? (
                <button
                  type="button"
                  className="registro-crear__editar"
                  aria-label={configurar ? "Cerrar" : "Editar"}
                  onClick={() => setConfigurar((valor) => !valor)}
                  disabled={bloqueado}
                >
                  <IconoLapiz />
                </button>
              ) : null}
            </div>
            {accionesVisibles.length === 0 ? (
              <p className="registro-crear__ayuda">
                Todavía no elegiste acciones prioritarias. Tocá Editar para configurarlas.
              </p>
            ) : (
              <div className="registro-crear__acciones-grid">
                {accionesVisibles.map((item) => {
                  const clave = claveAccion(item);
                  return (
                    <BotonAccion
                      key={clave}
                      item={item}
                      activa={accionesElegidas.has(clave)}
                      disabled={bloqueoPlantas}
                      onClick={() => alternarAccion(item)}
                    />
                  );
                })}
              </div>
            )}
          </section>

        <SeccionMezclaRegistro
          visible={
            Boolean(catalogoMezclas) &&
            aplicaEdicion !== "ambiente" &&
            (accionesElegidas.has("nativa:riego") || accionesElegidas.has("nativa:fertilizacion"))
          }
          deshabilitado={bloqueoPlantas}
          disponible={Boolean(catalogoMezclas?.disponible)}
          productos={catalogoMezclas?.productos || SIN_CATALOGO}
          recetas={catalogoMezclas?.recetas || SIN_CATALOGO}
          mezcla={mezcla}
          onChange={setMezcla}
        />

        {permitirFotos ? (
          <section className="registro-crear__seccion" id="registro-fotos" aria-labelledby="registro-fotos-titulo">
            <h2 className="registro-crear__etiqueta" id="registro-fotos-titulo">
              Fotos
            </h2>
            {fotosExistentes.length > 0 ? (
              <ul className="fotos-selector__grilla" aria-label="Fotos guardadas">
                {fotosExistentes.map((foto, indice) => {
                  const quitada = fotosQuitar.has(foto.id);
                  return (
                    <li key={foto.id} className="fotos-selector__item">
                      <button
                        type="button"
                        className="fotos-selector__abrir"
                        onClick={() => setVisorIndice(indice)}
                        aria-label="Ver foto"
                        style={quitada ? { opacity: 0.35 } : undefined}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={foto.url_miniatura} alt="" loading="lazy" decoding="async" />
                      </button>
                      {quitada ? (
                        <button
                          type="button"
                          className="fotos-selector__nueva"
                          onClick={() => deshacerQuitarExistente(foto.id)}
                          disabled={bloqueado}
                        >
                          Deshacer
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="fotos-selector__quitar"
                          onClick={() => setFotoPorQuitar(foto)}
                          disabled={bloqueado}
                          aria-label="Quitar foto guardada"
                        >
                          <X strokeWidth={2} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <SelectorFotos
              items={fotosNuevas}
              maximo={Math.max(
                0,
                MAX_FOTOS_POR_REGISTRO - (fotosExistentes.length - fotosQuitar.size)
              )}
              disabled={bloqueado}
              onSeleccionar={seleccionarFotos}
              onQuitar={quitarFotoNueva}
            />
          </section>
        ) : null}

        <section className="registro-crear__seccion">
          <h2 className="registro-crear__etiqueta">Notas y observaciones</h2>
          <label className="formulario__campo registro-crear__observacion">
            <span className="registro-crear__sr">Observación</span>
            <textarea
              id="registro-observacion"
              value={observacion}
              onChange={(evento) => setObservacion(evento.target.value)}
              rows={4}
              maxLength={4000}
              placeholder="Anotá lo que necesites para que Flora entienda mejor tu cultivo."
              disabled={bloqueado}
            />
          </label>
        </section>

        {!editandoId ? (
          <SeccionTareaProgramada
            agendarTarea={agendarTarea}
            unidadId={unidad?.id || ""}
            aplicaA="plantas"
            plantasSeleccionadas={plantasSeleccionadas}
            plantasUnidad={plantas}
            modoSeleccion={modoSeleccion}
            deshabilitado={bloqueado}
          />
        ) : null}

        {listaHoy.length > 0 ? (
          <section className="registro-crear__hoy">
            <h2 className="registro-crear__etiqueta">Registros de hoy</h2>
            <ul className="registro-crear__lista">
              {listaHoy.map((item) => {
                const hora = etiquetaHora(item.fecha_evento);
                const numero = numeroRegistroHoy.get(item.id);
                const expandido = hoyExpandidoId === item.id;
                const registroDetalle = detallesHoy[item.id] || item;
                const detalle = detalleRegistroHoy(registroDetalle);
                const detalleId = `registro-hoy-detalle-${item.id}`;
                return (
                  <li
                    key={item.id}
                    className={expandido ? "registro-crear__lista-item--abierto" : undefined}
                  >
                    <div className="registro-crear__lista-fila">
                      <button
                        type="button"
                        className="registro-crear__lista-abrir"
                        aria-expanded={expandido}
                        aria-controls={detalleId}
                        onClick={() => alternarDetalleHoy(item)}
                      >
                        <span className="registro-crear__lista-lado">
                          <span className="registro-crear__lista-hora">{hora || "—"}</span>
                          <span className="registro-crear__lista-texto">Registro #{numero}</span>
                        </span>
                      </button>
                      {cargarRegistro || eliminarRegistro ? (
                        <span className="registro-crear__lista-acciones">
                          {cargarRegistro ? (
                            <Boton
                              type="button"
                              className="boton boton--secundario boton--icono"
                              aria-label={`Editar registro #${numero}`}
                              onClick={() => cargarEdicion(item)}
                              disabled={bloqueado}
                            >
                              <IconoLapiz />
                            </Boton>
                          ) : null}
                          {eliminarRegistro ? (
                            <Boton
                              type="button"
                              className="boton boton--destructivo boton--icono"
                              aria-label={`Eliminar registro #${numero}`}
                              onClick={() => {
                                setErrorEliminar("");
                                setRegistroPorEliminar(item);
                              }}
                              disabled={bloqueado}
                            >
                              <IconoBasura />
                            </Boton>
                          ) : null}
                        </span>
                      ) : null}
                    </div>
                    <AnimatePresence initial={false}>
                      {expandido ? (
                        <motion.div
                          id={detalleId}
                          key={detalleId}
                          className="registro-crear__lista-cuerpo"
                          initial={reducido ? { height: "auto", opacity: 1 } : { height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={reducido ? { height: "auto", opacity: 1 } : { height: 0, opacity: 0 }}
                          transition={
                            reducido ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
                          }
                        >
                          <DetalleHoy
                            detalle={detalle}
                            cargando={cargandoDetalleHoy === item.id}
                            error={expandido ? errorDetalleHoy : ""}
                            onAbrirFoto={(indice) =>
                              setVisorHoy({ fotos: detalle.fotos, indice })
                            }
                          />
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <div className="registro-crear__cta">
          {onReportarProblema ? (
            <button
              type="button"
              className="registro-crear__problema"
              onClick={() =>
                onReportarProblema({
                  unidadId,
                  plantaIds: todasLasPlantas ? [] : [...idsSeleccionados],
                })
              }
              disabled={bloqueado || !unidad}
            >
              <IconoPreferencia clave="problema" />
              <span>Problema</span>
            </button>
          ) : null}
          <Boton
            type="submit"
            className="boton boton--cta boton--ancho"
            disabled={bloqueado || !unidad}
          >
            <Save size={22} strokeWidth={2.25} aria-hidden="true" />
            <span>
              {subiendo
                ? "Subiendo fotos..."
                : pendiente
                ? "Guardando..."
                : cargandoEdicion
                  ? "Cargando..."
                  : editandoId
                    ? "Guardar cambios"
                    : "Guardar registro"}
            </span>
          </Boton>
        </div>
      </form>

      {EditorSeguimiento ? (
        <Aparecer visible={configurar}>
          <div
            className="registro-crear__seguimiento"
            ref={seguimientoRef}
            id="registro-configurar-seguimiento"
          >
            <EditorSeguimiento
              modo="edicion"
              encabezado="Elegí lo que querés registrar"
              tipoInicial={tipoSeguimiento}
              acciones={accionesPrioritarias}
              parametros={parametrosPrioritarios}
              opcionesIniciales={opciones}
              textoGuardar="Guardar preferencias"
              onActualizado={onSeguimientoActualizado}
            />
          </div>
        </Aparecer>
      ) : null}
          </motion.div>
        )}
      </AnimatePresence>

      <VisorFotos
        fotos={fotosExistentes}
        obtenerUrl={obtenerUrlFoto}
        indice={visorIndice}
        onCambiar={setVisorIndice}
        onCerrar={() => setVisorIndice(null)}
      />

      <VisorFotos
        fotos={visorHoy.fotos}
        obtenerUrl={obtenerUrlFoto}
        indice={visorHoy.indice}
        onCambiar={(indice) => setVisorHoy((actual) => ({ ...actual, indice }))}
        onCerrar={() => setVisorHoy({ fotos: [], indice: null })}
      />

      <ModalConfirmacion
        abierto={Boolean(fotoPorQuitar)}
        onCerrar={() => setFotoPorQuitar(null)}
        titulo="¿Quitar esta foto?"
        descripcion="La foto se elimina del registro cuando guardes los cambios. Podés deshacerlo antes de guardar."
        textoConfirmar="Quitar foto"
        textoCancelar="Cancelar"
        varianteConfirmar="destructivo"
        onConfirmar={confirmarQuitarExistente}
      />

      <ModalConfirmacion
        abierto={Boolean(registroPorEliminar)}
        onCerrar={() => {
          if (eliminandoRegistro) return;
          setRegistroPorEliminar(null);
          setErrorEliminar("");
        }}
        titulo="¿Eliminar este registro?"
        descripcion="Se elimina este registro con sus acciones, parámetros y plantas asociadas."
        textoConfirmar="Eliminar"
        textoCancelar="Cancelar"
        pendiente={eliminandoRegistro}
        error={errorEliminar}
        onConfirmar={confirmarEliminarRegistro}
        icono={<IconoBasura />}
        varianteIcono="eliminar"
        varianteConfirmar="destructivo"
      />
    </div>
  );
}
