'use client';

import { SegunMotor } from '@/modules/espacios/SegunMotor';
import FormularioSM from './FormularioSM';
import FormularioCV from './FormularioCV';

/** Formulario de dosimetría: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function DosimetriaPage() {
  return <SegunMotor pdfDescriptor={FormularioSM} excelPlantilla={FormularioCV} />;
}
