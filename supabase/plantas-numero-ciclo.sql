-- ENFLORA · Numeración de plantas por ciclo.
-- NO se ejecuta solo. Pegá este archivo en el SQL Editor de Supabase y corrélo una vez.
-- Al reutilizar una unidad finalizada, el ciclo nuevo arranca en Planta 1.
-- Las plantas del ciclo anterior conservan su número y sus datos.

begin;

drop index if exists public.plantas_unidad_numero_idx;

create unique index plantas_unidad_numero_idx
on public.plantas (unidad_cultivo_id, numero)
where numero is not null and estado is distinct from 'finalizada';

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

revoke all on function public.crear_esqueje(uuid, text, date, text, boolean, text, integer, uuid, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.crear_esqueje(uuid, text, date, text, boolean, text, integer, uuid, uuid, text, text, text, text, text) to authenticated;

commit;
