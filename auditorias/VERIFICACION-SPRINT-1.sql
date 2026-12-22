-- ENFLORA · Verificación de solo lectura del sprint 1
-- Este archivo no crea, altera, borra ni escribe datos.
-- Ejecutar en el SQL Editor o con: supabase db query --linked --file auditorias/VERIFICACION-SPRINT-1.sql
-- Correrlo antes y después de las migraciones manuales.

-- =============================================================================
-- A) Columnas actuales de comercios_asociados
-- =============================================================================
select
  'columnas' as bloque,
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'comercios_asociados'
order by ordinal_position;

-- =============================================================================
-- B) Política RLS pública
-- Esperado: una política de SELECT para anon y authenticated,
-- con aprobado, activo y vigencia.
-- =============================================================================
select
  'rls' as bloque,
  pol.polname,
  pol.polcmd,
  pol.polroles::regrole[] as roles,
  pg_get_expr(pol.polqual, pol.polrelid) as using_expr
from pg_policy pol
where pol.polrelid = 'public.comercios_asociados'::regclass
order by pol.polname;

-- =============================================================================
-- C) Privilegios SELECT por columna
-- Antes: ninguna fila SELECT para anon/authenticated.
-- Después de comercios-lectura-publica.sql: SELECT en las columnas públicas.
-- fecha_creacion no debe aparecer.
-- has_table_privilege(..., 'SELECT') puede seguir en false: el GRANT es por columna.
-- =============================================================================
select
  'privilegios-columna' as bloque,
  grantee,
  column_name,
  privilege_type
from information_schema.column_privileges
where table_schema = 'public'
  and table_name = 'comercios_asociados'
  and grantee in ('anon', 'authenticated', 'service_role', 'public')
  and privilege_type = 'SELECT'
order by grantee, column_name;

select
  'privilegios-tabla' as bloque,
  r.rolname as rol,
  has_table_privilege(r.rolname, 'public.comercios_asociados', 'SELECT') as select_tabla,
  has_column_privilege(r.rolname, 'public.comercios_asociados', 'logo_url', 'SELECT') as select_logo,
  has_column_privilege(r.rolname, 'public.comercios_asociados', 'banner_url', 'SELECT') as select_banner,
  has_column_privilege(r.rolname, 'public.comercios_asociados', 'fecha_creacion', 'SELECT') as select_fecha_creacion
from pg_roles r
where r.rolname in ('anon', 'authenticated', 'service_role')
order by r.rolname;

-- =============================================================================
-- D) Alta y activación de comercios
-- Antes: alta_nace_pendiente = true, alta_nace_aprobada_activa = false
-- Después de comercios-alta-admin.sql: alta_nace_aprobada_activa = true
-- activar_exige_aprobado debe seguir en true. Esta migración no cambia esa función.
-- =============================================================================
select
  'alta' as bloque,
  p.proname,
  (pg_get_functiondef(p.oid) like '%true, true, ''aprobado''%') as alta_nace_aprobada_activa,
  (pg_get_functiondef(p.oid) like '%false, false, ''pendiente''%') as alta_nace_pendiente
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'alta_comercio_partners_admin';

select
  'activar' as bloque,
  p.proname,
  (pg_get_functiondef(p.oid) like '%no_aprobado%') as activar_exige_aprobado,
  (pg_get_functiondef(p.oid) like '%set estado_revision = ''aprobado'', aprobado = true, activo = true%') as activar_tambien_aprueba
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'estado_comercio_partners_admin';

-- =============================================================================
-- E) Conteos agregados, sin datos personales
-- La migración de alta no debe cambiar estos números.
-- =============================================================================
select
  'conteos' as bloque,
  count(*)::bigint as comercios,
  count(*) filter (where estado_revision = 'pendiente')::bigint as pendientes,
  count(*) filter (where estado_revision = 'aprobado')::bigint as aprobados,
  count(*) filter (where estado_revision = 'rechazado')::bigint as rechazados,
  count(*) filter (where activo = true)::bigint as activos
from public.comercios_asociados;

select
  'solicitudes' as bloque,
  count(*)::bigint as solicitudes,
  count(*) filter (where estado in ('recibida', 'en_revision'))::bigint as abiertas
from public.partners_solicitudes;

-- =============================================================================
-- F) Bucket de publicidad
-- Esperado: public = false
-- =============================================================================
select
  'bucket' as bloque,
  id,
  public,
  file_size_limit
from storage.buckets
where id = 'enflora-publicidad';
