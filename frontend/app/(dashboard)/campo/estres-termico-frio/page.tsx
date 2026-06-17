'use client';

import { Suspense } from 'react';
import { EstresTermicoFrioCampoForm } from '../components/EstresTermicoFrioCampoForm';

export default function EstresTermicoFrioPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <EstresTermicoFrioCampoForm />
    </Suspense>
  );
}
