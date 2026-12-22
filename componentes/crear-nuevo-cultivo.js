"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Aparecer } from "@/componentes/aparecer";
import { Boton, EnlaceBoton } from "@/componentes/boton";
import { FormularioPlanta } from "@/componentes/formulario-planta";
import { Selector } from "@/componentes/selector";

function EtiquetaCrearCultivo() {
  return (
    <>
      <Plus strokeWidth={2.25} aria-hidden="true" />
      Crear nuevo cultivo
    </>
  );
}

export function CrearNuevoCultivo({
  espacioId,
  unidadesReutilizables = [],
  metodosPersonalizados = [],
}) {
  const [paso, setPaso] = useState("inicio");
  const [unidadElegidaId, setUnidadElegidaId] = useState("");
  const puedeReutilizar = unidadesReutilizables.length > 0;
  const unidadElegida = unidadesReutilizables.find((unidad) => unidad.id === unidadElegidaId) || null;

  function volverAElegir() {
    setUnidadElegidaId("");
    setPaso("elegir");
  }

  if (!puedeReutilizar) {
    return (
      <div className="crear-cultivo">
        <EnlaceBoton href={`/cultivos/${espacioId}/unidades/nueva`}>
          <EtiquetaCrearCultivo />
        </EnlaceBoton>
      </div>
    );
  }

  return (
    <div className="crear-cultivo">
      {paso === "inicio" ? (
        <Boton type="button" onClick={() => setPaso("elegir")}>
          <EtiquetaCrearCultivo />
        </Boton>
      ) : null}

      <Aparecer visible={paso === "elegir"}>
        <div className="crear-cultivo__opciones">
          <p>Podés reutilizar una unidad existente o crear una unidad nueva.</p>
          <Boton type="button" onClick={() => setPaso("elegir-unidad")}>
            Reutilizar unidad existente
          </Boton>
          <EnlaceBoton href={`/cultivos/${espacioId}/unidades/nueva`} variante="secundario">
            Crear una unidad nueva
          </EnlaceBoton>
          <Boton type="button" variante="ghost" onClick={() => setPaso("inicio")}>
            Cancelar
          </Boton>
        </div>
      </Aparecer>

      <Aparecer visible={paso === "elegir-unidad"}>
        <div className="crear-cultivo__opciones">
          <p>Elegí la unidad de este espacio que querés reutilizar.</p>
          <Selector
            id="reutilizar-unidad-existente"
            etiqueta="Unidad existente"
            valor={unidadElegidaId}
            placeholder="Elegí una unidad"
            defaultOpen
            opciones={unidadesReutilizables.map((unidad) => ({
              valor: unidad.id,
              etiqueta: unidad.nombre,
            }))}
            onChange={(id) => {
              setUnidadElegidaId(id);
              if (id) setPaso("reutilizar");
            }}
          />
          <Boton type="button" variante="ghost" onClick={volverAElegir}>
            Volver
          </Boton>
        </div>
      </Aparecer>

      <Aparecer visible={paso === "reutilizar" && Boolean(unidadElegida)}>
        <div className="agregar-planta__panel">
          {unidadElegida ? (
            <FormularioPlanta
              key={unidadElegida.id}
              unidadId={unidadElegida.id}
              siguienteNumero={unidadElegida.siguienteNumero || 1}
              metodosPersonalizados={metodosPersonalizados}
              onCancelar={volverAElegir}
            />
          ) : null}
        </div>
      </Aparecer>
    </div>
  );
}
