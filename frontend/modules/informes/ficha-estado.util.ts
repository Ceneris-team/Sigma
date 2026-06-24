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
  if (estado === 'borrador') {
    return {
      label: 'Borrador',
      className: 'bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-gray-400',
    };
  }
  return {
    label: 'Pendiente de revisión',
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

/** Fichas con firmas capturadas que aún no fueron aprobadas, observadas ni anuladas. */
export function esFichaPendienteDeRevision(estadoFicha: string): boolean {
  return !['borrador', 'aprobada', 'observado', 'anulado'].includes(estadoFicha);
}
