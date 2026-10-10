'use client';

import { Suspense } from 'react';
import { FactoresPsicosocialesCampoForm } from '../components/FactoresPsicosocialesCampoForm';

export default function FactoresPsicosocialesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <FactoresPsicosocialesCampoForm />
    </Suspense>
  );
}
