import Link from "next/link";
import { GraficoPublicidad } from "@/componentes/admin/grafico-publicidad";
import { NavegacionSecundaria } from "@/componentes/admin/navegacion-secundaria";
import { textoDia, textoEntero, textoInstante } from "@/componentes/admin/formato-dashboard";
import { etiquetaUbicacion } from "@/lib/promociones";

const NAV = [
  { href: "/admin/partners", titulo: "Resumen" },
  { href: "/admin/partners/comercios", titulo: "Comercios" },
  { href: "/admin/partners/solicitudes", titulo: "Solicitudes" },
  { href: "/admin/partners/campanas", titulo: "Campañas" },
];

export function MarcoPartners({ titulo, intro, aviso, children }) {
  return (
    <section className="admin-dash admin-planes">
      <header className="admin-dash__cabecera">
        <p className="admin-estado__etiqueta">Administración</p>
        <h1>{titulo}</h1>
        <p className="admin-dash__aclaracion">{intro}</p>
        <NavegacionSecundaria enlaces={NAV} etiqueta="Secciones de partners" />
      </header>
      {aviso ? (
        <p className="admin-dash__aviso admin-dash__aviso--bloque" role="alert">
          {aviso}
        </p>
      ) : null}
      {children}
    </section>
  );
}

export function AvisoPartners(resultado) {
  if (!resultado || resultado.estado === "listo") return null;
  if (resultado.estado === "denegado") return "No tenés permiso para ver partners.";
  return resultado.error || "No pudimos leer partners. No se muestran cifras parciales.";
}

function Cifra({ etiqueta, valor, detalle }) {
  return (
    <article className="admin-dash__tarjeta">
      <h2>{etiqueta}</h2>
      <p className="admin-dash__valor">{valor}</p>
      {detalle ? <p className="admin-dash__detalle">{detalle}</p> : null}
    </article>
  );
}

function textoCtr(impresiones, clics) {
  if (!impresiones) return "Sin impresiones";
  return `CTR ${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format((clics / impresiones) * 100)} %`;
}

export function ResumenPartners({ resumen }) {
  const vacio = resumen.comercios === 0 && resumen.solicitudes === 0 && resumen.impresiones === 0;
  return (
    <>
      {vacio ? <p className="admin-dash__aclaracion">Todavía no hay comercios, solicitudes ni mediciones.</p> : null}
      <div className="admin-dash__grilla">
        <Cifra etiqueta="Comercios" valor={textoEntero(resumen.comercios)} detalle={`${textoEntero(resumen.aprobados)} aprobados, ${textoEntero(resumen.pendientes)} pendientes, ${textoEntero(resumen.rechazados)} rechazados`} />
        <Cifra etiqueta="Activos y vigentes" valor={textoEntero(resumen.activos)} detalle="Aprobados, activos y dentro de la fecha" />
        <Cifra etiqueta="Solicitudes" valor={textoEntero(resumen.solicitudes)} detalle={`${textoEntero(resumen.solicitudes_recibidas)} sin revisar`} />
        <Cifra etiqueta="Campañas activas" valor={textoEntero(resumen.campanas_activas)} detalle={`${textoEntero(resumen.campanas_finalizadas)} finalizadas, ${textoEntero(resumen.campanas_borrador)} en borrador`} />
        <Cifra etiqueta="Impresiones del período" valor={textoEntero(resumen.impresiones)} detalle="Vistas reales de una pieza. No son personas distintas." />
        <Cifra etiqueta="Clics del período" valor={textoEntero(resumen.clics)} detalle={textoCtr(resumen.impresiones, resumen.clics)} />
      </div>
      <h2>Evolución</h2>
      <GraficoPublicidad serie={resumen.serie} />
      {resumen.serie?.some((punto) => punto.impresiones || punto.clics) ? null : (
        <p className="admin-dash__aclaracion">Todavía no hay impresiones ni clics en este período.</p>
      )}
      <h2>Rendimiento por ubicación</h2>
      <TablaUbicaciones filas={resumen.por_ubicacion} />
      <p className="admin-dash__aclaracion">
        Una impresión cuenta cuando la pieza se muestra de verdad. Cerrar una pantalla completa no es un clic. El clic es el toque en el destino del comercio. Flora no muestra publicidad.
      </p>
    </>
  );
}

function TablaAdmin({ children }) {
  return (
    <div className="admin-planes__tabla-marco">
      <table className="admin-planes__tabla">{children}</table>
    </div>
  );
}

function TablaUbicaciones({ filas }) {
  if (!filas?.length) return <p className="admin-dash__aclaracion">Todavía no hay mediciones por ubicación.</p>;
  return (
    <TablaAdmin>
      <thead>
        <tr>
          <th>Ubicación</th>
          <th>Impresiones</th>
          <th>Clics</th>
          <th>CTR</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((fila) => (
          <tr key={fila.ubicacion}>
            <td>{etiquetaUbicacion(fila.ubicacion)}</td>
            <td>{textoEntero(fila.impresiones)}</td>
            <td>{textoEntero(fila.clics)}</td>
            <td>{textoCtr(fila.impresiones, fila.clics)}</td>
          </tr>
        ))}
      </tbody>
    </TablaAdmin>
  );
}

export function NotaMetricas(resultado) {
  if (resultado?.estado === "listo") return null;
  if (resultado?.estado === "migracion") {
    return <p className="admin-dash__aclaracion">Las métricas por pieza aparecen al aplicar supabase/publicidad-final.sql.</p>;
  }
  return <p className="admin-dash__aclaracion">Todavía no se pueden leer estas métricas.</p>;
}

export function MetricasCampana({ metricas, vistas = [] }) {
  const vistasPorId = new Map(vistas.map((pieza) => [pieza.id, pieza.vista]));
  const enPiezas = metricas.piezas.reduce((total, pieza) => total + pieza.impresiones, 0);
  const anteriores = metricas.impresiones - enPiezas;
  return (
    <section>
      <h2>Rendimiento de la campaña</h2>
      <p>
        Impresiones {textoEntero(metricas.impresiones)}. Clics {textoEntero(metricas.clics)}. {textoCtr(metricas.impresiones, metricas.clics)}.
      </p>
      {metricas.piezas.length ? (
        <ul className="admin-dash__lista">
          {metricas.piezas.map((pieza, indice) => (
            <li key={pieza.id}>
              {vistasPorId.get(pieza.id) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={vistasPorId.get(pieza.id)} alt="" width="72" height="40" style={{ objectFit: "contain" }} />
              ) : null}
              {" "}
              {pieza.retirada ? "Pieza retirada" : (pieza.textoAlt || `${etiquetaUbicacion(pieza.ubicacion)} ${indice + 1}`)}
              {pieza.ubicacion ? ` · ${etiquetaUbicacion(pieza.ubicacion)}` : ""}
              {pieza.retirada ? "" : ` · ${pieza.activa ? "Activa" : "Pausada"}`}
              {` · ${textoEntero(pieza.impresiones)} impresiones · ${textoEntero(pieza.clics)} clics · ${textoCtr(pieza.impresiones, pieza.clics)}`}
            </li>
          ))}
        </ul>
      ) : (
        <p className="admin-dash__aclaracion">Esta campaña todavía no tiene piezas medidas.</p>
      )}
      {anteriores > 0 ? (
        <p className="admin-dash__aclaracion">
          Mediciones anteriores, sin una pieza asociada: {textoEntero(anteriores)} impresiones. Siguen en el total de la campaña.
        </p>
      ) : null}
    </section>
  );
}

export function MetricasComercio({ metricas }) {
  return (
    <section>
      <h2>Publicidad del comercio</h2>
      <p>
        Impresiones {textoEntero(metricas.impresiones)}. Clics {textoEntero(metricas.clics)}. {textoCtr(metricas.impresiones, metricas.clics)}.
      </p>
      <h3>Por campaña</h3>
      {metricas.campanas.length ? (
        <ul>
          {metricas.campanas.map((campana) => (
            <li key={campana.id}>
              <Link href={`/admin/partners/campanas/${campana.id}`}>{campana.nombre}</Link>
              {` · ${campana.estado} · ${textoEntero(campana.impresiones)} impresiones · ${textoEntero(campana.clics)} clics · ${textoCtr(campana.impresiones, campana.clics)}`}
            </li>
          ))}
        </ul>
      ) : (
        <p className="admin-dash__aclaracion">Este comercio todavía no tiene campañas.</p>
      )}
      <h3>Por ubicación</h3>
      <TablaUbicaciones filas={metricas.porUbicacion} />
    </section>
  );
}

export function TablaComercios({ filas }) {
  if (!filas.length) return <p className="admin-dash__aclaracion">No hay comercios para este filtro.</p>;
  return (
    <TablaAdmin>
      <thead>
        <tr>
          <th>Comercio</th>
          <th>Plan</th>
          <th>Revisión</th>
          <th>Activo</th>
          <th>Vigencia</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((fila) => (
          <tr key={fila.id}>
            <td>
              <Link href={`/admin/partners/comercios/${fila.id}`}>{fila.nombre}</Link>
              <p className="admin-dash__detalle">{fila.rubro || "Sin rubro"}</p>
            </td>
            <td>{fila.plan}</td>
            <td>{fila.estado_revision}</td>
            <td>{fila.activo ? "Sí" : "No"}</td>
            <td>
              {textoDia(String(fila.fecha_inicio).slice(0, 10))}
              {fila.fecha_fin ? ` – ${textoDia(String(fila.fecha_fin).slice(0, 10))}` : ""}
            </td>
          </tr>
        ))}
      </tbody>
    </TablaAdmin>
  );
}

export function TablaSolicitudes({ filas }) {
  if (!filas.length) return <p className="admin-dash__aclaracion">No hay solicitudes para este filtro.</p>;
  return (
    <TablaAdmin>
      <thead>
        <tr>
          <th>Comercio</th>
          <th>Contacto</th>
          <th>Estado</th>
          <th>Recibida</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((fila) => (
          <tr key={fila.id}>
            <td>
              <Link href={`/admin/partners/solicitudes/${fila.id}`}>{fila.comercio}</Link>
              <p className="admin-dash__detalle">{fila.resumen || "Sin mensaje"}</p>
            </td>
            <td>{fila.correo}</td>
            <td>{fila.estado}</td>
            <td>{textoInstante(fila.recibida_en)}</td>
          </tr>
        ))}
      </tbody>
    </TablaAdmin>
  );
}

function textoVigencia(fila) {
  const inicio = fila.inicio ? textoDia(String(fila.inicio).slice(0, 10)) : "";
  const fin = fila.fin ? textoDia(String(fila.fin).slice(0, 10)) : "";
  if (inicio && fin) return `${inicio} – ${fin}`;
  if (inicio) return `Desde ${inicio}`;
  return "Sin fechas";
}

function textoUbicaciones(fila) {
  const lista = Array.isArray(fila.ubicaciones) && fila.ubicaciones.length ? fila.ubicaciones : [fila.ubicacion];
  return lista.filter(Boolean).map((ubicacion) => etiquetaUbicacion(ubicacion)).join(", ") || "Sin ubicación";
}

function textoEstadoCampana(estado) {
  switch (estado) {
    case "borrador":
      return "Borrador";
    case "programada":
      return "Programada";
    case "activa":
      return "Activa";
    case "pausada":
      return "Pausada";
    case "finalizada":
      return "Finalizada";
    default:
      return estado || "Estado";
  }
}

export function TablaCampanas({ filas }) {
  if (!filas.length) return <p className="admin-dash__aclaracion">No hay campañas para este filtro.</p>;
  return (
    <TablaAdmin>
      <thead>
        <tr>
          <th>Campaña</th>
          <th>Comercio</th>
          <th>Miniatura</th>
          <th>Estado</th>
          <th>Vigencia</th>
          <th>Ubicaciones</th>
          <th>Impresiones</th>
          <th>Clics</th>
          <th>Acciones</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((fila) => (
          <tr key={fila.id}>
            <td>
              <Link href={`/admin/partners/campanas/${fila.id}`}>{fila.nombre}</Link>
            </td>
            <td>{fila.comercio || "ENFLORA"}</td>
            <td>
              {fila.miniatura ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="campana-lista__miniatura" src={fila.miniatura} alt="" />
              ) : (
                "—"
              )}
            </td>
            <td>{textoEstadoCampana(fila.estado)}</td>
            <td>{textoVigencia(fila)}</td>
            <td>{textoUbicaciones(fila)}</td>
            <td>{textoEntero(fila.impresiones)}</td>
            <td>{textoEntero(fila.clics)}</td>
            <td>
              <div className="campana-lista__acciones">
                <Link href={`/admin/partners/campanas/${fila.id}`}>Editar</Link>
                {fila.estado === "borrador" || fila.estado === "programada" || fila.estado === "pausada" ? (
                  <Link href={`/admin/partners/campanas/${fila.id}?paso=3`}>Publicar</Link>
                ) : null}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </TablaAdmin>
  );
}

export function PaginacionPartners({ anterior, siguiente }) {
  return (
    <p>
      {anterior ? <Link href={anterior}>Anterior</Link> : null} {siguiente ? <Link href={siguiente}>Siguiente</Link> : null}
    </p>
  );
}
