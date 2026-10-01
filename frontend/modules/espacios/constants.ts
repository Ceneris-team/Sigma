// frontend/modules/espacios/constants.ts
import type { EstadoEspacio, IconoEspacio, ModuloEspacio, ModuloEspacioId } from './types';

export const ICONOS_DISPONIBLES: IconoEspacio[] = [
  'corporate_fare',
  'landscape',
  'factory',
  'domain',
  'location_city',
  'park',
];

/**
 * Espejo del catálogo `modulos` del backend (0092), en su mismo orden. La
 * fuente de verdad es la BD (GET /configuracion-espacio/modulos); esta lista
 * solo pinta los checkboxes y tipa las claves. Si se añade un módulo en una
 * migración, hay que añadirlo también aquí y en `ModuloEspacioId`.
 */
export const MODULOS_DISPONIBLES: ModuloEspacio[] = [
  { id: 'inicio', etiqueta: 'Inicio', icono: 'dashboard', esCore: true },
  { id: 'cronograma', etiqueta: 'Cronograma', icono: 'calendar_month' },
  { id: 'personal', etiqueta: 'Personal', icono: 'groups' },
  { id: 'equipo_trabajo', etiqueta: 'Equipo de trabajo', icono: 'group_work' },
  { id: 'equipos', etiqueta: 'Equipos', icono: 'construction' },
  { id: 'comercial', etiqueta: 'Comercial', icono: 'storefront' },
  { id: 'emergencias', etiqueta: 'Emergencias', icono: 'emergency' },
  { id: 'metas_monitoreo', etiqueta: 'Metas de monitoreo', icono: 'track_changes' },
  { id: 'horas_extra', etiqueta: 'Horas extra', icono: 'more_time' },
  { id: 'ausencias', etiqueta: 'Solicitudes de ausencia', icono: 'event_busy' },
  { id: 'campo', etiqueta: 'Fichas de campo', icono: 'assignment' },
  { id: 'informes', etiqueta: 'Informes', icono: 'description' },
  { id: 'cadenas', etiqueta: 'Cadenas', icono: 'assignment' },
  { id: 'cadena_multiple', etiqueta: 'Cadena múltiple', icono: 'link' },
  { id: 'cadenas_por_firmar', etiqueta: 'Cadenas por firmar', icono: 'approval' },
  { id: 'mi_firma', etiqueta: 'Mi firma', icono: 'signature' },
  { id: 'base_datos', etiqueta: 'Base de datos', icono: 'database' },
  { id: 'catalogos', etiqueta: 'Catálogos', icono: 'list_alt' },
  { id: 'analisis_datos', etiqueta: 'Análisis de datos', icono: 'monitoring' },
  { id: 'admin_monitoristas', etiqueta: 'Administrar monitoristas', icono: 'manage_accounts' },
];

export const MODULO_LABEL: Record<ModuloEspacioId, string> = Object.fromEntries(
  MODULOS_DISPONIBLES.map((m) => [m.id, m.etiqueta]),
) as Record<ModuloEspacioId, string>;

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
  administrador_contrato: 'Administrador de Contrato',
};
