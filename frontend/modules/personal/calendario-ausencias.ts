import type { AusenciaItem } from '@/modules/ausencias/ausencias.types';
import type {
  CategoriaAusenciaCalendario,
  EventoCalendario,
} from '@/components/personal/CalendarioDisponibilidad';

const TIPO_NOVEDAD_LABEL: Record<string, string> = {
  permiso: 'Permiso',
  vacaciones: 'Vacaciones',
  enfermedad: 'Enfermedad',
  emergencia: 'Emergencia',
};

function rangoFechas(fechaInicio: string, fechaFin: string): string {
  const ini = fechaInicio.split('T')[0];
  const fin = fechaFin.split('T')[0];
  return `${ini} – ${fin}`;
}

function etiquetaEstadoAusencia(estado: string): string {
  switch (estado) {
    case 'aprobada':
    case 'aprobado_lider':
      return 'aprobada';
    case 'pendiente_rrhh':
      return 'pendiente RRHH';
    case 'pendiente':
      return 'pendiente';
    default:
      return estado.replace(/_/g, ' ');
  }
}

/** Líneas bajo el nombre del trabajador (drawer, ficha, disponibilidad). */
export function lineasNovedadesPersonal(
  ausencias: AusenciaItem[],
  asignaciones: AsignacionCalendarioItem[] = [],
): string[] {
  const lineas: string[] = [];

  const ausenciasOrdenadas = [...ausencias]
    .filter((a) => a.estado !== 'rechazada')
    .sort((a, b) => b.fechaInicio.localeCompare(a.fechaInicio));

  for (const a of ausenciasOrdenadas) {
    const tipo = TIPO_NOVEDAD_LABEL[a.tipo] ?? 'Ausencia';
    lineas.push(
      `${tipo} ${etiquetaEstadoAusencia(a.estado)} (${rangoFechas(a.fechaInicio, a.fechaFin)})`,
    );
  }

  const asignacionesOrdenadas = [...asignaciones].sort((a, b) =>
    b.fechaInicio.localeCompare(a.fechaInicio),
  );
  for (const p of asignacionesOrdenadas) {
    const nombre =
      p.proyectoCodigo != null && p.proyectoCodigo !== ''
        ? `${p.proyectoNombre} — ${p.proyectoCodigo}`
        : p.proyectoNombre;
    lineas.push(
      `Asignado a ${nombre} (${rangoFechas(p.fechaInicio, p.fechaFin)})`,
    );
  }

  return lineas;
}

const CATEGORIAS: CategoriaAusenciaCalendario[] = [
  'permiso',
  'vacaciones',
  'enfermedad',
  'emergencia',
];

export interface AsignacionCalendarioItem {
  proyectoId: string;
  proyectoNombre: string;
  proyectoCodigo?: string | null;
  fechaInicio: string;
  fechaFin: string;
}

/** Convierte ausencias del API al formato del calendario (drawer y perfil completo). */
export function ausenciasToEventosCalendario(ausencias: AusenciaItem[]): EventoCalendario[] {
  const cats = new Set(CATEGORIAS);
  const evs: EventoCalendario[] = [];
  for (const a of ausencias) {
    if (a.estado === 'rechazada') continue;
    if (!cats.has(a.tipo as CategoriaAusenciaCalendario)) continue;
    evs.push({
      fechaInicio: a.fechaInicio.split('T')[0],
      fechaFin: a.fechaFin.split('T')[0],
      categoria: a.tipo as CategoriaAusenciaCalendario,
      aprobada: a.estado === 'aprobada' || a.estado === 'aprobado_lider',
      fuente: a.fuente,
      label: a.tipo,
    });
  }
  return evs;
}

export function asignacionesToEventosCalendario(
  asignaciones: AsignacionCalendarioItem[],
): EventoCalendario[] {
  return asignaciones.map((a) => {
    const nombre =
      a.proyectoCodigo != null && a.proyectoCodigo !== ''
        ? `${a.proyectoNombre} — ${a.proyectoCodigo}`
        : a.proyectoNombre;
    return {
      fechaInicio: a.fechaInicio.split('T')[0],
      fechaFin: a.fechaFin.split('T')[0],
      categoria: 'asignacion',
      aprobada: true,
      label: nombre,
    };
  });
}

export function mergeEventosCalendario(
  ausencias: AusenciaItem[],
  asignaciones: AsignacionCalendarioItem[] = [],
): EventoCalendario[] {
  return [
    ...ausenciasToEventosCalendario(ausencias),
    ...asignacionesToEventosCalendario(asignaciones),
  ];
}
