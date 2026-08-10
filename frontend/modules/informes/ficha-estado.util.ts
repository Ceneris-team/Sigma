export function fmtFechaHora(fecha: string): string {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Estados válidos de una ficha de campo en todo el sistema:
 *
 *  - **Borrador**  (`borrador`): en edición, con campos o firmas pendientes.
 *    Solo aparece en el módulo de Borradores, nunca en Informes.
 *  - **Pendiente** (`completa`, y los valores históricos `sincronizada` /
 *    `con_incidencia`): todo completo, esperando al líder del proyecto.
 *  - **Aprobada**  (`aprobada`)
 *  - **Observada** (`observado`): requiere correcciones del agente.
 *  - **Anulada**   (`anulado`)
 */
export const ESTADO_FICHA_BORRADOR = 'borrador';

/** La ficha es un borrador (nunca debe listarse ni exportarse desde Informes). */
export function esFichaBorrador(estadoFicha: string): boolean {
  return estadoFicha === ESTADO_FICHA_BORRADOR;
}

export function getEstadoFichaBadge(estado: string): { label: string; className: string } {
  if (estado === 'aprobada') {
    return {
      label: 'Aprobada',
      className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    };
  }
  if (estado === 'observado') {
    return {
      label: 'Observada',
      className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    };
  }
  if (estado === 'anulado') {
    return {
      label: 'Anulada',
      className: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    };
  }
  if (estado === ESTADO_FICHA_BORRADOR) {
    return {
      label: 'Borrador',
      className: 'bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400',
    };
  }
  if (estado === 'pendiente_oficina') {
    return {
      label: 'Por completar (oficina)',
      className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    };
  }
  return {
    label: 'Pendiente',
    className: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-400',
  };
}

export const ESTADO_FICHA_FILTROS: { key: string; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'pendiente', label: 'Pendiente' },
  { key: 'aprobada', label: 'Aprobada' },
  { key: 'observado', label: 'Observada' },
  { key: 'anulado', label: 'Anulada' },
];

export function fichaCoincideFiltroEstado(estadoFicha: string, filtro: string): boolean {
  if (filtro === 'todos') return true;
  if (filtro === 'pendiente') {
    return !['borrador', 'aprobada', 'observado', 'anulado'].includes(estadoFicha);
  }
  return estadoFicha === filtro;
}

/** Fichas que aún no fueron aprobadas, observadas ni anuladas (incluye borrador y pendiente). */
export function esFichaPendienteDeRevision(estadoFicha: string): boolean {
  return !['aprobada', 'observado', 'anulado'].includes(estadoFicha);
}
