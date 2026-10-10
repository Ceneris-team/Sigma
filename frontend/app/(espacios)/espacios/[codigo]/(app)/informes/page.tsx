'use client';

import { SegunMotor } from '@/modules/espacios/SegunMotor';
import InformesPdf from './InformesPdf';
import InformesExcel from './InformesExcel';

/** Informes técnicos: la pantalla de la familia del motor del preset del espacio. */
export default function InformesPage() {
  return <SegunMotor pdfDescriptor={InformesPdf} excelPlantilla={InformesExcel} />;
}
