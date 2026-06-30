'use client';

import { redirect, useParams } from 'next/navigation';

export default function EspacioIndexPage() {
  const params = useParams<{ id: string }>();
  redirect(`/espacios/${params.id}/detalles`);
}
