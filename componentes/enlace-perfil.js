import { EnlacePerfilCliente } from "@/componentes/enlace-perfil-cliente";
import { leerEncabezadoPerfil } from "@/lib/perfil/inicial-encabezado";

async function encabezadoOConsulta(usuarioId, email) {
  try {
    return await leerEncabezadoPerfil(usuarioId, email);
  } catch {
    return null;
  }
}

export async function EnlacePerfil({ usuarioId, email }) {
  if (!usuarioId) return <EnlacePerfilCliente consultar />;

  const encabezado = await encabezadoOConsulta(usuarioId, email);
  if (!encabezado) return <EnlacePerfilCliente consultar />;
  return <EnlacePerfilCliente inicial={encabezado.inicial} avatar={encabezado.avatar} resuelto />;
}
