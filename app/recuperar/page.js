import { FormularioRecuperar } from "@/componentes/formulario-recuperar";
import { MarcoAuth } from "@/componentes/marco-auth";

export const metadata = {
  title: "Recuperar contraseña",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function PaginaRecuperar({ searchParams }) {
  const parametros = await searchParams;
  const aviso =
    parametros.enlace === "invalido"
      ? "El enlace venció o no es válido. Pedí uno nuevo."
      : null;

  return (
    <MarcoAuth fondo="entrar">
      <FormularioRecuperar aviso={aviso} />
    </MarcoAuth>
  );
}
