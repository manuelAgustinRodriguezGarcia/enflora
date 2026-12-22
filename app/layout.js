import { Suspense } from "react";
import { Fredoka, Inter } from "next/font/google";
import { headers } from "next/headers";
import { BotonNotificaciones } from "@/componentes/boton-notificaciones";
import { EnlacePerfil } from "@/componentes/enlace-perfil";
import { EnlacePerfilCliente } from "@/componentes/enlace-perfil-cliente";
import { RegistroServiceWorker } from "@/componentes/registro-service-worker";
import { MarcaEncabezado } from "@/componentes/marca-encabezado";
import { AjusteTecladoViewport } from "@/componentes/ajuste-teclado-viewport";
import { BottomNav } from "@/componentes/bottom-nav";
import { SidebarApp } from "@/componentes/sidebar-app";
import { BannerPublicitario } from "@/componentes/banner-publicitario";
import { BannerSecciones } from "@/componentes/banner-secciones";
import { IntersticialPublicitario } from "@/componentes/intersticial-publicitario";
import { ClaseCuerpo } from "@/componentes/clase-cuerpo";
import { ModalAccesoPrelanzamiento } from "@/componentes/modal-acceso-prelanzamiento";
import { ProveedorGuardSalidaFlora } from "@/componentes/flora/proveedor-guard-salida-flora";
import { ProveedorMotion } from "@/componentes/proveedor-motion";
import { esRutaDemo, usuarioBloqueadoPrelanzamiento } from "@/lib/acceso-prelanzamiento";
import { RUTA_INICIO } from "@/lib/navegacion";
import { esRutaPanelAdmin } from "@/lib/admin/secciones";
import { SCRIPT_ENTRADA_PWA } from "@/lib/pwa-entrada";
import { DESCRIPCION_INICIO, NOMBRE_MARCA } from "@/lib/seo";
import { configuracionLista } from "@/lib/supabase/configuracion";
import { superficieBannerSeccion } from "@/lib/promociones";
import { cargarBannerCultivos } from "@/lib/publicidad/selector";
import { crearClienteServidor, obtenerSesionRapida } from "@/lib/supabase/servidor";
import "@/estilos/principal.scss";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const fredoka = Fredoka({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-fredoka",
  display: "swap",
});

export const metadata = {
  metadataBase: new URL("https://enflora.com.ar"),
  title: {
    default: NOMBRE_MARCA,
    template: `%s | ${NOMBRE_MARCA}`,
  },
  description: DESCRIPCION_INICIO,
  applicationName: NOMBRE_MARCA,
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48", type: "image/x-icon" },
      { url: "/icon.png", sizes: "96x96", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: NOMBRE_MARCA,
    statusBarStyle: "default",
  },
  openGraph: {
    type: "website",
    locale: "es_AR",
    siteName: NOMBRE_MARCA,
    images: [
      {
        url: "/og/enflora.png",
        width: 1200,
        height: 630,
        alt: `${NOMBRE_MARCA}, aplicación de seguimiento de cultivos de cannabis`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/og/enflora.png"],
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#0B3D2A",
  colorScheme: "light",
};

function claseInicial(ruta) {
  if (ruta === "/") return "landing-cuerpo";
  if (esRutaPanelAdmin(ruta)) return "admin-cuerpo";
  if (ruta === "/expo-cannabis/admin") return "expo-admin-cuerpo";
  if (ruta.startsWith("/expo-cannabis/")) return "ruleta-cuerpo";
  return "";
}

async function BannerSeccionesCarga({ usuarioId }) {
  const supabase = await crearClienteServidor();
  const banners = await cargarBannerCultivos({ supabase, usuarioId });
  if (!Array.isArray(banners.campañas) || banners.campañas.length === 0) return null;
  return (
    <BannerSecciones>
      <BannerPublicitario campañas={banners.campañas} sutil={banners.sutil === true} />
    </BannerSecciones>
  );
}

export default async function Layout({ children }) {
  const ruta = (await headers()).get("x-enflora-ruta") || "";
  const esDemo = esRutaDemo(ruta);
  const esCompartir = ruta === "/compartir" || ruta.startsWith("/compartir/");
  const esShellPublico =
    ruta === "/" || ruta.startsWith("/expo-cannabis/") || esDemo || esRutaPanelAdmin(ruta) || esCompartir;
  const conSupabase = configuracionLista();
  const usuario = !esShellPublico && conSupabase ? await obtenerSesionRapida() : null;
  const bloqueado = usuarioBloqueadoPrelanzamiento(usuario, ruta);
  const claseCuerpo = claseInicial(ruta);

  return (
    <html lang="es-AR" className={`${fredoka.variable} ${inter.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_ENTRADA_PWA }} />
      </head>
      <body className={claseCuerpo || undefined}>
        <ClaseCuerpo />
        <AjusteTecladoViewport />
        <RegistroServiceWorker />
        <ProveedorMotion>
          <ProveedorGuardSalidaFlora>
            <a className="app-saltar" href="#contenido-principal">
              Saltar al contenido
            </a>
            <div className="app-marco">
              {conSupabase && !esCompartir ? <SidebarApp oculto={bloqueado} /> : null}
              {esCompartir ? null : (
                <header className="encabezado" inert={bloqueado || undefined}>
                  <MarcaEncabezado
                    alt={NOMBRE_MARCA}
                    href={usuario && !bloqueado && !esDemo ? RUTA_INICIO : "/"}
                  />
                  <div className="encabezado__acciones">
                    {conSupabase ? (
                      <BotonNotificaciones oculto={bloqueado} />
                    ) : null}
                    {conSupabase && !bloqueado ? (
                      usuario ? (
                        <Suspense fallback={<EnlacePerfilCliente />}>
                          <EnlacePerfil usuarioId={usuario.id} email={usuario.email} />
                        </Suspense>
                      ) : (
                        <EnlacePerfilCliente consultar />
                      )
                    ) : null}
                  </div>
                </header>
              )}
              <main className="pagina" id="contenido-principal" inert={bloqueado || undefined}>
                {conSupabase && usuario && !bloqueado && !esDemo && !esCompartir && !esShellPublico && superficieBannerSeccion(ruta) ? (
                  <Suspense fallback={null}>
                    <BannerSeccionesCarga usuarioId={usuario.id} />
                  </Suspense>
                ) : null}
                {children}
              </main>
            </div>
            {conSupabase && !esCompartir ? <BottomNav oculto={bloqueado} /> : null}
            {conSupabase && usuario && !bloqueado && !esDemo && !esCompartir ? <IntersticialPublicitario /> : null}
            <ModalAccesoPrelanzamiento abierto={bloqueado} />
          </ProveedorGuardSalidaFlora>
        </ProveedorMotion>
      </body>
    </html>
  );
}
