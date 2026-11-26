'use client';

import { SegunMotor } from '@/modules/espacios/SegunMotor';
import FormularioDescriptor from './FormularioDescriptor';
import FormularioExcel from './FormularioExcel';

/** Formulario de dosimetría: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function DosimetriaPage() {
  return <SegunMotor pdfDescriptor={FormularioDescriptor} excelPlantilla={FormularioExcel} />;
}
