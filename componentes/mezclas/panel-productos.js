"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PackagePlus } from "lucide-react";
import { eliminarProductoCultivo } from "@/app/registros/mezclas-acciones";
import { DescripcionProducto } from "@/componentes/mezclas/descripcion-producto";
import { FabNuevoChatFlora } from "@/componentes/flora/fab-nuevo-chat-flora";
import { IconoCategoriaProducto } from "@/componentes/mezclas/icono-categoria-producto";
import { MenuAccionesProducto } from "@/componentes/mezclas/menu-acciones-producto";
import { ModalConfirmacion } from "@/componentes/modal-confirmacion";
import { ModalProducto } from "@/componentes/mezclas/modal-producto";
import { etiquetaTipoProducto, tonoCategoriaProducto } from "@/lib/mezclas/calculo";
import { claveFabricante } from "@/lib/mezclas/reglas";

export function PanelProductos({ productos = [], disponible = false }) {
  const router = useRouter();
  const [lista, setLista] = useState(productos);
  const [productosOrigen, setProductosOrigen] = useState(productos);
  const [editor, setEditor] = useState(null);
  const [error, setError] = useState("");
  const [porEliminar, setPorEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);

  if (productos !== productosOrigen) {
    setProductosOrigen(productos);
    setLista(productos);
  }

  function aplicarMarca(actual, siguiente) {
    const clave = claveFabricante(actual);
    setLista((previa) =>
      previa.map((producto) =>
        claveFabricante(producto.fabricante) === clave ? { ...producto, fabricante: siguiente } : producto
      )
    );
  }

  async function confirmarEliminar() {
    if (!porEliminar || eliminando) return;
    setEliminando(true);
    setError("");
    const resultado = await eliminarProductoCultivo(porEliminar.id);
    setEliminando(false);
    if (resultado.error) {
      setError(resultado.error);
      return;
    }
    if (editor?.id === porEliminar.id) setEditor(null);
    setPorEliminar(null);
    router.refresh();
  }

  if (!disponible) {
    return (
      <p className="registro-crear__ayuda">
        Falta aplicar supabase/mezclas.sql en Supabase. Después de eso vas a poder cargar productos.
      </p>
    );
  }

  return (
    <div className="mezclas__panel">
      <FabNuevoChatFlora
        ariaLabel="Nuevo producto"
        icono={<PackagePlus strokeWidth={2.25} aria-hidden="true" />}
        onClick={() => {
          setError("");
          setEditor({ producto: null });
        }}
      />
      <ModalProducto
        abierto={Boolean(editor)}
        producto={editor?.producto || null}
        productos={lista}
        onCerrar={() => setEditor(null)}
        onGuardado={(producto) => {
          setLista((previa) => {
            const indice = previa.findIndex((item) => item.id === producto.id);
            if (indice < 0) return [...previa, producto];
            return previa.map((item) => (item.id === producto.id ? producto : item));
          });
          router.refresh();
        }}
        onMarcaCambiada={(actual, siguiente) => {
          aplicarMarca(actual, siguiente);
          router.refresh();
        }}
      />

      {error ? <p className="formulario__error">{error}</p> : null}

      <ul className="mezclas__lista">
        {lista.map((producto) => {
          const tono = tonoCategoriaProducto(producto.tipo);
          return (
          <li key={producto.id} className={producto.activo ? "" : "mezclas__item--archivado"}>
            <div className="mezclas__cuerpo">
              <p className="mezclas__categoria-fila">
                <span className="mezclas__categoria" data-tono={tono}>
                  <IconoCategoriaProducto tono={tono} />
                  {etiquetaTipoProducto(producto.tipo)}
                </span>
                {producto.activo ? null : <span className="mezclas__meta">Archivado</span>}
              </p>
              <p className="mezclas__nombre">
                <span>{producto.nombre}</span>
                {producto.fabricante ? <span className="mezclas__marca"> de {producto.fabricante}</span> : null}
              </p>
              {producto.caracteristicas ? <DescripcionProducto texto={producto.caracteristicas} /> : null}
            </div>
            <MenuAccionesProducto
              onEditar={() => {
                setError("");
                setEditor({ producto });
              }}
              onEliminar={() => {
                setError("");
                setPorEliminar(producto);
              }}
            />
          </li>
          );
        })}
      </ul>
      <ModalConfirmacion
        abierto={Boolean(porEliminar)}
        onCerrar={() => {
          if (eliminando) return;
          setPorEliminar(null);
          setError("");
        }}
        titulo="¿Eliminar este producto?"
        descripcion="Se borra de tu lista. Los riegos que ya cargaste siguen igual."
        textoConfirmar="Eliminar"
        varianteConfirmar="destructivo"
        pendiente={eliminando}
        error={error}
        onConfirmar={confirmarEliminar}
      />
    </div>
  );
}
