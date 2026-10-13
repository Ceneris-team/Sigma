'use client';

import { Suspense } from 'react';
import { EstresTermicoCalorCampoForm } from '../components/EstresTermicoCalorCampoForm';

export default function EstresTermicoCalorPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <EstresTermicoCalorCampoForm />
    </Suspense>
  );
}
