'use client';

import { SegunMotor } from '@/modules/espacios/SegunMotor';
import FormularioSM from './FormularioSM';
import FormularioCV from './FormularioCV';

/** Formulario de humos metálicos: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function HumosMetalicosPage() {
  return <SegunMotor pdfDescriptor={FormularioSM} excelPlantilla={FormularioCV} />;
}
