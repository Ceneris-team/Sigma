'use client';

import { Suspense } from 'react';
import { GasesCampoForm } from '../components/GasesCampoForm';

export default function GasesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <GasesCampoForm />
    </Suspense>
  );
}
