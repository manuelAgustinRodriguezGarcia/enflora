"use client";

import { usePathname } from "next/navigation";
import { superficieBannerSeccion } from "@/lib/promociones";

export function BannerSecciones({ children }) {
  const pathname = usePathname();
  if (!superficieBannerSeccion(pathname)) return null;
  return <div className="banner-seccion">{children}</div>;
}
