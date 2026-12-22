import { redirect } from "next/navigation";
import { EnlaceVolver } from "@/componentes/enlace-volver";
import { PantallaComparar } from "@/componentes/comparacion/pantalla-comparar";
import { TransicionVista } from "@/componentes/transicion-vista";
import { cargarComparacionCultivos } from "@/lib/cargar-comparacion-cultivos";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Comparar cultivos",
};

function textoParametro(valor) {
  if (Array.isArray(valor)) return String(valor[0] || "").trim();
  return String(valor || "").trim();
}

export default async function PaginaCompararCultivos({ searchParams }) {
  const parametros = await searchParams;
  const idA = textoParametro(parametros?.a);
  const idB = textoParametro(parametros?.b);

  if (!configuracionLista()) {
    return (
      <section className="espacio">
        <EnlaceVolver href="/cultivos" etiqueta="Volver a cultivos" />
        <h1>Comparar cultivos</h1>
        <p>Falta la configuración de Supabase.</p>
      </section>
    );
  }

  const user = await obtenerSesionRapida();
  if (!user) redirect("/ingreso");

  const supabase = await crearClienteServidor();
  const resultado = await cargarComparacionCultivos(supabase, user.id, idA, idB);

  return (
    <TransicionVista>
      <section className="espacio comparacion-pagina">
        <EnlaceVolver href="/cultivos" etiqueta="Volver a cultivos" />
        <h1>Comparar cultivos</h1>
        <PantallaComparar
          cultivos={resultado.cultivos}
          cultivoA={resultado.cultivoA}
          cultivoB={resultado.cultivoB}
          idA={resultado.cultivoA?.id || ""}
          idB={resultado.cultivoB?.id || ""}
          esquemaAusente={resultado.esquemaAusente}
          error={resultado.error}
        />
      </section>
    </TransicionVista>
  );
}
