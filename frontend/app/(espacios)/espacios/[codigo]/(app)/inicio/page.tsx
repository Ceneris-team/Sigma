'use client';

import { SegunPlantilla } from '@/modules/espacios/SegunPlantilla';
import InicioSM from './InicioSM';
import InicioCV from './InicioCV';

/** Inicio del espacio: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function InicioPage() {
  return <SegunPlantilla SM={InicioSM} CV={InicioCV} />;
}
