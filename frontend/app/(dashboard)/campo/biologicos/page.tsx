'use client';

import { Suspense } from 'react';
import { BiologicosCampoForm } from '../components/BiologicosCampoForm';

export default function BiologicosPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <BiologicosCampoForm />
    </Suspense>
  );
}
