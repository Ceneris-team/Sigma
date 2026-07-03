'use client';

import { redirect } from 'next/navigation';

export default function InformesCerroVerdePage() {
  redirect('/inicioCV/nueva-ficha?tab=informes');
}
