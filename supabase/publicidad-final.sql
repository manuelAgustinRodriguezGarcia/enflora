-- ENFLORA — cierre de publicidad: pantalla completa y métricas por pieza.
--
-- Migración incremental. Aplicarla a mano, una sola vez, después de
-- supabase/publicidad-selector.sql. No la ejecuta la aplicación.
-- No modifica los archivos SQL anteriores. No borra campañas, comercios,
-- piezas ni eventos. No abre el bucket ni guarda URLs firmadas.
--
-- Una segunda ejecución no duplica filas. Los eventos históricos quedan
-- con pieza_id nulo y siguen contando en la campaña. Borrar una pieza no
-- borra sus eventos: el id queda guardado para no mezclarlos con el historial.
--
-- Ya trae begin y commit. No envolverlo en otra transacción.

begin;

do $publicidad_final_previo$
begin
  if to_regclass('public.partners_eventos') is null
     or to_regclass('public.partners_piezas') is null
     or to_regclass('public.partners_campanas') is null
     or to_regclass('public.partners_cupo') is null
     or to_regprocedure('public.resumen_partners_admin(timestamptz,timestamptz)') is null
  then
    raise exception 'publicidad_final: faltan eventos, piezas o el resumen. Aplicá publicidad-piezas.sql y publicidad-selector.sql. No se modifica la base.';
  end if;
  if to_regprocedure('public.registrar_evento_publicidad(uuid,text,text,text)') is null
     and to_regprocedure('public.registrar_evento_publicidad(uuid,text,text,text,uuid)') is null
  then
    raise exception 'publicidad_final: falta registrar_evento_publicidad. No se modifica la base.';
  end if;
end
$publicidad_final_previo$;

alter table public.partners_eventos
  add column if not exists pieza_id uuid,
  add column if not exists ubicacion text;

alter table public.partners_eventos drop constraint if exists partners_eventos_ubicacion_valida;
alter table public.partners_eventos
  add constraint partners_eventos_ubicacion_valida
  check (ubicacion is null or ubicacion in ('inicio', 'listado_cultivos', 'menu_mas', 'intersticial'));

create unique index if not exists partners_eventos_pieza_token
  on public.partners_eventos (pieza_id, tipo, token)
  where pieza_id is not null;

create index if not exists partners_eventos_pieza_idx
  on public.partners_eventos (campana_id, pieza_id, tipo);

create table if not exists public.partners_intersticial_cuenta (
  usuario_id uuid primary key,
  impresion_en timestamptz not null
);

create table if not exists public.partners_intersticial_campana (
  usuario_id uuid not null,
  campana_id uuid not null references public.partners_campanas (id) on delete cascade,
  impresion_en timestamptz not null,
  primary key (usuario_id, campana_id)
);

alter table public.partners_intersticial_cuenta enable row level security;
alter table public.partners_intersticial_campana enable row level security;
revoke all on table public.partners_intersticial_cuenta from public, anon, authenticated, service_role;
revoke all on table public.partners_intersticial_campana from public, anon, authenticated, service_role;

drop function if exists public.registrar_evento_publicidad(uuid, text, text, text);
drop function if exists public.registrar_evento_publicidad(uuid, text, text, text, uuid);

create function public.registrar_evento_publicidad(
  p_campana uuid,
  p_tipo text,
  p_token text,
  p_cupo text,
  p_pieza uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  reciente bigint;
  global_hora bigint;
  visible boolean;
  v_ubicacion text;
  v_formato text;
  v_activa boolean;
begin
  if p_campana is null
     or p_tipo is null or p_tipo not in ('impresion', 'clic')
     or p_token is null or p_token !~ '^[a-f0-9]{32}$'
     or p_cupo is null or p_cupo !~ '^[a-f0-9]{64}$'
  then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;

  if p_pieza is not null then
    select pz.ubicacion, pz.formato, pz.activa
      into v_ubicacion, v_formato, v_activa
    from public.partners_piezas pz
    where pz.id = p_pieza and pz.campana_id = p_campana;
    if v_ubicacion is null or v_activa is distinct from true
       or not (
         (v_ubicacion = 'listado_cultivos' and v_formato = 'banner')
         or (v_ubicacion = 'inicio' and v_formato in ('banner', 'modal'))
         or (v_ubicacion = 'menu_mas' and v_formato = 'banner')
         or (v_ubicacion = 'intersticial' and v_formato = 'intersticial')
       )
    then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'no_visible');
    end if;
  end if;

  select exists (
    select 1
    from public.partners_campanas k
    left join public.comercios_asociados c on c.id = k.comercio_id
    where k.id = p_campana
      and k.estado = 'activa'
      and k.inicio <= current_date
      and (k.fin is null or k.fin >= current_date)
      and (
        p_pieza is not null
        or k.ubicacion in ('listado_cultivos', 'inicio')
      )
      and (
        (k.tipo = 'interna' and k.comercio_id is null)
        or (
          k.tipo in ('comercial', 'beneficio')
          and c.aprobado = true
          and c.activo = true
          and c.estado_revision = 'aprobado'
          and c.plan in ('visibilidad', 'inteligente')
          and c.fecha_inicio <= current_date
          and (c.fecha_fin is null or c.fecha_fin >= current_date)
        )
      )
  ) into visible;

  if not visible then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'no_visible');
  end if;

  if p_pieza is null then
    select k.ubicacion into v_ubicacion
    from public.partners_campanas k
    where k.id = p_campana;
    if v_ubicacion not in ('inicio', 'listado_cultivos', 'menu_mas', 'intersticial') then
      v_ubicacion := null;
    end if;
  end if;

  if exists (
    select 1 from public.partners_eventos e
    where e.campana_id = p_campana and e.tipo = p_tipo and e.token = p_token
  ) then
    return pg_catalog.jsonb_build_object('ok', true, 'contado', false);
  end if;

  select pg_catalog.count(*)::bigint into reciente
  from public.partners_cupo c
  where c.origen = 'evento' and c.clave = p_cupo and c.creada_en > pg_catalog.now() - interval '15 minutes';

  select pg_catalog.count(*)::bigint into global_hora
  from public.partners_eventos e
  where e.creada_en > pg_catalog.now() - interval '1 hour';

  if reciente >= 30 or global_hora >= 1000 then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'limite');
  end if;

  insert into public.partners_cupo (clave, origen) values (p_cupo, 'evento');
  insert into public.partners_eventos (campana_id, tipo, token, pieza_id, ubicacion)
  values (p_campana, p_tipo, p_token, p_pieza, v_ubicacion);
  return pg_catalog.jsonb_build_object('ok', true, 'contado', true);
exception
  when unique_violation then
    return pg_catalog.jsonb_build_object('ok', true, 'contado', false);
end;
$$;

revoke all on function public.registrar_evento_publicidad(uuid, text, text, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.registrar_evento_publicidad(uuid, text, text, text, uuid) to anon, authenticated, service_role;

create or replace function public.leer_marcas_intersticial()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_usuario uuid := auth.uid();
  v_cuenta timestamptz;
  v_campanas jsonb;
begin
  if v_usuario is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;
  select f.impresion_en into v_cuenta
  from public.partners_intersticial_cuenta f
  where f.usuario_id = v_usuario;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'campana_id', c.campana_id,
    'impresion_en', c.impresion_en
  )), '[]'::jsonb)
  into v_campanas
  from public.partners_intersticial_campana c
  where c.usuario_id = v_usuario;
  return pg_catalog.jsonb_build_object('ok', true, 'cuenta', v_cuenta, 'campanas', v_campanas);
end;
$$;

revoke all on function public.leer_marcas_intersticial() from public, anon, service_role;
grant execute on function public.leer_marcas_intersticial() to authenticated;

create or replace function public.reclamar_intersticial(p_campana uuid, p_pieza uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_usuario uuid := auth.uid();
  v_dias integer;
  v_cuenta timestamptz;
  v_propia timestamptz;
  v_ok boolean;
begin
  if v_usuario is null or p_campana is null or p_pieza is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('intersticial'), pg_catalog.hashtext(v_usuario::text));
  select exists (
    select 1
    from public.partners_piezas pz
    join public.partners_campanas k on k.id = pz.campana_id
    left join public.comercios_asociados c on c.id = k.comercio_id
    where pz.id = p_pieza
      and pz.campana_id = p_campana
      and pz.activa = true
      and pz.ubicacion = 'intersticial'
      and pz.formato = 'intersticial'
      and k.estado = 'activa'
      and k.inicio <= current_date
      and (k.fin is null or k.fin >= current_date)
      and k.tipo in ('comercial', 'beneficio')
      and c.aprobado = true
      and c.activo = true
      and c.estado_revision = 'aprobado'
      and c.plan in ('visibilidad', 'inteligente')
      and c.fecha_inicio <= current_date
      and (c.fecha_fin is null or c.fecha_fin >= current_date)
  ) into v_ok;
  if not v_ok then
    return pg_catalog.jsonb_build_object('ok', true, 'reclamado', false);
  end if;
  select k.frecuencia_dias into v_dias from public.partners_campanas k where k.id = p_campana;
  select f.impresion_en into v_cuenta
  from public.partners_intersticial_cuenta f
  where f.usuario_id = v_usuario;
  if v_cuenta is not null and v_cuenta > pg_catalog.now() - interval '7 days' then
    return pg_catalog.jsonb_build_object('ok', true, 'reclamado', false);
  end if;
  if coalesce(v_dias, 0) > 7 then
    select c.impresion_en into v_propia
    from public.partners_intersticial_campana c
    where c.usuario_id = v_usuario and c.campana_id = p_campana;
    if v_propia is not null and v_propia > pg_catalog.now() - (v_dias * interval '1 day') then
      return pg_catalog.jsonb_build_object('ok', true, 'reclamado', false);
    end if;
  end if;
  insert into public.partners_intersticial_cuenta (usuario_id, impresion_en)
  values (v_usuario, pg_catalog.now())
  on conflict (usuario_id) do update set impresion_en = excluded.impresion_en;
  insert into public.partners_intersticial_campana (usuario_id, campana_id, impresion_en)
  values (v_usuario, p_campana, pg_catalog.now())
  on conflict (usuario_id, campana_id) do update set impresion_en = excluded.impresion_en;
  return pg_catalog.jsonb_build_object('ok', true, 'reclamado', true);
end;
$$;

revoke all on function public.reclamar_intersticial(uuid, uuid) from public, anon, service_role;
grant execute on function public.reclamar_intersticial(uuid, uuid) to authenticated;

create or replace function public.resumen_partners_admin(p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  resultado jsonb;
begin
  if p_desde is null or p_hasta is null or p_hasta <= p_desde or p_hasta > p_desde + interval '366 days' then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;

  with dias as (
    select pg_catalog.generate_series(
      (p_desde at time zone 'America/Argentina/Buenos_Aires')::date,
      ((p_hasta - interval '1 second') at time zone 'America/Argentina/Buenos_Aires')::date,
      interval '1 day'
    )::date as dia
  )
  select pg_catalog.jsonb_build_object(
    'ok', true,
    'publicidad_en_flora', false,
    'desde', p_desde,
    'hasta', p_hasta,
    'medido_en', pg_catalog.now(),
    'comercios', (select pg_catalog.count(*)::bigint from public.comercios_asociados),
    'aprobados', (select pg_catalog.count(*)::bigint from public.comercios_asociados c where c.estado_revision = 'aprobado'),
    'pendientes', (select pg_catalog.count(*)::bigint from public.comercios_asociados c where c.estado_revision = 'pendiente'),
    'rechazados', (select pg_catalog.count(*)::bigint from public.comercios_asociados c where c.estado_revision = 'rechazado'),
    'activos', (
      select pg_catalog.count(*)::bigint
      from public.comercios_asociados c
      where c.estado_revision = 'aprobado'
        and c.activo = true
        and c.fecha_inicio <= current_date
        and (c.fecha_fin is null or c.fecha_fin >= current_date)
    ),
    'solicitudes', (select pg_catalog.count(*)::bigint from public.partners_solicitudes),
    'solicitudes_recibidas', (select pg_catalog.count(*)::bigint from public.partners_solicitudes s where s.estado = 'recibida'),
    'campanas_borrador', (select pg_catalog.count(*)::bigint from public.partners_campanas k where k.estado = 'borrador'),
    'campanas_programadas', (select pg_catalog.count(*)::bigint from public.partners_campanas k where k.estado = 'programada'),
    'campanas_activas', (select pg_catalog.count(*)::bigint from public.partners_campanas k where k.estado = 'activa'),
    'campanas_pausadas', (select pg_catalog.count(*)::bigint from public.partners_campanas k where k.estado = 'pausada'),
    'campanas_finalizadas', (select pg_catalog.count(*)::bigint from public.partners_campanas k where k.estado = 'finalizada'),
    'impresiones', (
      select pg_catalog.count(*)::bigint from public.partners_eventos e
      where e.tipo = 'impresion' and e.creada_en >= p_desde and e.creada_en < p_hasta
    ),
    'clics', (
      select pg_catalog.count(*)::bigint from public.partners_eventos e
      where e.tipo = 'clic' and e.creada_en >= p_desde and e.creada_en < p_hasta
    ),
    'serie', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'dia', pg_catalog.to_char(d.dia, 'YYYY-MM-DD'),
        'impresiones', (
          select pg_catalog.count(*)::bigint from public.partners_eventos e
          where e.tipo = 'impresion'
            and (e.creada_en at time zone 'America/Argentina/Buenos_Aires')::date = d.dia
            and e.creada_en >= p_desde and e.creada_en < p_hasta
        ),
        'clics', (
          select pg_catalog.count(*)::bigint from public.partners_eventos e
          where e.tipo = 'clic'
            and (e.creada_en at time zone 'America/Argentina/Buenos_Aires')::date = d.dia
            and e.creada_en >= p_desde and e.creada_en < p_hasta
        )
      ) order by d.dia)
      from dias d
    ), '[]'::jsonb),
    'por_ubicacion', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'ubicacion', u.ubicacion,
        'impresiones', (
          select pg_catalog.count(*)::bigint
          from public.partners_eventos e
          join public.partners_campanas k on k.id = e.campana_id
          where e.tipo = 'impresion'
            and coalesce(e.ubicacion, k.ubicacion) = u.ubicacion
            and e.creada_en >= p_desde and e.creada_en < p_hasta
        ),
        'clics', (
          select pg_catalog.count(*)::bigint
          from public.partners_eventos e
          join public.partners_campanas k on k.id = e.campana_id
          where e.tipo = 'clic'
            and coalesce(e.ubicacion, k.ubicacion) = u.ubicacion
            and e.creada_en >= p_desde and e.creada_en < p_hasta
        )
      ) order by u.ubicacion)
      from (values ('inicio'::text), ('listado_cultivos'::text), ('menu_mas'::text), ('intersticial'::text)) as u(ubicacion)
    ), '[]'::jsonb)
  ) into resultado;

  return resultado;
end;
$$;

create or replace function public.metricas_campana_partners_admin(p_admin uuid, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  resultado jsonb;
begin
  if p_admin is null or p_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;
  if not exists (select 1 from public.partners_campanas k where k.id = p_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'no_encontrado');
  end if;
  select pg_catalog.jsonb_build_object(
    'ok', true,
    'impresiones', (select pg_catalog.count(*)::bigint from public.partners_eventos e where e.campana_id = p_id and e.tipo = 'impresion'),
    'clics', (select pg_catalog.count(*)::bigint from public.partners_eventos e where e.campana_id = p_id and e.tipo = 'clic'),
    'piezas', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', pieza.id,
        'ubicacion', pieza.ubicacion,
        'formato', pieza.formato,
        'activa', pieza.activa,
        'retirada', pieza.retirada,
        'texto_alt', pieza.texto_alt,
        'impresiones', pieza.impresiones,
        'clics', pieza.clics
      ) order by pieza.retirada, pieza.ubicacion, pieza.id)
      from (
        select
          ids.pieza_id as id,
          coalesce(pz.ubicacion, ev.ubicacion, '') as ubicacion,
          coalesce(pz.formato, '') as formato,
          coalesce(pz.activa, false) as activa,
          pz.id is null as retirada,
          coalesce(pz.texto_alt, '') as texto_alt,
          (select pg_catalog.count(*)::bigint from public.partners_eventos e where e.campana_id = p_id and e.pieza_id = ids.pieza_id and e.tipo = 'impresion') as impresiones,
          (select pg_catalog.count(*)::bigint from public.partners_eventos e where e.campana_id = p_id and e.pieza_id = ids.pieza_id and e.tipo = 'clic') as clics
        from (
          select pz.id as pieza_id from public.partners_piezas pz where pz.campana_id = p_id
          union
          select e.pieza_id from public.partners_eventos e where e.campana_id = p_id and e.pieza_id is not null
        ) ids
        left join public.partners_piezas pz on pz.id = ids.pieza_id and pz.campana_id = p_id
        left join lateral (
          select e.ubicacion
          from public.partners_eventos e
          where e.campana_id = p_id and e.pieza_id = ids.pieza_id and e.ubicacion is not null
          limit 1
        ) ev on true
      ) pieza
    ), '[]'::jsonb)
  ) into resultado;
  return resultado;
end;
$$;

revoke all on function public.metricas_campana_partners_admin(uuid, uuid) from public, anon, authenticated;
grant execute on function public.metricas_campana_partners_admin(uuid, uuid) to service_role;

create or replace function public.metricas_comercio_partners_admin(p_admin uuid, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  resultado jsonb;
begin
  if p_admin is null or p_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;
  if not exists (select 1 from public.comercios_asociados c where c.id = p_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'no_encontrado');
  end if;
  select pg_catalog.jsonb_build_object(
    'ok', true,
    'impresiones', (
      select pg_catalog.count(*)::bigint
      from public.partners_eventos e
      join public.partners_campanas k on k.id = e.campana_id
      where k.comercio_id = p_id and e.tipo = 'impresion'
    ),
    'clics', (
      select pg_catalog.count(*)::bigint
      from public.partners_eventos e
      join public.partners_campanas k on k.id = e.campana_id
      where k.comercio_id = p_id and e.tipo = 'clic'
    ),
    'campanas', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', k.id,
        'nombre', k.nombre,
        'estado', k.estado,
        'impresiones', (select pg_catalog.count(*)::bigint from public.partners_eventos e where e.campana_id = k.id and e.tipo = 'impresion'),
        'clics', (select pg_catalog.count(*)::bigint from public.partners_eventos e where e.campana_id = k.id and e.tipo = 'clic')
      ) order by k.nombre)
      from public.partners_campanas k
      where k.comercio_id = p_id
    ), '[]'::jsonb),
    'por_ubicacion', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'ubicacion', u.ubicacion,
        'impresiones', (
          select pg_catalog.count(*)::bigint
          from public.partners_eventos e
          join public.partners_campanas k on k.id = e.campana_id
          where k.comercio_id = p_id and e.tipo = 'impresion' and coalesce(e.ubicacion, k.ubicacion) = u.ubicacion
        ),
        'clics', (
          select pg_catalog.count(*)::bigint
          from public.partners_eventos e
          join public.partners_campanas k on k.id = e.campana_id
          where k.comercio_id = p_id and e.tipo = 'clic' and coalesce(e.ubicacion, k.ubicacion) = u.ubicacion
        )
      ) order by u.ubicacion)
      from (values ('inicio'::text), ('listado_cultivos'::text), ('menu_mas'::text), ('intersticial'::text)) as u(ubicacion)
    ), '[]'::jsonb)
  ) into resultado;
  return resultado;
end;
$$;

revoke all on function public.metricas_comercio_partners_admin(uuid, uuid) from public, anon, authenticated;
grant execute on function public.metricas_comercio_partners_admin(uuid, uuid) to service_role;

commit;
