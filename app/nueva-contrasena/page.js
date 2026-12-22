import { redirect } from "next/navigation";
import { FormularioNuevaContrasena } from "@/componentes/formulario-nueva-contrasena";
import { MarcoAuth } from "@/componentes/marco-auth";
import { obtenerSesionRapida } from "@/lib/supabase/servidor";

export const metadata = {
  title: "Nueva contraseña",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function PaginaNuevaContrasena() {
  const sesion = await obtenerSesionRapida();

  if (!sesion) {
    redirect("/recuperar?enlace=invalido");
  }

  return (
    <MarcoAuth fondo="entrar">
      <FormularioNuevaContrasena />
    </MarcoAuth>
  );
}
