'use client';

import { SegunMotor } from '@/modules/espacios/SegunMotor';
import MiFirmaPdf from './MiFirmaPdf';
import MiFirmaExcel from './MiFirmaExcel';

/** Mi firma: la pantalla de la familia del motor del preset del espacio. */
export default function MiFirmaPage() {
  return <SegunMotor pdfDescriptor={MiFirmaPdf} excelPlantilla={MiFirmaExcel} />;
}
