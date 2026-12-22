-- ENFLORA · Cierre histórico y comparación de cultivos terminados.
-- NO se ejecuta solo. Pegá este archivo en el SQL Editor de Supabase y corrélo una vez.
-- No modifica pagos, licencias, cupos ni ciclos_cultivo comerciales.
-- Un cultivo terminado es un cierre de seguimiento: plantas de una misma generación
-- en una unidad, con su período real. La unidad puede reutilizarse después.

begin;

do $$
begin
  if to_regclass('public.espacios') is null
     or to_regclass('public.unidades_cultivo') is null
     or to_regclass('public.plantas') is null
     or to_regclass('public.historial_etapas') is null
     or to_regclass('public.registros') is null
     or to_regclass('public.registro_plantas') is null
     or to_regclass('public.registro_acciones') is null then
    raise exception 'Faltan tablas de cultivos o registros. Aplicá primero el esquema de seguimiento.';
  end if;
end $$;

create table if not exists public.cierres_cultivo (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  espacio_id uuid references public.espacios (id) on delete set null,
  unidad_cultivo_id uuid references public.unidades_cultivo (id) on delete set null,
  nombre_espacio text not null,
  nombre_unidad text not null,
  tipo_unidad text,
  tipo_personalizado text,
  fecha_inicio date not null,
  fecha_fin date,
  produccion_gramos numeric,
  observaciones text,
  fecha_creacion timestamptz not null default now(),
  fecha_actualizacion timestamptz not null default now(),
  constraint cierres_cultivo_nombre_espacio check (char_length(btrim(nombre_espacio)) > 0),
  constraint cierres_cultivo_nombre_unidad check (char_length(btrim(nombre_unidad)) > 0),
  constraint cierres_cultivo_fechas check (fecha_fin is null or fecha_fin >= fecha_inicio),
  constraint cierres_cultivo_produccion check (
    produccion_gramos is null or produccion_gramos >= 0
  ),
  constraint cierres_cultivo_observaciones check (
    observaciones is null or char_length(observaciones) <= 4000
  )
);

create table if not exists public.cierre_cultivo_plantas (
  id uuid primary key default gen_random_uuid(),
  cierre_id uuid not null references public.cierres_cultivo (id) on delete cascade,
  planta_id uuid references public.plantas (id) on delete set null,
  nombre_planta text not null,
  numero_planta integer,
  genetica text,
  metodo text,
  fecha_inicio date,
  constraint cierre_cultivo_plantas_nombre check (char_length(btrim(nombre_planta)) > 0)
);

create index if not exists cierres_cultivo_usuario_id_idx
on public.cierres_cultivo (usuario_id, fecha_fin desc nulls last);

create index if not exists cierres_cultivo_unidad_id_idx
on public.cierres_cultivo (unidad_cultivo_id)
where unidad_cultivo_id is not null;

create unique index if not exists cierre_cultivo_plantas_planta_uidx
on public.cierre_cultivo_plantas (planta_id)
where planta_id is not null;

create index if not exists cierre_cultivo_plantas_cierre_id_idx
on public.cierre_cultivo_plantas (cierre_id);

alter table public.cierres_cultivo enable row level security;
alter table public.cierre_cultivo_plantas enable row level security;

drop policy if exists usuario_lee_sus_cierres_cultivo on public.cierres_cultivo;
create policy usuario_lee_sus_cierres_cultivo
on public.cierres_cultivo
for select
to authenticated
using (auth.uid() = usuario_id);

drop policy if exists usuario_lee_plantas_de_sus_cierres on public.cierre_cultivo_plantas;
create policy usuario_lee_plantas_de_sus_cierres
on public.cierre_cultivo_plantas
for select
to authenticated
using (
  exists (
    select 1
    from public.cierres_cultivo
    where cierres_cultivo.id = cierre_cultivo_plantas.cierre_id
      and cierres_cultivo.usuario_id = auth.uid()
  )
);

revoke all on table public.cierres_cultivo from public, anon, authenticated;
revoke all on table public.cierre_cultivo_plantas from public, anon, authenticated;
grant select on table public.cierres_cultivo to authenticated;
grant select on table public.cierre_cultivo_plantas to authenticated;

create or replace function public.fecha_fin_seguimiento_planta(p_planta_id uuid)
returns date
language sql
stable
set search_path = public
as $$
  select coalesce(
    (
      select historial_etapas.fecha_inicio
      from public.historial_etapas
      where historial_etapas.planta_id = p_planta_id
        and historial_etapas.etapa = 'finalizado'
      order by historial_etapas.fecha_inicio desc, historial_etapas.fecha_creacion desc
      limit 1
    ),
    (
      select max(historial_etapas.fecha_fin)
      from public.historial_etapas
      where historial_etapas.planta_id = p_planta_id
        and historial_etapas.fecha_fin is not null
    )
  );
$$;

create or replace function public.crear_cierre_cultivo_interno(
  p_usuario_id uuid,
  p_unidad_id uuid,
  p_planta_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  unidad public.unidades_cultivo;
  espacio public.espacios;
  cierre_id uuid;
  inicio date;
  fin date;
  v_planta_id uuid;
begin
  if p_usuario_id is null or p_unidad_id is null or p_planta_ids is null or cardinality(p_planta_ids) = 0 then
    return null;
  end if;

  select * into unidad from public.unidades_cultivo where id = p_unidad_id;
  if unidad.id is null then
    return null;
  end if;

  select * into espacio from public.espacios where id = unidad.espacio_id;
  if espacio.id is null or espacio.usuario_id is distinct from p_usuario_id then
    return null;
  end if;

  if exists (
    select 1
    from public.plantas
    where plantas.unidad_cultivo_id = p_unidad_id
      and plantas.id = any (p_planta_ids)
      and plantas.estado is distinct from 'finalizada'
  ) then
    return null;
  end if;

  if (
    select count(*)
    from public.plantas
    where plantas.unidad_cultivo_id = p_unidad_id
      and plantas.id = any (p_planta_ids)
  ) <> cardinality(p_planta_ids) then
    return null;
  end if;

  if exists (
    select 1
    from public.cierre_cultivo_plantas
    where cierre_cultivo_plantas.planta_id = any (p_planta_ids)
  ) then
    return null;
  end if;

  select min(coalesce(plantas.fecha_inicio, (plantas.fecha_creacion at time zone 'America/Argentina/Buenos_Aires')::date))
  into inicio
  from public.plantas
  where plantas.id = any (p_planta_ids);

  if inicio is null then
    return null;
  end if;

  select max(public.fecha_fin_seguimiento_planta(plantas.id))
  into fin
  from public.plantas
  where plantas.id = any (p_planta_ids);

  if fin is not null and fin < inicio then
    fin := inicio;
  end if;

  insert into public.cierres_cultivo (
    usuario_id,
    espacio_id,
    unidad_cultivo_id,
    nombre_espacio,
    nombre_unidad,
    tipo_unidad,
    tipo_personalizado,
    fecha_inicio,
    fecha_fin
  )
  values (
    p_usuario_id,
    espacio.id,
    unidad.id,
    espacio.nombre,
    unidad.nombre,
    unidad.tipo,
    unidad.tipo_personalizado,
    inicio,
    fin
  )
  returning id into cierre_id;

  foreach v_planta_id in array p_planta_ids loop
    insert into public.cierre_cultivo_plantas (
      cierre_id,
      planta_id,
      nombre_planta,
      numero_planta,
      genetica,
      metodo,
      fecha_inicio
    )
    select
      cierre_id,
      plantas.id,
      plantas.nombre,
      plantas.numero,
      plantas.genetica,
      plantas.metodo,
      plantas.fecha_inicio
    from public.plantas
    where plantas.id = v_planta_id;
  end loop;

  return cierre_id;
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

create or replace function public.asegurar_cierre_unidad(p_unidad_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.asegurar_cierre_unidad_interno(auth.uid(), p_unidad_id);
end;
$$;

create or replace function public.asegurar_cierres_cultivo()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
  unidad_id uuid;
  total integer := 0;
begin
  if usuario is null then
    raise exception 'No hay sesión.';
  end if;

  for unidad_id in
    select unidades_cultivo.id
    from public.unidades_cultivo
    join public.espacios on espacios.id = unidades_cultivo.espacio_id
    where espacios.usuario_id = usuario
  loop
    perform public.asegurar_cierre_unidad_interno(usuario, unidad_id);
    total := total + 1;
  end loop;

  return total;
end;
$$;

create or replace function public.guardar_resultado_cierre(
  p_cierre_id uuid,
  p_fecha_fin date,
  p_produccion_gramos numeric,
  p_observaciones text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
  cierre public.cierres_cultivo;
  v_observaciones text;
begin
  if usuario is null then
    raise exception 'No hay sesión.';
  end if;

  if p_cierre_id is null then
    raise exception 'No se encontró el cultivo terminado.';
  end if;

  select * into cierre
  from public.cierres_cultivo
  where id = p_cierre_id
    and usuario_id = usuario;

  if cierre.id is null then
    raise exception 'No se encontró el cultivo terminado.';
  end if;

  if exists (
    select 1
    from public.cierre_cultivo_plantas
    join public.plantas on plantas.id = cierre_cultivo_plantas.planta_id
    where cierre_cultivo_plantas.cierre_id = cierre.id
      and plantas.estado is distinct from 'finalizada'
  ) then
    raise exception 'Ese cultivo todavía no está terminado.';
  end if;

  if p_fecha_fin is null then
    raise exception 'Seleccioná la fecha de finalización.';
  end if;

  if p_fecha_fin < cierre.fecha_inicio then
    raise exception 'La fecha de finalización no puede ser anterior al inicio.';
  end if;

  if p_produccion_gramos is not null and p_produccion_gramos < 0 then
    raise exception 'La producción no puede ser negativa.';
  end if;

  v_observaciones := nullif(btrim(coalesce(p_observaciones, '')), '');
  if v_observaciones is not null and char_length(v_observaciones) > 4000 then
    raise exception 'Las observaciones son demasiado largas.';
  end if;

  update public.cierres_cultivo
  set fecha_fin = p_fecha_fin,
      produccion_gramos = p_produccion_gramos,
      observaciones = v_observaciones,
      fecha_actualizacion = now()
  where id = cierre.id
    and usuario_id = usuario;

  return jsonb_build_object('ok', true, 'id', cierre.id);
end;
$$;

revoke all on function public.fecha_fin_seguimiento_planta(uuid) from public, anon;
revoke all on function public.crear_cierre_cultivo_interno(uuid, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.asegurar_cierre_unidad_interno(uuid, uuid) from public, anon, authenticated;
revoke all on function public.asegurar_cierre_unidad(uuid) from public, anon;
revoke all on function public.asegurar_cierres_cultivo() from public, anon;
revoke all on function public.guardar_resultado_cierre(uuid, date, numeric, text) from public, anon;

grant execute on function public.fecha_fin_seguimiento_planta(uuid) to authenticated;
grant execute on function public.asegurar_cierre_unidad(uuid) to authenticated;
grant execute on function public.asegurar_cierres_cultivo() to authenticated;
grant execute on function public.guardar_resultado_cierre(uuid, date, numeric, text) to authenticated;

do $$
declare
  rec record;
begin
  for rec in
    select unidades_cultivo.id as unidad_id, espacios.usuario_id
    from public.unidades_cultivo
    join public.espacios on espacios.id = unidades_cultivo.espacio_id
  loop
    perform public.asegurar_cierre_unidad_interno(rec.usuario_id, rec.unidad_id);
  end loop;
end $$;

commit;
