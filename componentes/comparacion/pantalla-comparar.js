"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight } from "lucide-react";
import { Boton } from "@/componentes/boton";
import { Selector } from "@/componentes/selector";
import {
  completarParDemoComparacion,
  diferenciaNumerica,
  proporcionBarra,
  resumenComparacion,
  SIN_DATOS,
  textoIndicador,
} from "@/lib/comparacion-cultivos";
import { formatearFecha } from "@/lib/etapas";

function BarraComparativa({ etiqueta, valorA, valorB, unidad, destacado = false }) {
  const maximo = Math.max(valorA ?? 0, valorB ?? 0);
  const anchoA = proporcionBarra(valorA, maximo);
  const anchoB = proporcionBarra(valorB, maximo);
  const diff = diferenciaNumerica(valorA, valorB);

  return (
    <article className={`comparacion__indicador${destacado ? " comparacion__indicador--destacado" : ""}`}>
      <header className="comparacion__indicador-cabecera">
        <h3>{etiqueta}</h3>
        {diff.absoluta != null ? (
          <p className="comparacion__diff">
            {diff.absoluta === 0
              ? "Iguales"
              : `${diff.absoluta > 0 ? "+" : "−"}${textoIndicador(Math.abs(diff.absoluta), unidad)}`}
            {diff.porcentual != null ? ` · ${diff.porcentual > 0 ? "+" : ""}${String(diff.porcentual).replace(".", ",")}%` : ""}
          </p>
        ) : (
          <p className="comparacion__diff">{SIN_DATOS}</p>
        )}
      </header>
      <div className="comparacion__lado">
        <span className="comparacion__punto comparacion__punto--a" />
        <div className="comparacion__barra-pista">
          <span className="comparacion__barra comparacion__barra--a" style={{ width: `${anchoA}%` }} />
        </div>
        <strong>{textoIndicador(valorA, unidad)}</strong>
      </div>
      <div className="comparacion__lado">
        <span className="comparacion__punto comparacion__punto--b" />
        <div className="comparacion__barra-pista">
          <span className="comparacion__barra comparacion__barra--b" style={{ width: `${anchoB}%` }} />
        </div>
        <strong>{textoIndicador(valorB, unidad)}</strong>
      </div>
    </article>
  );
}

function TarjetaCultivo({ cultivo, lado }) {
  if (!cultivo) {
    return (
      <article className={`comparacion__tarjeta comparacion__tarjeta--${lado}`}>
        <p>Elegí un cultivo terminado.</p>
      </article>
    );
  }

  return (
    <article className={`comparacion__tarjeta comparacion__tarjeta--${lado}`}>
      <p className="comparacion__lado-etiqueta">{lado === "a" ? "Primer cultivo" : "Segundo cultivo"}</p>
      <h2>{cultivo.nombreUnidad || "Unidad"}</h2>
      <p>{cultivo.nombreEspacio || SIN_DATOS}</p>
      <dl>
        <div>
          <dt>Método</dt>
          <dd>{cultivo.metodos || SIN_DATOS}</dd>
        </div>
        <div>
          <dt>Genéticas</dt>
          <dd>{cultivo.geneticas || SIN_DATOS}</dd>
        </div>
        <div>
          <dt>Período</dt>
          <dd>
            {cultivo.fechaInicio ? formatearFecha(cultivo.fechaInicio) : SIN_DATOS}
            {" → "}
            {cultivo.fechaFin ? formatearFecha(cultivo.fechaFin) : SIN_DATOS}
          </dd>
        </div>
      </dl>
    </article>
  );
}

function SelectorCultivo({ id, etiqueta, valor, opciones, excluir, onChange }) {
  return (
    <Selector
      id={id}
      className="comparacion__selector"
      etiqueta={etiqueta}
      valor={valor}
      placeholder="Seleccionar"
      onChange={onChange}
      opciones={opciones.map((opcion) => ({
        valor: opcion.id,
        etiqueta: opcion.nombreUnidad || "Unidad",
        deshabilitado: opcion.id === excluir,
      }))}
    />
  );
}

export function PantallaComparar({
  cultivos = [],
  cultivoA = null,
  cultivoB = null,
  idA = "",
  idB = "",
  esquemaAusente = false,
  error = "",
}) {
  const router = useRouter();
  const [cultivoAVista, cultivoBVista] = useMemo(
    () => completarParDemoComparacion(cultivoA, cultivoB),
    [cultivoA, cultivoB]
  );

  const etapas = useMemo(() => {
    const mapa = new Map();
    for (const item of cultivoA?.etapas || []) mapa.set(item.etapa, { etiqueta: item.etiqueta, a: item.dias, b: null });
    for (const item of cultivoB?.etapas || []) {
      const actual = mapa.get(item.etapa) || { etiqueta: item.etiqueta, a: null, b: null };
      actual.b = item.dias;
      mapa.set(item.etapa, actual);
    }
    return [...mapa.values()];
  }, [cultivoA, cultivoB]);

  function actualizar(siguienteA, siguienteB) {
    const params = new URLSearchParams();
    if (siguienteA) params.set("a", siguienteA);
    if (siguienteB) params.set("b", siguienteB);
    const consulta = params.toString();
    router.replace(consulta ? `/cultivos/comparar?${consulta}` : "/cultivos/comparar");
  }

  if (esquemaAusente) {
    return (
      <div className="comparacion__vacio">
        <p>Para comparar cultivos terminados hace falta aplicar la actualización de la base.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="comparacion__vacio" role="alert">
        <p>{error}</p>
      </div>
    );
  }

  if (cultivos.length < 2) {
    return (
      <div className="comparacion__vacio">
        <p>Todavía no hay dos cultivos terminados para comparar.</p>
        <p>
          Finalizá las plantas de al menos dos cultivos. Cuando una unidad queda sin plantas activas, ese
          seguimiento queda disponible acá, aunque todavía no hayas cargado la producción.
        </p>
      </div>
    );
  }

  return (
    <div className="comparacion">
      <div className="comparacion__selectores">
        <SelectorCultivo
          id="cultivo-a"
          etiqueta="Primer cultivo"
          valor={idA}
          opciones={cultivos}
          excluir={idB}
          onChange={(valor) => actualizar(valor, idB)}
        />
        <SelectorCultivo
          id="cultivo-b"
          etiqueta="Segundo cultivo"
          valor={idB}
          opciones={cultivos}
          excluir={idA}
          onChange={(valor) => actualizar(idA, valor)}
        />
        <Boton
          type="button"
          variante="secundario"
          className="comparacion__intercambiar"
          disabled={!idA || !idB}
          onClick={() => actualizar(idB, idA)}
        >
          <ArrowLeftRight aria-hidden="true" />
          Intercambiar
        </Boton>
      </div>

      <div className="comparacion__tarjetas">
        <TarjetaCultivo cultivo={cultivoA} lado="a" />
        <TarjetaCultivo cultivo={cultivoB} lado="b" />
      </div>

      {cultivoAVista && cultivoBVista ? (
        <>
          <p className="comparacion__resumen">{resumenComparacion(cultivoAVista, cultivoBVista)}</p>

          <section className="comparacion__bloque">
            <h2>Resultados principales</h2>
            <BarraComparativa
              etiqueta="Producción final"
              valorA={cultivoAVista.produccionGramos}
              valorB={cultivoBVista.produccionGramos}
              unidad="g"
              destacado
            />
            <BarraComparativa
              etiqueta="Duración"
              valorA={cultivoAVista.duracionDias}
              valorB={cultivoBVista.duracionDias}
              unidad="días"
              destacado
            />
            <BarraComparativa
              etiqueta="Riegos registrados"
              valorA={cultivoAVista.riegos}
              valorB={cultivoBVista.riegos}
              unidad=""
              destacado
            />
          </section>

          <section className="comparacion__bloque">
            <h2>Seguimiento</h2>
            <BarraComparativa
              etiqueta="Plantas"
              valorA={cultivoAVista.cantidadPlantas}
              valorB={cultivoBVista.cantidadPlantas}
            />
            <BarraComparativa
              etiqueta="Promedio por planta"
              valorA={cultivoAVista.promedioPorPlanta}
              valorB={cultivoBVista.promedioPorPlanta}
              unidad="g"
            />
            <BarraComparativa
              etiqueta="Podas"
              valorA={cultivoAVista.podas}
              valorB={cultivoBVista.podas}
            />
            <BarraComparativa
              etiqueta="Registros"
              valorA={cultivoAVista.totalRegistros}
              valorB={cultivoBVista.totalRegistros}
            />
          </section>

          <section className="comparacion__bloque">
            <h2>Días por etapa</h2>
            {etapas.length ? (
              etapas.map((etapa) => (
                <BarraComparativa
                  key={etapa.etiqueta}
                  etiqueta={etapa.etiqueta}
                  valorA={etapa.a}
                  valorB={etapa.b}
                  unidad="días"
                />
              ))
            ) : (
              <p>{SIN_DATOS}</p>
            )}
          </section>
        </>
      ) : (
        <p className="comparacion__ayuda">Elegí dos cultivos distintos para ver la comparación.</p>
      )}
    </div>
  );
}
