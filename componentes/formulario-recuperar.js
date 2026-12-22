"use client";

import { Info } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { recuperarContrasena } from "@/app/acciones/sesion";
import { SpinnerCarga } from "@/componentes/spinner-carga";

export function FormularioRecuperar({ aviso }) {
  const [estado, accion, pendiente] = useActionState(recuperarContrasena, null);
  const mensaje = estado?.error || estado?.aviso || aviso;

  return (
    <>
      <section className="auth">
        <div className="auth__intro">
          <h1>Recuperar contraseña</h1>
          <p>Te mandamos un enlace a tu email para elegir una nueva.</p>
        </div>
        <form key={estado?.error || estado?.ok || "inicial"} className="formulario" action={accion}>
          <label className="formulario__campo">
            Email
            <input
              name="email"
              type="text"
              autoComplete="email"
              placeholder="flora.trico420@mail.com"
              defaultValue={estado?.email || ""}
            />
          </label>
          <button
            className="formulario__enviar"
            type="submit"
            disabled={pendiente}
            aria-busy={pendiente}
            aria-label={pendiente ? "Enviando enlace" : undefined}
          >
            {pendiente ? (
              <SpinnerCarga size={22} etiqueta="Enviando enlace" />
            ) : (
              "Enviar enlace"
            )}
          </button>
        </form>
        <p className="auth__alta">
          <Link href="/ingreso">Volver a iniciar sesión</Link>
        </p>
      </section>
      {mensaje ? (
        <p className="auth__aviso" role={estado?.error ? "alert" : "status"}>
          <Info size={16} strokeWidth={2} aria-hidden="true" />
          {mensaje}
        </p>
      ) : null}
    </>
  );
}
