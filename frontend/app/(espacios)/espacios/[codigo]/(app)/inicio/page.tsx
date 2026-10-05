'use client';

import { SegunMotor } from '@/modules/espacios/SegunMotor';
import InicioPdf from './InicioPdf';
import InicioExcel from './InicioExcel';

/** Inicio del espacio: la pantalla de la familia del motor del preset del espacio. */
export default function InicioPage() {
  return <SegunMotor pdfDescriptor={InicioPdf} excelPlantilla={InicioExcel} />;
}
