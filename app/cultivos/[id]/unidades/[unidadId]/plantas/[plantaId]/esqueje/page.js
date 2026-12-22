import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { EnlaceVolver } from "@/componentes/enlace-volver";
import { FormularioEsqueje } from "@/componentes/formulario-esqueje";
import { TransicionVista } from "@/componentes/transicion-vista";
import { cargarEspaciosParaEsqueje } from "@/lib/cargar-adn-canabico";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor } from "@/lib/supabase/servidor";

export default async function PaginaCrearEsqueje({ params }) {
  const { id, unidadId, plantaId } = await params;

  if (!configuracionLista()) {
    return (
      <section className="espacio">
        <EnlaceVolver href={`/cultivos/${id}/unidades/${unidadId}/plantas/${plantaId}`} etiqueta="Volver a la planta" />
        <p>Falta la configuración de Supabase.</p>
      </section>
    );
  }

  const supabase = await crearClienteServidor();
  const { data: unidad } = await supabase
    .from("unidades_cultivo")
    .select("id, nombre, espacio_id, espacios(nombre)")
    .eq("id", unidadId)
    .eq("espacio_id", id)
    .maybeSingle();

  if (!unidad) notFound();

  const { data: planta } = await supabase
    .from("plantas")
    .select("id, nombre, genetica, unidad_cultivo_id")
    .eq("id", plantaId)
    .eq("unidad_cultivo_id", unidad.id)
    .maybeSingle();

  if (!planta) notFound();

  const plantaMadre = {
    ...planta,
    espacioNombre: unidad.espacios?.nombre || "",
    unidadNombre: unidad.nombre || "",
  };

  const listado = await cargarEspaciosParaEsqueje(supabase);

  return (
    <TransicionVista>
      <section className="espacio espacio--formulario">
        <EnlaceVolver
          href={`/cultivos/${unidad.espacio_id}/unidades/${unidad.id}/plantas/${planta.id}`}
          etiqueta="Volver a la planta"
        />
        <h1>Crear esqueje</h1>
        {listado.error ? <p>{listado.error}</p> : null}
        <FormularioEsqueje
          plantaMadre={plantaMadre}
          espacios={listado.espacios}
          unidades={listado.unidades}
          claveIdempotencia={randomUUID()}
        />
      </section>
    </TransicionVista>
  );
}
