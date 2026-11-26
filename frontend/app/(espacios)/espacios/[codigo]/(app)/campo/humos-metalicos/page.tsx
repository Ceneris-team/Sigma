'use client';

import { SegunMotor } from '@/modules/espacios/SegunMotor';
import FormularioDescriptor from './FormularioDescriptor';
import FormularioExcel from './FormularioExcel';

/** Formulario de humos metálicos: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function HumosMetalicosPage() {
  return <SegunMotor pdfDescriptor={FormularioDescriptor} excelPlantilla={FormularioExcel} />;
}
