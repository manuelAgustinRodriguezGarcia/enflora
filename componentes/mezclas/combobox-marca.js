"use client";

import { Combobox } from "@base-ui/react/combobox";
import { IconoChevron } from "@/componentes/iconos-ui";

function normalizar(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("es");
}

export function ComboboxMarca({
  marcas = [],
  valor = "",
  onChange,
  deshabilitado = false,
  id,
}) {
  function mensajeVacio() {
    if (normalizar(valor)) return "+ Agregar marca";
    if (marcas.length === 0) return "Todavía no hay marcas. Escribí una nueva.";
    return "No hay marcas para elegir.";
  }

  return (
    <Combobox.Root
      items={marcas}
      inputValue={valor}
      onInputValueChange={(siguiente) => onChange?.(siguiente)}
      onValueChange={(siguiente) => {
        if (siguiente) onChange?.(siguiente);
      }}
      autoHighlight="always"
      disabled={deshabilitado}
      filter={(item, query) => {
        const q = normalizar(query);
        if (!q) return true;
        return normalizar(item).includes(q);
      }}
    >
      <Combobox.InputGroup className="mezclas__producto-campo">
        <Combobox.Input
          id={id}
          className="mezclas__producto-input"
          placeholder="Nombre de la marca"
          aria-label="Fabricante/marca"
          autoComplete="off"
          maxLength={80}
          disabled={deshabilitado}
        />
        <Combobox.Trigger className="mezclas__producto-trigger" aria-label="Ver marcas" disabled={deshabilitado}>
          <Combobox.Icon className="mezclas__producto-icono">
            <IconoChevron />
          </Combobox.Icon>
        </Combobox.Trigger>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner
          className="selector__positioner selector__positioner--ancla mezclas__producto-positioner"
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={12}
        >
          <Combobox.Popup className="selector__popup mezclas__producto-popup">
            <Combobox.Empty className="mezclas__producto-vacio">{mensajeVacio()}</Combobox.Empty>
            <Combobox.List>
              {(item) => (
                <Combobox.Item key={item} value={item} className="selector__opcion">
                  {item}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
