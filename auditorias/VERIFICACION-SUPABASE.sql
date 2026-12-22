-- ENFLORA · Verificación de solo lectura del catálogo
-- Este archivo no crea, altera, borra ni escribe datos.
-- No llama funciones de aplicación. Solo consulta catálogos de PostgreSQL y Storage.
-- Ejecutar en el SQL Editor o con: supabase db query --linked --file auditorias/VERIFICACION-SUPABASE.sql
-- Cada bloque indica el script asociado y el resultado esperado.

-- =============================================================================
-- 0) Inventario de tablas públicas relevantes
-- =============================================================================
select
  'inventario' as script_asociado,
  c.relname as objeto_requerido,
  true as existe,
  c.relrowsecurity as rls_activo,
  c.relforcerowsecurity as rls_forzado
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'cierres_cultivo', 'cierre_cultivo_plantas',
    'compartir_cultivo', 'compartir_cultivo_fotos',
    'procedencia_plantas',
    'hitos_primeros_pasos',
    'partners_piezas', 'partners_espacios_gestionados',
    'partners_intersticial_cuenta', 'partners_intersticial_campana',
    'partners_campanas', 'partners_eventos', 'partners_frecuencia',
    'comercios_asociados',
    'calendario_aviso_intentos',
    'plus_suscripciones', 'plus_pagos_recurrentes', 'plus_notificaciones',
    'plus_cotizacion_auditoria', 'plus_cron_heartbeat',
    'progreso_guias'
  )
order by c.relname;

-- Tablas requeridas que faltan (esperado: 0 filas si todo el stack reciente está aplicado)
select
  'inventario' as script_asociado,
  requerida as objeto_requerido,
  false as existe,
  'tabla ausente' as estado
from unnest(array[
  'cierres_cultivo', 'cierre_cultivo_plantas',
  'compartir_cultivo', 'compartir_cultivo_fotos',
  'procedencia_plantas',
  'hitos_primeros_pasos',
  'partners_piezas', 'partners_espacios_gestionados',
  'partners_intersticial_cuenta', 'partners_intersticial_campana',
  'calendario_aviso_intentos',
  'plus_cron_heartbeat'
]) as requerida
where to_regclass('public.' || requerida) is null
order by requerida;

-- =============================================================================
-- 1) comparacion-cultivos.sql
-- =============================================================================
select
  'comparacion-cultivos.sql' as script_asociado,
  table_name || '.' || column_name as objeto_requerido,
  true as existe,
  data_type || case when is_nullable = 'YES' then ' null' else ' not null' end as firma_o_configuracion
from information_schema.columns
where table_schema = 'public'
  and table_name in ('cierres_cultivo', 'cierre_cultivo_plantas')
order by table_name, ordinal_position;

select
  'comparacion-cultivos.sql' as script_asociado,
  conname as objeto_requerido,
  true as existe,
  pg_get_constraintdef(oid) as firma_o_configuracion
from pg_constraint
where conrelid in ('public.cierres_cultivo'::regclass, 'public.cierre_cultivo_plantas'::regclass)
order by conname;

select
  'comparacion-cultivos.sql' as script_asociado,
  indexname as objeto_requerido,
  true as existe,
  indexdef as firma_o_configuracion
from pg_indexes
where schemaname = 'public'
  and tablename in ('cierres_cultivo', 'cierre_cultivo_plantas')
order by indexname;

select
  'comparacion-cultivos.sql' as script_asociado,
  pol.polname as objeto_requerido,
  true as existe,
  pg_get_expr(pol.polqual, pol.polrelid) as firma_o_configuracion
from pg_policy pol
where pol.polrelid in ('public.cierres_cultivo'::regclass, 'public.cierre_cultivo_plantas'::regclass)
order by pol.polname;

select
  'comparacion-cultivos.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  pg_get_function_result(p.oid) as retorno,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'fecha_fin_seguimiento_planta',
    'crear_cierre_cultivo_interno',
    'asegurar_cierre_unidad_interno',
    'asegurar_cierre_unidad',
    'asegurar_cierres_cultivo',
    'guardar_resultado_cierre'
  )
order by p.proname, firma;

-- =============================================================================
-- 2) compartir-cultivo.sql
-- =============================================================================
select
  'compartir-cultivo.sql' as script_asociado,
  table_name || '.' || column_name as objeto_requerido,
  true as existe,
  data_type as firma_o_configuracion
from information_schema.columns
where table_schema = 'public'
  and table_name in ('compartir_cultivo', 'compartir_cultivo_fotos')
order by table_name, ordinal_position;

select
  'compartir-cultivo.sql' as script_asociado,
  indexname as objeto_requerido,
  true as existe,
  indexdef as firma_o_configuracion
from pg_indexes
where schemaname = 'public'
  and tablename in ('compartir_cultivo', 'compartir_cultivo_fotos')
order by indexname;

select
  'compartir-cultivo.sql' as script_asociado,
  pol.polname as objeto_requerido,
  true as existe,
  pg_get_expr(pol.polqual, pol.polrelid) as firma_o_configuracion
from pg_policy pol
where pol.polrelid in ('public.compartir_cultivo'::regclass, 'public.compartir_cultivo_fotos'::regclass)
order by pol.polname;

select
  'compartir-cultivo.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  pg_get_function_result(p.oid) as retorno,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'unidad_pertenece_a_usuario',
    'foto_pertenece_a_usuario',
    'reemplazar_fotos_compartir',
    'crear_enlace_compartir_cultivo',
    'actualizar_contenido_compartir_cultivo',
    'revocar_enlace_compartir_cultivo',
    'regenerar_enlace_compartir_cultivo'
  )
order by p.proname, firma;

-- =============================================================================
-- 3) esquejes-adn.sql
-- =============================================================================
select
  'esquejes-adn.sql' as script_asociado,
  table_name || '.' || column_name as objeto_requerido,
  true as existe,
  data_type as firma_o_configuracion
from information_schema.columns
where table_schema = 'public'
  and table_name = 'procedencia_plantas'
order by ordinal_position;

select
  'esquejes-adn.sql' as script_asociado,
  t.tgname as objeto_requerido,
  true as existe,
  pg_get_triggerdef(t.oid) as firma_o_configuracion
from pg_trigger t
where t.tgrelid = 'public.procedencia_plantas'::regclass
  and not t.tgisinternal;

select
  'esquejes-adn.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  pg_get_function_result(p.oid) as retorno,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('snapshot_planta_linaje', 'procedencia_sin_ciclo', 'crear_esqueje')
order by p.proname, firma;

-- =============================================================================
-- 4) primeros-pasos.sql
-- =============================================================================
select
  'primeros-pasos.sql' as script_asociado,
  table_name || '.' || column_name as objeto_requerido,
  true as existe,
  data_type as firma_o_configuracion
from information_schema.columns
where table_schema = 'public'
  and table_name = 'hitos_primeros_pasos'
order by ordinal_position;

select
  'primeros-pasos.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  pg_get_function_result(p.oid) as retorno,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('registrar_hitos_primeros_pasos', 'ocultar_primeros_pasos')
order by p.proname;

-- =============================================================================
-- 5) Publicidad: piezas, storage, selector, final
-- =============================================================================
select
  'publicidad-piezas.sql' as script_asociado,
  table_name || '.' || column_name as objeto_requerido,
  true as existe,
  data_type as firma_o_configuracion
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'partners_campanas' and column_name in ('piezas_preparadas', 'piezas_version', 'ubicacion', 'formato', 'pieza_url'))
    or table_name = 'partners_piezas'
  )
order by table_name, ordinal_position;

select
  'publicidad-piezas.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'partners_admin_ficha_piezas',
    'listar_piezas_partners_admin',
    'guardar_piezas_partners_admin'
  )
order by p.proname, firma;

select
  'publicidad-storage.sql' as script_asociado,
  b.id as objeto_requerido,
  true as existe,
  json_build_object(
    'public', b.public,
    'file_size_limit', b.file_size_limit,
    'allowed_mime_types', b.allowed_mime_types
  ) as firma_o_configuracion
from storage.buckets b
where b.id in ('enflora-publicidad', 'enflora-fotos', 'avatars', 'geneticas-imagenes', 'enflora-avatars', 'enflora-genetica');

select
  'publicidad-storage.sql' as script_asociado,
  t.tgname as objeto_requerido,
  true as existe,
  pg_get_triggerdef(t.oid) as firma_o_configuracion
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'partners_piezas'
  and not t.tgisinternal;

select
  'publicidad-storage.sql / comercios' as script_asociado,
  pol.polname as objeto_requerido,
  true as existe,
  pol.polcmd as comando,
  pg_get_expr(pol.polqual, pol.polrelid) as using_expr
from pg_policy pol
join pg_class c on c.oid = pol.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'storage'
  and c.relname = 'objects'
order by pol.polname;

select
  'publicidad-selector.sql' as script_asociado,
  'partners_espacios_gestionados' as objeto_requerido,
  to_regclass('public.partners_espacios_gestionados') is not null as existe,
  (
    select string_agg(a.attname, ', ' order by a.attnum)
    from pg_attribute a
    where a.attrelid = to_regclass('public.partners_espacios_gestionados')
      and a.attnum > 0
      and not a.attisdropped
  ) as firma_o_configuracion;

select
  'publicidad-selector.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'listar_candidatos_publicidad',
    'referencia_pieza_publica',
    'estado_campana_partners_admin',
    'partners_espacios_recordar'
  )
order by p.proname, firma;

select
  'publicidad-final.sql' as script_asociado,
  table_name || '.' || column_name as objeto_requerido,
  true as existe,
  data_type as firma_o_configuracion
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'partners_eventos' and column_name in ('pieza_id', 'ubicacion', 'campana_id', 'tipo', 'token'))
    or table_name in ('partners_intersticial_cuenta', 'partners_intersticial_campana')
  )
order by table_name, ordinal_position;

select
  'publicidad-final.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  pg_get_function_result(p.oid) as retorno,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'registrar_evento_publicidad',
    'leer_marcas_intersticial',
    'reclamar_intersticial',
    'resumen_partners_admin',
    'metricas_campana_partners_admin',
    'metricas_comercio_partners_admin'
  )
order by p.proname, firma;

-- Firmas duplicadas u obsoletas de publicidad / partners (si aparece más de una fila por nombre, hay drift)
select
  'drift-firmas' as script_asociado,
  p.proname as objeto_requerido,
  count(*) as firmas_encontradas,
  string_agg(pg_get_function_identity_arguments(p.oid), ' | ' order by pg_get_function_identity_arguments(p.oid)) as firmas
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'registrar_evento_publicidad',
    'estado_campana_partners_admin',
    'alta_campana_partners_admin',
    'editar_campana_partners_admin',
    'alta_comercio_partners_admin',
    'estado_comercio_partners_admin',
    'resumen_partners_admin',
    'metricas_campana_partners_admin',
    'metricas_comercio_partners_admin',
    'crear_registro',
    'editar_registro',
    'reclamar_avisos_calendario'
  )
group by p.proname
order by p.proname;

-- =============================================================================
-- 6) comercios-imagenes.sql y comercios-alta-activa.sql
-- =============================================================================
select
  'comercios-imagenes.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('comercios_marca_almacen', 'comercios_afirmar_imagen', 'comercios_revisar_imagenes')
order by p.proname, firma;

select
  'comercios-imagenes.sql' as script_asociado,
  t.tgname as objeto_requerido,
  true as existe,
  pg_get_triggerdef(t.oid) as firma_o_configuracion
from pg_trigger t
where t.tgrelid = 'public.comercios_asociados'::regclass
  and not t.tgisinternal;

select
  'comercios-alta-activa.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  left(pg_get_functiondef(p.oid), 400) as inicio_definicion
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('alta_comercio_partners_admin', 'estado_comercio_partners_admin')
order by p.proname;

-- =============================================================================
-- 7) Permisos de ejecución de RPC de las funcionalidades auditadas
-- =============================================================================
select
  'permisos-rpc' as script_asociado,
  r.routine_name as objeto_requerido,
  r.grantee as rol,
  r.privilege_type as privilegio,
  p.specific_name as firma_interna
from information_schema.routine_privileges r
join information_schema.routines p
  on p.specific_schema = r.specific_schema
 and p.specific_name = r.specific_name
where r.routine_schema = 'public'
  and r.routine_name in (
    'asegurar_cierre_unidad', 'asegurar_cierres_cultivo', 'guardar_resultado_cierre',
    'crear_cierre_cultivo_interno', 'asegurar_cierre_unidad_interno',
    'crear_enlace_compartir_cultivo', 'actualizar_contenido_compartir_cultivo',
    'revocar_enlace_compartir_cultivo', 'regenerar_enlace_compartir_cultivo',
    'crear_esqueje',
    'registrar_hitos_primeros_pasos', 'ocultar_primeros_pasos',
    'listar_candidatos_publicidad', 'referencia_pieza_publica',
    'registrar_evento_publicidad', 'leer_marcas_intersticial', 'reclamar_intersticial',
    'listar_piezas_partners_admin', 'guardar_piezas_partners_admin',
    'estado_campana_partners_admin', 'alta_comercio_partners_admin',
    'estado_comercio_partners_admin',
    'reclamar_avisos_calendario', 'cerrar_intento_aviso_calendario'
  )
order by r.routine_name, r.grantee, r.privilege_type;

-- =============================================================================
-- 8) RLS y grants de tablas de las funcionalidades auditadas
-- =============================================================================
select
  'rls-tablas' as script_asociado,
  c.relname as objeto_requerido,
  c.relrowsecurity as rls_activo,
  (
    select string_agg(pol.polname, ', ' order by pol.polname)
    from pg_policy pol
    where pol.polrelid = c.oid
  ) as politicas
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'cierres_cultivo', 'cierre_cultivo_plantas',
    'compartir_cultivo', 'compartir_cultivo_fotos',
    'procedencia_plantas', 'hitos_primeros_pasos',
    'partners_piezas', 'partners_espacios_gestionados',
    'partners_intersticial_cuenta', 'partners_intersticial_campana',
    'partners_eventos', 'partners_campanas', 'comercios_asociados',
    'plus_cotizacion_auditoria', 'plus_cron_heartbeat',
    'calendario_aviso_intentos'
  )
order by c.relname;

select
  'grants-tablas' as script_asociado,
  table_name as objeto_requerido,
  grantee as rol,
  string_agg(privilege_type, ', ' order by privilege_type) as privilegios
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'cierres_cultivo', 'cierre_cultivo_plantas',
    'compartir_cultivo', 'compartir_cultivo_fotos',
    'procedencia_plantas', 'hitos_primeros_pasos',
    'partners_piezas', 'partners_espacios_gestionados',
    'partners_intersticial_cuenta', 'partners_intersticial_campana',
    'partners_eventos', 'comercios_asociados'
  )
  and grantee in ('anon', 'authenticated', 'service_role', 'public')
group by table_name, grantee
order by table_name, grantee;

-- =============================================================================
-- 9) Plus: columnas de auditoría de renovación y heartbeat
-- =============================================================================
select
  'pendiente/plus-auditoria-renovacion.sql' as script_asociado,
  requerida as objeto_requerido,
  exists (
    select 1
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = 'plus_cotizacion_auditoria'
      and c.column_name = requerida
  ) as existe
from unnest(array[
  'id', 'clave_incidencia', 'suscripcion_id', 'ambiente', 'operacion', 'renovacion_ref',
  'importe_ars_anterior', 'importe_ars_nuevo', 'importe_remoto_ars', 'cotizacion_valor',
  'cotizacion_fuente', 'cotizacion_publicada_en', 'preapproval_put_ok', 'detalle', 'codigo_error',
  'intentos', 'evaluaciones', 'primer_intento_en', 'ultimo_intento_en', 'proximo_intento_en',
  'estado_final', 'alerta_nivel', 'alertada_en', 'resuelta_en', 'actualizada_en'
]) as requerida
order by requerida;

select
  'pendiente/plus-auditoria-renovacion.sql' as script_asociado,
  'plus_cron_heartbeat' as objeto_requerido,
  to_regclass('public.plus_cron_heartbeat') is not null as existe,
  (
    select string_agg(column_name, ', ' order by ordinal_position)
    from information_schema.columns
    where table_schema = 'public' and table_name = 'plus_cron_heartbeat'
  ) as firma_o_configuracion;

select
  'pendiente/plus-auditoria-renovacion.sql' as script_asociado,
  indexname as objeto_requerido,
  true as existe,
  indexdef as firma_o_configuracion
from pg_indexes
where schemaname = 'public'
  and tablename = 'plus_cotizacion_auditoria'
order by indexname;

-- =============================================================================
-- 10) Recordatorios de calendario
-- =============================================================================
select
  'calendario-recordatorios-intentos.sql' as script_asociado,
  'calendario_aviso_intentos' as objeto_requerido,
  to_regclass('public.calendario_aviso_intentos') is not null as existe;

select
  'calendario-recordatorios-intentos.sql' as script_asociado,
  p.proname as objeto_requerido,
  true as existe,
  pg_get_function_identity_arguments(p.oid) as firma,
  p.prosecdef as security_definer
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'reclamar_avisos_calendario',
    'cerrar_intento_aviso_calendario',
    'registrar_ejecucion_recordatorios_calendario',
    'resumen_recordatorios_calendario_admin',
    'listar_intentos_recordatorios_calendario_admin'
  )
order by p.proname, firma;

-- =============================================================================
-- 11) Funciones SECURITY DEFINER de public sin search_path fijo (riesgo)
-- =============================================================================
select
  'seguridad-definer' as script_asociado,
  p.proname as objeto_requerido,
  pg_get_function_identity_arguments(p.oid) as firma,
  p.prosecdef as security_definer,
  coalesce(array_to_string(p.proconfig, ', '), '(sin search_path fijo)') as configuracion
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosecdef
  and (
    p.proconfig is null
    or not exists (
      select 1 from unnest(p.proconfig) cfg where cfg like 'search_path=%'
    )
  )
order by p.proname;

-- =============================================================================
-- 12) Comprobación compacta de existencia (una fila por objeto clave)
-- =============================================================================
select * from (
  values
    ('comparacion-cultivos.sql', 'tabla cierres_cultivo', to_regclass('public.cierres_cultivo') is not null),
    ('comparacion-cultivos.sql', 'rpc asegurar_cierres_cultivo()', to_regprocedure('public.asegurar_cierres_cultivo()') is not null),
    ('comparacion-cultivos.sql', 'rpc asegurar_cierre_unidad(uuid)', to_regprocedure('public.asegurar_cierre_unidad(uuid)') is not null),
    ('comparacion-cultivos.sql', 'rpc guardar_resultado_cierre(uuid,date,numeric,text)', to_regprocedure('public.guardar_resultado_cierre(uuid,date,numeric,text)') is not null),
    ('compartir-cultivo.sql', 'tabla compartir_cultivo', to_regclass('public.compartir_cultivo') is not null),
    ('compartir-cultivo.sql', 'rpc crear_enlace_compartir_cultivo', to_regprocedure('public.crear_enlace_compartir_cultivo(uuid,uuid,date,text,text,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,jsonb,integer,uuid[])') is not null),
    ('esquejes-adn.sql', 'tabla procedencia_plantas', to_regclass('public.procedencia_plantas') is not null),
    ('esquejes-adn.sql', 'rpc crear_esqueje', to_regprocedure('public.crear_esqueje(uuid,text,date,text,boolean,text,integer,uuid,uuid,text,text,text,text,text)') is not null),
    ('primeros-pasos.sql', 'tabla hitos_primeros_pasos', to_regclass('public.hitos_primeros_pasos') is not null),
    ('primeros-pasos.sql', 'rpc registrar_hitos_primeros_pasos()', to_regprocedure('public.registrar_hitos_primeros_pasos()') is not null),
    ('primeros-pasos.sql', 'rpc ocultar_primeros_pasos()', to_regprocedure('public.ocultar_primeros_pasos()') is not null),
    ('publicidad-piezas.sql', 'tabla partners_piezas', to_regclass('public.partners_piezas') is not null),
    ('publicidad-piezas.sql', 'rpc guardar_piezas_partners_admin(uuid,uuid,integer,text)', to_regprocedure('public.guardar_piezas_partners_admin(uuid,uuid,integer,text)') is not null),
    ('publicidad-storage.sql', 'bucket enflora-publicidad', exists (select 1 from storage.buckets where id = 'enflora-publicidad')),
    ('publicidad-selector.sql', 'tabla partners_espacios_gestionados', to_regclass('public.partners_espacios_gestionados') is not null),
    ('publicidad-selector.sql', 'rpc listar_candidatos_publicidad()', to_regprocedure('public.listar_candidatos_publicidad()') is not null),
    ('publicidad-selector.sql', 'rpc referencia_pieza_publica(uuid)', to_regprocedure('public.referencia_pieza_publica(uuid)') is not null),
    ('publicidad-final.sql', 'columna partners_eventos.pieza_id', exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'partners_eventos' and column_name = 'pieza_id'
    )),
    ('publicidad-final.sql', 'rpc registrar_evento_publicidad 5 args', to_regprocedure('public.registrar_evento_publicidad(uuid,text,text,text,uuid)') is not null),
    ('publicidad-final.sql', 'rpc registrar_evento_publicidad 4 args (obsoleta)', to_regprocedure('public.registrar_evento_publicidad(uuid,text,text,text)') is not null),
    ('publicidad-final.sql', 'rpc reclamar_intersticial(uuid,uuid)', to_regprocedure('public.reclamar_intersticial(uuid,uuid)') is not null),
    ('publicidad-final.sql', 'rpc leer_marcas_intersticial()', to_regprocedure('public.leer_marcas_intersticial()') is not null),
    ('comercios-imagenes.sql', 'fn comercios_afirmar_imagen', exists (
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'comercios_afirmar_imagen'
    )),
    ('comercios-alta-activa.sql', 'rpc alta_comercio_partners_admin', to_regprocedure('public.alta_comercio_partners_admin(uuid,text,text,text,text,text,text,text,text,text)') is not null),
    ('calendario-recordatorios-intentos.sql', 'tabla calendario_aviso_intentos', to_regclass('public.calendario_aviso_intentos') is not null),
    ('pendiente/plus-auditoria-renovacion.sql', 'tabla plus_cron_heartbeat', to_regclass('public.plus_cron_heartbeat') is not null),
    ('pendiente/plus-auditoria-renovacion.sql', 'columna plus_cotizacion_auditoria.clave_incidencia', exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'plus_cotizacion_auditoria' and column_name = 'clave_incidencia'
    )),
    ('guias-enflora.sql', 'tabla progreso_guias', to_regclass('public.progreso_guias') is not null)
) as t(script_asociado, objeto_requerido, existe)
order by existe, script_asociado, objeto_requerido;

-- =============================================================================
-- 13) Privilegios efectivos de lectura (el GRANT SELECT hace falta además de RLS)
-- =============================================================================
select
  'privilegios-select' as script_asociado,
  t.tabla as objeto_requerido,
  r.rol as rol,
  has_table_privilege(r.rol, 'public.' || t.tabla, 'SELECT') as puede_select
from (values ('anon'), ('authenticated'), ('service_role')) as r(rol)
cross join (values
  ('comercios_asociados'),
  ('partners_campanas'),
  ('partners_piezas'),
  ('partners_eventos'),
  ('partners_frecuencia'),
  ('cierres_cultivo'),
  ('compartir_cultivo'),
  ('procedencia_plantas'),
  ('hitos_primeros_pasos')
) as t(tabla)
order by t.tabla, r.rol;

-- =============================================================================
-- 14) comercios-alta-activa.sql: el alta admin debe nacer aprobada y activa
-- Esperado si el script está aplicado: inserta true, true, 'aprobado'
-- Esperado si NO está aplicado: inserta false, false, 'pendiente'
-- =============================================================================
select
  'comercios-alta-activa.sql' as script_asociado,
  'alta_comercio_partners_admin cuerpo' as objeto_requerido,
  (pg_get_functiondef(p.oid) like '%true, true, ''aprobado''%') as alta_nace_aprobada_activa,
  (pg_get_functiondef(p.oid) like '%false, false, ''pendiente''%') as alta_nace_pendiente
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'alta_comercio_partners_admin';

select
  'comercios-alta-activa.sql' as script_asociado,
  'estado_comercio_partners_admin cuerpo' as objeto_requerido,
  (pg_get_functiondef(p.oid) like '%set estado_revision = ''aprobado'', aprobado = true, activo = true%') as activar_tambien_aprueba
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'estado_comercio_partners_admin';
