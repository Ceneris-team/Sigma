'use client';

import { redirect, useParams } from 'next/navigation';
import { rutaEspacio } from '@/lib/rutas-espacio';

/** /espacios/[codigo] a secas es el inicio del espacio (el proxy ya suele redirigir antes). */
export default function EspacioIndexPage() {
  const { codigo } = useParams<{ codigo: string }>();
  redirect(rutaEspacio(decodeURIComponent(codigo)));
}
