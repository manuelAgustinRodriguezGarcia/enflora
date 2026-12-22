"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PackageOpen } from "lucide-react";
import { eliminarRecetaMezcla } from "@/app/registros/mezclas-acciones";
import { EnlaceBoton } from "@/componentes/boton";
import { FabNuevoChatFlora } from "@/componentes/flora/fab-nuevo-chat-flora";
import { MenuAccionesProducto } from "@/componentes/mezclas/menu-acciones-producto";
import { ModalConfirmacion } from "@/componentes/modal-confirmacion";
import { ModalReceta } from "@/componentes/mezclas/modal-receta";
import { textoResumenReceta } from "@/lib/mezclas/presentacion";

export function PanelRecetas({
  recetas = [],
  productos = [],
  disponible = false,
  sinProductos = false,
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(null);
  const [porEliminar, setPorEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);

  async function confirmarEliminar() {
    if (!porEliminar || eliminando) return;
    setEliminando(true);
    setError("");
    const resultado = await eliminarRecetaMezcla(porEliminar.id);
    setEliminando(false);
    if (resultado.error) {
      setError(resultado.error);
      return;
    }
    if (editor?.receta?.id === porEliminar.id) setEditor(null);
    setPorEliminar(null);
    router.refresh();
  }

  if (!disponible) {
    return (
      <p className="registro-crear__ayuda">
        Falta aplicar supabase/mezclas.sql en Supabase. Después de eso vas a poder guardar mezclas.
      </p>
    );
  }

  if (sinProductos) {
    return (
      <div className="mezclas__sin-productos">
        <p className="registros__intro">
          Para crear una mezcla tenés que anotar los producto que usás en la lista de Mis Productos.
        </p>
        <EnlaceBoton href="/registros/productos" className="mezclas__ir-productos">
          <PackageOpen strokeWidth={1.75} aria-hidden="true" />
          Ir a Mis productos
        </EnlaceBoton>
      </div>
    );
  }

  return (
    <div className="mezclas__panel">
      <FabNuevoChatFlora
        ariaLabel="Nueva mezcla"
        onClick={() => {
          setError("");
          setEditor({ receta: null });
        }}
      />
      <ModalReceta
        abierto={Boolean(editor)}
        receta={editor?.receta || null}
        productos={productos}
        onCerrar={() => setEditor(null)}
        onGuardado={() => {
          router.refresh();
        }}
      />
      <ul className="mezclas__lista">
        {recetas.map((receta) => {
          const resumen = textoResumenReceta(receta, productos);
          return (
          <li key={receta.id} className={receta.activa ? "" : "mezclas__item--archivado"}>
            <div className="mezclas__cuerpo">
              <p className="mezclas__nombre">{receta.nombre}</p>
              {resumen || !receta.activa ? (
                <div className="mezclas__resumen-fila">
                  {resumen ? <span className="mezclas__resumen-pill">{resumen}</span> : null}
                  {receta.activa ? null : <span className="mezclas__meta">Archivada</span>}
                </div>
              ) : null}
            </div>
            <MenuAccionesProducto
              etiqueta="Acciones de la mezcla"
              onEditar={() => {
                setError("");
                setEditor({ receta });
              }}
              onEliminar={() => {
                setError("");
                setPorEliminar(receta);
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
        titulo="¿Eliminar esta mezcla?"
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
