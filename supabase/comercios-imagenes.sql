-- ENFLORA — imágenes propias de un comercio.
--
-- Migración incremental y autónoma. Aplicarla a mano, una sola vez, después de
-- supabase/publicidad-storage.sql. No la ejecuta la aplicación.
-- No modifica partners.sql, admin-partners.sql, promociones.sql,
-- publicidad-piezas.sql, publicidad-storage.sql ni publicidad-selector.sql.
-- No cambia el bucket enflora-publicidad ni las piezas de campaña.
--
-- El logo y el banner del comercio pueden seguir siendo una URL https externa.
-- Si apuntan al bucket privado, la referencia permanente tiene que ser
-- comercios/{comercio}/{logo|banner}/{archivo}.jpg|jpeg|png|webp
-- y no puede ser una URL firmada. El sitio y el destino del clic no pueden
-- apuntar a ese almacenamiento.
--
-- Ejecución autónoma. Incluir el archivo completo en un único envío.
-- Ya trae begin y commit: no envolverlo en otra transacción.

begin;

do $comercios_imagenes_previo$
begin
  if to_regclass('public.comercios_asociados') is null or to_regclass('storage.buckets') is null then
    raise exception 'comercios_imagenes: faltan comercios_asociados o storage.buckets. Aplicá publicidad-storage.sql. No se modifica la base.';
  end if;
  if not exists (
    select 1
    from storage.buckets as b
    where b.id = 'enflora-publicidad'
      and b.public is false
  ) then
    raise exception 'comercios_imagenes: el bucket enflora-publicidad tiene que existir y ser privado. No se modifica.';
  end if;
end
$comercios_imagenes_previo$;

create or replace function public.comercios_marca_almacen(p_url text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_baja text;
  v_corte integer;
  v_camino text;
begin
  v_baja := pg_catalog.lower(pg_catalog.btrim(coalesce(p_url, '')));
  if v_baja = '' then
    return false;
  end if;
  v_corte := pg_catalog.strpos(v_baja, '?');
  if v_corte = 0 or (pg_catalog.strpos(v_baja, '#') > 0 and (v_corte = 0 or pg_catalog.strpos(v_baja, '#') < v_corte)) then
    v_corte := pg_catalog.strpos(v_baja, '#');
  end if;
  if v_corte > 0 then
    v_camino := pg_catalog.substring(v_baja, 1, v_corte - 1);
  else
    v_camino := v_baja;
  end if;
  if pg_catalog.strpos(v_camino, '/storage/v1/') = 0 then
    return false;
  end if;
  return pg_catalog.strpos(v_camino, '/enflora-publicidad/') > 0
    or pg_catalog.right(v_camino, pg_catalog.char_length('/enflora-publicidad')) = '/enflora-publicidad';
end;
$$;

create or replace function public.comercios_afirmar_imagen(p_url text, p_id uuid, p_rol text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_url text;
  v_baja text;
  v_camino text;
  v_corte integer;
  v_pos integer;
  v_ruta text;
  v_marca text := '/storage/v1/object/enflora-publicidad/';
begin
  v_url := pg_catalog.btrim(coalesce(p_url, ''));
  if v_url = '' then
    return;
  end if;
  v_baja := pg_catalog.lower(v_url);
  if pg_catalog.left(v_baja, 5) = 'data:' or pg_catalog.left(v_baja, 5) = 'blob:' then
    raise exception 'comercios_imagenes: no se guardan datos embebidos ni vistas locales.';
  end if;
  if not public.comercios_marca_almacen(v_url) then
    return;
  end if;
  if p_rol is distinct from 'logo' and p_rol is distinct from 'banner' then
    raise exception 'comercios_imagenes: la imagen no tiene un uso permitido.';
  end if;

  v_corte := pg_catalog.strpos(v_baja, '?');
  if v_corte = 0 or (pg_catalog.strpos(v_baja, '#') > 0 and (v_corte = 0 or pg_catalog.strpos(v_baja, '#') < v_corte)) then
    v_corte := pg_catalog.strpos(v_baja, '#');
  end if;
  if v_corte > 0 then
    v_camino := pg_catalog.substring(v_baja, 1, v_corte - 1);
  else
    v_camino := v_baja;
  end if;

  if pg_catalog.strpos(v_baja, '?') > 0
     or pg_catalog.strpos(v_baja, '#') > 0
     or pg_catalog.strpos(v_camino, '/object/sign/') > 0
     or pg_catalog.strpos(v_camino, '/render/image/') > 0
     or pg_catalog.strpos(v_baja, 'token=') > 0
     or pg_catalog.strpos(v_camino, '/object/public/') > 0
     or pg_catalog.strpos(v_camino, '/object/authenticated/') > 0
  then
    raise exception 'comercios_imagenes: no se guarda una URL firmada ni temporal.';
  end if;

  v_pos := pg_catalog.strpos(v_camino, v_marca);
  if v_pos = 0 then
    raise exception 'comercios_imagenes: la referencia administrada no tiene una ruta válida.';
  end if;
  v_ruta := pg_catalog.substring(v_camino, v_pos + pg_catalog.char_length(v_marca));
  if v_ruta !~ '^comercios/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/(logo|banner)/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
     or pg_catalog.split_part(v_ruta, '/', 2) is distinct from pg_catalog.lower(p_id::text)
     or pg_catalog.split_part(v_ruta, '/', 3) is distinct from p_rol
  then
    raise exception 'comercios_imagenes: la imagen no pertenece a este comercio.';
  end if;
end;
$$;

create or replace function public.comercios_revisar_imagenes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.comercios_marca_almacen(new.sitio_web) or public.comercios_marca_almacen(new.banner_enlace) then
    raise exception 'comercios_imagenes: el sitio y el destino del banner no pueden apuntar al almacenamiento.';
  end if;
  perform public.comercios_afirmar_imagen(new.logo_url, new.id, 'logo');
  perform public.comercios_afirmar_imagen(new.banner_url, new.id, 'banner');
  return new;
end;
$$;

drop trigger if exists comercios_asociados_revisar_imagenes on public.comercios_asociados;
create trigger comercios_asociados_revisar_imagenes
before insert or update of logo_url, banner_url, sitio_web, banner_enlace
on public.comercios_asociados
for each row execute function public.comercios_revisar_imagenes();

revoke all on function public.comercios_marca_almacen(text) from public, anon, authenticated, service_role;
revoke all on function public.comercios_afirmar_imagen(text, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.comercios_revisar_imagenes() from public, anon, authenticated, service_role;

commit;
