import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PaginaHistorialCultivo } from "@/componentes/pagina-historial-cultivo";
import { TransicionVista } from "@/componentes/transicion-vista";
import { afirmarFiltrosHistorial, cargarRegistroPorId } from "@/lib/cargar-registros";
import { cargarHistorialVistaUnidad } from "@/lib/cargar-historial-vista";
import {
  COOKIE_UNIDAD_HISTORIAL,
  cierreQueCubreDia,
  diaArgentina,
  filtrosDesdeConsulta,
  hrefHistorial,
  hrefHistorialRegistro,
  registroDesdeConsulta,
  unidadInicialHistorial,
} from "@/lib/historial-registros";
import { agruparPlantasPorGenetica } from "@/lib/registros";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";

export const metadata = {
  title: "Historial",
};

function catalogoGeneticas(plantas, unidadId, activa) {
  const mapa = new Map();
  const alcance = unidadId
    ? plantas.filter((planta) => planta.unidad_cultivo_id === unidadId)
    : plantas;
  for (const grupo of agruparPlantasPorGenetica(alcance)) {
    mapa.set(grupo.clave, grupo.etiqueta);
  }
  if (activa && !mapa.has(activa)) mapa.set(activa, activa);
  return [...mapa.entries()]
    .map(([clave, etiqueta]) => ({ clave, etiqueta }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es"));
}

export default async function PaginaHistorial({ searchParams }) {
  const parametros = await searchParams;

  if (!configuracionLista()) {
    return (
      <section className="historial historial--vista-cultivo">
        <h1>Historial</h1>
        <p>Falta la configuración de Supabase.</p>
      </section>
    );
  }

  const user = await obtenerSesionRapida();
  if (!user) redirect("/ingreso");

  const supabase = await crearClienteServidor();
  const normalizado = filtrosDesdeConsulta(parametros);
  let filtros = !normalizado.error ? normalizado.filtros : null;
  const registroDestinoId = registroDesdeConsulta(parametros);
  let registroDestino = null;

  if (registroDestinoId) {
    const lecturaRegistro = await cargarRegistroPorId(supabase, registroDestinoId);
    registroDestino = lecturaRegistro.error ? null : lecturaRegistro.registro;
  }

  const [espaciosRespuesta, unidadesRespuesta, plantasRespuesta] = await Promise.all([
    supabase.from("espacios").select("id, nombre").order("nombre"),
    supabase.from("unidades_cultivo").select("id, nombre, espacio_id").order("numero"),
    supabase
      .from("plantas")
      .select("id, nombre, genetica, metodo, sustrato, etapa, fecha_inicio, estado, numero, unidad_cultivo_id")
      .order("numero"),
  ]);

  if (espaciosRespuesta.error || unidadesRespuesta.error || plantasRespuesta.error) {
    return (
      <TransicionVista>
        <section className="historial historial--vista-cultivo">
          <h1>Historial</h1>
          <p className="historial__error" role="alert">No se pudieron cargar los datos del historial.</p>
        </section>
      </TransicionVista>
    );
  }

  const espaciosPorId = new Map((espaciosRespuesta.data || []).map((item) => [item.id, item]));
  const unidades = (unidadesRespuesta.data || []).map((unidad) => ({
    id: unidad.id,
    nombre: unidad.nombre,
    espacioId: unidad.espacio_id,
    espacioNombre: espaciosPorId.get(unidad.espacio_id)?.nombre || "",
  }));
  const plantas = plantasRespuesta.data || [];

  let mensajeFiltro = normalizado.error;
  const unidadDelRegistro = registroDestino?.unidad_cultivo_id || "";

  if (!mensajeFiltro && filtros && registroDestinoId && unidadDelRegistro) {
    const unidadEnUrl = filtros.unidadId || "";
    if (unidadEnUrl !== unidadDelRegistro) {
      redirect(
        hrefHistorialRegistro({
          unidadId: unidadDelRegistro,
          registroId: registroDestinoId,
          desde: filtros.desde || "",
          hasta: filtros.hasta || "",
        }),
      );
    }
  }

  if (!mensajeFiltro && filtros && !filtros.unidadId && unidades.length > 0) {
    const almacen = await cookies();
    const recordada = almacen.get(COOKIE_UNIDAD_HISTORIAL)?.value || "";
    const unidadId = unidadInicialHistorial(unidades, recordada);
    if (unidadId) {
      redirect(
        registroDestinoId
          ? hrefHistorialRegistro({ unidadId, registroId: registroDestinoId })
          : hrefHistorial({ ...filtros, unidadId }),
      );
    }
  }

  let datosVista = null;
  let geneticas = [];

  if (!mensajeFiltro && filtros?.unidadId) {
    const propio = await afirmarFiltrosHistorial(supabase, filtros);
    if (propio.error) {
      mensajeFiltro = propio.error;
    } else if (filtros.sinContenido) {
      mensajeFiltro = "Elegí al menos un tipo de contenido para ver registros.";
    } else {
      const cargado = await cargarHistorialVistaUnidad(supabase, filtros, { registroId: registroDestinoId });
      if (cargado.error) {
        mensajeFiltro = cargado.error;
      } else {
        if (cargado.filtros) filtros = cargado.filtros;
        const encontrado = (cargado.registrosIniciales || []).some((item) => item.id === registroDestinoId);
        if (registroDestino && registroDestinoId && !encontrado && !filtros.hasta) {
          const diaRegistro = diaArgentina(registroDestino.fecha_evento);
          const inicioAlcance = String(filtros.desde || "").slice(0, 10);
          if (diaRegistro && inicioAlcance && diaRegistro < inicioAlcance) {
            const { data: cierresUnidad } = await supabase
              .from("cierres_cultivo")
              .select("id, fecha_inicio, fecha_fin")
              .eq("unidad_cultivo_id", filtros.unidadId);
            const cierre = cierreQueCubreDia(cierresUnidad, diaRegistro);
            if (cierre?.fecha_inicio || cierre?.fecha_fin) {
              redirect(
                hrefHistorialRegistro({
                  unidadId: filtros.unidadId,
                  registroId: registroDestinoId,
                  desde: cierre.fecha_inicio || "",
                  hasta: cierre.fecha_fin || "",
                }),
              );
            }
          }
        }
        geneticas = catalogoGeneticas(plantas, filtros.unidadId, filtros.genetica);
        datosVista = {
          unidad: cargado.unidad,
          espacioNombre: cargado.espacioNombre,
          plantas: cargado.plantas,
          historialBase: cargado.historial,
          registrosIniciales: cargado.registrosIniciales,
          hayMasDias: cargado.hayMasDias,
          cursorDias: cargado.cursorDias,
          resumen: cargado.resumen,
          portada: cargado.portada,
          etapas: cargado.etapas,
          etapasPorPlanta: cargado.etapasPorPlanta,
        };
      }
    }
  }

  return (
    <TransicionVista>
      <section className="historial historial--vista-cultivo">
        <header className="historial__cabecera">
          <h1>Historial</h1>
        </header>
        <PaginaHistorialCultivo
          unidades={unidades}
          filtros={filtros}
          mensajeFiltro={mensajeFiltro}
          datosVista={datosVista}
          geneticas={geneticas}
          registroDestinoId={registroDestino ? registroDestinoId : ""}
        />
      </section>
    </TransicionVista>
  );
}
