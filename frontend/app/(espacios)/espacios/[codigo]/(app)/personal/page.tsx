'use client';

import { SegunPlantilla } from '@/modules/espacios/SegunPlantilla';
import PersonalSM from './PersonalSM';
import PersonalCV from './PersonalCV';

/** Personal: la pantalla de SM o la de CV, según la plantilla del espacio. */
export default function PersonalPage() {
  return <SegunPlantilla SM={PersonalSM} CV={PersonalCV} />;
}
