"use client";

import { useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { DayPicker } from "react-day-picker";
import { es } from "date-fns/locale";
import { format, parse } from "date-fns";
import { IconoCalendario } from "@/componentes/iconos-ui";
import { formatearFecha } from "@/lib/etapas";
import "react-day-picker/style.css";

function aFecha(valor) {
  if (!valor) return undefined;
  const fecha = parse(String(valor), "yyyy-MM-dd", new Date());
  return Number.isNaN(fecha.getTime()) ? undefined : fecha;
}

function aTexto(fecha) {
  if (!fecha) return "";
  return format(fecha, "yyyy-MM-dd");
}

export function SelectorFecha({
  etiqueta,
  valor,
  onChange,
  nombre,
  id,
  deshabilitado = false,
  placeholder = "Elegir fecha",
  sinIcono = false,
  fechaMinima = "",
  fechaMaxima = "",
  ancla = null,
  alinear = "end",
}) {
  const [abierto, setAbierto] = useState(false);
  const [interno, setInterno] = useState(valor || "");
  const valorExterno = valor || "";
  const [valorVisto, setValorVisto] = useState(valorExterno);
  const controlado = onChange !== undefined;

  if (!controlado && valorExterno !== valorVisto) {
    setValorVisto(valorExterno);
    setInterno(valorExterno);
  }

  const actual = controlado ? valorExterno : interno;
  const etiquetaFecha = actual ? formatearFecha(actual) : placeholder;

  function elegir(fecha) {
    const texto = aTexto(fecha);
    if (!texto) return;
    if (fechaMinima && texto < fechaMinima) return;
    if (fechaMaxima && texto > fechaMaxima) return;
    if (!controlado) setInterno(texto);
    onChange?.(texto);
    setAbierto(false);
  }

  const diasDeshabilitados = [];
  if (fechaMinima) diasDeshabilitados.push({ before: aFecha(fechaMinima) });
  if (fechaMaxima) diasDeshabilitados.push({ after: aFecha(fechaMaxima) });

  return (
    <div className={`selector-fecha${sinIcono ? " selector-fecha--sin-icono" : ""}`}>
      {etiqueta ? (
        <label className="selector__etiqueta" htmlFor={id}>
          {etiqueta}
        </label>
      ) : null}
      {nombre ? <input type="hidden" name={nombre} value={actual} /> : null}
      <Popover.Root open={abierto} onOpenChange={setAbierto}>
        <Popover.Trigger
          id={id}
          className="selector-fecha__trigger"
          disabled={deshabilitado}
          type="button"
        >
          <span className={`selector-fecha__texto${actual ? "" : " selector-fecha__vacio"}`}>
            {etiquetaFecha}
          </span>
          {sinIcono ? null : <IconoCalendario className="selector-fecha__icono" />}
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner
            className={`selector-fecha__positioner${ancla ? " selector-fecha__positioner--ancla" : ""}`}
            anchor={ancla || undefined}
            side="bottom"
            align={alinear}
            sideOffset={8}
          >
            <Popover.Popup className="selector-fecha__popup">
              <DayPicker
                mode="single"
                locale={es}
                selected={aFecha(actual)}
                onSelect={elegir}
                defaultMonth={aFecha(actual) || aFecha(fechaMinima) || aFecha(fechaMaxima) || new Date()}
                disabled={diasDeshabilitados.length ? diasDeshabilitados : undefined}
              />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
