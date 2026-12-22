"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { Clock } from "lucide-react";
import { horaValida } from "@/lib/calendario/modelo";

const HORAS = Array.from({ length: 24 }, (_, indice) => String(indice).padStart(2, "0"));
const MINUTOS = Array.from({ length: 60 }, (_, indice) => String(indice).padStart(2, "0"));

function partesHora(valor) {
  const texto = String(valor || "").trim();
  if (!horaValida(texto)) return { hora: "09", minuto: "00" };
  return { hora: texto.slice(0, 2), minuto: texto.slice(3, 5) };
}

function centrarOpcionActiva(columna) {
  const activa = columna?.querySelector("[data-activo='true']");
  if (!columna || !activa || columna.clientHeight === 0) return false;
  const desplazamiento = activa.offsetTop - (columna.clientHeight - activa.offsetHeight) / 2;
  columna.scrollTop = Math.max(0, desplazamiento);
  const visible =
    activa.offsetTop >= columna.scrollTop - 1 &&
    activa.offsetTop + activa.offsetHeight <= columna.scrollTop + columna.clientHeight + 1;
  return visible;
}

function programarCentrado(columna) {
  let intentos = 0;
  const centrar = () => {
    if (!columna.isConnected) return;
    centrarOpcionActiva(columna);
    if (intentos >= 12) return;
    intentos += 1;
    window.requestAnimationFrame(centrar);
  };
  centrar();
}

export function SelectorHora({
  etiqueta,
  valor,
  onChange,
  nombre,
  id,
  deshabilitado = false,
}) {
  const [abierto, setAbierto] = useState(false);
  const actual = horaValida(valor) ? String(valor).trim() : "09:00";
  const { hora, minuto } = partesHora(actual);
  const horasNodo = useRef(null);
  const minutosNodo = useRef(null);
  const asignarHoras = useCallback((nodo) => {
    horasNodo.current = nodo;
    if (nodo) programarCentrado(nodo);
  }, []);
  const asignarMinutos = useCallback((nodo) => {
    minutosNodo.current = nodo;
    if (nodo) programarCentrado(nodo);
  }, []);

  useEffect(() => {
    if (!abierto) return;
    if (horasNodo.current) programarCentrado(horasNodo.current);
    if (minutosNodo.current) programarCentrado(minutosNodo.current);
  }, [abierto, hora, minuto]);

  function elegir(siguienteHora, siguienteMinuto, cerrar) {
    onChange?.(`${siguienteHora}:${siguienteMinuto}`);
    if (cerrar) setAbierto(false);
  }

  return (
    <div className="selector-hora">
      {etiqueta ? (
        <label className="selector__etiqueta" htmlFor={id}>
          {etiqueta}
        </label>
      ) : null}
      {nombre ? <input type="hidden" name={nombre} value={actual} /> : null}
      <Popover.Root open={abierto} onOpenChange={setAbierto}>
        <Popover.Trigger
          id={id}
          className="selector-hora__trigger"
          disabled={deshabilitado}
          type="button"
        >
          <span className="selector-hora__texto">{actual}</span>
          <Clock className="selector-hora__icono" strokeWidth={1.75} aria-hidden="true" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner className="selector-hora__positioner" side="bottom" align="end" sideOffset={8}>
            <Popover.Popup className="selector-hora__popup">
              <div className="selector-hora__columnas">
                <div className="selector-hora__columna" ref={asignarHoras} role="listbox" aria-label="Hora">
                  {HORAS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      role="option"
                      aria-selected={item === hora}
                      data-activo={item === hora ? "true" : undefined}
                      className={item === hora ? "selector-hora__opcion selector-hora__opcion--activa" : "selector-hora__opcion"}
                      onClick={() => elegir(item, minuto, false)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <div className="selector-hora__columna" ref={asignarMinutos} role="listbox" aria-label="Minutos">
                  {MINUTOS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      role="option"
                      aria-selected={item === minuto}
                      data-activo={item === minuto ? "true" : undefined}
                      className={item === minuto ? "selector-hora__opcion selector-hora__opcion--activa" : "selector-hora__opcion"}
                      onClick={() => elegir(hora, item, true)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
