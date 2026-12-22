-- ENFLORA · Compartir el progreso de un cultivo mediante un enlace de solo lectura.
-- NO se ejecuta solo. Pegá este archivo en el SQL Editor de Supabase y corrélo una vez.
-- No modifica pagos, licencias, publicidad, almacenamiento público ni migraciones anteriores.
-- El bucket enflora-fotos permanece privado. El token nunca se guarda en texto plano.

begin;

do $$
begin
  if to_regclass('public.espacios') is null
     or to_regclass('public.unidades_cultivo') is null
     or to_regclass('public.plantas') is null
     or to_regclass('public.registros') is null
     or to_regclass('public.registro_fotos') is null
     or to_regclass('public.cierres_cultivo') is null
     or to_regclass('public.cierre_cultivo_plantas') is null then
    raise exception 'Faltan tablas de cultivos, fotos o cierres. Aplicá primero el esquema de seguimiento, fotos y comparación.';
  end if;
end $$;

create table if not exists public.compartir_cultivo (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  unidad_cultivo_id uuid references public.unidades_cultivo (id) on delete set null,
  cierre_id uuid references public.cierres_cultivo (id) on delete set null,
  generacion_inicio date not null,
  token_hash text not null,
  token_cifrado text not null,
  nombre_personalizado text,
  mostrar_nombre boolean not null default true,
  mostrar_fotos boolean not null default true,
  mostrar_dias boolean not null default true,
  mostrar_etapa boolean not null default true,
  mostrar_plantas boolean not null default true,
  mostrar_geneticas boolean not null default true,
  mostrar_riegos boolean not null default false,
  mostrar_fertilizaciones boolean not null default false,
  mostrar_podas boolean not null default false,
  mostrar_produccion boolean not null default false,
  contenido jsonb not null default '{}'::jsonb,
  vigencia_horas integer not null default 168,
  fecha_creacion timestamptz not null default now(),
  fecha_vencimiento timestamptz not null,
  fecha_actualizacion timestamptz not null default now(),
  revocado_en timestamptz,
  constraint compartir_cultivo_token_hash check (token_hash ~ '^[0-9a-f]{64}$'),
  constraint compartir_cultivo_token_cifrado check (char_length(btrim(token_cifrado)) between 16 and 500),
  constraint compartir_cultivo_nombre check (
    nombre_personalizado is null or char_length(btrim(nombre_personalizado)) between 1 and 80
  ),
  constraint compartir_cultivo_vigencia check (vigencia_horas in (24, 168, 720)),
  constraint compartir_cultivo_vencimiento check (fecha_vencimiento > fecha_creacion),
  constraint compartir_cultivo_contenido_objeto check (jsonb_typeof(contenido) = 'object'),
  constraint compartir_cultivo_destino check (
    unidad_cultivo_id is not null or cierre_id is not null
  )
);

create unique index if not exists compartir_cultivo_token_hash_uidx
on public.compartir_cultivo (token_hash);

create unique index if not exists compartir_cultivo_activo_generacion_uidx
on public.compartir_cultivo (usuario_id, unidad_cultivo_id, generacion_inicio)
where revocado_en is null and unidad_cultivo_id is not null;

create unique index if not exists compartir_cultivo_activo_cierre_uidx
on public.compartir_cultivo (usuario_id, cierre_id)
where revocado_en is null and cierre_id is not null;

create index if not exists compartir_cultivo_usuario_idx
on public.compartir_cultivo (usuario_id, fecha_creacion desc);

create table if not exists public.compartir_cultivo_fotos (
  compartir_id uuid not null references public.compartir_cultivo (id) on delete cascade,
  foto_id uuid not null references public.registro_fotos (id) on delete cascade,
  orden integer not null default 0,
  fecha_evento timestamptz,
  constraint compartir_cultivo_fotos_pkey primary key (compartir_id, foto_id),
  constraint compartir_cultivo_fotos_orden check (orden >= 0)
);

create index if not exists compartir_cultivo_fotos_foto_idx
on public.compartir_cultivo_fotos (foto_id);

alter table public.compartir_cultivo enable row level security;
alter table public.compartir_cultivo_fotos enable row level security;

drop policy if exists usuario_lee_sus_enlaces_compartir on public.compartir_cultivo;
create policy usuario_lee_sus_enlaces_compartir
on public.compartir_cultivo
for select
to authenticated
using (auth.uid() = usuario_id);

drop policy if exists usuario_lee_fotos_de_sus_enlaces on public.compartir_cultivo_fotos;
create policy usuario_lee_fotos_de_sus_enlaces
on public.compartir_cultivo_fotos
for select
to authenticated
using (
  exists (
    select 1
    from public.compartir_cultivo
    where compartir_cultivo.id = compartir_cultivo_fotos.compartir_id
      and compartir_cultivo.usuario_id = auth.uid()
  )
);

revoke all on table public.compartir_cultivo from public, anon, authenticated;
revoke all on table public.compartir_cultivo_fotos from public, anon, authenticated;
grant select on table public.compartir_cultivo to authenticated;
grant select on table public.compartir_cultivo_fotos to authenticated;
grant select, insert, update, delete on table public.compartir_cultivo to service_role;
grant select, insert, update, delete on table public.compartir_cultivo_fotos to service_role;

create or replace function public.unidad_pertenece_a_usuario(p_unidad_id uuid, p_usuario_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.unidades_cultivo
    join public.espacios on espacios.id = unidades_cultivo.espacio_id
    where unidades_cultivo.id = p_unidad_id
      and espacios.usuario_id = p_usuario_id
  );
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
begin
  delete from public.compartir_cultivo_fotos
  where compartir_id = p_compartir_id;

  if p_foto_ids is null then
    return;
  end if;

  foreach v_foto in array p_foto_ids loop
    if v_foto is null then
      continue;
    end if;
    if not public.foto_pertenece_a_usuario(v_foto, p_usuario_id) then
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
  if p_vigencia_horas not in (24, 168, 720) then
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
    now() + make_interval(hours => p_vigencia_horas)
  )
  returning id into v_id;

  perform public.reemplazar_fotos_compartir(v_id, v_usuario, p_foto_ids);
  return v_id;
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
  if v_fila.fecha_vencimiento <= now() then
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

create or replace function public.revocar_enlace_compartir_cultivo(p_compartir_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := auth.uid();
  v_id uuid;
begin
  if v_usuario is null then
    raise exception 'Tenés que iniciar sesión.';
  end if;

  update public.compartir_cultivo
  set revocado_en = now(),
      fecha_actualizacion = now()
  where id = p_compartir_id
    and usuario_id = v_usuario
    and revocado_en is null
  returning id into v_id;

  if v_id is null then
    raise exception 'No se encontró el enlace.';
  end if;
  return v_id;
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

  select coalesce(array_agg(foto_id order by orden), array[]::uuid[])
    into v_fotos
  from public.compartir_cultivo_fotos
  where compartir_id = v_fila.id;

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

revoke all on function public.unidad_pertenece_a_usuario(uuid, uuid) from public, anon;
revoke all on function public.foto_pertenece_a_usuario(uuid, uuid) from public, anon;
revoke all on function public.reemplazar_fotos_compartir(uuid, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.crear_enlace_compartir_cultivo(uuid, uuid, date, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, integer, uuid[]) from public, anon;
revoke all on function public.actualizar_contenido_compartir_cultivo(uuid, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, uuid[]) from public, anon;
revoke all on function public.revocar_enlace_compartir_cultivo(uuid) from public, anon;
revoke all on function public.regenerar_enlace_compartir_cultivo(uuid, text, text, integer) from public, anon;

grant execute on function public.crear_enlace_compartir_cultivo(uuid, uuid, date, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, integer, uuid[]) to authenticated;
grant execute on function public.actualizar_contenido_compartir_cultivo(uuid, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, jsonb, uuid[]) to authenticated;
grant execute on function public.revocar_enlace_compartir_cultivo(uuid) to authenticated;
grant execute on function public.regenerar_enlace_compartir_cultivo(uuid, text, text, integer) to authenticated;

commit;
