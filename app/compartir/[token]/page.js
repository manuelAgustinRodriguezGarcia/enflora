import { headers } from "next/headers";
import { VistaPublicaCompartir } from "@/componentes/compartir/vista-publica-compartir";
import { tokenCompartirValido } from "@/lib/compartir-cultivo";
import { hashTokenCompartir } from "@/lib/compartir-cultivo-cripto";
import { ipDeSolicitud, permitirSolicitudCompartir } from "@/lib/compartir-cultivo-limites";
import { leerCompartidoPublico } from "@/lib/compartir-cultivo-servicio";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Cultivo compartido",
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
  referrer: "no-referrer",
};

function PantallaNoDisponible() {
  return (
    <VistaPublicaCompartir
      disponible={false}
      contenido={null}
      token=""
    />
  );
}

export default async function PaginaCompartirCultivo({ params }) {
  const { token } = await params;
  const cabeceras = await headers();
  const ip = ipDeSolicitud({ headers: cabeceras });

  if (!tokenCompartirValido(token) || !permitirSolicitudCompartir("publico", ip)) {
    return <PantallaNoDisponible />;
  }

  const hash = hashTokenCompartir(token);
  const lectura = hash ? await leerCompartidoPublico(hash) : { estado: "no_disponible" };
  if (lectura.estado !== "ok" || !lectura.contenido) {
    return <PantallaNoDisponible />;
  }

  return <VistaPublicaCompartir disponible contenido={lectura.contenido} token={token} />;
}
