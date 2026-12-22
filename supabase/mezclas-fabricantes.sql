-- ENFLORA · Marcas de productos.
--
-- ARCHIVO INCREMENTAL. NO se ejecuta automáticamente.
-- Aplicarlo a mano en el SQL Editor de Supabase, DESPUÉS de supabase/mezclas.sql.
-- Es idempotente. No borra tablas ni filas.
--
-- Qué agrega:
--   Renombrar o quitar una marca en todos los productos propios que la usan.
--   Los riegos ya cargados conservan el snapshot.

create or replace function public.renombrar_fabricante_producto(
  p_actual text,
  p_nuevo text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
  v_actual text := nullif(btrim(coalesce(p_actual, '')), '');
  v_nuevo text := nullif(btrim(coalesce(p_nuevo, '')), '');
  v_cantidad integer := 0;
begin
  if usuario is null then
    raise exception 'No hay sesión.';
  end if;

  if v_actual is null then
    raise exception 'No se encontró la marca.';
  end if;

  if v_nuevo is null then
    raise exception 'El nombre de la marca es obligatorio.';
  end if;

  if char_length(v_nuevo) > 80 then
    raise exception 'El fabricante del producto es demasiado largo.';
  end if;

  update public.productos_cultivo
  set fabricante = v_nuevo
  where usuario_id = usuario
    and fabricante is not null
    and lower(btrim(fabricante)) = lower(v_actual);

  get diagnostics v_cantidad = row_count;
  if v_cantidad < 1 then
    raise exception 'No se encontró la marca.';
  end if;

  return v_cantidad;
end;
$$;

create or replace function public.quitar_fabricante_producto(p_fabricante text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  usuario uuid := auth.uid();
  v_fabricante text := nullif(btrim(coalesce(p_fabricante, '')), '');
  v_cantidad integer := 0;
begin
  if usuario is null then
    raise exception 'No hay sesión.';
  end if;

  if v_fabricante is null then
    raise exception 'No se encontró la marca.';
  end if;

  update public.productos_cultivo
  set fabricante = null
  where usuario_id = usuario
    and fabricante is not null
    and lower(btrim(fabricante)) = lower(v_fabricante);

  get diagnostics v_cantidad = row_count;
  if v_cantidad < 1 then
    raise exception 'No se encontró la marca.';
  end if;

  return v_cantidad;
end;
$$;

revoke all on function public.renombrar_fabricante_producto(text, text) from public, anon;
revoke all on function public.quitar_fabricante_producto(text) from public, anon;
grant execute on function public.renombrar_fabricante_producto(text, text) to authenticated;
grant execute on function public.quitar_fabricante_producto(text) to authenticated;
