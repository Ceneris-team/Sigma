// frontend/modules/espacios/constants.ts
import type { IconoEspacio, ModuloEspacio, ModuloEspacioId } from './types';

export const ICONOS_DISPONIBLES: IconoEspacio[] = [
  'corporate_fare',
  'landscape',
  'factory',
  'domain',
  'location_city',
  'park',
];

export const MODULOS_DISPONIBLES: ModuloEspacio[] = [
  { id: 'fichas_campo', etiqueta: 'Fichas de campo', icono: 'description' },
  { id: 'reportes_campo', etiqueta: 'Reportes de campo', icono: 'bar_chart' },
  { id: 'gestion_recursos', etiqueta: 'Gestión de Recursos', icono: 'inventory_2' },
  { id: 'analitica_avanzada', etiqueta: 'Analítica Avanzada', icono: 'insights' },
  { id: 'mapa_operativo', etiqueta: 'Mapa Operativo', icono: 'map' },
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

export const ROL_LABEL: Record<string, string> = {
  monitorista: 'Monitorista',
  administrador: 'Administrador',
  lider: 'Líder de Proyecto',
};
