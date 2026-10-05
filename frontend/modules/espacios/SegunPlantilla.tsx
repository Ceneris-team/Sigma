'use client';

import type { ComponentType } from 'react';
import { useEspacioActivo } from './useEspacioActivo';

/**
 * Para los pocos caminos que SM y CV comparten bajo /espacios/[codigo]
 * (inicio, personal, informes, mi-firma y los formularios de agente que
 * existen en las dos plantillas): pinta la pantalla de la plantilla del
 * espacio. Un proyecto nuevo usa la de su preset de ficha.
 */
export function SegunPlantilla({ SM, CV }: { SM: ComponentType; CV: ComponentType }) {
  const { resuelta, plantilla } = useEspacioActivo();
  if (!resuelta) return null;
  const Pantalla = plantilla === 'CV' ? CV : SM;
  return <Pantalla />;
}
