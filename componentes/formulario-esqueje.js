"use client";

import { useActionState, useMemo, useState } from "react";
import { crearEsqueje } from "@/app/cultivos/[id]/unidades/[unidadId]/plantas/[plantaId]/esqueje/acciones";
import { Boton, EnlaceBoton } from "@/componentes/boton";
import { Selector } from "@/componentes/selector";
import { SelectorEtapa } from "@/componentes/selector-etapa";
import { SelectorFecha } from "@/componentes/selector-fecha";
import { IconoHoja } from "@/componentes/iconos-ui";
import { TEXTO_AYUDA_ESQUEJE } from "@/lib/esquejes-adn";
import { ETAPAS_ESQUEJE, fechaHoy } from "@/lib/etapas";
import { tiposDeUnidad } from "@/lib/unidades";

const DESTINOS = [
  { valor: "unidad", etiqueta: "Unidad existente" },
  { valor: "nueva_unidad", etiqueta: "Nueva unidad en un espacio existente" },
  { valor: "nuevo_espacio", etiqueta: "Espacio nuevo" },
];

const TIPOS_ESPACIO = [
  { valor: "interior", etiqueta: "Interior" },
  { valor: "exterior", etiqueta: "Exterior" },
];

export function FormularioEsqueje({
  plantaMadre,
  espacios = [],
  unidades = [],
  claveIdempotencia,
}) {
  const [estado, accion, pendiente] = useActionState(crearEsqueje, null);
  const [nombre, setNombre] = useState("");
  const hoy = fechaHoy();
  const [fechaInicio, setFechaInicio] = useState(hoy);
  if (fechaInicio > hoy) setFechaInicio(hoy);
  const [etapa, setEtapa] = useState("plantula");
  const [destino, setDestino] = useState("unidad");
  const [espacioId, setEspacioId] = useState(espacios[0]?.id || "");
  const [unidadId, setUnidadId] = useState("");
  const [nombreUnidad, setNombreUnidad] = useState("");
  const [tipoUnidad, setTipoUnidad] = useState("");
  const [tipoPersonalizado, setTipoPersonalizado] = useState("");
  const [nombreEspacio, setNombreEspacio] = useState("");
  const [tipoEspacio, setTipoEspacio] = useState("interior");

  const espacioElegido = espacios.find((espacio) => espacio.id === espacioId) || null;
  const tipoEspacioUnidad = destino === "nuevo_espacio" ? tipoEspacio : espacioElegido?.tipo || "";
  const unidadesDelEspacio = useMemo(
    () => unidades.filter((unidad) => unidad.espacio_id === espacioId),
    [unidades, espacioId]
  );
  const tiposUnidad = tiposDeUnidad(tipoEspacioUnidad);
  const etiquetaMadre = [plantaMadre.espacioNombre, plantaMadre.unidadNombre, plantaMadre.nombre]
    .filter(Boolean)
    .join(" - ");

  if (estado?.ok) {
    return (
      <div className="bloque bloque--exito">
        <h2>Esqueje creado</h2>
        <p>La nueva planta ya tiene su propia ficha y su propio seguimiento.</p>
        <EnlaceBoton href={estado.href}>Ver la nueva planta</EnlaceBoton>
      </div>
    );
  }

  return (
    <form className="formulario" action={accion}>
      {estado?.error ? <p className="formulario__error">{estado.error}</p> : null}
      <input type="hidden" name="planta_madre_id" value={plantaMadre.id} />
      <input type="hidden" name="clave_idempotencia" value={claveIdempotencia} />
      <input type="hidden" name="destino" value={destino} />
      <input type="hidden" name="fecha_inicio" value={fechaInicio} />
      <input type="hidden" name="etapa" value={etapa} />
      <input type="hidden" name="espacio_id" value={espacioId} />
      <input type="hidden" name="unidad_id" value={unidadId} />
      <input type="hidden" name="tipo_espacio" value={destino === "nuevo_espacio" ? tipoEspacio : espacioElegido?.tipo || ""} />
      <input type="hidden" name="tipo_unidad" value={tipoUnidad} />
      <input type="hidden" name="adn_habilitado" value="si" />

      <p className="formulario__ayuda">{TEXTO_AYUDA_ESQUEJE}</p>

      <label className="formulario__campo">
        Planta madre
        <input type="text" value={etiquetaMadre} readOnly />
      </label>

      <label className="formulario__campo">
        Nombre de la nueva planta
        <input
          name="nombre"
          type="text"
          value={nombre}
          onChange={(evento) => setNombre(evento.target.value)}
        />
      </label>

      <SelectorFecha
        etiqueta="Fecha de inicio"
        valor={fechaInicio}
        onChange={setFechaInicio}
        fechaMaxima={fechaHoy()}
      />
      <SelectorEtapa nombre="etapa_visible" valor={etapa} onChange={setEtapa} etapas={ETAPAS_ESQUEJE} />

      <fieldset className="opciones opciones--destino">
        <legend>Dónde va a estar</legend>
        {DESTINOS.map((item) => {
          const activa = destino === item.valor;
          return (
            <label
              key={item.valor}
              className={`opciones__opcion${activa ? " opciones__opcion--activa" : ""}`}
            >
              <input
                type="radio"
                name="destino_visible"
                checked={activa}
                onChange={() => {
                  setDestino(item.valor);
                  setUnidadId("");
                  setTipoUnidad("");
                }}
              />
              <span className="opciones__marca" aria-hidden="true" />
              {item.etiqueta}
            </label>
          );
        })}
      </fieldset>

      {destino !== "nuevo_espacio" ? (
        <Selector
          etiqueta="Espacio"
          valor={espacioId}
          onChange={(valor) => {
            setEspacioId(valor);
            setUnidadId("");
            setTipoUnidad("");
          }}
          opciones={espacios.map((espacio) => ({ valor: espacio.id, etiqueta: espacio.nombre }))}
        />
      ) : (
        <>
          <label className="formulario__campo">
            Nombre del espacio
            <input
              name="nombre_espacio"
              type="text"
              value={nombreEspacio}
              onChange={(evento) => setNombreEspacio(evento.target.value)}
            />
          </label>
          <Selector etiqueta="Tipo de espacio" valor={tipoEspacio} onChange={setTipoEspacio} opciones={TIPOS_ESPACIO} />
        </>
      )}

      {destino === "unidad" ? (
        <Selector
          etiqueta="Unidad"
          valor={unidadId}
          onChange={setUnidadId}
          opciones={unidadesDelEspacio.map((unidad) => ({ valor: unidad.id, etiqueta: unidad.nombre }))}
          placeholder={unidadesDelEspacio.length ? "Seleccionar" : "Este espacio no tiene unidades"}
        />
      ) : (
        <>
          <label className="formulario__campo">
            Nombre de la unidad
            <input
              name="nombre_unidad"
              type="text"
              value={nombreUnidad}
              onChange={(evento) => setNombreUnidad(evento.target.value)}
            />
          </label>
          <Selector
            etiqueta="Tipo de unidad"
            valor={tipoUnidad}
            onChange={setTipoUnidad}
            opciones={tiposUnidad}
          />
          {tipoUnidad === "otro" ? (
            <label className="formulario__campo">
              Nombre del tipo
              <input
                name="tipo_personalizado"
                type="text"
                value={tipoPersonalizado}
                onChange={(evento) => setTipoPersonalizado(evento.target.value)}
              />
            </label>
          ) : (
            <input type="hidden" name="tipo_personalizado" value="" />
          )}
        </>
      )}

      <div className="acciones acciones--ancho">
        <Boton type="submit" className="boton--ancho" disabled={pendiente}>
          <IconoHoja />
          Crear esqueje
        </Boton>
      </div>
    </form>
  );
}
