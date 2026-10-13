'use client';

import { Suspense } from 'react';
import { FactoresDisergonomicosCampoForm } from '../components/FactoresDisergonomicosCampoForm';

export default function FactoresDisergonomicosPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <FactoresDisergonomicosCampoForm />
    </Suspense>
  );
}
