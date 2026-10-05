'use client';

import type { ComponentType } from 'react';
import { useEspacioActivo } from './useEspacioActivo';

/**
 * Para los pocos caminos que comparten las dos familias de pantallas bajo
 * /espacios/[codigo] (inicio, personal, informes, mi-firma y los formularios
 * de agente que existen en las dos): pinta la pantalla del MOTOR del preset del
 * espacio (presets_ficha.motor_export). Un preset nuevo con un motor existente
 * funciona sin tocar código.
 */
export function SegunMotor({
  pdfDescriptor: PantallaPdf,
  excelPlantilla: PantallaExcel,
}: {
  pdfDescriptor: ComponentType;
  excelPlantilla: ComponentType;
}) {
  const { resuelta, motor } = useEspacioActivo();
  if (!resuelta) return null;
  const Pantalla = motor === 'excel_plantilla' ? PantallaExcel : PantallaPdf;
  return <Pantalla />;
}
