import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DatosEstructurados } from "@/componentes/datos-estructurados";
import { Landing, PreciosLanding, PreciosLandingFallback } from "@/componentes/landing/landing";
import { DESCRIPCION_INICIO, metadatosPublicos, TITULO_INICIO } from "@/lib/seo";

export const metadata = metadatosPublicos({
  titulo: TITULO_INICIO,
  descripcion: DESCRIPCION_INICIO,
  canonical: "https://enflora.com.ar/",
});

export default async function PaginaInicio({ searchParams }) {
  const parametros = await searchParams;
  const codigo = typeof parametros?.code === "string" ? parametros.code : "";
  const token = typeof parametros?.token_hash === "string" ? parametros.token_hash : "";

  if (codigo || token) {
    const consulta = new URLSearchParams();
    if (codigo) consulta.set("code", codigo);
    if (token) consulta.set("token_hash", token);
    if (typeof parametros.type === "string") consulta.set("type", parametros.type);
    const destino = parametros.type === "recovery" ? "/correo/recuperar" : "/correo/confirmar";
    redirect(`${destino}?${consulta.toString()}`);
  }

  return (
    <>
      <DatosEstructurados />
      <Landing
        precios={
          <Suspense fallback={<PreciosLandingFallback />}>
            <PreciosLanding />
          </Suspense>
        }
      />
    </>
  );
}
