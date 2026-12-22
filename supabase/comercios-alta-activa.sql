-- ENFLORA — archivo retirado. No ejecutar.
--
-- Este script aprobaba y activaba en masa todos los comercios con
-- estado_revision = 'pendiente'. Esa reescritura indiscriminada no forma
-- parte del sprint de estabilización.
--
-- El alta administrativa vigente está en:
--   supabase/comercios-alta-admin.sql
-- La lectura pública limitada está en:
--   supabase/comercios-lectura-publica.sql
--
-- Si este archivo se envía al SQL Editor, la transacción aborta y no cambia
-- funciones ni filas.

begin;

do $comercios_alta_activa_retirado$
begin
  raise exception 'comercios-alta-activa.sql no debe ejecutarse. Aplicá supabase/comercios-alta-admin.sql. No se modifica la base.';
end
$comercios_alta_activa_retirado$;

commit;
