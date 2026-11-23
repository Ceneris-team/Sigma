import { sql } from 'drizzle-orm';
import { fichasMonitoreo, cadenasCustodia } from '../../db/schema/monitoreo';
import { agentesMonitoreo } from '../../db/schema/proyectos';
/** El nombre de catálogo puede evolucionar; la ficha usa el nombre capturado. */
export const nombreAgenteDeFicha = sql<string>`coalesce(${fichasMonitoreo.agenteDefinicion}->>'nombre',${agentesMonitoreo.nombre})`;
export const nombreAgenteDeCadena = sql<string>`coalesce((SELECT f.agente_definicion->>'nombre' FROM fichas_monitoreo f WHERE f.cadena_custodia_id=${cadenasCustodia.id} OR EXISTS (SELECT 1 FROM cadena_custodia_items i WHERE i.cadena_custodia_id=${cadenasCustodia.id} AND i.ficha_id=f.id) ORDER BY f.created_at,f.id LIMIT 1),${agentesMonitoreo.nombre})`;
/** HT-43: la ficha nació con formulario diseñado (se edita en /campo/ficha). */
export const fichaConFormularioDisenado = sql<boolean>`coalesce((${fichasMonitoreo.agenteDefinicion}->>'motor')='formularios-editor-v1',false)`;
