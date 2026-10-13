/**
 * Catálogo de agentes de higiene del programa de la petición.
 *
 * Desde la Fase 1 cada fila de `agentes_monitoreo` pertenece a UN programa
 * (`programa_id`, 0087/0088), así que "el catálogo de un espacio" es
 * simplemente sus filas activas. Antes se marcaba con `catalogo_san_martin`
 * (0071) qué filas compartidas veía un cliente concreto; esa columna quedó
 * deprecada en la Fase 1 y el código ya no la lee: coincidía exactamente con
 * las filas del programa que la usaba.
 *
 * Usar esta condición en toda consulta que liste o cuente el catálogo para una
 * pantalla de un espacio (/campo, /informes, /metas-monitoreo, contador de
 * agentes del selector).
 *
 * Ojo: esto es solo el CATÁLOGO. Las fichas nunca se mezclaron — cada una
 * cuelga de un `proyecto_id` y los conteos de Informes ya filtran por proyecto.
 */
import { and, eq, type SQL } from 'drizzle-orm';

import { agentesMonitoreo } from '../db/schema';
import { filtroPrograma, programaActual } from './programa-contexto';

/**
 * Agente activo del programa de la petición. Sin contexto cae a la regla de
 * `filtroPrograma` (falla cerrado con la tenancy estricta).
 */
export function agenteDelPrograma(): SQL {
  const ctx = programaActual();
  return and(
    eq(agentesMonitoreo.activo, true),
    ctx ? eq(agentesMonitoreo.programaId, ctx.id) : filtroPrograma(agentesMonitoreo.programaId),
  ) as SQL;
}
