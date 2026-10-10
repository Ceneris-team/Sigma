'use client';

import { redirect, useParams } from 'next/navigation';
import { rutaPanelEspacio } from '@/lib/rutas-espacio';

export default function PanelIndexPage() {
  const { codigo } = useParams<{ codigo: string }>();
  redirect(rutaPanelEspacio(decodeURIComponent(codigo), 'detalles'));
}
