-- ENFLORA — almacenamiento de piezas publicitarias.
--
-- Migración incremental y autónoma. Aplicarla a mano, en una sola transacción,
-- después de supabase/publicidad-piezas.sql. No la ejecuta la aplicación.
-- No modifica partners.sql, admin-partners.sql, promociones.sql ni publicidad-piezas.sql.
-- No toca el bucket enflora-fotos ni las fotos de cultivos.
--
-- El bucket es privado. No hay políticas para anon ni authenticated: un usuario
-- común no puede subir, leer ni borrar. El servidor administrativo usa service_role,
-- que en Supabase no pasa por esas políticas. La publicación pública queda para
-- el sprint del selector: recién ahí se puede abrir la lectura de objetos que ya
-- estén referenciados por una campaña visible. Este archivo no la abre.
--
-- El tope del bucket es 2 MiB porque Storage admite un solo límite por bucket.
-- El banner se rechaza en la aplicación al superar 1 MiB.
-- La referencia permanente es una URL https sin token. La vista previa usa una
-- URL firmada que no se guarda en partners_piezas.
-- Si el bucket ya existe con otro público, otro tope u otros tipos, esta
-- migración aborta y no lo reescribe.

-- Ejecución autónoma. Incluir el archivo completo en un único envío.
begin;

do $publicidad_storage_previo$
begin
  if to_regclass('public.partners_piezas') is null or to_regclass('storage.buckets') is null then
    raise exception 'publicidad_storage: faltan partners_piezas o storage.buckets. Aplicá publicidad-piezas.sql en Supabase. No se modifica la base.';
  end if;
end
$publicidad_storage_previo$;

do $publicidad_storage_bucket$
declare
  v_public boolean;
  v_limite bigint;
  v_tipos text[];
  v_nombre text;
  v_esperados text[] := array['image/jpeg', 'image/png', 'image/webp'];
begin
  select b.public, b.file_size_limit, b.allowed_mime_types, b.name
    into v_public, v_limite, v_tipos, v_nombre
  from storage.buckets as b
  where b.id = 'enflora-publicidad';

  if not found then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('enflora-publicidad', 'enflora-publicidad', false, 2097152, v_esperados);
  elsif v_public is distinct from false
     or v_nombre is distinct from 'enflora-publicidad'
     or v_limite is distinct from 2097152
     or v_tipos is distinct from v_esperados
  then
    raise exception 'publicidad_storage: el bucket enflora-publicidad ya existe con una configuración incompatible. No se modifica.';
  end if;
end
$publicidad_storage_bucket$;

create or replace function public.partners_piezas_revisar_imagen()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_url text;
  v_baja text;
  v_camino text;
  v_corte integer;
  v_ruta text;
  v_marca text := '/storage/v1/object/enflora-publicidad/';
  v_pos integer;
begin
  v_url := pg_catalog.btrim(coalesce(new.imagen_url, ''));
  v_baja := pg_catalog.lower(v_url);
  if pg_catalog.left(v_baja, 5) = 'data:'
     or pg_catalog.left(v_baja, 5) = 'blob:'
  then
    raise exception 'publicidad_storage: no se guardan datos embebidos ni vistas locales.';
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

  if pg_catalog.strpos(v_camino, '/storage/v1/') = 0
     or (
       pg_catalog.strpos(v_camino, '/enflora-publicidad/') = 0
       and pg_catalog.right(v_camino, pg_catalog.char_length('/enflora-publicidad')) is distinct from '/enflora-publicidad'
     )
  then
    return new;
  end if;

  if pg_catalog.strpos(v_baja, '?') > 0
     or pg_catalog.strpos(v_baja, '#') > 0
     or pg_catalog.strpos(v_camino, '/object/sign/') > 0
     or pg_catalog.strpos(v_camino, '/render/image/') > 0
     or pg_catalog.strpos(v_baja, 'token=') > 0
  then
    raise exception 'publicidad_storage: no se guarda una URL firmada ni temporal.';
  end if;

  v_pos := pg_catalog.strpos(v_camino, v_marca);
  if v_pos = 0
     or pg_catalog.strpos(v_camino, '/object/public/') > 0
     or pg_catalog.strpos(v_camino, '/object/authenticated/') > 0
  then
    raise exception 'publicidad_storage: la referencia administrada no tiene una ruta válida.';
  end if;

  v_ruta := pg_catalog.substring(v_camino, v_pos + pg_catalog.char_length(v_marca));
  if v_ruta !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
     or pg_catalog.split_part(v_ruta, '/', 1) is distinct from pg_catalog.lower(new.campana_id::text)
  then
    raise exception 'publicidad_storage: la imagen no pertenece a esta campaña.';
  end if;
  return new;
end;
$$;

drop trigger if exists partners_piezas_revisar_imagen on public.partners_piezas;
create trigger partners_piezas_revisar_imagen
before insert or update of imagen_url, campana_id on public.partners_piezas
for each row execute function public.partners_piezas_revisar_imagen();

revoke all on function public.partners_piezas_revisar_imagen() from public, anon, authenticated, service_role;

commit;
