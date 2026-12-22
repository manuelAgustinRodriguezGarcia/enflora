import Link from "next/link";
import { NavegacionSecundaria } from "@/componentes/admin/navegacion-secundaria";

export { FormularioPlanes } from "@/componentes/admin/planes-filtros";

export function MarcoPlanes({ titulo, intro, enlaces, formulario, aviso, children }) {
  return (
    <section className="admin-dash admin-planes">
      <header className="admin-dash__cabecera">
        <p className="admin-estado__etiqueta">Administración</p>
        <h1>{titulo}</h1>
        <p className="admin-dash__aclaracion">{intro}</p>
        <NavegacionSecundaria enlaces={enlaces} etiqueta="Secciones de planes" />
      </header>
      {formulario}
      {aviso ? (
        <p className="admin-dash__aviso admin-dash__aviso--bloque" role="alert">
          {aviso}
        </p>
      ) : null}
      {children}
    </section>
  );
}

export function PaginacionPlanes({ anterior, siguiente, pagina, paginas, total, etiqueta }) {
  if (total === 0) return null;
  return (
    <nav className="admin-planes__paginacion" aria-label="Paginación">
      {anterior ? <Link href={anterior}>Anterior</Link> : <span>Anterior</span>}
      <p>
        Página {pagina} de {paginas}. {total} {etiqueta}.
      </p>
      {siguiente ? <Link href={siguiente}>Siguiente</Link> : <span>Siguiente</span>}
    </nav>
  );
}

export function AvisoEstado(resultado) {
  if (!resultado || resultado.estado === "listo") return null;
  if (resultado.estado === "denegado") return "No tenés permiso para ver planes e ingresos.";
  return resultado.error || "No pudimos leer los datos de planes. No se muestran cifras parciales.";
}
