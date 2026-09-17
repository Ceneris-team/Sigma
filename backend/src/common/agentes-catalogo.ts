/**
 * Catálogo de agentes de higiene de San Martín.
 *
 * `agentes_monitoreo` es una tabla única para toda la plataforma y `nombre` es
 * UNIQUE, así que los agentes que San Martín comparte con Cerro Verde
 * (Dosimetría, Sonometría, Iluminación, Humos Metálicos, ...) son LA MISMA
 * fila — las pantallas de CV la buscan por nombre exacto contra
 * `GET /monitoreo/agentes`. Por eso la separación se marca por catálogo y no
 * por cliente: `catalogo_san_martin` (migración 0071) señala las filas que ve
 * San Martín, y lo que Cerro Verde agregue después entra en FALSE.
 *
 * Usar esta condición en TODA consulta que liste o cuente el catálogo para una
 * pantalla de San Martín (/campo, /informes, /metas-monitoreo, contador de
 * agentes del selector de espacios). La excepción deliberada es
 * `MonitoreoService.listarAgentes` (`GET /monitoreo/agentes`), que alimenta a
 * los dos frentes y por eso se queda sin filtrar.
 *
 * Ojo: esto es solo el CATÁLOGO. Las fichas nunca se mezclaron — cada una
 * cuelga de un `proyecto_id` y los conteos de Informes ya filtran por proyecto.
 */
import { and, eq, type SQL } from 'drizzle-orm';

import { agentesMonitoreo } from '../db/schema';
import { filtroPrograma } from './programa-contexto';

/**
 * Agente activo y perteneciente al catálogo de San Martín, dentro del programa
 * de la petición: un demo ve solo su copia del catálogo (0073).
 */
export function agenteDeSanMartin(): SQL {
  return and(
    eq(agentesMonitoreo.activo, true),
    eq(agentesMonitoreo.catalogoSanMartin, true),
    filtroPrograma(agentesMonitoreo.programaId),
  ) as SQL;
}
