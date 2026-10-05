'use client';

import { SegunPlantilla } from '@/modules/espacios/SegunPlantilla';
import InformesSM from './InformesSM';
import InformesCV from './InformesCV';

/** Informes: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function InformesPage() {
  return <SegunPlantilla SM={InformesSM} CV={InformesCV} />;
}
