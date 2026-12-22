-- ENFLORA — selector público de publicidad.
--
-- Migración incremental. Aplicarla a mano, en una sola transacción, después de
-- supabase/publicidad-piezas.sql y supabase/publicidad-storage.sql.
-- No la ejecuta la aplicación. No modifica los scripts históricos ni borra
-- campañas, comercios, piezas ni eventos.
--
-- No abre partners_piezas, partners_espacios_gestionados ni el bucket
-- enflora-publicidad. Las funciones de lectura son security definer y solo las
-- ejecuta service_role, desde el servidor. No devuelven borradores, piezas
-- apagadas ni datos del comercio que no hagan falta para elegir el anuncio.
-- No guardan URLs firmadas.
--
-- Una campaña con piezas_preparadas puede activarse si tiene al menos una
-- pieza activa válida, aunque pieza_url haya quedado vacía. Si todavía no
-- preparó piezas, sigue haciendo falta la imagen heredada. Al activar una
-- campaña comercial también se exige que el comercio exista, esté aprobado,
-- activo y vigente, y que su plan sea visibilidad o inteligente.
--
-- Además de las campañas visibles, la lista devuelve bloqueos mínimos:
-- comercio, ubicación y formato. Cada espacio queda anotado cuando se guarda
-- una pieza comercial y se conserva aunque después se apague o se retire.
-- No se reconstruye con la ubicación general de la campaña. Un borrador o una
-- campaña programada no bloquean. No incluyen títulos, piezas ni datos del comercio.

-- Ejecución autónoma. Incluir el archivo completo en un único envío.
begin;

do $publicidad_selector_previo$
begin
  if to_regclass('public.partners_campanas') is null
     or to_regclass('public.partners_piezas') is null
     or to_regprocedure('public.estado_campana_partners_admin(uuid,uuid,text)') is null
     or to_regprocedure('public.partners_admin_url(text,boolean)') is null
  then
    raise exception 'publicidad_selector: faltan partners_piezas, estado_campana_partners_admin o partners_admin_url. Aplicá las migraciones anteriores. No se modifica la base.';
  end if;
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'partners_campanas'
      and column_name = 'piezas_preparadas'
      and data_type = 'boolean'
      and is_nullable = 'NO'
  ) then
    raise exception 'publicidad_selector: partners_campanas no tiene piezas_preparadas boolean not null. Aplicá publicidad-piezas.sql. No se modifica la base.';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_proc as p
    where p.oid = pg_catalog.to_regprocedure('public.partners_admin_auditar(uuid,text,text,uuid,text,text)')
      and p.prokind = 'f'
      and p.prorettype = 'pg_catalog.void'::regtype
      and not p.proretset
  ) then
    raise exception 'publicidad_selector: falta partners_admin_auditar(uuid,text,text,uuid,text,text) con retorno void. Aplicá admin-partners.sql. No se modifica la base.';
  end if;

  if pg_catalog.to_regprocedure('public.partners_piezas_revisar_imagen()') is null
     or pg_catalog.to_regclass('storage.buckets') is null
  then
    raise exception 'publicidad_selector: falta el bucket o partners_piezas_revisar_imagen. Aplicá publicidad-storage.sql. No se modifica la base.';
  end if;

  if not exists (
    select 1
    from storage.buckets as b
    where b.id = 'enflora-publicidad'
      and b.public = false
  ) then
    raise exception 'publicidad_selector: el bucket enflora-publicidad no existe o no es privado. No se modifica la base.';
  end if;
end
$publicidad_selector_previo$;

create table if not exists public.partners_espacios_gestionados (
  campana_id uuid not null references public.partners_campanas (id) on delete cascade,
  ubicacion text not null,
  formato text not null,
  primary key (campana_id, ubicacion, formato)
);

alter table public.partners_espacios_gestionados drop constraint if exists partners_espacios_combinacion_valida;
alter table public.partners_espacios_gestionados
  add constraint partners_espacios_combinacion_valida
  check (
    (ubicacion = 'listado_cultivos' and formato = 'banner')
    or (ubicacion = 'inicio' and formato in ('banner', 'modal'))
    or (ubicacion = 'menu_mas' and formato = 'banner')
    or (ubicacion = 'intersticial' and formato = 'intersticial')
  );

alter table public.partners_espacios_gestionados enable row level security;
revoke all on table public.partners_espacios_gestionados from public, anon, authenticated, service_role;

create or replace function public.partners_espacios_recordar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.partners_espacios_gestionados (campana_id, ubicacion, formato)
  select k.id, new.ubicacion, new.formato
  from public.partners_campanas as k
  where k.id = new.campana_id
    and k.tipo in ('comercial', 'beneficio')
    and k.comercio_id is not null
  on conflict (campana_id, ubicacion, formato) do nothing;
  return new;
end;
$$;

drop trigger if exists partners_espacios_recordar on public.partners_piezas;
create trigger partners_espacios_recordar
after insert or update of ubicacion, formato, campana_id on public.partners_piezas
for each row execute function public.partners_espacios_recordar();

revoke all on function public.partners_espacios_recordar() from public, anon, authenticated, service_role;

insert into public.partners_espacios_gestionados (campana_id, ubicacion, formato)
select distinct k.id, pz.ubicacion, pz.formato
from public.partners_campanas as k
join public.partners_piezas as pz on pz.campana_id = k.id
where k.tipo in ('comercial', 'beneficio')
  and k.comercio_id is not null
on conflict (campana_id, ubicacion, formato) do nothing;

create or replace function public.listar_candidatos_publicidad()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'ok', true,
    'campanas', coalesce((
      select pg_catalog.jsonb_agg(fila.dato order by fila.prioridad desc, fila.id)
      from (
        select
          k.prioridad,
          k.id,
          pg_catalog.jsonb_build_object(
            'id', k.id,
            'comercio_id', k.comercio_id,
            'nombre', k.nombre,
            'anunciante', case
              when k.tipo = 'interna' then 'ENFLORA'
              else coalesce(c.nombre, k.nombre)
            end,
            'tipo', k.tipo,
            'formato', k.formato,
            'ubicacion', k.ubicacion,
            'pieza_url', case when k.piezas_preparadas then '' else coalesce(k.pieza_url, '') end,
            'enlace', coalesce(k.enlace, ''),
            'inicio', pg_catalog.to_char(k.inicio, 'YYYY-MM-DD'),
            'fin', case when k.fin is null then null else pg_catalog.to_char(k.fin, 'YYYY-MM-DD') end,
            'estado', k.estado,
            'prioridad', k.prioridad,
            'segmentos', pg_catalog.to_jsonb(k.segmentos),
            'titulo', coalesce(k.titulo, ''),
            'descripcion', coalesce(k.descripcion, ''),
            'cta', coalesce(k.cta, ''),
            'frecuencia_dias', k.frecuencia_dias,
            'anunciar_futuros', k.anunciar_futuros,
            'es_upsell_plus', k.es_upsell_plus,
            'piezas_preparadas', k.piezas_preparadas,
            'piezas', coalesce((
              select pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                  'id', pz.id,
                  'posicion', pz.posicion,
                  'imagen_url', pz.imagen_url,
                  'texto_alt', pz.texto_alt,
                  'ubicacion', pz.ubicacion,
                  'formato', pz.formato,
                  'enlace', coalesce(pz.enlace, '')
                )
                order by pz.posicion, pz.id
              )
              from public.partners_piezas pz
              where pz.campana_id = k.id
                and pz.activa = true
                and pg_catalog.strpos(pg_catalog.lower(pz.imagen_url), '/object/sign/') = 0
                and pg_catalog.strpos(pg_catalog.lower(pz.imagen_url), '/render/image/') = 0
                and pg_catalog.lower(pg_catalog.left(pz.imagen_url, 5)) <> 'data:'
                and pg_catalog.lower(pg_catalog.left(pz.imagen_url, 5)) <> 'blob:'
                and (
                  pg_catalog.strpos(pg_catalog.lower(pz.imagen_url), '/storage/v1/object/enflora-publicidad/') = 0
                  or pg_catalog.strpos(
                    pg_catalog.lower(pz.imagen_url),
                    '/storage/v1/object/enflora-publicidad/' || pg_catalog.lower(k.id::text) || '/'
                  ) > 0
                )
            ), '[]'::jsonb)
          ) as dato
        from public.partners_campanas k
        left join public.comercios_asociados c on c.id = k.comercio_id
        where k.estado = 'activa'
          and k.inicio <= current_date
          and (k.fin is null or k.fin >= current_date)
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
      ) as fila
    ), '[]'::jsonb),
    'bloqueos', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'comercio_id', espacio.comercio_id,
        'ubicacion', espacio.ubicacion,
        'formato', espacio.formato
      ))
      from (
        select distinct k.comercio_id, e.ubicacion, e.formato
        from public.partners_espacios_gestionados as e
        join public.partners_campanas as k on k.id = e.campana_id
        where k.piezas_preparadas = true
          and k.estado in ('activa', 'pausada', 'finalizada')
          and k.tipo in ('comercial', 'beneficio')
          and k.comercio_id is not null
      ) as espacio
    ), '[]'::jsonb)
  );
$$;

create or replace function public.referencia_pieza_publica(p_pieza uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  resultado jsonb;
begin
  if p_pieza is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;

  select pg_catalog.jsonb_build_object(
    'ok', true,
    'campana_id', k.id,
    'pieza_id', pz.id,
    'imagen_url', pz.imagen_url,
    'texto_alt', pz.texto_alt,
    'ubicacion', pz.ubicacion,
    'formato', pz.formato,
    'enlace', coalesce(pz.enlace, ''),
    'tipo', k.tipo,
    'nombre', k.nombre,
    'anunciante', case
      when k.tipo = 'interna' then 'ENFLORA'
      else coalesce(c.nombre, k.nombre)
    end,
    'segmentos', pg_catalog.to_jsonb(k.segmentos),
    'es_upsell_plus', k.es_upsell_plus,
    'titulo', coalesce(k.titulo, ''),
    'descripcion', coalesce(k.descripcion, ''),
    'cta', coalesce(k.cta, '')
  )
  into resultado
  from public.partners_piezas pz
  join public.partners_campanas k on k.id = pz.campana_id
  left join public.comercios_asociados c on c.id = k.comercio_id
  where pz.id = p_pieza
    and pz.activa = true
    and k.estado = 'activa'
    and k.piezas_preparadas = true
    and k.inicio <= current_date
    and (k.fin is null or k.fin >= current_date)
    and pg_catalog.strpos(pg_catalog.lower(pz.imagen_url), '/object/sign/') = 0
    and pg_catalog.strpos(pg_catalog.lower(pz.imagen_url), '/render/image/') = 0
    and pg_catalog.lower(pg_catalog.left(pz.imagen_url, 5)) <> 'data:'
    and pg_catalog.lower(pg_catalog.left(pz.imagen_url, 5)) <> 'blob:'
    and (
      pg_catalog.strpos(pg_catalog.lower(pz.imagen_url), '/storage/v1/object/enflora-publicidad/') = 0
      or pg_catalog.strpos(
        pg_catalog.lower(pz.imagen_url),
        '/storage/v1/object/enflora-publicidad/' || pg_catalog.lower(k.id::text) || '/'
      ) > 0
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
    );

  if resultado is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'no_visible');
  end if;
  return resultado;
end;
$$;

create or replace function public.estado_campana_partners_admin(p_admin uuid, p_id uuid, p_estado text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_estado text;
  v_pieza text;
  v_enlace text;
  v_fin date;
  v_plan text;
  v_revision text;
  v_tipo text;
  v_titulo text;
  v_cta text;
  v_upsell boolean;
  v_segmentos text[];
  v_comercio uuid;
  v_preparadas boolean;
  v_aprobado boolean;
  v_activo boolean;
  v_inicio_comercio date;
  v_fin_comercio date;
begin
  if p_admin is null or p_id is null or p_estado is null
     or p_estado not in ('borrador', 'programada', 'activa', 'pausada', 'finalizada')
  then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'consulta_invalida');
  end if;
  select k.estado, k.pieza_url, k.enlace, k.fin, k.tipo, k.titulo, k.cta, k.es_upsell_plus, k.segmentos, k.comercio_id,
         k.piezas_preparadas, c.aprobado, c.activo, c.fecha_inicio, c.fecha_fin, c.plan, c.estado_revision
    into v_estado, v_pieza, v_enlace, v_fin, v_tipo, v_titulo, v_cta, v_upsell, v_segmentos, v_comercio,
         v_preparadas, v_aprobado, v_activo, v_inicio_comercio, v_fin_comercio, v_plan, v_revision
  from public.partners_campanas k
  left join public.comercios_asociados c on c.id = k.comercio_id
  where k.id = p_id
  for update of k;
  if v_estado is null then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'no_encontrado');
  end if;
  if p_estado = v_estado then
    return pg_catalog.jsonb_build_object('ok', true, 'estado', v_estado);
  end if;
  if not (
    (v_estado = 'borrador' and p_estado in ('programada', 'activa'))
    or (v_estado = 'programada' and p_estado in ('borrador', 'activa', 'pausada', 'finalizada'))
    or (v_estado = 'activa' and p_estado in ('pausada', 'finalizada'))
    or (v_estado = 'pausada' and p_estado in ('activa', 'finalizada'))
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'transicion');
  end if;
  if p_estado = 'activa' then
    if v_fin is not null and v_fin < current_date then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'incompleta');
    end if;
    if v_tipo = 'interna' then
      if v_comercio is not null
         or pg_catalog.char_length(pg_catalog.btrim(coalesce(v_titulo, ''))) < 2
         or pg_catalog.char_length(pg_catalog.btrim(coalesce(v_cta, ''))) < 2
         or (v_upsell and ('plus' = any (v_segmentos) or v_enlace is distinct from '/pagos/plus'))
      then
        return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'incompleta');
      end if;
    elsif v_comercio is null
       or v_aprobado is distinct from true
       or v_activo is distinct from true
       or v_revision is distinct from 'aprobado'
       or v_plan not in ('visibilidad', 'inteligente')
       or v_inicio_comercio is null
       or v_inicio_comercio > current_date
       or (v_fin_comercio is not null and v_fin_comercio < current_date)
       or public.partners_admin_url(v_enlace, true) is null
       or (
         (v_preparadas and not exists (
           select 1
           from public.partners_piezas pz
           where pz.campana_id = p_id
             and pz.activa = true
             and pg_catalog.char_length(pg_catalog.btrim(pz.imagen_url)) > 0
             and pg_catalog.strpos(pg_catalog.lower(pz.imagen_url), '/object/sign/') = 0
             and pg_catalog.strpos(pg_catalog.lower(pz.imagen_url), '/render/image/') = 0
         ))
         or (not v_preparadas and public.partners_admin_url(v_pieza, true) is null)
       )
    then
      return pg_catalog.jsonb_build_object('ok', false, 'codigo', 'incompleta');
    end if;
  end if;
  update public.partners_campanas set estado = p_estado, actualizada_en = pg_catalog.now() where id = p_id;
  perform public.partners_admin_auditar(p_admin, 'estado_campana', 'campana', p_id, v_estado, p_estado);
  return pg_catalog.jsonb_build_object('ok', true, 'estado', p_estado);
end;
$$;

revoke all on function public.listar_candidatos_publicidad() from public, anon, authenticated;
revoke all on function public.referencia_pieza_publica(uuid) from public, anon, authenticated;
grant execute on function public.listar_candidatos_publicidad() to service_role;
grant execute on function public.referencia_pieza_publica(uuid) to service_role;

revoke all on function public.estado_campana_partners_admin(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.estado_campana_partners_admin(uuid, uuid, text) to service_role;

commit;
