import type { AusenciaItem } from '@/modules/ausencias/ausencias.types';
import type {
  CategoriaAusenciaCalendario,
  EventoCalendario,
} from '@/components/personal/CalendarioDisponibilidad';

const CATEGORIAS: CategoriaAusenciaCalendario[] = [
  'permiso',
  'vacaciones',
  'enfermedad',
  'emergencia',
];

/** Convierte ausencias del API al formato del calendario (drawer y perfil completo). */
export function ausenciasToEventosCalendario(ausencias: AusenciaItem[]): EventoCalendario[] {
  const cats = new Set(CATEGORIAS);
  const evs: EventoCalendario[] = [];
  for (const a of ausencias) {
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
