-- Alinea plantas.fecha_inicio con la primera etapa cuando la etapa empezó antes.
-- Evita días negativos en historial para cultivos ya cargados.

update public.plantas as plantas
set fecha_inicio = etapas.inicio
from (
  select planta_id, min(fecha_inicio) as inicio
  from public.historial_etapas
  group by planta_id
) as etapas
where plantas.id = etapas.planta_id
  and (plantas.fecha_inicio is null or plantas.fecha_inicio > etapas.inicio);
