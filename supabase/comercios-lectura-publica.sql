-- ENFLORA — lectura pública limitada de comercios asociados.
--
-- Migración incremental y autónoma. Aplicarla a mano, una sola vez, después de
-- supabase/comercios-alta-admin.sql. No la ejecuta la aplicación.
-- No modifica filas. No abre el bucket enflora-publicidad.
--
-- anon y authenticated necesitan SELECT para:
--   * el directorio y el banner de respaldo (lib/publicidad.js)
--   * /api/publicidad/comercios/[id]/[rol]
--   * la política RLS de partners_campanas, que consulta el comercio
--
-- Columnas públicas:
--   id, nombre, logo_url, rubro, sitio_web, plan, fecha_inicio, fecha_fin,
--   banner_url, banner_enlace, activo, aprobado, estado_revision
--
-- estado_revision entra porque la política de campañas lo exige. En una fila
-- visible por RLS vale 'aprobado' cuando aprobado y activo son verdaderos.
-- fecha_creacion queda fuera: es dato interno de alta.
--
-- La política comercios_asociados_lectura_publica sigue filtrando:
-- aprobado, activo y vigencia. Pendientes, rechazados e inactivos no salen.
-- No hay GRANT SELECT de tabla completa.
--
-- Ejecución autónoma. Incluir el archivo completo en un único envío.
-- Ya trae begin y commit: no envolverlo en otra transacción.

begin;

do $comercios_lectura_publica_previo$
begin
  if to_regclass('public.comercios_asociados') is null then
    raise exception 'comercios_lectura_publica: falta comercios_asociados. Aplicá partners.sql. No se modifica la base.';
  end if;
  if not exists (
    select 1
    from pg_policy pol
    where pol.polrelid = 'public.comercios_asociados'::regclass
      and pol.polname = 'comercios_asociados_lectura_publica'
  ) then
    raise exception 'comercios_lectura_publica: falta la política comercios_asociados_lectura_publica. No se modifica la base.';
  end if;
end
$comercios_lectura_publica_previo$;

revoke all on table public.comercios_asociados from public, anon, authenticated;

grant select (
  id,
  nombre,
  logo_url,
  rubro,
  sitio_web,
  plan,
  fecha_inicio,
  fecha_fin,
  banner_url,
  banner_enlace,
  activo,
  aprobado,
  estado_revision
) on table public.comercios_asociados to anon, authenticated;

commit;
