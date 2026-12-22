-- ENFLORA · Enlaces permanentes para compartir cultivos.
-- Migración incremental. Pegá este archivo completo en el SQL Editor y ejecutalo una vez.
-- No modifica migraciones anteriores, el bucket enflora-fotos ni sus políticas.
-- Conserva enlaces anteriores con sus condiciones originales (incluida la fecha de vencimiento).
-- Los enlaces nuevos no vencen: fecha_vencimiento y vigencia_horas quedan nulas.
-- Segunda ejecución segura: reemplaza restricciones y funciones; no reescribe filas existentes.

begin;

do $permanentes_previo$
begin
  if to_regclass('public.compartir_cultivo') is null
     or to_regclass('public.compartir_cultivo_fotos') is null then
    raise exception 'compartir_enlaces_permanentes: faltan las tablas de compartir. No se modifica la base.';
  end if;
  if to_regprocedure('public.crear_enlace_compartir_cultivo(uuid, uuid, date, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, integer, uuid[])') is null
     or to_regprocedure('public.actualizar_contenido_compartir_cultivo(uuid, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, uuid[])') is null
     or to_regprocedure('public.regenerar_enlace_compartir_cultivo(uuid, text, text, integer)') is null
     or to_regprocedure('public.reemplazar_fotos_compartir(uuid, uuid, uuid[])') is null then
    raise exception 'compartir_enlaces_permanentes: faltan las funciones de compartir. No se modifica la base.';
  end if;
end
$permanentes_previo$;

alter table public.compartir_cultivo
  alter column vigencia_horas drop not null,
  alter column vigencia_horas drop default,
  alter column fecha_vencimiento drop not null;

alter table public.compartir_cultivo
  drop constraint if exists compartir_cultivo_vigencia,
  drop constraint if exists compartir_cultivo_vencimiento;

alter table public.compartir_cultivo
  add constraint compartir_cultivo_vigencia check (
    vigencia_horas is null or vigencia_horas in (24, 168, 720)
  ),
  add constraint compartir_cultivo_vencimiento check (
    (
      fecha_vencimiento is null
      and vigencia_horas is null
    )
    or (
      fecha_vencimiento is not null
      and vigencia_horas is not null
      and fecha_vencimiento > fecha_creacion
    )
  );

create or replace function public.enlace_compartir_vigente(p_fila public.compartir_cultivo)
returns boolean
language sql
stable
set search_path = public
as $$
  select p_fila.id is not null
    and p_fila.revocado_en is null
    and (p_fila.fecha_vencimiento is null or p_fila.fecha_vencimiento > now());
$$;

create or replace function public.crear_enlace_compartir_cultivo(
  p_unidad_id uuid,
  p_cierre_id uuid,
  p_generacion_inicio date,
  p_token_hash text,
  p_token_cifrado text,
  p_nombre text,
  p_mostrar_nombre boolean,
  p_mostrar_fotos boolean,
  p_mostrar_dias boolean,
  p_mostrar_etapa boolean,
  p_mostrar_plantas boolean,
  p_mostrar_geneticas boolean,
  p_mostrar_riegos boolean,
  p_mostrar_fertilizaciones boolean,
  p_mostrar_podas boolean,
  p_mostrar_produccion boolean,
  p_contenido jsonb,
  p_vigencia_horas integer,
  p_foto_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := auth.uid();
  v_id uuid;
  v_unidad uuid := p_unidad_id;
  v_inicio date := p_generacion_inicio;
  v_vence timestamptz;
begin
  if v_usuario is null then
    raise exception 'Tenés que iniciar sesión.';
  end if;
  if v_unidad is null and p_cierre_id is null then
    raise exception 'No se encontró el cultivo.';
  end if;
  if v_unidad is not null and not public.unidad_pertenece_a_usuario(v_unidad, v_usuario) then
    raise exception 'No se encontró el cultivo.';
  end if;
  if p_cierre_id is not null then
    if not exists (
      select 1 from public.cierres_cultivo
      where id = p_cierre_id and usuario_id = v_usuario
    ) then
      raise exception 'No se encontró el cultivo terminado.';
    end if;
    select coalesce(v_unidad, unidad_cultivo_id), coalesce(v_inicio, fecha_inicio)
      into v_unidad, v_inicio
    from public.cierres_cultivo
    where id = p_cierre_id;
  end if;
  if v_inicio is null then
    raise exception 'No se pudo determinar la generación del cultivo.';
  end if;
  if p_vigencia_horas is not null and p_vigencia_horas not in (24, 168, 720) then
    raise exception 'La vigencia del enlace no es válida.';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'El enlace no es válido.';
  end if;
  if p_token_cifrado is null or char_length(btrim(p_token_cifrado)) < 16 then
    raise exception 'El enlace no es válido.';
  end if;
  if p_contenido is null or jsonb_typeof(p_contenido) <> 'object' then
    raise exception 'El contenido a compartir no es válido.';
  end if;

  v_vence := case
    when p_vigencia_horas is null then null
    else now() + make_interval(hours => p_vigencia_horas)
  end;

  update public.compartir_cultivo
  set revocado_en = now(),
      fecha_actualizacion = now()
  where usuario_id = v_usuario
    and revocado_en is null
    and (
      (p_cierre_id is not null and cierre_id = p_cierre_id)
      or (
        p_cierre_id is null
        and unidad_cultivo_id = v_unidad
        and generacion_inicio = v_inicio
        and cierre_id is null
      )
    );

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
    v_unidad,
    p_cierre_id,
    v_inicio,
    p_token_hash,
    btrim(p_token_cifrado),
    nullif(btrim(coalesce(p_nombre, '')), ''),
    coalesce(p_mostrar_nombre, true),
    coalesce(p_mostrar_fotos, true),
    coalesce(p_mostrar_dias, true),
    coalesce(p_mostrar_etapa, true),
    coalesce(p_mostrar_plantas, true),
    coalesce(p_mostrar_geneticas, true),
    coalesce(p_mostrar_riegos, false),
    coalesce(p_mostrar_fertilizaciones, false),
    coalesce(p_mostrar_podas, false),
    coalesce(p_mostrar_produccion, false),
    p_contenido,
    p_vigencia_horas,
    v_vence
  )
  returning id into v_id;

  perform public.reemplazar_fotos_compartir(v_id, v_usuario, p_foto_ids);
  return v_id;
end;
$$;

create or replace function public.asegurar_enlace_compartir_cultivo(
  p_unidad_id uuid,
  p_cierre_id uuid,
  p_generacion_inicio date,
  p_token_hash text,
  p_token_cifrado text,
  p_nombre text,
  p_mostrar_nombre boolean,
  p_mostrar_fotos boolean,
  p_mostrar_dias boolean,
  p_mostrar_etapa boolean,
  p_mostrar_plantas boolean,
  p_mostrar_geneticas boolean,
  p_mostrar_riegos boolean,
  p_mostrar_fertilizaciones boolean,
  p_mostrar_podas boolean,
  p_mostrar_produccion boolean,
  p_contenido jsonb,
  p_foto_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := auth.uid();
  v_unidad uuid := p_unidad_id;
  v_inicio date := p_generacion_inicio;
  v_fila public.compartir_cultivo;
  v_clave text;
begin
  if v_usuario is null then
    raise exception 'Tenés que iniciar sesión.';
  end if;
  if v_unidad is null and p_cierre_id is null then
    raise exception 'No se encontró el cultivo.';
  end if;
  if v_unidad is not null and not public.unidad_pertenece_a_usuario(v_unidad, v_usuario) then
    raise exception 'No se encontró el cultivo.';
  end if;
  if p_cierre_id is not null then
    if not exists (
      select 1 from public.cierres_cultivo
      where id = p_cierre_id and usuario_id = v_usuario
    ) then
      raise exception 'No se encontró el cultivo terminado.';
    end if;
    select coalesce(v_unidad, unidad_cultivo_id), coalesce(v_inicio, fecha_inicio)
      into v_unidad, v_inicio
    from public.cierres_cultivo
    where id = p_cierre_id;
  end if;
  if v_inicio is null then
    raise exception 'No se pudo determinar la generación del cultivo.';
  end if;

  v_clave := v_usuario::text || ':' || coalesce(p_cierre_id::text, v_unidad::text) || ':' || v_inicio::text;
  perform pg_advisory_xact_lock(hashtextextended(v_clave, 2));

  select *
    into v_fila
  from public.compartir_cultivo
  where usuario_id = v_usuario
    and revocado_en is null
    and (
      (p_cierre_id is not null and cierre_id = p_cierre_id)
      or (
        p_cierre_id is null
        and unidad_cultivo_id = v_unidad
        and generacion_inicio = v_inicio
        and cierre_id is null
      )
    )
  order by fecha_creacion desc
  limit 1
  for update;

  if v_fila.id is not null and public.enlace_compartir_vigente(v_fila) then
    return v_fila.id;
  end if;

  return public.crear_enlace_compartir_cultivo(
    v_unidad,
    p_cierre_id,
    v_inicio,
    p_token_hash,
    p_token_cifrado,
    p_nombre,
    p_mostrar_nombre,
    p_mostrar_fotos,
    p_mostrar_dias,
    p_mostrar_etapa,
    p_mostrar_plantas,
    p_mostrar_geneticas,
    p_mostrar_riegos,
    p_mostrar_fertilizaciones,
    p_mostrar_podas,
    p_mostrar_produccion,
    p_contenido,
    null,
    p_foto_ids
  );
end;
$$;

create or replace function public.actualizar_contenido_compartir_cultivo(
  p_compartir_id uuid,
  p_nombre text,
  p_mostrar_nombre boolean,
  p_mostrar_fotos boolean,
  p_mostrar_dias boolean,
  p_mostrar_etapa boolean,
  p_mostrar_plantas boolean,
  p_mostrar_geneticas boolean,
  p_mostrar_riegos boolean,
  p_mostrar_fertilizaciones boolean,
  p_mostrar_podas boolean,
  p_mostrar_produccion boolean,
  p_contenido jsonb,
  p_foto_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := auth.uid();
  v_fila public.compartir_cultivo;
begin
  if v_usuario is null then
    raise exception 'Tenés que iniciar sesión.';
  end if;

  select * into v_fila
  from public.compartir_cultivo
  where id = p_compartir_id
    and usuario_id = v_usuario
  for update;

  if v_fila.id is null then
    raise exception 'No se encontró el enlace.';
  end if;
  if v_fila.revocado_en is not null then
    raise exception 'Ese enlace ya fue revocado.';
  end if;
  if v_fila.fecha_vencimiento is not null and v_fila.fecha_vencimiento <= now() then
    raise exception 'Ese enlace ya venció.';
  end if;
  if p_contenido is null or jsonb_typeof(p_contenido) <> 'object' then
    raise exception 'El contenido a compartir no es válido.';
  end if;

  update public.compartir_cultivo
  set nombre_personalizado = nullif(btrim(coalesce(p_nombre, '')), ''),
      mostrar_nombre = coalesce(p_mostrar_nombre, mostrar_nombre),
      mostrar_fotos = coalesce(p_mostrar_fotos, mostrar_fotos),
      mostrar_dias = coalesce(p_mostrar_dias, mostrar_dias),
      mostrar_etapa = coalesce(p_mostrar_etapa, mostrar_etapa),
      mostrar_plantas = coalesce(p_mostrar_plantas, mostrar_plantas),
      mostrar_geneticas = coalesce(p_mostrar_geneticas, mostrar_geneticas),
      mostrar_riegos = coalesce(p_mostrar_riegos, mostrar_riegos),
      mostrar_fertilizaciones = coalesce(p_mostrar_fertilizaciones, mostrar_fertilizaciones),
      mostrar_podas = coalesce(p_mostrar_podas, mostrar_podas),
      mostrar_produccion = coalesce(p_mostrar_produccion, mostrar_produccion),
      contenido = p_contenido,
      fecha_actualizacion = now()
  where id = v_fila.id;

  perform public.reemplazar_fotos_compartir(v_fila.id, v_usuario, p_foto_ids);
  return v_fila.id;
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
  v_vence timestamptz;
begin
  if v_usuario is null then
    raise exception 'Tenés que iniciar sesión.';
  end if;
  if p_vigencia_horas is not null and p_vigencia_horas not in (24, 168, 720) then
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

  v_vence := case
    when p_vigencia_horas is null then null
    else now() + make_interval(hours => p_vigencia_horas)
  end;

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
    v_vence
  )
  returning id into v_nuevo;

  perform public.reemplazar_fotos_compartir(v_nuevo, v_usuario, v_fotos);
  return v_nuevo;
end;
$$;

revoke all on function public.enlace_compartir_vigente(public.compartir_cultivo) from public, anon, authenticated;
revoke all on function public.crear_enlace_compartir_cultivo(uuid, uuid, date, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, integer, uuid[]) from public, anon;
revoke all on function public.asegurar_enlace_compartir_cultivo(uuid, uuid, date, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, uuid[]) from public, anon;
revoke all on function public.actualizar_contenido_compartir_cultivo(uuid, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, uuid[]) from public, anon;
revoke all on function public.regenerar_enlace_compartir_cultivo(uuid, text, text, integer) from public, anon;

grant execute on function public.crear_enlace_compartir_cultivo(uuid, uuid, date, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, integer, uuid[]) to authenticated;
grant execute on function public.asegurar_enlace_compartir_cultivo(uuid, uuid, date, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, uuid[]) to authenticated;
grant execute on function public.actualizar_contenido_compartir_cultivo(uuid, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, uuid[]) to authenticated;
grant execute on function public.regenerar_enlace_compartir_cultivo(uuid, text, text, integer) to authenticated;

commit;
