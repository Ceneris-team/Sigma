'use client';

import { redirect } from 'next/navigation';

export default function FirmasCerroVerdePage() {
  redirect('/inicioCV/nueva-ficha?tab=firmas');
}
