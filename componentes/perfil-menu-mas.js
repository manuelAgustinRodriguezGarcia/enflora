"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { UserRound } from "lucide-react";
import { cargarEncabezadoPerfil } from "@/app/perfil/acciones-encabezado";
import { AvatarUsuario } from "@/componentes/avatar-usuario";

const AVATAR_VACIO = { url: "", expira: 0 };
const VISTA_VACIA = { inicial: "", nombre: "", avatar: AVATAR_VACIO };

let pedidoPerfil = null;
let perfilListo = null;

function vistaDeDatos(datos) {
  if (!datos) return VISTA_VACIA;
  return {
    inicial: datos.inicial || "",
    nombre: datos.nombre || "",
    avatar: datos.avatar?.url ? datos.avatar : AVATAR_VACIO,
  };
}

export function precargarPerfilMenuMas() {
  if (perfilListo) return Promise.resolve(perfilListo);
  if (!pedidoPerfil) {
    pedidoPerfil = cargarEncabezadoPerfil()
      .then((datos) => {
        perfilListo = vistaDeDatos(datos);
        return perfilListo;
      })
      .catch(() => {
        pedidoPerfil = null;
        return VISTA_VACIA;
      });
  }
  return pedidoPerfil;
}

export function PerfilMenuMas({ onIr }) {
  const [vista, setVista] = useState(() => perfilListo || VISTA_VACIA);

  useEffect(() => {
    let vivo = true;
    precargarPerfilMenuMas().then((datos) => {
      if (!vivo) return;
      setVista(datos);
    });
    return () => {
      vivo = false;
    };
  }, []);

  const letra = String(vista.inicial || "").trim().slice(0, 1).toUpperCase();
  const nombre = String(vista.nombre || "").trim();
  const foto = vista.avatar?.url ? vista.avatar : AVATAR_VACIO;

  return (
    <Link href="/perfil" className="bottom-nav__perfil" onClick={onIr}>
      <span className="bottom-nav__perfil-foto">
        <AvatarUsuario url={foto.url || ""} expira={foto.expira || 0} alt="">
          {letra ? (
            <span aria-hidden="true">{letra}</span>
          ) : (
            <UserRound size={18} strokeWidth={1.75} aria-hidden="true" />
          )}
        </AvatarUsuario>
      </span>
      <span className="bottom-nav__perfil-nombre">{nombre || "Tu perfil"}</span>
      <span className="bottom-nav__perfil-ir">Ir a mi perfil</span>
    </Link>
  );
}
