-- ENFLORA · Cambia el tipo de tarea Fertilización por Transplante.
-- Aplicar en el SQL Editor después de supabase/calendario-recordatorios.sql.
-- No borra tareas. Las tareas que tenían tipo fertilizacion pasan a trasplante.

alter table public.tareas_programadas
  drop constraint if exists tareas_tipo_valido;

update public.tareas_programadas
set tipo = 'trasplante'
where tipo = 'fertilizacion';

alter table public.tareas_programadas
  add constraint tareas_tipo_valido
  check (tipo in ('riego', 'trasplante', 'poda', 'revision', 'personalizada'));

create or replace function public.guardar_tarea_calendario(
  p_id uuid,
  p_espacio_id uuid,
  p_unidad_id uuid,
  p_tipo text,
  p_descripcion text,
  p_fecha date,
  p_hora time,
  p_planta_ids uuid[],
  p_aviso_push boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
  tarea_id uuid;
  previa public.tareas_programadas%rowtype;
  planta_uuid uuid;
  aviso_previo timestamptz;
begin
  if usuario is null then
    raise exception 'No hay sesión.';
  end if;

  if p_tipo is null or p_tipo not in ('riego', 'trasplante', 'poda', 'revision', 'personalizada') then
    raise exception 'El tipo de tarea no es válido.';
  end if;

  if not public.usuario_es_dueno_espacio(p_espacio_id, usuario) then
    raise exception 'No se encontró el espacio.';
  end if;

  if not public.usuario_es_dueno_unidad(p_unidad_id, usuario) then
    raise exception 'No se encontró la unidad.';
  end if;

  if not exists (
    select 1
    from public.unidades_cultivo as unidad
    where unidad.id = p_unidad_id
      and unidad.espacio_id = p_espacio_id
  ) then
    raise exception 'La unidad no pertenece al espacio.';
  end if;

  if trim(coalesce(p_descripcion, '')) = '' then
    raise exception 'Escribí la tarea.';
  end if;

  if char_length(trim(p_descripcion)) > 500 then
    raise exception 'La tarea es demasiado larga.';
  end if;

  if p_fecha is null or p_fecha < date '2020-01-01' or p_fecha > date '2100-12-31' then
    raise exception 'La fecha no es válida.';
  end if;

  if p_hora is null then
    raise exception 'La hora no es válida.';
  end if;

  if p_planta_ids is not null then
    foreach planta_uuid in array p_planta_ids loop
      if planta_uuid is null then
        continue;
      end if;
      if not public.usuario_es_dueno_planta(planta_uuid, usuario) then
        raise exception 'Una planta no pertenece a tu cuenta.';
      end if;
      if not exists (
        select 1 from public.plantas as planta
        where planta.id = planta_uuid
          and planta.unidad_cultivo_id = p_unidad_id
      ) then
        raise exception 'Una planta no pertenece a la unidad.';
      end if;
    end loop;
  end if;

  if p_id is null then
    insert into public.tareas_programadas (
      usuario_id,
      espacio_id,
      unidad_cultivo_id,
      tipo,
      descripcion,
      fecha_programada,
      hora_programada,
      estado,
      aviso_push
    )
    values (
      usuario,
      p_espacio_id,
      p_unidad_id,
      p_tipo,
      trim(p_descripcion),
      p_fecha,
      p_hora,
      'pendiente',
      coalesce(p_aviso_push, true)
    )
    returning id into tarea_id;
  else
    select * into previa
    from public.tareas_programadas
    where id = p_id
      and usuario_id = usuario;

    if not found then
      raise exception 'No se encontró la tarea.';
    end if;

    if previa.estado <> 'pendiente' then
      raise exception 'Solo se editan tareas pendientes.';
    end if;

    aviso_previo := case
      when previa.fecha_programada is distinct from p_fecha
        or previa.hora_programada is distinct from p_hora
      then null
      else previa.aviso_enviado_en
    end;

    update public.tareas_programadas
    set espacio_id = p_espacio_id,
        unidad_cultivo_id = p_unidad_id,
        tipo = p_tipo,
        descripcion = trim(p_descripcion),
        fecha_programada = p_fecha,
        hora_programada = p_hora,
        aviso_push = coalesce(p_aviso_push, true),
        aviso_enviado_en = aviso_previo,
        aviso_reclamado_en = case
          when previa.fecha_programada is distinct from p_fecha
            or previa.hora_programada is distinct from p_hora
          then null
          else previa.aviso_reclamado_en
        end,
        aviso_intentos = case
          when previa.fecha_programada is distinct from p_fecha
            or previa.hora_programada is distinct from p_hora
          then 0
          else previa.aviso_intentos
        end,
        aviso_reintento_en = case
          when previa.fecha_programada is distinct from p_fecha
            or previa.hora_programada is distinct from p_hora
          then null
          else previa.aviso_reintento_en
        end,
        aviso_cierre = case
          when previa.fecha_programada is distinct from p_fecha
            or previa.hora_programada is distinct from p_hora
          then null
          else previa.aviso_cierre
        end
    where id = p_id
      and usuario_id = usuario;

    delete from public.tarea_plantas where tarea_id = p_id;
    tarea_id := p_id;
  end if;

  if p_planta_ids is not null then
    foreach planta_uuid in array p_planta_ids loop
      if planta_uuid is null then
        continue;
      end if;
      insert into public.tarea_plantas (tarea_id, planta_id)
      values (tarea_id, planta_uuid)
      on conflict do nothing;
    end loop;
  end if;

  return tarea_id;
end;
$$;

revoke all on function public.guardar_tarea_calendario(uuid, uuid, uuid, text, text, date, time, uuid[], boolean) from public, anon;
grant execute on function public.guardar_tarea_calendario(uuid, uuid, uuid, text, text, date, time, uuid[], boolean) to authenticated;
