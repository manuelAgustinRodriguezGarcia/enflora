import { notFound } from "next/navigation";
import { CrearNuevoCultivo } from "@/componentes/crear-nuevo-cultivo";
import { MenuAccionesTarjetaEspacio } from "@/componentes/espacios/menu-acciones-tarjeta-espacio";
import { ListaUnidadesEspacio } from "@/componentes/espacios/lista-unidades-espacio";
import { FabNuevoChatFlora } from "@/componentes/flora/fab-nuevo-chat-flora";
import { EnlaceVolver } from "@/componentes/enlace-volver";
import { InfoUnidades } from "@/componentes/info-unidades";
import { TransicionVista } from "@/componentes/transicion-vista";
import { firmarPortadas } from "@/lib/cargar-fotos";
import { listarUnidadesConPortada } from "@/lib/consultar-unidad";
import { armarGeneracionesEspacio } from "@/lib/generaciones-cultivo";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor } from "@/lib/supabase/servidor";
import { etiquetaTipoEspacio, ordenarUnidadesPorUltimoCierre, siguienteNumeroDeCiclo } from "@/lib/unidades";

async function asegurarCierresEspacio(supabase) {
  const { error } = await supabase.rpc("asegurar_cierres_cultivo");
  if (error) return false;
  return true;
}

async function leerCierresEspacio(supabase, espacioId) {
  const { data, error } = await supabase
    .from("cierres_cultivo")
    .select(
      "id, espacio_id, unidad_cultivo_id, nombre_unidad, tipo_unidad, tipo_personalizado, fecha_inicio, fecha_fin, produccion_gramos"
    )
    .eq("espacio_id", espacioId)
    .order("fecha_fin", { ascending: false, nullsFirst: false })
    .order("fecha_inicio", { ascending: false });
  if (error) return [];
  return data || [];
}

async function leerPlantasCierres(supabase, cierreIds) {
  const mapa = new Map();
  if (!cierreIds.length) return mapa;
  const { data, error } = await supabase
    .from("cierre_cultivo_plantas")
    .select("cierre_id, planta_id, nombre_planta, numero_planta")
    .in("cierre_id", cierreIds);
  if (error) return mapa;
  for (const fila of data || []) {
    const lista = mapa.get(fila.cierre_id) || [];
    lista.push(fila);
    mapa.set(fila.cierre_id, lista);
  }
  return mapa;
}

export default async function PaginaEspacio({ params }) {
  const { id } = await params;

  if (!configuracionLista()) {
    return (
      <section className="espacio">
        <div className="espacio__barra-superior">
          <EnlaceVolver href="/cultivos" etiqueta="Volver a espacios" />
          <InfoUnidades etiqueta="Unidad de cultivo" compacto />
        </div>
        <p>Falta la configuración de Supabase.</p>
      </section>
    );
  }

  const supabase = await crearClienteServidor();
  const { data: espacio, error: errorEspacio } = await supabase
    .from("espacios")
    .select("id, nombre, tipo")
    .eq("id", id)
    .maybeSingle();

  if (errorEspacio || !espacio) notFound();

  const unidadesRespuesta = await listarUnidadesConPortada(supabase, espacio.id);
  if (unidadesRespuesta.error) return <p>No se pudieron cargar las unidades.</p>;

  const lista = unidadesRespuesta.unidades || [];
  const portadas = await firmarPortadas(supabase, lista);
  const ids = lista.map((unidad) => unidad.id);
  let plantas = [];

  if (ids.length) {
    const { data, error: errorPlantas } = await supabase
      .from("plantas")
      .select("id, unidad_cultivo_id, estado, numero, fecha_inicio, fecha_creacion")
      .in("unidad_cultivo_id", ids);

    if (errorPlantas) return <p>No se pudieron cargar las plantas.</p>;
    plantas = data || [];
  }

  await asegurarCierresEspacio(supabase);
  const cierres = await leerCierresEspacio(supabase, espacio.id);
  const plantasPorCierre = await leerPlantasCierres(
    supabase,
    cierres.map((cierre) => cierre.id)
  );
  const { activas, finalizadas, reutilizables, plantasPorUnidad } = armarGeneracionesEspacio({
    espacioId: espacio.id,
    unidades: lista,
    plantas,
    cierres,
    plantasPorCierre,
  });

  const unidadesReutilizables = ordenarUnidadesPorUltimoCierre(reutilizables, cierres).map((unidad) => ({
    id: unidad.id,
    nombre: unidad.nombre,
    siguienteNumero: siguienteNumeroDeCiclo(plantasPorUnidad.get(unidad.id) || []),
  }));
  const metodosRespuesta = unidadesReutilizables.length
    ? await supabase.from("metodos_personalizados").select("nombre").order("nombre", { ascending: true })
    : { data: [], error: null };
  const metodosPersonalizados = metodosRespuesta.error
    ? []
    : (metodosRespuesta.data || []).map((metodo) => metodo.nombre);

  return (
    <TransicionVista>
      <section className="espacio espacio--detalle">
        <div className="espacio__barra-superior">
          <EnlaceVolver href="/cultivos" etiqueta="Volver a espacios" />
          <InfoUnidades etiqueta="Unidad de cultivo" compacto />
        </div>
        <header className="detalle-cabecera">
          <div className="detalle-cabecera__superior">
            <h1 className="detalle-cabecera__titulo">{espacio.nombre}</h1>
            <div className="detalle-cabecera__acciones">
              <MenuAccionesTarjetaEspacio espacioId={espacio.id} lado="bottom" />
            </div>
          </div>
          <div className="detalle-cabecera__fila">
            <span className={`detalle-cabecera__chip detalle-cabecera__chip--${espacio.tipo}`}>
              {etiquetaTipoEspacio(espacio.tipo)}
            </span>
          </div>
        </header>

        <section className="cultivos-seccion" aria-labelledby="cultivos-activos">
          <h2 id="cultivos-activos" className="cultivos-seccion__titulo">
            Cultivos activos
          </h2>
          {activas.length ? (
            <ListaUnidadesEspacio espacioId={espacio.id} tarjetas={activas} portadas={portadas} />
          ) : (
            <div className="vacio">
              <p>No hay cultivos activos en este espacio.</p>
              <CrearNuevoCultivo
                espacioId={espacio.id}
                unidadesReutilizables={unidadesReutilizables}
                metodosPersonalizados={metodosPersonalizados}
              />
            </div>
          )}
        </section>

        <section className="cultivos-seccion" aria-labelledby="cultivos-finalizados">
          <h2 id="cultivos-finalizados" className="cultivos-seccion__titulo">
            Cultivos finalizados
          </h2>
          {finalizadas.length ? (
            <ListaUnidadesEspacio espacioId={espacio.id} tarjetas={finalizadas} portadas={portadas} />
          ) : (
            <div className="vacio">
              <p>Todavía no hay cultivos finalizados.</p>
            </div>
          )}
        </section>

        {activas.length ? (
          <FabNuevoChatFlora
            href={`/cultivos/${espacio.id}/unidades/nueva`}
            ariaLabel="Agregar unidad"
          />
        ) : null}
      </section>
    </TransicionVista>
  );
}
