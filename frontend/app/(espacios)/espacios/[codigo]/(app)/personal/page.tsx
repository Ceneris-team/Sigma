'use client';

import { SegunMotor } from '@/modules/espacios/SegunMotor';
import PersonalPdf from './PersonalPdf';
import PersonalExcel from './PersonalExcel';

/** Personal del espacio: la pantalla de la familia del motor del preset del espacio. */
export default function PersonalPage() {
  return <SegunMotor pdfDescriptor={PersonalPdf} excelPlantilla={PersonalExcel} />;
}
