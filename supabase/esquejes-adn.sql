-- ENFLORA · Esquejes y ADN canábico.
-- NO se ejecuta solo. Pegá este archivo en el SQL Editor de Supabase y corrélo una vez.
-- No modifica pagos, licencias, cupos comerciales ni migraciones anteriores.
-- Un esqueje es una planta independiente. La procedencia se guarda siempre.
-- El ADN canábico (visualización y Flora) depende de la opción elegida al crear el esqueje.

begin;

do $$
begin
  if to_regclass('public.espacios') is null
     or to_regclass('public.unidades_cultivo') is null
     or to_regclass('public.plantas') is null
     or to_regclass('public.historial_etapas') is null then
    raise exception 'Faltan tablas de cultivos. Aplicá primero el esquema de seguimiento.';
  end if;
end $$;

create table if not exists public.procedencia_plantas (
  planta_id uuid primary key references public.plantas (id) on delete cascade,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  planta_madre_id uuid references public.plantas (id) on delete set null,
  adn_habilitado boolean not null default false,
  generacion integer not null,
  fecha_procedencia date not null,
  madre_nombre text not null,
  madre_genetica text,
  madre_fecha_inicio date,
  madre_estado text,
  madre_espacio_nombre text,
  madre_unidad_nombre text,
  linaje jsonb not null default '[]'::jsonb,
  clave_idempotencia text not null,
  fecha_creacion timestamptz not null default now(),
  constraint procedencia_plantas_generacion check (generacion >= 1),
  constraint procedencia_plantas_madre_nombre check (char_length(btrim(madre_nombre)) > 0),
  constraint procedencia_plantas_clave check (char_length(btrim(clave_idempotencia)) between 8 and 80),
  constraint procedencia_plantas_no_propia check (planta_madre_id is null or planta_madre_id <> planta_id),
  constraint procedencia_plantas_linaje_arreglo check (jsonb_typeof(linaje) = 'array')
);

create unique index if not exists procedencia_plantas_clave_uidx
on public.procedencia_plantas (usuario_id, clave_idempotencia);

create index if not exists procedencia_plantas_madre_idx
on public.procedencia_plantas (planta_madre_id)
where planta_madre_id is not null;

create index if not exists procedencia_plantas_usuario_idx
on public.procedencia_plantas (usuario_id);

alter table public.procedencia_plantas enable row level security;

drop policy if exists usuario_lee_su_procedencia on public.procedencia_plantas;
create policy usuario_lee_su_procedencia
on public.procedencia_plantas
for select
to authenticated
using (auth.uid() = usuario_id);

revoke all on table public.procedencia_plantas from public, anon;
grant select on table public.procedencia_plantas to authenticated;

create or replace function public.procedencia_sin_ciclo()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  actual uuid;
  visto uuid[] := array[]::uuid[];
  saltos integer := 0;
begin
  if new.planta_madre_id is null then
    return new;
  end if;

  if new.planta_madre_id = new.planta_id then
    raise exception 'Una planta no puede ser su propia madre.';
  end if;

  actual := new.planta_madre_id;
  while actual is not null loop
    saltos := saltos + 1;
    if saltos > 40 then
      raise exception 'La cadena de procedencia es demasiado larga.';
    end if;
    if actual = new.planta_id then
      raise exception 'La procedencia no puede ser circular.';
    end if;
    if actual = any (visto) then
      raise exception 'La procedencia no puede ser circular.';
    end if;
    visto := visto || actual;
    select procedencia_plantas.planta_madre_id
      into actual
    from public.procedencia_plantas
    where procedencia_plantas.planta_id = actual;
  end loop;

  return new;
end;
$$;

drop trigger if exists procedencia_plantas_sin_ciclo on public.procedencia_plantas;
create trigger procedencia_plantas_sin_ciclo
before insert or update of planta_id, planta_madre_id
on public.procedencia_plantas
for each row execute function public.procedencia_sin_ciclo();

create or replace function public.snapshot_planta_linaje(p_planta_id uuid)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  fila record;
begin
  select
    plantas.id,
    plantas.nombre,
    plantas.genetica,
    plantas.fecha_inicio,
    plantas.estado,
    unidades_cultivo.nombre as unidad_nombre,
    espacios.nombre as espacio_nombre,
    procedencia_plantas.generacion,
    procedencia_plantas.fecha_procedencia
  into fila
  from public.plantas
  join public.unidades_cultivo on unidades_cultivo.id = plantas.unidad_cultivo_id
  join public.espacios on espacios.id = unidades_cultivo.espacio_id
  left join public.procedencia_plantas on procedencia_plantas.planta_id = plantas.id
  where plantas.id = p_planta_id;

  if fila.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'planta_id', fila.id,
    'generacion', coalesce(fila.generacion, 0),
    'nombre', fila.nombre,
    'genetica', fila.genetica,
    'fecha_inicio', fila.fecha_inicio,
    'fecha_procedencia', fila.fecha_procedencia,
    'espacio_nombre', fila.espacio_nombre,
    'unidad_nombre', fila.unidad_nombre,
    'estado', fila.estado
  );
end;
$$;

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

revoke all on function public.procedencia_sin_ciclo() from public, anon, authenticated;
revoke all on function public.snapshot_planta_linaje(uuid) from public, anon, authenticated;
revoke all on function public.crear_esqueje(uuid, text, date, text, boolean, text, integer, uuid, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.crear_esqueje(uuid, text, date, text, boolean, text, integer, uuid, uuid, text, text, text, text, text) to authenticated;

commit;
