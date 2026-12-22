import { IconoEtapa } from "@/componentes/icono-etapa";
import { SIN_DATOS } from "@/lib/comparacion-cultivos";

export function textoProduccionFinal(gramos) {
  if (gramos == null || gramos === "") return SIN_DATOS;
  return `${String(gramos).replace(".", ",")} g`;
}

export function PillProduccion({ gramos = null, className = "" }) {
  const texto = textoProduccionFinal(gramos);

  return (
    <span
      className={["pill-produccion", className].filter(Boolean).join(" ")}
      aria-label={`Producción final ${texto}`}
    >
      <IconoEtapa etapa="finalizado" className="pill-produccion__icono" />
      <span aria-hidden="true">{texto}</span>
    </span>
  );
}
