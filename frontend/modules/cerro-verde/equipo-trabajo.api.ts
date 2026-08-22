// Módulo "Equipo de trabajo" (Cerro Verde): composición de la cuadrilla y modo
// híbrido. El backend restringe estos endpoints a líder de proyecto y
// supervisor (ver `EquipoTrabajoController`), así que un monitorista que llegue
// por URL directa recibe 403 aunque el sidebar ya le oculte la entrada.
import { apiFetch } from '@/lib/api';

export interface MiembroEquipo {
  id: string;
  /** "Apellidos, Nombres" — como lo compone el backend. */
  nombre: string;
  nombres: string;
  apellidos: string;
  email: string;
  /** Rol en la nomenclatura del panel de espacios ('lider', 'gabinete'…). */
  rol: string;
  /** Rol tal cual está en la tabla `roles` ('lider_proyecto'…). */
  rolDb: string;
  activo: boolean;
  hibrido: boolean;
  /** Roles con los que trabaja de hecho: el suyo + el complementario si es híbrido. */
  rolesEfectivos: string[];
  /** Solo monitoristas y gabinetistas pueden ser híbridos. */
  puedeSerHibrido: boolean;
  /** Id de quien activó el híbrido vigente. */
  hibridoAsignadoPor: string | null;
  /** "Apellidos, Nombres" de quien lo activó — null si esa cuenta ya no existe. */
  hibridoAsignadoPorNombre: string | null;
  /** ISO del momento en que se activó el híbrido vigente. */
  hibridoAsignadoEn: string | null;
  /** ISO del momento en que vence el híbrido vigente y vuelve solo a su rol base. */
  hibridoExpiraEn: string | null;
  /** El "X" de "X días/semanas/meses/años" que eligió quien lo asignó. */
  hibridoDuracionCantidad: number | null;
  hibridoDuracionUnidad: UnidadDuracionHibrido | null;
}

export const UNIDADES_DURACION_HIBRIDO = ['dias', 'semanas', 'meses', 'anios'] as const;
export type UnidadDuracionHibrido = (typeof UNIDADES_DURACION_HIBRIDO)[number];

export const ETIQUETA_UNIDAD_DURACION: Record<UnidadDuracionHibrido, { singular: string; plural: string }> = {
  dias: { singular: 'día', plural: 'días' },
  semanas: { singular: 'semana', plural: 'semanas' },
  meses: { singular: 'mes', plural: 'meses' },
  anios: { singular: 'año', plural: 'años' },
};

/** "3 días", "1 semana" — como se lee la duración elegida por el líder/supervisor. */
export function formatearDuracionHibrido(
  cantidad: number | null,
  unidad: UnidadDuracionHibrido | null,
): string | null {
  if (!cantidad || !unidad) return null;
  const etiqueta = ETIQUETA_UNIDAD_DURACION[unidad];
  return `${cantidad} ${cantidad === 1 ? etiqueta.singular : etiqueta.plural}`;
}

/** Fecha y hora de asignación, en el formato corto que usa el resto de CV. */
export function formatearAsignacionHibrido(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PROGRAMA_CV = 'CV';

/** Roles que ven el módulo. Debe coincidir con `ROLES_EQUIPO_TRABAJO` del
 *  backend (`equipo-trabajo.controller.ts`) — lo consultan el sidebar y la
 *  propia pantalla para ocultar/expulsar antes de que el backend responda 403. */
export const ROLES_EQUIPO_TRABAJO = ['owner', 'lider_proyecto', 'supervisor'];

export function fetchEquipoTrabajo(programa = PROGRAMA_CV): Promise<MiembroEquipo[]> {
  return apiFetch<MiembroEquipo[]>(`/equipo-trabajo?programa=${encodeURIComponent(programa)}`);
}

/** `duracion` es obligatorio al activar (`hibrido: true`); se ignora al apagar. */
export function cambiarHibrido(
  usuarioId: string,
  hibrido: boolean,
  duracion?: { cantidad: number; unidad: UnidadDuracionHibrido },
): Promise<MiembroEquipo> {
  return apiFetch<MiembroEquipo>(`/equipo-trabajo/${encodeURIComponent(usuarioId)}/hibrido`, {
    method: 'PATCH',
    body: hibrido && duracion
      ? { hibrido, duracionCantidad: duracion.cantidad, duracionUnidad: duracion.unidad }
      : { hibrido },
  });
}
