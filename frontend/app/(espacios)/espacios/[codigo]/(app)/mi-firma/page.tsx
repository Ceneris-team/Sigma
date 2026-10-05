'use client';

import { SegunPlantilla } from '@/modules/espacios/SegunPlantilla';
import MiFirmaSM from './MiFirmaSM';
import MiFirmaCV from './MiFirmaCV';

/** Mi firma: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function MiFirmaPage() {
  return <SegunPlantilla SM={MiFirmaSM} CV={MiFirmaCV} />;
}
