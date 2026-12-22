-- ENFLORA — el alta de un comercio por administración nace aprobado y activo.
--
-- Migración incremental y autónoma. Aplicarla a mano, una sola vez, después de
-- supabase/comercios-imagenes.sql. No la ejecuta la aplicación.
-- No modifica partners.sql, admin-partners.sql, promociones.sql,
-- publicidad-piezas.sql, publicidad-storage.sql, publicidad-selector.sql
-- ni comercios-imagenes.sql.
--
-- Un comercio creado por administración no es una solicitud: nace aprobado y
-- activo. Las solicitudes siguen en partners_solicitudes y no se tocan.
-- Esta migración no aprueba, no activa y no reescribe comercios existentes.
-- Activar desde el panel sigue el flujo vigente: primero aprobar, después
-- activar. Activar un pendiente sigue devolviendo no_aprobado.
--
-- No ejecutar supabase/comercios-alta-activa.sql: ese archivo aprueba en masa
-- los comercios pendientes.
--
-- Ejecución autónoma. Incluir el archivo completo en un único envío.
-- Ya trae begin y commit: no envolverlo en otra transacción.

begin;

do $comercios_alta_admin_previo$
begin
  if to_regclass('public.comercios_asociados') is null then
    raise exception 'comercios_alta_admin: falta comercios_asociados. Aplicá admin-partners.sql. No se modifica la base.';
  end if;
  if to_regprocedure('public.alta_comercio_partners_admin(uuid, text, text, text, text, text, text, text, text, text)') is null
     or to_regprocedure('public.estado_comercio_partners_admin(uuid, uuid, text)') is null
     or to_regprocedure('public.partners_admin_auditar(uuid, text, text, uuid, text, text)') is null
     or to_regprocedure('public.partners_admin_url(text, boolean)') is null then
    raise exception 'comercios_alta_admin: faltan las funciones de partners. Aplicá admin-partners.sql. No se modifica la base.';
  end if;
end
$comercios_alta_admin_previo$;

create or replace function public.alta_comercio_partners_admin(
  p_admin uuid,
  p_nombre text,
  p_rubro text,
  p_sitio text,
  p_plan text,
  p_inicio text,
  p_fin text,
  p_logo text,
  p_banner text,
  p_enlace text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_inicio date;
  v_fin date;
  v_sitio text;
  v_logo text;
  v_banner text;
  v_enlace text;
  v_id uuid;
  v_nombre text;
  v_rubro text;
begin
  if p_admin is null or p_plan is null or p_plan not in ('presencia', 'visibilidad', 'inteligente') then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;
  v_nombre := pg_catalog.btrim(coalesce(p_nombre, ''));
  v_rubro := pg_catalog.btrim(coalesce(p_rubro, ''));
  if pg_catalog.char_length(v_nombre) not between 2 and 120 or pg_catalog.char_length(v_rubro) > 80 then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;
  begin
    v_inicio := p_inicio::date;
  exception when others then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end;
  v_fin := null;
  if pg_catalog.btrim(coalesce(p_fin, '')) <> '' then
    begin
      v_fin := p_fin::date;
    exception when others then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
    end;
  end if;
  if v_fin is not null and v_fin < v_inicio then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;
  v_sitio := public.partners_admin_url(p_sitio, false);
  v_logo := public.partners_admin_url(p_logo, false);
  v_banner := public.partners_admin_url(p_banner, false);
  v_enlace := public.partners_admin_url(p_enlace, false);
  if v_sitio is null or v_logo is null or v_banner is null or v_enlace is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;

  insert into public.comercios_asociados (
    nombre, rubro, sitio_web, plan, fecha_inicio, fecha_fin, logo_url, banner_url, banner_enlace,
    activo, aprobado, estado_revision
  ) values (
    v_nombre, nullif(v_rubro, ''), nullif(v_sitio, ''), p_plan, v_inicio, v_fin,
    nullif(v_logo, ''), nullif(v_banner, ''), nullif(v_enlace, ''),
    true, true, 'aprobado'
  )
  returning id into v_id;

  perform public.partners_admin_auditar(p_admin, 'alta_comercio', 'comercio', v_id, '', 'activo');
  return pg_catalog.jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.alta_comercio_partners_admin(uuid, text, text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.alta_comercio_partners_admin(uuid, text, text, text, text, text, text, text, text, text) to service_role;

commit;
