"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Home,
  ImagePlus,
  LayoutGrid,
  Maximize2,
  Menu,
  Search,
  Trash2,
} from "lucide-react";
import {
  cambiarEstadoCampana,
  guardarCampana,
  guardarPiezasCampana,
} from "@/app/admin/partners/acciones";
import { SelectorFecha } from "@/componentes/selector-fecha";
import {
  PASOS_CAMPANA,
  SEGMENTOS_ASISTENTE,
  UBICACIONES_ASISTENTE,
  destinoComercioCampana,
  enlaceCampanaDesdeAnuncios,
  formatoFichaCampana,
  hoyArgentina,
  motivosActivacionCampana,
  nombreSugeridoCampana,
  textoContadorAnuncios,
  ubicacionFichaCampana,
} from "@/lib/publicidad/asistente-campana";
import {
  clasificarImagenPublicidad,
  normalizarFormato,
  piezaDesdeUrl,
  posicionLibre,
  revisarPiezasLocales,
  textoMedidaPieza,
} from "@/lib/publicidad/reglas";

const CLAVE_ALTA = "enflora-alta-campana";

function suscribirMontaje() {
  return () => {};
}

function leerAlta() {
  try {
    return sessionStorage.getItem(CLAVE_ALTA) || "";
  } catch {
    return "";
  }
}

function guardarAlta(id) {
  try {
    sessionStorage.setItem(CLAVE_ALTA, id);
  } catch {
    return;
  }
}

function olvidarAlta(id) {
  try {
    if (!id || sessionStorage.getItem(CLAVE_ALTA) === id) sessionStorage.removeItem(CLAVE_ALTA);
  } catch {
    return;
  }
}

function clavePiezas(id) {
  return id ? `enflora-piezas-${id}` : "";
}

function leerPiezasSesion(id) {
  try {
    const crudo = sessionStorage.getItem(clavePiezas(id));
    if (!crudo) return null;
    const data = JSON.parse(crudo);
    if (!data || !Array.isArray(data.piezas) || !data.piezas.length) return null;
    return data;
  } catch {
    return null;
  }
}

function guardarPiezasSesion(id, piezas, subidas) {
  try {
    const clave = clavePiezas(id);
    if (!clave) return;
    sessionStorage.setItem(clave, JSON.stringify({ piezas, subidas }));
  } catch {
    return;
  }
}

function desdeFicha(pieza) {
  return {
    id: pieza.id || "",
    posicion: pieza.posicion,
    imagen_url: pieza.imagen_url || "",
    vista: pieza.vista || "",
    texto_alt: pieza.texto_alt || "",
    ubicacion: pieza.ubicacion,
    formato: normalizarFormato(pieza.ubicacion, pieza.formato),
    enlace: pieza.enlace || "",
    activa: pieza.activa !== false,
  };
}

function etiquetaEstadoComercio(comercio) {
  if (comercio.estado_revision === "rechazado") return "Rechazado";
  if (comercio.estado_revision !== "aprobado") return "Pendiente";
  if (!comercio.activo) return "Inactivo";
  return "Aprobado";
}

function IconoUbicacion({ ubicacion }) {
  switch (ubicacion) {
    case "inicio":
      return <Home aria-hidden="true" />;
    case "listado_cultivos":
      return <LayoutGrid aria-hidden="true" />;
    case "menu_mas":
      return <Menu aria-hidden="true" />;
    case "intersticial":
      return <Maximize2 aria-hidden="true" />;
    default: {
      const nunca = ubicacion;
      return nunca ? <LayoutGrid aria-hidden="true" /> : null;
    }
  }
}

function MiniaturaCelular({ ubicacion }) {
  return (
    <span className={`campana-telefono campana-telefono--${ubicacion}`} aria-hidden="true">
      <span className="campana-telefono__marco">
        <span className="campana-telefono__isla" />
        <span className="campana-telefono__pantalla">
          <span className="campana-telefono__hueco campana-telefono__hueco--aviso" />
          <span className="campana-telefono__linea" />
          <span className="campana-telefono__linea campana-telefono__linea--corta" />
        </span>
      </span>
    </span>
  );
}

function VistaCelular({ ubicacion, src, alt, titulo, descripcion, cta }) {
  return (
    <div className={`campana-mockup campana-mockup--${ubicacion}`}>
      <div className="campana-mockup__telefono">
        <div className="campana-mockup__isla" />
        <div className="campana-mockup__pantalla">
          <p className="campana-mockup__marca">ENFLORA</p>
          {ubicacion === "intersticial" ? (
            <div className="campana-mockup__completa">
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt={alt || ""} />
              ) : (
                <span>Pantalla completa</span>
              )}
            </div>
          ) : (
            <>
              {ubicacion === "inicio" ? <p className="campana-mockup__titulo">Inicio</p> : null}
              {ubicacion === "listado_cultivos" ? <p className="campana-mockup__titulo">Cultivos</p> : null}
              {ubicacion === "menu_mas" ? <p className="campana-mockup__titulo">Más</p> : null}
              <div className="campana-mockup__banner">
                {src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt={alt || ""} />
                ) : (
                  <span>Banner</span>
                )}
              </div>
              {titulo ? <p className="campana-mockup__texto">{titulo}</p> : null}
              {descripcion ? <p className="campana-mockup__texto">{descripcion}</p> : null}
              {cta ? <p className="campana-mockup__cta">{cta}</p> : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function AsistenteCampana({
  campana = null,
  comercios = [],
  comercioInicial = "",
  pasoInicial = 1,
  piezasIniciales = [],
  versionInicial = 0,
  lecturaPiezasOk = true,
  mensajeLectura = "",
  origenPiezas = "",
}) {
  const router = useRouter();
  const valor = campana || {};
  const comercioPrevio = valor.comercio_id || comercioInicial || "";
  const comercioElegido = comercios.find((item) => item.id === comercioPrevio) || null;
  const sugeridoInicial = comercioElegido ? nombreSugeridoCampana(comercioElegido.nombre) : "";
  const [paso, setPaso] = useState(pasoInicial);
  const [idCampana, setIdCampana] = useState(valor.id || "");
  const [tipo, setTipo] = useState(valor.tipo || "comercial");
  const [comercio, setComercio] = useState(comercioPrevio);
  const [busqueda, setBusqueda] = useState("");
  const [nombre, setNombre] = useState(valor.nombre || sugeridoInicial);
  const [sugerido, setSugerido] = useState(sugeridoInicial);
  const [inicio, setInicio] = useState(String(valor.inicio || hoyArgentina()).slice(0, 10));
  const [fin, setFin] = useState(String(valor.fin || "").slice(0, 10));
  const [segmentos, setSegmentos] = useState(
    Array.isArray(valor.segmentos) && valor.segmentos.length ? valor.segmentos : ["gratuito", "plus", "licencia"],
  );
  const [prioridad, setPrioridad] = useState(String(valor.prioridad ?? 0));
  const [frecuencia, setFrecuencia] = useState(String(valor.frecuencia_dias ?? 0));
  const [upsell, setUpsell] = useState(valor.es_upsell_plus === true);
  const [anunciar, setAnunciar] = useState(valor.anunciar_futuros === true);
  const [titulo, setTitulo] = useState(valor.titulo || "");
  const [descripcion, setDescripcion] = useState(valor.descripcion || "");
  const [cta, setCta] = useState(valor.cta || "");
  const [enlace, setEnlace] = useState(valor.enlace || destinoComercioCampana(comercioElegido));
  const [formato, setFormato] = useState(valor.formato || "banner");
  const [ubicacion, setUbicacion] = useState(valor.ubicacion || "listado_cultivos");
  const [pieza, setPieza] = useState(valor.pieza_url || "");
  const [piezas, setPiezas] = useState(() => (piezasIniciales || []).map(desdeFicha));
  const [version, setVersion] = useState(versionInicial);
  const [subidas, setSubidas] = useState([]);
  const [origen, setOrigen] = useState(origenPiezas);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const bloqueo = useRef(false);
  const [sesionLista, setSesionLista] = useState(false);
  const montado = useSyncExternalStore(suscribirMontaje, () => true, () => false);
  const interna = tipo === "interna";
  const comercioActual = comercios.find((item) => item.id === comercio) || null;
  const heredada = origen !== "piezas" && Boolean(pieza);
  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return comercios;
    return comercios.filter((item) => String(item.nombre || "").toLowerCase().includes(texto));
  }, [busqueda, comercios]);

  useEffect(() => {
    if (valor.id) {
      olvidarAlta(valor.id);
      return;
    }
    const guardado = leerAlta();
    if (guardado) router.replace(`/admin/partners/campanas/${guardado}?paso=2`);
  }, [router, valor.id]);

  if (montado && idCampana && !sesionLista) {
    setSesionLista(true);
    const sesion = leerPiezasSesion(idCampana);
    if (sesion) {
      setPiezas(sesion.piezas);
      if (Array.isArray(sesion.subidas)) setSubidas(sesion.subidas);
    }
  }

  useEffect(() => {
    if (!idCampana || !sesionLista) return;
    guardarPiezasSesion(idCampana, piezas, subidas);
  }, [idCampana, piezas, sesionLista, subidas]);

  function cambiarTipo(siguiente) {
    setTipo(siguiente);
    if (siguiente === "interna") {
      setComercio("");
      if (formato === "modal") setUbicacion("inicio");
    } else if (!comercio && comercioInicial) {
      setComercio(comercioInicial);
    }
  }

  function elegirComercio(item) {
    setComercio(item.id);
    const siguiente = nombreSugeridoCampana(item.nombre);
    if (!nombre.trim() || nombre === sugerido) setNombre(siguiente);
    setSugerido(siguiente);
    const destino = destinoComercioCampana(item);
    if (destino && (!enlace || enlace === destinoComercioCampana(comercioActual))) setEnlace(destino);
  }

  function cambiarSegmento(segmento) {
    if (upsell && segmento === "plus") return;
    setSegmentos((actuales) => {
      if (actuales.includes(segmento)) {
        const siguientes = actuales.filter((item) => item !== segmento);
        return siguientes.length ? siguientes : actuales;
      }
      return [...actuales, segmento];
    });
  }

  function datosCampana(id) {
    const ubicacionGuardada = ubicacionFichaCampana({ tipo, formato, piezas, ubicacionActual: ubicacion });
    const formatoGuardado = formatoFichaCampana({ tipo, formato, ubicacion: ubicacionGuardada });
    const datos = new FormData();
    if (id) datos.set("id", id);
    datos.set("devolver_id", "si");
    datos.set("nombre", nombre.trim());
    datos.set("tipo", tipo);
    datos.set("formato", formatoGuardado);
    datos.set("ubicacion", ubicacionGuardada);
    datos.set("comercio", interna ? "" : comercio);
    datos.set("inicio", inicio);
    datos.set("fin", fin);
    datos.set("prioridad", prioridad || "0");
    datos.set("frecuencia", frecuencia || "0");
    datos.set("titulo", titulo);
    datos.set("descripcion", descripcion);
    datos.set("cta", cta);
    datos.set("pieza", heredada && piezas.length === 0 ? pieza : "");
    datos.set("enlace", enlaceCampanaDesdeAnuncios({ tipo, enlace, piezas, comercio: comercioActual, upsell }));
    if (anunciar) datos.set("anunciar_futuros", "si");
    if (upsell) datos.set("es_upsell_plus", "si");
    for (const segmento of segmentos) datos.append("segmento", segmento);
    return datos;
  }

  function validarPaso1() {
    if (!nombre.trim() || nombre.trim().length < 2) return "Escribí un nombre para la campaña.";
    if (!interna && !comercio) return "Elegí el comercio asociado.";
    if (!inicio) return "Elegí la fecha de inicio.";
    if (fin && fin < inicio) return "La fecha de finalización no puede ser anterior al inicio.";
    if (!segmentos.length) return "Elegí al menos un público.";
    if (interna && upsell && segmentos.includes("plus")) return "Una oferta de Plus no puede incluir al público Plus.";
    return "";
  }

  async function persistirCampana() {
    const error = validarPaso1();
    if (error) return { ok: false, error };
    const guardado = await guardarCampana(null, datosCampana(idCampana));
    if (!guardado?.ok) return { ok: false, error: guardado?.error || "No se pudo guardar la campaña." };
    const id = idCampana || guardado.id;
    if (!idCampana && id) {
      setIdCampana(id);
      guardarAlta(id);
    }
    return { ok: true, id };
  }

  function piezasParaGuardar(lista = piezas) {
    return lista
      .filter((item) => item.imagen_url)
      .map((item) => ({
        ...item,
        texto_alt: String(item.texto_alt || "").trim() || nombre.trim() || "Publicidad",
        enlace: item.enlace || enlace || destinoComercioCampana(comercioActual),
      }));
  }

  async function persistirPiezas(id, extra = {}) {
    if (!lecturaPiezasOk) return { ok: false, error: mensajeLectura || "No se pudieron leer los anuncios." };
    const actuales = extra.piezas || piezas;
    const subidasActuales = extra.subidas || subidas;
    const listas = piezasParaGuardar(actuales);
    if (!listas.length && origen !== "piezas") return { ok: true };
    if (!listas.length && origen === "piezas") {
      return { ok: false, error: "Dejá al menos un anuncio o no retires el último sin guardar el cambio desde esta campaña." };
    }
    const local = revisarPiezasLocales(listas, id);
    if (local) return { ok: false, error: local };
    const datos = new FormData();
    datos.set("campana", id);
    datos.set("tipo", tipo);
    datos.set("version", String(extra.version ?? version));
    datos.set("lectura_ok", "si");
    datos.set("piezas", JSON.stringify(listas.map(({ vista, ...pieza }) => pieza)));
    datos.set("subidas", JSON.stringify(subidasActuales));
    const guardado = await guardarPiezasCampana(null, datos);
    if (!guardado?.ok) return { ok: false, error: guardado?.error || "No se pudieron guardar los anuncios." };
    if (Array.isArray(guardado.piezas)) {
      const guardadas = guardado.piezas.map(desdeFicha);
      const vacias = actuales.filter((item) => !item.imagen_url);
      setPiezas([...guardadas, ...vacias].sort((a, b) => a.posicion - b.posicion).slice(0, 3));
    }
    if (Number.isInteger(guardado.version)) setVersion(guardado.version);
    setSubidas([]);
    setOrigen("piezas");
    setPieza("");
    return { ok: true, version: guardado.version };
  }

  async function persistirSiCompletas(siguientes, nuevasSubidas) {
    if (!idCampana || !siguientes.length || siguientes.some((item) => !item.imagen_url)) return;
    const guardado = await persistirPiezas(idCampana, { piezas: siguientes, subidas: nuevasSubidas });
    if (!guardado.ok) setAviso(guardado.error);
  }

  async function irA(siguiente) {
    if (bloqueo.current || ocupado || subiendo) return;
    bloqueo.current = true;
    setOcupado(true);
    setAviso("");
    try {
      if (paso === 1 || siguiente > paso) {
        const campanaGuardada = await persistirCampana();
        if (!campanaGuardada.ok) {
          setAviso(campanaGuardada.error);
          return;
        }
        if (siguiente >= 2 && (piezas.some((item) => item.imagen_url) || origen === "piezas")) {
          const piezasGuardadas = await persistirPiezas(campanaGuardada.id);
          if (!piezasGuardadas.ok && siguiente === 3) {
            setAviso(piezasGuardadas.error);
            return;
          }
        }
        if (!valor.id && campanaGuardada.id) {
          router.replace(`/admin/partners/campanas/${campanaGuardada.id}?paso=${siguiente}`);
        } else if (campanaGuardada.id && typeof window !== "undefined") {
          window.history.replaceState(null, "", `/admin/partners/campanas/${campanaGuardada.id}?paso=${siguiente}`);
        }
      }
      setPaso(siguiente);
    } catch {
      setAviso("No se pudo guardar. Si la campaña ya se había creado, recargá la página: no se duplica.");
    } finally {
      bloqueo.current = false;
      setOcupado(false);
    }
  }

  function agregarAnuncio(ubicacionNueva) {
    if (piezas.length >= 3) {
      setAviso("Ya hay 3 anuncios. Quitá uno para agregar otro.");
      return;
    }
    const formatoNuevo = ubicacionNueva === "intersticial" ? "intersticial" : "banner";
    setPiezas((actuales) => [
      ...actuales,
      {
        id: "",
        posicion: posicionLibre(actuales),
        imagen_url: "",
        vista: "",
        texto_alt: nombre.trim(),
        ubicacion: ubicacionNueva,
        formato: formatoNuevo,
        enlace: enlace || destinoComercioCampana(comercioActual),
        activa: true,
      },
    ].sort((a, b) => a.posicion - b.posicion));
    setAviso("");
  }

  function actualizar(indice, cambio) {
    setPiezas((actuales) => actuales.map((item, posicion) => {
      if (posicion !== indice) return item;
      const siguiente = { ...item, ...cambio };
      if (cambio.ubicacion) siguiente.formato = normalizarFormato(cambio.ubicacion, siguiente.formato);
      return siguiente;
    }));
  }

  async function cargarArchivo(archivo, indice) {
    if (!archivo || !idCampana) return;
    const actual = piezas[indice];
    if (!actual) return;
    setSubiendo(true);
    setAviso("");
    const datos = new FormData();
    datos.set("archivo", archivo);
    datos.set("formato", actual.formato);
    datos.set("campana", idCampana);
    datos.set("cantidad", "0");
    try {
      const respuesta = await fetch("/api/admin/partners/piezas/archivo", { method: "POST", body: datos, credentials: "same-origin" });
      const cuerpo = await respuesta.json();
      if (!cuerpo?.ok) {
        setAviso(cuerpo?.error || "No se pudo subir la imagen.");
        return;
      }
      const siguientes = piezas.map((item, posicion) => (
        posicion === indice ? { ...item, imagen_url: cuerpo.imagenUrl, vista: cuerpo.vista } : item
      ));
      const nuevasSubidas = cuerpo.ruta ? [...subidas, cuerpo.ruta] : subidas;
      setPiezas(siguientes);
      setSubidas(nuevasSubidas);
      await persistirSiCompletas(siguientes, nuevasSubidas);
    } catch {
      setAviso("Se cortó la conexión durante la subida. El anuncio no se duplicó.");
    } finally {
      setSubiendo(false);
    }
  }

  async function usarBannerComercio(indice) {
    if (!idCampana || !comercio) return;
    setSubiendo(true);
    setAviso("");
    const datos = new FormData();
    datos.set("campana", idCampana);
    datos.set("comercio", comercio);
    datos.set("formato", "banner");
    datos.set("cantidad", "0");
    try {
      const respuesta = await fetch("/api/admin/partners/piezas/desde-comercio", { method: "POST", body: datos, credentials: "same-origin" });
      const cuerpo = await respuesta.json();
      if (!cuerpo?.ok) {
        setAviso(cuerpo?.error || "No se pudo usar el banner del comercio.");
        return;
      }
      const siguientes = piezas.map((item, posicion) => (
        posicion === indice
          ? {
            ...item,
            imagen_url: cuerpo.imagenUrl,
            vista: cuerpo.vista,
            enlace: item.enlace || cuerpo.enlace || enlace,
          }
          : item
      ));
      const nuevasSubidas = cuerpo.ruta ? [...subidas, cuerpo.ruta] : subidas;
      setPiezas(siguientes);
      if (cuerpo.enlace && !enlace) setEnlace(cuerpo.enlace);
      setSubidas(nuevasSubidas);
      await persistirSiCompletas(siguientes, nuevasSubidas);
    } catch {
      setAviso("No se pudo copiar el banner del comercio. La imagen original no se modificó.");
    } finally {
      setSubiendo(false);
    }
  }

  function usarUrl(indice, url) {
    const resultado = piezaDesdeUrl({ url, campanaId: idCampana, piezas: piezas.filter((_, posicion) => posicion !== indice), tipo });
    if (!resultado.ok) {
      const clase = clasificarImagenPublicidad(url, idCampana);
      if (!clase || clase.tipo !== "externa") {
        setAviso("La URL tiene que ser https y no puede ser un enlace temporal.");
        return;
      }
      const siguientes = piezas.map((item, posicion) => (
        posicion === indice ? { ...item, imagen_url: clase.url, vista: clase.url } : item
      ));
      setPiezas(siguientes);
      setAviso("");
      void persistirSiCompletas(siguientes, subidas);
      return;
    }
    const siguientes = piezas.map((item, posicion) => (
      posicion === indice ? { ...item, imagen_url: resultado.pieza.imagen_url, vista: resultado.pieza.vista } : item
    ));
    setPiezas(siguientes);
    setAviso("");
    void persistirSiCompletas(siguientes, subidas);
  }

  async function quitarAnuncio(indice) {
    const siguiente = piezas.filter((_, posicion) => posicion !== indice);
    setPiezas(siguiente);
  }

  async function guardarBorrador() {
    if (bloqueo.current || ocupado) return;
    bloqueo.current = true;
    setOcupado(true);
    setAviso("");
    try {
      const campanaGuardada = await persistirCampana();
      if (!campanaGuardada.ok) {
        setAviso(campanaGuardada.error);
        return;
      }
      if (piezas.some((item) => item.imagen_url) || origen === "piezas") {
        const piezasGuardadas = await persistirPiezas(campanaGuardada.id);
        if (!piezasGuardadas.ok) {
          setAviso(piezasGuardadas.error);
          return;
        }
      }
      setAviso("Borrador guardado. La campaña todavía no está publicada.");
      if (!valor.id) router.replace(`/admin/partners/campanas/${campanaGuardada.id}?paso=3`);
      else router.refresh();
    } catch {
      setAviso("No se pudo guardar el borrador. Recargá la página antes de reintentar.");
    } finally {
      bloqueo.current = false;
      setOcupado(false);
    }
  }

  async function activar() {
    if (bloqueo.current || ocupado) return;
    bloqueo.current = true;
    setOcupado(true);
    setAviso("");
    try {
      const campanaGuardada = await persistirCampana();
      if (!campanaGuardada.ok) {
        setAviso(campanaGuardada.error);
        return;
      }
      if (piezas.some((item) => item.imagen_url) || origen === "piezas") {
        const piezasGuardadas = await persistirPiezas(campanaGuardada.id);
        if (!piezasGuardadas.ok) {
          setAviso(piezasGuardadas.error);
          return;
        }
      }
      const datos = new FormData();
      datos.set("id", campanaGuardada.id);
      datos.set("estado", "activa");
      const resultado = await cambiarEstadoCampana(null, datos);
      if (!resultado?.ok) {
        setAviso(resultado?.error || motivosRevision().join(" ") || "La campaña no se pudo activar.");
        return;
      }
      olvidarAlta(campanaGuardada.id);
      setAviso("Campaña activada.");
      router.replace(`/admin/partners/campanas/${campanaGuardada.id}?paso=3`);
      router.refresh();
    } catch {
      setAviso("No se pudo activar. Recargá la campaña antes de reintentar.");
    } finally {
      bloqueo.current = false;
      setOcupado(false);
    }
  }

  function motivosRevision() {
    const listas = piezasParaGuardar();
    return motivosActivacionCampana({
      tipo,
      comercioId: comercio,
      aprobado: comercioActual?.aprobado === true,
      activo: comercioActual?.activo === true,
      revision: comercioActual?.estado_revision,
      plan: comercioActual?.plan,
      inicioComercio: String(comercioActual?.fecha_inicio || "").slice(0, 10),
      finComercio: String(comercioActual?.fecha_fin || "").slice(0, 10),
      enlace: enlaceCampanaDesdeAnuncios({ tipo, enlace, piezas: listas, comercio: comercioActual, upsell }),
      pieza: heredada && !listas.length ? pieza : "",
      piezasPreparadas: origen === "piezas" || listas.length > 0,
      piezasActivas: listas.filter((item) => item.activa !== false).length,
      titulo,
      cta,
      segmentos,
      esUpsellPlus: upsell,
      fin,
      hoy: hoyArgentina(),
    });
  }

  const motivos = paso === 3 ? motivosRevision() : [];
  const hayIntersticial = piezas.some((item) => item.ubicacion === "intersticial");

  return (
    <div className="campana-asistente">
      <ol className="campana-asistente__pasos">
        {PASOS_CAMPANA.map((item) => (
          <li key={item.id}>
            <button
              className={`campana-ui campana-asistente__paso${paso === item.id ? " campana-asistente__paso--activo" : ""}${paso > item.id ? " campana-asistente__paso--hecho" : ""}`}
              type="button"
              onClick={() => {
                if (item.id < paso) {
                  setPaso(item.id);
                  if (idCampana && typeof window !== "undefined") {
                    window.history.replaceState(null, "", `/admin/partners/campanas/${idCampana}?paso=${item.id}`);
                  }
                }
                else if (item.id === paso + 1) void irA(item.id);
              }}
            >
              <span>{paso > item.id ? <Check aria-hidden="true" /> : item.id}</span>
              {item.titulo}
            </button>
          </li>
        ))}
      </ol>

      {aviso ? <p className={aviso.includes("guardado") || aviso.includes("activada") ? "campana-asistente__ok" : "admin-dash__aviso"} role={aviso.includes("guardado") || aviso.includes("activada") ? "status" : "alert"}>{aviso}</p> : null}
      {!lecturaPiezasOk ? <p className="admin-dash__aviso" role="alert">{mensajeLectura || "No se pudieron leer los anuncios."}</p> : null}

      {paso === 1 ? (
        <section className="campana-asistente__tarjeta">
          <h2>Configuración</h2>
          <fieldset className="campana-asistente__bloque">
            <legend>Tipo de campaña</legend>
            <div className="campana-asistente__opciones">
              {[
                { id: "comercial", etiqueta: "Campaña comercial" },
                { id: "beneficio", etiqueta: "Beneficio de partner" },
                { id: "interna", etiqueta: "Promoción interna" },
              ].map((item) => (
                <button
                  key={item.id}
                  className={`campana-ui campana-asistente__opcion${tipo === item.id ? " campana-asistente__opcion--activa" : ""}`}
                  type="button"
                  onClick={() => cambiarTipo(item.id)}
                >
                  {item.etiqueta}
                </button>
              ))}
            </div>
          </fieldset>

          {interna ? null : (
            <fieldset className="campana-asistente__bloque">
              <legend>Comercio asociado</legend>
              <label className="campana-asistente__campo">
                Buscar comercio
                <span className="campana-asistente__busqueda">
                  <Search aria-hidden="true" />
                  <input value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} placeholder="Nombre del comercio" />
                </span>
              </label>
              <div className="campana-asistente__comercios">
                {filtrados.map((item) => (
                  <button
                    key={item.id}
                    className={`campana-ui campana-asistente__comercio${comercio === item.id ? " campana-asistente__comercio--activo" : ""}`}
                    type="button"
                    onClick={() => elegirComercio(item)}
                  >
                    {item.logoVista ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.logoVista} alt="" />
                    ) : (
                      <span className="campana-asistente__logo-vacio">{String(item.nombre || "?").slice(0, 1)}</span>
                    )}
                    <span>
                      <strong>{item.nombre}</strong>
                      <small>{etiquetaEstadoComercio(item)} · {item.plan}</small>
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <label className="campana-asistente__campo">
            Nombre de la campaña
            <input value={nombre} onChange={(evento) => setNombre(evento.target.value)} maxLength={120} />
          </label>
          <div className="campana-asistente__fechas">
            <SelectorFecha id="campana-inicio" etiqueta="Fecha de inicio" valor={inicio} onChange={setInicio} />
            <SelectorFecha id="campana-fin" etiqueta="Fecha de finalización" valor={fin} onChange={setFin} fechaMinima={inicio} />
          </div>

          <fieldset className="campana-asistente__bloque">
            <legend>Público objetivo</legend>
            <div className="campana-asistente__opciones">
              {SEGMENTOS_ASISTENTE.map((item) => (
                <button
                  key={item.id}
                  className={`campana-ui campana-asistente__opcion${segmentos.includes(item.id) && !(upsell && item.id === "plus") ? " campana-asistente__opcion--activa" : ""}`}
                  type="button"
                  disabled={upsell && item.id === "plus"}
                  onClick={() => cambiarSegmento(item.id)}
                >
                  {item.etiqueta}
                </button>
              ))}
            </div>
          </fieldset>

          {interna ? (
            <div className="campana-asistente__interna">
              <label className="campana-asistente__campo">
                Título
                <input value={titulo} onChange={(evento) => setTitulo(evento.target.value)} maxLength={80} />
              </label>
              <label className="campana-asistente__campo">
                Descripción
                <textarea value={descripcion} onChange={(evento) => setDescripcion(evento.target.value)} maxLength={400} rows={3} />
              </label>
              <label className="campana-asistente__campo">
                Texto del botón
                <input value={cta} onChange={(evento) => setCta(evento.target.value)} maxLength={40} />
              </label>
              <label className="campana-asistente__campo">
                Destino
                <input value={upsell ? "/pagos/plus" : enlace} onChange={(evento) => setEnlace(evento.target.value)} maxLength={500} readOnly={upsell} />
              </label>
              <div className="campana-asistente__opciones">
                <button className={`campana-ui campana-asistente__opcion${formato === "banner" ? " campana-asistente__opcion--activa" : ""}`} type="button" onClick={() => setFormato("banner")}>Banner</button>
                <button className={`campana-ui campana-asistente__opcion${formato === "modal" ? " campana-asistente__opcion--activa" : ""}`} type="button" onClick={() => { setFormato("modal"); setUbicacion("inicio"); }}>Ventana</button>
              </div>
            </div>
          ) : null}

          <details className="campana-asistente__avanzada">
            <summary>Configuración avanzada</summary>
            <label className="campana-asistente__campo">
              Prioridad
              <input type="number" min="0" max="100" value={prioridad} onChange={(evento) => setPrioridad(evento.target.value)} />
              <small>Si hay varias campañas, el número más alto se muestra primero.</small>
            </label>
            <label className="campana-asistente__campo">
              Frecuencia de aparición
              <input type="number" min="0" max="366" value={frecuencia} onChange={(evento) => setFrecuencia(evento.target.value)} />
              <small>Días entre una aparición y la siguiente. 0 usa el ritmo habitual.</small>
            </label>
            {interna ? (
              <>
                <label className="campana-asistente__check">
                  <input type="checkbox" checked={upsell} onChange={(evento) => {
                    const activo = evento.target.checked;
                    setUpsell(activo);
                    if (activo) {
                      setEnlace("/pagos/plus");
                      setSegmentos((actuales) => {
                        const sinPlus = actuales.filter((item) => item !== "plus");
                        return sinPlus.length ? sinPlus : ["gratuito"];
                      });
                    }
                  }} />
                  Oferta para contratar Plus
                </label>
                <label className="campana-asistente__check">
                  <input type="checkbox" checked={anunciar} onChange={(evento) => setAnunciar(evento.target.checked)} />
                  Anunciar beneficios que todavía no están disponibles
                </label>
              </>
            ) : null}
          </details>
        </section>
      ) : null}

      {paso === 2 ? (
        <section className="campana-asistente__tarjeta">
          <div className="campana-asistente__cabecera-paso">
            <h2>¿Dónde querés mostrar tu publicidad?</h2>
            <p className="campana-asistente__contador">{textoContadorAnuncios(piezas.length)}</p>
          </div>
          <div className="campana-asistente__ubicaciones">
            {UBICACIONES_ASISTENTE.map((item) => (
              <button
                key={item.id}
                className={`campana-ui campana-asistente__ubicacion${piezas.some((piezaItem) => piezaItem.ubicacion === item.id) ? " campana-asistente__ubicacion--activa" : ""}`}
                type="button"
                disabled={piezas.length >= 3 || ocupado}
                onClick={() => agregarAnuncio(item.id)}
              >
                <IconoUbicacion ubicacion={item.id} />
                <strong>{item.nombre}</strong>
                <span>{item.descripcion}</span>
                <MiniaturaCelular ubicacion={item.id} />
              </button>
            ))}
          </div>
          {hayIntersticial ? (
            <p className="campana-asistente__nota">La pantalla completa solo se muestra a usuarios gratuitos. Los banners de esta campaña pueden seguir llegando a Plus y al pago único.</p>
          ) : null}
          {heredada ? (
            <article className="campana-asistente__heredada">
              <h3>Anuncio anterior de esta campaña</h3>
              <p>Sigue vigente hasta que guardes anuncios nuevos.</p>
              {pieza.startsWith("https://") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pieza} alt="" />
              ) : null}
            </article>
          ) : null}

          {piezas.map((item, indice) => (
            <article key={`${item.id || "nueva"}-${item.posicion}`} className="campana-asistente__anuncio">
              <header>
                <h3>Anuncio {indice + 1}</h3>
                <p>{UBICACIONES_ASISTENTE.find((ubicacionItem) => ubicacionItem.id === item.ubicacion)?.nombre}</p>
              </header>
              <div
                className="campana-asistente__carga"
                onDragOver={(evento) => evento.preventDefault()}
                onDrop={(evento) => {
                  evento.preventDefault();
                  const archivo = evento.dataTransfer.files?.[0];
                  if (archivo) void cargarArchivo(archivo, indice);
                }}
              >
                {item.vista ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.vista} alt={item.texto_alt || ""} />
                ) : (
                  <p>Arrastrá una imagen o elegila desde el dispositivo.</p>
                )}
                <p className="campana-asistente__medida">{textoMedidaPieza(item.formato)}</p>
                <div className="campana-asistente__acciones-imagen">
                  {item.formato === "banner" && comercioActual?.bannerVista ? (
                    <button className="campana-ui campana-asistente__secundario" type="button" disabled={subiendo || ocupado} onClick={() => void usarBannerComercio(indice)}>
                      Usar banner del comercio
                    </button>
                  ) : null}
                  <label className="campana-ui campana-asistente__secundario">
                    <ImagePlus aria-hidden="true" />
                    {item.imagen_url ? "Reemplazar" : "Subir otra imagen"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      hidden
                      disabled={subiendo || ocupado}
                      onChange={(evento) => {
                        const archivo = evento.target.files?.[0];
                        evento.target.value = "";
                        if (archivo) void cargarArchivo(archivo, indice);
                      }}
                    />
                  </label>
                </div>
                {item.formato === "banner" && comercioActual?.bannerVista ? (
                  <div className="campana-asistente__banner-comercio">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={comercioActual.bannerVista} alt="" />
                    <span>Banner disponible del comercio</span>
                  </div>
                ) : null}
                <details className="campana-asistente__url">
                  <summary>Usar URL externa</summary>
                  <input
                    defaultValue=""
                    maxLength={500}
                    placeholder="https://"
                    onBlur={(evento) => {
                      if (evento.target.value.trim()) usarUrl(indice, evento.target.value.trim());
                    }}
                  />
                </details>
              </div>
              {interna || formato === "modal" ? (
                <p className="campana-asistente__nota">El título, la descripción y el botón de la promoción se editan en Configuración.</p>
              ) : null}
              <label className="campana-asistente__campo">
                Destino
                <input value={item.enlace} maxLength={500} onChange={(evento) => actualizar(indice, { enlace: evento.target.value })} />
              </label>
              <label className="campana-asistente__campo">
                Texto alternativo
                <input value={item.texto_alt} maxLength={160} onChange={(evento) => actualizar(indice, { texto_alt: evento.target.value })} />
              </label>
              <label className="campana-asistente__check">
                <input type="checkbox" checked={item.activa} onChange={(evento) => actualizar(indice, { activa: evento.target.checked })} />
                Mostrar este anuncio
              </label>
              <button className="campana-ui campana-asistente__peligro" type="button" onClick={() => void quitarAnuncio(indice)}>
                <Trash2 aria-hidden="true" />
                Eliminar
              </button>
            </article>
          ))}
        </section>
      ) : null}

      {paso === 3 ? (
        <section className="campana-asistente__tarjeta">
          <h2>Revisar y publicar</h2>
          <div className="campana-asistente__resumen">
            {comercioActual?.logoVista ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={comercioActual.logoVista} alt="" />
            ) : null}
            <div>
              <p className="campana-asistente__comercio-nombre">{interna ? "ENFLORA" : (comercioActual?.nombre || "Sin comercio")}</p>
              <h3>{nombre}</h3>
              <p>Vigencia: {inicio}{fin ? ` – ${fin}` : " en adelante"}</p>
              <p>Público: {segmentos.map((item) => SEGMENTOS_ASISTENTE.find((segmento) => segmento.id === item)?.etiqueta).join(", ")}</p>
            </div>
          </div>
          {piezas.length ? piezas.map((item, indice) => (
            <article key={`${item.id || "rev"}-${item.posicion}`} className="campana-asistente__revision">
              <div>
                <h3>{UBICACIONES_ASISTENTE.find((ubicacionItem) => ubicacionItem.id === item.ubicacion)?.nombre || "Anuncio"} {indice + 1}</h3>
                <p>Destino: {item.enlace || enlace || "Sin destino"}</p>
                <p>{item.activa ? "Activo" : "Desactivado"}</p>
              </div>
              <VistaCelular ubicacion={item.ubicacion} src={item.vista} alt={item.texto_alt} titulo={titulo} descripcion={descripcion} cta={cta} />
            </article>
          )) : (
            <p>{heredada ? "Esta campaña todavía usa el anuncio anterior." : "Todavía no hay anuncios configurados."}</p>
          )}
          {motivos.length ? (
            <ul className="campana-asistente__motivos">
              {motivos.map((motivo) => <li key={motivo}>{motivo}</li>)}
            </ul>
          ) : (
            <p className="campana-asistente__ok">La campaña está lista para activarse.</p>
          )}
        </section>
      ) : null}

      <div className="campana-asistente__pie">
        {paso > 1 ? (
          <button className="campana-ui campana-asistente__secundario" type="button" disabled={ocupado} onClick={() => {
            const anterior = paso - 1;
            setPaso(anterior);
            if (idCampana && typeof window !== "undefined") {
              window.history.replaceState(null, "", `/admin/partners/campanas/${idCampana}?paso=${anterior}`);
            }
          }}>
            <ChevronLeft aria-hidden="true" />
            Volver
          </button>
        ) : <span />}
        <div className="campana-asistente__pie-acciones">
          {paso < 3 ? (
            <button className="boton" type="button" disabled={ocupado || subiendo} onClick={() => void irA(paso + 1)}>
              Continuar
              <ChevronRight aria-hidden="true" />
            </button>
          ) : (
            <>
              <button className="campana-ui campana-asistente__secundario" type="button" disabled={ocupado} onClick={() => void guardarBorrador()}>
                Guardar borrador
              </button>
              <button className="boton" type="button" disabled={ocupado || motivos.length > 0} onClick={() => void activar()}>
                Activar campaña
              </button>
            </>
          )}
        </div>
      </div>
      {subiendo ? <p role="status">Subiendo imagen…</p> : null}
      {ocupado ? <p role="status">Guardando…</p> : null}
    </div>
  );
}
