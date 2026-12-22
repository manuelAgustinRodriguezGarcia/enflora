-- ENFLORA · El nombre de un cultivo finalizado queda independiente al reutilizar la unidad.
-- Migración incremental. Pegá este archivo completo en el SQL Editor y ejecutalo una vez.
-- Conserva cierres, plantas, registros y enlaces.
-- Segunda ejecución segura: reemplaza funciones y no reescribe filas.

begin;

do $identidad_previo$
begin
  if to_regclass('public.cierres_cultivo') is null
     or to_regclass('public.unidades_cultivo') is null
     or to_regclass('public.plantas') is null then
    raise exception 'identidad_generacion_cultivo: faltan tablas de cierres o unidades. No se modifica la base.';
  end if;
end
$identidad_previo$;

create or replace function public.guardar_identidad_cierre_cultivo(
  p_cierre_id uuid,
  p_nombre_unidad text,
  p_tipo_unidad text default null,
  p_tipo_personalizado text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
  cierre public.cierres_cultivo;
  v_nombre text := nullif(btrim(coalesce(p_nombre_unidad, '')), '');
  v_tipo text := nullif(btrim(coalesce(p_tipo_unidad, '')), '');
  v_personalizado text := nullif(btrim(coalesce(p_tipo_personalizado, '')), '');
begin
  if usuario is null then
    raise exception 'No hay sesión.';
  end if;

  if p_cierre_id is null then
    raise exception 'No se encontró el cultivo terminado.';
  end if;

  if v_nombre is null then
    raise exception 'El nombre es obligatorio.';
  end if;

  select * into cierre
  from public.cierres_cultivo
  where id = p_cierre_id
    and usuario_id = usuario;

  if cierre.id is null then
    raise exception 'No se encontró el cultivo terminado.';
  end if;

  update public.cierres_cultivo
  set nombre_unidad = v_nombre,
      tipo_unidad = coalesce(v_tipo, tipo_unidad),
      tipo_personalizado = case
        when v_tipo is null then tipo_personalizado
        when v_tipo = 'otro' then v_personalizado
        else null
      end,
      fecha_actualizacion = now()
  where id = cierre.id
    and usuario_id = usuario;

  return jsonb_build_object('ok', true, 'id', cierre.id);
end;
$$;

create or replace function public.congelar_identidad_cierre_unidad(
  p_unidad_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
  unidad public.unidades_cultivo;
  espacio public.espacios;
  cierre_id uuid;
begin
  if usuario is null or p_unidad_id is null then
    return;
  end if;

  select * into unidad from public.unidades_cultivo where id = p_unidad_id;
  if unidad.id is null then
    return;
  end if;

  select * into espacio from public.espacios where id = unidad.espacio_id;
  if espacio.id is null or espacio.usuario_id is distinct from usuario then
    return;
  end if;

  if exists (
    select 1
    from public.plantas
    where plantas.unidad_cultivo_id = p_unidad_id
      and plantas.estado is distinct from 'finalizada'
  ) then
    return;
  end if;

  select cierres_cultivo.id
  into cierre_id
  from public.cierres_cultivo
  where cierres_cultivo.unidad_cultivo_id = p_unidad_id
    and cierres_cultivo.usuario_id = usuario
  order by cierres_cultivo.fecha_fin desc nulls last,
           cierres_cultivo.fecha_inicio desc,
           cierres_cultivo.id desc
  limit 1;

  if cierre_id is null then
    return;
  end if;

  update public.cierres_cultivo
  set nombre_unidad = unidad.nombre,
      tipo_unidad = unidad.tipo,
      tipo_personalizado = unidad.tipo_personalizado,
      fecha_actualizacion = now()
  where id = cierre_id
    and usuario_id = usuario;
end;
$$;

revoke all on function public.guardar_identidad_cierre_cultivo(uuid, text, text, text) from public, anon;
revoke all on function public.congelar_identidad_cierre_unidad(uuid) from public, anon;
grant execute on function public.guardar_identidad_cierre_cultivo(uuid, text, text, text) to authenticated;
grant execute on function public.congelar_identidad_cierre_unidad(uuid) to authenticated;

commit;
