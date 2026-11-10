// frontend/modules/espacios/constants.ts
import type { EstadoEspacio, IconoEspacio } from './types';

export const ICONOS_DISPONIBLES: IconoEspacio[] = [
  'corporate_fare',
  'landscape',
  'factory',
  'domain',
  'location_city',
  'park',
];

// El catálogo de módulos NO vive aquí: es la tabla `modulos` del backend,
// servida por GET /configuracion-espacio/modulos (`fetchCatalogoModulos`).
// Una copia a mano se desincronizaba y el panel apagaba en silencio los
// módulos que no conocía.

// Paleta neon rotada para espacios sin color explícito.
export const COLORES_NEON: string[] = [
  '0, 220, 229', // cyan
  '232, 179, 255', // purple
  '255, 225, 108', // yellow
  '255, 180, 171', // red/error tint
];

export function colorParaIndice(i: number): string {
  return COLORES_NEON[i % COLORES_NEON.length];
}

export const ESTADOS_DISPONIBLES: EstadoEspacio[] = ['activo', 'completado', 'inactivo', 'en_construccion'];

export const ESTADO_LABEL: Record<EstadoEspacio, string> = {
  activo: 'Activo',
  completado: 'Completado',
  inactivo: 'Inactivo',
  en_construccion: 'En construcción',
};

// Color neon por estado (r, g, b) usado en el badge de la tarjeta de proyecto.
export const ESTADO_COLOR: Record<EstadoEspacio, string> = {
  activo: '34, 197, 94',
  completado: '0, 220, 229',
  inactivo: '148, 163, 184',
  en_construccion: '250, 204, 21',
};

export const ROL_LABEL: Record<string, string> = {
  monitorista: 'Monitorista',
  gabinete: 'Gabinete',
  administrador: 'Administrador',
  lider: 'Líder de Proyecto',
  supervisor: 'Supervisor',
  owner: 'Owner',
  aprobador_firmante: 'Aprobador / Firmante',
};

/**
 * Temporal, para las capturas del brochure: lo que muestra el menú en lugar del
 * nombre del cliente. Lo definitivo es `Proyecto ${espacio.nombre}`.
 */
export const NOMBRE_PROYECTO_PUBLICO = 'Proyecto demo';
