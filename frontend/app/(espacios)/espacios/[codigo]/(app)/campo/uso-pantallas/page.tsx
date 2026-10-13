'use client';

import { Suspense } from 'react';
import { UsoPantallasCampoForm } from '../components/UsoPantallasCampoForm';

export default function UsoPantallasPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <UsoPantallasCampoForm />
    </Suspense>
  );
}
