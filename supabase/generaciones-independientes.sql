-- ENFLORA · Independencia entre generaciones de una misma unidad.
-- Migración incremental. Pegá este archivo completo en el SQL Editor y ejecutalo una vez.
-- NO ejecutar en producción desde esta tarea.
-- Conserva cierres, plantas, registros, fotografías, ADN, licencias, pagos y enlaces.
-- Segunda ejecución segura: reemplaza funciones y no reescribe filas.

begin;

do $generaciones_previo$
begin
  if to_regclass('public.cierres_cultivo') is null
     or to_regclass('public.cierre_cultivo_plantas') is null
     or to_regclass('public.plantas') is null
     or to_regclass('public.unidades_cultivo') is null then
    raise exception 'generaciones_independientes: faltan tablas de cierres o plantas. No se modifica la base.';
  end if;
  if to_regprocedure('public.asegurar_cierre_unidad_interno(uuid, uuid)') is null
     or to_regprocedure('public.crear_cierre_cultivo_interno(uuid, uuid, uuid[])') is null then
    raise exception 'generaciones_independientes: faltan las funciones de cierre. No se modifica la base.';
  end if;
end
$generaciones_previo$;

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
    and (
      public.fecha_fin_seguimiento_planta(plantas.id) < inicio_actual
      or (
        public.fecha_fin_seguimiento_planta(plantas.id) <= inicio_actual
        and coalesce(
          plantas.fecha_inicio,
          (plantas.fecha_creacion at time zone 'America/Argentina/Buenos_Aires')::date
        ) < inicio_actual
      )
    );

  if ids_previos is not null and cardinality(ids_previos) > 0 then
    perform public.crear_cierre_cultivo_interno(usuario, p_unidad_id, ids_previos);
  end if;
end;
$$;

revoke all on function public.asegurar_cierre_unidad_interno(uuid, uuid) from public, anon, authenticated;

do $reemplazo_esqueje$
begin
  if to_regclass('public.procedencia_plantas') is null
     or to_regprocedure('public.crear_esqueje(uuid, text, date, text, boolean, text, integer, uuid, uuid, text, text, text, text, text)') is null then
    return;
  end if;

  execute $crear_esqueje_sql$
create or replace function public.crear_esqueje(
  p_planta_madre_id uuid,
  p_nombre text,
  p_fecha_inicio date,
  p_etapa text,
  p_adn_habilitado boolean,
  p_clave_idempotencia text,
  p_limite_plantas integer,
  p_unidad_id uuid default null,
  p_espacio_id uuid default null,
  p_nombre_unidad text default null,
  p_tipo_unidad text default null,
  p_tipo_personalizado text default null,
  p_nombre_espacio text default null,
  p_tipo_espacio text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
  madre public.plantas;
  unidad_madre public.unidades_cultivo;
  espacio_madre public.espacios;
  destino_espacio public.espacios;
  destino_unidad public.unidades_cultivo;
  existente public.procedencia_plantas;
  planta_existente public.plantas;
  v_nombre text := nullif(btrim(coalesce(p_nombre, '')), '');
  v_clave text := nullif(btrim(coalesce(p_clave_idempotencia, '')), '');
  v_etapa text := coalesce(nullif(btrim(coalesce(p_etapa, '')), ''), 'plantula');
  v_limite integer := greatest(1, least(coalesce(p_limite_plantas, 100), 100));
  v_numero integer;
  v_numero_unidad integer;
  v_generacion integer := 1;
  v_linaje jsonb := '[]'::jsonb;
  v_madre_linaje jsonb;
  v_snapshot jsonb;
  v_genetica text;
  v_genetica_id uuid;
  v_metodo text;
  v_sustrato text;
  nueva public.plantas;
  plantas_en_unidad integer;
begin
  if usuario is null then
    raise exception 'No hay sesión.';
  end if;

  if p_planta_madre_id is null then
    raise exception 'No se encontró la planta madre.';
  end if;

  if v_nombre is null then
    raise exception 'El nombre de la planta es obligatorio.';
  end if;

  if p_fecha_inicio is null then
    raise exception 'La fecha de inicio no es válida.';
  end if;

  if v_etapa not in ('germinacion', 'plantula', 'vegetativo', 'enflora', 'secado', 'finalizado') then
    raise exception 'Seleccioná una etapa.';
  end if;

  if v_clave is null or char_length(v_clave) < 8 or char_length(v_clave) > 80 then
    raise exception 'No se pudo crear el esqueje.';
  end if;

  select * into existente
  from public.procedencia_plantas
  where usuario_id = usuario
    and clave_idempotencia = v_clave;

  if existente.planta_id is not null then
    select * into planta_existente from public.plantas where id = existente.planta_id;
    if planta_existente.id is null then
      raise exception 'No se pudo crear el esqueje.';
    end if;
    select * into destino_unidad from public.unidades_cultivo where id = planta_existente.unidad_cultivo_id;
    return jsonb_build_object(
      'ok', true,
      'reintento', true,
      'planta_id', planta_existente.id,
      'unidad_id', destino_unidad.id,
      'espacio_id', destino_unidad.espacio_id
    );
  end if;

  select * into madre from public.plantas where id = p_planta_madre_id;
  if madre.id is null then
    raise exception 'No se encontró la planta madre.';
  end if;

  select * into unidad_madre from public.unidades_cultivo where id = madre.unidad_cultivo_id;
  select * into espacio_madre from public.espacios where id = unidad_madre.espacio_id;
  if espacio_madre.usuario_id is distinct from usuario then
    raise exception 'No se encontró la planta madre.';
  end if;

  if p_unidad_id is not null then
    select * into destino_unidad from public.unidades_cultivo where id = p_unidad_id;
    if destino_unidad.id is null then
      raise exception 'No se encontró la unidad.';
    end if;
    select * into destino_espacio from public.espacios where id = destino_unidad.espacio_id;
    if destino_espacio.usuario_id is distinct from usuario then
      raise exception 'No se encontró la unidad.';
    end if;
  elsif p_espacio_id is not null then
    select * into destino_espacio from public.espacios where id = p_espacio_id;
    if destino_espacio.id is null or destino_espacio.usuario_id is distinct from usuario then
      raise exception 'No se encontró el espacio.';
    end if;
    if nullif(btrim(coalesce(p_nombre_unidad, '')), '') is null then
      raise exception 'El nombre es obligatorio.';
    end if;
    if p_tipo_unidad is null then
      raise exception 'Seleccioná un tipo de unidad.';
    end if;
    if (select count(*) from public.unidades_cultivo where espacio_id = destino_espacio.id) >= 20 then
      raise exception 'Se pueden crear hasta 20 unidades.';
    end if;
    select coalesce(max(numero), 0) + 1 into v_numero_unidad
    from public.unidades_cultivo
    where espacio_id = destino_espacio.id;
    insert into public.unidades_cultivo (espacio_id, nombre, tipo, tipo_personalizado, numero)
    values (
      destino_espacio.id,
      btrim(p_nombre_unidad),
      p_tipo_unidad,
      case when p_tipo_unidad = 'otro' then nullif(btrim(coalesce(p_tipo_personalizado, '')), '') else null end,
      v_numero_unidad
    )
    returning * into destino_unidad;
  else
    if nullif(btrim(coalesce(p_nombre_espacio, '')), '') is null then
      raise exception 'El nombre es obligatorio.';
    end if;
    if p_tipo_espacio not in ('interior', 'exterior') then
      raise exception 'Seleccioná un tipo de espacio.';
    end if;
    if nullif(btrim(coalesce(p_nombre_unidad, '')), '') is null then
      raise exception 'El nombre es obligatorio.';
    end if;
    if p_tipo_unidad is null then
      raise exception 'Seleccioná un tipo de unidad.';
    end if;
    insert into public.espacios (usuario_id, nombre, tipo)
    values (usuario, btrim(p_nombre_espacio), p_tipo_espacio)
    returning * into destino_espacio;
    insert into public.unidades_cultivo (espacio_id, nombre, tipo, tipo_personalizado, numero)
    values (
      destino_espacio.id,
      btrim(p_nombre_unidad),
      p_tipo_unidad,
      case when p_tipo_unidad = 'otro' then nullif(btrim(coalesce(p_tipo_personalizado, '')), '') else null end,
      1
    )
    returning * into destino_unidad;
  end if;

  perform 1 from public.unidades_cultivo where id = destino_unidad.id for update;

  if to_regprocedure('public.asegurar_cierre_unidad_interno(uuid, uuid)') is not null then
    perform public.asegurar_cierre_unidad_interno(usuario, destino_unidad.id);
  end if;

  select count(*) into plantas_en_unidad
  from public.plantas
  where unidad_cultivo_id = destino_unidad.id
    and estado is distinct from 'finalizada';

  if plantas_en_unidad >= v_limite then
    raise exception 'Llegaste al máximo de plantas de esta unidad.';
  end if;

  select coalesce(max(numero), 0) + 1 into v_numero
  from public.plantas
  where unidad_cultivo_id = destino_unidad.id
    and estado is distinct from 'finalizada';

  v_genetica := madre.genetica;
  v_metodo := madre.metodo;
  v_sustrato := madre.sustrato;
  begin
    execute 'select genetica_id from public.plantas where id = $1'
      into v_genetica_id
      using madre.id;
  exception
    when undefined_column then
      v_genetica_id := null;
  end;

  select procedencia_plantas.linaje, procedencia_plantas.generacion
    into v_madre_linaje, v_generacion
  from public.procedencia_plantas
  where procedencia_plantas.planta_id = madre.id;

  if v_madre_linaje is null then
    v_linaje := '[]'::jsonb;
    v_generacion := 1;
  else
    v_linaje := v_madre_linaje;
    v_generacion := coalesce(v_generacion, 0) + 1;
  end if;

  v_snapshot := public.snapshot_planta_linaje(madre.id);
  if v_snapshot is null then
    raise exception 'No se encontró la planta madre.';
  end if;
  v_linaje := v_linaje || jsonb_build_array(v_snapshot);

  if v_genetica_id is not null then
    insert into public.plantas (
      unidad_cultivo_id, numero, nombre, genetica, genetica_id, metodo, sustrato,
      etapa, fecha_inicio, estado
    )
    values (
      destino_unidad.id,
      v_numero,
      v_nombre,
      v_genetica,
      v_genetica_id,
      v_metodo,
      v_sustrato,
      v_etapa,
      p_fecha_inicio,
      case when v_etapa = 'finalizado' then 'finalizada' else 'activa' end
    )
    returning * into nueva;
  else
    insert into public.plantas (
      unidad_cultivo_id, numero, nombre, genetica, metodo, sustrato,
      etapa, fecha_inicio, estado
    )
    values (
      destino_unidad.id,
      v_numero,
      v_nombre,
      v_genetica,
      v_metodo,
      v_sustrato,
      v_etapa,
      p_fecha_inicio,
      case when v_etapa = 'finalizado' then 'finalizada' else 'activa' end
    )
    returning * into nueva;
  end if;

  insert into public.historial_etapas (planta_id, etapa, fecha_inicio)
  values (nueva.id, v_etapa, p_fecha_inicio);

  begin
    insert into public.procedencia_plantas (
      planta_id,
      usuario_id,
      planta_madre_id,
      adn_habilitado,
      generacion,
      fecha_procedencia,
      madre_nombre,
      madre_genetica,
      madre_fecha_inicio,
      madre_estado,
      madre_espacio_nombre,
      madre_unidad_nombre,
      linaje,
      clave_idempotencia
    )
    values (
      nueva.id,
      usuario,
      madre.id,
      coalesce(p_adn_habilitado, false),
      v_generacion,
      p_fecha_inicio,
      madre.nombre,
      madre.genetica,
      madre.fecha_inicio,
      madre.estado,
      espacio_madre.nombre,
      unidad_madre.nombre,
      v_linaje,
      v_clave
    );
  exception
    when unique_violation then
      delete from public.plantas where id = nueva.id;
      select * into existente
      from public.procedencia_plantas
      where usuario_id = usuario
        and clave_idempotencia = v_clave;
      if existente.planta_id is null then
        raise exception 'No se pudo crear el esqueje.';
      end if;
      select * into planta_existente from public.plantas where id = existente.planta_id;
      select * into destino_unidad from public.unidades_cultivo where id = planta_existente.unidad_cultivo_id;
      return jsonb_build_object(
        'ok', true,
        'reintento', true,
        'planta_id', planta_existente.id,
        'unidad_id', destino_unidad.id,
        'espacio_id', destino_unidad.espacio_id
      );
  end;

  return jsonb_build_object(
    'ok', true,
    'reintento', false,
    'planta_id', nueva.id,
    'unidad_id', destino_unidad.id,
    'espacio_id', destino_espacio.id
  );
end;
$$;
  $crear_esqueje_sql$;

  execute 'revoke all on function public.crear_esqueje(uuid, text, date, text, boolean, text, integer, uuid, uuid, text, text, text, text, text) from public, anon';
  execute 'grant execute on function public.crear_esqueje(uuid, text, date, text, boolean, text, integer, uuid, uuid, text, text, text, text, text) to authenticated';
end
$reemplazo_esqueje$;

commit;
