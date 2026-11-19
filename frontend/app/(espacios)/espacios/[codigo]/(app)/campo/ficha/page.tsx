'use client';

import { Suspense } from 'react';
import { FichaDinamicaForm } from '../components/FichaDinamicaForm';

/** HT-43 (SIG-342): ficha única generada desde la definición del agente. */
export default function FichaDinamicaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <FichaDinamicaForm />
    </Suspense>
  );
}
