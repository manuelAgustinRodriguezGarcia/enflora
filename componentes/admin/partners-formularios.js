"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Power, PowerOff, X } from "lucide-react";
import {
  cambiarEstadoCampana,
  cambiarEstadoComercio,
  guardarCampana,
  guardarComercio,
  guardarSolicitudPartners,
} from "@/app/admin/partners/acciones";
import { CargaImagenComercio } from "@/componentes/admin/carga-imagen-comercio";
import { VistaPreviaPromocion } from "@/componentes/promociones/vista-previa-promocion";
import { Selector } from "@/componentes/selector";
import { SelectorFecha } from "@/componentes/selector-fecha";
import { clasificarImagenComercio, esIdComercio, rutaComercioValida } from "@/lib/publicidad/comercio-imagenes";
import { SEGMENTOS_PROMOCION } from "@/lib/promociones";

function etiquetaEstadoSolicitud(estado) {
  switch (estado) {
    case "recibida":
      return "Recibida";
    case "en_revision":
      return "En revisión";
    case "aprobada":
      return "Aceptada";
    case "rechazada":
      return "Rechazada";
    case "cerrada":
      return "Cerrada";
    default:
      return "Recibida";
  }
}

const PLANES_COMERCIO_OPCIONES = [
  { valor: "presencia", etiqueta: "Presencia" },
  { valor: "visibilidad", etiqueta: "Visibilidad" },
  { valor: "inteligente", etiqueta: "Inteligente" },
];

const RUBROS_COMERCIO = ["Growshop", "Banco de semillas", "Distribuidora"];
const RUBROS_COMERCIO_OPCIONES = [
  ...RUBROS_COMERCIO.map((rubro) => ({ valor: rubro, etiqueta: rubro })),
  { valor: "otro", etiqueta: "Otro" },
];

function rubroInicialDe(rubro) {
  const actual = String(rubro || "").trim();
  if (!actual) return { tipo: "", otro: "" };
  if (RUBROS_COMERCIO.includes(actual)) return { tipo: actual, otro: "" };
  return { tipo: "otro", otro: actual };
}

const CLAVE_ALTA = "enflora-alta-comercio";
const CLAVE_RUTAS = "enflora-alta-comercio-rutas";

function Aviso({ estado }) {
  if (!estado) return null;
  if (estado.ok) {
    return (
      <>
        <p role="status">Guardado.</p>
        {estado.aviso ? <p className="admin-dash__detalle" role="status">{estado.aviso}</p> : null}
      </>
    );
  }
  return (
    <p className="admin-dash__aviso" role="alert">
      {estado.error || "No se pudo guardar."}
    </p>
  );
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

function leerRutas(id) {
  if (!esIdComercio(id)) return [];
  try {
    const valor = JSON.parse(sessionStorage.getItem(CLAVE_RUTAS) || "null");
    if (!valor || valor.id !== id || !Array.isArray(valor.rutas)) return [];
    return valor.rutas.filter((ruta) => rutaComercioValida(ruta, id));
  } catch {
    return [];
  }
}

function guardarRutas(id, rutas) {
  if (!esIdComercio(id)) return;
  try {
    if (!rutas.length) sessionStorage.removeItem(CLAVE_RUTAS);
    else sessionStorage.setItem(CLAVE_RUTAS, JSON.stringify({ id, rutas }));
  } catch {
    return;
  }
}

function olvidarRutas(id) {
  try {
    const valor = JSON.parse(sessionStorage.getItem(CLAVE_RUTAS) || "null");
    if (!id || valor?.id === id) sessionStorage.removeItem(CLAVE_RUTAS);
  } catch {
    return;
  }
}

function rutasDe(id, ...listas) {
  if (!esIdComercio(id)) return [];
  return [...new Set(listas.flat().filter((ruta) => rutaComercioValida(ruta, id)))];
}

function rutaGuardada(url, id, rol) {
  const clase = clasificarImagenComercio(url, id, rol);
  return clase?.tipo === "gestionada" ? clase.ruta : "";
}

export function FormularioComercio({ comercio, vistas }) {
  const router = useRouter();
  const [estado, accion, pendiente] = useActionState(guardarComercio, null);
  const [idCreado, setIdCreado] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [subiendo, setSubiendo] = useState("");
  const [avisoLocal, setAvisoLocal] = useState("");
  const [subidasPrevias, setSubidasPrevias] = useState([]);
  const [reinicio, setReinicio] = useState(0);
  const [urlsGuardadas, setUrlsGuardadas] = useState(null);
  const [plan, setPlan] = useState(comercio?.plan || "presencia");
  const [inicio, setInicio] = useState(() => String(comercio?.fecha_inicio || comercio?.inicio || "").slice(0, 10));
  const [fin, setFin] = useState(() => String(comercio?.fecha_fin || comercio?.fin || "").slice(0, 10));
  const rubroInicial = rubroInicialDe(comercio?.rubro);
  const [rubroTipo, setRubroTipo] = useState(rubroInicial.tipo);
  const [rubroOtro, setRubroOtro] = useState(rubroInicial.otro);
  const rubroGuardado = rubroTipo === "otro" ? rubroOtro.trim() : rubroTipo;
  const bloqueo = useRef(false);
  const imagenes = useRef({
    logo: { url: comercio?.logo_url || "", archivo: null, leyendo: false },
    banner: { url: comercio?.banner_url || "", archivo: null, leyendo: false },
  });
  const tomarLogo = useCallback((imagen) => {
    imagenes.current.logo = imagen;
  }, []);
  const tomarBanner = useCallback((imagen) => {
    imagenes.current.banner = imagen;
  }, []);
  const valor = comercio || {};
  const idActual = valor.id || idCreado;
  const vistasActuales = vistas || {};
  if (
    urlsGuardadas
    && (valor.logo_url || "") === urlsGuardadas.logo
    && (valor.banner_url || "") === urlsGuardadas.banner
  ) {
    setUrlsGuardadas(null);
  }

  useEffect(() => {
    if (valor.id) {
      olvidarAlta(valor.id);
      return;
    }
    const guardado = leerAlta();
    if (esIdComercio(guardado)) router.replace(`/admin/partners/comercios/${guardado}`);
  }, [router, valor.id]);

  useEffect(() => {
    if (!pendiente) bloqueo.current = false;
  }, [pendiente]);

  async function subir(id, rol, archivo) {
    const datos = new FormData();
    datos.set("archivo", archivo);
    datos.set("comercio", id);
    datos.set("rol", rol);
    setSubiendo(rol);
    try {
      const respuesta = await fetch("/api/admin/partners/comercios/archivo", {
        method: "POST",
        body: datos,
        credentials: "same-origin",
      });
      return await respuesta.json();
    } catch {
      return { ok: false, error: "Se cortó la conexión durante la subida. El comercio no se duplicó. Podés reintentar." };
    }
  }

  function recordar(id, rutas) {
    const propias = rutasDe(id, rutas);
    guardarRutas(id, propias);
    setSubidasPrevias(propias);
    return propias;
  }

  function cerrarRutas(id, rutas, finales, aviso) {
    const pendientes = aviso
      ? rutasDe(id, rutas).filter((ruta) => !String(finales.logo || "").includes(ruta) && !String(finales.banner || "").includes(ruta))
      : [];
    recordar(id, pendientes);
  }

  function cambiarInicio(siguiente) {
    setInicio(siguiente);
    if (fin && siguiente && fin < siguiente) setFin("");
  }

  async function enviar(evento) {
    const logo = imagenes.current.logo || {};
    const banner = imagenes.current.banner || {};
    if (rubroTipo === "otro" && !rubroOtro.trim()) {
      evento.preventDefault();
      setAvisoLocal("Escribí el rubro.");
      return;
    }
    if (!inicio) {
      evento.preventDefault();
      setAvisoLocal("Elegí la fecha de inicio.");
      return;
    }
    if (fin && fin < inicio) {
      evento.preventDefault();
      setAvisoLocal("La fecha de fin no puede ser anterior al inicio.");
      return;
    }
    if (logo.leyendo || banner.leyendo) {
      evento.preventDefault();
      setAvisoLocal("Esperá a que termine de leerse la imagen.");
      return;
    }
    if (bloqueo.current || pendiente) {
      evento.preventDefault();
      return;
    }
    if (!logo.archivo && !banner.archivo) {
      const rutas = rutasDe(idActual, subidasPrevias, leerRutas(idActual));
      if (!rutas.length) {
        bloqueo.current = true;
        return;
      }
      evento.preventDefault();
      bloqueo.current = true;
      setOcupado(true);
      setAvisoLocal("");
      try {
        const datos = new FormData(evento.currentTarget);
        if (idActual) datos.set("id", idActual);
        datos.set("subidas", JSON.stringify(rutas));
        datos.delete("devolver_id");
        const guardado = await guardarComercio(null, datos);
        if (!guardado?.ok) {
          setAvisoLocal(guardado?.error || "No se pudo guardar el comercio. Podés reintentar.");
          return;
        }
        olvidarAlta(idActual);
        cerrarRutas(
          idActual,
          rutasDe(idActual, rutas, [rutaGuardada(valor.logo_url, idActual, "logo"), rutaGuardada(valor.banner_url, idActual, "banner")]),
          { logo: logo.url || "", banner: banner.url || "" },
          guardado.aviso,
        );
        setAvisoLocal(guardado.aviso ? `listo:${guardado.aviso}` : "Guardado.");
        router.refresh();
      } catch {
        setAvisoLocal("No se pudo guardar el comercio. Si ya se había creado, recargá la página: no se duplica.");
      } finally {
        bloqueo.current = false;
        setOcupado(false);
      }
      return;
    }
    evento.preventDefault();
    bloqueo.current = true;
    setOcupado(true);
    setAvisoLocal("");
    let id = idActual;
    let subidas = [];
    try {
      const form = evento.currentTarget;
      if (!id) {
        const alta = new FormData(form);
        alta.set("logo", logo.archivo ? "" : logo.url || "");
        alta.set("banner", banner.archivo ? "" : banner.url || "");
        alta.set("subidas", "[]");
        alta.set("devolver_id", "si");
        const creada = await guardarComercio(null, alta);
        if (!creada?.ok || !esIdComercio(creada.id)) {
          setAvisoLocal(creada?.error || "No se pudo crear el comercio.");
          return;
        }
        id = creada.id;
        setIdCreado(id);
        guardarAlta(id);
      }
      const finales = {
        logo: logo.archivo ? "" : logo.url || "",
        banner: banner.archivo ? "" : banner.url || "",
      };
      for (const rol of ["logo", "banner"]) {
        const pendienteImagen = rol === "logo" ? logo : banner;
        if (!pendienteImagen.archivo) continue;
        const cuerpo = await subir(id, rol, pendienteImagen.archivo);
        if (!cuerpo?.ok || typeof cuerpo.imagenUrl !== "string" || typeof cuerpo.ruta !== "string" || cuerpo.imagenUrl.includes("token=") || !rutaComercioValida(cuerpo.ruta, id, rol)) {
          recordar(id, rutasDe(id, subidasPrevias, leerRutas(id), subidas));
          setAvisoLocal(cuerpo?.error || "No se pudo subir la imagen. El comercio no se duplicó. Podés reintentar.");
          return;
        }
        subidas = recordar(id, rutasDe(id, subidasPrevias, leerRutas(id), subidas, [cuerpo.ruta]));
        finales[rol] = cuerpo.imagenUrl;
      }
      const guardadoDatos = new FormData(form);
      guardadoDatos.set("id", id);
      guardadoDatos.set("logo", finales.logo);
      guardadoDatos.set("banner", finales.banner);
      guardadoDatos.set("subidas", JSON.stringify(subidas));
      guardadoDatos.delete("devolver_id");
      const guardado = await guardarComercio(null, guardadoDatos);
      if (!guardado?.ok) {
        recordar(id, subidas);
        setAvisoLocal(guardado?.error || "No se pudo guardar el comercio. Podés reintentar.");
        return;
      }
      olvidarAlta(id);
      cerrarRutas(
        id,
        rutasDe(id, subidas, [rutaGuardada(valor.logo_url, id, "logo"), rutaGuardada(valor.banner_url, id, "banner")]),
        finales,
        guardado.aviso,
      );
      setUrlsGuardadas(finales);
      if (!valor.id) {
        router.push(`/admin/partners/comercios/${id}`);
        return;
      }
      setAvisoLocal(guardado.aviso ? `listo:${guardado.aviso}` : "Guardado.");
      setReinicio((valorActual) => valorActual + 1);
      router.refresh();
    } catch {
      if (id) recordar(id, rutasDe(id, subidasPrevias, leerRutas(id), subidas));
      setAvisoLocal("No se pudo guardar el comercio. Si ya se había creado, recargá la página: no se duplica.");
    } finally {
      bloqueo.current = false;
      setOcupado(false);
      setSubiendo("");
    }
  }

  const aviso = avisoLocal
    ? (avisoLocal === "Guardado."
      ? { ok: true }
      : avisoLocal.startsWith("listo:")
        ? { ok: true, aviso: avisoLocal.slice(6) }
        : { ok: false, error: avisoLocal })
    : estado;

  return (
    <form className="admin-planes__filtros comercio-form" action={accion} onSubmit={enviar}>
      {idActual ? <input type="hidden" name="id" value={idActual} /> : null}
      <input type="hidden" name="subidas" value={JSON.stringify(subidasPrevias)} />
      <fieldset className="comercio-form__grupo comercio-form__grupo--info">
        <legend>Información del comercio</legend>
        <label className="admin-planes__campo comercio-form__nombre">
          Nombre
          <input name="nombre" defaultValue={valor.nombre || ""} required maxLength={120} />
        </label>
        <Selector
          id="comercio-rubro"
          etiqueta="Rubro"
          valor={rubroTipo}
          onChange={(siguiente) => setRubroTipo(siguiente || "")}
          opciones={RUBROS_COMERCIO_OPCIONES}
          placeholder="Elegir rubro"
        />
        <input type="hidden" name="rubro" value={rubroGuardado} />
        {rubroTipo === "otro" ? (
          <label className="admin-planes__campo comercio-form__rubro-otro">
            Rubro específico
            <input
              value={rubroOtro}
              onChange={(evento) => setRubroOtro(evento.target.value)}
              maxLength={80}
              required
            />
          </label>
        ) : null}
      </fieldset>
      <fieldset className="comercio-form__grupo comercio-form__grupo--controles">
        <legend>Plan y vigencia</legend>
        <Selector
          id="comercio-plan"
          nombre="plan"
          etiqueta="Plan"
          valor={plan}
          onChange={(siguiente) => setPlan(siguiente || "presencia")}
          opciones={PLANES_COMERCIO_OPCIONES}
          requerido
        />
        <SelectorFecha
          id="comercio-inicio"
          nombre="inicio"
          etiqueta="Inicio"
          valor={inicio}
          onChange={cambiarInicio}
        />
        <SelectorFecha
          id="comercio-fin"
          nombre="fin"
          etiqueta="Fin"
          valor={fin}
          onChange={setFin}
          fechaMinima={inicio}
        />
      </fieldset>
      <fieldset className="comercio-form__grupo">
        <legend>Identidad visual</legend>
        <p className="admin-dash__aclaracion comercio-form__nota">
          El logo y el banner general son del comercio. Las piezas de una campaña se administran dentro de esa campaña y no se reemplazan desde acá. Podés dejarlos vacíos.
        </p>
        <div className="comercio-form__imagenes">
          <CargaImagenComercio
            key={`logo-${reinicio}`}
            rol="logo"
            titulo="Logo"
            urlInicial={urlsGuardadas ? urlsGuardadas.logo : (valor.logo_url || "")}
            vistaInicial={urlsGuardadas ? "" : (vistasActuales.logo || "")}
            ocupado={ocupado}
            anunciar={subiendo === "logo"}
            onCambio={tomarLogo}
          />
          <CargaImagenComercio
            key={`banner-${reinicio}`}
            rol="banner"
            titulo="Banner"
            urlInicial={urlsGuardadas ? urlsGuardadas.banner : (valor.banner_url || "")}
            vistaInicial={urlsGuardadas ? "" : (vistasActuales.banner || "")}
            ocupado={ocupado}
            anunciar={subiendo === "banner"}
            onCambio={tomarBanner}
          />
        </div>
      </fieldset>
      <fieldset className="comercio-form__grupo comercio-form__grupo--ancho">
        <legend>Enlaces</legend>
        <label className="admin-planes__campo">
          Sitio web del comercio
          <input name="sitio" defaultValue={valor.sitio_web || ""} maxLength={500} placeholder="https://" />
        </label>
        <p className="admin-dash__aclaracion comercio-form__nota">Se ofrece como visita en el directorio público.</p>
        <label className="admin-planes__campo">
          Destino al hacer clic en el banner
          <input name="enlace" defaultValue={valor.banner_enlace || ""} maxLength={500} placeholder="https://" />
        </label>
        <p className="admin-dash__aclaracion comercio-form__nota">Si queda vacío, el clic del banner general usa el sitio web.</p>
      </fieldset>
      <button className="boton" type="submit" disabled={pendiente || ocupado}>
        {idActual ? null : <Plus aria-hidden="true" />}
        {idActual ? "Guardar comercio" : "Crear comercio"}
      </button>
      <Aviso estado={aviso} />
    </form>
  );
}

export function BotonesComercio({ id, activo }) {
  const [estado, accion, pendiente] = useActionState(cambiarEstadoComercio, null);
  const siguiente = activo ? "desactivar" : "activar";
  return (
    <form className="comercio-estado" action={accion}>
      <input type="hidden" name="id" value={id} />
      <p className={`comercio-estado__badge${activo ? " comercio-estado__badge--activo" : ""}`}>
        {activo ? "Activo" : "Inactivo"}
      </p>
      <button className="comercio-estado__boton" type="submit" name="accion" value={siguiente} disabled={pendiente}>
        {activo ? <PowerOff aria-hidden="true" /> : <Power aria-hidden="true" />}
        {activo ? "Desactivar" : "Activar"}
      </button>
      <Aviso estado={estado} />
    </form>
  );
}

export function FormularioSolicitud({ solicitud }) {
  const [estado, accion, pendiente] = useActionState(guardarSolicitudPartners, null);
  const abierta = solicitud.estado === "recibida" || solicitud.estado === "en_revision";
  return (
    <form className="solicitud-estado" action={accion}>
      <input type="hidden" name="id" value={solicitud.id} />
      <p className={`comercio-estado__badge${solicitud.estado === "aprobada" ? " comercio-estado__badge--activo" : ""}`}>
        {etiquetaEstadoSolicitud(solicitud.estado)}
      </p>
      {abierta ? (
        <div className="solicitud-estado__acciones">
          <button className="comercio-estado__boton" type="submit" name="estado" value="aprobada" disabled={pendiente}>
            <Check aria-hidden="true" />
            Aceptar
          </button>
          <button className="comercio-estado__boton comercio-estado__boton--peligro" type="submit" name="estado" value="rechazada" disabled={pendiente}>
            <X aria-hidden="true" />
            Rechazar
          </button>
        </div>
      ) : (
        <input type="hidden" name="estado" value={solicitud.estado} />
      )}
      <label className="admin-planes__campo">
        Nota interna
        <textarea name="nota" defaultValue={solicitud.nota_interna || ""} maxLength={2000} rows={4} />
      </label>
      {abierta ? null : (
        <button className="admin-dash__actualizar" type="submit" disabled={pendiente}>
          Guardar solicitud
        </button>
      )}
      {abierta ? (
        <button className="admin-dash__actualizar" type="submit" name="estado" value={solicitud.estado} disabled={pendiente}>
          Guardar nota
        </button>
      ) : null}
      <Aviso estado={estado} />
    </form>
  );
}

export function FormularioCampana({ campana, comercios }) {
  const [estado, accion, pendiente] = useActionState(guardarCampana, null);
  const valor = campana || {};
  const iniciales = Array.isArray(valor.segmentos) && valor.segmentos.length ? valor.segmentos : ["gratuito", "plus", "licencia"];
  const [tipo, setTipo] = useState(valor.tipo || "comercial");
  const [formato, setFormato] = useState(valor.formato || "banner");
  const [ubicacion, setUbicacion] = useState(valor.ubicacion || "listado_cultivos");
  const [comercio, setComercio] = useState(valor.comercio_id || "");
  const [inicio, setInicio] = useState(String(valor.inicio || "").slice(0, 10));
  const [fin, setFin] = useState(String(valor.fin || "").slice(0, 10));
  const [upsell, setUpsell] = useState(valor.es_upsell_plus === true);
  const [anunciar, setAnunciar] = useState(valor.anunciar_futuros === true);
  const [titulo, setTitulo] = useState(valor.titulo || "");
  const [descripcion, setDescripcion] = useState(valor.descripcion || "");
  const [cta, setCta] = useState(valor.cta || "");
  const [enlace, setEnlace] = useState(valor.enlace || "");
  const [segmentos, setSegmentos] = useState(iniciales);
  const interna = tipo === "interna";
  const vista = {
    tipo,
    formato,
    titulo,
    descripcion,
    cta,
    enlace: upsell ? "/pagos/plus" : enlace,
    esUpsellPlus: interna && upsell,
    anunciarFuturos: anunciar,
    nombre: valor.nombre || titulo,
    bannerUrl: valor.pieza_url || "",
  };

  function cambiarSegmento(segmento, activo) {
    setSegmentos((actuales) => {
      const siguiente = activosSin(actuales, segmento, activo);
      return siguiente.length ? siguiente : actuales;
    });
  }

  return (
    <form className="admin-planes__filtros" action={accion}>
      {valor.id ? <input type="hidden" name="id" value={valor.id} /> : null}
      <label className="admin-planes__campo">
        Nombre interno
        <input name="nombre" defaultValue={valor.nombre || ""} required maxLength={120} />
      </label>
      <Selector
        id="campana-tipo"
        nombre="tipo"
        etiqueta="Tipo"
        valor={tipo}
        onChange={(siguiente) => setTipo(siguiente || "comercial")}
        opciones={[
          { valor: "comercial", etiqueta: "Campaña comercial" },
          { valor: "beneficio", etiqueta: "Beneficio de partner" },
          { valor: "interna", etiqueta: "Promoción interna" },
        ]}
      />
      <Selector
        id="campana-formato"
        nombre="formato"
        etiqueta="Formato de la ficha heredada"
        valor={ubicacion === "listado_cultivos" ? "banner" : formato}
        onChange={(siguiente) => setFormato(siguiente || "banner")}
        opciones={[
          { valor: "banner", etiqueta: "Banner" },
          { valor: "modal", etiqueta: "Ventana", deshabilitado: ubicacion === "listado_cultivos" },
        ]}
      />
      <div>
        <Selector
          id="campana-ubicacion"
          nombre="ubicacion"
          etiqueta="Ubicación de la ficha heredada"
          valor={ubicacion}
          onChange={(siguiente) => {
            const valorUbicacion = siguiente || "listado_cultivos";
            setUbicacion(valorUbicacion);
            if (valorUbicacion === "listado_cultivos") setFormato("banner");
          }}
          opciones={[
            { valor: "listado_cultivos", etiqueta: "Listado de cultivos" },
            { valor: "inicio", etiqueta: "Inicio" },
          ]}
        />
        <p className="admin-dash__detalle">Inicio aparece en la portada. Listado de cultivos aparece entre los cultivos. Las piezas de abajo pueden sumar el menú Más y la pantalla completa.</p>
      </div>
      {interna ? null : (
        <Selector
          id="campana-comercio"
          nombre="comercio"
          etiqueta="Comercio"
          valor={comercio}
          onChange={(siguiente) => setComercio(siguiente || "")}
          placeholder="Elegir"
          requerido
          opciones={comercios.map((item) => ({ valor: item.id, etiqueta: item.nombre }))}
        />
      )}
      <fieldset className="admin-planes__campo">
        <legend>A quién se muestra</legend>
        {SEGMENTOS_PROMOCION.map((segmento) => (
          <label key={segmento}>
            <input
              type="checkbox"
              name="segmento"
              value={segmento}
              checked={segmentos.includes(segmento) && !(upsell && segmento === "plus")}
              disabled={upsell && segmento === "plus"}
              onChange={(evento) => cambiarSegmento(segmento, evento.target.checked)}
            />
            {segmento === "gratuito" ? " Gratuito" : segmento === "plus" ? " Plus" : " Pago único por cultivo"}
          </label>
        ))}
      </fieldset>
      <label className="admin-planes__campo">
        Título
        <input name="titulo" value={titulo} onChange={(evento) => setTitulo(evento.target.value)} maxLength={80} required={interna} />
      </label>
      <label className="admin-planes__campo">
        Descripción
        <textarea name="descripcion" value={descripcion} onChange={(evento) => setDescripcion(evento.target.value)} maxLength={400} rows={3} />
      </label>
      <label className="admin-planes__campo">
        Texto del botón
        <input name="cta" value={cta} onChange={(evento) => setCta(evento.target.value)} maxLength={40} required={interna} />
      </label>
      <label className="admin-planes__campo">
        Imagen heredada, opcional
        <input name="pieza" defaultValue={valor.pieza_url || ""} maxLength={500} />
        <p className="admin-dash__detalle">Solo si esta campaña también usa el banner anterior. Una campaña exclusiva de pantalla completa no necesita esta imagen.</p>
      </label>
      <label className="admin-planes__campo">
        Destino
        <input
          name="enlace"
          value={upsell ? "/pagos/plus" : enlace}
          onChange={(evento) => setEnlace(evento.target.value)}
          maxLength={500}
          readOnly={upsell}
        />
      </label>
      <SelectorFecha
        id="campana-inicio"
        etiqueta="Inicio"
        nombre="inicio"
        valor={inicio}
        onChange={setInicio}
      />
      <SelectorFecha
        id="campana-fin"
        etiqueta="Fin"
        nombre="fin"
        valor={fin}
        onChange={setFin}
        fechaMinima={inicio}
      />
      <label className="admin-planes__campo">
        Prioridad
        <input name="prioridad" type="number" min="0" max="100" defaultValue={valor.prioridad ?? 0} />
      </label>
      <label className="admin-planes__campo">
        Espera extra, en días
        <input name="frecuencia" type="number" min="0" max="366" defaultValue={valor.frecuencia_dias ?? 0} />
      </label>
      {interna ? (
        <label className="admin-planes__campo">
          <input
            type="checkbox"
            name="es_upsell_plus"
            value="si"
            checked={upsell}
            onChange={(evento) => {
              const activo = evento.target.checked;
              setUpsell(activo);
              if (activo) {
                setSegmentos((actuales) => {
                  const sinPlus = actuales.filter((item) => item !== "plus");
                  return sinPlus.length ? sinPlus : ["gratuito"];
                });
              }
            }}
          />
          Oferta para contratar Plus
        </label>
      ) : null}
      {interna ? (
        <label className="admin-planes__campo">
          <input type="checkbox" name="anunciar_futuros" value="si" checked={anunciar} onChange={(evento) => setAnunciar(evento.target.checked)} />
          Anunciar beneficios que todavía no están disponibles
        </label>
      ) : null}
      <p className="admin-dash__aclaracion">
        Se guarda en borrador y no se publica. Una comercial o un beneficio solo puede activarse con comercio aprobado, vigente y en plan Visibilidad o Inteligente. Una interna no lleva comercio. La ventana de Inicio espera al menos 7 días en gratuito y 30 en Plus. La pantalla completa espera 7 días por cuenta; si este número es mayor, esa campaña espera esos días. No prometas una experiencia sin anuncios.
      </p>
      <VistaPreviaPromocion campana={vista} />
      <button className="admin-dash__actualizar" type="submit" disabled={pendiente}>
        {valor.id ? "Guardar campaña" : "Crear borrador"}
      </button>
      <Aviso estado={estado} />
    </form>
  );
}

function activosSin(actuales, segmento, activo) {
  if (activo) return actuales.includes(segmento) ? actuales : [...actuales, segmento];
  return actuales.filter((item) => item !== segmento);
}

const SIGUIENTES = {
  borrador: ["programada", "activa"],
  programada: ["borrador", "activa", "pausada", "finalizada"],
  activa: ["pausada", "finalizada"],
  pausada: ["activa", "finalizada"],
  finalizada: [],
};

export function BotonesCampana({ id, estadoActual }) {
  const [estado, accion, pendiente] = useActionState(cambiarEstadoCampana, null);
  const opciones = SIGUIENTES[estadoActual] || [];
  if (!opciones.length) return <p className="admin-dash__aclaracion">Esta campaña está finalizada.</p>;
  return (
    <form action={accion}>
      <input type="hidden" name="id" value={id} />
      {opciones.map((valor) => (
        <button key={valor} className="admin-dash__actualizar" type="submit" name="estado" value={valor} disabled={pendiente}>
          {valor === "activa" ? "Activar" : valor === "pausada" ? "Pausar" : valor === "finalizada" ? "Finalizar" : valor === "borrador" ? "Volver a borrador" : "Programar"}
        </button>
      ))}
      <Aviso estado={estado} />
    </form>
  );
}
