'use client';

import { Suspense } from 'react';
import { RadiacionUvCampoForm } from '../components/RadiacionUvCampoForm';

export default function RadiacionUvPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <RadiacionUvCampoForm />
    </Suspense>
  );
}
