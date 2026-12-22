-- ENFLORA — licencia por cultivo a USD 20.
-- Migración incremental. Pegá este archivo completo en el SQL Editor y ejecutalo una vez.
-- Conserva pagos históricos a USD 30. Los cobros nuevos quedan en USD 20.
-- Si un pago abierto todavía no tiene orden de Mercado Pago, se actualiza a USD 20.
-- Un checkout ya creado a USD 30 no se reescribe: esa orden sigue con el importe original.

begin;

do $licencia_precio_20_previo$
begin
  if to_regclass('public.pagos') is null then
    raise exception 'licencia_precio_20: falta la tabla pagos. No se modifica la base.';
  end if;
  if to_regprocedure('public.reservar_pago_cultivo(uuid, uuid, uuid, text, text, numeric, numeric, text, timestamptz)') is null then
    raise exception 'licencia_precio_20: falta reservar_pago_cultivo. No se modifica la base.';
  end if;
end
$licencia_precio_20_previo$;

alter table public.pagos drop constraint if exists pagos_precio_usd;
alter table public.pagos
  add constraint pagos_precio_usd check (precio_usd in (20.00, 30.00));

create or replace function public.reservar_pago_cultivo(
  p_usuario uuid,
  p_ciclo uuid,
  p_unidad uuid,
  p_nombre text,
  p_ambiente text,
  p_importe numeric,
  p_cotizacion numeric,
  p_fuente text,
  p_publicada timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dueno uuid;
  v_ancla uuid;
  v_ciclo public.ciclos_cultivo%rowtype;
  v_pago public.pagos%rowtype;
  v_id uuid;
  v_nombre text;
begin
  if p_ambiente not in ('prueba', 'produccion') or p_importe <= 0 or p_cotizacion <= 0 then
    return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos');
  end if;

  if p_ciclo is not null then
    select * into v_ciclo
    from public.ciclos_cultivo
    where id = p_ciclo
    for update;
    if not found or v_ciclo.usuario_id <> p_usuario then
      return jsonb_build_object('ok', false, 'codigo', 'cultivo_ajeno');
    end if;
    if v_ciclo.estado <> 'activo' then
      return jsonb_build_object('ok', false, 'codigo', 'ciclo_finalizado');
    end if;
    if exists (
      select 1 from public.licencias_cultivo
      where ciclo_cultivo_id = v_ciclo.id and estado = 'activa'
    ) then
      return jsonb_build_object('ok', false, 'codigo', 'licencia_activa');
    end if;
    v_ancla := v_ciclo.unidad_ancla_id;
  else
    v_nombre := btrim(coalesce(p_nombre, ''));
    if p_unidad is null or char_length(v_nombre) < 1 or char_length(v_nombre) > 80 then
      return jsonb_build_object('ok', false, 'codigo', 'nombre');
    end if;
    v_ancla := p_unidad;
  end if;

  select e.usuario_id into v_dueno
  from public.unidades_cultivo u
  join public.espacios e on e.id = u.espacio_id
  where u.id = v_ancla
  for update of u;

  if v_dueno is null or v_dueno <> p_usuario then
    return jsonb_build_object('ok', false, 'codigo', 'cultivo_ajeno');
  end if;

  if p_ciclo is null then
    insert into public.ciclos_cultivo (usuario_id, unidad_ancla_id, nombre)
    values (p_usuario, p_unidad, v_nombre)
    returning * into v_ciclo;
  end if;

  select * into v_pago
  from public.pagos
  where ciclo_cultivo_id = v_ciclo.id
    and usuario_id = p_usuario
    and ambiente = p_ambiente
    and estado in ('creada', 'pendiente')
  for update;

  if found then
    if v_pago.order_id is null then
      update public.pagos
      set precio_usd = 20.00,
          importe_ars = p_importe,
          cotizacion_valor = p_cotizacion,
          cotizacion_fuente = p_fuente,
          cotizacion_publicada_en = p_publicada,
          actualizado_en = now()
      where id = v_pago.id
      returning * into v_pago;
    end if;
  else
    v_id := gen_random_uuid();
    begin
      insert into public.pagos (
        id, usuario_id, ciclo_cultivo_id, ambiente, precio_usd, importe_ars,
        cotizacion_valor, cotizacion_fuente, cotizacion_publicada_en, cotizacion_tipo,
        external_reference
      ) values (
        v_id, p_usuario, v_ciclo.id, p_ambiente, 20.00, p_importe,
        p_cotizacion, p_fuente, p_publicada, 'billete_vendedor', v_id::text
      )
      returning * into v_pago;
    exception
      when unique_violation then
        select * into v_pago
        from public.pagos
        where ciclo_cultivo_id = v_ciclo.id
          and usuario_id = p_usuario
          and ambiente = p_ambiente
          and estado in ('creada', 'pendiente')
        for update;
        if not found then
          return jsonb_build_object('ok', false, 'codigo', 'pago_en_curso');
        end if;
        if v_pago.order_id is null then
          update public.pagos
          set precio_usd = 20.00,
              importe_ars = p_importe,
              cotizacion_valor = p_cotizacion,
              cotizacion_fuente = p_fuente,
              cotizacion_publicada_en = p_publicada,
              actualizado_en = now()
          where id = v_pago.id
          returning * into v_pago;
        end if;
    end;
  end if;

  return jsonb_build_object(
    'ok', true,
    'reutilizado', v_pago.order_id is not null,
    'ciclo', jsonb_build_object('id', v_ciclo.id, 'nombre', v_ciclo.nombre, 'estado', v_ciclo.estado),
    'pago', jsonb_build_object(
      'id', v_pago.id,
      'estado', v_pago.estado,
      'order_id', v_pago.order_id,
      'checkout_url', v_pago.checkout_url,
      'importe_ars', v_pago.importe_ars,
      'vendedor_mp', v_pago.vendedor_mp,
      'ambiente', v_pago.ambiente,
      'ciclo_cultivo_id', v_pago.ciclo_cultivo_id
    )
  );
end;
$$;

revoke all on function public.reservar_pago_cultivo(uuid, uuid, uuid, text, text, numeric, numeric, text, timestamptz) from public, anon, authenticated;
grant execute on function public.reservar_pago_cultivo(uuid, uuid, uuid, text, text, numeric, numeric, text, timestamptz) to service_role;

commit;
