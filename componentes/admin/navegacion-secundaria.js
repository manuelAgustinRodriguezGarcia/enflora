"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { seccionSecundariaActiva } from "@/lib/navegacion-secundaria";

export function NavegacionSecundaria({ enlaces, etiqueta }) {
  const ruta = usePathname() || "";
  const hrefs = enlaces.map((enlace) => enlace.href);

  return (
    <nav className="admin-subnav" aria-label={etiqueta}>
      {enlaces.map((enlace) => {
        const actual = seccionSecundariaActiva(ruta, enlace.href, hrefs);
        return (
          <Link
            key={enlace.href}
            href={enlace.href}
            className="admin-subnav__enlace"
            aria-current={actual ? "page" : undefined}
            prefetch={false}
          >
            {enlace.titulo}
          </Link>
        );
      })}
    </nav>
  );
}
