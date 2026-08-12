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

export const MODULOS_DISPONIBLES: ModuloEspacio[] = [
  { id: 'cronograma', etiqueta: 'Cronograma', icono: 'calendar_month' },
  { id: 'personal', etiqueta: 'Personal', icono: 'groups' },
  { id: 'equipos', etiqueta: 'Equipos', icono: 'construction' },
  { id: 'comercial', etiqueta: 'Comercial', icono: 'storefront' },
  { id: 'emergencias', etiqueta: 'Emergencias', icono: 'emergency' },
  { id: 'metas_monitoreo', etiqueta: 'Metas de monitoreo', icono: 'track_changes' },
  { id: 'asistencia', etiqueta: 'Asistencia', icono: 'how_to_reg' },
  { id: 'admin_cliente_sedes', etiqueta: 'Admin Cliente / Sedes', icono: 'business' },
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
