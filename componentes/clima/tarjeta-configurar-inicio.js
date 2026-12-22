"use client";

import { useState } from "react";
import { guardarInteresClima } from "@/app/cultivos/[id]/clima/acciones";
import { Boton, EnlaceBoton } from "@/componentes/boton";

export function TarjetaConfigurarInicio() {
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState("");

  async function ignorar() {
    if (guardando) return;
    setGuardando(true);
    setFallo("");
    const resultado = await guardarInteresClima(false);
    setGuardando(false);
    if (!resultado?.ok) {
      setFallo(resultado?.mensaje || "No se pudo guardar la preferencia.");
    }
  }

  return (
    <li>
      <article className="clima-mini clima-mini--configurar">
        <div className="clima-mini__configurar">
          <p className="clima-mini__configurar-texto">Configurá el clima para que Flora te pueda avisar sobre posibles lluvias.</p>
          <div className="clima-mini__configurar-acciones">
            <EnlaceBoton href="/perfil#clima">Ir a clima</EnlaceBoton>
            <Boton type="button" variante="secundario" onClick={ignorar} disabled={guardando}>
              Ignorar
            </Boton>
          </div>
          {fallo ? (
            <p className="clima-mini__configurar-error" role="alert">
              {fallo}
            </p>
          ) : null}
        </div>
      </article>
    </li>
  );
}
