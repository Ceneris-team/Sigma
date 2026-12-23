import { programaActual } from './programa-contexto';

/** En San Martín el inventario de campo se comparte entre todos sus proyectos. */
export function usarInventarioDelEspacioEnCampo(): boolean {
  return programaActual()?.codigo.trim().toUpperCase() === 'SM';
}
