import { notFound, redirect } from "next/navigation";
import { CabeceraUnidad } from "@/componentes/cabecera-unidad";
import { BotonCompartirCultivo } from "@/componentes/compartir/modal-compartir-cultivo";
import { FormularioResultadoCultivo } from "@/componentes/comparacion/formulario-resultado-cultivo";
import { ResumenResultadoCultivo } from "@/componentes/comparacion/resumen-resultado-cultivo";
import { RecordarUnidadHistorial } from "@/componentes/recordar-unidad-historial";
import { EnlaceBoton } from "@/componentes/boton";
import { EnlaceVolver } from "@/componentes/enlace-volver";
import { IconoNavegacion } from "@/componentes/icono-navegacion";
import { GaleriaFotos } from "@/componentes/galeria-fotos";
import { ListaTareasPendientes } from "@/componentes/lista-tareas-pendientes";
import { cargarTareasPendientesUnidad } from "@/lib/cargar-tareas";
import { PanelAgregarPlanta } from "@/componentes/panel-agregar-planta";
import { SeleccionPlantasUnidad } from "@/componentes/seleccion-plantas-unidad";
import { TransicionVista } from "@/componentes/transicion-vista";
import { cargarFotosDeUnidad, firmarPortadas } from "@/lib/cargar-fotos";
import {
  cargarFechaUltimoRegistroCierre,
  cierreDeUnidadActual,
  leerCierreDeUnidad,
} from "@/lib/cargar-comparacion-cultivos";
import { inicioGeneracion } from "@/lib/compartir-cultivo";
import { consultarUnidad } from "@/lib/consultar-unidad";
import { fechaHoy, fechaMasTemprana } from "@/lib/etapas";
import {
  cierreTieneGeneracionPosterior,
  hrefFichaCultivo,
  leerCierreConsulta,
  plantasDeCierre,
  plantasDeGeneracionVigente,
  unidadConIdentidadDeCierre,
} from "@/lib/generaciones-cultivo";
import { hrefHistorial } from "@/lib/historial-registros";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";
import { siguienteNumeroDeCiclo } from "@/lib/unidades";

function resultadosPendientes(cierre) {
  if (!cierre) return false;
  return cierre.produccion_gramos == null && !String(cierre.observaciones || "").trim();
}

async function idsPlantasCerradas(supabase, plantaIds) {
  if (!plantaIds.length) return new Set();
  const { data } = await supabase.from("cierre_cultivo_plantas").select("planta_id").in("planta_id", plantaIds);
  return new Set((data || []).map((fila) => fila.planta_id).filter(Boolean));
}

export default async function PaginaUnidad({ params, searchParams }) {
  const { id, unidadId } = await params;
  const consulta = await searchParams;
  const cierrePedido = leerCierreConsulta(consulta?.cierre);

  if (!configuracionLista()) {
    return (
      <section className="espacio">
        <EnlaceVolver href={`/cultivos/${id}`} etiqueta="Volver al espacio" />
        <p>Falta la configuración de Supabase.</p>
      </section>
    );
  }

  const user = await obtenerSesionRapida();
  if (!user) redirect("/ingreso");

  const supabase = await crearClienteServidor();
  const lectura = await consultarUnidad(supabase, { unidadId, espacioId: id });
  if (lectura.error || !lectura.unidad) notFound();

  const unidad = lectura.unidad;

  const [plantasRespuesta, metodosRespuesta, espacioRespuesta, tareasRespuesta] = await Promise.all([
    supabase
      .from("plantas")
      .select("id, nombre, genetica, metodo, sustrato, etapa, fecha_inicio, fecha_creacion, estado, numero")
      .eq("unidad_cultivo_id", unidad.id)
      .order("numero", { ascending: true }),
    supabase.from("metodos_personalizados").select("nombre").order("nombre", { ascending: true }),
    supabase.from("espacios").select("tipo").eq("id", id).maybeSingle(),
    cargarTareasPendientesUnidad(supabase, unidad.id),
  ]);

  if (plantasRespuesta.error) return <p>No se pudieron cargar las plantas.</p>;
  if (metodosRespuesta.error) return <p>No se pudieron cargar los métodos.</p>;
  if (espacioRespuesta.error || !espacioRespuesta.data) notFound();

  const portadas = await firmarPortadas(supabase, [unidad], { conOriginal: true });
  const portadaFirmada = portadas.get(unidad.id);
  const portadaUrl = portadaFirmada?.portada || portadaFirmada?.miniatura || "";
  const tienePortada = Boolean(unidad.portada_ruta && unidad.portada_miniatura);

  await supabase.rpc("asegurar_cierre_unidad", { p_unidad_id: unidad.id });

  const lista = plantasRespuesta.data || [];
  const idsCerradas = await idsPlantasCerradas(
    supabase,
    lista.map((planta) => planta.id)
  );

  let cierreVista = null;
  let plantasVista = [];
  let cultivoActivo = false;
  let historialDesde = "";
  let historialHasta = "";

  if (cierrePedido) {
    const lecturaCierre = await leerCierreDeUnidad(supabase, user.id, unidad.id, cierrePedido);
    if (!lecturaCierre.cierre) notFound();
    cierreVista = lecturaCierre.cierre;
    plantasVista = plantasDeCierre(lista, lecturaCierre.plantas);
    historialDesde = cierreVista.fecha_inicio || "";
    historialHasta = cierreVista.fecha_fin || "";
  } else {
    const vigentes = plantasDeGeneracionVigente(lista, idsCerradas);
    const hayActivas = vigentes.some((planta) => planta.estado !== "finalizada");
    if (!hayActivas && vigentes.length && idsCerradas.size) {
      const cierreActual = await cierreDeUnidadActual(supabase, user.id, unidad.id);
      if (cierreActual.cierre?.id) {
        redirect(hrefFichaCultivo({ espacioId: unidad.espacio_id, unidadId: unidad.id, cierreId: cierreActual.cierre.id }));
      }
    }
    plantasVista = vigentes;
    cultivoActivo = hayActivas || lista.length === 0;
    historialDesde = inicioGeneracion(plantasVista);
    if (!hayActivas && vigentes.length) {
      const cierreActual = await cierreDeUnidadActual(supabase, user.id, unidad.id);
      cierreVista = cierreActual.cierre;
      historialHasta = cierreVista?.fecha_fin || "";
    }
  }

  if (plantasVista.length) {
    const { data: iniciosEtapa } = await supabase
      .from("historial_etapas")
      .select("fecha_inicio")
      .in(
        "planta_id",
        plantasVista.map((planta) => planta.id).filter(Boolean)
      );
    historialDesde =
      fechaMasTemprana([historialDesde, ...(iniciosEtapa || []).map((fila) => fila.fecha_inicio)]) || historialDesde;
  }

  const fotosRespuesta = await cargarFotosDeUnidad(supabase, unidad.id, {
    fechaInicio: historialDesde,
    fechaFin: historialHasta,
    plantas: plantasVista,
    unidadIdGeneracion: unidad.id,
  });

  const metodosPersonalizados = (metodosRespuesta.data || []).map((metodo) => metodo.nombre);
  const hoy = fechaHoy();
  let abiertas = [];

  if (plantasVista.length) {
    const historialRespuesta = await supabase
      .from("historial_etapas")
      .select("planta_id, etapa, fecha_inicio, fecha_fin")
      .in(
        "planta_id",
        plantasVista.map((planta) => planta.id).filter(Boolean)
      )
      .is("fecha_fin", null);
    if (!historialRespuesta.error) abiertas = historialRespuesta.data || [];
  }

  const inicioPorPlanta = Object.fromEntries(abiertas.map((fila) => [fila.planta_id, fila]));
  if (!cierreVista && !cultivoActivo) {
    const cierreActual = await cierreDeUnidadActual(supabase, user.id, unidad.id);
    cierreVista = cierreActual.cierre;
  }
  const fechaUltimoRegistro = cierreVista ? await cargarFechaUltimoRegistroCierre(supabase, cierreVista) : "";
  const pendientes = resultadosPendientes(cierreVista);
  const idsVista = new Set(plantasVista.map((planta) => planta.id).filter(Boolean));
  const tareasVista = (tareasRespuesta.tareas || []).filter((tarea) => {
    const idsTarea = tarea.planta_ids || [];
    if (!idsTarea.length) return cultivoActivo;
    return idsTarea.some((plantaId) => idsVista.has(plantaId));
  });
  const hrefHistorialCultivo = hrefHistorial({
    unidadId: unidad.id,
    desde: historialDesde,
    hasta: historialHasta,
  });
  const finalizado = Boolean(cierrePedido) || (!cultivoActivo && plantasVista.length > 0);
  let unidadVista = unidad;
  if (cierreVista?.id) {
    const { data: cierresUnidad } = await supabase
      .from("cierres_cultivo")
      .select("id, fecha_inicio, fecha_fin")
      .eq("unidad_cultivo_id", unidad.id);
    const hayPosterior = cierreTieneGeneracionPosterior(cierreVista, {
      cierresUnidad: cierresUnidad || [],
      hayActivas: lista.some((planta) => planta.estado !== "finalizada"),
    });
    unidadVista = unidadConIdentidadDeCierre(unidad, cierreVista, hayPosterior);
  }

  return (
    <TransicionVista>
      <section className="espacio espacio--unidad">
        <RecordarUnidadHistorial unidadId={unidad.id} />
        <EnlaceVolver href={`/cultivos/${unidad.espacio_id}`} etiqueta="Volver al espacio" />
        <CabeceraUnidad
          unidad={unidadVista}
          cierreId={cierreVista?.id || ""}
          espacioId={unidad.espacio_id}
          tipoEspacio={espacioRespuesta.data.tipo}
          cantidadPlantas={plantasVista.length}
          portadaUrl={portadaUrl}
          usuarioId={user.id}
          tienePortada={tienePortada}
          finalizado={finalizado}
          produccionGramos={
            cierreVista?.produccion_gramos == null ? null : Number(cierreVista.produccion_gramos)
          }
          permitirEliminar={!idsCerradas.size}
        />
        <div className="unidad__apoyo">
          <div className="compartir-unidad">
            <BotonCompartirCultivo unidadId={cierrePedido ? "" : unidad.id} cierreId={cierrePedido} />
          </div>
          {cultivoActivo ? <ListaTareasPendientes tareas={tareasVista} /> : null}
          {cultivoActivo && tareasRespuesta.error ? (
            <p className="galeria-fotos__vacio" role="alert">
              No se pudieron cargar las tareas pendientes.
            </p>
          ) : null}
          {cierreVista && pendientes ? (
            <FormularioResultadoCultivo
              cierreId={cierreVista.id}
              fechaInicio={cierreVista.fecha_inicio}
              fechaFin={cierreVista.fecha_fin || ""}
              fechaUltimoRegistro={fechaUltimoRegistro}
              produccionGramos={
                cierreVista.produccion_gramos == null ? null : Number(cierreVista.produccion_gramos)
              }
              observaciones={cierreVista.observaciones || ""}
              espacioId={unidad.espacio_id}
              unidadId={unidad.id}
            />
          ) : null}
          {cierreVista && !pendientes ? (
            <ResumenResultadoCultivo
              cierreId={cierreVista.id}
              fechaInicio={cierreVista.fecha_inicio || ""}
              fechaFin={cierreVista.fecha_fin || ""}
              produccionGramos={
                cierreVista.produccion_gramos == null ? null : Number(cierreVista.produccion_gramos)
              }
              observaciones={cierreVista.observaciones || ""}
              espacioId={unidad.espacio_id}
              unidadId={unidad.id}
            />
          ) : null}
        </div>
        <div className="unidad__principal">
          <SeleccionPlantasUnidad
            espacioId={unidad.espacio_id}
            unidadId={unidad.id}
            plantas={plantasVista}
            inicioPorPlanta={inicioPorPlanta}
            hoy={hoy}
            seleccionable={cultivoActivo}
            cierreId={cierrePedido}
          />
          {cultivoActivo ? (
            <PanelAgregarPlanta
              unidadId={unidad.id}
              siguienteNumero={siguienteNumeroDeCiclo(lista)}
              metodosPersonalizados={metodosPersonalizados}
            />
          ) : null}
          <EnlaceBoton
            href={hrefHistorialCultivo}
            variante="secundario"
            className="registros__historial boton--ancho"
          >
            <IconoNavegacion clave="historial" />
            Ver historial de registros
          </EnlaceBoton>
        </div>
        <GaleriaFotos
          fotos={fotosRespuesta.fotos}
          titulo="Fotos de la unidad"
          vacio="Todavía no hay fotos en los registros de esta unidad."
        />
        {fotosRespuesta.error ? (
          <p className="galeria-fotos__vacio" role="alert">
            No se pudieron cargar las fotos de la unidad.
          </p>
        ) : null}
      </section>
    </TransicionVista>
  );
}
