import { notFound } from "next/navigation";
import { EnlaceBoton } from "@/componentes/boton";
import { AdnCanabico } from "@/componentes/adn-canabico";
import { CambiarEtapa } from "@/componentes/cambiar-etapa";
import { EliminarPlanta } from "@/componentes/eliminar-planta";
import { EnlaceVolver } from "@/componentes/enlace-volver";
import { EtapaProgreso } from "@/componentes/etapa-progreso";
import { IconoHoja, IconoLapiz } from "@/componentes/iconos-ui";
import { IconoPreferencia } from "@/componentes/icono-preferencia";
import { IndicadorEtapa } from "@/componentes/indicador-etapa";
import { ListaEntrada } from "@/componentes/lista-entrada";
import { BotonReporteProblema } from "@/componentes/problemas/boton-reporte-problema";
import { TransicionVista } from "@/componentes/transicion-vista";
import {
  datosEtapaActual,
  esEtapa,
  fechaHoy,
  fechaInicioConEtapas,
  fechaInicioPlanta,
  formatearFecha,
  textosTarjetaHistorialEtapa,
} from "@/lib/etapas";
import { cargarArbolAdnCanabico } from "@/lib/cargar-adn-canabico";
import {
  cierreTieneGeneracionPosterior,
  hrefFichaCultivo,
  leerCierreConsulta,
  unidadConIdentidadDeCierre,
} from "@/lib/generaciones-cultivo";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

async function cierreDePlanta(supabase, plantaId) {
  const { data } = await supabase
    .from("cierre_cultivo_plantas")
    .select("cierre_id")
    .eq("planta_id", plantaId)
    .maybeSingle();
  return data?.cierre_id || "";
}

export default async function PaginaPlanta({ params, searchParams }) {
  const { id, unidadId, plantaId } = await params;
  const consulta = await searchParams;
  const cierrePedido = leerCierreConsulta(consulta?.cierre);

  if (!configuracionLista()) {
    return (
      <section className="espacio">
        <EnlaceVolver
          href={hrefFichaCultivo({ espacioId: id, unidadId, cierreId: cierrePedido })}
          etiqueta="Volver a la unidad"
        />
        <p>Falta la configuración de Supabase.</p>
      </section>
    );
  }

  const supabase = await crearClienteServidor();
  const { data: unidad, error: errorUnidad } = await supabase
    .from("unidades_cultivo")
    .select("id, nombre, espacio_id, espacios(nombre)")
    .eq("id", unidadId)
    .eq("espacio_id", id)
    .maybeSingle();

  if (errorUnidad || !unidad) notFound();

  const { data: planta, error: errorPlanta } = await supabase
    .from("plantas")
    .select(
      "id, nombre, genetica, metodo, sustrato, etapa, numero, fecha_inicio, fecha_creacion, estado, unidad_cultivo_id"
    )
    .eq("id", plantaId)
    .eq("unidad_cultivo_id", unidad.id)
    .maybeSingle();

  if (errorPlanta || !planta) notFound();

  const cierreId = cierrePedido || (await cierreDePlanta(supabase, planta.id));
  const hrefUnidad = hrefFichaCultivo({
    espacioId: unidad.espacio_id,
    unidadId: unidad.id,
    cierreId,
  });
  const plantaEnCierre = Boolean(cierreId);
  let unidadVista = unidad;
  if (cierreId) {
    const [{ data: cierre }, { data: plantasUnidad }, { data: cierresUnidad }] = await Promise.all([
      supabase
        .from("cierres_cultivo")
        .select("id, nombre_unidad, tipo_unidad, tipo_personalizado, fecha_inicio, fecha_fin")
        .eq("id", cierreId)
        .maybeSingle(),
      supabase.from("plantas").select("id, estado").eq("unidad_cultivo_id", unidad.id),
      supabase.from("cierres_cultivo").select("id, fecha_inicio, fecha_fin").eq("unidad_cultivo_id", unidad.id),
    ]);
    const hayPosterior = cierreTieneGeneracionPosterior(cierre, {
      cierresUnidad: cierresUnidad || [],
      hayActivas: (plantasUnidad || []).some((item) => item.estado !== "finalizada"),
    });
    unidadVista = unidadConIdentidadDeCierre(unidad, cierre, hayPosterior) || unidad;
  }

  const { data: historial, error: errorHistorial } = await supabase
    .from("historial_etapas")
    .select("id, etapa, fecha_inicio, fecha_fin")
    .eq("planta_id", planta.id)
    .order("fecha_inicio", { ascending: true })
    .order("fecha_creacion", { ascending: true });

  const espacioNombre = unidad.espacios?.nombre || "—";
  const hoy = fechaHoy();
  const datos = datosEtapaActual(planta.etapa, errorHistorial ? [] : historial, hoy);
  const puedeCambiarEtapa = planta.estado !== "finalizada" && planta.etapa !== "finalizado";
  const adn = await cargarArbolAdnCanabico(supabase, {
    ...planta,
    espacioNombre,
    unidadNombre: unidadVista.nombre,
    espacioId: unidad.espacio_id,
    unidadId: unidad.id,
  });

  return (
    <TransicionVista>
      <section className="espacio espacio--planta">
        <EnlaceVolver href={hrefUnidad} etiqueta="Volver a la unidad" />
        <div className="planta__principal">
          <header className="detalle-cabecera">
          <div className="detalle-cabecera__superior">
            <h1 className="detalle-cabecera__titulo">{planta.nombre}</h1>
            <div className="detalle-cabecera__acciones">
              <EnlaceBoton
                className="boton boton--secundario"
                href={`/cultivos/${unidad.espacio_id}/unidades/${unidad.id}/plantas/${planta.id}/esqueje${
                  cierreId ? `?cierre=${cierreId}` : ""
                }`}
              >
                <IconoHoja />
                Crear esqueje
              </EnlaceBoton>
              <EnlaceBoton
                className="boton boton--secundario boton--icono"
                href={`/cultivos/${unidad.espacio_id}/unidades/${unidad.id}/plantas/${planta.id}/editar${
                  cierreId ? `?cierre=${cierreId}` : ""
                }`}
                aria-label="Editar planta"
              >
                <IconoLapiz />
              </EnlaceBoton>
              {plantaEnCierre ? null : (
                <EliminarPlanta plantaId={planta.id} unidadId={unidad.id} espacioId={unidad.espacio_id} />
              )}
            </div>
          </div>
          <div className="tarjeta__metricas">
            <span className="tarjeta__dato">
              <span className="tarjeta__etiqueta">Genética</span>
              <span className="tarjeta__valor">{planta.genetica || "—"}</span>
            </span>
            <span className="tarjeta__dato">
              <span className="tarjeta__etiqueta">Método</span>
              <span className="tarjeta__valor">{planta.metodo || "—"}</span>
            </span>
            <span className="tarjeta__dato">
              <span className="tarjeta__etiqueta">Espacio - Unidad</span>
              <span className="tarjeta__valor">
                {espacioNombre} · {unidadVista.nombre}
              </span>
            </span>
            <span className="tarjeta__dato">
              <span className="tarjeta__etiqueta">Inicio</span>
              <span className="tarjeta__valor">
                {formatearFecha(fechaInicioConEtapas(fechaInicioPlanta(planta), historial || []))}
              </span>
            </span>
          </div>
        </header>
        <BotonReporteProblema
          className="detalle-cabecera__problema"
          origen="planta"
          unidadId={unidad.id}
          plantaIds={[planta.id]}
        >
          <IconoPreferencia clave="problema" />
          <span>Tengo un problema</span>
        </BotonReporteProblema>
        <EtapaProgreso
          etapa={datos.etapa}
          dia={datos.dia}
          inicio={datos.inicio ? formatearFecha(datos.inicio) : ""}
          plantaId={planta.id}
          unidadId={unidad.id}
          espacioId={unidad.espacio_id}
        />
        </div>
        <div className="planta__apoyo">
        <h2>Historial de etapas</h2>
        {errorHistorial ? <p>No se pudo cargar el historial de etapas.</p> : null}
        {!errorHistorial && (historial || []).length === 0 ? (
          <p>Esta planta no tiene historial de etapas.</p>
        ) : null}
        {!errorHistorial && historial?.length ? (
          <ListaEntrada>
            {historial.map((registro) => {
              const clase = esEtapa(registro.etapa)
                ? `tarjeta tarjeta--historial tarjeta--${registro.etapa}`
                : "tarjeta tarjeta--historial";
              const textos = textosTarjetaHistorialEtapa({
                etapa: registro.etapa,
                fechaInicio: registro.fecha_inicio,
                fechaFin: registro.fecha_fin,
                hoy,
              });
              return (
                <li className={clase} key={registro.id}>
                  <IndicadorEtapa etapa={registro.etapa} tamano="compacto" />
                  <div className="tarjeta__historial-derecha">
                    <span className="tarjeta__dias">{textos.principal}</span>
                    {textos.periodo ? <span className="tarjeta__meta">{textos.periodo}</span> : null}
                  </div>
                </li>
              );
            })}
          </ListaEntrada>
        ) : null}
        <AdnCanabico arbol={adn.arbol} />
        </div>
        {puedeCambiarEtapa ? (
          <div className="planta__acciones">
            <CambiarEtapa
              plantaId={planta.id}
              unidadId={unidad.id}
              espacioId={unidad.espacio_id}
              etapaActual={planta.etapa}
              fechaInicioEtapa={datos.inicio || ""}
            />
          </div>
        ) : null}
      </section>
    </TransicionVista>
  );
}
