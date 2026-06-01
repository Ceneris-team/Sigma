import type { AgenteMonitoreo } from './types';
import { AGENTES_ALCANCE_ORDEN } from './constants';

function prioridadNombre(nombre: string): number {
  const lower = nombre.toLowerCase();
  const idx = AGENTES_ALCANCE_ORDEN.findIndex(
    (o) => lower === o.toLowerCase() || lower.startsWith(`${o.toLowerCase()}`),
  );
  return idx === -1 ? 100 + lower.localeCompare('') : idx;
}

/** Lista agentes con Ruido e Iluminación primero, luego el resto alfabético. */
export function ordenarAgentesAlcance(agentes: AgenteMonitoreo[]): AgenteMonitoreo[] {
  return [...agentes].sort((a, b) => {
    const pa = prioridadNombre(a.nombre);
    const pb = prioridadNombre(b.nombre);
    if (pa !== pb) return pa - pb;
    return a.nombre.localeCompare(b.nombre, 'es');
  });
}
