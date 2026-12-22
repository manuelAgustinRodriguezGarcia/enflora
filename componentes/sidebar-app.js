"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CerrarSesion } from "@/componentes/cerrar-sesion";
import { IconoNavegacion } from "@/componentes/icono-navegacion";
import { MarcaEncabezado } from "@/componentes/marca-encabezado";
import { DESTINOS_MAS, DESTINOS_NAVEGACION, RUTA_INICIO, destinoActivo, esRutaApp } from "@/lib/navegacion";
import { NOMBRE_MARCA } from "@/lib/seo";

function EnlaceLateral({ destino, ruta }) {
  const activo = destinoActivo(ruta, destino);

  return (
    <Link
      href={destino.href}
      className={`app-sidebar__enlace${activo ? " app-sidebar__enlace--activo" : ""}`}
      aria-current={activo ? "page" : undefined}
    >
      <span className="app-sidebar__icono">
        <IconoNavegacion clave={destino.clave} />
      </span>
      <span className="app-sidebar__etiqueta">{destino.etiqueta}</span>
    </Link>
  );
}

export function SidebarApp({ oculto = false }) {
  const ruta = usePathname();

  if (oculto || !esRutaApp(ruta)) return null;

  const perfilActivo = ruta === "/perfil" || ruta.startsWith("/perfil/");

  return (
    <aside className="app-sidebar">
      <div className="app-sidebar__marca">
        <MarcaEncabezado alt={NOMBRE_MARCA} href={RUTA_INICIO} className="app-sidebar__logo" />
      </div>
      <nav className="app-sidebar__nav" aria-label="Secciones">
        <ul className="app-sidebar__lista">
          {DESTINOS_NAVEGACION.map((destino) => (
            <li key={destino.clave}>
              <EnlaceLateral destino={destino} ruta={ruta} />
            </li>
          ))}
        </ul>
        <p className="app-sidebar__grupo">Más</p>
        <ul className="app-sidebar__lista">
          {DESTINOS_MAS.map((destino) => (
            <li key={destino.clave}>
              <EnlaceLateral destino={destino} ruta={ruta} />
            </li>
          ))}
        </ul>
      </nav>
      <div className="app-sidebar__pie">
        <Link
          href="/perfil"
          className={`app-sidebar__enlace${perfilActivo ? " app-sidebar__enlace--activo" : ""}`}
          aria-current={perfilActivo ? "page" : undefined}
        >
          <span className="app-sidebar__icono">
            <IconoNavegacion clave="perfil" />
          </span>
          <span className="app-sidebar__etiqueta">Perfil</span>
        </Link>
        <CerrarSesion className="app-sidebar__salir" />
      </div>
    </aside>
  );
}
