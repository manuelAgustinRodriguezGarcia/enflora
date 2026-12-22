-- ENFLORA — piezas publicitarias por campaña.
--
-- Migración incremental. Aplicarla a mano, en una sola transacción, después de
-- supabase/partners.sql, supabase/admin-partners.sql y supabase/promociones.sql.
-- No la ejecuta la aplicación. No borra comercios, campañas, eventos ni frecuencia.
-- No copia pieza_url. No crea buckets. No abre las piezas al navegador.
--
-- Se puede correr dos veces sobre una base compatible: no duplica filas ni
-- vuelve a encender una pieza que el administrador desactivó.
-- Si partners_piezas ya existe con otras columnas, aborta antes de cambiar nada.
--
-- Transición del selector (sprint siguiente, todavía no conectado):
--   piezas_preparadas = false y sin filas: campaña heredada. Las pantallas
--   actuales siguen leyendo pieza_url, ubicacion y formato de partners_campanas.
--   piezas_preparadas = true: el selector solo podrá usar partners_piezas
--   con activa = true. Si la lista quedó vacía o todas están inactivas, no debe reaparecer el banner heredado.
-- Una campaña interna de solo texto puede guardarse con cero piezas. Eso la
-- marca como preparada y no inventa una imagen.
--
-- Carga directa, más adelante y en otro script: un bucket público distinto de
-- enflora-fotos (por ejemplo enflora-publicidad), con JPEG, PNG y WEBP y un
-- tope de peso. imagen_url seguiría siendo https. Este archivo no crea buckets.
--
-- Métricas por pieza, más adelante y en otro script: agregar
-- partners_eventos.pieza_id, nulo para los eventos ya guardados. Comprobar que
-- la pieza pertenezca a la campaña del evento. Conservar la unicidad actual
-- (campana_id, tipo, token) de las filas viejas y sumar unicidad
-- (pieza_id, tipo, token) solo cuando haya pieza. No atribuir tokens históricos.
-- La frecuencia del anuncio de pantalla completa no debe reutilizar la marca
-- del modal de Inicio ni la de los banners: partners_frecuencia sigue por
-- campaña y el intersticial necesita su propia marca por formato.
-- Una imagen oculta, fallida o fuera de pantalla no debe contar como impresión.

-- Ejecución autónoma. Incluir el archivo completo en un único envío.
begin;

do $publicidad_piezas_previo$
declare
  v_altas integer;
  v_ediciones integer;
  v_args text;
  v_columnas text;
begin
  if to_regclass('public.partners_campanas') is null
     or to_regclass('public.partners_eventos') is null
     or to_regclass('public.partners_auditoria') is null
     or to_regclass('public.comercios_asociados') is null
  then
    raise exception 'publicidad_piezas: faltan las tablas de partners. Aplicá partners.sql, admin-partners.sql y promociones.sql. No se borra ni se reaplica el historial.';
  end if;

  -- Las usa el guardado. Detectar versiones incompatibles antes del DDL.
  if not exists (
    select 1 from pg_catalog.pg_proc as p
    where p.oid = pg_catalog.to_regprocedure('public.partners_admin_url(text,boolean)')
      and p.prokind = 'f' and p.prorettype = 'pg_catalog.text'::regtype
      and not p.proretset
  ) then
    raise exception 'publicidad_piezas: falta partners_admin_url(text,boolean) con retorno text o es incompatible.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_proc as p
    where p.oid = pg_catalog.to_regprocedure('public.partners_admin_auditar(uuid,text,text,uuid,text,text)')
      and p.prokind = 'f' and p.prorettype = 'pg_catalog.void'::regtype
      and not p.proretset
  ) then
    raise exception 'publicidad_piezas: falta partners_admin_auditar(uuid,text,text,uuid,text,text) con retorno void o es incompatible.';
  end if;

  select coalesce(string_agg(requerida.nombre, ', ' order by requerida.nombre), '')
    into v_columnas
  from (
    values
      ('tipo'), ('formato'), ('pieza_url'), ('ubicacion'), ('estado'), ('comercio_id')
  ) as requerida(nombre)
  where not exists (
    select 1
    from information_schema.columns as columna
    where columna.table_schema = 'public'
      and columna.table_name = 'partners_campanas'
      and columna.column_name = requerida.nombre
  );
  if v_columnas <> '' then
    raise exception 'publicidad_piezas: partners_campanas no tiene las columnas de promociones.sql (%). No se modifica la base.', v_columnas;
  end if;

  select count(*)::integer into v_altas
  from pg_catalog.pg_proc as proc
  join pg_catalog.pg_namespace as esquema on esquema.oid = proc.pronamespace
  where esquema.nspname = 'public'
    and proc.proname = 'alta_campana_partners_admin'
    and proc.prokind = 'f';
  if v_altas <> 1 then
    raise exception 'publicidad_piezas: se esperaba una sola alta_campana_partners_admin y hay %. No se eliminan sobrecargas.', v_altas;
  end if;
  select pg_catalog.pg_get_function_identity_arguments(proc.oid)
    into v_args
  from pg_catalog.pg_proc as proc
  join pg_catalog.pg_namespace as esquema on esquema.oid = proc.pronamespace
  where esquema.nspname = 'public'
    and proc.proname = 'alta_campana_partners_admin'
    and proc.prokind = 'f';
  if v_args is distinct from 'p_admin uuid, p_comercio text, p_nombre text, p_pieza text, p_ubicacion text, p_enlace text, p_inicio text, p_fin text, p_prioridad integer, p_tipo text, p_formato text, p_segmentos text, p_titulo text, p_descripcion text, p_cta text, p_frecuencia integer, p_anunciar text, p_upsell text' then
    raise exception 'publicidad_piezas: alta_campana_partners_admin no coincide con promociones.sql (18 argumentos y p_comercio text). Firma actual: %', coalesce(v_args, 'ausente');
  end if;

  select count(*)::integer into v_ediciones
  from pg_catalog.pg_proc as proc
  join pg_catalog.pg_namespace as esquema on esquema.oid = proc.pronamespace
  where esquema.nspname = 'public'
    and proc.proname = 'editar_campana_partners_admin'
    and proc.prokind = 'f';
  if v_ediciones <> 1 then
    raise exception 'publicidad_piezas: se esperaba una sola editar_campana_partners_admin y hay %. No se eliminan sobrecargas.', v_ediciones;
  end if;
  select pg_catalog.pg_get_function_identity_arguments(proc.oid)
    into v_args
  from pg_catalog.pg_proc as proc
  join pg_catalog.pg_namespace as esquema on esquema.oid = proc.pronamespace
  where esquema.nspname = 'public'
    and proc.proname = 'editar_campana_partners_admin'
    and proc.prokind = 'f';
  if v_args is distinct from 'p_admin uuid, p_id uuid, p_comercio text, p_nombre text, p_pieza text, p_ubicacion text, p_enlace text, p_inicio text, p_fin text, p_prioridad integer, p_tipo text, p_formato text, p_segmentos text, p_titulo text, p_descripcion text, p_cta text, p_frecuencia integer, p_anunciar text, p_upsell text' then
    raise exception 'publicidad_piezas: editar_campana_partners_admin no coincide con promociones.sql (19 argumentos y p_comercio text). Firma actual: %', coalesce(v_args, 'ausente');
  end if;

  if exists (
    select 1
    from information_schema.columns as columna
    where columna.table_schema = 'public'
      and columna.table_name = 'partners_campanas'
      and columna.column_name = 'piezas_preparadas'
      and (columna.udt_name <> 'bool' or columna.is_nullable <> 'NO')
  ) or exists (
    select 1
    from information_schema.columns as columna
    where columna.table_schema = 'public'
      and columna.table_name = 'partners_campanas'
      and columna.column_name = 'piezas_version'
      and (columna.udt_name <> 'int4' or columna.is_nullable <> 'NO')
  ) then
    raise exception 'publicidad_piezas: partners_campanas ya tiene piezas_preparadas o piezas_version con un tipo incompatible.';
  end if;

  if to_regclass('public.partners_piezas') is not null then
    select coalesce(string_agg(columna.column_name || ' ' || columna.udt_name || ' ' || columna.is_nullable, ', ' order by columna.column_name), '')
      into v_columnas
    from information_schema.columns as columna
    where columna.table_schema = 'public'
      and columna.table_name = 'partners_piezas';
    if v_columnas is distinct from 'activa bool NO, actualizada_en timestamptz NO, campana_id uuid NO, creada_en timestamptz NO, enlace text YES, formato text NO, id uuid NO, imagen_url text NO, posicion int4 NO, texto_alt text NO, ubicacion text NO' then
      raise exception 'publicidad_piezas: public.partners_piezas existe con una estructura incompatible (%). No se modifica la base.', v_columnas;
    end if;

    -- Si ya existía, CREATE TABLE IF NOT EXISTS no agregará las claves.
    if not exists (
      select 1
      from pg_catalog.pg_constraint as c
      join pg_catalog.pg_attribute as a on a.attrelid = c.conrelid
      where c.conrelid = pg_catalog.to_regclass('public.partners_piezas')
        and c.contype = 'p' and c.conkey = array[a.attnum]
        and a.attname = 'id' and not a.attisdropped and a.atthasdef
    ) or not exists (
      select 1
      from pg_catalog.pg_constraint as c
      join pg_catalog.pg_attribute as a on a.attrelid = c.conrelid
      join pg_catalog.pg_attribute as b on b.attrelid = c.confrelid
      where c.conrelid = pg_catalog.to_regclass('public.partners_piezas')
        and c.confrelid = pg_catalog.to_regclass('public.partners_campanas')
        and c.contype = 'f' and c.confdeltype = 'r' and c.convalidated
        and c.conkey = array[a.attnum] and c.confkey = array[b.attnum]
        and a.attname = 'campana_id' and not a.attisdropped
        and b.attname = 'id' and not b.attisdropped
    ) then
      raise exception 'publicidad_piezas: partners_piezas tiene una estructura incompatible. Revisar clave primaria de id, su valor por defecto y referencia a la campaña.';
    end if;
  end if;
end
$publicidad_piezas_previo$;

alter table public.partners_campanas
  add column if not exists piezas_preparadas boolean not null default false;

alter table public.partners_campanas
  add column if not exists piezas_version integer not null default 0;

do $publicidad_piezas_version$
begin
  alter table public.partners_campanas
    add constraint partners_campanas_piezas_version_valida
    check (piezas_version >= 0);
exception
  when duplicate_object then null;
end
$publicidad_piezas_version$;

create table if not exists public.partners_piezas (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  campana_id uuid not null references public.partners_campanas (id) on delete restrict,
  posicion integer not null,
  imagen_url text not null,
  texto_alt text not null,
  ubicacion text not null,
  formato text not null,
  enlace text,
  activa boolean not null default true,
  creada_en timestamptz not null default pg_catalog.now(),
  actualizada_en timestamptz not null default pg_catalog.now()
);

alter table public.partners_piezas drop constraint if exists partners_piezas_posicion_valida;
alter table public.partners_piezas
  add constraint partners_piezas_posicion_valida
  check (posicion between 1 and 3);

alter table public.partners_piezas drop constraint if exists partners_piezas_posicion_unica;
alter table public.partners_piezas
  add constraint partners_piezas_posicion_unica
  unique (campana_id, posicion) deferrable initially deferred;

alter table public.partners_piezas drop constraint if exists partners_piezas_combinacion_valida;
alter table public.partners_piezas
  add constraint partners_piezas_combinacion_valida
  check (
    (ubicacion = 'listado_cultivos' and formato = 'banner')
    or (ubicacion = 'inicio' and formato in ('banner', 'modal'))
    or (ubicacion = 'menu_mas' and formato = 'banner')
    or (ubicacion = 'intersticial' and formato = 'intersticial')
  );

alter table public.partners_piezas drop constraint if exists partners_piezas_textos_largos;
alter table public.partners_piezas
  add constraint partners_piezas_textos_largos
  check (
    char_length(texto_alt) between 1 and 160
    and char_length(imagen_url) between 9 and 500
    and char_length(coalesce(enlace, '')) <= 500
  );

create index if not exists partners_piezas_campana_idx
  on public.partners_piezas (campana_id);

alter table public.partners_piezas enable row level security;

revoke all on table public.partners_piezas from public, anon, authenticated, service_role;

alter table public.partners_auditoria drop constraint if exists partners_auditoria_accion_valida;
alter table public.partners_auditoria
  add constraint partners_auditoria_accion_valida
  check (
    accion in (
      'alta_comercio', 'edicion_comercio', 'estado_comercio',
      'alta_campana', 'edicion_campana', 'estado_campana',
      'estado_solicitud', 'guardado_piezas'
    )
  );

create or replace function public.partners_admin_ficha_piezas(p_campana uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'ok', true,
    'campana_id', k.id,
    'estado', k.estado,
    'piezas_preparadas', k.piezas_preparadas,
    'version', k.piezas_version,
    'origen', case when k.piezas_preparadas then 'piezas' else 'heredada' end,
    'piezas', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', pz.id,
          'posicion', pz.posicion,
          'imagen_url', pz.imagen_url,
          'texto_alt', pz.texto_alt,
          'ubicacion', pz.ubicacion,
          'formato', pz.formato,
          'enlace', coalesce(pz.enlace, ''),
          'activa', pz.activa
        )
        order by pz.posicion, pz.id
      )
      from public.partners_piezas as pz
      where pz.campana_id = k.id
    ), '[]'::jsonb)
  )
  from public.partners_campanas as k
  where k.id = p_campana;
$$;

create or replace function public.listar_piezas_partners_admin(p_admin uuid, p_campana uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ficha jsonb;
begin
  if p_admin is null or p_campana is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;
  v_ficha := public.partners_admin_ficha_piezas(p_campana);
  if v_ficha is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'no_encontrado');
  end if;
  return v_ficha;
end;
$$;

create or replace function public.guardar_piezas_partners_admin(
  p_admin uuid,
  p_campana uuid,
  p_version integer,
  p_piezas text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_doc jsonb;
  v_estado text;
  v_tipo text;
  v_version integer;
  v_elem jsonb;
  v_id uuid;
  v_pos integer;
  v_imagen text;
  v_alt text;
  v_ubicacion text;
  v_formato text;
  v_enlace text;
  v_crudo text;
  v_activa boolean;
  v_ids uuid[] := array[]::uuid[];
  v_posiciones integer[] := array[]::integer[];
  v_validas jsonb := '[]'::jsonb;
  v_fila jsonb;
  v_resultado jsonb;
begin
  if p_admin is null or p_campana is null or p_version is null or p_version < 0 or p_version > 100000 or p_piezas is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;

  begin
    v_doc := p_piezas::jsonb;
  exception
    when others then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end;
  if pg_catalog.jsonb_typeof(v_doc) <> 'array' or pg_catalog.jsonb_array_length(v_doc) > 3 then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;

  select k.estado, k.tipo, k.piezas_version
    into v_estado, v_tipo, v_version
  from public.partners_campanas as k
  where k.id = p_campana
  for update;
  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'no_encontrado');
  end if;
  if v_version is distinct from p_version then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'conflicto');
  end if;

  for v_elem in select value from pg_catalog.jsonb_array_elements(v_doc) as elemento(value)
  loop
    if pg_catalog.jsonb_typeof(v_elem) <> 'object'
       or (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(v_elem) as clave) <> 8
       or not (v_elem ?& array['id', 'posicion', 'imagen_url', 'texto_alt', 'ubicacion', 'formato', 'enlace', 'activa'])
       or pg_catalog.jsonb_typeof(v_elem->'posicion') <> 'number'
       or pg_catalog.jsonb_typeof(v_elem->'activa') <> 'boolean'
       or pg_catalog.jsonb_typeof(v_elem->'imagen_url') <> 'string'
       or pg_catalog.jsonb_typeof(v_elem->'texto_alt') <> 'string'
       or pg_catalog.jsonb_typeof(v_elem->'ubicacion') <> 'string'
       or pg_catalog.jsonb_typeof(v_elem->'formato') <> 'string'
       or pg_catalog.jsonb_typeof(v_elem->'enlace') <> 'string'
       or (pg_catalog.jsonb_typeof(v_elem->'id') <> 'null' and pg_catalog.jsonb_typeof(v_elem->'id') <> 'string')
    then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
    end if;

    v_id := null;
    if pg_catalog.jsonb_typeof(v_elem->'id') = 'string' then
      begin
        v_id := (v_elem->>'id')::uuid;
      exception
        when others then
          return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
      end;
    end if;
    if (v_elem->>'posicion') !~ '^[123]$' then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
    end if;
    v_pos := (v_elem->>'posicion')::integer;
    if v_pos = any (v_posiciones) then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
    end if;
    v_posiciones := v_posiciones || v_pos;

    if v_id is not null then
      if v_id = any (v_ids) then
        return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
      end if;
      if exists (
        select 1 from public.partners_piezas as pz
        where pz.id = v_id and pz.campana_id <> p_campana
      ) or not exists (
        select 1 from public.partners_piezas as pz
        where pz.id = v_id and pz.campana_id = p_campana
      ) then
        return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
      end if;
      v_ids := v_ids || v_id;
    end if;

    v_imagen := public.partners_admin_url(v_elem->>'imagen_url', true);
    v_alt := pg_catalog.btrim(v_elem->>'texto_alt');
    v_ubicacion := v_elem->>'ubicacion';
    v_formato := v_elem->>'formato';
    if v_imagen is null
       or pg_catalog.char_length(v_alt) not between 1 and 160
       or v_alt ~* 'sin anuncios|sin publicidad|ad-free|ad free'
    then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
    end if;
    if not (
      (v_ubicacion = 'listado_cultivos' and v_formato = 'banner')
      or (v_ubicacion = 'inicio' and v_formato in ('banner', 'modal'))
      or (v_ubicacion = 'menu_mas' and v_formato = 'banner')
      or (v_ubicacion = 'intersticial' and v_formato = 'intersticial')
    ) then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
    end if;

    v_crudo := pg_catalog.btrim(v_elem->>'enlace');
    if v_crudo = '' then
      v_enlace := null;
    elsif pg_catalog.left(v_crudo, 1) = '/' then
      if v_tipo <> 'interna'
         or pg_catalog.left(v_crudo, 2) = '//'
         or v_crudo !~ '^/[A-Za-z0-9/_-]{1,120}$'
         or v_crudo = '/admin' or v_crudo like '/admin/%'
         or v_crudo = '/api' or v_crudo like '/api/%'
         or pg_catalog.strpos(v_crudo, '..') > 0
      then
        return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
      end if;
      v_enlace := v_crudo;
    else
      v_enlace := public.partners_admin_url(v_crudo, true);
      if v_enlace is null then
        return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
      end if;
    end if;
    v_activa := (v_elem->>'activa')::boolean;
    v_validas := v_validas || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'id', v_id,
      'posicion', v_pos,
      'imagen_url', v_imagen,
      'texto_alt', v_alt,
      'ubicacion', v_ubicacion,
      'formato', v_formato,
      'enlace', v_enlace,
      'activa', v_activa
    ));
  end loop;

  begin
    delete from public.partners_piezas as pz
    where pz.campana_id = p_campana
      and not exists (
        select 1
        from pg_catalog.jsonb_array_elements(v_validas) as elemento(value)
        where nullif(elemento.value->>'id', '')::uuid = pz.id
      );

    for v_fila in select value from pg_catalog.jsonb_array_elements(v_validas) as elemento(value)
    loop
      if pg_catalog.jsonb_typeof(v_fila->'id') = 'null' then
        insert into public.partners_piezas (
          campana_id, posicion, imagen_url, texto_alt, ubicacion, formato, enlace, activa
        ) values (
          p_campana,
          (v_fila->>'posicion')::integer,
          v_fila->>'imagen_url',
          v_fila->>'texto_alt',
          v_fila->>'ubicacion',
          v_fila->>'formato',
          v_fila->>'enlace',
          (v_fila->>'activa')::boolean
        );
      else
        update public.partners_piezas
        set posicion = (v_fila->>'posicion')::integer,
            imagen_url = v_fila->>'imagen_url',
            texto_alt = v_fila->>'texto_alt',
            ubicacion = v_fila->>'ubicacion',
            formato = v_fila->>'formato',
            enlace = v_fila->>'enlace',
            activa = (v_fila->>'activa')::boolean,
            actualizada_en = pg_catalog.now()
        where id = (v_fila->>'id')::uuid
          and campana_id = p_campana;
        if not found then
          raise exception 'conflicto_piezas';
        end if;
      end if;
    end loop;

    update public.partners_campanas
    set piezas_preparadas = true,
        piezas_version = piezas_version + 1
    where id = p_campana
      and estado = v_estado
      and piezas_version = p_version;
    if not found then
      raise exception 'conflicto_piezas';
    end if;

    perform public.partners_admin_auditar(p_admin, 'guardado_piezas', 'campana', p_campana, p_version::text, (p_version + 1)::text);
    v_resultado := public.partners_admin_ficha_piezas(p_campana);
    if v_resultado is null or (v_resultado->>'estado') is distinct from v_estado then
      raise exception 'estado_campana_alterado';
    end if;
    return v_resultado;
  exception
    when unique_violation or check_violation then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
    when others then
      if sqlerrm = 'conflicto_piezas' then
        return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'conflicto');
      end if;
      raise;
  end;
end;
$$;

revoke all on function public.partners_admin_ficha_piezas(uuid) from public, anon, authenticated, service_role;
revoke all on function public.listar_piezas_partners_admin(uuid, uuid) from public, anon, authenticated;
revoke all on function public.guardar_piezas_partners_admin(uuid, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.listar_piezas_partners_admin(uuid, uuid) to service_role;
grant execute on function public.guardar_piezas_partners_admin(uuid, uuid, integer, text) to service_role;

commit;
