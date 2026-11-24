'use client';

import { Suspense } from 'react';
import { IluminacionCampoForm } from '../components/IluminacionCampoForm';

export default function IluminacionPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <IluminacionCampoForm />
    </Suspense>
  );
}
