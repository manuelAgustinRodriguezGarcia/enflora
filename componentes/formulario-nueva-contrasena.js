"use client";

import { Info } from "lucide-react";
import { useActionState, useState } from "react";
import { actualizarContrasena } from "@/app/acciones/sesion";
import { SpinnerCarga } from "@/componentes/spinner-carga";

function IconoCandado({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="6" y="11" width="12" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function IconoOjo() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"
      />
      <circle fill="none" stroke="currentColor" strokeWidth="2" cx="12" cy="12" r="3" />
    </svg>
  );
}

function IconoOjoTachado() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M3 3l18 18" />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        d="M10.6 6.2A11 11 0 0 1 12 6c6.5 0 10 6 10 6a18 18 0 0 1-3.8 4.4M6.2 6.2C3.8 7.9 2 12 2 12a18 18 0 0 0 7 6"
      />
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

export function FormularioNuevaContrasena() {
  const [estado, accion, pendiente] = useActionState(actualizarContrasena, null);
  const [visible, setVisible] = useState(false);

  return (
    <>
      <section className="auth">
        <div className="auth__intro">
          <h1>Nueva contraseña</h1>
          <p>Elegí una contraseña con minúscula, mayúscula y un número.</p>
        </div>
        <form key={estado?.error || "inicial"} className="formulario" action={accion}>
          <label className="formulario__campo">
            Contraseña
            <span className="formulario__clave">
              <IconoCandado className="formulario__icono" />
              <input
                name="contrasena"
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                placeholder="••••••••"
              />
              <button
                className="formulario__revelar"
                type="button"
                aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
                aria-pressed={visible}
                onClick={() => setVisible((valor) => !valor)}
              >
                {visible ? <IconoOjoTachado /> : <IconoOjo />}
              </button>
            </span>
          </label>
          <label className="formulario__campo">
            Confirmar contraseña
            <span className="formulario__clave">
              <IconoCandado className="formulario__icono" />
              <input
                name="confirmar_contrasena"
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                placeholder="••••••••"
              />
            </span>
          </label>
          <button
            className="formulario__enviar"
            type="submit"
            disabled={pendiente}
            aria-busy={pendiente}
            aria-label={pendiente ? "Guardando contraseña" : undefined}
          >
            {pendiente ? (
              <SpinnerCarga size={22} etiqueta="Guardando contraseña" />
            ) : (
              "Guardar contraseña"
            )}
          </button>
        </form>
      </section>
      {estado?.error ? (
        <p className="auth__aviso" role="alert">
          <Info size={16} strokeWidth={2} aria-hidden="true" />
          {estado.error}
        </p>
      ) : null}
    </>
  );
}
