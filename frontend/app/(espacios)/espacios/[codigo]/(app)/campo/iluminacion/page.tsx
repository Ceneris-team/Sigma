'use client';

import { SegunMotor } from '@/modules/espacios/SegunMotor';
import FormularioDescriptor from './FormularioDescriptor';
import FormularioExcel from './FormularioExcel';

/** Formulario de iluminación: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function IluminacionPage() {
  return <SegunMotor pdfDescriptor={FormularioDescriptor} excelPlantilla={FormularioExcel} />;
}
