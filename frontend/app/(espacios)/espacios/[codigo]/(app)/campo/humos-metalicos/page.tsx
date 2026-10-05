'use client';

import { SegunPlantilla } from '@/modules/espacios/SegunPlantilla';
import FormularioSM from './FormularioSM';
import FormularioCV from './FormularioCV';

/** Formulario de humos metálicos: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function HumosMetalicosPage() {
  return <SegunPlantilla SM={FormularioSM} CV={FormularioCV} />;
}
