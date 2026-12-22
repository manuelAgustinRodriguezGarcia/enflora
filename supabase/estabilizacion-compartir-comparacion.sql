-- ENFLORA · Estabilización de compartir cultivos y comparación.
-- Migración incremental. Pegá este archivo completo en el SQL Editor y ejecutalo una vez.
-- No modifica migraciones anteriores, el bucket enflora-fotos ni sus políticas.
-- Conserva cierres, enlaces, fotografías y registros existentes.
-- Segunda ejecución segura: reemplaza funciones y no reescribe filas.

begin;

do $estabilizacion_previo$
begin
  if to_regclass('public.compartir_cultivo') is null
     or to_regclass('public.compartir_cultivo_fotos') is null
     or to_regclass('public.cierres_cultivo') is null
     or to_regclass('public.cierre_cultivo_plantas') is null
     or to_regclass('public.registro_fotos') is null
     or to_regclass('public.registro_plantas') is null
     or to_regclass('public.registros') is null
     or to_regclass('public.plantas') is null then
    raise exception 'estabilizacion_compartir_comparacion: faltan tablas de compartir, cierres o fotos. No se modifica la base.';
  end if;
  if to_regprocedure('public.crear_enlace_compartir_cultivo(uuid, uuid, date, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, integer, uuid[])') is null
     or to_regprocedure('public.actualizar_contenido_compartir_cultivo(uuid, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, uuid[])') is null
     or to_regprocedure('public.regenerar_enlace_compartir_cultivo(uuid, text, text, integer)') is null
     or to_regprocedure('public.asegurar_cierre_unidad_interno(uuid, uuid)') is null then
    raise exception 'estabilizacion_compartir_comparacion: faltan las funciones de compartir o comparación. No se modifica la base.';
  end if;
end
$estabilizacion_previo$;

create or replace function public.fecha_evento_argentina(p_fecha timestamptz)
returns date
language sql
immutable
set search_path = public
as $$
  select case
    when p_fecha is null then null
    else (p_fecha at time zone 'America/Argentina/Buenos_Aires')::date
  end;
$$;

create or replace function public.plantas_de_generacion_compartir(
  p_usuario_id uuid,
  p_unidad_id uuid,
  p_cierre_id uuid
)
returns table (
  planta_id uuid,
  nombre_planta text,
  numero_planta integer
)
language plpgsql
stable
set search_path = public
as $$
begin
  if p_cierre_id is not null then
    return query
    select
      cierre_cultivo_plantas.planta_id,
      cierre_cultivo_plantas.nombre_planta,
      cierre_cultivo_plantas.numero_planta
    from public.cierre_cultivo_plantas
    join public.cierres_cultivo on cierres_cultivo.id = cierre_cultivo_plantas.cierre_id
    where cierre_cultivo_plantas.cierre_id = p_cierre_id
      and cierres_cultivo.usuario_id = p_usuario_id;
    return;
  end if;

  if p_unidad_id is null then
    return;
  end if;

  if exists (
    select 1
    from public.plantas
    where plantas.unidad_cultivo_id = p_unidad_id
      and plantas.estado is distinct from 'finalizada'
  ) then
    return query
    select plantas.id, plantas.nombre, plantas.numero
    from public.plantas
    where plantas.unidad_cultivo_id = p_unidad_id
      and plantas.estado is distinct from 'finalizada';
    return;
  end if;

  return query
  select plantas.id, plantas.nombre, plantas.numero
  from public.plantas
  where plantas.unidad_cultivo_id = p_unidad_id
    and plantas.estado = 'finalizada'
    and not exists (
      select 1
      from public.cierre_cultivo_plantas
      where cierre_cultivo_plantas.planta_id = plantas.id
    );
end;
$$;

create or replace function public.foto_pertenece_a_generacion(
  p_foto_id uuid,
  p_usuario_id uuid,
  p_unidad_id uuid,
  p_cierre_id uuid,
  p_generacion_inicio date,
  p_fecha_fin date
)
returns boolean
language plpgsql
stable
set search_path = public
as $$
declare
  v_registro public.registros;
  v_dia date;
  v_vinculos integer;
  v_ajenas integer;
  v_propias integer;
begin
  if p_foto_id is null or p_usuario_id is null then
    return false;
  end if;

  select registros.*
    into v_registro
  from public.registro_fotos
  join public.registros on registros.id = registro_fotos.registro_id
  where registro_fotos.id = p_foto_id
    and registro_fotos.usuario_id = p_usuario_id
    and registros.usuario_id = p_usuario_id;

  if v_registro.id is null then
    return false;
  end if;
  if v_registro.aplica_a = 'ambiente' then
    return false;
  end if;
  if p_unidad_id is not null
     and v_registro.unidad_cultivo_id is not null
     and v_registro.unidad_cultivo_id is distinct from p_unidad_id then
    return false;
  end if;

  v_dia := public.fecha_evento_argentina(v_registro.fecha_evento);
  if v_dia is null then
    return false;
  end if;
  if p_generacion_inicio is not null and v_dia < p_generacion_inicio then
    return false;
  end if;
  if p_fecha_fin is not null and v_dia > p_fecha_fin then
    return false;
  end if;

  select count(*) into v_vinculos
  from public.registro_plantas
  where registro_id = v_registro.id;

  if v_vinculos = 0 then
    return false;
  end if;

  select count(*) into v_ajenas
  from public.registro_plantas
  where registro_plantas.registro_id = v_registro.id
    and registro_plantas.planta_id is not null
    and not exists (
      select 1
      from public.plantas_de_generacion_compartir(p_usuario_id, p_unidad_id, p_cierre_id) as gen
      where gen.planta_id = registro_plantas.planta_id
    );

  if v_ajenas > 0 then
    return false;
  end if;

  select count(*) into v_propias
  from public.registro_plantas
  where registro_plantas.registro_id = v_registro.id
    and (
      (
        registro_plantas.planta_id is not null
        and exists (
          select 1
          from public.plantas_de_generacion_compartir(p_usuario_id, p_unidad_id, p_cierre_id) as gen
          where gen.planta_id = registro_plantas.planta_id
        )
      )
      or (
        registro_plantas.planta_id is null
        and (
          nullif(btrim(coalesce(registro_plantas.nombre_planta, '')), '') is not null
          or registro_plantas.numero_planta is not null
        )
        and (
          select count(*)
          from public.plantas_de_generacion_compartir(p_usuario_id, p_unidad_id, p_cierre_id) as gen
          where (
            nullif(btrim(coalesce(registro_plantas.nombre_planta, '')), '') is null
            or gen.nombre_planta = registro_plantas.nombre_planta
          )
          and (
            registro_plantas.numero_planta is null
            or gen.numero_planta is not distinct from registro_plantas.numero_planta
          )
        ) = 1
      )
    );

  return v_propias = v_vinculos;
end;
$$;

create or replace function public.foto_pertenece_a_usuario(p_foto_id uuid, p_usuario_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.registro_fotos
    where registro_fotos.id = p_foto_id
      and registro_fotos.usuario_id = p_usuario_id
  );
$$;

create or replace function public.reemplazar_fotos_compartir(
  p_compartir_id uuid,
  p_usuario_id uuid,
  p_foto_ids uuid[]
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_foto uuid;
  v_orden integer := 0;
  v_fecha timestamptz;
  v_fila public.compartir_cultivo;
  v_fin date;
  v_unidad uuid;
begin
  select * into v_fila
  from public.compartir_cultivo
  where id = p_compartir_id
    and usuario_id = p_usuario_id;

  if v_fila.id is null then
    raise exception 'No se encontró el enlace.';
  end if;

  v_unidad := v_fila.unidad_cultivo_id;
  v_fin := null;
  if v_fila.cierre_id is not null then
    select coalesce(v_unidad, unidad_cultivo_id), fecha_fin
      into v_unidad, v_fin
    from public.cierres_cultivo
    where id = v_fila.cierre_id
      and usuario_id = p_usuario_id;
  end if;

  delete from public.compartir_cultivo_fotos
  where compartir_id = p_compartir_id;

  if p_foto_ids is null then
    return;
  end if;

  foreach v_foto in array p_foto_ids loop
    if v_foto is null then
      continue;
    end if;
    if not public.foto_pertenece_a_generacion(
      v_foto,
      p_usuario_id,
      v_unidad,
      v_fila.cierre_id,
      v_fila.generacion_inicio,
      v_fin
    ) then
      raise exception 'Hay una fotografía que no pertenece a este cultivo.';
    end if;

    select registros.fecha_evento
      into v_fecha
    from public.registro_fotos
    join public.registros on registros.id = registro_fotos.registro_id
    where registro_fotos.id = v_foto
      and registro_fotos.usuario_id = p_usuario_id;

    insert into public.compartir_cultivo_fotos (compartir_id, foto_id, orden, fecha_evento)
    values (p_compartir_id, v_foto, v_orden, v_fecha);
    v_orden := v_orden + 1;
  end loop;
end;
$$;

create or replace function public.asegurar_cierre_unidad_interno(
  p_usuario_id uuid,
  p_unidad_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := p_usuario_id;
  unidad public.unidades_cultivo;
  espacio public.espacios;
  ids_libres uuid[];
  ids_previos uuid[];
  hay_activas boolean;
  inicio_actual date;
begin
  if usuario is null or p_unidad_id is null then
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_unidad_id::text, 0));

  select * into unidad from public.unidades_cultivo where id = p_unidad_id;
  if unidad.id is null then
    return;
  end if;

  select * into espacio from public.espacios where id = unidad.espacio_id;
  if espacio.id is null or espacio.usuario_id is distinct from usuario then
    return;
  end if;

  select coalesce(array_agg(plantas.id order by plantas.numero nulls last, plantas.id), array[]::uuid[])
  into ids_libres
  from public.plantas
  where plantas.unidad_cultivo_id = p_unidad_id
    and not exists (
      select 1
      from public.cierre_cultivo_plantas
      where cierre_cultivo_plantas.planta_id = plantas.id
    );

  if ids_libres is null or cardinality(ids_libres) = 0 then
    update public.cierres_cultivo as cierre
    set fecha_fin = coalesce(
          cierre.fecha_fin,
          (
            select max(public.fecha_fin_seguimiento_planta(cierre_cultivo_plantas.planta_id))
            from public.cierre_cultivo_plantas
            where cierre_cultivo_plantas.cierre_id = cierre.id
              and cierre_cultivo_plantas.planta_id is not null
          )
        ),
        fecha_actualizacion = now()
    where cierre.unidad_cultivo_id = p_unidad_id
      and cierre.usuario_id = usuario
      and not exists (
        select 1
        from public.cierre_cultivo_plantas
        join public.plantas on plantas.id = cierre_cultivo_plantas.planta_id
        where cierre_cultivo_plantas.cierre_id = cierre.id
          and plantas.estado is distinct from 'finalizada'
      );
    return;
  end if;

  select exists (
    select 1
    from public.plantas
    where plantas.id = any (ids_libres)
      and plantas.estado is distinct from 'finalizada'
  )
  into hay_activas;

  if not hay_activas then
    perform public.crear_cierre_cultivo_interno(usuario, p_unidad_id, ids_libres);
    return;
  end if;

  select min(coalesce(plantas.fecha_inicio, (plantas.fecha_creacion at time zone 'America/Argentina/Buenos_Aires')::date))
  into inicio_actual
  from public.plantas
  where plantas.id = any (ids_libres)
    and plantas.estado is distinct from 'finalizada';

  if inicio_actual is null then
    return;
  end if;

  select coalesce(array_agg(plantas.id order by plantas.numero nulls last, plantas.id), array[]::uuid[])
  into ids_previos
  from public.plantas
  where plantas.id = any (ids_libres)
    and plantas.estado = 'finalizada'
    and public.fecha_fin_seguimiento_planta(plantas.id) is not null
    and public.fecha_fin_seguimiento_planta(plantas.id) < inicio_actual;

  if ids_previos is not null and cardinality(ids_previos) > 0 then
    perform public.crear_cierre_cultivo_interno(usuario, p_unidad_id, ids_previos);
  end if;
end;
$$;

create or replace function public.regenerar_enlace_compartir_cultivo(
  p_compartir_id uuid,
  p_token_hash text,
  p_token_cifrado text,
  p_vigencia_horas integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := auth.uid();
  v_fila public.compartir_cultivo;
  v_nuevo uuid;
  v_fotos uuid[];
  v_unidad uuid;
  v_fin date;
begin
  if v_usuario is null then
    raise exception 'Tenés que iniciar sesión.';
  end if;
  if p_vigencia_horas not in (24, 168, 720) then
    raise exception 'La vigencia del enlace no es válida.';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'El enlace no es válido.';
  end if;
  if p_token_cifrado is null or char_length(btrim(p_token_cifrado)) < 16 then
    raise exception 'El enlace no es válido.';
  end if;

  select * into v_fila
  from public.compartir_cultivo
  where id = p_compartir_id
    and usuario_id = v_usuario
  for update;

  if v_fila.id is null then
    raise exception 'No se encontró el enlace.';
  end if;

  v_unidad := v_fila.unidad_cultivo_id;
  v_fin := null;
  if v_fila.cierre_id is not null then
    select coalesce(v_unidad, unidad_cultivo_id), fecha_fin
      into v_unidad, v_fin
    from public.cierres_cultivo
    where id = v_fila.cierre_id
      and usuario_id = v_usuario;
  end if;

  select coalesce(array_agg(foto_id order by orden), array[]::uuid[])
    into v_fotos
  from public.compartir_cultivo_fotos
  where compartir_id = v_fila.id
    and public.foto_pertenece_a_generacion(
      foto_id,
      v_usuario,
      v_unidad,
      v_fila.cierre_id,
      v_fila.generacion_inicio,
      v_fin
    );

  update public.compartir_cultivo
  set revocado_en = coalesce(revocado_en, now()),
      fecha_actualizacion = now()
  where id = v_fila.id;

  insert into public.compartir_cultivo (
    usuario_id,
    unidad_cultivo_id,
    cierre_id,
    generacion_inicio,
    token_hash,
    token_cifrado,
    nombre_personalizado,
    mostrar_nombre,
    mostrar_fotos,
    mostrar_dias,
    mostrar_etapa,
    mostrar_plantas,
    mostrar_geneticas,
    mostrar_riegos,
    mostrar_fertilizaciones,
    mostrar_podas,
    mostrar_produccion,
    contenido,
    vigencia_horas,
    fecha_vencimiento
  ) values (
    v_usuario,
    v_fila.unidad_cultivo_id,
    v_fila.cierre_id,
    v_fila.generacion_inicio,
    p_token_hash,
    btrim(p_token_cifrado),
    v_fila.nombre_personalizado,
    v_fila.mostrar_nombre,
    v_fila.mostrar_fotos,
    v_fila.mostrar_dias,
    v_fila.mostrar_etapa,
    v_fila.mostrar_plantas,
    v_fila.mostrar_geneticas,
    v_fila.mostrar_riegos,
    v_fila.mostrar_fertilizaciones,
    v_fila.mostrar_podas,
    v_fila.mostrar_produccion,
    v_fila.contenido,
    p_vigencia_horas,
    now() + make_interval(hours => p_vigencia_horas)
  )
  returning id into v_nuevo;

  perform public.reemplazar_fotos_compartir(v_nuevo, v_usuario, v_fotos);
  return v_nuevo;
end;
$$;

revoke all on function public.fecha_evento_argentina(timestamptz) from public, anon;
revoke all on function public.plantas_de_generacion_compartir(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.foto_pertenece_a_generacion(uuid, uuid, uuid, uuid, date, date) from public, anon, authenticated;
revoke all on function public.foto_pertenece_a_usuario(uuid, uuid) from public, anon;
revoke all on function public.reemplazar_fotos_compartir(uuid, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.asegurar_cierre_unidad_interno(uuid, uuid) from public, anon, authenticated;
revoke all on function public.regenerar_enlace_compartir_cultivo(uuid, text, text, integer) from public, anon;
grant execute on function public.regenerar_enlace_compartir_cultivo(uuid, text, text, integer) to authenticated;

commit;
