"use client";

import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import {
  guardarProductoCultivo,
  quitarFabricanteProducto,
  renombrarFabricanteProducto,
} from "@/app/registros/mezclas-acciones";
import { ComboboxMarca } from "@/componentes/mezclas/combobox-marca";
import { MenuAccionesProducto } from "@/componentes/mezclas/menu-acciones-producto";
import { ModalConfirmacion } from "@/componentes/modal-confirmacion";
import { Selector } from "@/componentes/selector";
import {
  formularioTipoProducto,
  TIPOS_PRODUCTO,
  TIPO_PRODUCTO_OTRO,
} from "@/lib/mezclas/calculo";
import { claveFabricante, marcaGuardada, marcasDeProductos } from "@/lib/mezclas/reglas";

const VACIO = {
  id: "",
  nombre: "",
  fabricante: "",
  tipo: "fertilizantes_nutrientes",
  categoria: "",
  caracteristicas: "",
};

function formularioDeProducto(producto) {
  const tipo = formularioTipoProducto(producto.tipo);
  return {
    id: producto.id,
    nombre: producto.nombre || "",
    fabricante: producto.fabricante || "",
    tipo: tipo.tipo,
    categoria: tipo.categoria,
    caracteristicas: producto.caracteristicas || "",
  };
}

export function ModalProducto({
  abierto = false,
  producto = null,
  productos = [],
  onCerrar,
  onGuardado,
  onMarcaCambiada,
}) {
  const [formulario, setFormulario] = useState(VACIO);
  const [productoAbierto, setProductoAbierto] = useState(null);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [marcaEnEdicion, setMarcaEnEdicion] = useState("");
  const [nombreMarca, setNombreMarca] = useState("");
  const [marcaPorQuitar, setMarcaPorQuitar] = useState("");
  const [guardandoMarca, setGuardandoMarca] = useState(false);
  const marcas = marcasDeProductos(productos);
  const marcaActual = marcaGuardada(productos, formulario?.fabricante);
  const claveApertura = abierto ? producto?.id || "nuevo" : "";

  if (claveApertura !== productoAbierto) {
    setProductoAbierto(claveApertura);
    if (abierto) {
      setFormulario(producto ? formularioDeProducto(producto) : VACIO);
      setError("");
      setMarcaEnEdicion("");
      setNombreMarca("");
      setMarcaPorQuitar("");
    }
  }

  function cerrarFormulario(siguiente, detalles) {
    if (!siguiente && (guardando || guardandoMarca || marcaEnEdicion || marcaPorQuitar)) {
      detalles?.cancel?.();
      return;
    }
    if (!siguiente) {
      setError("");
      onCerrar?.();
    }
  }

  async function guardar(evento) {
    evento.preventDefault();
    evento.stopPropagation();
    setGuardando(true);
    setError("");
    const resultado = await guardarProductoCultivo(formulario);
    setGuardando(false);
    if (resultado.error) {
      setError(resultado.error);
      return;
    }
    if (resultado.producto?.id) onGuardado?.(resultado.producto);
    onCerrar?.();
  }

  function aplicarMarca(actual, siguiente) {
    onMarcaCambiada?.(actual, siguiente);
    setFormulario((previo) =>
      previo && claveFabricante(previo.fabricante) === claveFabricante(actual)
        ? { ...previo, fabricante: siguiente || "" }
        : previo
    );
  }

  async function guardarMarca() {
    if (!marcaEnEdicion || guardandoMarca) return;
    setGuardandoMarca(true);
    setError("");
    const resultado = await renombrarFabricanteProducto(marcaEnEdicion, nombreMarca);
    setGuardandoMarca(false);
    if (resultado.error) {
      setError(resultado.error);
      return;
    }
    aplicarMarca(marcaEnEdicion, resultado.fabricante);
    setMarcaEnEdicion("");
    setNombreMarca("");
  }

  async function confirmarQuitarMarca() {
    if (!marcaPorQuitar || guardandoMarca) return;
    setGuardandoMarca(true);
    setError("");
    const resultado = await quitarFabricanteProducto(marcaPorQuitar);
    setGuardandoMarca(false);
    if (resultado.error) {
      setError(resultado.error);
      return;
    }
    aplicarMarca(marcaPorQuitar, null);
    setMarcaPorQuitar("");
  }

  return (
    <>
      <Dialog.Root open={abierto} onOpenChange={cerrarFormulario}>
        <Dialog.Portal>
          <Dialog.Backdrop className="modal__fondo" />
          <Dialog.Viewport className="modal__vista">
            <Dialog.Popup className="modal__panel mezclas__modal">
              {abierto ? (
                <form className="formulario mezclas__formulario" onSubmit={guardar}>
                  <div className="modal__barra">
                    <Dialog.Title className="mezclas__alta-titulo">
                      {formulario.id ? "Editar producto" : "Agregar producto a mi lista"}
                    </Dialog.Title>
                    <Dialog.Close className="boton boton--ghost boton--icono" aria-label="Cerrar" disabled={guardando}>
                      <X strokeWidth={1.75} aria-hidden="true" />
                    </Dialog.Close>
                  </div>
                  <label className="formulario__campo">
                    Nombre
                    <input
                      value={formulario.nombre}
                      onChange={(evento) => setFormulario({ ...formulario, nombre: evento.target.value })}
                      maxLength={80}
                      required
                      disabled={guardando}
                      placeholder="Fertilizante de tu marca favorita"
                    />
                  </label>
                  <div className="formulario__campo">
                    <label htmlFor="producto-fabricante">Fabricante/marca</label>
                    <div className="mezclas__marca-fila">
                      <ComboboxMarca
                        id="producto-fabricante"
                        marcas={marcas}
                        valor={formulario.fabricante}
                        onChange={(fabricante) => setFormulario({ ...formulario, fabricante })}
                        deshabilitado={guardando}
                      />
                      {marcaActual ? (
                        <MenuAccionesProducto
                          etiqueta="Acciones de la marca"
                          onEditar={() => {
                            setError("");
                            setNombreMarca(marcaActual);
                            setMarcaEnEdicion(marcaActual);
                          }}
                          onEliminar={() => {
                            setError("");
                            setMarcaPorQuitar(marcaActual);
                          }}
                        />
                      ) : null}
                    </div>
                  </div>
                  <Selector
                    id="producto-tipo"
                    etiqueta="Tipo"
                    valor={formulario.tipo}
                    onChange={(tipo) => setFormulario({ ...formulario, tipo })}
                    opciones={TIPOS_PRODUCTO}
                    deshabilitado={guardando}
                  />
                  {formulario.tipo === TIPO_PRODUCTO_OTRO ? (
                    <label className="formulario__campo">
                      Categoría
                      <input
                        value={formulario.categoria}
                        onChange={(evento) => setFormulario({ ...formulario, categoria: evento.target.value })}
                        maxLength={80}
                        required
                        disabled={guardando}
                        placeholder="Escribí la categoría"
                      />
                    </label>
                  ) : null}
                  <label className="formulario__campo">
                    ¿Cuándo lo usás? (opcional)
                    <textarea
                      value={formulario.caracteristicas}
                      onChange={(evento) =>
                        setFormulario({ ...formulario, caracteristicas: evento.target.value })
                      }
                      maxLength={2000}
                      rows={3}
                      disabled={guardando}
                      placeholder="Lo uso para regular el pH del agua"
                    />
                  </label>
                  {error ? <p className="formulario__error">{error}</p> : null}
                  <div className="mezclas__acciones mezclas__acciones--alta">
                    <button
                      className="boton boton--secundario"
                      type="button"
                      onClick={() => cerrarFormulario(false)}
                      disabled={guardando}
                    >
                      Cancelar
                    </button>
                    <button className="boton" type="submit" disabled={guardando}>
                      {guardando ? "Guardando..." : "Guardar cambios"}
                    </button>
                  </div>
                </form>
              ) : null}
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
      <ModalConfirmacion
        abierto={Boolean(marcaEnEdicion)}
        onCerrar={() => {
          if (guardandoMarca) return;
          setMarcaEnEdicion("");
          setNombreMarca("");
          setError("");
        }}
        titulo="Editar marca"
        descripcion="El nuevo nombre se aplica a todos tus productos de esta marca."
        textoConfirmar="Guardar"
        pendiente={guardandoMarca}
        error={error}
        encima
        onConfirmar={guardarMarca}
      >
        <label className="formulario__campo">
          Fabricante/marca
          <input
            value={nombreMarca}
            onChange={(evento) => setNombreMarca(evento.target.value)}
            maxLength={80}
            disabled={guardandoMarca}
          />
        </label>
      </ModalConfirmacion>
      <ModalConfirmacion
        abierto={Boolean(marcaPorQuitar)}
        onCerrar={() => {
          if (guardandoMarca) return;
          setMarcaPorQuitar("");
          setError("");
        }}
        titulo="¿Eliminar esta marca?"
        descripcion="Se quita de tus productos. Los productos siguen en tu lista."
        textoConfirmar="Eliminar"
        varianteConfirmar="destructivo"
        pendiente={guardandoMarca}
        error={error}
        encima
        onConfirmar={confirmarQuitarMarca}
      />
    </>
  );
}
