import { notFound } from "next/navigation";
import { Juego420Demo } from "@/componentes/demo/juego-420-demo";
import { demoJuego420Habilitada } from "@/lib/demo/juego-420-demo";

export const metadata = {
  title: "Demostración · La Ruleta 420",
  description: "Recorrido local del Juego 420. No registra partidas, contactos ni premios.",
  robots: { index: false, follow: false },
};

export default function PaginaDemoJuego420() {
  if (!demoJuego420Habilitada()) notFound();
  return <Juego420Demo />;
}
