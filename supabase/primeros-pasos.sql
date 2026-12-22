-- ENFLORA · Hitos de "Primeros pasos".
-- NO se ejecuta solo. Pegá este archivo en el SQL Editor de Supabase y corrélo una vez.
-- Hasta entonces el inicio calcula las tareas con los datos actuales, pero no puede
-- recordar un hito si después se borra el recurso, ni ocultar la tarjeta en otros dispositivos.
--
-- Guarda solo marcas de tiempo por usuario. No copia cultivos, registros ni tareas.
-- Un recordatorio cuenta cuando existe la tarea del calendario.
-- aviso_enviado_en y aviso_push no intervienen: una notificación push entregada no es el hito.

create table if not exists public.hitos_primeros_pasos (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  espacio_en timestamptz,
  planta_en timestamptz,
  registro_en timestamptz,
  recordatorio_en timestamptz,
  oculto_en timestamptz,
  actualizado_en timestamptz not null default now()
);

alter table public.hitos_primeros_pasos enable row level security;

drop policy if exists usuario_lee_sus_hitos_primeros_pasos on public.hitos_primeros_pasos;
create policy usuario_lee_sus_hitos_primeros_pasos
on public.hitos_primeros_pasos
for select
to authenticated
using (auth.uid() = usuario_id);

revoke all on table public.hitos_primeros_pasos from public, anon, authenticated;
grant select on table public.hitos_primeros_pasos to authenticated;

create or replace function public.registrar_hitos_primeros_pasos()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
  fila public.hitos_primeros_pasos;
begin
  if usuario is null then
    raise exception 'No hay sesión.';
  end if;

  insert into public.hitos_primeros_pasos (usuario_id)
  values (usuario)
  on conflict (usuario_id) do nothing;

  update public.hitos_primeros_pasos as hito
  set
    espacio_en = coalesce(
      hito.espacio_en,
      case
        when exists (select 1 from public.espacios where usuario_id = usuario) then now()
        else null
      end
    ),
    planta_en = coalesce(
      hito.planta_en,
      case
        when exists (
          select 1
          from public.plantas as planta
          join public.unidades_cultivo as unidad on unidad.id = planta.unidad_cultivo_id
          join public.espacios as espacio on espacio.id = unidad.espacio_id
          where espacio.usuario_id = usuario
        ) then now()
        else null
      end
    ),
    registro_en = coalesce(
      hito.registro_en,
      case
        when exists (select 1 from public.registros where usuario_id = usuario) then now()
        else null
      end
    ),
    recordatorio_en = coalesce(
      hito.recordatorio_en,
      case
        when exists (select 1 from public.tareas_programadas where usuario_id = usuario) then now()
        else null
      end
    ),
    actualizado_en = now()
  where hito.usuario_id = usuario
  returning * into fila;

  return jsonb_build_object(
    'espacio', fila.espacio_en is not null,
    'planta', fila.planta_en is not null,
    'registro', fila.registro_en is not null,
    'recordatorio', fila.recordatorio_en is not null,
    'oculto', fila.oculto_en is not null
  );
end;
$$;

create or replace function public.ocultar_primeros_pasos()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
begin
  if usuario is null then
    raise exception 'No hay sesión.';
  end if;

  insert into public.hitos_primeros_pasos (usuario_id, oculto_en)
  values (usuario, now())
  on conflict (usuario_id) do update
  set oculto_en = coalesce(public.hitos_primeros_pasos.oculto_en, now()),
      actualizado_en = now();
end;
$$;

revoke all on function public.registrar_hitos_primeros_pasos() from public, anon;
revoke all on function public.ocultar_primeros_pasos() from public, anon;
grant execute on function public.registrar_hitos_primeros_pasos() to authenticated;
grant execute on function public.ocultar_primeros_pasos() to authenticated;
