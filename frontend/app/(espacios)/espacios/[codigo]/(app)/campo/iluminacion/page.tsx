'use client';

import { SegunPlantilla } from '@/modules/espacios/SegunPlantilla';
import FormularioSM from './FormularioSM';
import FormularioCV from './FormularioCV';

/** Formulario de iluminación: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function IluminacionPage() {
  return <SegunPlantilla SM={FormularioSM} CV={FormularioCV} />;
}
